// useOverlayFocus가 포커스가 컨테이너 밖(body 등)에 있어도 Esc·Tab을 잡고, 닫을 때 숨김과 포커스를 되돌리는지 가짜 DOM으로 검사한다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { effectScope, nextTick, ref, shallowRef } from 'vue'
import { useOverlayFocus } from '../src/composables/useOverlayFocus.js'

// 필요한 메서드만 가진 가짜 DOM. log에는 focus·aria-hidden 변경 순서를 남긴다.
const scopes = []
function fakeDom() {
  const log = []
  const listeners = {}
  const doc = {
    activeElement: null, body: null,
    addEventListener(type, fn) { (listeners[type] ??= new Set()).add(fn) },
    removeEventListener(type, fn) { listeners[type]?.delete(fn) },
    fire(type, ev) { for (const fn of [...(listeners[type] ?? [])]) fn(ev) },
    count: type => listeners[type]?.size ?? 0,
  }
  const make = (name, extra = {}) => {
    const attrs = {}
    return {
      name, parentElement: null, children: [],
      getAttribute: k => (k in attrs ? attrs[k] : null),
      setAttribute(k, v) { attrs[k] = String(v); log.push(`${k}:${name}`) },
      removeAttribute(k) { delete attrs[k] },
      // 실제 브라우저처럼 focus()가 focusin을 낸다(다른 오버레이의 focusin 처리까지 확인하려고)
      focus() { doc.activeElement = this; log.push(`focus:${name}`); doc.fire('focusin', { target: this }) },
      getClientRects: () => [1],
      ...extra,
    }
  }
  // 항목 itemCount개를 가진 오버레이 컨테이너
  const overlay = (name, itemCount) => {
    const container = make(name)
    const items = Array.from({ length: itemCount }, (_, i) => make(`${name === 'drawer' ? '' : name + '-'}item${i}`))
    container.querySelectorAll = () => items
    container.addEventListener = () => {}; container.removeEventListener = () => {} // 컨테이너 리스너는 쓰지 않는다(document에 붙인다)
    container.contains = n => n === container || items.includes(n)
    items.forEach(i => { i.parentElement = container })
    container.children = items
    return { container, items }
  }
  // 오버레이 하나에 useOverlayFocus를 단다. 스코프는 afterEach가 끝낸다
  const mount = (container, returnTo) => {
    const open = ref(false), closed = [], scope = effectScope()
    scope.run(() => useOverlayFocus(open, shallowRef(container), { onClose: () => closed.push(1), returnTo: shallowRef(returnTo) }))
    scopes.push(scope)
    return { open, closed, scope }
  }
  const setBody = (body, children) => { body.children = children; for (const n of children) n.parentElement = body; doc.body = body; globalThis.document = doc }
  const key = (k, shiftKey = false) => { const ev = { key: k, shiftKey, prevented: false, preventDefault() { this.prevented = true } }; doc.fire('keydown', ev); return ev }
  return { doc, log, make, overlay, mount, setBody, key }
}
function setup({ itemCount = 3 } = {}) {
  const { doc, log, make, overlay, mount, setBody, key } = fakeDom()
  const body = make('body'), skip = make('skip'), main = make('main'), hamburger = make('hamburger')
  const { container, items } = overlay('drawer', itemCount)
  setBody(body, [skip, hamburger, main, container])
  doc.activeElement = hamburger
  const { open, closed, scope } = mount(container, hamburger)
  return { doc, body, skip, main, hamburger, container, items, open, closed, scope, log, key }
}
// 바깥 대화상자 안에서 안쪽 대화상자를 연다. 둘 다 body 바로 아래 형제다(Teleport to body)
async function setupNested({ appHidden = 'false' } = {}) {
  const { doc, make, overlay, mount, setBody, key } = fakeDom()
  const body = make('body'), app = make('app'), opener = make('opener')
  const outer = overlay('outer', 2), inner = overlay('inner', 2)
  setBody(body, [app, outer.container]) // 안쪽은 열릴 때 body 끝에 붙는다(Teleport)
  app.setAttribute('aria-hidden', appHidden) // 원래 값이 null이 아니어도 그 값으로 돌아오는지 본다
  doc.activeElement = opener
  const a = mount(outer.container, null), b = mount(inner.container, null)
  a.open.value = true; await flush()
  assert.equal(doc.activeElement, outer.items[0])
  outer.items[1].focus() // 안쪽을 연 버튼
  setBody(body, [app, outer.container, inner.container])
  b.open.value = true; await flush()
  return { doc, app, opener, outer, inner, a, b, key, hidden: () => [app, outer.container, inner.container].map(e => e.getAttribute('aria-hidden')) }
}
const flush = () => nextTick().then(() => nextTick())
test.afterEach(() => { for (const s of scopes.splice(0)) s.stop(); delete globalThis.document })

