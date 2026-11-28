// 하루 모드(J·P·B) 제거(설계 12 DEC-01, IMP-027): 글양식·홈 위젯·통계 포틀릿은 '균형' 기본값 한 가지로 시작하고, 예전 모드별 저장 값은 지운다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const store = new Map()
const originalStorage = globalThis.localStorage
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
}
test.after(() => {
  if (originalStorage === undefined) delete globalThis.localStorage
  else globalThis.localStorage = originalStorage
})

const LEGACY = {
  'timeflow.modeProfiles.v1': JSON.stringify({ activeMode: 'P', profiles: { P: { versions: [{ version: 1, fields: { event: ['memo'], routine: ['memo'], task: ['memo'] } }] } } }),
  'timeflow.dashboard.v2.P': JSON.stringify([{ id: 'routine', size: 'lg', visible: true }]),
  'timeflow.statsPortlets.v1.P': JSON.stringify([{ id: 'focusTrend', visible: true }]),
}

test('예전 모드별 저장 값이 있어도 균형 기본값으로 시작하고 예전 키를 지운다', async () => {
  for (const [key, value] of Object.entries(LEGACY)) store.set(key, value)
  const form = await import('../src/store/formProfile.js?legacy')
  const dashboard = await import('../src/store/dashboard.js?legacy')
  const stats = await import('../src/store/statsPortlets.js?legacy')
  for (const key of Object.keys(LEGACY)) assert.equal(store.has(key), false, key)

  assert.deepEqual(form.currentVersion().fields, form.DEFAULT_FIELDS)
  assert.deepEqual(form.DEFAULT_FIELDS, { event: ['category', 'reminder', 'location', 'memo'], routine: ['category', 'reminder', 'goal'], task: ['priority', 'category', 'planTime', 'memo'] })
  assert.equal(form.isFieldOn('task', 'priority'), true)
  assert.equal(form.isFieldOn('event', 'repeat'), false)

  assert.deepEqual(dashboard.dashboardState.layout, dashboard.templateFor())
  assert.deepEqual(dashboard.DEFAULT_LAYOUT.filter((w) => w.visible).map((w) => w.id), ['events', 'career', 'routine', 'tasksProgress', 'routineRate', 'focusTime', 'dday', 'categoryDonut', 'godlifeScore'])
  assert.deepEqual(stats.statsState.portlets.filter((p) => p.visible).map((p) => p.id), stats.DEFAULT_STATS)
  assert.deepEqual(stats.DEFAULT_STATS, ['summary', 'categoryDonut', 'planVsActual', 'weekdayBar', 'streak', 'godlifeScore'])
})

test('글양식은 새 버전으로만 바뀌고 예전 버전은 그대로 남는다', async () => {
  store.clear()
  const form = await import('../src/store/formProfile.js?versions')
  const next = { ...form.defaultFields(), event: ['memo'] }
  assert.equal(form.saveNewVersion(next).version, 2)
  assert.deepEqual(form.formProfile.versions.map((v) => v.version), [1, 2])
  assert.deepEqual(form.formProfile.versions[0].fields, form.DEFAULT_FIELDS)
  assert.equal(form.isFieldOn('event', 'memo'), true)
  assert.equal(form.isFieldOn('event', 'reminder'), false)
})

test('소스에 하루 모드 고르기·평일 모드·모드 저장소가 남지 않았다', () => {
  const root = fileURLToPath(new URL('../src/', import.meta.url))
  const files = (dir) => readdirSync(dir).flatMap((name) => { const p = join(dir, name); return statSync(p).isDirectory() ? files(p) : /\.(vue|js|mjs)$/.test(name) ? [p] : [] })
  const found = files(root).filter((file) => /(?<!timeflow\.)modeProfiles|activeMode|weekdayMode|applyWeekdayMode|MODES_EN|modeText\(|workspace-switcher|name="day-mode"/.test(readFileSync(file, 'utf8')))
  assert.deepEqual(found.map((file) => file.slice(root.length)), [])
})
