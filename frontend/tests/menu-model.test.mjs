// 목적지 5개 메뉴 모델·활성 판정·숨김 화면·리다이렉트·고정 항목 이관·찾을 수 없음 화면을 검사한다(D2·D6·D10, IA 2-1·4·5·6절).
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRouter, createMemoryHistory } from 'vue-router'
import { startSsr, stopSsr, load, render } from './helpers/ssr.mjs'
import { DESTINATIONS, activeDestination } from '../src/shell/destinations.mjs'
import { isHiddenPath, visibleMenuGroups } from '../src/features/start/personas.mjs'
import { LEGACY_PATHS, cleanFavorites, pinnableItems } from '../src/features/nav/favorites.mjs'
import { cleanMenuPaths, favoriteMenus, initNavFavorites, navFavorites } from '../src/store/navFavorites.js'
import { planPersona } from '../src/store/personaStart.js'

const read = (path) => readFileSync(new URL('../src/' + path, import.meta.url), 'utf8')
let routes, navGroups, MENU_STATUS, visibleSettingsGroups, router
import { EN } from '../src/features/i18n/dictionary.mjs'
before(async () => {
  await startSsr()
  ;({ routes, navGroups } = await load('router/index.js'))
  ;({ MENU_STATUS } = await load('features/start/personas.mjs'))
  ;({ visibleSettingsGroups } = await load('router/settingsSections.js'))
  router = createRouter({ history: createMemoryHistory(), routes })
})
after(stopSsr)

