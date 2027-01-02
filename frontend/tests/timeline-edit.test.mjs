// 타임라인 편집의 순수 계산(15분 맞춤·범위 제한·끌기 가능 판정·저장 값)을 검사한다(DEC-376·377·378).
import test from 'node:test'
import assert from 'node:assert/strict'
import { blockBody, dragHandles, eventPatch, fromMinutes, needsAttendeeConfirm, newPlanSeed, cellSeed, occurrencePatch, moveSpan, resizeSpan, toMinutes } from '../src/features/planner/timelineEdit.mjs'
import { MAX_EXCEPTIONS } from '../src/utils/recurrence.mjs'

const DAY = '2026-12-18'
const m = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3))
const span = (start, end) => ({ start: m(start), end: m(end) })
const DAYTIME = { from: m('08:00'), to: m('23:00') }
// 하루 시작 4시의 24시간 보기: 04:00부터 다음 날 04:00까지
const FROM_FOUR = { from: m('04:00'), to: m('28:00') }

test('옮기기는 시작을 15분에 맞추고 길이를 지킨다', () => {
  assert.deepEqual(moveSpan(span('09:10', '10:10'), m('10:22'), DAYTIME), span('10:15', '11:15'))
  assert.deepEqual(moveSpan(span('09:00', '09:50'), m('10:15'), DAYTIME), span('10:15', '11:05'))
})

test('옮기기는 보이는 범위 안에 머문다', () => {
  assert.deepEqual(moveSpan(span('09:00', '10:00'), m('05:00'), DAYTIME), span('08:00', '09:00'))
  assert.deepEqual(moveSpan(span('09:00', '10:00'), m('23:00'), DAYTIME), span('22:00', '23:00'))
  // 길이가 15분 배수가 아니어도 시작은 칸에 맞는다
  assert.deepEqual(moveSpan(span('09:00', '09:50'), m('23:00'), DAYTIME), span('22:00', '22:50'))
  assert.equal(moveSpan({ start: m('00:00'), end: m('23:59') }, m('09:00'), DAYTIME), null)
})

test('결과의 시작과 끝은 같은 달력 날짜이고 자정에 걸치면 가까운 쪽에 붙는다', () => {
  assert.deepEqual(moveSpan(span('22:00', '23:00'), m('23:15'), FROM_FOUR), span('22:45', '23:45'))
  assert.deepEqual(moveSpan(span('22:00', '23:00'), m('23:45'), FROM_FOUR), span('24:00', '25:00'))
  // 회차는 자기 날짜를 벗어나지 않는다
  assert.deepEqual(moveSpan(span('22:00', '23:00'), m('25:00'), FROM_FOUR, 0), span('22:45', '23:45'))
})

test('길이 조절은 움직인 끝만 맞추고 15분보다 짧아지지 않는다', () => {
  assert.deepEqual(resizeSpan(span('09:10', '10:10'), 'end', m('10:52'), DAYTIME), { start: m('09:10'), end: m('10:45') })
  assert.deepEqual(resizeSpan(span('09:00', '10:00'), 'end', m('08:00'), DAYTIME), span('09:00', '09:15'))
  assert.deepEqual(resizeSpan(span('09:00', '10:00'), 'start', m('11:00'), DAYTIME), span('09:45', '10:00'))
  assert.deepEqual(resizeSpan(span('09:10', '10:00'), 'end', m('09:00'), DAYTIME), { start: m('09:10'), end: m('09:30') })
})

test('보이는 범위에서 잘린 계획의 보이는 끝은 화면 안에 15분을 남긴다', () => {
  assert.deepEqual(resizeSpan(span('07:00', '09:00'), 'end', m('07:00'), DAYTIME), span('07:00', '08:15'))
  assert.deepEqual(resizeSpan(span('22:00', '23:45'), 'start', m('23:45'), DAYTIME), span('22:45', '23:45'))
})

test('23:59 끝은 시작만 바꾸면 그대로이고 끝을 움직이면 23:45까지다', () => {
  const late = { start: m('23:00'), end: m('23:59') }
  assert.deepEqual(resizeSpan(late, 'start', m('22:00'), FROM_FOUR), { start: m('22:00'), end: m('23:59') })
  assert.deepEqual(resizeSpan(late, 'end', m('27:00'), FROM_FOUR), span('23:00', '23:45'))
})

test('화면 날짜의 분과 날짜·시각을 오간다', () => {
  assert.equal(toMinutes(DAY, '2026-12-19', '01:30'), 1530)
  assert.equal(toMinutes(DAY, '2026-12-17', '23:00'), -60)
  assert.deepEqual(fromMinutes(DAY, 1530), { date: '2026-12-19', time: '01:30' })
  assert.deepEqual(fromMinutes(DAY, 1440), { date: '2026-12-19', time: '00:00' })
})

const item = (over = {}) => ({ startDate: DAY, endDate: DAY, start: m('09:00'), end: m('10:00'), ...over })

test('끌기는 같은 날의 계획만 되고 저장 중·불러오는 중·시연 예시는 안 된다', () => {
  assert.deepEqual(dragHandles(item(), DAYTIME), { move: true, start: true, end: true })
  for (const over of [{ demo: true }, { endDate: '2026-12-19' }, { end: m('09:00') }, { pending: true }, { loading: true }]) {
    assert.equal(dragHandles(item(over), DAYTIME), null, JSON.stringify(over))
  }
})

