// 방금 끝낸 기록을 되돌리는 공유 상태(undoable·undoResult·reopen)를 가짜 서버와 가짜 시계로 검사한다(DEC-313).
import test, { before, after, afterEach, beforeEach, mock } from 'node:test'
import assert from 'node:assert/strict'
import { startSsr, stopSsr, load } from './helpers/ssr.mjs'
import { fakeServer, settle } from './helpers/recording-server.mjs'

const NOW = Date.parse('2026-12-18T10:00:00Z'), iso = (ms) => new Date(ms).toISOString()
const running = (more = {}) => ({ id: 'u1', title: '기획 회의', state: 'RUNNING', startedAt: iso(NOW - 42 * 60000), version: 1, ...more })
const fetched = globalThis.fetch
let useRecording, startRecordingFrom, session, vue, goOnline, storage, server, scope, r

before(async () => {
  await startSsr()
  vue = await import('vue')
  ;({ useRecording, startRecordingFrom } = await load('features/recording/useRecording.js'))
  ;({ session } = await load('features/auth/session.js'))
  // online 듣기는 상태를 처음 만들 때 한 번 단다
  const window = new EventTarget(), had = globalThis.window
  globalThis.window = window
  const first = vue.effectScope(); first.run(() => useRecording()); first.stop()
  if (had) globalThis.window = had; else delete globalThis.window
  goOnline = () => window.dispatchEvent(new Event('online'))
})
after(stopSsr)
beforeEach(() => {
  mock.timers.enable({ apis: ['setInterval', 'Date'], now: NOW })
  const items = new Map()
  storage = { getItem: (key) => items.get(key) ?? null, setItem: (key, value) => items.set(key, value), removeItem: (key) => items.delete(key) }
  globalThis.localStorage = storage
  server = fakeServer(session)
})
afterEach(async () => {
  scope?.stop(); scope = null
  session.userId = undefined; await vue.nextTick()
  mock.timers.reset(); globalThis.fetch = fetched
})
async function open(active = running(), user = 'A') {
  server.active[user] = active
  session.userId = user; await vue.nextTick()
  scope = vue.effectScope(); r = scope.run(() => useRecording()); await settle()
}
const pass = async (ms) => { mock.timers.tick(ms); await settle() }

test('finish fills undoable only for a fresh finish', async () => {
  await open()
  const row = await r.finish()
  assert.equal(r.undoable.value.record.id, row.id)
  assert.equal(r.undoable.value.checking, false)
  for (const [late, filled] of [[10000, true], [11000, false]]) {
    scope.stop(); session.userId = undefined; await vue.nextTick()
    await open()
    server.fail.finish = 'network'
    assert.equal(await r.finish(), null)
    assert.equal(r.undoable.value, null, '종료를 저장하지 못했으면 되돌릴 것이 없다')
    server.fail = {}
    await pass(late)
    await r.retry()
    assert.equal(!!r.undoable.value, filled, `${late / 1000}초 전에 끝낸 종료를 다시 보냄`)
  }
})

test('undoable stays empty near the timer goal', async () => {
  for (const [startedAgo, filled] of [[1800, false], [1800 - 59, false], [1800 - 60, true]]) {
    await open(running({ startedAt: iso(NOW - startedAgo * 1000), mode: 'countdown', targetMinutes: 30 }))
    await r.finish()
    assert.equal(!!r.undoable.value, filled, `남은 시간 ${1800 - startedAgo}초`)
    scope.stop(); session.userId = undefined; await vue.nextTick()
  }
})

test('reopen keeps one row', async () => {
  await open()
  await r.finish()
  assert.equal(await r.reopen(), 'done')
  assert.equal(r.records.value.filter((row) => row.id === 'u1').length, 1)
  assert.equal(r.records.value[0].state, 'RUNNING')
  assert.equal(r.active.value, r.records.value[0])
  assert.equal(r.undoable.value, null)
  assert.deepEqual(r.undoResult.value, { ok: true, record: r.active.value })
  assert.equal(r.saved.value, null, '저장했다는 안내도 거둔다')
})

test('reopen of a paused finish restores PAUSED', async () => {
  await open(running({ state: 'PAUSED', pauses: [{ from: iso(NOW - 60000) }] }))
  await r.finish()
  assert.equal(await r.reopen(), 'done')
  assert.equal(r.active.value.state, 'PAUSED')
})

test('reopen while busy or before the first load returns kept', async () => {
  await open()
  assert.equal(await r.reopen(), 'kept', '되돌릴 기록이 없다')
  await r.finish()
  const kept = r.undoable.value
  r.busy.value = true
  assert.equal(await r.reopen(), 'kept')
  r.busy.value = false; r.loaded.value = false
  assert.equal(await r.reopen(), 'kept')
  r.loaded.value = true
  assert.equal(server.reopens, 0); assert.equal(r.undoable.value, kept); assert.equal(r.undoResult.value, null)
})

