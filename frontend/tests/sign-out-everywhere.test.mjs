// "모든 기기에서 로그아웃"(보안 · 계정)이 실제로 보내는 요청, 서버가 답한 뒤에만 이 기기를 끝내는 것, 실패·취소·겹침·다른 창을 검사한다.
// 화면을 떠나 있어도 진행 상태와 실패를 아는지, 지우기로 한 기록이 언제 지워지는지도 여기서 본다. 앱의 보안 저장소까지 지워지는지는 session-app.test.mjs가, 포커스와 가로 배치는 브라우저 확인이 맡는다.
import test, { after, before, beforeEach, mock } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compile, h, watch } from 'vue'
import { drawn, load, mount, render, startSsr, stopSsr } from './helpers/ssr.mjs'
import { EN } from '../src/features/i18n/dictionary.mjs'

const SECTION = 'components/SignOutSection.vue', HERE = '/settings/security'
const REVOKE = 'DELETE /api/user/sessions', LOGOUT = 'POST /api/auth/logout', REFRESH = 'POST /api/auth/refresh'
const FAILED = '모든 기기에서 로그아웃하지 못했어요. 연결을 확인하고 다시 시도해 주세요.'
const REFUSED = '모든 기기에서 로그아웃하지 못했어요. 잠시 뒤 다시 시도해 주세요.'
const UNKNOWN = '모든 기기에서 로그아웃됐는지 알 수 없어요. 잠시 뒤 다시 시도해 주세요.'
const ENDED = '모든 기기에서 로그아웃됐는지 알 수 없어요. 다시 로그인한 뒤 한 번 더 눌러 주세요.'
const KEPT = '로그아웃했지만 보내지 않은 기록을 이 기기에서 지우지 못했어요.'
const EXPIRED = '로그인이 끝났어요.'
const flush = async () => { for (let n = 0; n < 30; n++) await new Promise((done) => setImmediate(done)) }
const until = async (check) => { for (let n = 0; n < 60 && !check(); n++) await new Promise((next) => setTimeout(next, 50)); await flush() }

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

let auth, confirmState, canvas, outbox, queue, everywhere
before(async () => {
  await startSsr()
  auth = await load('features/auth/session.js')
  ;({ confirmState } = await load('design-system/components/tbConfirm.js'))
  canvas = await load('store/canvas.js')
  queue = await load('features/offline/offlineQueue.js'); ({ outbox } = queue)
  ;({ everywhere } = await load('features/auth/logoutEverywhere.js'))
})
after(stopSsr)
beforeEach(async () => {
  sent = []; live = new Set(); count = 0; intercept = null
  outbox.state.items = []
  auth.clearSession()
  await auth.login('a@example.test', 'password-1'); await flush()
  sent = []
})
/** 답을 기다리는 요청을 하나 붙잡아 두고, 답을 보내는 함수를 준다. */
function hold(match = REVOKE) { let open; answer(match, () => new Promise((done) => { open = done })); return (response) => open(response) }
const done204 = () => { live.clear(); return { ok: true, status: 204, json: async () => null } }
/** 셸(App.vue)이 그 화면에서 보이는 알림 글. */
const shell = async (path) => ((await render('App.vue', {}, path)).match(/<p class="callout session-ended"[^>]*>[\s\S]*?<\/p>/g) ?? []).map((html) => html.replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim())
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
  const before = tokens(), { path } = await agree()
  assert.deepEqual(sent, [REVOKE])
  assert.deepEqual([tokens(), path(), everywhere.busy], [before, HERE, true], '서버가 답하기 전에는 이 기기를 그대로 둔다')
  live.clear(); open({ ok: true, status: 204, json: async () => null }); await flush()
  assert.deepEqual(sent, [REVOKE, LOGOUT])
  assert.deepEqual([auth.session.userId, auth.session.accessToken, path()], [undefined, undefined, '/auth/login'])
  assert.equal(sessionStorage.getItem('timeflow.session.v1'), '{}')
  assert.equal(auth.sessionNotice.ended, false)
  assert.deepEqual([everywhere.busy, everywhere.failure], [false, ''])
})

