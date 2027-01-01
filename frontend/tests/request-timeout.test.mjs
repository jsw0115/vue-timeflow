// API 요청이 30초 안에 끝나고(토큰 갱신·재시도·본문까지), 시간 초과가 중복 저장이나 로그아웃으로 이어지지 않는지 검사한다(IMP-058 (7)).
import test, { after, beforeEach, mock } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const tab = new Map()
globalThis.sessionStorage = { getItem: (key) => tab.get(key) ?? null, setItem: (key, value) => tab.set(key, String(value)), removeItem: (key) => tab.delete(key) }
const originalFetch = globalThis.fetch
const { apiRequest } = await import('../src/features/auth/apiRequest.js')
const { session, sessionNotice, authorizedFetch, clearSession, login, logout, signup } = await import('../src/features/auth/session.js')

const reply = (status, data) => new Response(status === 204 ? null : JSON.stringify({ success: status < 400, data, message: '안내' }), { status })
const flush = async () => { for (let i = 0; i < 20; i++) await new Promise(setImmediate) }
const wait = async (ms) => { mock.timers.tick(ms); await flush() }
/** 브라우저의 fetch처럼 signal이 끊기면 AbortError로 끝난다. */
const hang = (signal) => new Promise((_, reject) => {
  const stop = () => reject(new DOMException('aborted', 'AbortError'))
  if (signal?.aborted) stop(); else signal?.addEventListener('abort', stop)
})
let calls = []
const answer = (fn) => { globalThis.fetch = async (url, options = {}) => { calls.push({ url: String(url), options }); return fn(String(url), options) } }
const refreshes = () => calls.filter((call) => call.url.endsWith('/api/auth/refresh'))
async function follow(promise) {
  const seen = { state: 'pending' }
  promise.then((value) => Object.assign(seen, { state: 'done', value }), (error) => Object.assign(seen, { state: 'failed', error }))
  await flush()
  return seen
}
/** 갱신은 다른 창에 묻고 200ms 뒤에 보낸다. */
const asked = () => wait(200)
const timedOut = (seen, note) => assert.deepEqual([seen.state, seen.error?.status, seen.error?.timeout], ['failed', 504, true], note)

mock.timers.enable({ apis: ['setTimeout'] })
after(() => { mock.timers.reset(); globalThis.fetch = originalFetch; delete globalThis.sessionStorage })
beforeEach(() => { calls = []; sessionNotice.ended = false; Object.assign(session, { accessToken: 'a1', refreshToken: 'r1', userId: 'u1' }) })

test('30초 동안 응답이 없으면 요청을 끊는다. 쓰기는 저장 실패로 단정하지 않고 반영됐는지 확인하라고 알린다', async () => {
  answer((url, { signal }) => hang(signal))
  for (const method of [undefined, 'GET', 'POST', 'PUT', 'PATCH', 'DELETE']) {
    const seen = await follow(apiRequest('/api/tasks', method ? { method } : {}))
    await wait(29999)
    assert.equal(seen.state, 'pending', method)
    await wait(1)
    // 504는 연결 끊김(status 없음)·401·확실한 거절(4xx)로 읽히지 않는다
    timedOut(seen, method)
    if (!method || method === 'GET') assert.match(seen.error.message, /요청을 끝냈어요.*다시 시도/)
    else { assert.match(seen.error.message, /이미 반영됐는지 확인/); assert.doesNotMatch(seen.error.message, /못했|실패/) }
    assert.equal(calls.pop().options.signal.aborted, true, '서버로 간 요청도 끊는다')
    assert.equal(calls.length, 0, '저절로 다시 보내지 않는다')
  }
})

test('응답 머리만 오고 본문이 멈춰도 끝난다', async () => {
  answer((url, { signal }) => ({ ok: true, status: 200, json: () => hang(signal) }))
  const seen = await follow(apiRequest('/api/tasks'))
  await wait(30000)
  timedOut(seen)
})

