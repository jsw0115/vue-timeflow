// 글양식(작성 창에 보일 선택 항목)의 한 가지 설정과 버전 이력, 홈·플래너·알림의 기본 문구를 이 브라우저에 둔다(설계 12 DEC-01, J/P/B 하루 모드 제거).
import { reactive, watch } from 'vue'

const STORAGE_KEY = 'timeflow.formProfile.v1'
/** 하루 모드(J·P·B)를 쓰던 때의 저장 키. 모드별 설정은 이어 쓰지 않고 기본값으로 시작한다(DEC-01) */
const LEGACY_KEYS = ['timeflow.modeProfiles.v1']

/**
 * 도메인별 글양식 필드 카탈로그. locked 필드는 항상 표시되는 필수 항목이라 토글 대상이 아니다.
 */
export const FIELD_CATALOG = {
  event: {
    label: '일정',
    fields: [
      { key: 'date', label: '날짜', locked: true },
      { key: 'time', label: '시간', locked: true },
      { key: 'category', label: '카테고리' },
      { key: 'repeat', label: '반복' },
      { key: 'reminder', label: '알림' },
      { key: 'location', label: '장소' },
      { key: 'visibility', label: '공개 범위' },
      { key: 'attendees', label: '참석자 초대' },
      { key: 'memo', label: '메모' },
    ],
  },
  routine: {
    label: '루틴',
    fields: [
      { key: 'days', label: '반복 요일', locked: true },
      { key: 'time', label: '시간', locked: true },
      { key: 'category', label: '카테고리' },
      { key: 'reminder', label: '알림' },
      { key: 'goal', label: '목표 횟수' },
      { key: 'memo', label: '메모' },
    ],
  },
  task: {
    label: '업무',
    fields: [
      { key: 'due', label: '마감일', locked: true },
      { key: 'priority', label: '우선순위' },
      { key: 'category', label: '카테고리' },
      { key: 'planTime', label: '계획 시간대' },
      { key: 'memo', label: '메모' },
      { key: 'subtasks', label: '서브태스크' },
      { key: 'reviewCard', label: '복습 카드 자동 생성' },
    ],
  },
}

/** 처음 켜 두는 선택 항목. 예전 '균형(B)' 모드의 값이다(DEC-01) */
export const DEFAULT_FIELDS = {
  event: ['category', 'reminder', 'location', 'memo'],
  routine: ['category', 'reminder', 'goal'],
  task: ['priority', 'category', 'planTime', 'memo'],
}

export function defaultFields() {
  return JSON.parse(JSON.stringify(DEFAULT_FIELDS))
}

function initialVersions() {
  return [{ version: 1, updatedAt: new Date().toISOString(), fields: defaultFields() }]
}

function storage() {
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null
  }
}

function loadVersions() {
  const store = storage()
  if (!store) return null
  try {
    for (const key of LEGACY_KEYS) store.removeItem(key)
    const parsed = JSON.parse(store.getItem(STORAGE_KEY) ?? 'null')
    return Array.isArray(parsed?.versions) && parsed.versions.length ? parsed.versions : null
  } catch {
    return null
  }
}

export const formProfile = reactive({ versions: loadVersions() ?? initialVersions() })

watch(
  formProfile,
  (value) => {
    try {
      storage()?.setItem(STORAGE_KEY, JSON.stringify(value))
    } catch {
      // localStorage를 쓸 수 없는 환경(시크릿 모드 등)에서는 세션 내 상태만 유지
    }
  },
  { deep: true },
)

export function currentVersion() {
  return formProfile.versions[formProfile.versions.length - 1]
}

export function currentFields(domain) {
  return currentVersion().fields[domain] ?? []
}

export function isFieldOn(domain, key) {
  return currentFields(domain).includes(key)
}

/**
 * 새 버전을 이력 끝에 추가한다. 기존 버전은 고치지 않는다. 이미 열린 작성 창은 열 때의 항목을 그대로 쓴다.
 */
export function saveNewVersion(fields) {
  const next = { version: formProfile.versions.length + 1, updatedAt: new Date().toISOString(), fields }
  formProfile.versions.push(next)
  return next
}

/** 홈 안내 문구, 플래너 회고 문구, 알림 기본값. 예전 '균형(B)' 모드의 값이다(DEC-01) */
export const HOME_CONTENT = {
  heroTitle: '중요한 한 가지에<br />집중해 볼까요?',
  heroPlaceholder: '작지만 확실한 진전을 만들기',
}
export const PLANNER_REVIEW_PROMPT = '잘한 점, 아쉬운 점, 내일을 위해...'
export const NOTIFICATION_DEFAULTS = { '일정 리마인더': true, '루틴 리마인더': true, '회고 작성 알림': false }