test('열리면 포커스를 먼저 안으로 옮기고 그다음 바깥을 숨긴다', async () => {
  const s = setup(); s.open.value = true; await flush()
  assert.equal(s.doc.activeElement, s.items[0])
  assert.ok(s.log.indexOf('focus:item0') < s.log.indexOf('aria-hidden:main'), s.log.join(','))
  assert.deepEqual([s.skip, s.main, s.hamburger].map(e => e.getAttribute('aria-hidden')), ['true', 'true', 'true'])
  assert.equal(s.container.getAttribute('aria-hidden'), null)
})

test('포커스가 body에 있어도 Esc는 onClose를 부른다', async () => {
  const s = setup(); s.open.value = true; await flush()
  s.doc.activeElement = s.body
  s.key('Escape')
  assert.equal(s.closed.length, 1)
})

test('포커스가 밖에 있을 때 Tab은 첫 항목, Shift+Tab은 마지막 항목으로 간다', async () => {
  const s = setup(); s.open.value = true; await flush()
  s.doc.activeElement = s.body
  assert.equal(s.key('Tab').prevented, true); assert.equal(s.doc.activeElement, s.items[0])
  s.doc.activeElement = s.main
  s.key('Tab', true); assert.equal(s.doc.activeElement, s.items[2])
  s.key('Tab'); assert.equal(s.doc.activeElement, s.items[0])
})

test('탭 순서에 없는 제목(tabindex=-1)에서 Tab은 문서 순서로 바로 다음, Shift+Tab은 바로 앞 항목으로 간다', async () => {
  const s = setup(); s.open.value = true; await flush()
  // 비교 화면 제목처럼 창 중간에 있고 Tab 순서에는 없는 요소. before는 그 앞에 있는 항목 수다
  const headingAfter = (before) => ({ compareDocumentPosition: (n) => (s.items.indexOf(n) < before ? 2 : 4) })
  const { contains } = s.container
  for (const [before, forward, backward] of [[0, 0, 2], [1, 1, 0], [2, 2, 1], [3, 0, 2]]) {
    const heading = headingAfter(before)
    s.container.contains = (n) => n === heading || contains(n)
    s.doc.activeElement = heading; s.key('Tab'); assert.equal(s.doc.activeElement, s.items[forward], `앞에 ${before}개, Tab`)
    s.doc.activeElement = heading; s.key('Tab', true); assert.equal(s.doc.activeElement, s.items[backward], `앞에 ${before}개, Shift+Tab`)
  }
})

test('focusin이 밖에 떨어지면 안으로 되돌린다', async () => {
  const s = setup(); s.open.value = true; await flush()
  s.doc.activeElement = s.main; s.doc.fire('focusin', { target: s.main })
  assert.equal(s.doc.activeElement, s.items[0])
  s.doc.fire('focusin', { target: s.items[1] }); assert.equal(s.doc.activeElement, s.items[0])
})

test('포커스할 항목이 없으면 컨테이너에 tabindex=-1을 주고 그 컨테이너에 포커스한다', async () => {
  const s = setup({ itemCount: 0 }); s.open.value = true; await flush()
  assert.equal(s.container.getAttribute('tabindex'), '-1'); assert.equal(s.doc.activeElement, s.container)
})

test('닫으면 aria-hidden을 되돌리고 returnTo로 포커스를 돌려주며 리스너를 뗀다', async () => {
  const s = setup(); s.main.setAttribute('aria-hidden', 'false')
  s.open.value = true; await flush(); assert.equal(s.main.getAttribute('aria-hidden'), 'true')
  s.open.value = false; await flush()
  assert.equal(s.main.getAttribute('aria-hidden'), 'false'); assert.equal(s.skip.getAttribute('aria-hidden'), null)
  assert.equal(s.doc.activeElement, s.hamburger)
  assert.equal(s.doc.count('keydown') + s.doc.count('focusin'), 0)
  s.key('Escape'); assert.equal(s.closed.length, 0)
})