test('401 뒤 다시 보낸 요청이 멈추면 처음부터 30초에 끝난다', async () => {
  answer((url, { signal, headers }) => {
    if (url.endsWith('/refresh')) return reply(200, { accessToken: 'a2', refreshToken: 'r2' })
    return headers.Authorization === 'Bearer a2' ? hang(signal) : reply(401)
  })
  const seen = await follow(apiRequest('/api/tasks'))
  await asked()
  assert.equal(calls.length, 3)
  await wait(29800)
  timedOut(seen)
})

/** 갱신의 답을 원하는 때에 준다. signal이 끊기면 브라우저의 fetch처럼 끝난다. */
function lateRefresh(rest = () => reply(401)) {
  const late = {}
  answer((url, options) => (url.endsWith('/refresh')
    ? Promise.race([hang(options.signal), new Promise((resolve, reject) => { late.reply = (status, data) => resolve(reply(status, data)); late.fail = () => reject(new TypeError('Failed to fetch')) })])
    : rest(url, options)))
  return late
}

test('토큰 갱신이 30초를 넘으면 부른 쪽만 시간 초과로 끝난다. 갱신은 끊거나 겹쳐 보내지 않고, 늦게 온 토큰을 저장해 다음 요청이 쓴다', async () => {
  const late = lateRefresh((url, { headers }) => reply(headers.Authorization === 'Bearer a2' ? 200 : 401, 'ok'))
  const first = await follow(apiRequest('/api/tasks', { method: 'POST', body: '{}' }))
  await wait(10000)
  const second = await follow(apiRequest('/api/memos'))
  await wait(20000)
  timedOut(first); assert.equal(second.state, 'pending')
  await wait(10000)
  timedOut(second, '함께 기다린 요청도 401이 아니라 시간 초과다')
  assert.deepEqual([session.userId, session.refreshToken, sessionNotice.ended], ['u1', 'r1', false])
  for (const seen of [first, second]) assert.doesNotMatch(seen.error.message, /r1|a1|late/)
  // 답을 기다리는 갱신이 있는 동안에는 옛 토큰으로 또 갱신하지 않는다. 서버가 이미 바꿨으면 401을 받아 로그인이 끝난다
  const third = await follow(apiRequest('/api/tasks'))
  assert.deepEqual([refreshes().length, refreshes()[0].options.signal.aborted], [1, false])
  late.reply(200, { accessToken: 'a2', refreshToken: 'r2' }); await flush()
  assert.deepEqual([third.state, third.value, session.accessToken, session.refreshToken], ['done', 'ok', 'a2', 'r2'])
  assert.equal(await apiRequest('/api/tasks'), 'ok')
  assert.equal(refreshes().length, 1)
  assert.deepEqual(calls.filter((call) => call.options.method === 'POST' && call.url.endsWith('/api/tasks')).map((call) => call.options.headers.Authorization), ['Bearer a1'], '시간 초과한 쓰기를 갱신 뒤에 보내지 않는다')
})

test('갱신의 답이 끝내 오지 않으면 60초에 끊고, 다음 요청이 새로 갱신한다', async () => {
  lateRefresh()
  const seen = await follow(authorizedFetch('/api/chat/events'))
  await asked(); await wait(30000)
  timedOut(seen, '시간 제한이 없는 요청도 갱신을 끝없이 기다리지 않는다')
  await wait(29999)
  assert.equal(refreshes()[0].options.signal.aborted, false)
  await wait(1)
  assert.deepEqual([refreshes()[0].options.signal.aborted, session.refreshToken, sessionNotice.ended], [true, 'r1', false])
  answer((url, { headers }) => (url.endsWith('/refresh') ? reply(200, { accessToken: 'a2', refreshToken: 'r2' }) : reply(headers.Authorization === 'Bearer a2' ? 200 : 401, 'ok')))
  const next = await follow(apiRequest('/api/tasks'))
  await asked()
  assert.deepEqual([next.state, next.value], ['done', 'ok'])
})

