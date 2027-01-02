// 공용 토스트(TbToast)의 낭독 영역·닫히는 시간·멈춤·포커스·모양을 가짜 시계와 흉내 낸 요소로 검사한다(COMPONENT_SPECIFICATION 11-1).
import test, { before, after, afterEach, mock } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parse } from '@vue/compiler-sfc'
import { compile, nextTick } from 'vue'
import { drawn, load, render, startSsr, stopSsr } from './helpers/ssr.mjs'

const TOAST = 'design-system/components/TbToast.vue', BUTTON = 'design-system/components/TbButton.vue'
const read = (path) => readFileSync(new URL('../src/' + path, import.meta.url), 'utf8')
let TbButton
before(async () => {
  await startSsr()
  // 비활성(aria-disabled) 처리까지 보려고 진짜 TbButton을 그린다
  const sfc = (await load(BUTTON)).default, source = read(BUTTON)
  TbButton = { ...sfc, ssrRender: undefined, setup: (own, context) => ({ ...sfc.setup(own, context) }), render: compile(source.slice(source.indexOf('<template>') + 10, source.lastIndexOf('</template>'))), components: { RouterLink: { render: () => null }, AppIcon: { render: () => null } } }
})
after(stopSsr)
let view = null
const leave = () => { view?.app.unmount(); view = null; mock.timers.reset() }
afterEach(() => { leave(); delete globalThis.document })

const NOW = Date.parse('2026-12-18T10:00:00Z')
/** 토스트를 그린다. seen은 알린 일의 순서, set은 부모처럼 속성을 바꾼다. */
async function show(props = {}) {
  await load(TOAST)
  const heard = {}, seen = []
  globalThis.document = { body: {}, activeElement: null, addEventListener(type, run) { heard[type] = run }, removeEventListener(type) { delete heard[type] } }
  document.activeElement = document.body
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: NOW })
  view = await drawn(TOAST, { open: true, message: '저장했어요.', action: { label: '되돌리기' }, ...props, onAction: () => seen.push('action'), onClose: () => seen.push('close'), onLostFocus: () => seen.push('lost-focus') }, { TbButton })
  await nextTick()
  const own = view.app._instance
  return {
    seen, heard, root: view.find('div')[0], button: () => view.find('button')[0], focusAction: () => own.exposed.focusAction(),
    set: async (next) => { Object.assign(own.props, next); await nextTick() },
    wait: (ms) => mock.timers.tick(ms),
  }
}

test('the status region exists while closed and is empty: 낭독 영역은 늘 있고 단추는 그 밖에 있다', async () => {
  const closed = await render(TOAST, { open: false, message: '저장했어요.', action: { label: '되돌리기' } })
  assert.match(closed, /<p[^>]*role="status"[^>]*><\/p>/); assert.doesNotMatch(closed, /<button|저장했어요|data-open/)
  const open = await render(TOAST, { open: true, message: '저장했어요.', action: { label: '되돌리기' } })
  assert.match(open, /<p[^>]*role="status"[^>]*>저장했어요\.<\/p>/)
  assert.match(open.slice(open.indexOf('</p>')), /<button[\s\S]*되돌리기/)
  assert.doesNotMatch(await render(TOAST, { open: true, message: '저장했어요.' }), /<button/)
})

test('closes after duration, default 6000 and 5000 when given', async () => {
  for (const [props, ms] of [[{}, 6000], [{ duration: 5000 }, 5000]]) {
    const s = await show(props)
    s.wait(ms - 1); assert.deepEqual(s.seen, [])
    s.wait(1); assert.deepEqual(s.seen, ['close'])
    leave()
  }
})

test('hover and focus pause the timer and the rest continues: 둘 다 떠나야 남은 시간이 간다', async () => {
  const s = await show({ duration: 5000 })
  s.wait(3000); s.root.on.pointerenter(); s.wait(20000); assert.deepEqual(s.seen, [])
  s.root.on.focusin(); s.root.on.pointerleave(); s.wait(20000); assert.deepEqual(s.seen, [])
  s.root.on.focusout(); s.wait(1999); assert.deepEqual(s.seen, [])
  s.wait(1); assert.deepEqual(s.seen, ['close'])
})

test('until closes even while paused', async () => {
  const s = await show({ duration: 5000, until: NOW + 55000 })
  s.root.on.pointerenter(); s.wait(54999); assert.deepEqual(s.seen, [])
  s.wait(1); assert.deepEqual(s.seen, ['close'])
})

test('until is checked again when the page becomes visible: 타이머가 늦어진 사이 지난 시각도 본다', async () => {
  const s = await show({ until: NOW + 55000 })
  s.root.on.focusin(); s.heard.visibilitychange(); assert.deepEqual(s.seen, [])
  // 기기가 잠든 동안에는 타이머가 오지 않는다. 시계만 옮겨 흉내 낸다
  const fake = Date.now
  Date.now = () => NOW + 60000
  try { s.heard.visibilitychange() } finally { Date.now = fake }
  assert.deepEqual(s.seen, ['close'])
})

test('hold stops both timers and releasing it continues', async () => {
  const s = await show({ duration: 5000, until: NOW + 55000 })
  s.wait(3000); await s.set({ hold: true })
  s.wait(40000); assert.deepEqual(s.seen, [])
  await s.set({ hold: false }); s.wait(1999); assert.deepEqual(s.seen, [])
  s.wait(1); assert.deepEqual(s.seen, ['close'])
  await s.set({ hold: true }); s.wait(60000); assert.deepEqual(s.seen, ['close'])
  await s.set({ hold: false }); assert.deepEqual(s.seen, ['close', 'close'], '정한 시각이 지났으면 풀리는 대로 닫는다')
})