test('스코프가 끝나도 리스너를 떼고 숨김을 되돌린다', async () => {
  const s = setup(); s.open.value = true; await flush()
  s.scope.stop()
  assert.equal(s.doc.count('keydown') + s.doc.count('focusin'), 0); assert.equal(s.main.getAttribute('aria-hidden'), null)
  assert.equal(s.doc.activeElement, s.hamburger)
})

test('겹침: 안쪽을 열 때 바깥의 focusin이 포커스를 되찾지 않고, 바깥(앞 대화상자 포함)을 숨긴다', async () => {
  const s = await setupNested()
  assert.equal(s.doc.activeElement, s.inner.items[0])
  assert.deepEqual(s.hidden(), ['true', 'true', null])
})

test('겹침: Esc·Tab·focusin은 맨 위 겹침에만 작동한다', async () => {
  const s = await setupNested()
  s.key('Escape'); assert.deepEqual([s.a.closed.length, s.b.closed.length], [0, 1])
  s.key('Tab'); assert.equal(s.doc.activeElement, s.inner.items[1])
  s.key('Tab'); assert.equal(s.doc.activeElement, s.inner.items[0])
  s.doc.activeElement = s.outer.items[0]; s.doc.fire('focusin', { target: s.outer.items[0] })
  assert.equal(s.doc.activeElement, s.inner.items[0])
})

test('겹침: 안쪽 → 바깥 순서로 닫으면 aria-hidden과 포커스가 단계마다 돌아온다', async () => {
  const s = await setupNested()
  s.b.open.value = false; await flush()
  assert.deepEqual(s.hidden(), ['true', null, null]); assert.equal(s.doc.activeElement, s.outer.items[1])
  s.key('Escape'); assert.deepEqual([s.a.closed.length, s.b.closed.length], [1, 0])
  s.a.open.value = false; await flush()
  assert.deepEqual(s.hidden(), ['false', null, null]); assert.equal(s.doc.activeElement, s.opener)
  assert.equal(s.doc.count('keydown') + s.doc.count('focusin'), 0)
})

test('겹침: 바깥 → 안쪽 순서로 닫아도(경로 이동 언마운트) 원래 aria-hidden이 돌아오고, 안쪽이 열린 동안 포커스를 빼앗지 않는다', async () => {
  const s = await setupNested()
  s.a.scope.stop()
  assert.deepEqual(s.hidden(), ['true', 'true', null], '안쪽이 열려 있는 동안 배경은 계속 숨는다')
  assert.equal(s.doc.activeElement, s.inner.items[0])
  s.key('Escape'); assert.deepEqual([s.a.closed.length, s.b.closed.length], [0, 1])
  s.b.scope.stop()
  assert.deepEqual(s.hidden(), ['false', null, null])
  assert.equal(s.doc.count('keydown') + s.doc.count('focusin'), 0)
})

test('겹침: 원래 aria-hidden="true"였던 요소는 두 순서 모두 닫은 뒤에도 "true"다', async () => {
  for (const order of [['b', 'a'], ['a', 'b']]) {
    const s = await setupNested({ appHidden: 'true' })
    for (const k of order) { s[k].open.value = false; await flush() }
    assert.deepEqual(s.hidden(), ['true', null, null], order.join('→'))
  }
})

test('Esc: 한글 조합 중(isComposing)이거나 안쪽 위젯이 이미 처리했으면(defaultPrevented) 닫지 않는다', async () => {
  const s = setup(); s.open.value = true; await flush()
  s.doc.fire('keydown', { key: 'Escape', isComposing: true, preventDefault() {} })
  s.doc.fire('keydown', { key: 'Escape', defaultPrevented: true, preventDefault() {} })
  assert.equal(s.closed.length, 0)
  s.key('Escape'); assert.equal(s.closed.length, 1)
})

