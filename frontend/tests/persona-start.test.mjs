// 사용자 유형별 첫 화면(설계 18, DEC-53~57): 유형 데이터, 내 메뉴·위젯 구성, 적용과 되돌리기, 계정 저장 형식, 화면 연결을 검사한다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { COMMON_MENUS, MENU_STATUS, MENU_STATUS_LABEL, PERSONAS, cleanPersona, composeMenus, personaLayout } from '../src/features/start/personas.mjs'
import { DASHBOARD_PATH, START_PATH, cleanLayout, cleanStart, createStartAccount, startErrorText } from '../src/features/start/startAccount.mjs'
import { CAREER_GOALS } from '../src/features/career/careerModel.mjs'
import { MAX_FAVORITES, NOT_PINNABLE } from '../src/features/nav/favorites.mjs'
import { WIDGET_CATALOG, readLayout, templateFor } from '../src/store/dashboard.js'
import { initNavFavorites, navFavorites } from '../src/store/navFavorites.js'
import { careerGoal } from '../src/store/careerGoal.js'
import { applyPersona, clearPersona, personaStart, planPersona, undoPersona } from '../src/store/personaStart.js'

const read = (path) => readFileSync(new URL('../src/' + path, import.meta.url), 'utf8')
const readRoot = (path) => readFileSync(new URL('../../' + path, import.meta.url), 'utf8')
const routerPaths = [...read('router/index.js').matchAll(/\{ path: '([^']+)', name: '/g)].map((m) => m[1])

test('유형의 메뉴·위젯·커리어 목표는 모두 실제로 있고 내 메뉴에 둘 수 있으며, 서버 허용값과 같다', () => {
  const goals = CAREER_GOALS.map((g) => g.id)
  for (const p of PERSONAS) {
    for (const path of [...COMMON_MENUS, ...p.menus]) { assert.ok(routerPaths.includes(path), path); assert.ok(!NOT_PINNABLE.includes(path), path) }
    // 유형 메뉴는 준비 중·연결 전 화면을 넣지 않는다(DEC-56)
    for (const path of p.menus) assert.ok(!MENU_STATUS[path], path)
    for (const id of p.widgets) assert.ok(WIDGET_CATALOG[id], id)
    // '계획 대비 실제'는 모든 유형에 켠다(설계 18 3절)
    assert.ok(p.widgets.includes('planActual'), p.id)
    assert.ok(p.widgets.length >= 4 && p.widgets.length <= 5, p.id)
    // 유형 메뉴 8개에 사용자가 둘을 더할 수 있다
    assert.ok(COMMON_MENUS.length + p.menus.length <= MAX_FAVORITES - 2, p.id)
    assert.ok(p.goal === null || goals.includes(p.goal), p.id)
  }
  assert.equal(PERSONAS.length, 5)
  for (const path of Object.keys(MENU_STATUS)) { assert.ok(routerPaths.includes(path), path); assert.ok(MENU_STATUS_LABEL[MENU_STATUS[path]], path) }
  const settings = readRoot('backend/src/main/java/kr/timebar/diary/operations/SettingsService.java')
  const javaPersonas = JSON.parse('[' + settings.match(/PERSONAS = Set\.of\(([^)]*)\)/)[1] + ']')
  assert.deepEqual([...javaPersonas].sort(), PERSONAS.map((p) => p.id).sort())
  assert.equal(Number(settings.match(/MAX_MENU = (\d+);/)[1]), MAX_FAVORITES)
  assert.match(settings, /SECTIONS = Set\.of\([^)]*"start"/)
  assert.equal(cleanPersona('records'), 'records')
  assert.equal(cleanPersona('admin'), null)
})

test('내 메뉴는 공통 → 유형 → 지금 내 메뉴 순서이고 중복·없는 메뉴를 빼며, 한도를 넘는 지금 내 메뉴는 알린다', () => {
  const valid = routerPaths.filter((p) => !NOT_PINNABLE.includes(p))
  const plan = composeMenus('employee', { current: ['/money', '/events', '/nope', '/dday', '/calendar'], valid, max: MAX_FAVORITES })
  assert.deepEqual(plan.menus, ['/', '/planner', '/tasks', '/events', '/work/wbs', '/work/wiki', '/career/activities', '/work/career', '/money', '/dday'])
  assert.deepEqual(plan.dropped, ['/nope', '/calendar'])
  assert.deepEqual(composeMenus('unknown', { current: ['/money'], valid, max: MAX_FAVORITES }), { menus: ['/money'], dropped: [] })
})

test('홈은 유형 위젯만 그 순서로 맨 앞에 켜고 나머지는 끄며 크기는 그대로 둔다', () => {
  const layout = templateFor()
  const next = personaLayout(layout, ['routine', 'events', 'nope'])
  assert.deepEqual(next.slice(0, 2).map((w) => [w.id, w.visible]), [['routine', true], ['events', true]])
  assert.ok(next.slice(2).every((w) => w.visible === false))
  assert.equal(next.length, layout.length)
  for (const w of next) assert.equal(w.size, layout.find((l) => l.id === w.id).size)
})

