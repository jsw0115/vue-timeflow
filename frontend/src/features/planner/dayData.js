// 하루(날짜 하나)의 계획 블록·일정·실제 기록을 모은다. 오늘 화면과 플래너 일간이 같은 값을 쓴다(T6).
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { events as allEvents } from '../../store/appState'
import { eventOccurrences } from '../../utils/recurrence.mjs'
import { localDate } from '../../utils/postValidation.mjs'
import { useRecording } from '../recording/useRecording.js'
import { dayBoundary, dayRange } from '../records/dayBoundary.mjs'
import { session } from '../auth/session.js'
import { apiRequest } from '../auth/apiRequest.js'
import { createRescheduleClient, timedBlocks } from './reschedule.mjs'

const rescheduleClient = createRescheduleClient(apiRequest)

/** 일정 회차의 시작·끝(이 브라우저 시간대 밀리초) */
export const eventSpan = (event) => ({ start: +new Date(event.startDate + 'T' + event.startTime + ':00'), end: +new Date(event.endDate + 'T' + event.endTime + ':00') })

/** 끝낸 기록에서 일시정지를 뺀 구간들. 서버 ExecutionRate와 같은 규칙이다 */
function activeSpans(record) {
  const end = Date.parse(record.endedAt), spans = []
  let cursor = Date.parse(record.startedAt)
  for (const pause of [...(record.pauses ?? [])].sort((a, b) => Date.parse(a.from) - Date.parse(b.from))) {
    spans.push({ start: cursor, end: Date.parse(pause.from) })
    cursor = Math.max(cursor, pause.to ? Date.parse(pause.to) : end)
  }
  return [...spans, { start: cursor, end }]
}
/** 하루 범위 안의 분. 겹치는 시간은 한 번만 센다 */
function minutesIn(day, spans) {
  let total = 0, counted = day.start
  for (const span of [...spans].sort((a, b) => a.start - b.start)) {
    const start = Math.max(span.start, counted), end = Math.min(span.end, day.end)
    if (end > start) { total += end - start; counted = end }
  }
  return Math.floor(total / 60000)
}
/** 타임라인과 같은 자료로 그 하루의 계획·실제 합계(분)를 낸다. 시연 일정(origin 'demo')은 내 계획이 아니라 세지 않는다(P7) */
export function dayTotals({ date, events, blocks, records }) {
  const day = dayRange(date, dayBoundary.state.startHour)
  const at = (time) => +new Date(date + 'T' + time + ':00')
  return {
    plan: minutesIn(day, [...events.filter((event) => event.origin !== 'demo').map(eventSpan), ...blocks.map((block) => ({ start: at(block.startTime), end: at(block.endTime) }))]),
    actual: minutesIn(day, records.flatMap(activeSpans)),
  }
}

/** 화면이 떠 있는 동안 30초마다 바뀌는 지금 시각(밀리초). 타이머는 마운트한 뒤에만 돈다(서버 렌더에서 남지 않는다) */
export function useNow() {
  const now = ref(Date.now())
  let timer = null
  onMounted(() => { now.value = Date.now(); timer = setInterval(() => { now.value = Date.now() }, 30000) })
  onBeforeUnmount(() => clearInterval(timer))
  return now
}

/**
 * 지금 시각을 그 날짜 0시부터의 분으로. 지금이 그 날짜의 하루(하루 시작 시각부터 다음 날 같은 시각 직전) 밖이면 null이다.
 * 하루 시작이 4시면 다음 날 새벽 1시 30분은 1530분이다.
 */
export function nowMinutes(date, startHour, nowMs) {
  const { start, end } = dayRange(date, startHour)
  if (nowMs < start || nowMs >= end) return null
  return Math.floor((nowMs - +new Date(date + 'T00:00:00')) / 60000)
}

/**
 * date(Ref<'YYYY-MM-DD'>)의 계획 블록(서버, 로그인 때만)·일정 회차·완료한 실제 기록.
 * 하루는 계정의 하루 시작 시각부터 다음 날 같은 시각 직전까지다(UF-95). 로그아웃 상태는 자정 기준.
 */
export function useDayData(date) {
  const { records: allRecords } = useRecording()
  const day = computed(() => dayRange(date.value, dayBoundary.state.startHour))
  const nextDate = computed(() => { const d = new Date(date.value + 'T12:00:00'); d.setDate(d.getDate() + 1); return localDate(d) })
  // 하루 시작이 0시가 아니면 다음 날 새벽 회차도 이 날에 들어온다
  const events = computed(() => eventOccurrences(allEvents.value, date.value, nextDate.value).filter((event) => { const t = eventSpan(event); return t.start < day.value.end && t.end > day.value.start }))
  // 자정을 넘는 기록은 두 날짜에 모두 보이고 원본 ID는 하나다(UF-94)
  const records = computed(() => allRecords.value.filter((row) => row.state === 'COMPLETED' && Date.parse(row.startedAt) < day.value.end && Date.parse(row.endedAt) > day.value.start))
  // 플래너 계획 블록(템플릿 적용 등으로 서버에 만든 항목, PR-19 UF-137)
  const blockRows = ref([])
  // 못 읽은 것을 계획이 없는 것으로 보이지 않게 상태를 따로 알린다: loading·ready·error
  const blocksStatus = ref('ready')
  let asks = 0
  async function reloadBlocks() {
    const asked = ++asks
    if (!session.userId) { blockRows.value = []; blocksStatus.value = 'ready'; return }
    blocksStatus.value = 'loading'
    let rows = [], status = 'ready'
    try { rows = (await rescheduleClient.blocks(date.value)) ?? [] } catch { status = 'error' }
    // 날짜나 계정이 바뀐 뒤 늦게 온 응답은 버린다
    if (asked === asks) { blockRows.value = rows; blocksStatus.value = status }
  }
  watch(() => [date.value, session.userId], reloadBlocks, { immediate: true })
  const blocks = computed(() => timedBlocks(blockRows.value, date.value))
  return { blocks, blocksStatus, records, events, reloadBlocks }
}
