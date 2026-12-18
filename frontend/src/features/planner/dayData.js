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
  async function reloadBlocks() {
    if (!session.userId) { blockRows.value = []; return }
    const asked = date.value
    try { const rows = (await rescheduleClient.blocks(asked)) ?? []; if (asked === date.value) blockRows.value = rows } catch { if (asked === date.value) blockRows.value = [] }
  }
  watch(() => [date.value, session.userId], reloadBlocks, { immediate: true })
  const blocks = computed(() => timedBlocks(blockRows.value, date.value))
  return { blocks, records, events, reloadBlocks }
}