test('잘린 블록은 보이는 쪽 끝만 조절한다', () => {
  assert.deepEqual(dragHandles(item({ start: m('07:00') }), DAYTIME), { move: false, start: false, end: true })
  assert.deepEqual(dragHandles(item({ end: m('23:30') }), DAYTIME), { move: false, start: true, end: false })
  assert.equal(dragHandles(item({ start: m('07:00'), end: m('23:30') }), DAYTIME), null)
})

const when = (startTime, endTime, date = DAY) => ({ startDate: date, startTime, endDate: date, endTime })

test('반복이 아닌 일정은 time·date도 함께 저장한다', () => {
  const plain = { id: 1, title: '회의', recurrence: { frequency: 'none' } }
  assert.deepEqual(eventPatch(plain, when('10:15', '11:15')), { ...when('10:15', '11:15'), time: '10:15', date: `${DAY} 10:15` })
})

const weekly = (exceptions = []) => ({ id: 2, title: '운동', startDate: '2026-12-11', endDate: '2026-12-11', startTime: '07:00', endTime: '08:00',
  recurrence: { frequency: 'weekly', interval: 1, weekdays: [5], endMode: 'never', exceptions } })

test('회차는 그 날짜의 예외만 바꾸고 앞서 바꾼 제목을 지킨다', () => {
  const other = { date: '2026-12-25', action: 'skip' }
  const source = weekly([{ date: DAY, action: 'override', title: '수영', startTime: '07:30' }, other])
  const { patch, error } = occurrencePatch(source, DAY, when('09:00', '10:00'))
  assert.equal(error, '')
  assert.deepEqual(Object.keys(patch), ['recurrence'])
  assert.deepEqual(patch.recurrence.exceptions, [{ date: DAY, action: 'override', title: '수영', startTime: '09:00', endTime: '10:00' }, other])
})

test('원본 시각으로 되돌려 놓으면 그 시각 예외가 사라진다', () => {
  const source = weekly([{ date: DAY, action: 'override', startTime: '09:00', endTime: '10:00' }])
  assert.deepEqual(occurrencePatch(source, DAY, when('07:00', '08:00')).patch.recurrence.exceptions, [])
})

test('예외가 상한이면 문구를 돌려주고, 최신 원본에 없는 회차는 gone이다', () => {
  const full = Array.from({ length: MAX_EXCEPTIONS }, (_, i) => ({ date: new Date(Date.UTC(2027, 0, 1) + i * 86400000).toISOString().slice(0, 10), action: 'skip' }))
  assert.notEqual(occurrencePatch(weekly(full), DAY, when('09:00', '10:00')).error, '')
  assert.equal(occurrencePatch(weekly([{ date: DAY, action: 'skip' }]), DAY, when('09:00', '10:00')).gone, true)
})

test('계획 블록 본문은 서버 항목 전체에 날짜와 시각만 덮는다', () => {
  const server = { id: 7, type: 'TASK', title: '초안', category: '업무', date: DAY, startTime: '09:00:00', endTime: '10:00:00', status: 'TODO', dday: false, note: '메모', version: 3 }
  assert.deepEqual(blockBody(server, { date: DAY, startTime: '11:00', endTime: '12:00' }), { ...server, startTime: '11:00', endTime: '12:00' })
})

test('계획 추가는 지금 다음 15분 칸, 지금이 그날이 아니면 09:00부터 60분이다', () => {
  assert.deepEqual(newPlanSeed(DAY, null), when('09:00', '10:00'))
  assert.deepEqual(newPlanSeed(DAY, m('14:00')), when('14:15', '15:15'))
  assert.deepEqual(newPlanSeed(DAY, m('23:10')), { startDate: DAY, startTime: '23:15', endDate: '2026-12-19', endTime: '00:15' })
  assert.deepEqual(newPlanSeed(DAY, m('23:50')), when('00:00', '01:00', '2026-12-19'))
})

test('빈 칸은 15분으로 내린 시각부터 60분이다', () => {
  assert.deepEqual(cellSeed(DAY, m('09:14') + 0.9), when('09:00', '10:00'))
  assert.deepEqual(cellSeed(DAY, m('23:30')), { startDate: DAY, startTime: '23:30', endDate: '2026-12-19', endTime: '00:30' })
})

test('참석자 확인은 로그인하고 계정 참석자가 있을 때 묻고, 반복이 아니며 전후 모두 끝난 일정만 뺀다', () => {
  const event = { attendeeIds: ['u2'], recurrence: { frequency: 'none' }, ...when('09:00', '10:00') }
  const ask = (source, next, options = {}) => needsAttendeeConfirm(source, next, { userId: 'u1', nowWall: `${DAY}T12:00`, ...options })
  assert.equal(ask(event, when('10:00', '11:00')), false)
  assert.equal(ask(event, when('13:00', '14:00')), true)
  assert.equal(ask({ ...event, ...when('13:00', '14:00') }, when('09:00', '10:00')), true)
  assert.equal(ask({ ...event, recurrence: weekly().recurrence }, when('10:00', '11:00')), true)
  assert.equal(ask(event, when('13:00', '14:00'), { userId: null }), false)
  // 이 브라우저에만 있는 참석자(숫자 ID)는 계정 참석자가 아니다
  assert.equal(ask({ ...event, attendeeIds: [3] }, when('13:00', '14:00')), false)
})