test('확인 창은 파괴적 확인이고, 지금 쓰는 기기도 로그아웃된다고 알린다', async () => {
  const { done } = await press()
  assert.equal(confirmState.opts.tone, 'destructive')
  assert.equal(confirmState.opts.title, '모든 기기에서 로그아웃할까요?')
  assert.match(confirmState.opts.description, /지금 쓰는 이 기기도 함께 로그아웃돼요/)
  confirmState.resolve(false); await done
})

test('실패 안내는 영어도 있다', () => {
  for (const key of [FAILED, REFUSED, UNKNOWN, ENDED, KEPT]) assert.ok(EN[key], key)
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
  '서버 거절(403)': [REVOKE, () => reply(403), REFUSED],
  '서버 거절(409)': [REVOKE, () => reply(409), REFUSED],
  '연결 실패': [REVOKE, () => { throw new TypeError('Failed to fetch') }, FAILED],
  '서버 오류(500)': [REVOKE, () => reply(500), UNKNOWN],
  '중간 서버의 시간 초과(504)': [REVOKE, () => reply(504), UNKNOWN],
}
for (const [name, [call, make, message]] of Object.entries(failures)) {
  test(`${name}이면 이 기기도 로그아웃하지 않고 알린다`, async () => {
    answer(call, make)
    const before = tokens(), { path } = await agree()
    assert.deepEqual(sent, [REVOKE])
    assert.deepEqual([everywhere.failure, everywhere.busy, tokens(), path()], [message, false, before, HERE])
    assert.equal(JSON.parse(sessionStorage.getItem('timeflow.session.v1')).userId, 'a@example.test')
  })
}

test('30초 동안 답이 없으면 됐는지 알 수 없다고 알리고 로그인이 남는다', async () => {
  answer(REVOKE, (signal) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))))
  const before = tokens()
  mock.timers.enable({ apis: ['setTimeout'] })
  try {
    const { path } = await agree()
    assert.equal(everywhere.busy, true)
    mock.timers.tick(30000); await flush()
    assert.deepEqual([everywhere.failure, everywhere.busy, tokens(), path(), sent], [UNKNOWN, false, before, HERE, [REVOKE]])
  } finally { mock.timers.reset() }
})

test('access 토큰이 만료됐으면 갱신한 뒤 한 번 더 보내 끝내고, 만료 안내를 띄우지 않는다', async () => {
  live.delete(auth.session.accessToken)
  const { path } = await agree()
  await until(() => path() === '/auth/login')
  assert.deepEqual(sent, [REVOKE, REFRESH, REVOKE, LOGOUT])
  assert.deepEqual([auth.session.userId, auth.sessionNotice.ended, path()], [undefined, false, '/auth/login'])
})

test('만료된 토큰을 갱신하다 30초가 지나면 DELETE는 반영되지 않은 것이 확실하므로 하지 못했다고 알린다', async () => {
  live.delete(auth.session.accessToken)
  answer(REFRESH, () => new Promise(() => {}))
  mock.timers.enable({ apis: ['setTimeout'] })
  try {
    await agree()
    // 갱신은 다른 창에 묻고 200ms 뒤에 보낸다
    mock.timers.tick(200); await flush()
    mock.timers.tick(30000); await flush()
    assert.deepEqual([everywhere.failure, sent], [FAILED, [REVOKE, REFRESH]])
    assert.equal(auth.session.userId, 'a@example.test')
    mock.timers.tick(30000); await flush() // 갱신 자체의 제한(60초)까지 흘려 다음 시험에 남기지 않는다
  } finally { mock.timers.reset() }
})