test('유형을 적용하면 커리어 목표·내 메뉴·홈이 바뀌고, 되돌리면 적용 전 구성으로 돌아온다(로그아웃 상태)', async () => {
  initNavFavorites([{ label: '전체', items: routerPaths.filter((p) => !p.includes(':')).map((path) => ({ path, name: path })) }])
  navFavorites.paths = ['/money']
  const before = { favorites: [...navFavorites.paths], layout: readLayout(), persona: personaStart.persona, goal: careerGoal.goal }

  const plan = planPersona('job-changer')
  assert.deepEqual(plan.menus.slice(0, 3), COMMON_MENUS)
  assert.equal(plan.menus.at(-1), '/money')
  assert.equal(planPersona('nope'), null)

  assert.equal(await applyPersona('job-changer'), true)
  assert.equal(personaStart.persona, 'job-changer')
  assert.equal(careerGoal.goal, 'job-changer')
  assert.deepEqual(navFavorites.paths, plan.menus)
  assert.deepEqual(readLayout().filter((w) => w.visible).map((w) => w.id), ['career', 'events', 'tasksProgress', 'planActual'])
  assert.match(personaStart.message, /이 브라우저에 저장했어요/)
  assert.ok(personaStart.undo)

  // 되돌리면 적용 전 내 메뉴·홈·유형·커리어 목표로 돌아오고, 되돌리기는 한 번만 된다
  assert.equal(await undoPersona(), true)
  assert.deepEqual({ favorites: [...navFavorites.paths], layout: readLayout(), persona: personaStart.persona }, { favorites: before.favorites, layout: before.layout, persona: before.persona })
  if (before.goal) assert.equal(careerGoal.goal, before.goal)
  assert.equal(personaStart.undo, null)
  assert.equal(await undoPersona(), false)

  // 기록·시간관리는 커리어 목표를 바꾸지 않고, 되돌리면 바로 앞 유형으로 돌아온다
  assert.equal(await applyPersona('job-changer'), true)
  assert.equal(await applyPersona('records'), true)
  assert.equal(careerGoal.goal, 'job-changer')
  assert.equal(await undoPersona(), true)
  assert.equal(personaStart.persona, 'job-changer')

  // 유형 없이 보기는 내 메뉴를 그대로 둔다
  const menus = [...navFavorites.paths]
  clearPersona()
  assert.deepEqual(navFavorites.paths, menus)
  assert.equal(personaStart.persona, null)
})

test('계정 값은 믿지 않고 정리하며, 저장은 읽어서 합친 뒤 version과 함께 보낸다', async () => {
  assert.deepEqual(cleanStart({ persona: 'x', menu: ['/events', 3, 'javascript:1', '/a b'], expandAll: 'yes' }), { persona: null, menu: ['/events'], expandAll: false })
  assert.deepEqual(cleanStart(null), { persona: null, menu: null, expandAll: false })
  assert.deepEqual(cleanLayout({ layout: [{ id: 'events', size: 'md', visible: true, extra: 1 }, { id: '<b>', size: 'md', visible: true }, { id: 'routine', size: 'xl', visible: true }] }), [{ id: 'events', size: 'md', visible: true }])
  assert.equal(cleanLayout({ layout: [] }), null)

  const sent = []
  const rows = { [START_PATH]: { value: { persona: 'records', other: 1 }, version: 3 }, [DASHBOARD_PATH]: { value: null, version: 0 } }
  const request = async (path, options = {}) => {
    if (options.method) { sent.push({ path, body: JSON.parse(options.body) }); return {} }
    return rows[path]
  }
  const account = createStartAccount({ request })
  const { rows: read, ...saved } = await account.load()
  assert.deepEqual(saved, { start: { persona: 'records', menu: null, expandAll: false }, layout: null })
  assert.equal(read.start.version, 3)
  await account.save('start', { persona: 'employee', menu: ['/'], expandAll: true })
  assert.deepEqual(sent.at(-1), { path: START_PATH, body: { value: { persona: 'employee', other: 1, menu: ['/'], expandAll: true }, version: 3 } })
  await account.save('layout', { layout: [{ id: 'events', size: 'md', visible: true, title: 'x' }] })
  assert.deepEqual(sent.at(-1), { path: DASHBOARD_PATH, body: { value: { layout: [{ id: 'events', size: 'md', visible: true }] } } })
  assert.match(startErrorText({ status: 409 }), /다른 기기/)
  assert.match(startErrorText(new Error('x')), /바뀐 값은 지금 화면에만 있고 새로 고치면 사라져요/)
})

test('온보딩·환경설정은 같은 유형 고르기를 쓰고, 사이드바 모든 메뉴 버튼은 펼침 상태를 알리며 숨긴 화면과 준비 중 배지는 넣지 않는다', () => {
  assert.match(read('views/auth/OnboardingView.vue'), /<PersonaPicker v-model="persona" \/>/)
  const env = read('views/settings/SettingsEnvView.vue')
  assert.match(env, /<PersonaPicker v-model="personaChoice" \/>/)
  assert.match(env, /이전 구성으로 되돌리기/)
  const picker = read('components/PersonaPicker.vue')
  assert.match(picker, /type="radio"/)
  assert.match(picker, /tr\('선택됨'\)/)
  assert.match(picker, /지우는 기록은 없어요/)
  // 사이드바는 shell/AppNav.vue에 있다(T4b)
  const app = read('shell/AppNav.vue')
  assert.match(app, /class="nav-all" :aria-expanded="allMenusOpen" aria-controls="nav-all-groups"/)
  assert.match(app, /<div v-if="allMenusOpen" id="nav-all-groups"/)
  // 준비 중·연결 전 화면은 메뉴에서 숨기고(D6·D10) '준비 중'·'연결 전' 배지(nav-status)도 없앤다
  assert.match(app, /const menuGroups = visibleMenuGroups\(navGroups\)/)
  assert.doesNotMatch(app, /nav-status|menuStatus|MENU_STATUS/)
  // '모든 메뉴'는 유형과 상관없이 처음에 접혀 있다(첫 방문 항목 12개 이하, R-IA-1). 항상 펼치기·직접 펼침·지금 화면이 메뉴 밖일 때만 펼친다
  assert.match(app, /const allMenusOpen = computed\(\(\) => personaStart\.expandAll \|\| allMenusManual\.value \|\| outsideMyMenu\.value\)/)
})
