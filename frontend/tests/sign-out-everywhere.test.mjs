// "모든 기기에서 로그아웃"(보안 · 계정)이 실제로 보내는 요청, 서버가 답한 뒤에만 이 기기를 끝내는 것, 실패·취소·겹침·다른 창을 검사한다.
// 앱의 보안 저장소까지 지워지는지는 session-app.test.mjs가, 포커스와 가로 배치는 브라우저 확인이 맡는다.
import test, { after, before, beforeEach, mock } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compile } from 'vue'
import { drawn, load, mount, startSsr, stopSsr } from './helpers/ssr.mjs'
import { EN } from '../src/features/i18n/dictionary.mjs'

const SECTION = 'components/SignOutSection.vue', HERE = '/settings/security'
const REVOKE = 'DELETE /api/user/sessions', LOGOUT = 'POST /api/auth/logout', REFRESH = 'POST /api/auth/refresh'
const FAILED = '모든 기기에서 로그아웃하지 못했어요. 연결을 확인하고 다시 시도해 주세요.'
const UNKNOWN = '모든 기기에서 로그아웃됐는지 알 수 없어요. 잠시 뒤 다시 시도해 주세요.'
const flush = async () => { for (let n = 0; n < 30; n++) await new Promise((done) => setImmediate(done)) }

// ── 가짜 서버: 살아 있는 토큰만 받고, 모두 끊으면 access와 refresh가 함께 죽는다(SettingsService.revokeSessions). before로 답을 바꾸거나 붙잡는다 ──
let sent, live, count, intercept
const reply = (status, data = null) => ({ ok: status < 400, status, json: async () => ({ success: status < 400, data, message: status < 400 ? null : '서버 원문' }) })
const issue = () => { const pair = { accessToken: `access-${++count}`, refreshToken: `refresh-${count}` }; live.add(pair.accessToken).add(pair.refreshToken); return pair }
globalThis.fetch = async (url, { method = 'GET', body, headers, signal } = {}) => {
  const { pathname } = new URL(String(url), 'http://test'), call = `${method} ${pathname}`
  const given = body ? JSON.parse(body) : {}
  if (method !== 'GET') sent.push(call) // 읽기는 다른 저장소가 계정이 바뀔 때 알아서 한다
  const early = await intercept?.(call, signal)
  if (early) return early
  if (pathname === '/api/auth/login') return reply(200, { userId: given.email, email: given.email, nickname: '홍길동', role: 'USER', ...issue() })
  if (call === REFRESH) return live.delete(given.refreshToken) ? reply(200, issue()) : reply(401)
  if (call === LOGOUT) { live.delete(given.refreshToken); return reply(200) }
  if (!live.has(headers.Authorization?.slice(7))) return reply(401)
  if (call === REVOKE) { live.clear(); return { ok: true, status: 204, json: async () => { throw new SyntaxError('본문 없음') } } }
  return reply(200, null)
}
/** match인 요청의 답을 정한다. 갈래마다 한 번이 아니라 계속 그렇게 답한다. */
const answer = (match, make) => { intercept = (call, signal) => (call === match ? make(signal) : undefined) }

let auth, confirmState, canvas, outbox
before(async () => {
  await startSsr()
  auth = await load('features/auth/session.js')
  ;({ confirmState } = await load('design-system/components/tbConfirm.js'))
  canvas = await load('store/canvas.js')
  ;({ outbox } = await load('features/offline/offlineQueue.js'))
})
after(stopSsr)
beforeEach(async () => {
  sent = []; live = new Set(); count = 0; intercept = null
  outbox.state.items = []
  auth.clearSession()
  await auth.login('a@example.test', 'password-1'); await flush()
  sent = []
})
const tokens = () => ({ access: auth.session.accessToken, refresh: auth.session.refreshToken })
/** 화면을 열고 단추를 눌러 확인 창이 뜬 상태로 돌려준다. */
async function press() {
  const { vm } = await mount(SECTION, {}, HERE)
  const done = vm.signOutEverywhere()
  assert.equal(confirmState.open, true)
  return { vm, done, path: () => vm.router.currentRoute.value.path }
}
async function agree() {
  const at = await press()
  confirmState.resolve(true); await at.done; await flush()
  return at
}

