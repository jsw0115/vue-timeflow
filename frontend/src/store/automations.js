// 자동화 규칙 목록과 상태. 알림 규칙 넷은 로그인 계정 설정에 저장하고, 나머지 항목만 이 브라우저에 남긴다.
import { reactive, watch } from 'vue'
import { session } from '../features/auth/session.js'
import { apiRequest } from '../features/auth/apiRequest.js'
import { createAutomationSettings, readAutomation } from '../features/notifications/automationSettings.mjs'

const STORAGE_KEY = 'timeflow.automations.v1'

/**
 * 자동화 카탈로그. setting이 있는 항목은 계정 설정 키이고 서버가 알림함 알림을 만든다.
 * hidden 항목은 화면에 보이지 않는다(DEC-337).
 */
export const AUTOMATION_CATALOG = [
  {
    id: 'memo-to-task',
    setting: 'memoTodoAlert',
    domain: '메모',
    title: '메모 → 할 일 제안 알림',
    desc: '#할일 을 적은 메모를 알림함에 알려드려요. 메모는 바뀌지 않아요',
    icon: '⇄',
  },
  {
    id: 'event-review-card',
    setting: 'eventReviewAlert',
    domain: '일정',
    title: '일정 회고 알림',
    desc: '‘업무’ 일정이 끝나면 회고를 남기라고 알려드려요',
    icon: '✦',
  },
  {
    id: 'routine-streak-alert',
    setting: 'routineStreakAlert',
    domain: '루틴',
    title: '루틴 연속 놓침 알림',
    desc: '정한 횟수만큼 연속으로 놓치면 알림함에 알려드려요',
    icon: '↻',
    param: { key: 'routineStreakDays', label: '놓친 횟수', min: 1, max: 14, unit: '번' },
  },
  {
    id: 'overdue-reschedule',
    setting: 'overdueTaskAlert',
    domain: '할 일',
    title: '밀린 할 일 알림',
    desc: '마감이 지난 할 일을 알림함에 알려드려요. 지난 7일까지만 알려요',
    icon: '✓',
  },
  {
    id: 'weekly-report',
    hidden: true,
    domain: '리포트',
    title: '주간 갓생 리포트 메일 (준비 중)',
    desc: '메일을 보내는 기능은 아직 없어요. 켜도 메일은 가지 않아요.',
    icon: '★',
  },
]

function defaultState() {
  return { enabled: Object.fromEntries(AUTOMATION_CATALOG.filter((a) => !a.setting).map((a) => [a.id, false])) }
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

const saved = loadState()
const initial = defaultState()

export const automationState = reactive({
  enabled: { ...initial.enabled, ...saved?.enabled },
})

watch(
  automationState,
  (val) => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(val))
    } catch {
      // localStorage를 쓸 수 없는 환경(시크릿 모드 등)에서는 세션 내 상태만 유지
    }
  },
  { deep: true },
)

export function automationById(id) {
  return AUTOMATION_CATALOG.find((a) => a.id === id)
}

const client = createAutomationSettings({ request: apiRequest })
/** 계정의 규칙 값. status는 signedOut·loading·ready·failed, saving은 저장 중인 키다. */
export const automationAccount = reactive({ status: session.userId ? 'loading' : 'signedOut', values: readAutomation(), saving: {}, message: '', failed: false })

// 계정이 바뀔 때마다 올려 앞 계정의 늦은 응답을 버린다. queue는 읽기·저장을 순서대로 세워 같은 version을 두 번 쓰지 않게 한다
let generation = 0, queue = Promise.resolve()
const inOrder = (task) => (queue = queue.then(task, task))
// 저장 중인 키가 실패하면 돌아갈 값. 누르기 전 값이고, 그 뒤에 다시 읽으면 읽은 값이다
const rollback = {}

export function loadAutomations() {
  if (!session.userId) return Promise.resolve()
  const asked = generation
  if (automationAccount.status !== 'ready') automationAccount.status = 'loading'
  return inOrder(async () => {
    if (asked !== generation) return
    try {
      const values = await client.load()
      if (asked !== generation) return
      // 저장 중인 스위치는 누른 값을 그대로 보인다
      for (const key of Object.keys(automationAccount.saving)) { rollback[key] = values[key]; values[key] = automationAccount.values[key] }
      Object.assign(automationAccount, { status: 'ready', values })
    } catch {
      if (asked === generation && automationAccount.status !== 'ready') automationAccount.status = 'failed'
    }
  })
}

/** 누른 값을 먼저 보이고 계정에 저장한다. 실패하면 그 값만 되돌린다. 저장했으면 true다. */
export function saveAutomation(patch) {
  const keys = Object.keys(patch)
  if (!session.userId || automationAccount.status !== 'ready' || keys.some((key) => automationAccount.saving[key])) return Promise.resolve(false)
  const asked = generation
  for (const key of keys) rollback[key] = automationAccount.values[key]
  Object.assign(automationAccount.values, patch)
  for (const key of keys) automationAccount.saving[key] = true
  Object.assign(automationAccount, { message: '', failed: false })
  return inOrder(async () => {
    if (asked !== generation) return false
    const settle = () => { for (const key of keys) delete automationAccount.saving[key] }
    try {
      const values = await client.save(patch, () => asked === generation)
      if (asked !== generation) return false
      settle()
      // 뒤에 줄 선 저장의 값은 그 저장이 끝날 때 맞춘다
      for (const [key, value] of Object.entries(values)) if (!automationAccount.saving[key]) automationAccount.values[key] = value
      automationAccount.message = '저장했어요.'
      return true
    } catch (error) {
      if (asked !== generation) return false
      settle()
      for (const key of keys) automationAccount.values[key] = rollback[key]
      const message = error?.timeout ? error.message : error?.status === 409 ? '다른 기기에서 설정이 바뀌었어요. 화면을 새로 고친 뒤 다시 바꿔 주세요.' : '저장하지 못했어요. 이전 설정을 유지했어요.'
      Object.assign(automationAccount, { message, failed: true })
      // 시간 초과는 저장됐을 수 있어 서버 값을 다시 읽는다
      if (error?.timeout) loadAutomations()
      return false
    }
  })
}

watch(() => session.userId, (userId) => {
  generation += 1
  queue = Promise.resolve()
  Object.assign(automationAccount, { status: userId ? 'loading' : 'signedOut', values: readAutomation(), saving: {}, message: '', failed: false })
  loadAutomations()
}, { flush: 'sync' })

export function isAutomationOn(id) {
  const setting = automationById(id)?.setting
  if (!setting) return !!automationState.enabled[id]
  return automationAccount.status === 'ready' && automationAccount.values[setting]
}

export function toggleAutomation(id) {
  automationState.enabled[id] = !automationState.enabled[id]
}

/** 화면에 보이는 규칙을 영역별로 묶는다. */
export function automationsByDomain() {
  const groups = {}
  for (const a of AUTOMATION_CATALOG) {
    if (a.hidden) continue
    if (!groups[a.domain]) groups[a.domain] = []
    groups[a.domain].push(a)
  }
  return groups
}
