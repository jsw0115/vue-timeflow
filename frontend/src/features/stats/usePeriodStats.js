// 통계 화면이 한 기간의 서버 통계를 읽는다. 계정·기간이 바뀌면 앞 값을 바로 비우고 늦게 온 응답은 버린다.
import { ref, watch } from 'vue'
import { session } from '../auth/session.js'
import { dayBoundary } from '../records/dayBoundary.mjs'
import { useNow } from '../planner/dayData.js'
import { refreshToday } from '../../store/plannerDate'
import { statsClient } from './stats.js'
import { statsErrorText } from './statsClient.mjs'

/** range()는 { from, to }다. status는 'loading' | 'error' | 'ready'이고 로그아웃이면 부르지 않는다. */
export function usePeriodStats(range) {
  // 화면을 연 채 자정·하루 시작 시각을 넘으면 오늘도 따라 바뀐다
  watch(useNow(), (ms) => refreshToday(ms), { immediate: true })
  const stats = ref(null), status = ref('loading'), error = ref('')
  let latest = 0
  async function load() {
    const mine = ++latest
    stats.value = null
    error.value = ''
    status.value = 'loading'
    // 계정 시간대·하루 시작을 받기 전의 '오늘'은 브라우저 값이라 기다린다
    const profile = dayBoundary.state.status
    if (!session.userId || profile === 'idle' || profile === 'loading') return
    if (profile === 'error') {
      status.value = 'error'
      error.value = '계정 정보를 불러오지 못했어요.'
      return
    }
    try {
      const { from, to } = range()
      const result = await statsClient.period(from, to)
      if (mine !== latest) return
      stats.value = result
      status.value = 'ready'
    } catch (e) {
      if (mine !== latest) return
      error.value = statsErrorText(e)
      status.value = 'error'
    }
  }
  watch(() => [session.userId, dayBoundary.state.status, range().from, range().to].join('|'), load, { immediate: true })
  const retry = () => (dayBoundary.state.status === 'error' ? dayBoundary.load() : load())
  return { stats, status, error, retry }
}