// T5b: 시트 제목(tabindex=-1)·파괴적 확인의 취소처럼 data-initial-focus를 단 요소가 autofocus·첫 항목보다 먼저다. FOCUSABLE 목록에 없는 제목도 찾는다
test('data-initial-focus가 있으면 그 요소에 먼저 포커스하고, Tab은 그다음 첫 항목으로 간다. 없으면 autofocus·첫 항목 그대로', async () => {
  const s = setup()
  const heading = { name: 'heading', compareDocumentPosition: () => 4, focus() { s.doc.activeElement = this; s.doc.fire('focusin', { target: this }) } }
  s.items[1].hasAttribute = k => k === 'autofocus'
  s.container.querySelector = sel => (sel === '[data-initial-focus]' ? heading : null)
  const contains = s.container.contains; s.container.contains = n => n === heading || contains(n)
  s.open.value = true; await flush()
  assert.equal(s.doc.activeElement, heading)
  s.key('Tab'); assert.equal(s.doc.activeElement, s.items[0])
  // 포커스가 밖으로 새면 다시 표시한 요소로 돌아온다
  s.doc.fire('focusin', { target: s.main }); assert.equal(s.doc.activeElement, heading)
  s.open.value = false; await flush()
  s.container.querySelector = () => null
  s.open.value = true; await flush()
  assert.equal(s.doc.activeElement, s.items[1]) // 표시가 없으면 예전처럼 autofocus
})

// 겹침이 열린 동안 뒤 화면을 고정한다(DEC-316). 여러 겹이어도 마지막이 닫힐 때 푼다
const withRoot = (doc) => { const attrs = new Set(); doc.documentElement = { toggleAttribute: (name, on) => { attrs[on ? 'add' : 'delete'](name) } }; return () => attrs.has('data-overlay-open') }
test('focus returns as soon as open turns false, before the sheet leaves', async () => {
  const s = setup(), locked = withRoot(s.doc)
  s.open.value = true; await nextTick(); assert.equal(locked(), true); assert.equal(s.doc.activeElement, s.items[0])
  s.open.value = false; await nextTick()
  // 사라지는 움직임 동안 상자는 아직 문서에 있다
  assert.ok(s.body.children.includes(s.container)); assert.equal(s.doc.activeElement, s.hamburger)
  assert.equal(s.main.getAttribute('aria-hidden'), null); assert.equal(s.doc.count('keydown'), 0); assert.equal(locked(), false)
})
test('lock stays until the last overlay closes, in either order', async () => {
  for (const order of [['inner', 'outer'], ['outer', 'inner']]) {
    const { doc, make, overlay, mount, setBody } = fakeDom(), locked = withRoot(doc)
    const a = overlay('drawer', 1), b = overlay('dialog', 1); setBody(make('body'), [a.container, b.container])
    const open = { outer: mount(a.container).open, inner: mount(b.container).open }
    assert.equal(locked(), false)
    open.outer.value = true; await nextTick(); open.inner.value = true; await nextTick(); assert.equal(locked(), true)
    open[order[0]].value = false; await nextTick(); assert.equal(locked(), true, order[0] + ' 먼저')
    open[order[1]].value = false; await nextTick(); assert.equal(locked(), false)
  }
})
test('a scope that ends releases the lock', async () => {
  const s = setup(), locked = withRoot(s.doc)
  s.open.value = true; await nextTick(); assert.equal(locked(), true)
  s.scope.stop(); assert.equal(locked(), false)
  const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8')
  assert.match(css, /html\[data-overlay-open\],\s*html\[data-overlay-open\] #main-content:not\(\.bare-main\)\s*\{\s*overflow:\s*hidden;?\s*\}/)
})
// 스크롤 막대가 자리를 차지하는 환경에서 잠글 때 막대가 사라지면 본문 폭이 늘어 글이 다시 흐른다(계획 13번)
test('the scrolling main keeps its scrollbar gutter while locked', () => {
  const css = readFileSync(new URL('../src/design-system/layout.css', import.meta.url), 'utf8')
  assert.match(css, /\.app-shell > main\s*\{[^}]*scrollbar-gutter:\s*stable/)
})
test('a document without documentElement is tolerated', async () => {
  const s = setup(); assert.equal(s.doc.documentElement, undefined)
  s.open.value = true; await nextTick(); assert.equal(s.doc.activeElement, s.items[0])
  s.open.value = false; await nextTick(); assert.equal(s.doc.activeElement, s.hamburger)
})
