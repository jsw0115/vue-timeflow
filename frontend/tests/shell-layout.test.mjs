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
  // 탭 바·레일은 드로어 없이 목적지를 보인다(옛 C3 드로어 검사를 대신한다). 준비 중 배지는 없다
  assert.doesNotMatch(h, /nav-status|준비 중|연결 전/)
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
test('App.vue에 드로어·햄버거·@ 버튼이 없다', () => { const a = read('App.vue'); assert.doesNotMatch(a, /hamburger|mobileNav|class="scrim"/) })