test('a 409 refuses and carries the server message', async () => {
  await open()
  await r.finish()
  const reads = server.current
  server.fail.reopen = { status: 409, message: '되돌릴 수 있는 시간이 지났어요.' }
  assert.equal(await r.reopen(), 'refused')
  assert.deepEqual(r.undoResult.value, { ok: false, message: '되돌릴 수 있는 시간이 지났어요.' })
  assert.equal(r.undoable.value, null); assert.equal(server.current, reads + 1, '목록을 다시 읽는다')
  assert.equal(r.error.value, '', '이유는 undoResult 하나로만 알린다')
})

test('a kept command refuses without sending', async () => {
  const key = 'timebar.recording.pending.v1.A'
  for (const [kept, message] of [[JSON.stringify({ kind: 'start', body: { requestId: 'other' } }), /먼저 다시 전송/], ['{깨진 값', /읽지 못했습니다/]]) {
    await open()
    await r.finish()
    storage.setItem(key, kept)
    assert.equal(await r.reopen(), 'refused')
    assert.match(r.undoResult.value.message, message); assert.equal(r.undoResult.value.ok, false)
    assert.equal(r.undoable.value, null); assert.equal(server.reopens, 0)
    storage.removeItem(key)
    scope.stop(); session.userId = undefined; await vue.nextTick()
  }
})

test('no response keeps checking', async () => {
  for (const fail of ['network', { status: 504, message: '시간 초과' }, { status: 500, message: '서버 오류' }]) {
    await open()
    await r.finish()
    server.fail.reopen = fail
    assert.equal(await r.reopen(), 'checking')
    assert.equal(r.undoable.value.checking, true); assert.ok(r.undoable.value.message)
    assert.equal(r.error.value, ''); assert.equal(r.undoResult.value, null)
    assert.equal(await r.reopen(), 'kept', '확인 중에는 다시 보내지 않는다'); assert.equal(server.reopens, 1)
    scope.stop(); session.userId = undefined; await vue.nextTick(); server = fakeServer(session)
  }
})

test('checking survives failed reads and settles on the next successful one: active → ok', async () => {
  await open()
  await r.finish()
  server.lose = true
  assert.equal(await r.reopen(), 'checking')
  server.fail.read = 'network'
  await pass(5000)
  assert.equal(r.undoable.value.checking, true); assert.equal(r.error.value, ''); assert.equal(r.busy.value, false)
  server.fail = {}
  await pass(5000)
  assert.equal(r.undoable.value, null)
  assert.equal(r.undoResult.value.ok, true); assert.equal(r.undoResult.value.record.id, 'u1'); assert.equal(r.active.value.id, 'u1')
})

test('a hidden check still settles', async () => {
  await open()
  await r.finish()
  server.lose = true
  await r.reopen(); r.busy.value = true; r.dismissUndo(); r.busy.value = false
  await pass(5000)
  assert.equal(r.undoable.value, null); assert.equal(r.undoResult.value.ok, true)
})

test('checking settles to failed when the record is still completed', async () => {
  await open()
  await r.finish()
  server.fail.reopen = { status: 500, message: '서버 오류' }
  await r.reopen()
  await pass(5000)
  assert.equal(r.undoable.value, null); assert.deepEqual(r.undoResult.value, { ok: false, message: '서버 오류' })
  // 브라우저의 영문 네트워크 오류는 그대로 보이지 않는다
  await r.toggle('다음'); await r.finish()
  server.fail.reopen = 'network'
  await r.reopen()
  await pass(5000)
  assert.deepEqual(r.undoResult.value, { ok: false, message: '연결이 끊겨 기록을 되돌리지 못했어요.' })
})

test('checking re-reads every 5 seconds and on online, and stops after it settles', async () => {
  await open()
  await r.finish()
  server.fail = { reopen: 'network', read: 'network' }
  await r.reopen()
  const reads = server.current
  await pass(4000); assert.equal(server.current, reads)
  await pass(1000); assert.equal(server.current, reads + 1)
  await pass(5000); assert.equal(server.current, reads + 2)
  goOnline(); await settle(); assert.equal(server.current, reads + 3)
  server.fail = {}
  await pass(5000); assert.equal(server.current, reads + 4); assert.equal(r.undoResult.value.ok, false)
  await pass(20000); goOnline(); await settle()
  assert.equal(server.current, reads + 4, '결과가 정해지면 더 읽지 않는다')
})

test('account switch stops checking', async () => {
  await open()
  await r.finish()
  server.lose = true
  await r.reopen()
  session.userId = 'B'; await vue.nextTick(); await settle()
  assert.equal(r.undoable.value, null); assert.equal(r.undoResult.value, null)
  const reads = server.current
  await pass(20000)
  assert.equal(server.current, reads); assert.equal(r.undoResult.value, null); assert.equal(r.active.value, null)
})

