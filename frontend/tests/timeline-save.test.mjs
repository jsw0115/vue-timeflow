// 타임라인 저장의 결과 표를 검사한다: 최신 원본에 시각만 덮고, 실패를 성공처럼 알리지 않고, 되돌리기는 저장 응답의 version을 쓴다(DEC-376·377).
import test from 'node:test'
import assert from 'node:assert/strict'
import { createTimelineSaver } from '../src/features/planner/timelineSave.mjs'

const NEXT = { startDate: '2027-01-04', startTime: '10:15', endDate: '2027-01-04', endTime: '11:15' }
const meeting = (over = {}) => ({ id: 1, version: 3, title: '회의', body: '안건', startDate: '2027-01-04', startTime: '09:00', endDate: '2027-01-04', endTime: '10:00', time: '09:00', date: '2027-01-04 09:00', attendeeIds: [], ...over })
const item = (over = {}) => ({ id: 7, version: 2, type: 'TASK', title: '보고서', category: '업무', date: '2027-01-04', startTime: '09:00:00', endTime: '10:00:00', status: 'PLANNED', note: '메모', ...over })
const fail = (status, message = '서버 문구', extra = {}) => () => { throw Object.assign(new Error(message), { status, ...extra }) }

/** 서버 흉내: 보낸 요청과 다시 읽은 횟수를 남긴다 */
function world(over = {}) {
  const w = { user: 'u1', event: meeting(), block: item(), sent: [], applied: [], reloads: 0, reloadOk: true, asked: 0, answer: true, send: null, ...over }
  const put = async (body) => { w.sent.push(body); if (w.send) await w.send(body); return { ...body, version: body.version + 1 } }
  w.saver = createTimelineSaver({
    userId: () => w.user,
    findEvent: () => w.event,
    updateEvent: async (record, patch) => (w.event = await put({ ...record, ...patch })),
    reloadEvents: async () => { w.reloads += 1; return w.reloadOk },
    findBlock: () => w.block,
    putBlock: async (body) => (w.block = await put(body)),
    applyBlock: (row) => w.applied.push(row),
    reloadBlocks: async () => { w.reloads += 1; return w.reloadOk },
    confirm: async () => { w.asked += 1; await w.onAsk?.(); return w.answer },
    nowWall: () => '2027-01-03T12:00',
  })
  return w
}
const EVENT = { kind: 'event', id: 1, date: '2027-01-04' }, BLOCK = { kind: 'block', id: 7 }

test('일정은 최신 원본에 시각만 덮고, 되돌리기는 저장 응답의 version으로 이전 값을 다시 저장한다', async () => {
  const w = world()
  const result = await w.saver.save(EVENT, NEXT)
  assert.equal(result.status, 'saved')
  assert.deepEqual([w.sent[0].startTime, w.sent[0].endTime, w.sent[0].time, w.sent[0].date, w.sent[0].body, w.sent[0].version], ['10:15', '11:15', '10:15', '2027-01-04 10:15', '안건', 3])
  const undone = await result.undo()
  assert.deepEqual([undone.status, undone.undo], ['saved', null])
  assert.deepEqual([w.sent[1].startTime, w.sent[1].time, w.sent[1].date, w.sent[1].version], ['09:00', '09:00', '2027-01-04 09:00', 4])
})

test('로그아웃 저장처럼 행을 제자리에서 바꿔도 되돌리기는 이전 값을 쓴다', async () => {
  const row = meeting(), saver = createTimelineSaver({ userId: () => '', findEvent: () => row, updateEvent: async (record, patch) => Object.assign(record, patch), nowWall: () => '2027-01-03T12:00' })
  const result = await saver.save(EVENT, NEXT)
  assert.deepEqual([row.time, row.date], ['10:15', '2027-01-04 10:15'])
  await result.undo()
  assert.deepEqual([row.startTime, row.time, row.date], ['09:00', '09:00', '2027-01-04 09:00'])
})

test('계획 블록은 서버 항목 전체에 날짜·시각만 덮고, 응답 행을 먼저 반영한 뒤 다시 읽는다', async () => {
  const w = world({ reloadOk: false })
  const result = await w.saver.save(BLOCK, NEXT)
  assert.equal(result.status, 'saved', '다시 읽기가 실패해도 저장은 성공이다')
  assert.deepEqual(w.sent[0], { ...item(), date: '2027-01-04', startTime: '10:15', endTime: '11:15' })
  assert.deepEqual([w.applied[0].version, w.applied[0].startTime, w.reloads], [3, '10:15', 1])
  await result.undo()
  assert.deepEqual([w.sent[1].version, w.sent[1].startTime, w.sent[1].endTime, w.sent[1].note], [3, '09:00:00', '10:00:00', '메모'])
})

test('시각만 보내면 날짜는 최신 원본을 따른다', async () => {
  const times = { startTime: '11:00', endTime: '12:00' }
  const event = world({ event: meeting({ startDate: '2027-01-06', endDate: '2027-01-06' }) })
  await event.saver.save(EVENT, times)
  assert.deepEqual([event.sent[0].startDate, event.sent[0].endDate, event.sent[0].date], ['2027-01-06', '2027-01-06', '2027-01-06 11:00'])
  const block = world({ block: item({ date: '2027-01-05' }) })
  await block.saver.save(BLOCK, times)
  assert.deepEqual([block.sent[0].date, block.sent[0].startTime], ['2027-01-05', '11:00'])
})