test('401로 거절된 쓰기가 갱신을 기다리다 시간 초과하면 반영되지 않은 것이 확실하고, 다시 보낸 뒤의 시간 초과와 섞지 않는다', async () => {
  const late = lateRefresh()
  for (const method of ['POST', 'PUT', 'DELETE']) {
    const seen = await follow(apiRequest('/api/tasks', { method })); await asked(); await wait(29800)
    timedOut(seen, method)
    assert.match(seen.error.message, /요청을 끝냈어요.*다시 시도/, method)
    assert.equal(seen.error.notApplied, true)
    late.fail(); await flush()
  }
  answer((url, { signal, headers }) => {
    if (url.endsWith('/refresh')) return reply(200, { accessToken: 'a2', refreshToken: 'r2' })
    return headers.Authorization === 'Bearer a2' ? hang(signal) : reply(401)
  })
  const resent = await follow(apiRequest('/api/tasks', { method: 'POST', body: '{}' }))
  await asked(); await wait(29800)
  timedOut(resent)
  assert.match(resent.error.message, /서버에 반영됐는지 알 수 없어요/)
  assert.equal(resent.error.notApplied, false)
})

test('갱신이 연결 끊김·5xx나 잠금 충돌(409)·한도(429)로 끝나면 로그인을 끝내지 않는다. 서버가 토큰을 거절한 것(400·401·403)만 로그인을 끝낸다', async () => {
  for (const end of [(late) => late.fail(), (late) => late.reply(504), (late) => late.reply(500), (late) => late.reply(408), (late) => late.reply(409), (late) => late.reply(429)]) {
    const late = lateRefresh()
    const seen = await follow(apiRequest('/api/tasks')); await wait(30000); timedOut(seen)
    const next = await follow(apiRequest('/api/tasks'))
    end(late); await flush()
    assert.equal(next.state, 'failed')
    assert.ok(!(next.error.status >= 400 && next.error.status < 500), '연결 문제를 로그인 만료나 거절로 알리지 않는다')
    assert.deepEqual([session.userId, session.refreshToken, sessionNotice.ended], ['u1', 'r1', false])
  }
  for (const status of [400, 401, 403]) {
    sessionNotice.ended = false; Object.assign(session, { accessToken: 'a1', refreshToken: 'r1', userId: 'u1' })
    const late = lateRefresh()
    const seen = await follow(apiRequest('/api/tasks')); await wait(30000); timedOut(seen)
    late.reply(status); await flush()
    await wait(1000) // 로그인을 끝내기 전에 다른 창의 답을 1초 기다린다
    assert.deepEqual([session.userId, sessionNotice.ended], [undefined, true], String(status))
  }
})

test('시간 초과한 뒤에 갱신이 끝나도 쓰기를 다시 보내지 않고, 새 토큰은 다음 요청이 쓴다', async () => {
  let release
  answer((url, { signal, headers }) => {
    if (url.endsWith('/refresh')) return new Promise((resolve) => { release = () => resolve(reply(200, { accessToken: 'a2', refreshToken: 'r2' })) })
    if (signal.aborted) return hang(signal)
    if (headers.Authorization === 'Bearer a2') return reply(200, 'ok')
    return new Promise((resolve) => setTimeout(() => resolve(reply(401)), 5000))
  })
  const seen = await follow(apiRequest('/api/tasks', { method: 'POST', body: '{}' }))
  await wait(5000); await wait(25000)
  timedOut(seen)
  release(); await flush()
  assert.deepEqual(calls.filter((call) => call.url.endsWith('/api/tasks')).slice(1).map((call) => call.options.signal.aborted), [true], '끊긴 signal로 불러 서버에 가지 않는다')
  assert.equal(await apiRequest('/api/tasks'), 'ok')
  assert.equal(refreshes().length, 1)
})