test('Esc closes only from inside', async () => {
  const s = await show()
  assert.equal(s.heard.keydown, undefined, '문서 전체의 키는 듣지 않는다')
  let prevented = 0
  const key = (name) => s.root.on.keydown({ key: name, preventDefault: () => { prevented += 1 } })
  key('Enter'); assert.deepEqual([s.seen, prevented], [[], 0])
  key('Escape'); assert.deepEqual([s.seen, prevented], [['close'], 1])
  await s.set({ hold: true }); key('Escape'); assert.deepEqual(s.seen, ['close', 'close'], 'hold는 시간으로 닫는 것만 막는다. Esc는 알리고 닫을지는 화면이 정한다')
})

test('closing with focus inside emits lost-focus once', async () => {
  const s = await show()
  assert.equal(s.focusAction(), true); assert.equal(document.activeElement, s.button())
  await s.set({ open: false }); assert.deepEqual(s.seen, ['lost-focus']); assert.equal(s.button(), undefined)
  assert.equal(s.focusAction(), false)
  // 사라진 단추가 focusout을 내지 않아도 다음 토스트의 시간은 간다
  s.root.on.focusin()
  await s.set({ open: true, duration: 5000 }); s.wait(6000)
  await s.set({ open: false }); await s.set({ open: true }); s.wait(5000); assert.deepEqual(s.seen, ['lost-focus', 'close'])
  await s.set({ open: false }); assert.deepEqual(s.seen, ['lost-focus', 'close'], '포커스가 밖에 있었으면 알리지 않는다')
})

test('a disabled action keeps focus and does not emit', async () => {
  const s = await show()
  s.focusAction(); const before = s.button()
  await s.set({ action: { label: '되돌리기', disabled: true } })
  assert.equal(s.button(), before); assert.equal(s.button()['aria-disabled'], 'true'); assert.equal(document.activeElement, before)
  s.button().on.click({ preventDefault() {} }); assert.deepEqual(s.seen, [])
  await s.set({ action: { label: '되돌리기' } }); s.button().on.click({}); assert.deepEqual(s.seen, ['action'])
})

test('a new message while open restarts the timer', async () => {
  const s = await show({ duration: 5000 })
  s.wait(4000); await s.set({ message: '다른 기록을 저장했어요.' })
  s.wait(4999); assert.deepEqual(s.seen, []); s.wait(1); assert.deepEqual(s.seen, ['close'])
})

test('unmounting leaves no timer or listener', async () => {
  const s = await show({ until: NOW + 55000 })
  view.app.unmount(); view = null
  s.wait(60000); assert.deepEqual(s.seen, []); assert.deepEqual(Object.keys(s.heard), [])
})

test('styles use tokens only: hex 없음, px은 1·2만, --z-toast, 600px 분기', () => {
  const css = parse(read(TOAST)).descriptor.styles.map((s) => s.content).join('\n')
  assert.doesNotMatch(css, /#[0-9a-fA-F]{3,8}\b/)
  const px = [...css.replace(/@media[^{]*/g, '').matchAll(/([\d.]+)px/g)].map((m) => m[1])
  assert.deepEqual(px.filter((n) => !['0', '1', '2'].includes(n)), [])
  assert.match(css, /z-index:\s*var\(--z-toast\)/); assert.match(css, /@media \(min-width: 600px\)/)
  assert.match(css, /bottom:\s*calc\(var\(--tabbar-h\) \+ env\(safe-area-inset-bottom\) \+ var\(--sp-8\)\)/)
  assert.match(css, /pointer-events:\s*none/); assert.doesNotMatch(css, /display:\s*none|\binset\s*:/)
  assert.match(css, /background:\s*var\(--c-ink\)/); assert.match(css, /var\(--c-surface-raised\)/); assert.match(css, /var\(--c-line-strong\)/)
  assert.match(css, /var\(--dur-enter\) var\(--ease-standard\)/)
  assert.match(read(TOAST), /<script setup>\n\/\/ /, '한 줄 한국어 머리 주석')
  // 전역 p 규칙(styles.css)의 본문색은 잉크 바탕에서 읽히지 않는다
  assert.match(css, /\.tb-toast-message \{[^}]*color:\s*inherit;[^}]*font-size:\s*inherit;[^}]*line-height:\s*inherit;/)
})

test('600 미만 대화방에서는 입력 줄 위에 뜨고, 높이는 토큰으로만 정한다', () => {
  const css = parse(read(TOAST)).descriptor.styles[0].content
  const narrow = css.match(/@media \(max-width: 599\.98px\) \{\s*\.chat-shell ~ \.tb-toast \{ bottom: (calc\([^;]+\)); \}\s*\}/)
  assert.ok(narrow, '대화방 규칙')
  assert.match(narrow[1], /var\(--tabbar-h\) \+ env\(safe-area-inset-bottom\)/)
  assert.doesNotMatch(narrow[1], /\dpx/)
  // 알림이 본문 뒤의 형제일 때만 걸리는 선택자다
  const shell = readFileSync(new URL('../src/App.vue', import.meta.url), 'utf8')
  assert.match(shell, /<\/main>[\s\S]*<TbToast ref="undoToast"/)
  assert.match(shell, /<main id="main-content"[^>]*'chat-shell': isChat/)
})
