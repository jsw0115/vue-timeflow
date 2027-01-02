// 타임라인 편집의 순수 계산: 화면 날짜 0시부터의 분, 15분 맞춤, 범위 제한, 끌기 가능 판정, 저장 값(DEC-376·377·378).
import { addDays } from '../quickInput/parseQuickInput.mjs'
import { changedFields, occurrenceDates, overrideFor, overridesError, recurrenceError, setOverride } from '../../utils/recurrence.mjs'

const STEP = 15, DAY = 1440
// 끝은 늦어도 23:45(원래 23:59인 끝은 움직이지 않으면 유지)
const LAST = DAY - STEP
const round = (m) => Math.round(m / STEP) * STEP
const ceil = (m) => Math.ceil(m / STEP) * STEP
const floor = (m) => Math.floor(m / STEP) * STEP
const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi)
const dayOf = (m) => Math.floor(m / DAY)
const pad = (n) => String(n).padStart(2, '0')

export const toMinutes = (screenDate, date, time) => (Date.parse(date + 'T' + time + ':00Z') - Date.parse(screenDate + 'T00:00:00Z')) / 60000
export function fromMinutes(screenDate, m) {
  const rest = m - dayOf(m) * DAY
  return { date: addDays(screenDate, dayOf(m)), time: pad(Math.floor(rest / 60)) + ':' + pad(rest % 60) }
}

/**
 * span({ start, end })을 wanted 자리로 옮긴다. 길이는 그대로이고 결과는 보이는 range 안, 같은 달력 날짜 안이다.
 * onlyDay(화면 날짜에서 며칠 뒤)를 주면 그 날짜를 벗어나지 않는다. 둘 자리가 없으면 null이다.
 */
export function moveSpan({ start, end }, wanted, range, onlyDay) {
  const length = end - start
  let best = null
  for (let day = dayOf(range.from); day <= dayOf(range.to - 1); day += 1) {
    if (onlyDay !== undefined && day !== onlyDay) continue
    const lo = ceil(Math.max(day * DAY, range.from)), hi = floor(Math.min(day * DAY + LAST, range.to) - length)
    if (lo > hi) continue
    const at = clamp(round(wanted), lo, hi)
    if (best === null || Math.abs(at - wanted) < Math.abs(best - wanted)) best = at
  }
  return best === null ? null : { start: best, end: best + length }
}

/** edge('start'|'end') 한쪽만 옮긴다. 움직인 끝만 15분에 맞추고, 보이는 길이가 15분보다 짧아지지 않는다. */
export function resizeSpan({ start, end }, edge, wanted, range) {
  const [lo, hi] = edge === 'start'
    ? [ceil(Math.max(dayOf(end) * DAY, range.from)), floor(Math.min(end, range.to) - STEP)]
    : [ceil(Math.max(start, range.from) + STEP), floor(Math.min(dayOf(start) * DAY + LAST, range.to))]
  if (lo > hi) return null
  const at = clamp(round(wanted), lo, hi)
  return edge === 'start' ? { start: at, end } : { start, end: at }
}

/** 끌 수 있는 것: 몸통(move)과 보이는 쪽 끝(start·end). 끌 수 없으면 null이다. */
export function dragHandles({ demo, startDate, endDate, start, end, pending, loading }, range) {
  if (demo || pending || loading || startDate !== endDate || !(end > start)) return null
  const head = start >= range.from && start < range.to, tail = end > range.from && end <= range.to
  return head || tail ? { move: head && tail, start: head, end: tail } : null
}

export const isRecurring = (event) => !!event.recurrence?.frequency && event.recurrence.frequency !== 'none'

/** 회차가 아닌 일정의 저장 값. 반복이 아니면 일정 화면처럼 time·date도 함께 넘긴다(로그아웃 저장은 넘긴 필드만 덮는다). */
export function eventPatch(source, { startDate, startTime, endDate, endTime }) {
  const patch = { startDate, startTime, endDate, endTime }
  return isRecurring(source) ? patch : { ...patch, time: startTime, date: startDate + ' ' + startTime }
}

/**
 * 반복 일정의 한 회차만 바꾸는 저장 값. source는 보내기 직전의 최신 원본이다.
 * 그 회차가 원본에 없으면 { gone: true }, 반복 검사에 걸리면 error에 문구가 있다.
 */
export function occurrencePatch(source, date, { startTime, endTime }) {
  if (!occurrenceDates(source.startDate, source.recurrence, date, date).includes(date)) return { gone: true }
  const title = overrideFor(source.recurrence, date)?.title ?? source.title
  const recurrence = setOverride(source.recurrence, date, changedFields(source, { title, startTime, endTime }))
  return { patch: { recurrence }, error: recurrenceError(recurrence, source.startDate) || overridesError({ ...source, recurrence }) }
}

/** 계획 블록의 PUT 본문: 서버 항목 전체에 날짜와 시각만 덮는다. */
export const blockBody = (item, { date, startTime, endTime }) => ({ ...item, date, startTime, endTime })

function hourFrom(screenDate, m) {
  const from = fromMinutes(screenDate, m), to = fromMinutes(screenDate, m + 60)
  return { startDate: from.date, startTime: from.time, endDate: to.date, endTime: to.time }
}
/** "계획 추가"의 시작값. nowMinutes는 지금이 그 날짜의 하루 밖이면 null이다. */
export const newPlanSeed = (date, nowMinutes) => hourFrom(date, nowMinutes === null ? 9 * 60 : (Math.floor(nowMinutes / STEP) + 1) * STEP)
/** 빈 칸을 누른 자리의 시작값 */
export const cellSeed = (date, minute) => hourFrom(date, floor(minute))

/**
 * 저장 전에 참석자 확인이 필요한가. 계정 참석자(문자열 ID)가 있을 때만 묻고, 반복이 아니며 전후가 모두 끝난 일정은 뺀다.
 * nowWall은 계정 시간대의 지금 'YYYY-MM-DDTHH:mm'이다.
 */
export function needsAttendeeConfirm(source, next, { userId, nowWall }) {
  if (!userId || !source.attendeeIds?.some((id) => typeof id === 'string')) return false
  const over = (event) => event.endDate + 'T' + event.endTime <= nowWall
  return isRecurring(source) || !(over(source) && over(next))
}
