// API 요청이 30초 안에 끝나고(토큰 갱신·재시도·본문까지), 시간 초과가 중복 저장이나 로그아웃으로 이어지지 않는지 검사한다(IMP-058 (7)).
import test, { after, beforeEach, mock } from 'node:test'
import assert from 'node:assert/strict'

const tab = new Map()
globalThis.sessionStorage = { getItem: (key) => tab.get(key) ?? null, setItem: (key, value) => tab.set(key, String(value)), removeItem: (key) => tab.delete(key) }
const originalFetch = globalThis.fetch
const { apiRequest } = await import('../src/features/auth/apiRequest.js')
const { session, sessionNotice, authorizedFetch, clearSession } = await import('../src/features/auth/session.js')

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
  assert.equal(calls.length, 3)
  await wait(30000)
  timedOut(seen)
})

test('토큰 갱신이 멈추면 요청이 시간 초과로 끝나고 로그아웃되지 않으며, 다시 시도하면 새로 갱신한다', async () => {
  let late
  const tokens = { accessToken: 'late', refreshToken: 'late' }
  answer((url, { headers }) => {
    // signal을 무시하는 환경에서도 늦은 응답이 세션을 덮지 않는지 본다
    if (url.endsWith('/refresh')) return new Promise((resolve) => { late = () => resolve(reply(200, tokens)) })
    return reply(headers.Authorization === 'Bearer a1' ? 401 : 200, { by: headers.Authorization })
  })
  const first = await follow(apiRequest('/api/tasks', { method: 'POST', body: '{}' }))
  await wait(10000)
  const second = await follow(apiRequest('/api/memos'))
  assert.equal(refreshes().length, 1, '동시에 온 갱신은 하나로 모은다')
  await wait(20000)
  timedOut(first); timedOut(second, '함께 기다린 요청도 401이 아니라 시간 초과다')
  assert.deepEqual([session.userId, session.refreshToken, sessionNotice.ended], ['u1', 'r1', false])
  assert.equal(refreshes()[0].options.signal.aborted, true)
  for (const seen of [first, second]) assert.doesNotMatch(seen.error.message, /r1|a1|late/)

  const releaseFirst = late
  answer((url, { headers }) => (url.endsWith('/refresh') ? reply(200, { accessToken: 'a2', refreshToken: 'r2' }) : reply(headers.Authorization === 'Bearer a2' ? 200 : 401, 'ok')))
  assert.equal(await apiRequest('/api/tasks'), 'ok')
  releaseFirst(); await flush()
  assert.deepEqual([session.accessToken, session.refreshToken], ['a2', 'r2'], '늦게 온 앞 갱신이 새 토큰을 덮지 않는다')
  assert.deepEqual(calls.filter((call) => call.options.method === 'POST' && call.url.endsWith('/api/tasks')).map((call) => call.options.headers.Authorization), ['Bearer a1'], '시간 초과한 쓰기를 갱신 뒤에 보내지 않는다')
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
    clearSession(); Object.assign(session, { accessToken: 'b1', refreshToken: 'rb', userId: 'u2' })
    late(); await flush()
    assert.equal(seen.state, 'failed')
    assert.deepEqual([session.userId, session.accessToken, session.refreshToken, sessionNotice.ended], ['u2', 'b1', 'rb', false], String(status))
  }
})

test('시간 초과한 갱신을 서버는 이미 끝냈으면, 옛 토큰으로 다시 갱신해 401을 받고 다시 로그인하게 한다', async () => {
  answer((url, { signal }) => (url.endsWith('/refresh') ? hang(signal) : reply(401)))
  const seen = await follow(apiRequest('/api/tasks'))
  await wait(30000)
  timedOut(seen)
  answer(() => reply(401))
  await assert.rejects(apiRequest('/api/tasks'), (error) => error.status === 401 && !error.timeout)
  assert.deepEqual([session.userId, sessionNotice.ended], [undefined, true])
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
