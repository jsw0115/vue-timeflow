// 1차 목적지 5개와 경로 접두어로 현재 목적지를 고르는 규칙(D2, 정보구조 2-1절 활성 판정 표).
import { isHiddenPath } from '../features/start/personas.mjs'

export const DESTINATIONS = [
  { id: 'today', label: '오늘', path: '/', icon: 'home' },
  { id: 'planner', label: '플래너', path: '/planner', icon: 'calendar' },
  { id: 'records', label: '기록', path: '/tasks', icon: 'check' },
  { id: 'review', label: '돌아보기', path: '/stats', icon: 'bars' },
  { id: 'more', label: '더보기', path: '/more', icon: 'menu' },
]

// 위에서부터 먼저 맞는 접두어가 이긴다. 어디에도 맞지 않는 셸 화면은 더보기다
const PREFIXES = [
  ['today', ['/focus']],
  ['planner', ['/planner', '/calendar', '/events', '/dday']],
  ['records', ['/tasks', '/routines', '/memos', '/diary']],
  ['review', ['/stats']],
]
const under = (path, prefix) => path === prefix || path.startsWith(prefix + '/')
const localToday = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }

/** 경로가 속한 목적지 id. 숨긴 화면은 더보기(IA 114행)이고, 일간 플래너는 오늘 날짜(날짜를 안 주면 오늘)일 때만 오늘이다. */
export function activeDestination(path, { date, today = localToday() } = {}) {
  if (isHiddenPath(path)) return 'more'
  if (path === '/') return 'today'
  if (path === '/planner/daily') return (date ?? today) === today ? 'today' : 'planner'
  return PREFIXES.find(([, list]) => list.some((prefix) => under(path, prefix)))?.[0] ?? 'more'
}

export const isDestinationRoot = (path) => DESTINATIONS.some((d) => d.path === path)
