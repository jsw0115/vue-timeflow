import { ref } from 'vue'
import { localCollection } from './localCollection'
import { localDate } from '../utils/postValidation.mjs'
import { korean } from '../features/i18n/translate.mjs'
import { occurrenceDates, skipDates, datesBetween, makeRecurrence } from '../utils/recurrence.mjs'
import { createTaskStore } from '../features/records/taskStore.mjs'
import * as offlineQueue from '../features/offline/offlineQueue.js'
import { createScheduleStore } from '../features/records/scheduleStore.mjs'
import { createRoutineStore } from '../features/records/routineStore.mjs'
import { dayBoundary } from '../features/records/dayBoundary.mjs'

export const composer = ref(false)

// 시연 기본 할 일. origin: 'demo'로 표시해 로그인할 때 계정으로 옮기지 않는다(Q-11)
export const TASK_SEEDS = [
  { id: 1, title: '서비스 API 명세 검토', category: '업무', done: false, origin: 'demo' },
  { id: 2, title: 'Spring Security 인증 흐름 설계', category: '공부', done: false, origin: 'demo' },
  { id: 3, title: '헬스장 예약하기', category: '건강', done: true, origin: 'demo' },
]
const localTasks = localCollection('tasks', TASK_SEEDS.map(task => ({ ...task })))
/** 할 일. 로그인하면 계정의 서버 목록, 로그아웃이면 이 브라우저의 목록이다. 저장은 taskStore로 한다(PR-07). */
// 할 일은 연결이 없을 때 기기 대기열에 보관했다가 연결되면 보낸다(PR-12)
export const taskStore = createTaskStore({ local: localTasks, offline: offlineQueue })
export const tasks = taskStore.list

/**
 * 루틴 — 반복 주기(days), 목표(goal), 연속 기록(streak), 최근 7일 이력(history)을 함께 관리한다.
 * days: 0(일)~6(토). 빈 배열이면 매일로 본다.
 */
export const ROUTINE_DAYS = ['일', '월', '화', '수', '목', '금', '토']

// 시연 기본 루틴. origin: 'demo'로 표시해 로그인할 때 계정으로 옮기지 않는다(Q-11)
export const ROUTINE_SEEDS = [
  { id: 1, title: '물 2L 마시기', time: '08:00', done: true, category: '건강', days: [0, 1, 2, 3, 4, 5, 6], goal: { count: 8, unit: '잔' }, streak: 12, best: 31, history: [1, 1, 1, 0, 1, 1, 1], paused: false, notify: true, origin: 'demo' },
  { id: 2, title: '영어 단어 20개', time: '21:00', done: false, category: '공부', days: [1, 2, 3, 4, 5], goal: { count: 20, unit: '개' }, streak: 30, best: 30, history: [1, 1, 1, 1, 1, 0, 0], paused: false, notify: true, origin: 'demo' },
  { id: 3, title: '하루 회고 5분', time: '22:30', done: false, category: '개인', days: [0, 1, 2, 3, 4, 5, 6], goal: { count: 1, unit: '회' }, streak: 3, best: 14, history: [1, 0, 1, 1, 0, 1, 1], paused: false, notify: false, origin: 'demo' },
]
const localRoutines = localCollection('routines', ROUTINE_SEEDS.map(routine => ({ ...routine, goal: { ...routine.goal }, days: [...routine.days], history: [...routine.history] })))
/** 루틴. 로그인하면 계정의 서버 목록(/api/routine-records)과 이력, 로그아웃이면 이 브라우저의 목록이다(PR-07 5단계). */
export const routineStore = createRoutineStore({ local: localRoutines, today: () => dayBoundary.today(), settled: () => dayBoundary.settled(), accountStatus: () => dayBoundary.state.status })
export const routines = routineStore.list

