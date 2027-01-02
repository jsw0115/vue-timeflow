// 재배치 제안(PR-19 UF-137)과 플래너 계획 블록: 요청 경로, 시각 정리, 고른 항목만 보내는 본문, 되돌리기 본문, 화면 연결을 검사한다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { MAX_DELAY, MIN_DELAY, applyBody, createRescheduleClient, defaultFrom, hhmm, moveText, timedBlocks, undoBody } from '../src/features/planner/reschedule.mjs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('한도는 서버와 같고 요청 경로가 맞다', async () => {
  const server = read('../backend/src/main/java/kr/timebar/diary/planner/Rescheduler.java')
  assert.match(server, new RegExp(`MIN_DELAY = ${MIN_DELAY}, MAX_DELAY = ${MAX_DELAY}`))
  const calls = []
  const client = createRescheduleClient(async (path, options = {}) => { calls.push([path, options.method ?? 'GET', options.body ?? null]); return [] })
  await client.blocks('2026-11-25')
  await client.preview({ date: '2026-11-25', from: '11:00', delayMinutes: 30 })
  await client.apply([{ kind: 'block', id: '1', version: 2, startTime: '11:30', endTime: '12:30' }])
  assert.deepEqual(calls.map((c) => c.slice(0, 2)), [['/api/planner/items?date=2026-11-25', 'GET'], ['/api/planner/reschedule/preview', 'POST'], ['/api/planner/reschedule/apply', 'POST']])
  assert.deepEqual(JSON.parse(calls[1][2]), { date: '2026-11-25', from: '11:00', delayMinutes: 30 })
})

test('계획 블록: 시간이 있고 취소하지 않은 블록(끝낸 것 포함, IMP-052 (1)), 서버 시각을 HH:mm으로. 날짜는 지니고 하루로 자르는 일은 dayData가 한다', () => {
  const items = [
    { id: 1, title: '보고서', date: '2026-11-25', startTime: '11:00:00', endTime: '12:00:00', status: 'SCHEDULED' },
    { id: 2, title: '끝낸 일', date: '2026-11-25', startTime: '13:00', endTime: '14:00', status: 'DONE' },
    { id: 3, title: '시간 없음', date: '2026-11-25', startTime: null, endTime: null, status: 'TODO' },
    { id: 4, title: '취소', date: '2026-11-26', startTime: '09:00', endTime: '10:00', status: 'CANCELLED' },
    { id: 5, title: '날짜 없음', date: null, startTime: '09:00', endTime: '10:00', status: 'TODO' },
  ]
  const blocks = timedBlocks(items)
  assert.deepEqual(blocks.map(({ item, ...block }) => block), [{ id: 1, title: '보고서', date: '2026-11-25', startTime: '11:00', endTime: '12:00', category: '' }, { id: 2, title: '끝낸 일', date: '2026-11-25', startTime: '13:00', endTime: '14:00', category: '' }])
  // 저장에 쓰는 서버 항목은 그대로 남긴다
  assert.equal(blocks[0].item, items.find((item) => item.id === 1))
  // IMP-109 ①: 실제 기록(ACTUAL) 항목은 계획이 아니다
  assert.deepEqual(timedBlocks([{ id: 9, type: 'ACTUAL', title: '실제', date: '2026-11-25', startTime: '09:00:00', endTime: '10:00:00', status: 'DONE' }]), [])
  assert.equal(hhmm('bad'), '')
  assert.equal(defaultFrom(new Date(2026, 10, 25, 11, 37)), '11:35')
  // 하루 시작이 4시면 01:37은 24일의 끝이다. 서버도 그렇게 읽으므로 25일 화면에서는 하루의 처음부터다
  const dawn = new Date(2026, 10, 25, 1, 37), at = (date, startHour) => defaultFrom(dawn, { date, today: '2026-11-24', startHour })
  assert.equal(at('2026-11-25', 4), '04:00')
  assert.equal(at('2026-11-24', 4), '01:35')
  assert.equal(defaultFrom(dawn, { date: '2026-11-25', today: '2026-11-25', startHour: 0 }), '01:35')
  assert.equal(defaultFrom(new Date(2026, 10, 25, 11, 37), { date: '2026-11-26', today: '2026-11-25', startHour: 4 }), '11:35')
  assert.match(read('src/components/RescheduleDialog.vue'), /defaultFrom\(new Date\(\), \{ date: props\.date, today: dayBoundary\.today\(\), startHour: dayBoundary\.state\.startHour, timeZone: dayBoundary\.state\.timeZone \}\)/)
})

test('고른 항목만 제안 때 version으로 보내고, 되돌리기는 옮긴 뒤 version과 원래 시각을 보낸다. 일정은 보내지 않는다', () => {
  const moves = [
    { kind: 'block', id: '1', version: 2, before: { startTime: '11:00', endTime: '12:00' }, after: { startTime: '11:30', endTime: '12:30' } },
    { kind: 'task', id: 'T1', version: 4, before: { dueTime: '16:00' }, after: { dueTime: '16:30' } },
  ]
  assert.deepEqual(applyBody(moves, new Set(['task:T1'])), [{ kind: 'task', id: 'T1', version: 4, dueTime: '16:30' }])
  assert.deepEqual(undoBody([{ ...moves[0], version: 3 }]), [{ kind: 'block', id: '1', version: 3, startTime: '11:00', endTime: '12:00' }])
  assert.equal(moveText(moves[0]), '11:00–12:00 → 11:30–12:30')
  assert.equal(moveText(moves[1]), '마감 16:00 → 16:30')
  assert.doesNotMatch(read('src/features/planner/reschedule.mjs'), /kind: 'schedule'/)
})

test('화면: 일정은 옮기지 않는다고 밝히고, 고른 것만 옮기며 되돌리기가 있고, 계획 블록은 글자로 구분한다', () => {
  const dialog = read('src/components/RescheduleDialog.vue')
  assert.match(dialog, /일정은 다른 사람과의 약속일 수 있어 옮기지 않아요/)
  assert.match(dialog, /tr\('고른 \{n\}개 옮기기', \{ n: chosen\.size \}\)/)
  assert.match(dialog, /@click="undo">\{\{ tr\('되돌리기'\) \}\}<\/TbButton>/)
  assert.match(dialog, /다른 곳에서 먼저 바뀌어 옮기지 않은 항목이 있어요/)
  const planner = read('src/views/planner/PlannerDailyView.vue')
  // 계획 블록 그리기는 오늘 화면과 함께 쓰는 DayTimeline으로 옮겼다(T6). 모양 클래스·보이는 글자 "블록"·읽히는 "계획 블록:"을 그 파일에서 본다
  assert.match(planner, /<DayTimeline [^>]*:blocks="dayBlocks"/)
  const timeline = read('src/features/planner/DayTimeline.vue')
  assert.match(timeline, /block: 'tl-item tl-plan tl-plan-block'/)
  assert.match(timeline, /<small v-if="item\.kind === 'block'" class="tl-tag">\{\{ tr\('블록'\) \}\}<\/small>/)
  assert.match(timeline, /<span class="sr-only">\{\{ item\.label \}\}<\/span>/)
  assert.match(timeline, /tr\('계획 블록: \{from\}–\{to\} \{title\}'/)
  // 최종 리뷰 I4: 옛 .button-text(40px)에서 TbButton ghost(눌림 영역 --hit-min)로 바꿨다. 로그인 조건·처리기·문구는 같다
  assert.match(planner, /<TbButton v-if="session\.userId" variant="ghost" size="dense" @click="rescheduling = true">\{\{ tr\('계획이 밀렸나요\?'\) \}\}<\/TbButton>/)
})
