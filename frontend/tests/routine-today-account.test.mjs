// 오늘 루틴·쉬는 날 판정이 계정 시간대·하루 시작 시각 기준인지 검사한다(PR-09 후속 3 최종 리뷰).
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import vue from '@vitejs/plugin-vue'

const root = fileURLToPath(new URL('../', import.meta.url))
const cache = new Map()
const originalStorage = globalThis.localStorage
globalThis.localStorage = { getItem: k => cache.get(k) ?? null, setItem: (k, v) => cache.set(k, String(v)), removeItem: k => cache.delete(k) }
let server
before(async () => { server = await createServer({ root, configFile: false, plugins: [vue()], server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' }) })
after(async () => { await server?.close(); if (originalStorage === undefined) delete globalThis.localStorage; else globalThis.localStorage = originalStorage })

/** 인자 없는 new Date()만 고정 시각을 돌려준다. */
async function atInstant(iso, run) {
  const RealDate = Date
  globalThis.Date = class extends RealDate { constructor(...args) { super(...(args.length ? args : [iso])) } }
  try { return await run() } finally { globalThis.Date = RealDate }
}

test('appState는 오늘·요일·쉬는 날을 dayBoundary 기준으로 정하고 루틴 저장소에 같은 오늘을 넘긴다', () => {
  const source = readFileSync(new URL('../src/store/appState.js', import.meta.url), 'utf8')
  assert.match(source, /createRoutineStore\(\{[^}]*today: \(\) => dayBoundary\.today\(\)/)
  assert.match(source, /createRoutineStore\(\{[^}]*settled: \(\) => dayBoundary\.settled\(\)/, '계정 정보가 정해진 뒤에 이력을 읽고 완료를 보낸다')
  assert.match(source, /createRoutineStore\(\{[^}]*accountStatus: \(\) => dayBoundary\.state\.status/, '계정 정보를 못 불러왔으면 완료를 보내지 않는다(DEC-95)')
  const functions = source.slice(source.indexOf('export function isRoutineToday'), source.indexOf('/** 쉬는 날을 넣을 반복 규칙'))
  assert.doesNotMatch(functions, /localDate\(\)|new Date\(\)\.getDay\(\)/, '두 함수는 브라우저 날짜·요일을 쓰지 않는다')
})

test('하루 시작 4시 계정이 새벽(전날이 오늘)일 때 요일 규칙·반복 규칙·쉬는 날이 논리 날짜(화)로 판정된다', async () => {
  const { isRoutineToday, isRestToday, routineRule } = await server.ssrLoadModule('/src/store/appState.js')
  const { dayBoundary } = await server.ssrLoadModule('/src/features/records/dayBoundary.mjs')
  const { addSkipDates } = await import('../src/utils/recurrence.mjs')
  // 로스앤젤레스 2026-12-16(수) 01:00 → 시작 4시 기준 오늘은 12-15(화). 브라우저(UTC~UTC+9)는 12-16(수)이다.
  Object.assign(dayBoundary.state, { timeZone: 'America/Los_Angeles', startHour: 4 })
  try {
    await atInstant('2026-12-16T09:00:00Z', () => {
      assert.equal(dayBoundary.today(), '2026-12-15')
      const tuesdayOnly = { days: [2], paused: false }
      const wednesdayOnly = { days: [3], paused: false }
      assert.equal(isRoutineToday(tuesdayOnly), true, '화요일 루틴은 새벽에도 오늘 것이다')
      assert.equal(isRoutineToday(wednesdayOnly), false)
      const ruled = { startDate: '2026-01-01', recurrence: routineRule({ days: [2] }), days: [2], paused: false }
      assert.equal(isRoutineToday(ruled), true, '반복 규칙도 논리 날짜로 센다')
      assert.equal(isRoutineToday({ ...ruled, recurrence: routineRule({ days: [3] }) }), false)
      const rest = { ...ruled, recurrence: addSkipDates(ruled.recurrence, ['2026-12-15']) }
      assert.equal(isRestToday(rest), true, '논리 날짜(12-15)를 쉬는 날로 정했으면 쉰다')
      assert.equal(isRoutineToday(rest), false)
      assert.equal(isRestToday({ ...ruled, recurrence: addSkipDates(ruled.recurrence, ['2026-12-16']) }), false, '브라우저 날짜(12-16) 쉬는 날은 아직 아니다')
      assert.equal(isRoutineToday({ days: [3] }, 3), true, '요일을 직접 넘기면 그대로 쓴다')
    })
  } finally { Object.assign(dayBoundary.state, { timeZone: '', startHour: 0 }) }
})

test('PR-09 후속 4: 새 루틴 시작일 기본값과 수정 창 폴백은 브라우저 날짜가 아니라 계정 오늘이다', async () => {
  const view = readFileSync(new URL('../src/views/routines/RoutineListView.vue', import.meta.url), 'utf8')
  assert.doesNotMatch(view, /localDate/, '루틴 화면은 브라우저 날짜를 쓰지 않는다')
  assert.match(view, /startDate: dayBoundary\.today\(\), recurrence/)
  assert.match(view, /r\.startDate \?\? dayBoundary\.today\(\)/)
  const { makePostDraft } = await server.ssrLoadModule('/src/store/postComposer.js')
  const { dayBoundary } = await server.ssrLoadModule('/src/features/records/dayBoundary.mjs')
  Object.assign(dayBoundary.state, { timeZone: 'America/Los_Angeles', startHour: 4 })
  try {
    await atInstant('2026-12-16T09:00:00Z', () => {
      // 로스앤젤레스 12-16 01:00, 시작 4시 → 계정 오늘은 12-15. 브라우저(UTC 이동 9시간 안)는 12-16이다.
      assert.equal(makePostDraft('루틴').startDate, '2026-12-15', '전역 작성 창의 새 루틴 시작일')
      assert.equal(makePostDraft('일정').startDate, '2026-12-15', '다른 종류의 기본 날짜도 홈의 오늘이다')
      assert.equal(makePostDraft('일정').date, '2026-12-15')
    })
  } finally { Object.assign(dayBoundary.state, { timeZone: '', startHour: 0 }) }
})

test('PR-09 후속 4: 프로필이 오기 전에 열린 루틴 초안의 시작일은 도착 뒤 계정 오늘로 바뀌고, 손댄 값은 유지된다', async () => {
  const { makePostDraft, syncDraftDates } = await server.ssrLoadModule('/src/store/postComposer.js')
  const { dayBoundary } = await server.ssrLoadModule('/src/features/records/dayBoundary.mjs')
  const composer = readFileSync(new URL('../src/components/PostComposer.vue', import.meta.url), 'utf8')
  assert.match(composer, /dayBoundary\.settled\(\)\.then\(\(\) => \{ pristine = syncPristine\(drafts, pristine, routineStart, kept\) \}\)/, '작성 창이 계정 정보가 정해진 뒤 루틴 초안을 맞추고 pristine을 함께 갱신한다')
  await atInstant('2026-12-16T09:00:00Z', async () => {
    // 프로필 도착 전: 브라우저(UTC 12-16 09시) 날짜. 도착 후 로스앤젤레스 시작 4시 기준 계정 오늘은 12-15.
    const opened = makePostDraft('루틴'), touched = makePostDraft('루틴')
    const initial = opened.startDate
    assert.equal(initial, '2026-12-16')
    touched.startDate = '2026-12-20'
    Object.assign(dayBoundary.state, { timeZone: 'America/Los_Angeles', startHour: 4 })
    try {
      syncDraftDates(opened, initial); syncDraftDates(touched, initial)
      assert.equal(opened.startDate, '2026-12-15', '손대지 않았으면 계정 오늘로 갱신')
      assert.equal(touched.startDate, '2026-12-20', '사용자가 바꾼 값은 덮어쓰지 않는다')
    } finally { Object.assign(dayBoundary.state, { timeZone: '', startHour: 0 }) }
    // 이미 같은 날짜면 변화 없음
    const same = makePostDraft('루틴')
    syncDraftDates(same, same.startDate)
    assert.equal(same.startDate, '2026-12-16')
  })
})

test('PR-09 후속 4: 시작일 동기화는 손대지 않은 창의 pristine 판정을 유지하고, 손댄 창은 pristine이 아니게 둔다', async () => {
  const { makePostDraft, syncPristine, postKinds } = await server.ssrLoadModule('/src/store/postComposer.js')
  const { dayBoundary } = await server.ssrLoadModule('/src/features/records/dayBoundary.mjs')
  const open = () => { const drafts = Object.fromEntries(postKinds.map((kind) => [kind, makePostDraft(kind)])); return { drafts, pristine: JSON.stringify(drafts), initial: drafts['루틴'].startDate } }
  await atInstant('2026-12-16T09:00:00Z', async () => {
    // 창은 프로필 도착 전에 열린다(초기 시작일 = 브라우저 날짜 12-16). 도착 뒤 로스앤젤레스 시작 4시 기준 계정 오늘은 12-15다.
    const untouched = open(), typed = open(), edited = open(), same = open()
    assert.equal(untouched.initial, '2026-12-16')
    typed.drafts['일정'].title = '쓰던 글'
    edited.drafts['루틴'].startDate = '2026-12-20'
    const sameNext = syncPristine(same.drafts, same.pristine, same.initial) // 프로필이 아직 없어 동기화가 값을 바꾸지 않는다
    assert.equal(sameNext, same.pristine, '동기화가 값을 안 바꾸면 스냅샷도 그대로다')
    Object.assign(dayBoundary.state, { timeZone: 'America/Los_Angeles', startHour: 4 })
    try {
      const next = syncPristine(untouched.drafts, untouched.pristine, untouched.initial)
      assert.equal(untouched.drafts['루틴'].startDate, '2026-12-15', '손대지 않은 창의 시작일은 계정 오늘로 바뀐다')
      assert.notEqual(next, untouched.pristine, '새 스냅샷을 잡는다')
      assert.equal(next, JSON.stringify(untouched.drafts), '값이 바뀌었어도 손대지 않은 창은 여전히 pristine이다')
      assert.equal(syncPristine(typed.drafts, typed.pristine, typed.initial), typed.pristine, '손댄 창의 스냅샷은 그대로라 pristine이 아니다')
      assert.equal(typed.drafts['루틴'].startDate, '2026-12-15', '시작일은 맞춰졌지만 스냅샷은 유지된다')
      assert.notEqual(JSON.stringify(typed.drafts), typed.pristine)
      assert.equal(syncPristine(edited.drafts, edited.pristine, edited.initial), edited.pristine, '시작일을 직접 바꾼 창도 pristine이 아니다')
      assert.equal(edited.drafts['루틴'].startDate, '2026-12-20')
    } finally { Object.assign(dayBoundary.state, { timeZone: '', startHour: 0 }) }
  })
})

test('IMP-041 (c-4)·(e-4): 두 루틴 화면은 30초마다 날이 바뀌었는지 확인하고, 오늘 목록을 그 날짜로 다시 세며, 떠날 때 루틴 안내를 지운다', () => {
  for (const file of ['views/home/HomeView.vue', 'views/routines/RoutineListView.vue']) {
    const view = readFileSync(new URL('../src/' + file, import.meta.url), 'utf8')
    assert.match(view, /const now = useNow\(\)/, file)
    assert.match(view, /watch\(now, \(\) => void routineStore\.refreshDay\(\), \{ immediate: true \}\)/, file)
    assert.match(view, /const today = computed\(\(\) => dayBoundary\.today\(new Date\(now\.value\)\)\)/, file)
    assert.match(view, /today\.value[^\n]*\n?[^\n]*isRoutineToday\(/, file)
    assert.match(view, /onBeforeUnmount\(\(\) => \{ routineStore\.notice\.message = '' \}\)/, file)
  }
})