test('an answer that arrives after the account switch changes nothing', async () => {
  await open()
  await r.finish()
  const send = globalThis.fetch
  let release
  const gate = new Promise((resolve) => { release = resolve })
  globalThis.fetch = async (url, options) => { const answer = await send(url, options); if (url.endsWith('/reopen')) await gate; return answer }
  const result = r.reopen(); await settle()
  session.userId = 'B'; await vue.nextTick(); await settle()
  release()
  assert.equal(await result, 'kept')
  assert.equal(r.undoable.value, null); assert.equal(r.undoResult.value, null); assert.equal(r.active.value, null)
})

test('adopt and a new record clear undoable', async () => {
  await open()
  await r.finish()
  await startRecordingFrom('보고서', { kind: 'task', id: 't1' })
  assert.equal(r.undoable.value, null); await settle()
  await r.finish(); assert.ok(r.undoable.value)
  await r.toggle('새 기록')
  assert.equal(r.active.value.title, '새 기록'); assert.equal(r.undoable.value, null); assert.equal(r.undoResult.value, null)
})

test('a start that could not be sent clears undoable', async () => {
  await open()
  await r.finish()
  server.fail.start = 'network'
  await r.toggle('새 기록')
  assert.equal(r.pending.value.kind, 'start'); assert.equal(r.undoable.value, null)
})

test('a screen change keeps undoable, a later finished record clears it', async () => {
  await open()
  await r.finish()
  const kept = r.undoable.value, next = vue.effectScope()
  next.run(() => useRecording()); await settle()
  assert.equal(r.undoable.value, kept)
  server.done.A.unshift({ id: 'later', title: '다른 기기', state: 'COMPLETED', startedAt: iso(NOW), endedAt: iso(NOW + 1000), version: 2 })
  await r.refresh()
  assert.equal(r.undoable.value, null); assert.equal(r.undoResult.value, null)
  next.stop()
})

test('a record changed or reopened elsewhere clears undoable without a result', async () => {
  for (const change of [
    () => { server.done.A[0] = { ...server.done.A[0], version: 9 } },
    () => { server.active.A = { ...server.done.A.shift(), state: 'RUNNING' } },
  ]) {
    await open()
    await r.finish(); assert.ok(r.undoable.value)
    change(); await r.refresh()
    assert.equal(r.undoable.value, null); assert.equal(r.undoResult.value, null)
    scope.stop(); session.userId = undefined; await vue.nextTick(); server = fakeServer(session)
  }
})

test('until uses the corrected server clock', async () => {
  for (const ahead of [30000, -30000]) {
    server.ahead = ahead
    await open()
    const row = await r.finish()
    assert.equal(Date.parse(row.endedAt), NOW + ahead)
    assert.equal(r.undoable.value.until, NOW + 55000, '이 기기 시계로 끝낸 때에서 55초')
    scope.stop(); session.userId = undefined; await vue.nextTick(); server = fakeServer(session)
  }
})

test('undoable and undoResult change in the same step', async () => {
  const scenes = {
    done: [], refused: [() => { server.fail.reopen = { status: 409, message: '거절' } }],
    'not sent': [() => storage.setItem('timebar.recording.pending.v1.A', JSON.stringify({ kind: 'start', body: { requestId: 'other' } }))],
    'checked ok': [() => { server.lose = true }, () => pass(5000)], 'checked failed': [() => { server.fail.reopen = 'network' }, () => pass(5000)],
  }
  for (const [name, [prepare, then]] of Object.entries(scenes)) {
    await open()
    await r.finish()
    const seen = []
    // 비운 그 걸음이 끝나자마자 본다. 사이에 await가 있으면 결과가 아직 비어 있다
    scope.run(() => vue.watch(r.undoable, (value) => { if (!value) queueMicrotask(() => seen.push(r.undoResult.value)) }, { flush: 'sync' }))
    prepare?.()
    await r.reopen(); await then?.()
    assert.equal(seen.length, 1, name); assert.ok(seen[0], name)
    storage.removeItem('timebar.recording.pending.v1.A')
    scope.stop(); session.userId = undefined; await vue.nextTick(); server = fakeServer(session)
  }
})

test('dismissUndo ignores busy and only hides while checking', async () => {
  await open()
  await r.finish()
  r.busy.value = true; r.dismissUndo(); assert.ok(r.undoable.value)
  r.busy.value = false
  server.fail = { reopen: 'network', read: 'network' }
  await r.reopen(); r.dismissUndo(); assert.equal(r.undoable.value.hidden, true, '확인 중에 닫으면 알림만 숨긴다')
  assert.equal(r.undoable.value.checking, true); assert.equal(r.undoResult.value, null)
  server.fail = {}
  await pass(5000)
  await r.toggle('다음'); await r.finish(); assert.ok(r.undoable.value)
  r.dismissUndo(); assert.equal(r.undoable.value, null); assert.equal(r.undoResult.value.ok, false, '닫기는 새 결과를 만들지 않는다')
})