test('갱신을 기다리다 다른 계정으로 바뀌면 늦은 갱신이 새 계정의 토큰을 덮거나 지우지 않는다', async () => {
  for (const status of [200, 401]) {
    Object.assign(session, { accessToken: 'a1', refreshToken: 'r1', userId: 'u1' })
    let late
    answer((url) => (url.endsWith('/refresh') ? new Promise((resolve) => { late = () => resolve(reply(status, { accessToken: 'late', refreshToken: 'late' })) }) : reply(401)))
    const seen = await follow(apiRequest('/api/tasks'))
    await asked()
    clearSession(); Object.assign(session, { accessToken: 'b1', refreshToken: 'rb', userId: 'u2' })
    late(); await flush()
    assert.equal(seen.state, 'failed')
    assert.deepEqual([session.userId, session.accessToken, session.refreshToken, sessionNotice.ended], ['u2', 'b1', 'rb', false], String(status))
  }
})

test('답을 기다리는 갱신이 있을 때 다른 계정으로 로그인하면, 새 계정의 갱신은 앞 계정의 갱신을 기다리지 않는다', async () => {
  const late = lateRefresh()
  await follow(apiRequest('/api/tasks')); await asked()
  clearSession(); Object.assign(session, { accessToken: 'b1', refreshToken: 'rb', userId: 'u2' })
  answer((url, { headers }) => (url.endsWith('/refresh') ? reply(200, { accessToken: 'b2', refreshToken: 'rb2' }) : reply(headers.Authorization === 'Bearer b2' ? 200 : 401, 'ok')))
  const seen = await follow(apiRequest('/api/tasks')); await asked()
  assert.deepEqual([seen.state, seen.value], ['done', 'ok'])
  late.reply(200, { accessToken: 'late', refreshToken: 'late' }); await flush()
  assert.deepEqual([session.userId, session.accessToken, session.refreshToken], ['u2', 'b2', 'rb2'])
  assert.equal(calls.some((call) => /late/.test(call.options.body ?? '') || /late/.test(call.options.headers.Authorization ?? '')), false, '버린 토큰을 쓰지 않는다')
})

test('로그인과 가입도 30초에 끝난다. 로그인은 다시 하라고, 가입은 됐는지 모르니 먼저 로그인해 보라고 알린다', async () => {
  clearSession()
  answer((url, { signal }) => hang(signal))
  const signingIn = await follow(login('a@example.test', 'password-1')), joining = await follow(signup({ email: 'a@example.test' }))
  await wait(29999)
  assert.deepEqual([signingIn.state, joining.state], ['pending', 'pending'])
  await wait(1)
  timedOut(signingIn); timedOut(joining)
  assert.equal(signingIn.error.message, '30초 동안 응답이 없어 요청을 끝냈어요. 잠시 뒤 다시 시도해 주세요.')
  assert.match(joining.error.message, /가입됐는지 알 수 없어요.*로그인해 보고/)
  for (const seen of [signingIn, joining]) assert.doesNotMatch(seen.error.message, /못했|실패|연결하지/)
  assert.deepEqual(calls.map((call) => call.options.signal.aborted), [true, true])
  assert.equal(session.userId, undefined)
  // 연결이 끊긴 것과 서버의 거절은 시간 초과와 다른 문구 그대로다
  answer(() => { throw new TypeError('Failed to fetch') })
  await assert.rejects(login('a', 'b'), (error) => !error.timeout && /서버에 연결하지 못했습니다/.test(error.message))
  answer(() => reply(409))
  await assert.rejects(signup({}), (error) => !error.timeout && error.message === '안내')
})

