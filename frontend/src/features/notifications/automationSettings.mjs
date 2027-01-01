// 자동화 알림 규칙 네 가지를 계정 설정 automation 구역에 읽고 저장한다. 키와 범위는 서버 SettingsService와 같다.

export const AUTOMATION_PATH = '/api/settings/automation'
const SWITCHES = ['routineStreakAlert', 'overdueTaskAlert', 'eventReviewAlert', 'memoTodoAlert']
const KEYS = [...SWITCHES, 'routineStreakDays']
const objectOf = (value) => (value && typeof value === 'object' && !Array.isArray(value) ? value : {})

/** 저장값을 화면 값으로. 없거나 허용 밖이면 꺼짐, 놓친 횟수는 3이다. */
export function readAutomation(value) {
  const saved = objectOf(value), days = saved.routineStreakDays
  return {
    ...Object.fromEntries(SWITCHES.map((key) => [key, saved[key] === true])),
    routineStreakDays: Number.isInteger(days) && days >= 1 && days <= 14 ? days : 3,
  }
}

export function createAutomationSettings({ request }) {
  return {
    async load() { return readAutomation((await request(AUTOMATION_PATH))?.value) },
    /** 읽은 값 가운데 서버가 받는 키만 합쳐 version과 함께 보낸다. 읽는 사이 mine()이 거짓이 되면(계정 바뀜) 보내지 않고 null이다. */
    async save(patch, mine = () => true) {
      const row = await request(AUTOMATION_PATH)
      if (!mine()) return null
      const saved = objectOf(row?.value)
      const value = { ...Object.fromEntries(KEYS.filter((key) => key in saved).map((key) => [key, saved[key]])), ...patch }
      const made = await request(AUTOMATION_PATH, { method: 'POST', body: JSON.stringify(row?.version ? { value, version: row.version } : { value }) })
      return readAutomation(made?.value)
    },
  }
}