/** 이 기기의 로그인만 서버에서 끝났다. 갱신이 거절된 뒤 다른 창의 답을 1초 기다린다. */
test('이 기기의 로그인만 이미 끝났으면 다른 기기까지 끊었는지 알 수 없다고 알리고, "로그인이 끝났어요"와 겹쳐 알리지 않는다', async () => {
  live.clear()
  const { path } = await agree()
  await until(() => !auth.session.userId)
  assert.deepEqual([everywhere.failure, everywhere.busy, path()], [ENDED, false, HERE])
  assert.deepEqual(sent, [REVOKE, REFRESH])
  for (const at of [HERE, '/tasks']) assert.deepEqual(await shell(at), [`${ENDED} 로그인 닫기`], at)
  const login = await render('views/auth/LoginView.vue', {}, '/auth/login')
  assert.deepEqual([login.includes(ENDED), login.includes(EXPIRED)], [true, false])
  // 다시 로그인하면 할 일을 알았으니 지운다. 그 뒤의 만료는 평소 안내로 알린다
  await auth.login('a@example.test', 'password-1')
  assert.deepEqual([everywhere.failure, await shell('/tasks')], ['', []])
  auth.clearSession(); auth.sessionNotice.ended = true
  assert.match((await shell('/tasks'))[0], /^로그인이 끝났어요/)
})

test('로그인이 끝난 순간부터 "로그인이 끝났어요"가 먼저 나왔다 바뀌지 않는다', async () => {
  live.clear()
  const seen = [], stop = watch(() => auth.sessionNotice.ended && (everywhere.failure || EXPIRED), (text) => { if (text) seen.push(text) }, { flush: 'sync' })
  await agree(); await until(() => !auth.session.userId); stop()
  assert.deepEqual([...new Set(seen)], [ENDED])
})

test('확인 창이 떠 있는 사이 로그인이 끝났으면 요청을 보내지 않고 알린다', async () => {
  const { done, path } = await press()
  auth.clearSession(); sent = []
  confirmState.resolve(true); await done; await flush()
  assert.deepEqual([sent, everywhere.failure, everywhere.busy, path()], [[], ENDED, false, HERE])
  assert.deepEqual(await shell(HERE), [`${ENDED} 로그인 닫기`])
})

test('보내지 않은 기록 창이 떠 있는 사이 로그인이 끝나 창이 사라져도 알린다. 이 기기만 로그아웃하려던 것이면 알리지 않는다', async (t) => {
  const view = await drawn(SECTION, {}, { TbButton: await tbButton(), OutboxLogoutDialog: { props: ['clearLater'], render() { return h('dialog', { later: this.clearLater }) } } })
  t.after(() => view.app.unmount())
  const click = (at) => view.find('button')[at].on.click({ preventDefault() {} })
  for (const [at, message] of [[0, ''], [1, ENDED]]) {
    await auth.login('a@example.test', 'password-1'); await flush()
    outbox.state.items = [{ seq: 1 }]
    click(at); await flush(); confirmState.resolve?.(true); await flush()
    assert.deepEqual(view.find('dialog').map((el) => el.later), [at === 1], '모든 기기에서 로그아웃할 때만 지우기를 뒤로 미룬다')
    sent = []; auth.clearSession(); await flush()
    assert.deepEqual([view.find('dialog').length, sent, everywhere.failure], [0, [], message])
  }
})

test('서버가 끊었다고 답했으면, 그 전에 이 창의 로그인이 끝났어도 된 것으로 보고 로그인 화면으로 간다', async () => {
  const open = hold(), { path } = await agree()
  auth.clearSession(); auth.sessionNotice.ended = true
  open(done204()); await flush()
  assert.deepEqual([path(), everywhere.failure, everywhere.busy, auth.sessionNotice.ended, sent], ['/auth/login', '', false, false, [REVOKE]])
})

