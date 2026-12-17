// 서머타임 전환일 전후 15분 간격 순간마다 프런트 accountToday와 서버 Day.dateOf 규칙(벽시계 시 < 시작 시각이면 전날)이 같은지 검증한다(IMP-038 (6)).
import test from 'node:test'
import assert from 'node:assert/strict'
import { accountToday } from '../src/features/quickInput/parseQuickInput.mjs'

/** 서버 DayPolicy.Day.dateOf와 같은 규칙: 그 시간대 벽시계 시가 시작 시각보다 이르면 전날. 서버 규칙을 시험 안에 같은 식으로 다시 쓴 기준값이다. */
function serverDateOf(timeZone, startHour, instant) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit' }).formatToParts(instant).map((x) => [x.type, x.value]))
  const date = Date.UTC(+p.year, +p.month - 1, +p.day) - (+p.hour < startHour ? 86400000 : 0)
  return new Date(date).toISOString().slice(0, 10)
}

// 전환 순간(UTC). 전후 12시간을 본다.
const TRANSITIONS = {
  'America/Los_Angeles': ['2027-03-14T10:00:00Z', '2026-11-01T09:00:00Z', '2026-03-08T10:00:00Z'],
  'America/New_York': ['2027-03-14T07:00:00Z', '2026-11-01T06:00:00Z'],
  'Pacific/Auckland': ['2026-09-26T14:00:00Z', '2027-04-03T14:00:00Z'],
  'Asia/Seoul': ['2026-11-18T15:00:00Z'], // 서머타임 없는 비교 기준
}

test('서머타임 전환일 전후에도 accountToday가 서버 Day.dateOf와 같은 날짜를 돌려준다', () => {
  const diffs = []
  for (const [zone, instants] of Object.entries(TRANSITIONS)) {
    for (const at of instants) {
      for (let startHour = 0; startHour <= 6; startHour += 1) {
        for (let ms = Date.parse(at) - 12 * 3600000; ms <= Date.parse(at) + 12 * 3600000; ms += 900000) {
          const now = new Date(ms)
          const got = accountToday({ timeZone: zone, startHour }, now)
          const want = serverDateOf(zone, startHour, now)
          if (got !== want) diffs.push(`${zone} 시작${startHour}시 ${now.toISOString()}: 프런트 ${got} 서버 ${want}`)
        }
      }
    }
  }
  assert.deepEqual(diffs, [], `갈린 순간 ${diffs.length}건\n${diffs.slice(0, 12).join('\n')}`)
})

test('로스앤젤레스 시작 3시 봄 전환일 03:30 PDT는 03-14이다', () => {
  assert.equal(accountToday({ timeZone: 'America/Los_Angeles', startHour: 3 }, new Date('2027-03-14T10:30:00Z')), '2027-03-14')
  assert.equal(accountToday({ timeZone: 'America/Los_Angeles', startHour: 3 }, new Date('2027-03-14T09:59:00Z')), '2027-03-13') // 01:59 PST
})