test('로그아웃은 서버가 답하지 않아도 3초 안에 이 기기의 로그인을 끝내고, 보낸 요청은 끊지 않는다', async () => {
  answer((url, { signal }) => (signal ? hang(signal) : new Promise(() => {})))
  const seen = await follow(logout())
  assert.equal(session.userId, 'u1', '서버의 답을 잠깐 기다린다')
  await wait(3000)
  assert.notEqual(seen.state, 'pending')
  assert.deepEqual([session.userId, session.refreshToken, sessionNotice.ended], [undefined, undefined, false])
  assert.deepEqual(calls.map((call) => [call.url.replace(/^.*(?=\/api)/, ''), JSON.parse(call.options.body), Boolean(call.options.signal?.aborted)]), [['/api/auth/logout', { refreshToken: 'r1' }, false]])
  // 답이 바로 오면 기다리지 않는다
  Object.assign(session, { accessToken: 'a1', refreshToken: 'r1', userId: 'u1' })
  answer(() => reply(200))
  const quick = await follow(logout())
  assert.deepEqual([quick.state, session.userId], ['done', undefined])
})

test('로그아웃한 뒤 늦게 온 갱신은 로그인을 되살리지 않는다', async () => {
  const late = lateRefresh()
  await follow(apiRequest('/api/tasks')); await asked()
  const seen = await follow(logout())
  await wait(3000)
  assert.notEqual(seen.state, 'pending')
  late.reply(200, { accessToken: 'late', refreshToken: 'late' }); await flush()
  assert.deepEqual([session.userId, session.accessToken, session.refreshToken, sessionNotice.ended], [undefined, undefined, undefined, false])
  assert.equal(calls.some((call) => /late/.test(call.options.body ?? '') || /late/.test(call.options.headers.Authorization ?? '')), false)
})

test('파일 올리기·백업 내려받기와 자기 signal을 주는 호출은 제한하지 않는다', async () => {
  answer((url, { signal }) => hang(signal))
  const own = new AbortController()
  for (const [path, options] of [
    ['/api/attachments?retentionDays=30', { method: 'POST', body: new FormData() }],
    ['/api/user/data/backup/preview', { method: 'POST', body: new FormData() }],
    ['/api/user/data/backup/j1/restore', { method: 'POST', body: new FormData() }],
    ['/api/user/data/backup', {}],
    ['/api/user/profile', { signal: own.signal }],
  ]) {
    const seen = await follow(apiRequest(path, options))
    await wait(600000)
    assert.equal(seen.state, 'pending', path)
    assert.equal(calls.pop().options.signal, options.signal, path)
  }
  const status = await follow(apiRequest('/api/user/data/backup/status'))
  await wait(30000)
  timedOut(status, '상태 조회는 가벼워 제한한다')
})

test('끝난 요청은 타이머를 남기지 않고 원래 결과와 오류를 그대로 전한다', async () => {
  mock.timers.reset()
  try {
    const timers = () => process.getActiveResourcesInfo().filter((name) => name === 'Timeout').length, idle = timers()
    answer(() => reply(200, { id: 1 }))
    assert.deepEqual(await apiRequest('/api/tasks'), { id: 1 })
    answer(() => reply(204))
    assert.equal(await apiRequest('/api/tasks/1', { method: 'DELETE' }), null)
    answer(() => reply(409))
    await assert.rejects(apiRequest('/api/tasks'), (error) => error.status === 409 && error.message === '안내' && !error.timeout)
    answer(() => { throw new TypeError('Failed to fetch') })
    await assert.rejects(apiRequest('/api/tasks'), (error) => error instanceof TypeError && error.status === undefined)
    answer((url, { headers }) => (url.endsWith('/refresh') ? reply(200, { accessToken: 'a2', refreshToken: 'r2' }) : reply(headers.Authorization === 'Bearer a2' ? 200 : 401, 1)))
    assert.equal(await apiRequest('/api/tasks'), 1)
    assert.equal(timers(), idle)
  } finally { mock.timers.enable({ apis: ['setTimeout'] }) }
})