test('반복 일정은 그 회차만 보내고 되돌리기는 이전 반복 규칙을 다시 저장한다', async () => {
  const recurrence = { frequency: 'daily', interval: 1, endMode: 'never', exceptions: [] }
  const w = world({ event: meeting({ recurrence }) })
  const result = await w.saver.save(EVENT, NEXT)
  assert.deepEqual(w.sent[0].recurrence.exceptions, [{ date: '2027-01-04', action: 'override', startTime: '10:15', endTime: '11:15' }])
  assert.equal(w.sent[0].startTime, '09:00', '원본 시각은 그대로다')
  await result.undo()
  assert.deepEqual(w.sent[1].recurrence, recurrence)
})

test('원본이나 그 회차가 없으면 보내지 않고 지워짐으로 알린다', async () => {
  const none = world({ event: null })
  assert.equal((await none.saver.save(EVENT, NEXT)).status, 'gone')
  const skipped = world({ event: meeting({ recurrence: { frequency: 'daily', interval: 1, endMode: 'never', exceptions: [{ date: '2027-01-04', action: 'skip' }] } }) })
  assert.equal((await skipped.saver.save(EVENT, NEXT)).status, 'gone')
  assert.equal(none.sent.length + skipped.sent.length, 0)
})

test('계획 블록이 이 날짜 목록에 없으면 지워졌다고 말하지 않는다', async () => {
  const w = world({ block: null })
  assert.equal((await w.saver.save(BLOCK, NEXT)).status, 'missing')
  assert.equal(w.sent.length, 0)
})

test('참석자 일정은 확인을 거치고, 취소하면 보내지 않으며, 거친 저장에는 되돌리기가 없다', async () => {
  const attended = () => meeting({ attendeeIds: ['u2'] })
  const no = world({ event: attended(), answer: false })
  assert.equal((await no.saver.save(EVENT, NEXT)).status, 'cancelled')
  assert.equal(no.sent.length, 0)
  const yes = world({ event: attended() })
  yes.onAsk = () => { yes.event = { ...yes.event, title: '바뀐 제목', version: 9 } }
  const result = await yes.saver.save(EVENT, NEXT)
  assert.deepEqual([result.status, result.undo], ['saved', null])
  assert.deepEqual([yes.sent[0].title, yes.sent[0].version], ['바뀐 제목', 9], '확인 뒤의 최신 원본에 덮는다')
})

test('결과 표: 실패마다 상태를 나누고 필요할 때만 다시 읽는다. 자동으로 다시 보내지 않는다', async () => {
  const cases = [
    [fail(409), true, { status: 'conflict', current: { from: '09:00', to: '10:00' } }, 1],
    [fail(409), false, { status: 'unread' }, 1],
    [fail(404), true, { status: 'gone' }, 1],
    [fail(400), true, { status: 'invalid', message: '서버 문구' }, 0],
    [fail(403), true, { status: 'invalid', message: '서버 문구' }, 0],
    [fail(401), true, { status: 'auth' }, 0],
    [fail(undefined), true, { status: 'unconfirmed', reloaded: true }, 1],
    [fail(504), true, { status: 'unconfirmed', reloaded: true }, 1],
    [fail(500), false, { status: 'unconfirmed', reloaded: false }, 1],
  ]
  for (const [send, reloadOk, expected, reloads] of cases) {
    const w = world({ send, reloadOk })
    assert.deepEqual(await w.saver.save(BLOCK, NEXT), expected)
    assert.deepEqual([w.sent.length, w.reloads], [1, reloads], expected.status)
    assert.equal(w.applied.length, 0)
  }
  // 일정 목록은 충돌의 최신 값을 이미 넣어 두므로 다시 읽지 않는다. 못 읽은 충돌은 kind로 온다
  for (const [send, expected] of [[fail(409, 'x', { kind: 'conflict' }), 'conflict'], [fail(409, 'x', { kind: 'unread' }), 'unread'], [fail(409, 'x', { kind: 'notFound' }), 'gone'], [fail(undefined, 'x', { kind: 'stale' }), 'stale']]) {
    assert.equal((await world({ send }).saver.save(EVENT, NEXT)).status, expected)
  }
})

test('저장 중 계정이 바뀌면 결과를 버린다', async () => {
  const w = world()
  w.send = () => { w.user = 'u2' }
  assert.deepEqual(await w.saver.save(BLOCK, NEXT), { status: 'stale' })
  assert.equal(w.applied.length, 0)
  const asked = world({ event: meeting({ attendeeIds: ['u2'] }) })
  asked.onAsk = () => { asked.user = 'u2' }
  assert.deepEqual(await asked.saver.save(EVENT, NEXT), { status: 'stale' })
  assert.equal(asked.sent.length, 0)
})

test('참석자 확인을 기다리는 동안 날짜나 시각이 바뀌면 보내지 않고 충돌로 알린다', async () => {
  for (const change of [{ startDate: '2027-01-09', endDate: '2027-01-09' }, { startTime: '14:00', endTime: '15:00' }]) {
    const w = world({ event: meeting({ attendeeIds: ['u2'] }) })
    w.onAsk = () => { w.event = { ...w.event, version: 4, ...change } }
    const result = await w.saver.save(EVENT, { startTime: '09:00', endTime: '10:30' })
    assert.deepEqual([w.asked, result.status, result.current, w.sent.length], [1, 'conflict', { from: w.event.startTime, to: w.event.endTime }, 0])
  }
  const w = world({ event: meeting({ attendeeIds: ['u2'] }) })
  w.onAsk = () => { w.event = { ...w.event, version: 4, title: '새 제목' } }
  assert.equal((await w.saver.save(EVENT, NEXT)).status, 'saved')
  assert.deepEqual([w.sent[0].title, w.sent[0].version], ['새 제목', 4])
})
