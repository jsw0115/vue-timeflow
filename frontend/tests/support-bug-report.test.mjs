// 버그 제보에 함께 보내는 정보와 스크린샷의 준비·전송·화면 상태를 검사한다.
import test, { before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { EN } from '../src/features/i18n/dictionary.mjs'
import { bugInfo, createSupportClient } from '../src/features/support/tickets.mjs'
import { MAX_BYTES, MAX_SCREENSHOTS, fitSize, prepareScreenshot } from '../src/features/support/screenshots.mjs'
import { load, mount, startSsr, stopSsr } from './helpers/ssr.mjs'

const originalFetch = globalThis.fetch
let session, confirmState, sent, reply
const flush = () => new Promise((resolve) => setTimeout(resolve, 10))
const answer = (data, status = 200) => new Response(JSON.stringify(status < 300 ? { success: true, data } : { success: false, message: '실패' }), { status })
before(async () => {
  await startSsr()
  ;({ session } = await load('features/auth/session.js'))
  ;({ confirmState } = await load('design-system/components/tbConfirm.js'))
  globalThis.fetch = async (url, options = {}) => {
    const method = options.method ?? 'GET'
    sent.push({ method, path: new URL(url, 'http://x').pathname, body: options.body, headers: options.headers })
    return reply?.(method) ?? answer({ items: [] })
  }
})
after(async () => { globalThis.fetch = originalFetch; await stopSsr() })
beforeEach(() => { sent = []; reply = null; session.accessToken = 't'; session.userId = 'bug-user' })

/** 그림 해독과 캔버스를 흉내 낸다. sizes는 인코딩할 때마다 앞에서부터 쓰는 결과 크기다. */
function browser({ width = 4000, height = 3000, broken = false, sizes = [1000] } = {}) {
  const made = [], revoked = []
  class Picture {
    set src(value) { this.width = this.naturalWidth = width; this.height = this.naturalHeight = height; queueMicrotask(() => (broken ? this.onerror() : this.onload())) }
  }
  const document = { createElement: () => {
    const canvas = { width: 0, height: 0, filled: false, getContext: () => ({ set fillStyle(_) {}, fillRect() { canvas.filled = true }, drawImage() {} }), toBlob(done, type, quality) {
      made.push({ type, quality, width: canvas.width, height: canvas.height, white: canvas.filled })
      done(new Blob([new Uint8Array(sizes[Math.min(made.length, sizes.length) - 1])], { type }))
    } }
    return canvas
  } }
  let count = 0
  const URL = { createObjectURL: () => `blob:${++count}`, revokeObjectURL: (url) => revoked.push(url) }
  return { env: { Image: Picture, document, URL }, made, revoked }
}
const file = (type, size = 10) => new Blob([new Uint8Array(size)], { type })

test('긴 변은 2560까지 줄이고 작은 그림은 키우지 않는다', () => {
  assert.equal(MAX_SCREENSHOTS, 3)
  assert.equal(MAX_BYTES, 3 * 1024 * 1024)
  assert.deepEqual(fitSize(4000, 3000, 2560), { width: 2560, height: 1920 })
  assert.deepEqual(fitSize(300, 5120, 2560), { width: 150, height: 2560 })
  assert.deepEqual(fitSize(800, 600, 2560), { width: 800, height: 600 })
})

test('PNG는 PNG로, 넘치면 흰 바탕 JPEG로 낮추고, JPEG·WebP는 처음부터 JPEG다', async () => {
  const png = browser()
  const made = await prepareScreenshot(file('image/png'), png.env)
  assert.deepEqual([made.blob.type, made.width, made.height], ['image/png', 2560, 1920])
  const big = browser({ sizes: [MAX_BYTES + 1, MAX_BYTES + 1, 1000] })
  assert.equal((await prepareScreenshot(file('image/png'), big.env)).blob.type, 'image/jpeg')
  assert.deepEqual(big.made.map((m) => [m.type, m.quality, m.white]), [['image/png', undefined, false], ['image/jpeg', 0.9, true], ['image/jpeg', 0.8, true]])
  for (const type of ['image/jpeg', 'image/webp']) {
    const jpeg = browser()
    assert.equal((await prepareScreenshot(file(type), jpeg.env)).blob.type, 'image/jpeg')
    assert.equal(jpeg.made.length, 1)
  }
})

test('형식, 읽기, 크기 문제는 문구로 알리고 임시 주소를 남기지 않는다', async () => {
  await assert.rejects(prepareScreenshot(file('image/heic'), browser().env), /PNG, JPG, WebP/)
  const broken = browser({ broken: true })
  await assert.rejects(prepareScreenshot(file('image/png'), broken.env), /읽을 수 없어요/)
  assert.deepEqual(broken.revoked, ['blob:1'])
  const huge = browser({ sizes: [MAX_BYTES + 1] })
  await assert.rejects(prepareScreenshot(file('image/jpeg'), huge.env), /파일이 너무 커요/)
  assert.deepEqual(huge.revoked, ['blob:1'])
})

test('함께 보내는 정보는 값이 있는 것만이고 브라우저 이름은 200자다', () => {
  assert.deepEqual(bugInfo({ screen: '', appVersion: '', platform: 'web', viewport: '390x844', userAgent: 'a'.repeat(300) }), { platform: 'web', viewport: '390x844', userAgent: 'a'.repeat(200) })
  assert.deepEqual(bugInfo(), {})
})

test('파일이 있으면 FormData, 없으면 JSON이고 버그가 아니면 정보와 그림을 보내지 않는다', async () => {
  const calls = []
  const client = createSupportClient({ request: async (path, options) => { calls.push({ path, ...options }) } })
  const draft = { title: '제목', body: '내용', category: 'BUG', includeInfo: true }
  await client.create(draft, { info: { platform: 'web' }, files: [file('image/png'), file('image/jpeg')] })
  const form = calls[0].body
  assert.ok(form instanceof FormData)
  const ticket = form.get('ticket')
  assert.equal(ticket.type, 'application/json')
  assert.deepEqual(JSON.parse(await ticket.text()), { title: '제목', body: '내용', category: 'BUG', platform: 'web' })
  assert.deepEqual(form.getAll('files').map((part) => part.name), ['screenshot-1.png', 'screenshot-2.jpg'])
  await client.create({ ...draft, category: 'GENERAL' }, { info: { platform: 'web' }, files: [file('image/png')] })
  assert.deepEqual(JSON.parse(calls[1].body), { title: '제목', body: '내용', category: 'GENERAL' })
  await client.removeScreenshots('a/b')
  assert.deepEqual([calls[2].method, calls[2].path], ['DELETE', '/api/support/tickets/a%2Fb/screenshots'])
})

const VIEW = 'views/settings/SettingsSupportView.vue'
async function open() {
  const view = await mount(VIEW)
  await flush()
  view.vm.writing = true
  view.vm.draft = { ...view.vm.draft, title: '제목', body: '내용', category: 'BUG' }
  sent = []
  return view
}
const attach = (vm, n = 1) => { vm.shots = Array.from({ length: n }, (_, i) => ({ blob: file('image/png'), url: `blob:s${i}`, width: 10, height: 10 })) }

test('버그 제보는 정보 스위치가 켜진 채 시작하고, 직전 화면이 없으면 알 수 없음이며 보낼 값에도 없다', async () => {
  const { vm } = await open()
  assert.equal(vm.draft.includeInfo, true)
  assert.equal(vm.info.screen, undefined)
  await vm.submit()
  const body = JSON.parse(sent.find((call) => call.method === 'POST').body)
  assert.deepEqual(body, { title: '제목', body: '내용', category: 'BUG', ...vm.info })
})

test('스위치를 끄면 정보를 보내지 않고 그림은 따로 간다', async () => {
  const { vm } = await open()
  vm.draft.includeInfo = false
  attach(vm)
  await vm.submit()
  const post = sent.find((call) => call.method === 'POST')
  assert.deepEqual(JSON.parse(await post.body.get('ticket').text()), { title: '제목', body: '내용', category: 'BUG' })
  assert.equal(post.body.getAll('files').length, 1)
  assert.equal(post.headers['Content-Type'], undefined)
  assert.deepEqual([vm.send.state, vm.shots.length, vm.draft.title], ['saved', 0, ''])
})

test('준비 중과 보내는 중에는 보낼 수 없고, 실패해도 제목·내용·그림이 남는다', async () => {
  const { vm } = await open()
  attach(vm, 2)
  vm.preparing = true
  assert.equal(Boolean(vm.canSend), false)
  vm.preparing = false
  for (const [status, message] of [[413, '파일이 너무 커요. 더 작은 그림을 골라 주세요.'], [429, '지금은 스크린샷을 더 보낼 수 없어요. 잠시 뒤에 다시 시도하거나 그림을 빼고 보내 주세요. 24시간에 10장까지 보낼 수 있어요.'], [503, '지금 그림을 처리하는 요청이 많아요. 잠시 뒤에 다시 보내 주세요.'], [400, '보내지 못했어요. 그림과 내용을 확인해 주세요. 제목은 200자, 내용은 20,000자까지 쓸 수 있어요.']]) {
    reply = (method) => (method === 'POST' ? answer(null, status) : undefined)
    await vm.submit()
    assert.deepEqual([vm.send.state, vm.send.message], ['failed', message], String(status))
    assert.deepEqual([vm.draft.title, vm.draft.body, vm.shots.length], ['제목', '내용', 2])
  }
})

test('하루 문의 한도에 닿으면 그림이 있든 없든 문의 한도를 알리고 쓴 내용을 둔다', async () => {
  const limit = '문의는 24시간에 20건까지 보낼 수 있어요. 쓴 내용은 그대로 두었으니 나중에 다시 보내 주세요.'
  for (const shots of [0, 1]) {
    const { vm } = await open()
    attach(vm, shots)
    reply = (method) => (method === 'POST' ? new Response(JSON.stringify({ success: false, message: '문의는 24시간에 20건까지 보낼 수 있어요. 나중에 다시 보내 주세요.' }), { status: 429 }) : undefined)
    await vm.submit()
    assert.deepEqual([vm.send.message, vm.draft.title, vm.shots.length], [limit, '제목', shots])
  }
  assert.ok(limit in EN)
})

test('비로그인에는 양식이 없다', async () => {
  session.userId = ''
  const { html } = await mount(VIEW)
  assert.ok(!html.includes('type="file"'))
})
test('스크린샷 지우기는 확인을 거치고, 확인 창 사이에 계정이 바뀌면 요청하지 않는다', async () => {
  const { vm } = await open()
  const removing = vm.removeScreenshots({ id: 't1', screenshotCount: 2 })
  await flush()
  assert.equal(sent.length, 0)
  confirmState.resolve(true)
  await removing
  assert.deepEqual(sent.map((call) => [call.method, call.path]), [['DELETE', '/api/support/tickets/t1/screenshots'], ['GET', '/api/support/tickets']])
  sent = []
  const again = vm.removeScreenshots({ id: 't1', screenshotCount: 2 })
  await flush()
  session.userId = 'other-user'
  confirmState.resolve(true)
  await again
  assert.equal(sent.filter((call) => call.method === 'DELETE').length, 0)
})
