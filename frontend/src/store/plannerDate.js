import { computed, ref, watch } from 'vue'
import { localDate } from '../utils/postValidation.mjs'
import { dayBoundary } from '../features/records/dayBoundary.mjs'
import { session } from '../features/auth/session.js'
import { formatDate } from '../features/i18n/locale.mjs'
import { bodyLocale, tr } from './locale'

/**
 * 플래너 기간 이동 — 일/주/월/연 화면이 같은 기준일을 공유한다.
 * 한 화면에서 날짜를 옮기고 다른 화면으로 넘어가도 같은 시점을 이어서 본다.
 */
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토']

const now = ref(Date.now())
/** 오늘 화면과 같은 오늘(YYYY-MM-DD): 계정 시간대에서 하루 시작 시각 전이면 전날이다(DEC-163). 시간표와 지금 선도 이 시간대로 그린다. */
export const today = computed(() => dayBoundary.today(new Date(now.value)))
/** 지금을 새로 읽고 오늘을 돌려준다. */
export function refreshToday(ms = Date.now()) {
  now.value = ms
  return today.value
}
// 정오로 두면 자정이 없는 서머타임 날에도 하루가 밀리지 않는다
const noon = (day) => new Date(day + 'T12:00:00')

export const cursor = ref(noon(today.value))
/** 사용자가 날짜를 골랐는지. 고르기 전에는 늦게 온 하루 시작 시각이나 날이 바뀌는 것을 따라간다. */
export const moved = ref(false)
watch(today, (day) => { if (!moved.value) cursor.value = noon(day) }, { flush: 'sync' })

function clone(d) {
  return new Date(d.getTime())
}
export function shift(unit, delta) {
  const d = clone(cursor.value)
  if (unit === 'day') d.setDate(d.getDate() + delta)
  else if (unit === 'week') d.setDate(d.getDate() + delta * 7)
  else if (unit === 'month' || unit === 'year') {
    // 1일에서 옮겨야 다음 달로 넘치지 않는다. 옮긴 달에 없는 날은 그 달의 마지막 날이다
    const day = d.getDate()
    d.setDate(1)
    d.setMonth(d.getMonth() + delta * (unit === 'year' ? 12 : 1))
    d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()))
  }
  cursor.value = d
  moved.value = true
}
/** 고른 날짜(YYYY-MM-DD)를 연다. */
export function openDate(day) {
  cursor.value = noon(day)
  moved.value = true
}
export function goToday() {
  moved.value = false
  cursor.value = noon(refreshToday())
}
/** 플래너 네 보기가 주소의 ?date=를 연다. 보기를 바꾸거나 뒤로 가기로 돌아와도 따른다. 네 보기가 함께 쓰는 기간 막대가 부른다 */
export function followDateQuery(route) {
  watch([() => route.path, () => route.query.date], ([path, date]) => {
    if (/^\/planner\/(daily|weekly|monthly|yearly)$/.test(path) && /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(+noon(date))) openDate(date)
  }, { immediate: true, flush: 'sync' })
}

// 고른 날짜가 화면을 떠난 뒤나 다른 계정에 남으면 다음 날 메뉴로 열어도 어제가 열린다(IMP-066 (3))
watch(() => session.userId, (_, before) => { if (before) goToday() }, { flush: 'sync' })
/** 플래너 밖으로 나가면 오늘로 되돌린다. 일·주·월·연 화면 사이에서는 고른 날짜를 지킨다. 화면이 바뀐 뒤에 되돌려 떠나는 화면이 다시 읽지 않게 한다 */
export function forgetDateOnLeave(route) {
  watch(() => route.path, (path) => { if (path !== '/planner' && !path.startsWith('/planner/')) goToday() }, { flush: 'post' })
}

/** 그 주의 월요일 */
function startOfWeek(d) {
  const s = clone(d)
  const day = s.getDay()
  s.setDate(s.getDate() - (day === 0 ? 6 : day - 1))
  return s
}
function fmt(d) {
  return d.getMonth() + 1 + '.' + d.getDate()
}

// 기간 이름은 본문 언어를 따른다(PR-32). 한국어는 예전 모양 그대로다
const ko = () => bodyLocale.value === 'ko'
const shortDate = (d) => formatDate(d, bodyLocale.value, { month: 'short', day: 'numeric' })
export const dayLabel = computed(() => {
  const d = cursor.value
  if (!ko()) return formatDate(d, bodyLocale.value, { weekday: 'short', month: 'short', day: 'numeric' })
  return d.getMonth() + 1 + '월 ' + d.getDate() + '일 (' + WEEKDAYS[d.getDay()] + ')'
})
export const weekLabel = computed(() => {
  const from = startOfWeek(cursor.value)
  const to = clone(from)
  to.setDate(to.getDate() + 6)
  const nth = Math.ceil(from.getDate() / 7)
  const month = ko() ? from.getMonth() + 1 + '월' : formatDate(from, bodyLocale.value, { month: 'long' })
  return tr('{month} {nth}주차 ({from} ~ {to})', { month, nth, from: ko() ? fmt(from) : shortDate(from), to: ko() ? fmt(to) : shortDate(to) })
})
export const monthLabel = computed(() => (ko() ? cursor.value.getFullYear() + '년 ' + (cursor.value.getMonth() + 1) + '월' : formatDate(cursor.value, bodyLocale.value, { year: 'numeric', month: 'long' })))
export const yearLabel = computed(() => tr('{year}년 로드맵', { year: cursor.value.getFullYear() }))

/** 이 달의 날짜 격자 — 앞뒤 달 날짜는 out으로 표시 */
export const monthGrid = computed(() => {
  const first = new Date(cursor.value.getFullYear(), cursor.value.getMonth(), 1)
  const start = startOfWeek(first)
  const cells = []
  for (let i = 0; i < 42; i += 1) {
    const d = clone(start)
    d.setDate(d.getDate() + i)
    cells.push({
      key: localDate(d),
      date: d.getDate(),
      out: d.getMonth() !== cursor.value.getMonth(),
      // 기록 강도는 날짜에서 결정적으로 만들어 화면이 흔들리지 않게 한다
      level: d.getMonth() !== cursor.value.getMonth() ? 0 : Math.abs(Math.sin(d.getDate() * 1.7)) > 0.55 ? 3 : Math.abs(Math.sin(d.getDate() * 2.3)) > 0.4 ? 2 : 1,
    })
  }
  return cells
})

/** 이번 주 7일 */
export const weekDays = computed(() => {
  const from = startOfWeek(cursor.value)
  return Array.from({ length: 7 }, (_, i) => {
    const d = clone(from)
    d.setDate(d.getDate() + i)
    return { key: localDate(d), label: WEEKDAYS[d.getDay()], date: d.getDate() }
  })
})
