// 관리자 문의 처리 창의 '함께 온 정보'와 스크린샷 보기를 검사한다.
import test, { before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { ticketDetails, createSupportAdminClient } from '../src/features/admin/ticketAdmin.mjs'
import { describeAudit } from '../src/features/admin/auditLog.mjs'
import { load, mount, startSsr, stopSsr } from './helpers/ssr.mjs'

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]), JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0])
const originalFetch = globalThis.fetch, originalCreate = URL.createObjectURL, originalRevoke = URL.revokeObjectURL
let session, calls, status, revoked
const flush = () => new Promise((resolve) => setTimeout(resolve, 10))
before(async () => {
  await startSsr()
  ;({ session } = await load('features/auth/session.js'))
  globalThis.fetch = async (url) => {
    const path = new URL(url, 'http://x').pathname
    calls.push(path)
    if (path.includes('/screenshots/')) return status === 200 ? new Response(PNG) : new Response('{}', { status })
    return new Response(JSON.stringify({ success: true, data: [] }))
  }
  URL.createObjectURL = () => `blob:${calls.length}`
  URL.revokeObjectURL = (url) => revoked.push(url)
})
after(async () => { Object.assign(URL, { createObjectURL: originalCreate, revokeObjectURL: originalRevoke }); globalThis.fetch = originalFetch; await stopSsr() })
beforeEach(() => { calls = []; revoked = []; status = 200; session.accessToken = 't'; session.userId = 'admin' })

const ticket = { id: 't1', ownerId: 'u1', title: '제보', body: '내용', status: 'OPEN', version: 1, screen: '/tasks/:id', platform: 'web', userAgent: '<b>ua</b>', screenshots: [{ id: 'f1', width: 10, height: 20, sizeBytes: 2048, expiresAt: '2027-06-01T00:00:00Z' }] }

test('함께 온 정보는 있는 값만 이름을 붙여 돌려준다', () => {
  assert.deepEqual(ticketDetails(ticket), [['직전 화면', '/tasks/:id'], ['기기', 'web'], ['브라우저', '<b>ua</b>']])
  assert.deepEqual(ticketDetails({ title: 'x' }), [])
})

test('스크린샷은 파일로만 받고 실패는 상태 코드를 담아 던진다', async () => {
  const client = createSupportAdminClient({ request: null, fetcher: async (path) => (path.endsWith('/a%2Fb') ? new Response(PNG) : new Response('{}', { status: 404 })) })
  assert.ok((await client.screenshot('a/b')) instanceof Blob)
  await assert.rejects(client.screenshot('gone'), (error) => error.status === 404)
})

test('감사 로그의 스크린샷 열람은 이름을 가진다', () => {
  assert.equal(describeAudit({ action: 'TICKET_SCREENSHOT_VIEW', detail: {} }).label, '스크린샷 열람')
})

test('[보기]를 누를 때만 파일을 받고, 닫거나 다른 문의로 바꾸면 주소를 해제하며, 쓰던 답변은 남는다', async () => {
  const { vm } = await mount('views/admin/AdminCsView.vue')
  vm.openReply(ticket)
  vm.replying.reply = '확인 중'
  assert.equal(calls.filter((path) => path.includes('/screenshots/')).length, 0)
  await vm.openShot(ticket.screenshots[0], 1)
  assert.equal(vm.viewing.state, 'ready')
  const url = vm.viewing.url
  vm.closeShot()
  assert.deepEqual([vm.viewing, revoked, vm.replying.reply], [null, [url], '확인 중'])
  await vm.openShot(ticket.screenshots[0], 1)
  vm.replying.status = 'HOLD'
  await vm.save()
  await flush()
  assert.equal(vm.viewing, null)
  assert.equal(revoked.length, 2)
})

test('지워진 파일과 받기 실패를 구분하고, 받는 사이 닫으면 주소를 만들지 않는다', async () => {
  const { vm } = await mount('views/admin/AdminCsView.vue')
  vm.openReply(ticket)
  for (const [code, state] of [[404, 'gone'], [500, 'error']]) {
    status = code
    await vm.openShot(ticket.screenshots[0], 1)
    assert.equal(vm.viewing.state, state)
  }
  status = 200
  const pending = vm.openShot(ticket.screenshots[0], 1)
  vm.closeShot()
  await pending
  assert.equal(vm.viewing, null)
})

test('형식 정보 없이 온 스크린샷은 앞 바이트로 PNG와 JPEG를 가려 붙이고, 둘 다 아니면 받기 실패다', async () => {
  const give = (bytes) => createSupportAdminClient({ request: null, fetcher: async () => new Response(bytes) }).screenshot('f1')
  for (const [bytes, type] of [[PNG, 'image/png'], [JPEG, 'image/jpeg']]) {
    const blob = await give(bytes)
    assert.deepEqual([blob.type, new Uint8Array(await blob.arrayBuffer())], [type, bytes])
  }
  for (const bytes of ['<svg xmlns="http://www.w3.org/2000/svg"/>', '', 'GIF89a']) await assert.rejects(give(bytes), (error) => error.status === undefined)
})