test('시간 초과한 새 기록은 오프라인 대기열에 새 요청으로 들어가지 않고, 저장 창은 확인하라고 알린다', async () => {
  const { createSyncedCollection } = await import('../src/features/records/syncedCollection.mjs')
  const { createRecordClient } = await import('../src/features/records/recordClient.mjs')
  const { createSaveState, saveFailureMessage } = await import('../src/features/records/saveState.mjs')
  const { createOutbox, memoryOutboxStorage } = await import('../src/features/offline/outbox.mjs')
  const outbox = createOutbox({ storage: memoryOutboxStorage(), request: apiRequest, owner: () => 'u1' })
  answer((url, { method, signal }) => (method === 'POST' ? hang(signal) : reply(200, [])))
  const memos = createSyncedCollection({
    local: { value: [] }, client: createRecordClient({ request: apiRequest, path: '/api/memos' }), owner: () => 'u1',
    offline: { kind: 'memo', queue: { outbox, onOutboxSent() {}, knownOffline: () => false } },
  })
  await flush(); calls = []
  const saving = createSaveState()
  await follow(saving.run(() => memos.create({ title: '메모' }, { offline: true })))
  await wait(30000)
  assert.equal(outbox.state.items.length, 0)
  assert.equal(calls.length, 1)
  assert.deepEqual([saving.state.status, saving.state.error.kind], ['failed', 'server'], '다시 시도를 누를 수 있는 상태다')
  assert.equal(saving.state.message, saving.state.error.message)
  assert.match(saveFailureMessage({ timeout: true, message: '확인', partialMessage: '할 일은 저장했어요.' }), /^할 일은 저장했어요\. 확인$/)
  assert.equal(saveFailureMessage({ status: 504, message: '게이트웨이' }), '저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.', '서버가 보낸 504의 문구는 그대로다')
  memos.stop()
})

test('시간 초과한 쓰기를 못 했다고 단정하지 않는다. 확실한 거절과 연결 끊김의 문구는 그대로다', async () => {
  const load = (path) => import('../src/' + path)
  const texts = Object.entries({
    '공개 링크를 바꾸지 못했어요. 잠시 뒤 다시 시도해 주세요.': (await load('features/career/portfolioLinks.mjs')).linkErrorText,
    '버전 작업을 마치지 못했어요. 잠시 뒤 다시 시도해 주세요.': (await load('features/career/documentVersions.mjs')).versionErrorText,
    '근거를 바꾸지 못했어요. 잠시 뒤 다시 시도해 주세요.': (await load('features/career/activitySources.mjs')).sourceErrorText,
    '커리어 목표를 저장하지 못했어요. 이전 목표를 유지했어요.': (await load('features/career/careerGoalAccount.mjs')).goalErrorText,
    '재배치를 마치지 못했어요. 잠시 뒤 다시 시도해 주세요.': (await load('features/planner/reschedule.mjs')).rescheduleErrorText,
    '계정 연결을 바꾸지 못했어요. 잠시 뒤 다시 시도해 주세요.': (await load('features/address/accountContacts.mjs')).linkErrorText,
    '보고서 초안을 처리하지 못했어요. 잠시 뒤 다시 시도해 주세요.': (await load('features/work/projectReport.mjs')).reportErrorText,
    '테마를 저장하지 못했어요. 기존 설정을 유지했어요.': (await load('features/settings/themeAccount.mjs')).themeErrorText,
  })
  answer((url, { signal }) => hang(signal))
  const seen = await follow(apiRequest('/api/settings/theme', { method: 'POST', body: '{}' }))
  await wait(30000)
  timedOut(seen)
  for (const [failed, text] of texts) {
    assert.equal(text(seen.error), seen.error.message, failed)
    for (const status of [500, 503, 504]) assert.equal(text({ status, message: '서버 안내' }), failed)
    assert.doesNotMatch(text({ status: 409 }), /30초/)
  }
  // 재배치 미리 보기는 POST지만 아무것도 바꾸지 않는다. 반영됐는지 확인하라고 하지 않는다
  const { createRescheduleClient, rescheduleErrorText } = await load('features/planner/reschedule.mjs')
  const client = createRescheduleClient(apiRequest)
  const preview = await follow(client.preview({ date: '2026-11-18', from: '10:00', delayMinutes: 30 })), apply = await follow(client.apply([]))
  await wait(30000)
  assert.equal(rescheduleErrorText(preview.error), '30초 동안 응답이 없어 요청을 끝냈어요. 잠시 뒤 다시 시도해 주세요.')
  assert.match(rescheduleErrorText(apply.error), /반영됐는지 알 수 없어요/)
  // 할 일 상세의 삭제 문구
  const view = readFileSync(new URL('../src/views/tasks/TaskDetailView.vue', import.meta.url), 'utf8'), body = view.slice(view.indexOf('const removeMessage = computed(() => {'))
  const removeMessage = new Function('computed', 'removing', body.slice(0, body.indexOf('\n})') + 3) + '\nreturn removeMessage')
  const removed = (error) => removeMessage((get) => get(), { state: { status: 'failed', error } })
  assert.equal(removed(Object.assign(seen.error, { kind: 'server' })), seen.error.message)
  assert.equal(removed({ kind: 'server', status: 504 }), '삭제하지 못했어요. 잠시 뒤 다시 시도해 주세요.')
})