test('보내는 중에 화면을 떠났다 돌아오면 두 단추가 잠겨 있고, 떠난 사이 실패했으면 셸이 알리고 돌아온 화면에 안내가 있다', async () => {
  const stubs = { TbButton: await tbButton(), OutboxLogoutDialog: () => null }, open = hold()
  const buttons = (view) => view.find('button').map((el) => [el['aria-busy'] === 'true', el['aria-disabled'] === 'true'])
  const alerts = (view) => view.find('p').filter((el) => el.role === 'alert').length
  const first = await drawn(SECTION, {}, stubs)
  first.find('button')[1].on.click({ preventDefault() {} }); await flush(); confirmState.resolve(true); await flush()
  first.app.unmount()
  assert.deepEqual(await shell('/tasks'), [])

  const second = await drawn(SECTION, {}, stubs)
  assert.deepEqual([buttons(second), alerts(second)], [[[false, true], [true, false]], 0])
  for (const el of second.find('button')) el.on.click({ preventDefault() {} })
  await flush()
  assert.deepEqual([sent, confirmState.open], [[REVOKE], false])
  second.app.unmount()
  open(reply(500)); await flush()

  assert.deepEqual(await shell('/tasks'), [`${UNKNOWN} 닫기`])
  assert.deepEqual(await shell(HERE), [], '보안 · 계정에서는 그 자리의 안내 하나만 보인다')
  const third = await drawn(SECTION, {}, stubs)
  assert.deepEqual([buttons(third), alerts(third)], [[[false, false], [false, false]], 1])
  third.app.unmount()
})

test('보내는 중에 화면을 떠난 뒤 성공하면 로그인 화면으로 간다', async () => {
  const open = hold(), { vm, path } = await agree()
  await vm.router.push('/tasks')
  open(done204()); await flush()
  assert.deepEqual([path(), auth.session.userId, await shell('/tasks')], ['/auth/login', undefined, []])
})

test('앞 계정의 진행 상태와 실패는 다음 계정에 보이지 않고, 늦게 온 실패도 남지 않는다', async () => {
  const open = hold()
  await agree()
  assert.equal(everywhere.busy, true)
  await auth.logout(); await auth.login('b@example.test', 'password-1')
  assert.deepEqual([everywhere.busy, everywhere.failure], [false, ''])
  open(reply(500)); await flush()
  assert.deepEqual([everywhere.busy, everywhere.failure, await shell('/tasks')], [false, '', []])

  answer(REVOKE, () => reply(500))
  await agree()
  assert.equal(everywhere.failure, UNKNOWN)
  await auth.login('c@example.test', 'password-1')
  assert.deepEqual([everywhere.failure, await shell('/tasks')], ['', []])
})

test('답이 오기 전에 로그인이 끝나 같은 계정으로 다시 로그인하면 바로 다시 누를 수 있고, 늦게 온 답이 새 로그인도 그 기록도 건드리지 않는다', async () => {
  for (const late of [done204, () => reply(500)]) {
    const open = hold(), { path, vm } = await press().then(async (at) => { outbox.state.items = [{ seq: 1 }]; confirmState.resolve(true); await at.done; return at })
    let cleared = 0
    void vm.finish(async () => { cleared++ }); await flush()
    auth.clearSession(); auth.sessionNotice.ended = true
    assert.deepEqual(await shell('/tasks'), [`${ENDED} 로그인 닫기`])
    await auth.login('a@example.test', 'password-1')
    const before = tokens(), state = [everywhere.busy, everywhere.failure]
    assert.deepEqual(state, [false, UNKNOWN], '앞 요청이 됐는지 모르므로 말없이 버리지 않는다')
    open(late()); await flush()
    assert.deepEqual([tokens(), path(), [everywhere.busy, everywhere.failure], cleared], [before, HERE, state, 0])
  }
})

test('실패 안내가 남은 채 나중에 로그인이 끝나면, 지난 실패가 아니라 로그인이 끝났다고 알린다', async () => {
  answer(REVOKE, () => reply(500))
  await agree()
  assert.deepEqual(await shell('/tasks'), [`${UNKNOWN} 닫기`])
  auth.clearSession(); auth.sessionNotice.ended = true
  assert.match((await shell('/tasks'))[0], /^로그인이 끝났어요/)
})

