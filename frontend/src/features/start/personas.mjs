// 사용자 유형별 첫 화면(설계 18, DEC-53~56): 유형 다섯 가지와 유형별 내 메뉴·홈 위젯, 메뉴 상태 표시를 정한다.
// 준비 중·연결 전 화면(MENU_STATUS)은 메뉴·검색에서 숨기고 URL은 남긴다(D6·D10).

/** 모든 유형의 내 메뉴 앞에 오는 메뉴 */
export const COMMON_MENUS = ['/', '/planner', '/tasks']

/**
 * 유형. goal은 커리어 목표(CAREER_GOALS)이고 기록·시간관리는 커리어 목표를 나중에 정한다(null).
 * menus·widgets는 서버(또는 서버·로컬)에 저장되는 화면과 시연 데이터가 아닌 위젯에서만 골랐다(dev-docs 11 저장 방식, HomeView 시연 표시).
 */
export const PERSONAS = [
  { id: 'job-seeker', label: '취업 준비', desc: '지원 마감과 경험 정리를 먼저 보여요.', goal: 'job-seeker', menus: ['/career', '/career/applications', '/work/career', '/routines', '/community'], widgets: ['career', 'routine', 'tasksProgress', 'planActual'] },
  { id: 'job-changer', label: '이직 준비', desc: '업무 기록과 지원 현황을 먼저 보여요.', goal: 'job-changer', menus: ['/career', '/career/applications', '/career/activities', '/work/career', '/events'], widgets: ['career', 'events', 'tasksProgress', 'planActual'] },
  { id: 'employee', label: '재직 중 성장', desc: '오늘 업무와 경력 정리를 먼저 보여요.', goal: 'employee', menus: ['/events', '/work/wbs', '/work/wiki', '/career/activities', '/work/career'], widgets: ['events', 'tasksProgress', 'career', 'planActual'] },
  { id: 'project-member', label: '프로젝트 참여', desc: '담당 작업과 결과물을 먼저 보여요.', goal: 'project-member', menus: ['/work/wbs', '/work/wiki', '/events', '/career/activities', '/work/career'], widgets: ['tasksProgress', 'events', 'career', 'planActual'] },
  { id: 'records', label: '기록·시간관리', desc: '일정·루틴·다이어리를 먼저 보여요.', goal: null, menus: ['/events', '/routines', '/diary', '/memos', '/focus'], widgets: ['events', 'routine', 'routineRate', 'tasksProgress', 'planActual'] },
]
export const personaOf = (id) => PERSONAS.find((persona) => persona.id === id) ?? null
/** 알 수 없는 값이면 null(저장된 다른 값을 덮지 않는다). */
export const cleanPersona = (id) => (personaOf(id) ? id : null)

/**
 * 숨긴 화면(D6·D10)의 원본. demo는 아직 시연 값인 화면('준비 중'), offline은 외부 연결이 없는 화면('연결 전')이다.
 * 여기 있는 경로는 메뉴·검색에 나오지 않고 URL로만 열린다. 시연이 끝나면 여기서 지운다.
 */
export const MENU_STATUS = {
  '/focus/together': 'demo',
  '/work': 'demo',
  '/events/templates': 'demo',
  '/stats/daily': 'demo',
  '/stats/category': 'demo',
  '/stats/compare': 'demo',
  '/work/history': 'demo',
  '/insight': 'offline',
  '/sync': 'offline',
  '/routines/history': 'demo',
  '/diary/summary': 'demo',
  '/work/labor': 'demo',
}
export const MENU_STATUS_LABEL = { demo: '준비 중', offline: '연결 전' }
export const isHiddenPath = (path) => Object.prototype.hasOwnProperty.call(MENU_STATUS, path)
/** 숨긴 항목을 빼고, 그래서 빈 묶음도 뺀다. */
export const visibleMenuGroups = (groups) => groups.map((g) => ({ ...g, items: g.items.filter((i) => !isHiddenPath(i.path)) })).filter((g) => g.items.length)

const unique = (list) => list.filter((value, index) => list.indexOf(value) === index)

/**
 * 유형의 내 메뉴. 공통 메뉴 → 유형 메뉴 → 지금 내 메뉴 순서로 합치고(중복·없는 메뉴 제외) 한도까지 둔다.
 * dropped는 한도를 넘어 빠진 지금 내 메뉴다(화면이 알린다).
 */
export function composeMenus(personaId, { current = [], valid, max }) {
  const persona = personaOf(personaId)
  if (!persona) return { menus: [...current], dropped: [] }
  const allowed = new Set(valid)
  const all = unique([...COMMON_MENUS, ...persona.menus, ...current]).filter((path) => allowed.has(path))
  const menus = all.slice(0, max)
  return { menus, dropped: current.filter((path) => !menus.includes(path)) }
}

/** 유형 위젯만 그 순서로 맨 앞에 켜고 나머지는 끈다(DEC-55). 크기는 그대로 두고, 배치에 없는 ID는 무시한다. */
export function personaLayout(layout, widgets) {
  const first = widgets.map((id) => layout.find((w) => w.id === id)).filter(Boolean).map((w) => ({ ...w, visible: true }))
  const rest = layout.filter((w) => !widgets.includes(w.id)).map((w) => ({ ...w, visible: false }))
  return [...first, ...rest]
}
