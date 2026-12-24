// 파일 내보내기 한 곳(saveBlob)이 웹에서는 내려받기 링크를, 앱에서는 캐시 파일과 공유 창을 쓰고, 확인하지 못한 저장을 저장했다고 말하지 않는지 검사한다.
import test, { after, before, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { startSsr, stopSsr, load, mount } from './helpers/ssr.mjs'

const FAILED = '파일을 저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.'
const CANCELLED = '공유 창을 닫아서 저장하지 않았어요.'
const UNKNOWN = '공유 창을 열었어요. 저장할 곳을 골랐다면 거기에서 확인해 주세요.'
const root = fileURLToPath(new URL('../src/', import.meta.url))
const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

// 네이티브 다리만 가짜다. 화면 시험은 진짜 플러그인 코드를 거쳐 여기로 온다
const bridge = { calls: [], share: async () => ({}), write: async ({ path }) => ({ uri: 'file:///cache/' + path }) }
const native = {
  Filesystem: { rmdir: async () => { throw new Error('does not exist') }, writeFile: (options) => bridge.write(options), appendFile: async () => {} },
  Share: { share: (options) => bridge.share(options) },
}
const nativePromise = async (plugin, method, options) => { bridge.calls.push([plugin + '.' + method, options]); return native[plugin][method](options) }
const plugins = (platform = 'ios') => ({ platform, ...Object.fromEntries(Object.entries(native).map(([name, methods]) => [name, Object.fromEntries(Object.keys(methods).map((method) => [method, (options) => nativePromise(name, method, options)]))])) })
const called = () => bridge.calls.map(([name]) => name)
const sent = (name) => bridge.calls.filter(([method]) => method === name).map(([, options]) => options)

function browser() {
  const log = [], link = { click: () => log.push('click'), remove: () => log.push('remove') }
  return { log, link, URL: { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} }, document: { createElement: () => link, body: { appendChild: () => {} } }, setTimeout: () => {} }
}

let app, web
before(async () => {
  // 웹 쪽 모듈은 앱 표시가 없을 때, 앱 쪽 모듈은 있을 때 읽는다(inApp은 읽는 순간 정해진다)
  web = await import('../src/features/attachments/saveBlob.mjs')
  await startSsr()
  globalThis.webkit = { messageHandlers: { bridge: {} } }
  globalThis.Capacitor = { isNativePlatform: () => true, nativePromise, PluginHeaders: Object.entries(native).map(([name, methods]) => ({ name, methods: Object.keys(methods).map((method) => ({ name: method, rtype: 'promise' })) })) }
  app = await load('features/attachments/saveBlob.mjs')
})
beforeEach(() => {
  bridge.calls.length = 0
  bridge.share = async () => ({ activityType: 'x' })
  bridge.write = async ({ path }) => ({ uri: 'file:///cache/' + path })
})
after(stopSsr)

test('web clicks the link before any await: 첫 await 전에 링크를 누르고 플러그인을 부르지 않는다', async () => {
  const env = browser()
  const saved = web.saveBlob(new Blob(['x']), 'a:b.png', env)
  assert.deepEqual([env.log, env.link.download, env.link.href], [['click', 'remove'], 'a:b.png', 'blob:x'])
  assert.deepEqual(await saved, { status: 'downloaded' })
  assert.equal(web.savedText(await saved, '이미지를 저장했어요.'), '이미지를 저장했어요.')
  assert.deepEqual(bridge.calls, [])
  await assert.rejects(web.saveBlob(new Blob(['x']), 'a.png', { ...env, URL: { createObjectURL: () => { throw new Error('no') } } }))
  await web.clearExports()
  assert.doesNotMatch(readFileSync(join(root, 'features/attachments/saveBlob.mjs'), 'utf8'), /^import .*@capacitor/m)
})

test('app writes to the cache and opens the share sheet: 링크를 만들지 않고 캐시 exports/에 쓴 파일을 공유 창에 넘긴다', async () => {
  const env = browser()
  assert.deepEqual(await app.saveBlob(new Blob(['가나다']), '이력서 50% #1.pdf', env, plugins()), { status: 'shared' })
  assert.deepEqual(env.log, [])
  const { Directory } = await import('@capacitor/filesystem')
  assert.deepEqual(sent('Filesystem.writeFile'), [{ path: 'exports/이력서 50% #1.pdf', directory: Directory.Cache, data: Buffer.from('가나다').toString('base64'), recursive: true }])
  assert.deepEqual(sent('Share.share').map(({ files }) => files), [['file:///cache/exports/이력서 50% #1.pdf']])
  assert.equal(app.savedText({ status: 'shared' }, '이미지를 저장했어요.'), '파일을 보냈어요.')
})

test('share cancelled: iOS에서 공유 창을 닫으면 저장하지 않았다고 알린다', async () => {
  bridge.share = async () => { throw new Error('Share canceled') }
  const result = await app.saveBlob(new Blob(['x']), 'a.png', browser(), plugins('ios'))
  assert.deepEqual(result, { status: 'cancelled' })
  assert.equal(app.savedText(result, '이미지를 저장했어요.'), CANCELLED)
})