test('"지우고 로그아웃"은 서버가 끊었다고 답한 뒤에만 지운다. 실패하면 기록도 남겨 둔 설정도 그대로고, 지운 것으로 표시하지 않는다', async () => {
  const wiped = [], kept = async () => [(await outbox.refresh()).length, (await queue.settingsStorage.list('a@example.test')).length]
  queue.onOutboxClear((owner) => { wiped.push([owner, [...sent]]) })
  answer('POST /api/memos', () => reply(503))
  await outbox.enqueue({ kind: 'memo', op: 'create', body: { title: '보내지 않은 메모' } })
  await queue.settingsStorage.put({ owner: 'a@example.test', seq: 'start', body: {} })
  const { vm } = await agree()
  assert.deepEqual([vm.asking, vm.all], [true, true])
  const emitted = [], dialog = await mount('components/OutboxLogoutDialog.vue', { clearLater: true, onLogout: (...given) => emitted.push(given) })
  await dialog.vm.clearThenLogout()
  assert.deepEqual([emitted.length, await kept(), wiped], [1, [1, 1], []])

  answer(REVOKE, () => reply(500)); sent = []
  await vm.finish(...emitted[0])
  assert.deepEqual([everywhere.failure, await kept(), wiped, sent], [UNKNOWN, [1, 1], [], [REVOKE]])

  intercept = null; sent = []
  await vm.finish(...emitted[0])
  assert.deepEqual(wiped, [['a@example.test', [REVOKE]]], '끊은 뒤, 이 기기를 로그아웃하기 전에 어느 계정인지 정한다')
  assert.equal(auth.session.userId, undefined)
  await auth.login('a@example.test', 'password-1')
  assert.deepEqual(await kept(), [0, 0])
})

/** 계정에 보내지 않은 메모와 남겨 둔 설정을 하나씩 둔다. 설정은 personaStart가 로그인 때 읽어 정리하지 않게 없는 구역으로 둔다. */
async function leaveUnsent(owner) {
  await outbox.enqueue({ kind: 'memo', op: 'create', body: { title: '보내지 않은 메모' } })
  await queue.settingsStorage.put({ owner, seq: 'other', body: {} })
}
/** 그 계정으로 다시 들어와 기기에 남은 것을 센다. 남은 메모는 서버가 받지 않아 그대로 있다. */
async function unsentOf(owner) {
  answer('POST /api/memos', () => reply(503))
  if (auth.session.userId !== owner) await auth.login(owner, 'password-1')
  await flush()
  return [(await outbox.refresh()).length, (await queue.settingsStorage.list(owner)).length]
}
test('서버가 끊은 뒤 답이 오기 전에 로그인이 끝나거나 다른 계정으로 바뀌어도, 지우기로 한 계정의 것만 지운다', async () => {
  for (const next of [null, 'b@example.test']) {
    assert.deepEqual(await unsentOf('a@example.test'), [0, 0])
    await leaveUnsent('a@example.test')
    const open = hold(), { vm, path } = await agree()
    void vm.finish(outbox.clear); await flush()
    auth.clearSession(); auth.sessionNotice.ended = true // 그사이 다른 요청의 갱신이 거절됐다
    if (next) { await auth.login(next, 'password-1'); await flush(); await leaveUnsent(next) }
    const kept = tokens()
    open({ ok: true, status: 204, json: async () => null }); await flush()
    assert.deepEqual([tokens(), path(), everywhere.failure, auth.sessionNotice.ended], [kept, next ? HERE : '/auth/login', '', false])
    if (next) assert.deepEqual(await unsentOf(next), [1, 1], '새 계정의 것은 그대로다')
    assert.deepEqual(await unsentOf('a@example.test'), [0, 0])
  }
})

