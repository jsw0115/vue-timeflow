// 주간·월간·연간 플래너가 함께 쓰는 계산: 계정 기간 조회, 주간 시간표의 블록 자리, 최장 연속 기록(FD-11).
import { reactive, watch } from 'vue'
import { session } from '../auth/session.js'
import { wallClock } from '../quickInput/parseQuickInput.mjs'
import { recordingSeconds } from '../recording/recordingClient.mjs'
import { occurrenceLink } from '../../utils/recurrence.mjs'
import { categoryText } from '../../store/categories.js'
import { tr } from '../../store/locale'

/** 분류 이름. 기본 이름과 서버가 붙이는 '미분류', 도넛의 '그 외'만 옮기고 사용자가 지은 이름은 그대로 둔다. */
export const categoryName = (name) => (name === '미분류' || name === '그 외' ? tr(name) : categoryText(name))

/**
 * 계정 조회 하나. key(기간)나 계정이 바뀌면 앞 값을 바로 비우고 늦게 온 응답은 버린다. 로그아웃이면 읽지 않는다.
 * components/ListLoadState가 그대로 받는 모양이다.
 */
export function useAccountData(key, load) {
  const state = reactive({ data: null, loading: false, loaded: false, error: false })
  let asked = 0
  async function reload() {
    const mine = ++asked
    Object.assign(state, { data: null, loaded: false, error: false, loading: !!session.userId })
    if (!session.userId) return
    try {
      const data = await load()
      if (mine === asked) Object.assign(state, { data, loaded: true, loading: false })
    } catch {
      if (mine === asked) Object.assign(state, { error: true, loading: false })
    }
  }
  watch(() => [session.userId, key()].join(), reload, { immediate: true })
  return { mode: 'server', state, reload }
}

const HOUR = 3600000
// 블록의 최소 높이만큼의 시간(한 시간 --sp-48이라 눌림 영역 --hit-min 이상). 짧은 블록끼리 덮지 않게 줄도 이 길이로 나눈다
const MIN_SPAN = 60 * 60000
const wall = (date, time) => Date.parse(date + 'T' + time + ':00Z')
const hhmm = (ms) => new Date(ms).toISOString().slice(11, 16)

/** 시작 순으로 비어 있는 첫 줄에 둔다. 돌려주는 값은 줄 수다. */
function assignLanes(items) {
  const ends = []
  for (const item of items.sort((a, b) => a.start - b.start)) {
    let lane = ends.findIndex((end) => end <= item.start)
    if (lane < 0) lane = ends.length
    ends[lane] = item.end
    item.lane = lane
  }
  return ends.length
}

/**
 * 일곱 날의 자료([{ date, events, blocks, records }])를 한 시간축의 블록 자리로 바꾼다.
 * 축은 08~23시이고 그 밖의 항목이 있으면 넓혀 빠지는 항목이 없다. 겹치면 줄을 나누며 계획 줄이 왼쪽, 실제 줄이 오른쪽이다.
 * 자리는 DayTimeline처럼 계정 시간대의 벽시계다.
 */
export function weekLayout(days, { startHour = 0, timeZone = '' } = {}) {
  const rows = days.map(({ date, events = [], blocks = [], records = [] }) => {
    const dayStart = wall(date, '00:00') + startHour * HOUR, dayEnd = dayStart + 24 * HOUR
    const item = (kind, key, from, to, title, more) => {
      const start = Math.max(dayStart, Math.min(from, dayEnd - MIN_SPAN))
      const end = Math.min(dayEnd, Math.max(to, start + MIN_SPAN))
      return { kind, key, title, from: hhmm(from), to: hhmm(to), start: start - dayStart, end: end - dayStart, ...more }
    }
    const plans = [
      ...events.map((e) => item('plan', 'e:' + e.occurrenceKey, wall(e.startDate, e.startTime), wall(e.endDate, e.endTime), e.title, { category: e.category, demo: e.origin === 'demo', link: occurrenceLink(e) })),
      ...blocks.map((b) => item('plan', 'b:' + b.id, wall(b.date, b.startTime), wall(b.date, b.endTime), b.title, { block: true, link: { path: '/planner/daily', query: { date } } })),
    ]
    const actuals = records.map((r) => {
      const from = wallClock(Date.parse(r.startedAt), timeZone), to = wallClock(Date.parse(r.endedAt), timeZone)
      // 시계를 되돌리는 시간의 기록은 벽시계 끝이 시작보다 이를 수 있다
      return item('actual', 'r:' + r.id, from, Math.max(from, to), r.title, { seconds: recordingSeconds(r), link: { path: '/planner/daily', query: { date, recording: r.id } } })
    })
    const planLanes = assignLanes(plans), actualLanes = assignLanes(actuals)
    for (const actual of actuals) actual.lane += planLanes
    return { date, items: [...plans, ...actuals].sort((a, b) => a.start - b.start || a.lane - b.lane), lanes: planLanes + actualLanes || 1 }
  })
  const all = rows.flatMap((row) => row.items)
  const first = Math.min(8 - startHour, ...all.map((i) => Math.floor(i.start / HOUR)))
  const last = Math.max(23 - startHour, ...all.map((i) => Math.ceil(i.end / HOUR)))
  const span = (last - first) * HOUR
  for (const row of rows) for (const i of row.items) {
    i.style = { top: ((i.start - first * HOUR) / span) * 100 + '%', height: ((i.end - i.start) / span) * 100 + '%', left: (i.lane / row.lanes) * 100 + '%', width: (1 / row.lanes) * 100 + '%' }
  }
  return { hours: Array.from({ length: last - first }, (_, i) => (startHour + first + i) % 24), days: rows }
}

/** 실제 기록이 있는 날(actualMinutes > 0)이 가장 길게 이어진 일수. days는 서버 실행률의 날짜 순 하루 목록(빠지는 날 없음)이다. */
export function longestStreak(days) {
  let best = 0, run = 0
  for (const day of days ?? []) {
    run = day.actualMinutes > 0 ? run + 1 : 0
    best = Math.max(best, run)
  }
  return best
}