test('share unknown: Android는 보냈는지도 닫았는지도 알 수 없어 저장했다고도 안 했다고도 하지 않는다', async () => {
  for (const share of [async () => ({ activityType: 'com.google.android.apps.docs' }), async () => { throw new Error('Share canceled') }]) {
    bridge.share = share
    const result = await app.saveBlob(new Blob(['x']), 'a.png', browser(), plugins('android'))
    assert.deepEqual(result, { status: 'unknown' })
    assert.equal(app.savedText(result, '이미지를 저장했어요.'), UNKNOWN)
  }
  assert.doesNotMatch(UNKNOWN, /저장했어요|내려받았어요|보냈어요|않았어요/)
})

test('write failure throws: 쓰지 못하거나 공유 창을 열지 못하면 실패를 알린다', async () => {
  bridge.write = async () => { throw new Error('no space') }
  await assert.rejects(app.saveBlob(new Blob(['x']), 'a.png', browser(), plugins()), (error) => error.message === FAILED && error.local === true)
  assert.deepEqual(sent('Share.share'), [])
  bridge.write = async () => ({ uri: 'file:///a' })
  bridge.share = async () => { throw new Error("Can't share while sharing is in progress") }
  for (const platform of ['ios', 'android']) await assert.rejects(app.saveBlob(new Blob(['x']), 'a.png', browser(), plugins(platform)), { message: FAILED })
  // 첨부 화면들은 status가 없는 오류를 서버 연결 실패로 읽는다. 저장 실패가 그 문구로 바뀌면 안 된다
  const error = await app.saveBlob(new Blob(['x']), 'a.png', browser(), plugins()).catch((e) => e)
  const [{ attachmentErrorText }, { portfolioAttachmentErrorText, publicDownloadErrorText }] = await Promise.all([load('features/attachments/attachmentClient.mjs'), load('features/career/portfolioAttachments.mjs')])
  assert.deepEqual([attachmentErrorText, portfolioAttachmentErrorText, publicDownloadErrorText].map((text) => text(error)), [FAILED, FAILED, FAILED])
})

test('clears old exports: 쓰기 전에 지난 파일을 비우고, 폴더가 없다는 오류는 넘긴다', async () => {
  await app.saveBlob(new Blob(['x']), 'a.png', browser(), plugins())
  assert.deepEqual(called(), ['Filesystem.rmdir', 'Filesystem.writeFile', 'Share.share'])
  assert.deepEqual(sent('Filesystem.rmdir'), [{ path: 'exports', directory: 'CACHE', recursive: true }])
  await assert.doesNotReject(app.clearExports(plugins()))
  assert.match(readFileSync(join(root, 'main.js'), 'utf8'), /^clearExports\(\)$/m, '앱을 켤 때도 비운다')
})

test('한 번에 하나만 내보낸다: 공유 창이 열린 동안의 두 번째 저장이 첫 파일을 지우지 않는다', async () => {
  let close
  bridge.share = () => new Promise((resolve) => { close = resolve })
  const first = app.saveBlob(new Blob(['1']), '1.pdf', browser(), plugins())
  for (let i = 0; i < 100 && !close; i++) await settle()
  assert.ok(close, '공유 창이 열리지 않았다')
  const before = called()
  await assert.rejects(app.saveBlob(new Blob(['2']), '2.pdf', browser(), plugins()), { message: FAILED })
  assert.deepEqual(called(), before)
  close({})
  assert.deepEqual(await first, { status: 'shared' })
  bridge.share = async () => ({})
  assert.deepEqual(await app.saveBlob(new Blob(['3']), '3.pdf', browser(), plugins()), { status: 'shared' })
})

test('safe file names: 경로·제어 글자를 바꾸고, 기기가 쓸 수 있는 길이로 줄이되 확장자를 남긴다', async () => {
  const pathOf = async (name) => { bridge.calls.length = 0; await app.saveBlob(new Blob(['x']), name, browser(), plugins()); return sent('Filesystem.writeFile')[0].path }
  assert.equal(await pathOf('a/b:c*.pdf'), 'exports/a_b_c_.pdf')
  assert.equal(await pathOf('\\?"<>|\n\u007f.txt'), 'exports/________.txt')
  for (const name of ['', '.', '..']) assert.equal(await pathOf(name), 'exports/file')
  // 서버는 200자까지 받지만 기기의 한도는 UTF-8 255바이트다(한글 200자는 600바이트)
  const long = (await pathOf('경'.repeat(196) + '.pdf')).slice('exports/'.length)
  assert.match(long, /^경+\.pdf$/)
  assert.ok(Buffer.byteLength(long) <= 255 && Buffer.byteLength(long) > 250, String(Buffer.byteLength(long)))
  assert.ok(Buffer.byteLength(await pathOf('a.' + '경'.repeat(198))) <= 'exports/'.length + 255)
})