test('목적지 5개와 경로', () => assert.deepEqual(DESTINATIONS.map(d => [d.id, d.label, d.path]), [['today','오늘','/'],['planner','플래너','/planner'],['records','기록','/tasks'],['review','돌아보기','/stats'],['more','더보기','/more']]))
test('활성 목적지 표(IA 110–114)', () => {
  const t = '2026-12-18'
  for (const [p, o, want] of [['/',{},'today'],['/focus',{},'today'],['/planner/daily',{today:t},'today'],['/planner/daily',{date:t,today:t},'today'],['/planner/daily',{date:'2026-01-01',today:t},'planner'],['/planner/weekly',{},'planner'],['/calendar',{},'planner'],['/events',{},'planner'],['/dday/3',{},'planner'],['/events/dday',{},'planner'],['/tasks/5',{},'records'],['/routines',{},'records'],['/memos',{},'records'],['/diary/entry',{},'records'],['/stats/godlife',{},'review'],['/career',{},'more'],['/settings/theme',{},'more'],['/more',{},'more'],['/focus/together',{},'today'],['/work/history',{},'more'],['/routines/history',{},'records'],['/work/labor',{},'more'],['/events/templates',{},'planner'],['/diary/summary',{},'records'],['/stats/daily',{},'review'],['/stats/category',{},'review'],['/stats/compare',{},'review']])
    assert.equal(activeDestination(p, o), want, p)
})
test('선배는 소셜 메뉴에 보이고 화면이 h1을 직접 쓴다', () => {
  const social = visibleMenuGroups(navGroups).find((g) => g.label === '소셜')
  assert.ok(social.items.some((i) => i.path === '/mentors' && i.name === '선배'))
  const meta = router.resolve('/mentors').meta
  assert.deepEqual([meta.label, meta.ownHeading], ['선배', true])
})
test('숨김 2개(D6·D10)는 메뉴·설정 메뉴·검색에서 빠지고 URL은 남는다', async () => {
  assert.equal(Object.keys(MENU_STATUS).length, 2)
  // 업무 리포트·일정 템플릿·통계 세 화면·기간 요약과 루틴 히스토리·업무 히스토리·공수 계산은 계정의 자료로 만들어 더는 시연이 아니다
  const shown = ['/work','/events/templates','/stats/daily','/stats/category','/stats/compare','/diary/summary','/routines/history','/work/history','/work/labor']
  const menus = visibleMenuGroups(navGroups).flatMap(g => g.items).map(i => i.path)
  for (const p of shown) { assert.equal(isHiddenPath(p), false, p); assert.ok(menus.includes(p), p) }
  assert.deepEqual(Object.keys(MENU_STATUS).sort(), ['/insight', '/sync'])
  assert.deepEqual(visibleMenuGroups(navGroups).flatMap(g => g.items).filter(i => isHiddenPath(i.path)), [])
  assert.deepEqual(visibleSettingsGroups().flatMap(g => g.items).map(s => s.id).filter(id => ['billing','integrations'].includes(id)), [])
  assert.match(read('components/SearchPanel.vue'), /!isHiddenPath\(route\.path\)/)
  const paths = router.getRoutes().map(r => r.path)
  for (const p of Object.keys(MENU_STATUS)) assert.ok(paths.includes(p), p)
})
test('고정 항목 이관: 리다이렉트 경로는 새 경로로, 숨긴 경로는 남긴다', () => {
  const valid = new Set(['/mentions','/tags','/insight','/tasks'])
  assert.deepEqual(cleanFavorites(['/chat/tags','/insight','/tags','/gone'], valid, 10, LEGACY_PATHS), ['/tags','/insight'])
  assert.ok(!pinnableItems(navGroups).some(i => isHiddenPath(i.path)))
})
test('저장된 고정 항목: 옛 경로는 새 경로로 옮겨 다시 저장하고, 숨긴 화면은 지우지 않되 보이지 않는다', () => {
  localStorage.setItem('timeflow.nav.favorites', JSON.stringify(['/chat/tags', '/insight', '/events/dday', '/gone', '/tags']))
  initNavFavorites(navGroups)
  assert.deepEqual(navFavorites.paths, ['/tags', '/insight', '/dday'])
  assert.deepEqual(JSON.parse(localStorage.getItem('timeflow.nav.favorites')), ['/tags', '/insight', '/dday'])
  assert.deepEqual(favoriteMenus().map((i) => i.path), ['/tags', '/dday'])
})
test('고정해 둔 /focus/together는 집중 모드로 옮기고 이미 있으면 하나만 남는다', () => {
  assert.deepEqual(cleanMenuPaths(['/focus/together', '/tasks']), ['/focus', '/tasks'])
  assert.deepEqual(cleanMenuPaths(['/focus', '/focus/together', '/tasks']), ['/focus', '/tasks'])
})
test('/focus/together는 메뉴 없이 집중 화면을 연다(DEC-269)', () => {
  assert.ok(!navGroups.flatMap((g) => g.items).some((i) => i.path === '/focus/together'))
  const route = router.resolve('/focus/together')
  assert.equal(route.matched[0].components.default, router.resolve('/focus').matched[0].components.default)
  assert.deepEqual([route.meta.label, route.meta.title], ['같이 집중', '함께라서 더 잘 되는 집중'])
  assert.ok('같이 집중' in EN && '함께라서 더 잘 되는 집중' in EN)
})
test('유형을 적용해도 숨긴 고정 항목은 한도 초과로 빠졌다고 알리지 않고 남긴다', () => {
  navFavorites.paths = ['/insight', '/sync']
  const plan = planPersona('records')
  assert.deepEqual(plan.dropped, [])
  assert.deepEqual(plan.menus.slice(-2), ['/insight', '/sync'])
})
test('설정 내 메뉴 목록은 숨긴 고정 항목도 상태 글자와 빼기 버튼으로 보여 개수·순서가 맞는다', async () => {
  const store = await load('store/navFavorites.js')
  const hidden = ['/insight', '/sync']
  const visible = ['/', '/planner', '/tasks', '/events', '/routines', '/diary', '/memos', '/focus']
  localStorage.setItem('timeflow.nav.favorites', JSON.stringify([...hidden, ...visible]))
  store.initNavFavorites(navGroups)
  const html = await render('views/settings/SettingsMenuView.vue')
  const rows = [...html.matchAll(/<li data-path="([^"]+)"/g)].map((m) => m[1])
  assert.deepEqual(rows, [...hidden, ...visible])
  assert.match(html, />10\/10</)
  for (const [path, label] of [['/insight', '연결 전'], ['/sync', '연결 전']]) {
    const row = html.slice(html.indexOf(`<li data-path="${path}"`), html.indexOf('</li>', html.indexOf(`<li data-path="${path}"`)))
    assert.match(row, new RegExp(`class="favorite-status"[^>]*>${label}<`), path)
    assert.match(row, /data-remove[^>]*aria-label="[^"]+ 내 메뉴에서 빼기"/, path)
  }
  store.toggleMenuFavorite('/insight')
  assert.deepEqual(store.navFavorites.paths, ['/sync', ...visible])
  assert.match(read('views/settings/SettingsMenuView.vue'), /\[data-remove\][^{]*\{[^}]*min-height: var\(--hit-min\)/)
})
test('리다이렉트는 쿼리를 유지하고, /events/dday는 표 보기로 간다', () => {
  const r = router.getRoutes().find(x => x.path === '/chat/mentions')
  assert.deepEqual(r.redirect({ query: { q: '1' } }), { path: '/mentions', query: { q: '1' } })
  assert.deepEqual(router.getRoutes().find(x => x.path === '/events/dday').redirect({ query: {} }), { path: '/dday', query: { view: 'table' } })
})
test('/more와 catch-all(마지막)', () => {
  const list = router.options.routes.flatMap(function f(r) { return [r, ...(r.children ?? []).flatMap(f)] }).map(r => r.path)
  assert.ok(list.includes('/more')); assert.equal(list.at(-1), '/:pathMatch(.*)*')
})
test('숨긴 화면 딥링크: 안내와 돌아가기 링크, 아닌 화면은 비어 있다', async () => {
  // /focus/together는 집중 화면이 되어 안내가 없다(DEC-269). 지금은 준비 중(demo) 화면이 없다
  assert.doesNotMatch(await render('shell/HiddenScreenNotice.vue', { path: '/focus/together' }), /준비 중/)
  // 연결 전(offline) 화면은 DESIGN.md 문구 "외부 서비스와 아직 연결되지 않았어요."이고 준비 중이라 하지 않는다
  for (const path of ['/insight', '/sync']) {
    const off = await render('shell/HiddenScreenNotice.vue', { path })
    assert.match(off, /외부 서비스와 아직 연결되지 않았어요\./, path); assert.doesNotMatch(off, /준비 중/, path); assert.match(off, /href="\/more"/, path)
  }
  assert.doesNotMatch(await render('shell/HiddenScreenNotice.vue', { path: '/tasks' }), /준비 중/)
  // 앱 셸 본문(main-content) 안에서 화면(router-view)보다 위에 둔다. 앞쪽 bare 레이아웃의 router-view와 헷갈리지 않게 본문부터 자른다
  // (T4c: /chat 안내 문단을 지워 router-view의 v-else가 없어졌다)
  const shell = read('App.vue').slice(read('App.vue').indexOf('class="app-shell"'))
  assert.ok(shell.indexOf('<HiddenScreenNotice') > 0)
  assert.ok(shell.indexOf('<router-view') > 0)
  assert.ok(shell.indexOf('<HiddenScreenNotice') < shell.indexOf('<router-view'))
})
test('찾을 수 없는 화면 문구', async () => { const h = await render('views/NotFoundView.vue'); assert.match(h, /찾는 화면이 없어요/); assert.match(h, /오늘로 가기/) })
test('더보기 화면을 라우터보다 먼저 불러와도 /more 라우트의 화면이 비지 않는다(순환 import 없음)', async () => {
  await stopSsr(); await startSsr()
  await load('views/more/MoreView.vue')
  const fresh = await load('router/index.js')
  assert.ok(fresh.routes.find((r) => r.path === '/more')?.component, '/more component')
})
