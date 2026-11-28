import { reactive, watch } from 'vue'

const STORAGE_KEY = 'timeflow.dashboard.v3'
/** 하루 모드(J·P·B)별로 저장하던 예전 키. 이어 쓰지 않고 기본 배치로 시작한다(설계 12 DEC-01) */
const LEGACY_KEYS = ['timeflow.dashboard.v2.J', 'timeflow.dashboard.v2.P', 'timeflow.dashboard.v2.B']
const SIZE_ORDER = ['sm', 'md', 'lg']

export const WIDGET_CATALOG = {
  events: { title: '오늘의 흐름', desc: '계획과 실제 기록을 확인해요' },
  // Career OS(docs/design 03 §4 MN-01): 홈에 커리어 요약을 더한다. 서버 기록만 쓰고 시연 자료를 보이지 않는다
  career: { title: '커리어 요약', desc: '다가오는 지원 마감·면접과 최근 활동' },
  routine: { title: '오늘의 루틴', desc: '작은 반복이 하루를 만들어요' },
  tasksProgress: { title: '할 일 진행률', desc: '오늘 완료한 할 일 비율' },
  routineRate: { title: '루틴 달성률', desc: '오늘 루틴 체크 비율' },
  focusTime: { title: '집중 시간', desc: '오늘 누적 집중 시간' },
  dday: { title: 'D-Day', desc: '다가오는 중요한 날짜' },
  eventsCount: { title: '오늘 일정 개수', desc: '오늘 예정된 일정 수' },
  // 통계 화면에서 가져온 포틀릿 — 홈에서도 같은 지표를 볼 수 있다
  categoryDonut: { title: '카테고리 비중', desc: '카테고리별 시간 비중 도넛' },
  weekdayBar: { title: '요일별 패턴', desc: '요일마다 얼마나 기록했는지' },
  planVsActual: { title: '계획 대비 실제', desc: '계획 시간과 실제 시간 비교' },
  streak: { title: '연속 기록', desc: '현재·최장 연속 기록' },
  godlifeScore: { title: '갓생 점수', desc: '루틴·집중·기록 종합 점수' },
}

/**
 * 홈 위젯 기본 배치. 예전 '균형(B)' 모드의 값이다(DEC-01). 사용자가 바꾸면 이 브라우저에 저장한다.
 */
export const DEFAULT_LAYOUT = [
    { id: 'events', size: 'lg', visible: true },
    { id: 'career', size: 'md', visible: true },
    { id: 'routine', size: 'md', visible: true },
    { id: 'tasksProgress', size: 'sm', visible: true },
    { id: 'routineRate', size: 'sm', visible: true },
    { id: 'focusTime', size: 'sm', visible: true },
    { id: 'dday', size: 'md', visible: true },
    { id: 'eventsCount', size: 'sm', visible: false },
    { id: 'categoryDonut', size: 'md', visible: true },
    { id: 'godlifeScore', size: 'sm', visible: true },
    { id: 'streak', size: 'sm', visible: false },
    { id: 'weekdayBar', size: 'md', visible: false },
    { id: 'planVsActual', size: 'md', visible: false },
]

export function templateFor() {
  return DEFAULT_LAYOUT.map((w) => ({ ...w }))
}

function loadLayout() {
  try {
    for (const key of LEGACY_KEYS) localStorage.removeItem(key)
    const raw = localStorage.getItem(STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : null
    if (!Array.isArray(parsed)) return null
    // 카탈로그에 없는(구버전) 위젯 id는 걸러내고, 새로 추가된 위젯은 기본 배치 값으로 보충한다
    const known = parsed.filter((w) => WIDGET_CATALOG[w.id])
    if (!known.length) return null
    const missing = templateFor().filter((d) => !known.some((w) => w.id === d.id))
    return [...known, ...missing]
  } catch {
    return null
  }
}

export const dashboardState = reactive({
  layout: loadLayout() ?? templateFor(),
  editing: false,
})

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(dashboardState.layout))
  } catch {
    // localStorage를 쓸 수 없는 환경 — 세션 내 상태만 유지
  }
}

watch(() => dashboardState.layout, persist, { deep: true })

export function resetLayout() {
  dashboardState.layout = templateFor()
}

export function cycleSize(id) {
  const widget = dashboardState.layout.find((w) => w.id === id)
  if (!widget) return
  widget.size = SIZE_ORDER[(SIZE_ORDER.indexOf(widget.size) + 1) % SIZE_ORDER.length]
}

export function toggleVisible(id) {
  const widget = dashboardState.layout.find((w) => w.id === id)
  if (widget) widget.visible = !widget.visible
}

export function moveWidget(fromId, toId) {
  const list = dashboardState.layout
  const fromIndex = list.findIndex((w) => w.id === fromId)
  const toIndex = list.findIndex((w) => w.id === toId)
  if (fromIndex === -1 || toIndex === -1 || fromIndex === toIndex) return
  const [item] = list.splice(fromIndex, 1)
  list.splice(toIndex, 0, item)
}

/** 지금 레이아웃이 기본 배치와 같은지 — 설정 화면에서 "기본값 사용중" 표시에 쓴다 */
export function isTemplateDefault() {
  const t = templateFor()
  if (t.length !== dashboardState.layout.length) return false
  return t.every((w, i) => {
    const cur = dashboardState.layout[i]
    return cur && cur.id === w.id && cur.size === w.size && cur.visible === w.visible
  })
}

/** 설정 화면에서 홈 위젯 배치를 읽고 쓰는 헬퍼 */
export function readLayout() {
  return dashboardState.layout.map((w) => ({ ...w }))
}
export function writeLayout(layout) {
  dashboardState.layout = layout.map((w) => ({ ...w }))
}