test('할 일·루틴의 완료 표시가 시간 초과하면 단정하지 않고 다시 읽어, 저장돼 있었으면 화면에 보인다', async () => {
  const { createTaskStore } = await import('../src/features/records/taskStore.mjs')
  const { createRoutineStore } = await import('../src/features/records/routineStore.mjs')
  const { saveFailureMessage } = await import('../src/features/records/saveState.mjs')
  // 서버는 처리했지만 응답이 오지 않는다
  let applied = false
  const TODAY = '2026-11-19'
  answer((url, { method = 'GET', signal }) => {
    if (method !== 'GET') { applied = true; return hang(signal) }
    if (url.includes('/history')) return reply(200, { items: [{ date: TODAY, completed: applied, status: applied ? 'done' : 'pending', version: applied ? 1 : 0 }] })
    if (url.includes('/routine-records')) return reply(200, { items: [{ id: 'r1', title: '루틴', version: 1 }], total: 1 })
    if (url.includes('/checklist-items')) return reply(200, [])
    return reply(200, [{ id: 't1', title: '할 일', status: applied ? 'DONE' : 'TODO', version: applied ? 2 : 1 }])
  })
  const tasks = createTaskStore({ local: { value: [] }, request: apiRequest, owner: () => 'u1' })
  await flush()
  await follow(tasks.toggle(tasks.list.value[0]))
  assert.equal(tasks.list.value[0].done, false)
  await wait(30000)
  assert.match(tasks.notice.message, /^30초 동안 .*반영됐는지 알 수 없어요/)
  assert.deepEqual([tasks.list.value[0].done, tasks.list.value[0].version], [true, 2])
  // 체크리스트의 완료도 같다. 다시 읽지 않으면 옛 version으로 눌러 409가 난다
  let itemDone = false
  answer((url, { method = 'GET', signal }) => {
    if (method !== 'GET') { itemDone = true; return hang(signal) }
    return reply(200, [{ id: 'c1', title: '항목', done: itemDone, completed: itemDone, version: itemDone ? 2 : 1 }])
  })
  const [task] = tasks.list.value
  await tasks.loadChecklist(task)
  await follow(tasks.setItemDone(task, tasks.checklist(task).items[0], true)); await wait(30000)
  assert.match(tasks.notice.message, /^30초 동안 .*반영됐는지 알 수 없어요/)
  assert.deepEqual([tasks.checklist(task).items[0].done, tasks.checklist(task).items[0].version], [true, 2])
  // 할 일은 저장했고 체크리스트의 결과만 모른다. 저장하지 못했다고 섞어 말하지 않는다
  answer((url, { method = 'GET', signal }) => (method === 'GET' ? reply(200, []) : url.includes('/checklist-items') ? hang(signal) : reply(200, { id: 't2', title: '새 할 일', status: 'TODO', version: 1 })))
  const values = { title: '새 할 일' }, items = [{ id: 'd1', title: '항목', done: false }]
  const creating = await follow(tasks.createWithChecklist(values, items)), editing = await follow(tasks.saveDetail(tasks.list.value[0], { ...tasks.list.value[0], title: '고침', subtasks: items }, []))
  await wait(30000)
  for (const seen of [creating, editing]) assert.match(saveFailureMessage(seen.error), /^할 일은 저장했지만 체크리스트는 확인이 필요해요\. 30초 동안 .*알 수 없어요/)
  tasks.stop()

  applied = false
  answer((url, { method = 'GET', signal }) => {
    if (method !== 'GET') { applied = true; return hang(signal) }
    if (url.includes('/history')) return reply(200, { items: [{ date: TODAY, completed: applied, status: applied ? 'done' : 'pending', version: applied ? 1 : 0 }] })
    return reply(200, { items: [{ id: 'r1', title: '루틴', version: 1 }], total: 1 })
  })
  const routines = createRoutineStore({ local: { value: [] }, request: apiRequest, owner: () => 'u1', today: () => TODAY })
  await flush(); await flush()
  const pressed = await follow(routines.toggleToday(routines.list.value[0]))
  await wait(30000)
  assert.notEqual(pressed.state, 'pending', '다시 읽기를 기다리느라 단추를 더 잠그지 않는다')
  assert.match(routines.notice.message, /^30초 동안 .*반영됐는지 알 수 없어요/)
  assert.equal(routines.list.value[0].done, true)
  routines.stop()
})