test('확인하면 DELETE를 한 번 보내고, 204를 받은 뒤 이 기기를 로그아웃하고 로그인 화면으로 간다', async () => {
  let open
  answer(REVOKE, () => new Promise((done) => { open = done }))
  const before = tokens(), { path, vm } = await agree()
  assert.deepEqual(sent, [REVOKE])
  assert.deepEqual([tokens(), path(), vm.busy], [before, HERE, true], '서버가 답하기 전에는 이 기기를 그대로 둔다')
  live.clear(); open({ ok: true, status: 204, json: async () => null }); await flush()
  assert.deepEqual(sent, [REVOKE, LOGOUT])
  assert.deepEqual([auth.session.userId, auth.session.accessToken, path()], [undefined, undefined, '/auth/login'])
  assert.equal(sessionStorage.getItem('timeflow.session.v1'), '{}')
  assert.equal(auth.sessionNotice.ended, false)
  assert.deepEqual([vm.busy, vm.failure], [false, ''])
})

test('확인 창은 파괴적 확인이고, 지금 쓰는 기기도 로그아웃된다고 알린다', async () => {
  const { done } = await press()
  assert.equal(confirmState.opts.tone, 'destructive')
  assert.equal(confirmState.opts.title, '모든 기기에서 로그아웃할까요?')
  assert.match(confirmState.opts.description, /지금 쓰는 이 기기도 함께 로그아웃돼요/)
  confirmState.resolve(false); await done
})

test('실패 안내는 영어도 있다', () => {
  for (const key of [FAILED, UNKNOWN]) assert.ok(EN[key], key)
})

test('확인 창·캔버스 확인·보내지 않은 기록 창 어디서 취소해도 요청은 0건이고 로그인이 남는다', async () => {
  const before = tokens()
  const first = await press()
  confirmState.resolve(false); await first.done; await flush()
  assert.equal(first.vm.asking, false)

  canvas.boardSaving.value.state.status = 'failed'
  const second = await press()
  confirmState.resolve(true); await flush()
  assert.match(confirmState.opts.title, /저장하지 못한 캔버스 변경이 있어요/)
  confirmState.resolve(false); await second.done; await flush()
  canvas.boardSaving.value.state.status = 'idle'

  outbox.state.items = [{ seq: 1 }]
  const third = await press()
  confirmState.resolve(true); await third.done; await flush()
  assert.equal(third.vm.asking, true)
  third.vm.asking = false // 창의 닫기
  await flush()

  assert.deepEqual(sent, [])
  assert.deepEqual([tokens(), first.path(), second.path(), third.path()], [before, HERE, HERE, HERE])
})

test('보내지 않은 기록을 정리한 뒤에 DELETE를 보낸다. 그 뒤 "이 기기에서 로그아웃"은 DELETE를 보내지 않는다', async () => {
  outbox.state.items = [{ seq: 1 }]
  const { vm } = await agree()
  assert.deepEqual(sent, [])
  outbox.state.items = []
  answer(REVOKE, () => reply(409))
  await vm.finish()
  assert.deepEqual(sent, [REVOKE])
  await vm.signOutHere(); await flush()
  assert.deepEqual(sent, [REVOKE, LOGOUT])
  assert.equal(auth.session.userId, undefined)
})

