import { reactive, watch } from 'vue'

/**
 * 통계 화면 포틀릿 — 종류를 늘리고, 사용자가 직접 켜고 끄고 순서를 바꿀 수 있게 한다. 바꾼 구성은 이 브라우저에 저장한다.
 */
const STORAGE_KEY = 'timeflow.statsPortlets.v2'
/** 하루 모드(J·P·B)별로 저장하던 예전 키. 이어 쓰지 않고 기본 구성으로 시작한다(설계 12 DEC-01) */
const LEGACY_KEYS = ['timeflow.statsPortlets.v1.J', 'timeflow.statsPortlets.v1.P', 'timeflow.statsPortlets.v1.B']

export const STATS_CATALOG = {
  summary: { title: '한눈에 보기', desc: '실제·계획·집중 시간과 완료한 할 일', kind: 'metric' },
  categoryDonut: { title: '카테고리 도넛', desc: '카테고리별 실제 시간 비중', kind: 'chart' },
  weekdayBar: { title: '요일별 패턴', desc: '요일마다 얼마나 기록했는지', kind: 'chart' },
  hourHeat: { title: '시간대 히트맵', desc: '하루 중 언제 기록했는지', kind: 'chart' },
  planVsActual: { title: '계획 대비 실제', desc: '계획 시간과 실제 시간 비교', kind: 'chart' },
  streak: { title: '연속 기록', desc: '기간 안에 기록한 날과 가장 긴 연속일', kind: 'metric' },
  routineRate: { title: '루틴 달성률', desc: '루틴별 달성률 순위', kind: 'list' },
  focusTrend: { title: '집중 시간 추이', desc: '기간 안의 집중 시간 변화', kind: 'chart' },
  taskThroughput: { title: '할 일 처리량', desc: '마감일 기준 완료한 할 일', kind: 'chart' },
  godlifeScore: { title: '갓생 점수', desc: '루틴·할 일·집중 시간을 합친 점수', kind: 'metric' },
}

/** 처음 보이는 포틀릿. 예전 '균형(B)' 모드의 값이다(DEC-01) */
export const DEFAULT_STATS = ['summary', 'categoryDonut', 'planVsActual', 'weekdayBar', 'streak', 'godlifeScore']

export function statsTemplateFor() {
  const on = DEFAULT_STATS
  return [
    ...on.map((id) => ({ id, visible: true })),
    ...Object.keys(STATS_CATALOG)
      .filter((id) => !on.includes(id))
      .map((id) => ({ id, visible: false })),
  ]
}

function load() {
  try {
    for (const key of LEGACY_KEYS) localStorage.removeItem(key)
    const raw = localStorage.getItem(STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : null
    if (!Array.isArray(parsed)) return null
    const known = parsed.filter((p) => STATS_CATALOG[p.id])
    if (!known.length) return null
    const missing = statsTemplateFor().filter((t) => !known.some((k) => k.id === t.id))
    return [...known, ...missing]
  } catch {
    return null
  }
}

export const statsState = reactive({
  portlets: load() ?? statsTemplateFor(),
  editing: false,
})

watch(
  () => statsState.portlets,
  (val) => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(val))
    } catch {
      // 저장할 수 없는 환경 — 세션 내 상태만 유지
    }
  },
  { deep: true },
)

export function toggleStatsPortlet(id) {
  const p = statsState.portlets.find((x) => x.id === id)
  if (p) p.visible = !p.visible
}
export function moveStatsPortlet(id, delta) {
  const list = statsState.portlets
  const i = list.findIndex((x) => x.id === id)
  const j = i + delta
  if (i === -1 || j < 0 || j >= list.length) return
  const [item] = list.splice(i, 1)
  list.splice(j, 0, item)
}
export function resetStatsPortlets() {
  statsState.portlets = statsTemplateFor()
}

/** 설정 화면에서 통계 포틀릿 구성을 읽고 쓰는 헬퍼 */
export function readStatsPortlets() {
  return statsState.portlets.map((p) => ({ ...p }))
}
export function writeStatsPortlets(portlets) {
  statsState.portlets = portlets.map((p) => ({ ...p }))
}