test('대기열이 보내다 시간 초과하면 남겨 두고 같은 요청 ID로 다시 보낸다', async () => {
  const { createOutbox, memoryOutboxStorage } = await import('../src/features/offline/outbox.mjs')
  const outbox = createOutbox({ storage: memoryOutboxStorage(), request: apiRequest, owner: () => 'u1' })
  await outbox.enqueue({ kind: 'memo', op: 'create', body: { title: '메모' } })
  answer((url, { signal }) => hang(signal))
  const seen = await follow(outbox.flush())
  await wait(30000)
  assert.deepEqual([seen.state, seen.value?.stopped, outbox.state.items[0].status], ['done', true, 'pending'])
  answer(() => reply(200, { id: 'm1', version: 1 }))
  await outbox.flush()
  assert.equal(outbox.state.items.length, 0)
  assert.equal(calls[0].options.headers['Idempotency-Key'], calls[1].options.headers['Idempotency-Key'])
})

test('채팅의 일반 요청도 30초에 끝나고, 실시간 연결은 제한하지 않는다', async () => {
  const { createServer } = await import('vite')
  mock.timers.reset()
  const vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true }, appType: 'custom' })
  try {
    const { chatApi } = await vite.ssrLoadModule('/src/features/chat/api/chatApi.js')
    const auth = await vite.ssrLoadModule('/src/features/auth/session.js')
    Object.assign(auth.session, { accessToken: 'a1', refreshToken: 'r1', userId: 'u1' })
    mock.timers.enable({ apis: ['setTimeout'] })
    answer((url, { signal }) => hang(signal))
    const sent = await follow(chatApi.send('r', { clientMessageId: 'c1', body: '안녕' })), rooms = await follow(chatApi.rooms())
    const stream = await follow(auth.authorizedFetch('/api/chat/events'))
    await wait(30000)
    timedOut(sent); timedOut(rooms)
    assert.match(sent.error.message, /이미 반영됐는지 확인/)
    assert.equal(stream.state, 'pending')
    assert.equal(calls.length, 3, '저절로 다시 보내지 않는다')
    answer(() => reply(204))
    assert.equal(await chatApi.leave('r'), null)
  } finally { mock.timers.reset(); await vite.close(); mock.timers.enable({ apis: ['setTimeout'] }) }
})