const failures = {
  '서버 거절(403)': [REVOKE, () => reply(403), FAILED],
  '서버 거절(409)': [REVOKE, () => reply(409), FAILED],
  '연결 실패': [REVOKE, () => { throw new TypeError('Failed to fetch') }, FAILED],
  '서버 오류(500)': [REVOKE, () => reply(500), UNKNOWN],
  '중간 서버의 시간 초과(504)': [REVOKE, () => reply(504), UNKNOWN],
}
for (const [name, [call, make, message]] of Object.entries(failures)) {
  test(`${name}이면 이 기기도 로그아웃하지 않고 알린다`, async () => {
    answer(call, make)
    const before = tokens(), { vm, path } = await agree()
    assert.deepEqual(sent, [REVOKE])
    assert.deepEqual([vm.failure, vm.busy, tokens(), path()], [message, false, before, HERE])
    assert.equal(JSON.parse(sessionStorage.getItem('timeflow.session.v1')).userId, 'a@example.test')
  })
}

test('30초 동안 답이 없으면 됐는지 알 수 없다고 알리고 로그인이 남는다', async () => {
  answer(REVOKE, (signal) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))))
  const before = tokens()
  mock.timers.enable({ apis: ['setTimeout'] })
  try {
    const { vm, path } = await agree()
    assert.equal(vm.busy, true)
    mock.timers.tick(30000); await flush()
    assert.deepEqual([vm.failure, vm.busy, tokens(), path(), sent], [UNKNOWN, false, before, HERE, [REVOKE]])
  } finally { mock.timers.reset() }
})

test('access 토큰이 만료됐으면 갱신한 뒤 한 번 더 보내 끝내고, 만료 안내를 띄우지 않는다', async () => {
  live.delete(auth.session.accessToken)
  const { path } = await agree()
  assert.deepEqual(sent, [REVOKE, REFRESH, REVOKE, LOGOUT])
  assert.deepEqual([auth.session.userId, auth.sessionNotice.ended, path()], [undefined, false, '/auth/login'])
})

test('만료된 토큰을 갱신하다 30초가 지나면 DELETE는 반영되지 않은 것이 확실하므로 하지 못했다고 알린다', async () => {
  live.delete(auth.session.accessToken)
  answer(REFRESH, () => new Promise(() => {}))
  mock.timers.enable({ apis: ['setTimeout'] })
  try {
    const { vm } = await agree()
    mock.timers.tick(30000); await flush()
    assert.deepEqual([vm.failure, sent], [FAILED, [REVOKE, REFRESH]])
    assert.equal(auth.session.userId, 'a@example.test')
    mock.timers.tick(30000); await flush() // 갱신 자체의 제한(60초)까지 흘려 다음 시험에 남기지 않는다
  } finally { mock.timers.reset() }
})

test('이미 다른 곳에서 끊긴 로그인이면 성공했다고 옮겨 가지 않고, 로그인이 끝났다는 안내에 맡긴다', async () => {
  live.clear()
  const { vm, done, path } = await press()
  confirmState.resolve(true); await done
  for (let n = 0; n < 60 && auth.session.userId; n++) await new Promise((next) => setTimeout(next, 50)) // 다른 창의 답을 1초 기다린다
  await flush()
  assert.deepEqual([auth.sessionNotice.ended, path(), vm.failure, vm.busy], [true, HERE, '', false])
  assert.ok(!sent.includes(LOGOUT))
})

test('모두 끊은 뒤의 마지막 저장이 401과 갱신 거절을 받아도 "로그인이 끝났어요"를 띄우지 않는다', async () => {
  let last
  auth.onSignOut(async () => { last ??= (await auth.authorizedFetch('/api/settings/start', { method: 'PUT', body: '{}' })).status })
  const { path } = await agree()
  assert.deepEqual([last, sent], [401, [REVOKE, 'PUT /api/settings/start', REFRESH, LOGOUT]])
  assert.deepEqual([auth.session.userId, auth.sessionNotice.ended, path()], [undefined, false, '/auth/login'])
})

test('열려 있는 다른 창도 만료 안내 없이 함께 로그아웃된다', async () => {
  // 새 창은 window.open처럼 sessionStorage 사본으로 시작한다
  const other = await import('../src/features/auth/session.js?window=other')
  assert.equal(other.session.userId, 'a@example.test')
  await agree()
  await new Promise((done) => setTimeout(done, 50))
  assert.deepEqual([auth.session.userId, other.session.userId, other.session.refreshToken], [undefined, undefined, undefined])
  assert.deepEqual([auth.sessionNotice.ended, other.sessionNotice.ended], [false, false])
})

