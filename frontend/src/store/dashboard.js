import { reactive, watch } from 'vue'
import { LOCAL_KEYS, readLocalJson, writeLocalJson } from './startLocal.js'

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
  eventsCount: { title: '오늘 일정 개수', desc: '오늘 예정된 일정 수' },
  streak: { title: '연속 기록', desc: '현재·최장 연속 기록' },
  // 옛 시연 위젯 'planVsActual'과 다른 id다. 저장된 배치에 옛 id가 켜진 채 남아 있을 수 있어 다시 쓰지 않는다
  planActual: { title: '계획 대비 실제', desc: '계획한 시간과 끝낸 기록의 합계와 차이' },
  // 시연 상수나 시연 입력을 쓰던 위젯(집중 시간·D-Day 예시·카테고리 비중·요일별 패턴·옛 계획 대비 실제·갓생 점수)은 오늘 화면에서 뺐다(T6, DESIGN.md 5장).
  // 같은 지표는 돌아보기(/stats)에 있다. 저장된 배치의 옛 id는 loadLayout이 거른다
}

/**
 * 홈 위젯 기본 배치. 예전 '균형(B)' 모드의 값이다(DEC-01). 로그아웃 상태에서 바꾸면 이 브라우저에, 로그인하면 계정에 저장한다(store/personaStart).
 */
export const DEFAULT_LAYOUT = [
    { id: 'events', size: 'lg', visible: true },
    { id: 'planActual', size: 'md', visible: true },
    { id: 'career', size: 'md', visible: true },
    { id: 'routine', size: 'md', visible: true },
    { id: 'tasksProgress', size: 'sm', visible: true },
    { id: 'routineRate', size: 'sm', visible: true },
    { id: 'eventsCount', size: 'sm', visible: false },
    { id: 'streak', size: 'sm', visible: false },
]

export function templateFor() {
  return DEFAULT_LAYOUT.map((w) => ({ ...w }))
}

/** 저장된 배치에서 모르는 id를 빼고, 저장한 뒤에 생긴 위젯은 끈 채 뒤에 더한다. 고른 화면이 저절로 바뀌지 않게 한다(2026-12-23 결정). */
export function withCatalog(layout) {
  const known = layout.filter((w) => WIDGET_CATALOG[w.id])
  return [...known, ...templateFor().filter((d) => !known.some((w) => w.id === d.id)).map((w) => ({ ...w, visible: false }))]
}

function loadLayout() {
  try {
    for (const key of LEGACY_KEYS) localStorage.removeItem(key)
    const parsed = readLocalJson(LOCAL_KEYS.layout)
    if (!Array.isArray(parsed)) return null
    // 아는 위젯이 하나도 없으면 고른 배치로 보지 않는다
    return parsed.some((w) => WIDGET_CATALOG[w.id]) ? withCatalog(parsed) : null
  } catch {
    return null
  }
}

/** 로그아웃 상태에서 고른 배치. 없으면 기본 배치다. */
export const localLayout = () => loadLayout() ?? templateFor()

export const dashboardState = reactive({
  layout: localLayout(),
  editing: false,
})

watch(() => dashboardState.layout, (layout) => writeLocalJson(LOCAL_KEYS.layout, layout, localLayout()), { deep: true })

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
