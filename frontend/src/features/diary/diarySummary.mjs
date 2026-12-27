// 다이어리 화면의 달력과 기간 요약을 날짜 글자(YYYY-MM-DD)만으로 계산한다(FD-26).
import { addDays } from '../quickInput/parseQuickInput.mjs'
import { MOODS, moodCode } from '../../utils/mood.mjs'

// UTC로만 세어 브라우저 시간대와 서머타임에 흔들리지 않는다
const weekday = (date) => new Date(date + 'T00:00:00Z').getUTCDay()
const lastDay = (year, month) => new Date(Date.UTC(year, month, 0)).getUTCDate()

/** month(YYYY-MM)의 날짜들과 1일의 요일(0=일) */
export function monthCalendar(month) {
  const [y, m] = month.split('-').map(Number)
  return { offset: weekday(month + '-01'), dates: Array.from({ length: lastDay(y, m) }, (_, i) => month + '-' + String(i + 1).padStart(2, '0')) }
}

/** 몇 달 전의 같은 날. 그 달에 없는 날이면 말일이다 */
function monthsBefore(date, months) {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1 - months, Math.min(d, lastDay(y, m - months)))).toISOString().slice(0, 10)
}

const STARTS = {
  week: (today) => addDays(today, -((weekday(today) + 6) % 7)), // 플래너처럼 월요일부터
  month: (today) => today.slice(0, 8) + '01',
  quarter: (today) => addDays(monthsBefore(today, 3), 1),
  half: (today) => addDays(monthsBefore(today, 6), 1),
  year: (today) => today.slice(0, 4) + '-01-01',
}
/** 프리셋 기간. today는 계정 기준 오늘이고 기간은 그날에 끝난다 */
export const presetRange = (id, today) => ({ from: STARTS[id](today), to: today })
export const dayCount = (from, to) => (Date.parse(to) - Date.parse(from)) / 86400000 + 1

const tagName = (name) => String(name).normalize('NFKC').replace(/^#/, '').toLowerCase()

/**
 * 기간 안 다이어리를 날 수로만 센다. 같은 날 여러 편이면 쓴 날·기분·태그를 날마다 한 번씩 센다.
 * textTags는 제목·본문에 적은 #태그를 읽는 함수다(태그 화면과 같은 parseTags).
 */
export function summarize(diaries, from, to, textTags = () => []) {
  const days = new Set(), moods = new Map(), tags = new Map()
  const add = (map, key, date) => map.set(key, (map.get(key) ?? new Set()).add(date))
  for (const { date, mood, tags: names, title, body } of diaries) {
    if (!date || date < from || date > to) continue
    days.add(date)
    if (moodCode(mood)) add(moods, moodCode(mood), date)
    for (const name of [...(names ?? []), ...textTags(`${title ?? ''} ${body ?? ''}`)]) add(tags, tagName(name), date)
  }
  return {
    days: days.size,
    moods: MOODS.filter(({ code }) => moods.has(code)).map(({ code, label }) => ({ code, label, days: moods.get(code).size })),
    tags: [...tags].map(([name, dates]) => ({ name, days: dates.size })).sort((a, b) => b.days - a.days || a.name.localeCompare(b.name, 'ko')).slice(0, 5),
  }
}