test('답을 기다리는 사이 다른 계정으로 로그인했으면 그 로그인을 끝내지 않는다', async () => {
  let open
  answer(REVOKE, () => new Promise((done) => { open = done }))
  const { path } = await agree()
  await auth.logout(); await auth.login('b@example.test', 'password-1')
  open({ ok: true, status: 204, json: async () => null }); await flush()
  assert.deepEqual([auth.session.userId, path()], ['b@example.test', HERE])
})

/** 실제 TbButton을 흉내 낸 요소에 그리게 엮는다. 누름 막기와 aria 속성은 이 컴포넌트가 정한다. */
async function tbButton() {
  const sfc = (await load('design-system/components/TbButton.vue')).default, slot = (_, { slots }) => slots.default?.()
  const source = readFileSync(new URL('../src/design-system/components/TbButton.vue', import.meta.url), 'utf8')
  const render = compile(source.slice(source.indexOf('<template>') + 10, source.lastIndexOf('</template>')))
  return { ...sfc, ssrRender: undefined, setup: (own, context) => ({ ...sfc.setup(own, context) }), render, components: { RouterLink: slot, AppIcon: slot } }
}
test('보내는 동안 두 단추 모두 다시 눌리지 않고, disabled가 아니라 포커스를 잃지 않으며, 실패를 바로 읽어 준다', async (t) => {
  let open
  answer(REVOKE, () => new Promise((done) => { open = done }))
  const view = await drawn(SECTION, {}, { TbButton: await tbButton(), OutboxLogoutDialog: () => null })
  t.after(() => view.app.unmount())
  const textOf = (el) => el.text + el.kids.map(textOf).join('')
  const buttons = () => view.find('button').map((el) => ({ label: textOf(el).trim(), sending: el['aria-busy'] === 'true', off: el['aria-disabled'] === 'true', native: Boolean(el.disabled) }))
  const click = (at) => view.find('button')[at].on.click({ preventDefault() {} })
  const alerts = () => view.find('p').filter((el) => el.role === 'alert').map(textOf)
  assert.deepEqual(buttons().map((b) => b.label), ['이 기기에서 로그아웃', '모든 기기에서 로그아웃'])

  click(1); await flush(); confirmState.resolve(true); await flush()
  assert.deepEqual(buttons(), [
    { label: '이 기기에서 로그아웃', sending: false, off: true, native: false },
    { label: '로그아웃하는 중', sending: true, off: false, native: false },
  ])
  click(0); click(1); await flush()
  assert.deepEqual([sent, confirmState.open], [[REVOKE], false])
  open(reply(403)); await flush()
  assert.deepEqual(alerts(), [FAILED])
  assert.deepEqual(buttons().map((b) => [b.label, b.sending, b.off]), [['이 기기에서 로그아웃', false, false], ['모든 기기에서 로그아웃', false, false]])

  // 다시 시도하면 앞 안내를 먼저 지워, 같은 안내가 다시 나와도 새로 읽힌다
  click(1); await flush(); confirmState.resolve(true); await flush()
  assert.deepEqual([alerts(), sent], [[], [REVOKE, REVOKE]])
  open(reply(403)); await flush()
  assert.deepEqual(alerts(), [FAILED])
})

test('보내는 요청이 API 계약에 본문 없는 204로 있고, 무엇을 끝내는지 적혀 있다', () => {
  const api = JSON.parse(readFileSync(new URL('../../docs/api/frontend-backend-2026-10-10/openapi.json', import.meta.url), 'utf8'))
  const operation = api.paths['/api/user/sessions'].delete
  assert.deepEqual(Object.keys(operation.responses).filter((status) => status < 400), ['204'])
  assert.match(operation.description ?? '', /지금 기기/)
})
