// useOverlayFocus가 포커스가 컨테이너 밖(body 등)에 있어도 Esc·Tab을 잡고, 닫을 때 숨김과 포커스를 되돌리는지 가짜 DOM으로 검사한다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { effectScope, nextTick, ref, shallowRef } from 'vue'
import { useOverlayFocus } from '../src/composables/useOverlayFocus.js'

// 필요한 메서드만 가진 가짜 DOM. log에는 focus·aria-hidden 변경 순서를 남긴다.
function setup({ itemCount = 3 } = {}) {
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
      focus() { doc.activeElement = this; log.push(`focus:${name}`) },
      getClientRects: () => [1],
      ...extra,
    }
  }
  const body = make('body'), skip = make('skip'), main = make('main'), hamburger = make('hamburger'), container = make('drawer')
  const items = Array.from({ length: itemCount }, (_, i) => make(`item${i}`))
  container.querySelectorAll = () => items
  container.addEventListener = () => {}; container.removeEventListener = () => {} // 컨테이너 리스너는 쓰지 않는다(document에 붙인다)
  container.contains = n => n === container || items.includes(n)
  body.children = [skip, hamburger, main, container]
  for (const n of body.children) n.parentElement = body
  items.forEach(i => { i.parentElement = container })
  container.children = items
  doc.body = body; doc.activeElement = hamburger
  globalThis.document = doc
  const open = ref(false), el = shallowRef(container), returnTo = shallowRef(hamburger)
  const closed = []
  const scope = effectScope()
  scope.run(() => useOverlayFocus(open, el, { onClose: () => closed.push(1), returnTo }))
  const key = (k, shiftKey = false) => { const ev = { key: k, shiftKey, prevented: false, preventDefault() { this.prevented = true } }; doc.fire('keydown', ev); return ev }
  return { doc, body, skip, main, hamburger, container, items, open, closed, scope, log, key }
}
const flush = () => nextTick().then(() => nextTick())
test.afterEach(() => { delete globalThis.document })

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
