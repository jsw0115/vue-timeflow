// 통계 화면이 계정 오늘에서 조회 기간을 정하고 분류 이름·차이를 문구로 바꾼다.
import { CATEGORY_COLORS } from '../../design-system/donut.mjs'
import { addDays } from '../quickInput/parseQuickInput.mjs'
import { korean } from '../i18n/translate.mjs'
import { formatMinutes } from './statsClient.mjs'

const mondayOf = (date) => addDays(date, -((new Date(date + 'T00:00:00Z').getUTCDay() + 6) % 7))
function monthsBefore(date, count) {
  const [year, month] = date.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1 - count, 1)).toISOString().slice(0, 10)
}

// 아직 오지 않은 계획이 섞이면 실제가 모자라 보이므로 끝은 늘 오늘이다
const FIRST = {
  day: (today) => addDays(today, -13),
  week: (today) => addDays(mondayOf(today), -49),
  month: (today) => monthsBefore(today, 5),
}
export const compareRange = (unit, today) => ({ from: FIRST[unit](today), to: today })

/** 최근 8주(이번 주 포함)와, 요일까지 맞춰 8주 앞의 같은 길이 기간 */
export function categoryRange(today) {
  const { from, to } = compareRange('week', today)
  return { from, to, previousFrom: addDays(from, -56), previousTo: addDays(to, -56) }
}

/** groupRows 구간(from, to는 오늘에서 잘림)이 아직 끝나지 않았는지. 구간의 첫날로 본다. */
export function isOpen(unit, from, today) {
  if (unit === 'month') return from.slice(0, 7) === today.slice(0, 7)
  return unit === 'week' ? addDays(mondayOf(from), 6) >= today : from === today
}

/** 기본 분류 이름과 '그 외'만 옮긴다. 사용자가 지은 이름은 그대로 둔다. */
export const categoryName = (label, t = korean) => (label === '그 외' || Object.prototype.hasOwnProperty.call(CATEGORY_COLORS, label) ? t(label) : label)

/** 계획 대비 실제의 차이. 계획이 없으면 비교하지 않는다. */
export function planGapText(planned, actual, t = korean) {
  if (!planned) return t('비교할 계획 없음')
  const gap = actual - planned
  if (!gap) return t('계획한 시간과 같아요')
  return gap < 0 ? t('계획보다 {time} 적어요', { time: formatMinutes(-gap, t) }) : t('계획보다 {time} 많아요', { time: formatMinutes(gap, t) })
}
