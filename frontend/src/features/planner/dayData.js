// 하루(날짜 하나)의 계획 블록·일정·실제 기록을 모은다. 오늘 화면과 플래너 일간이 같은 값을 쓴다(T6).
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { events as allEvents, eventStore } from '../../store/appState'
import { eventOccurrences } from '../../utils/recurrence.mjs'
import { addDays, instantAt, wallClock } from '../quickInput/parseQuickInput.mjs'
import { useRecording } from '../recording/useRecording.js'
import { recordingSeconds } from '../recording/recordingClient.mjs'
import { dayBoundary, dayRange } from '../records/dayBoundary.mjs'
import { session } from '../auth/session.js'
import { apiRequest } from '../auth/apiRequest.js'
import { createRescheduleClient, timedBlocks } from './reschedule.mjs'

const rescheduleClient = createRescheduleClient(apiRequest)

// 일정·계획 블록은 시간대 없는 벽시계 문자열이다. 서버 InsightService처럼 계정 시간대로 읽어 순간으로 바꾼다
const span = (fromDate, fromTime, toDate, toTime) => ({ start: instantAt(fromDate, fromTime, dayBoundary.state.timeZone), end: instantAt(toDate, toTime, dayBoundary.state.timeZone) })
/** 일정 회차의 시작·끝(순간, 밀리초) */
export const eventSpan = (event) => span(event.startDate, event.startTime, event.endDate, event.endTime)

/** 계획 블록의 시작·끝. 블록은 자정을 넘지 않아 날짜가 하나다 */
export const blockSpan = (block) => span(block.date, block.startTime, block.date, block.endTime)

const accountDay = (date) => dayRange(date, dayBoundary.state.startHour, dayBoundary.state.timeZone)
const overlaps = (day, { start, end }) => start < day.end && end > day.start

/** 그 날짜의 하루에 걸친 일정 회차(시작 순). 하루 시작이 0시가 아니면 다음 날 새벽 회차도 이 날에 들어온다 */
export function eventsOn(events, date) {
  const day = accountDay(date)
  return eventOccurrences(events, date, addDays(date, 1)).filter((event) => overlaps(day, eventSpan(event))).sort((a, b) => eventSpan(a).start - eventSpan(b).start)
}

/**
 * 타임라인에 그릴 진행 중 기록과 그 블록의 끝(밀리초). 그 날짜의 하루에 걸치지 않으면 recording이 null이다.
 * 서버에 못 보낸 종료 요청(pending)이 있으면 그 종료 시각, 일시정지면 멈춘 시각, 아니면 지금까지다.
 */
export function recordingOn({ date, recording, pending, now }) {
  const paused = recording?.pauses?.find((pause) => !pause.to)
  const nowMs = pending?.kind === 'finish' && pending.id === recording?.id ? Date.parse(pending.body.endedAt) : paused ? Date.parse(paused.from) : now
  const day = accountDay(date), start = Date.parse(recording?.startedAt)
  // 방금 시작한 기록은 지금 값이 시작보다 이를 수 있다. 하루 안에서 시작했으면 끝과 상관없이 그린다
  return { recording: start < day.end && (start >= day.start || nowMs > day.start) ? recording : null, nowMs }
}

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
  const day = accountDay(date)
  return {
    plan: minutesIn(day, [...events.filter((event) => event.origin !== 'demo').map(eventSpan), ...blocks.map(blockSpan)]),
    actual: minutesIn(day, records.flatMap(activeSpans)),
  }
}

/**
 * 일정에서 시작한 그날 기록의 합계와 그 회차 전체 시간의 차이(실제 - 계획, 분). 저장된 원본 연결로만 잇고 하루 경계로 자르지 않는다(DEC-315).
 * 어느 회차의 기록인지 모르거나(그날 회차가 둘 이상) 아직 기록 중이거나 회차가 하루(24시간)보다 길면 비교하지 않는다. lastRecordId는 더한 기록 중 가장 늦게 시작한 것이다.
 */