// null은 로그인이 끝난 것이다. 마지막에 어느 계정인지는 상관없다
const again = [['a'], ['a', null], ['a', 'b'], ['b', 'a', null], ['b', 'a', 'b']]
for (const steps of again) test(`늦게 온 성공 답은 그사이 다시 로그인해 쓴 메모와 지금 로그인을 건드리지 않는다: ${steps.map((step) => step ?? '로그아웃').join(' → ')}`, async (t) => {
  const ids = steps.map((step) => step && `${step}@example.test`), owners = [...new Set(ids.filter(Boolean))]
  t.after(async () => { for (const id of owners) await outbox.clear(id) })
  outbox.state.items = [{ seq: 1 }]
  const open = hold(), { vm, path } = await agree()
  void vm.finish(outbox.clear); await flush()
  auth.clearSession(); auth.sessionNotice.ended = true
  for (const id of ids) {
    if (!id) { auth.clearSession(); continue }
    await auth.login(id, 'password-1'); await flush()
    if (!(await outbox.refresh()).length) await leaveUnsent(id)
  }
  const kept = [tokens(), everywhere.failure, everywhere.busy]
  open({ ok: true, status: 204, json: async () => null }); await flush()
  assert.deepEqual([tokens(), everywhere.failure, everywhere.busy], kept)
  assert.deepEqual([auth.session.userId, path()], [ids.at(-1) ?? undefined, HERE])
  for (const id of owners) assert.deepEqual(await unsentOf(id), [1, 1], id)
})

test('지우지 못했으면 로그아웃은 끝내고, 로그인 화면과 안내 줄이 그 사실만 알린다', async () => {
  await leaveUnsent('a@example.test')
  const { vm, path } = await agree(), { remove } = queue.settingsStorage
  queue.settingsStorage.remove = async () => { throw new Error('저장소 오류') }
  try { await vm.finish(outbox.clear) } finally { queue.settingsStorage.remove = remove }
  assert.deepEqual([auth.session.userId, path(), everywhere.failure, everywhere.busy], [undefined, '/auth/login', KEPT, false])
  const login = await render('views/auth/LoginView.vue', {}, '/auth/login')
  assert.deepEqual([login.includes(KEPT), login.includes(EXPIRED)], [true, false])
  assert.deepEqual(await shell('/tasks'), [`${KEPT} 로그인 닫기`])
  assert.deepEqual((await unsentOf('a@example.test')).at(1), 1)
  assert.equal(everywhere.failure, '')
  await queue.settingsStorage.remove('a@example.test', 'other')
})

test('앞 계정의 기록을 지우지 못한 것은 그사이 로그인한 다음 계정에 보이지 않는다', async () => {
  outbox.state.items = [{ seq: 1 }]
  const { vm, path } = await agree()
  let fail
  void vm.finish(() => new Promise((_, reject) => { fail = () => reject(new Error('저장소 오류')) })); await flush()
  await auth.login('b@example.test', 'password-1')
  fail(); await flush()
  assert.deepEqual([auth.session.userId, everywhere.failure, everywhere.busy, auth.sessionNotice.ended, path()], ['b@example.test', '', false, false, HERE])
})

test('지우기가 오래 걸려도 이 기기의 로그아웃을 붙잡지 않는다', async () => {
  const { logoutEverywhere } = await load('features/auth/logoutEverywhere.js')
  let cleared, left = false
  void logoutEverywhere(() => new Promise((done) => { cleared = done })).then((value) => { left = value })
  await flush()
  assert.deepEqual([auth.session.userId, left, sent], [undefined, false, [REVOKE, LOGOUT]])
  cleared(); await flush()
  assert.equal(left, true)
})

test('이 기기에서 로그아웃과 채팅의 "지우고 로그아웃"은 지금처럼 다 지운 뒤에 로그아웃한다', async () => {
  const order = [], real = outbox.clear
  outbox.clear = async () => { await flush(); order.push('지움') }
  try {
    const { vm } = await mount('components/OutboxLogoutDialog.vue', { onLogout: (...given) => order.push(['로그아웃', ...given]) })
    await vm.clearThenLogout()
  } finally { outbox.clear = real }
  assert.deepEqual(order, ['지움', ['로그아웃']])
  assert.match(readFileSync(new URL('../src/features/chat/views/ChatWorkspace.vue', import.meta.url), 'utf8'), /<OutboxLogoutDialog v-if="confirmSignOut" @logout="finishSignOut" @close/)
})