test('large files are written in pieces: 3 MiB마다 나눠 써도 이어 붙인 base64가 원본과 같다', async () => {
  const size = 7 * 1024 * 1024 + 1, bytes = Uint8Array.from({ length: size }, (_, i) => (i * 31 + (i >> 8)) & 255)
  await app.saveBlob(new Blob([bytes]), 'big.bin', browser(), plugins())
  const pieces = bridge.calls.filter(([name]) => /writeFile|appendFile/.test(name))
  assert.deepEqual(pieces.map(([name]) => name), ['Filesystem.writeFile', 'Filesystem.appendFile', 'Filesystem.appendFile'])
  assert.ok(pieces.every(([, options]) => options.path === 'exports/big.bin' && options.directory === 'CACHE'))
  assert.ok(pieces.map(([, options]) => options.data).join('') === Buffer.from(bytes).toString('base64'))
  bridge.calls.length = 0
  await app.saveBlob(new Blob([]), 'empty.txt', browser(), plugins())
  assert.deepEqual(sent('Filesystem.writeFile').map(({ data }) => data), [''])
})

test('no other download code is left: 내려받기 링크는 saveBlob 한 곳에만 있다', () => {
  const files = (dir) => readdirSync(dir).flatMap((name) => { const p = join(dir, name); return statSync(p).isDirectory() ? files(p) : /\.(vue|js|mjs)$/.test(name) ? [p] : [] })
  const left = files(root).filter((file) => /\.download\s*=[^=]|:download=|createElement\('a'\)/.test(readFileSync(file, 'utf8'))).map((file) => file.slice(root.length))
  assert.deepEqual(left, ['features/attachments/saveBlob.mjs'])
})

test('iOS 공유 창의 이미지 저장에 필요한 권한 설명이 있다(없으면 누르는 순간 앱이 꺼진다)', () => {
  assert.match(readFileSync(new URL('../ios/App/App/Info.plist', import.meta.url), 'utf8'), /<key>NSPhotoLibraryAddUsageDescription<\/key>\s*<string>공유 이미지를 사진 앱에 저장할 때 사용해요\.<\/string>/)
})

test('Word 내보내기는 저장 결과를 돌려주고, 웹에서는 누른 자리에서 바로 내려받는다', async () => {
  const env = browser(), kept = [globalThis.document, URL.createObjectURL]
  globalThis.document = env.document
  URL.createObjectURL = () => 'blob:word'
  try {
    const { exportWord } = await import('../src/store/docExport.js')
    const done = exportWord({ title: '이력서: 9/1', bodyHtml: '<p>a</p>' })
    assert.deepEqual([env.log[0], env.link.download], ['click', '이력서_ 9_1.doc'])
    assert.deepEqual(await done, { ok: true, status: 'downloaded' })
    URL.createObjectURL = () => { throw new Error('no') }
    assert.deepEqual(await exportWord({ title: 'a', bodyHtml: '' }), { ok: false, reason: FAILED })
  } finally { [globalThis.document, URL.createObjectURL] = kept }
})

test('업무 히스토리: 공유 창을 닫으면 기록을 남기지 않고 쓰던 내용을 그대로 두며, 결과를 모르면 기록하되 내용을 지우지 않는다', async () => {
  const open = async () => {
    const { vm } = await mount('views/work/WorkHistoryView.vue')
    vm.openCreate()
    Object.assign(vm.draft, { title: '인수인계', to: '서연' })
    return vm
  }
  let vm = await open()
  const before = vm.docs.length
  bridge.share = async () => { throw new Error('Share canceled') }
  await vm.download('word')
  assert.deepEqual([vm.docs.length, vm.showCreate, vm.notice, vm.draft.title], [before, true, CANCELLED, '인수인계'])

  bridge.write = async () => { throw new Error('no space') }
  await vm.download('word')
  assert.deepEqual([vm.docs.length, vm.showCreate, vm.notice], [before, true, FAILED])

  vm = await open()
  bridge.write = async () => ({ uri: 'file:///a' })
  bridge.share = async () => ({})
  await vm.download('word')
  assert.deepEqual([vm.docs.length, vm.showCreate, vm.sent], [before + 1, false, '파일을 보냈어요.'])

  globalThis.androidBridge = {}
  try {
    vm = await open()
    await vm.download('word')
    assert.deepEqual([vm.docs.length, vm.showCreate, vm.notice, vm.draft.title], [before + 1, true, UNKNOWN, '인수인계'])
  } finally { delete globalThis.androidBridge }
})

test('경력 문서: 공유 창을 닫으면 열람 기록을 남기지 않고, 결과를 모르면 남기되 내보냈다고 하지 않는다', async () => {
  const { vm } = await mount('views/work/CareerDocsView.vue')
  const { workPrivacy } = await load('store/workPrivacy.js')
  const before = workPrivacy.accessLog.length
  bridge.share = async () => { throw new Error('Share canceled') }
  await vm.exportDoc('word')
  assert.deepEqual([workPrivacy.accessLog.length, vm.exportNotice], [before, CANCELLED])
  globalThis.androidBridge = {}
  try { await vm.exportDoc('word') } finally { delete globalThis.androidBridge }
  assert.deepEqual([workPrivacy.accessLog.length, vm.exportNotice], [before + 1, UNKNOWN])
})
