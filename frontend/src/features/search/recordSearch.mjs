// 통합 검색에서 화면 색인에 없는 경력·포트폴리오·경력 활동·지원 기록·보고서를 서버에서 찾는다(FD-42).
import { onBeforeUnmount, ref, watch } from 'vue'
import { apiRequest } from '../auth/apiRequest.js'
import { session } from '../auth/session.js'

/** 서버의 domain → 화면에 보일 종류 이름과 누르면 여는 화면. */
export const RECORD_KINDS = {
  career: { label: '경력 프로젝트', path: '/work/career' },
  portfolio: { label: '포트폴리오', path: '/work/career?tab=portfolio' },
  career_activity: { label: '경력 활동', path: '/career/activities' },
  job_application: { label: '지원 기록', path: '/career/applications' },
  report: { label: '보고서', path: '/work' },
}
export const RECORD_LABELS = Object.values(RECORD_KINDS).map((kind) => kind.label)

export function useRecordSearch(query, scope) {
  const hits = ref([]), total = ref(0), busy = ref(false), failed = ref(false)
  let epoch = 0, page = 0, timer
  const wanted = () => (session.userId ? Object.keys(RECORD_KINDS).filter((type) => scope.value === '전체' || scope.value === RECORD_KINDS[type].label) : [])
  /** 다음 쪽을 덧붙인다. 실패하면 page를 올리지 않아 다시 부르면 같은 쪽이다. */
  async function load() {
    const version = ++epoch
    // failed는 성공해야 내린다. 다시 시도 단추가 읽는 동안 남아야 초점을 잃지 않는다
    busy.value = true
    try {
      const data = await apiRequest('/api/search?' + new URLSearchParams({ q: query.value.trim(), types: wanted().join(','), page, size: 40 }))
      if (version !== epoch) return
      hits.value = [...hits.value, ...data.items]; total.value = data.total; page++; failed.value = false
    } catch { if (version === epoch) failed.value = true }
    finally { if (version === epoch) busy.value = false }
  }
  watch([query, scope, () => session.userId], () => {
    epoch++; clearTimeout(timer)
    hits.value = []; total.value = 0; page = 0; failed.value = false
    // 로그아웃하면 고를 수 없게 된 범위는 전체로 되돌린다
    if (!session.userId && RECORD_LABELS.includes(scope.value)) scope.value = '전체'
    busy.value = !!query.value.trim() && wanted().length > 0
    if (busy.value) timer = setTimeout(load, 180)
  })
  onBeforeUnmount(() => { epoch++; clearTimeout(timer) })
  return { hits, total, busy, failed, load }
}