test('모두 끊은 뒤의 마지막 저장이 401과 갱신 거절을 받아도 "로그인이 끝났어요"를 띄우지 않는다', async () => {
  let last
  auth.onSignOut(async () => { last ??= (await auth.authorizedFetch('/api/settings/start', { method: 'PUT', body: '{}' })).status })
  const { path } = await agree()
  await until(() => path() === '/auth/login')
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
  assert.deepEqual(alerts(), [REFUSED])
  assert.deepEqual(buttons().map((b) => [b.label, b.sending, b.off]), [['이 기기에서 로그아웃', false, false], ['모든 기기에서 로그아웃', false, false]])

  // 다시 시도하면 앞 안내를 먼저 지워, 같은 안내가 다시 나와도 새로 읽힌다
  click(1); await flush(); confirmState.resolve(true); await flush()
  assert.deepEqual([alerts(), sent], [[], [REVOKE, REVOKE]])
  open(reply(403)); await flush()
  assert.deepEqual(alerts(), [REFUSED])
})

test('보내는 요청이 API 계약에 본문 없는 204로 있고, 무엇을 끝내는지 적혀 있다', () => {
  const api = JSON.parse(readFileSync(new URL('../../docs/api/frontend-backend-2026-10-10/openapi.json', import.meta.url), 'utf8'))
  const operation = api.paths['/api/user/sessions'].delete
  assert.deepEqual(Object.keys(operation.responses).filter((status) => status < 400), ['204'])
  assert.match(operation.description ?? '', /지금 기기/)
})

// ── 스스로 로그아웃했으면 로그인이 먼저 끝나며 보관한 글도 남기지 않는다(DEC-343) ──
/** 적던 글이 있는 화면과 다른 창을 두고 run을 돌린다. heard는 다른 창이 받은 로그아웃 알림의 계정이다. */
async function writing(run) {
  const K = await load('features/auth/keptDrafts.mjs'), { logoutEverywhere } = await load('features/auth/logoutEverywhere.js')
  const heard = [], peer = new BroadcastChannel('timeflow.auth.v1'), owner = auth.session.userId
  peer.onmessage = ({ data }) => { if (data.type === 'logout') heard.push(data.userId) }
  K.KEPT_FIELDS.note = ['title']
  const stop = K.registerKept({ key: () => 'note:1', path: () => '/', label: () => '글', read: () => ({ data: { title: '글' } }) })
  // 서버의 로그인이 끝난 뒤 다른 요청이 거절된다
  const refused = async () => { live.clear(); await auth.authorizedFetch('/api/any').catch(() => {}); await flush() }
  try { await run({ logoutEverywhere, heard, owner, refused, kept: () => K.kept.entries.length }) }
  finally { stop(); peer.close(); K.discardKept(owner); delete K.KEPT_FIELDS.note }
}
test('이미 끝난 로그인에서 모든 기기에서 로그아웃을 눌러도 보관한 글이 남지 않는다', () => writing(async (t) => {
  live.clear()
  assert.equal(await t.logoutEverywhere(), false)
  await flush()
  assert.deepEqual([auth.session.userId, everywhere.failure, t.kept(), t.heard], [undefined, ENDED, 0, []])
}))
test('서버가 끊었다는 답보다 다른 요청의 거절이 먼저 와도 보관한 글을 지우고 다른 창에 알린다', () => writing(async (t) => {
  const release = hold(), leaving = t.logoutEverywhere()
  await flush(); await t.refused()
  assert.deepEqual([auth.session.userId, t.kept()], [undefined, 1])
  release(done204())
  assert.equal(await leaving, true)
  await until(() => t.heard.length)
  assert.deepEqual([t.kept(), t.heard], [0, [t.owner]])
}))
test('답을 기다리는 사이 같은 계정으로 다시 로그인했으면 그 로그인에서 보관한 글은 둔다', () => writing(async (t) => {
  const release = hold(), leaving = t.logoutEverywhere()
  await flush(); await t.refused()
  await auth.login('a@example.test', 'password-1'); await flush(); await t.refused()
  release(done204()); await leaving; await flush()
  assert.deepEqual([auth.session.userId, t.kept(), t.heard], [undefined, 1, []])
}))
for (const [at, name, failure] of [[-1, '모든 기기에서', ENDED], [0, '이 기기에서', '']]) test(`${name} 로그아웃하려고 기록 창에서 고르는 사이 로그인이 끝나도 보관한 글이 남지 않는다`, () => writing(async (t) => {
  outbox.state.items = [{ id: 'q1' }]
  const Dialog = { render: () => h('dialog') }
  const view = await drawn(SECTION, {}, { TbButton: await tbButton(), OutboxLogoutDialog: Dialog }, [{ install(app) { app.config.warnHandler = () => {} } }])
  view.find('button').at(at).on.click(); await flush()
  if (confirmState.open) confirmState.resolve(true); await flush()
  assert.equal(view.find('dialog').length, 1)
  await t.refused(); await flush()
  assert.deepEqual([auth.session.userId, t.kept(), everywhere.failure, t.heard], [undefined, 0, failure, at === 0 ? [t.owner] : []])
  view.app.unmount()
}))
for (const [at, name, failure] of [[-1, '모든 기기에서', ENDED], [0, '이 기기에서', '']]) for (const waiting of [false, true]) test(`${name} 로그아웃하려고 캔버스 확인을 고르는 사이 로그인이 끝나도 보관한 글이 남지 않는다(보내지 않은 기록 ${waiting ? '있음' : '없음'})`, () => writing(async (t) => {
  outbox.state.items = waiting ? [{ id: 'q1' }] : []
  canvas.boardSaving.value.state.status = 'failed'
  const went = [], { createRouter, createMemoryHistory } = await import('vue-router')
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:all(.*)*', component: { render: () => null } }] })
  router.afterEach((to) => went.push(to.path))
  const view = await drawn(SECTION, {}, { TbButton: await tbButton(), OutboxLogoutDialog: { render: () => h('dialog') } }, [router, { install(app) { app.config.warnHandler = () => {} } }])
  view.find('button').at(at).on.click(); await flush()
  if (at === -1) { confirmState.resolve(true); await flush() }
  assert.match(confirmState.opts.title, /저장하지 못한 캔버스 변경이 있어요/)
  await t.refused()
  assert.deepEqual([auth.session.userId, t.kept()], [undefined, 1])
  confirmState.resolve(true); await flush()
  assert.deepEqual([t.kept(), everywhere.failure, view.find('dialog').length, t.heard], [0, failure, 0, at === 0 ? [t.owner] : []])
  canvas.boardSaving.value.state.status = 'idle'
  view.app.unmount()
}))

