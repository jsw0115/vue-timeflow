// 셸 배치(헤더·내비게이션·창 등급), safe-area, --vh 대체를 검사한다(D13, IA 2-2~2-5절, PLATFORM 3-5·4-6절).
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startSsr, stopSsr, load, render } from './helpers/ssr.mjs'
import { installViewportHeight } from '../src/shell/viewport.js'

const read = (path) => readFileSync(new URL('../src/' + path, import.meta.url), 'utf8')
before(startSsr)
after(stopSsr)

test('viewport 메타는 viewport-fit=cover와 interactive-widget를 둔다', () => assert.match(read('../index.html'), /content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content"/))
test('layout.css 미디어 쿼리는 600/840/1200만 쓴다', () => {
  const q = [...read('design-system/layout.css').matchAll(/@media\s*\(([^)]*)\)/g)].map(m => m[1].replace(/\s/g, ''))
  assert.deepEqual([...new Set(q)].sort(), ['min-width:1200px', 'min-width:600px', 'min-width:840px'])
})
test('높이는 --vh 대체 뒤 dvh를 @supports로 덮고, 탭 바는 safe-area를 더한다(iOS 14)', () => {
  const css = read('design-system/layout.css')
  assert.match(css, /min-height:\s*calc\(var\(--vh,\s*1vh\)\s*\*\s*100\)/); assert.match(css, /@supports\s*\(height:\s*100dvh\)/)
  assert.match(css, /\.app-tabbar[^}]*env\(safe-area-inset-bottom\)/); assert.doesNotMatch(css, /\binert\b|@container/)
  // 검색 버튼은 어느 창 크기에서도 숨기지 않는다(C2)
  assert.doesNotMatch(css, /\.header-search(?![-\w])[^{]*\{[^}]*display:\s*none/)
  // @supports 밖에서 dvh를 쓰지 않는다
  assert.doesNotMatch(css.replace(/@supports[\s\S]*?\}\s*\}/g, ''), /dvh/)
})
test('installViewportHeight는 --vh를 정하고 resize를 따르며 정리한다', () => {
  const props = {}, listeners = {}, removed = []
  const win = {
    innerHeight: 800,
    document: { documentElement: { style: { setProperty: (k, v) => { props[k] = v } } } },
    addEventListener: (type, fn) => { listeners[type] = fn },
    removeEventListener: (type, fn) => removed.push([type, fn]),
  }
  const cleanup = installViewportHeight(win)
  assert.equal(props['--vh'], '8px')
  win.innerHeight = 600; listeners.resize()
  assert.equal(props['--vh'], '6px')
  cleanup()
  assert.deepEqual(removed, [['resize', listeners.resize]])
})
test('헤더: 검색 상시, 알림, 만들기, 프로필. @ 버튼 없음', async () => {
  const h = await render('shell/AppHeader.vue')
  assert.match(h, /class="icon header-search"[^>]*aria-label="통합 검색"/); assert.match(h, /aria-label="만들기"/)
  assert.doesNotMatch(h, /aria-label="멘션함/)
  assert.match(h, /class="icon icon-badge"[^>]*aria-label="알림/); assert.match(h, /class="[^"]*profile-button[^"]*"[^>]*aria-expanded="false"/)
  assert.match(h, /id="page-actions"/)
})
test('내비게이션: 목적지 5개 링크, nav 이름, 첫 방문 사이드바 링크 12개 이하', async () => {
  const h = await render('shell/AppNav.vue')
  const tab = h.slice(h.indexOf('class="app-tabbar"'), h.indexOf('</nav>', h.indexOf('class="app-tabbar"')))
  assert.equal((tab.match(/<a /g) || []).length, 5); assert.match(h, /<nav class="app-tabbar" aria-label="주 메뉴"/)
  const side = h.slice(h.indexOf('<aside class="sidebar"')); assert.ok((side.slice(0, side.indexOf('</aside>')).match(/<a /g) || []).length <= 12)
  // 레일도 목적지 5개, 현재 위치(/ = 오늘)는 각 내비게이션에서 하나씩만 aria-current
  const rail = h.slice(h.indexOf('class="app-rail"'), h.indexOf('</nav>', h.indexOf('class="app-rail"')))
  assert.equal((rail.match(/<a /g) || []).length, 5)
  for (const part of [tab, rail]) assert.equal((part.match(/aria-current="page"/g) || []).length, 1)
  assert.match(tab, /<a [^>]*href="\/"[^>]*aria-current="page"|<a [^>]*aria-current="page"[^>]*href="\/"/)
  // 탭 바·레일은 드로어 없이 목적지를 보인다(옛 C3 드로어 검사를 대신한다). 펼친 모든 메뉴의 배지·숨김 검사는 아래 별도 테스트가 한다
  // '모든 메뉴'는 처음에 접혀 있다
  assert.match(h, /class="nav-all"[^>]*aria-expanded="false"/); assert.doesNotMatch(h, /id="nav-all-groups"/)
})
test('사이드바 고정 항목은 목적지와 겹치는 항목(오늘·플래너·할 일)을 다시 보이지 않는다', async () => {
  const { initNavFavorites, navFavorites } = await load('store/navFavorites.js')
  initNavFavorites((await load('router/index.js')).navGroups)
  navFavorites.paths = ['/', '/planner', '/tasks', '/career']
  try {
    const h = await render('shell/AppNav.vue')
    const side = h.slice(h.indexOf('<aside class="sidebar"'), h.indexOf('</aside>'))
    const pins = side.slice(side.indexOf('nav-favorites-head'), side.indexOf('class="nav-all"'))
    assert.match(pins, /href="\/career"/)
    assert.doesNotMatch(pins, /href="\/"|href="\/planner"|href="\/tasks"/)
    // 사이드바 메뉴(nav) 안에서 현재 위치(/)는 목적지 '오늘' 하나다
    const nav = side.slice(side.indexOf('<nav'), side.indexOf('</nav>'))
    assert.equal((nav.match(/aria-current="page"/g) || []).length, 1)
  } finally { navFavorites.paths = [] }
})
// 목적지 밖의 보이는 메뉴 화면 전부. 1200 미만에는 사이드바가 없으므로 더보기가 이 화면 모두로 가는 길이다(IA 2-1, R-NAV-1)
async function menuTargets() {
  const { navGroups } = await load('router/index.js')
  ;(await load('store/navFavorites.js')).initNavFavorites(navGroups)
  const { visibleMenuGroups, MENU_STATUS } = await load('features/start/personas.mjs')
  const { isDestinationRoot } = await load('shell/destinations.mjs')
  const want = [...new Set(visibleMenuGroups(navGroups).flatMap((g) => g.items.map((i) => i.path)).filter((p) => !isDestinationRoot(p)))].sort()
  return { want, hidden: Object.keys(MENU_STATUS) }
}
const hrefsIn = (html) => [...new Set([...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]))]
test('더보기는 목적지 밖의 보이는 메뉴 화면을 모두 링크한다(숨긴 화면·목적지 루트 제외)', async () => {
  const { want, hidden } = await menuTargets()
  for (const p of ['/calendar', '/dday', '/planner/templates', '/planner/canvas', '/focus', '/events', '/routines', '/diary', '/memos', '/stats/godlife', '/career', '/chat', '/events/templates', '/stats/daily', '/stats/category', '/stats/compare', '/diary/summary']) assert.ok(want.includes(p), p)
  const more = await render('views/more/MoreView.vue', {}, '/more')
  const links = hrefsIn(more)
  for (const p of want) assert.ok(links.includes(p), `더보기에 ${p} 없음`)
  for (const p of [...hidden, '/', '/planner', '/tasks', '/stats', '/more']) assert.ok(!links.includes(p), `더보기에 ${p} 있음`)
})
test('더보기 목록 행은 TbListRow이고 묶음 제목·채팅 안 읽음·관리자 새 창 링크를 지킨다', async () => {
  const src = read('views/more/MoreView.vue')
  assert.match(src, /import TbListRow from/)
  assert.doesNotMatch(src, /class="more-row/)
  const more = await render('views/more/MoreView.vue', {}, '/more')
  const rows = [...more.matchAll(/<li class="tb-row"/g)].length
  const links = [...more.matchAll(/<a [^>]*class="tb-row-link"/g)].length
  assert.ok(rows >= 10 && rows === links, `rows=${rows} links=${links}`)
  // 목록 밖 링크는 계정 행(TbListRow 아님)·약관뿐이다
  assert.equal([...more.matchAll(/<a /g)].length, links + 2)
  assert.ok([...more.matchAll(/<h2 [^>]*class="more-head"/g)].length >= 3)
  // 채팅 안 읽음은 링크 안(접근 이름)에 남고, 관리자 콘솔은 새 창(target) 링크라 TbListRow의 RouterLink로 그리지 않는다
  assert.match(src, /<template v-if="[^"]*chatBadgeText[^"]*" #trailing><small class="more-count">/)
  // 최종 리뷰 A M2: 주소는 라우터가 만든다(해시 모드·하위 경로 배포에서도 맞는 주소). 메모리 라우터로 그리면 /admin이다
  assert.match(src, /:href="adminHref" target="timeflow-admin" class="tb-row-link"/)
  assert.match(src, /const adminHref = computed\(\(\) => router\.resolve\('\/admin'\)\.href\)/)
  const { adminButton } = await load('features/admin/admin.js')
  adminButton.visible = true
  try { assert.match(await render('views/more/MoreView.vue', {}, '/more'), /<a href="\/admin" target="timeflow-admin" class="tb-row-link"/) } finally { adminButton.visible = false }
})
test('사이드바 모든 메뉴를 펼치면 더보기와 같은 화면을 보이고, 숨긴 화면·배지·목적지 루트가 없다', async () => {
  const { want, hidden } = await menuTargets()
  const { personaStart } = await load('store/personaStart.js')
  personaStart.expandAll = true
  try {
    const h = await render('shell/AppNav.vue')
    assert.match(h, /class="nav-all"[^>]*aria-expanded="true"/)
    const groups = h.slice(h.indexOf('id="nav-all-groups"'), h.indexOf('</nav>', h.indexOf('id="nav-all-groups"')))
    assert.ok(groups.length > 0)
    assert.deepEqual(hrefsIn(groups).sort(), want)
    for (const p of [...hidden, '/', '/planner', '/tasks', '/stats', '/more']) assert.ok(!hrefsIn(groups).includes(p), p)
    assert.doesNotMatch(groups, /nav-status|준비 중|연결 전/)
  } finally { personaStart.expandAll = false }
})
// <a> 태그마다 [href, aria-current]. RouterLink는 aria-current를 href 앞에 쓰므로 속성 순서와 상관없이 읽는다
const currents = (html) => [...html.matchAll(/<a ([^>]*)>/g)].map((m) => [m[1].match(/href="([^"]+)"/)?.[1], m[1].match(/aria-current="([^"]+)"/)?.[1]]).filter(([, c]) => c)
const pages = (html) => currents(html).filter(([, c]) => c === 'page').map(([h]) => h)
test('사이드바: 하위 화면에서는 항목만 aria-current="page", 목적지는 "true"', async () => {
  const h = await render('shell/AppNav.vue', {}, '/career')
  const nav = h.slice(h.indexOf('<aside class="sidebar"'), h.indexOf('</aside>'))
  assert.deepEqual(pages(nav), ['/career'])
  assert.deepEqual(currents(nav).filter(([, c]) => c === 'true'), [['/more', 'true']])
  // 하단 탭·레일에는 항목이 없으므로 더보기가 현재 위치(page) 하나다
  for (const cls of ['app-tabbar', 'app-rail']) {
    const part = h.slice(h.indexOf(`class="${cls}"`), h.indexOf('</nav>', h.indexOf(`class="${cls}"`)))
    assert.deepEqual(currents(part), [['/more', 'page']], cls)
  }
  const s = await render('shell/AppNav.vue', {}, '/settings/theme')
  const snav = s.slice(s.indexOf('<aside class="sidebar"'), s.indexOf('</aside>'))
  assert.deepEqual(pages(snav), ['/settings'])
  assert.deepEqual(currents(snav).filter(([, c]) => c === 'true'), [['/more', 'true']])
  // 보이는 부모 메뉴(일정·다이어리)가 있는 하위 화면을 고정해도 그 화면 하나만 page이고 부모 항목은 표시하지 않는다
  const { navFavorites } = await load('store/navFavorites.js')
  navFavorites.paths = ['/events', '/events/templates', '/diary', '/diary/summary']
  try {
    for (const [path, destination] of [['/events/templates', '/planner'], ['/diary/summary', '/tasks']]) {
      const sub = await render('shell/AppNav.vue', {}, path)
      const subnav = sub.slice(sub.indexOf('<aside class="sidebar"'), sub.indexOf('</aside>'))
      assert.deepEqual(pages(subnav), [path])
      assert.deepEqual(currents(subnav).filter(([, c]) => c === 'true'), [[destination, 'true']])
    }
  } finally { navFavorites.paths = [] }
  // 보이는 항목이 없는 하위 화면(/planner/monthly)에서는 목적지가 page다
  const p = await render('shell/AppNav.vue', {}, '/planner/monthly')
  assert.deepEqual(currents(p.slice(p.indexOf('<aside class="sidebar"'), p.indexOf('</aside>'))), [['/planner', 'page']])
})
test('App.vue에 드로어·햄버거·@ 버튼이 없다', () => { const a = read('App.vue'); assert.doesNotMatch(a, /hamburger|mobileNav|class="scrim"/) })
