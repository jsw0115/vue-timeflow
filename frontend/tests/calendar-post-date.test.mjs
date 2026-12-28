// 캘린더의 "내 기록"이 계정 기록(저장 시각이 UTC인 메모·WBS)을 사용자 시간대의 날짜 칸에 넣는지 검사한다(IMP-045 (5)).
process.env.TZ = 'Asia/Seoul'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as dates from '../src/utils/postValidation.mjs'
import { accountToday } from '../src/features/quickInput/parseQuickInput.mjs'

test('저장 시각은 사용자 시간대의 날짜로 바꾸고, 날짜만 있으면 그대로 쓴다', () => {
  assert.equal(dates.postCellDate({ kind: '메모', at: '2026-12-21T16:30:00.123456Z' }), '2026-12-22')
  assert.equal(dates.postCellDate({ kind: 'WBS', at: '2026-12-22T03:00:00Z' }), '2026-12-22')
  process.env.TZ = 'America/New_York'
  assert.equal(dates.postCellDate({ kind: '메모', at: '2026-12-22' }), '2026-12-22', '날짜만 있는 값을 UTC로 읽으면 하루 밀린다')
  assert.equal(dates.postCellDate({ kind: 'WBS', at: '2026-12-22T03:00:00Z' }), '2026-12-21')
  process.env.TZ = 'Asia/Seoul'
  assert.equal(dates.postCellDate({ kind: '메모', at: 'T' }), null)
  assert.equal(dates.postCellDate({ kind: '메모' }), null)
})

test('달력 칸의 날짜는 기기 시간대가 아니라 계정 시간대·하루 시작 시각을 따른다(IMP-068 (7))', () => {
  const day = (now) => accountToday({ timeZone: 'America/New_York', startHour: 4 }, now)
  // 뉴욕 12-22 03:00은 하루 시작(04시) 전이라 21일이다. 기기(서울)로는 22일이다
  assert.equal(dates.postCellDate({ kind: '메모', at: '2026-12-22T08:00:00Z' }, day), '2026-12-21')
  assert.equal(dates.postCellDate({ kind: '메모', at: '2026-12-22T09:00:00Z' }, day), '2026-12-22')
  assert.equal(dates.postCellDate({ kind: '메모', at: '2026-12-22' }, day), '2026-12-22', '날짜만 있는 값은 그대로다')
  assert.equal(dates.postCellDate({ kind: '다이어리', at: '2026-12-22T08:00:00Z', date: '2026-12-20' }, day), '2026-12-20')
})

test('다이어리·머니로그는 저장한 날이 아니라 그 기록의 날짜에 넣고, 따로 보이는 D-Day는 넣지 않는다', () => {
  const at = '2026-12-22T03:00:00Z'
  assert.equal(dates.postCellDate({ kind: '다이어리', at, date: '2026-12-20' }), '2026-12-20')
  assert.equal(dates.postCellDate({ kind: '머니로그', at, date: '2026-12-19' }), '2026-12-19')
  assert.equal(dates.postCellDate({ kind: 'D-day', at, date: '12월 31일' }), null)
})

test('달력은 postCellDate를 쓰고, 색인은 at을 그대로 두고 기록의 날짜만 더한다', () => {
  const read = (file) => readFileSync(new URL('../src/' + file, import.meta.url), 'utf8')
  assert.match(read('views/home/CalendarView.vue'), /add\(postCellDate\(p, dayBoundary\.today\), \{ kind: 'post'/)
  const index = read('store/tagging.js')
  assert.match(index, /payload\.at = item\.createdAt \|\| item\.at/)
  assert.match(index, /if \(item\.date\) payload\.date = item\.date/)
})