export function planGaps({ date, events, records, recording }) {
  const day = accountDay(date), ids = events.map((event) => String(event.sourceId ?? event.id)), startOf = (row) => Date.parse(row.startedAt)
  return events.flatMap((event, index) => {
    const id = ids[index], mine = (row) => row?.sourceKind === 'schedule' && String(row.sourceId) === id
    const own = records.filter((row) => mine(row) && startOf(row) >= day.start && startOf(row) < day.end)
    if (event.origin === 'demo' || !own.length || mine(recording) || ids.filter((other) => other === id).length > 1) return []
    const { start, end } = eventSpan(event)
    // 여러 날짜의 일정은 그날 기록만으로 전체 길이와 견주면 사실과 다르게 읽힌다
    if (end - start > 86400000) return []
    const seconds = own.reduce((sum, row) => sum + recordingSeconds(row), 0)
    const last = own.reduce((a, b) => (startOf(b) > startOf(a) ? b : a))
    return [{ key: event.occurrenceKey, title: event.title, minutes: Math.floor((seconds - (end - start) / 1000) / 60), lastRecordId: last.id }]
  })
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
 * 지금 시각을 그 날짜 0시부터의 분(계정 시간대 벽시계)으로. 지금이 그 날짜의 하루(하루 시작 시각부터 다음 날 같은 시각 직전) 밖이면 null이다.
 * 하루 시작이 4시면 다음 날 새벽 1시 30분은 1530분이다.
 */
export function nowMinutes(date, startHour, nowMs, timeZone = dayBoundary.state.timeZone) {
  const { start, end } = dayRange(date, startHour, timeZone)
  if (nowMs < start || nowMs >= end) return null
  return Math.floor((wallClock(nowMs, timeZone) - Date.parse(date + 'T00:00:00Z')) / 60000)
}

/**
 * date(Ref<'YYYY-MM-DD'>)의 계획 블록(서버, 로그인 때만)·일정 회차·완료한 실제 기록.
 * 하루는 계정의 하루 시작 시각부터 다음 날 같은 시각 직전까지다(UF-95). 로그아웃 상태는 자정 기준.
 */
export function useDayData(date) {
  const { records: allRecords } = useRecording()
  const day = computed(() => accountDay(date.value))
  const nextDate = computed(() => addDays(date.value, 1))
  const inDay = (span) => overlaps(day.value, span)
  const events = computed(() => eventsOn(allEvents.value, date.value))
  // 자정을 넘는 기록은 두 날짜에 모두 보이고 원본 ID는 하나다(UF-94)
  const records = computed(() => allRecords.value.filter((row) => row.state === 'COMPLETED' && Date.parse(row.startedAt) < day.value.end && Date.parse(row.endedAt) > day.value.start))
  // 플래너 계획 블록(템플릿 적용 등으로 서버에 만든 항목, PR-19 UF-137)
  const blockRows = ref([])
  // 못 읽은 것을 계획이 없는 것으로 보이지 않게 상태를 따로 알린다: loading·ready·error
  const blocksStatus = ref('ready')
  let asks = 0, owner = session.userId, newest = null
  // 다음 날 새벽의 블록도 이 날 것이면 두 날짜를 읽는다(IMP-052 (2))
  const crossesMidnight = computed(() => dayBoundary.state.startHour > 0)
  /** 성패를 돌려준다. 실패하면 같은 계정의 앞 값을 남기고, 더 새 호출에 밀린 호출은 가장 새 읽기의 결과를 돌려준다. */
  const reloadBlocks = () => (newest = readBlocks())
  async function readBlocks() {
    const asked = ++asks
    // 계정이 바뀌면 새 응답을 기다리기 전에 앞 계정의 블록부터 지운다
    if (owner !== session.userId) { owner = session.userId; blockRows.value = [] }
    if (!session.userId) { blockRows.value = []; blocksStatus.value = 'ready'; return true }
    blocksStatus.value = 'loading'
    let rows = null
    const dates = crossesMidnight.value ? [date.value, nextDate.value] : [date.value]
    try { rows = (await Promise.all(dates.map((d) => rescheduleClient.blocks(d)))).flatMap((list) => list ?? []) } catch { /* 앞 값을 남긴다 */ }
    // 날짜나 계정이 바뀐 뒤 늦게 온 응답은 버린다
    if (asked !== asks) return newest
    if (rows) blockRows.value = rows
    blocksStatus.value = rows ? 'ready' : 'error'
    return !!rows
  }
  /** 저장 응답 행(새 version)을 다시 읽기 전에 목록에 반영한다 */
  const applyBlock = (row) => { blockRows.value = blockRows.value.map((old) => (old.id === row.id ? row : old)) }
  watch([date, () => session.userId, crossesMidnight], reloadBlocks, { immediate: true })
  const blocks = computed(() => timedBlocks(blockRows.value).filter((block) => inDay(blockSpan(block))))
  // 계획(블록·일정)을 못 읽었으면 없다고 말하지 않는다. 오늘 화면과 플래너 일간이 같은 판단을 쓴다. 로그아웃이면 이 브라우저 값이라 언제나 ready다
  const eventsFailed = computed(() => !!eventStore.state.error && !eventStore.state.loaded)
  const planFailed = computed(() => !!session.userId && (blocksStatus.value === 'error' || eventsFailed.value))
  const planPending = computed(() => !!session.userId && (blocksStatus.value === 'loading' || (!eventStore.state.loaded && !eventStore.state.error)))
  const planState = computed(() => {
    if (!session.userId) return 'ready'
    if (planFailed.value || dayBoundary.state.status === 'error') return 'error'
    return dayBoundary.state.status === 'loading' || planPending.value ? 'loading' : 'ready'
  })
  /** 못 읽은 계획만 다시 읽는다. 계정 정보(하루 시작 시각)는 화면이 따로 다시 읽는다 */
  const retryPlan = () => Promise.all([blocksStatus.value === 'error' && reloadBlocks(), eventsFailed.value && eventStore.reload()])
  return { blocks, blocksStatus, records, events, reloadBlocks, applyBlock, planState, planFailed, planPending, retryPlan }
}