test('"지우고 로그아웃"에서 지우지 못하면 로그아웃하지 않고, 창 안에서 이유와 다시 할 방법을 알린다', async () => {
  const KEEPS = '보내지 않은 기록을 지우지 못해 로그아웃하지 않았어요. 잠시 뒤 다시 눌러 주세요.'
  const real = outbox.clear
  outbox.clear = async () => { throw new Error('저장소를 열 수 없음') }
  const emitted = []
  try {
    const { vm } = await mount('components/OutboxLogoutDialog.vue', { onLogout: (...given) => emitted.push(given) })
    await vm.clearThenLogout()
    assert.deepEqual([emitted, vm.notice, vm.busy], [[], KEEPS, ''])
    outbox.clear = real
    await vm.clearThenLogout()
    assert.deepEqual([emitted.length, vm.notice], [1, ''])
  } finally { outbox.clear = real }
  assert.ok(EN[KEEPS])
})

test('서버가 거절한 실패는 연결 이야기를 하지 않고, 서버에 닿지 못한 실패만 연결을 확인하라고 한다', async () => {
  for (const [make, text] of [[() => reply(403), REFUSED], [() => reply(409), REFUSED], [() => Promise.reject(new TypeError('Failed to fetch')), FAILED]]) {
    answer(REVOKE, make)
    await agree()
    assert.equal(everywhere.failure, text)
    assert.ok(auth.session.userId)
  }
})

test('로그아웃 단추 두 개를 담은 구역의 이름은 "로그아웃"이다', async () => {
  assert.match(await render(SECTION, {}, HERE), /<div id="sign-out-title" class="section-label"[^>]*>로그아웃<\/div>/)
})