/** 오늘(계정 시간대·하루 시작 시각 기준, DEC-83) 요일에 해당하는 루틴인지. 오늘을 쉬는 날로 정했으면 오늘 루틴이 아니다(UF-134). */
export function isRoutineToday(routine, weekday = new Date(dayBoundary.today() + 'T12:00:00').getDay()) {
  if (routine.paused) return false
  if (arguments.length < 2 && isRestToday(routine)) return false
  if (routine.recurrence && routine.startDate && arguments.length < 2) return occurrenceDates(routine.startDate, routine.recurrence, dayBoundary.today(), dayBoundary.today()).length > 0
  if (!routine.days || !routine.days.length) return true
  return routine.days.includes(weekday)
}
export function isRestToday(routine) {
  return skipDates(routine.recurrence).has(dayBoundary.today())
}
/** 쉬는 날을 넣을 반복 규칙. 반복 규칙이 없는 예전 루틴은 요일로 같은 규칙을 만든다. */
export function routineRule(routine) {
  return routine.recurrence ?? makeRecurrence({ frequency: 'weekly', weekdays: routine.days?.length ? routine.days : [0, 1, 2, 3, 4, 5, 6] })
}
/** 기간 안에서 루틴을 하기로 한 날짜. 쉬는 날·중지 여부와 관계없이 반복 규칙만 본다. */
export function routinePlannedDates(routine, from, to) {
  const dates = datesBetween(from, to)
  if (routine.recurrence && routine.startDate) {
    const planned = new Set(occurrenceDates(routine.startDate, { ...routine.recurrence, exceptions: undefined }, from, to))
    return dates.filter((date) => planned.has(date))
  }
  return dates.filter((date) => isRoutineToday({ days: routine.days }, new Date(date + 'T12:00:00').getDay()))
}
/** 최근 7일 달성률 */
export function routineRate(routine) {
  const h = routine.history ?? []
  if (!h.length) return 0
  return Math.round((h.filter(Boolean).length / h.length) * 100)
}
/** 반복 이름. t는 화면 표시용 번역, dayName은 요일 번호(0=일)의 이름이다. 기본값은 한국어다. */
export function dayLabel(routine, t = korean, dayName = (x) => ROUTINE_DAYS[x]) {
  const rule = routine.recurrence
  const every = { daily: '{n}일마다', weekly: '{n}주마다', monthly: '{n}개월마다', yearly: '{n}년마다' }[rule?.frequency]
  // 간격 1은 따로 둔다(영어 "Every 1 days" 방지). 한국어 표시는 "1일마다" 그대로다
  if (rule && (rule.frequency !== 'weekly' || rule.interval !== 1)) return every ? t(rule.interval === 1 ? every.replace('{n}', '1') : every, { n: rule.interval }) : t('{n}마다', { n: rule.interval })
  const d = routine.days ?? []
  if (!d.length || d.length === 7) return t('매일')
  if (d.length === 5 && [1, 2, 3, 4, 5].every((x) => d.includes(x))) return t('평일')
  if (d.length === 2 && [0, 6].every((x) => d.includes(x))) return t('주말')
  return d.slice().sort().map((x) => dayName(x)).join('·')
}
/** 체크할 때 연속 기록도 함께 갱신한다 */
/** 오늘 완료 토글. 로그인 상태는 서버 수행 기록에 저장하고 이력을 다시 불러온다(PR-07 5단계). */
export function toggleRoutine(routine) {
  return routineStore.toggleToday(routine)
}

// 시연 기본 일정. origin: 'demo'로 표시해 로그인할 때 계정으로 옮기지 않는다(Q-11)
export const EVENT_SEEDS = [
  { id: 1, title: '디자인 싱크 미팅', startDate: localDate(), endDate: localDate(), startTime: '11:00', endTime: '12:00', time: '11:00', date: localDate() + ' 11:00', category: '업무', tag: '업무', state: '예정', color: 'var(--c-cat-slate)', body: '', attendeeIds: [], origin: 'demo' },
  { id: 2, title: '저녁 운동', startDate: localDate(), endDate: localDate(), startTime: '19:00', endTime: '20:00', time: '19:00', date: localDate() + ' 19:00', category: '건강', tag: '건강', state: '예정', color: 'var(--c-cat-sage)', body: '', attendeeIds: [], origin: 'demo' },
]
const localEvents = localCollection('events', EVENT_SEEDS.map(event => ({ ...event })))
/** 일정. 로그인하면 계정의 서버 목록(/api/schedules), 로그아웃이면 이 브라우저의 목록이다. 저장은 eventStore로 한다(PR-07 4단계). */
export const eventStore = createScheduleStore({ local: localEvents })
export const events = eventStore.list
export const composerKind = ref('일정')
export const composerSeed = ref('')
export const composerContext = ref({})
export function openPostComposer(kind = '일정', title = '', context = {}) {
  composerKind.value = kind
  composerSeed.value = title
  composerContext.value = context
  composer.value = true
}

export const blocks = [
  { top: 7, height: 12, title: '아침 루틴', color: 'mint' },
  { top: 28, height: 18, title: '기획 집중', color: 'purple' },
  { top: 55, height: 9, title: '점심 산책', color: 'amber' },
  { top: 70, height: 18, title: '개발', color: 'blue' },
]

export function toggle(item) {
  item.done = !item.done
}
