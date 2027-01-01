// 공통 겹침 컴포넌트(TbBottomSheet·TbDialog)와 함수형 확인 tbConfirm·TbConfirmHost의 역할·첫 포커스·닫기 규칙·높이 대체를 검사한다(COMPONENT_SPECIFICATION 6-2·6-4).
// 한계: 가짜 DOM이 없어 닫기·확인·끌기 처리는 setupState의 핸들러를 직접 부르고, 경로 이동 감시와 실제 포커스 이동은 소스 검사와 브라우저 확인으로 본다.
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parse } from '@vue/compiler-sfc'
import { startSsr, stopSsr, load, render, mount } from './helpers/ssr.mjs'

const read = path => readFileSync(new URL('../src/' + path, import.meta.url), 'utf8')
const style = name => parse(read('design-system/components/' + name)).descriptor.styles.map(s => s.content).join('\n')
// data-initial-focus를 단 요소들의 보이는 글자(태그·주석을 뺀 것). 같은 태그 안만 보므로 다른 버튼의 라벨이 섞이지 않는다
const initialFocusLabels = h => [...h.matchAll(/<(\w+)\b[^>]*\sdata-initial-focus\b[^>]*>([\s\S]*?)<\/\1>/g)].map(m => m[2].replace(/<[^>]*>/g, '').trim())
before(startSsr)
after(stopSsr)

// ── 브리프 검사 ──

test('TbDialog destructive: alertdialog, 처음 포커스 취소', async () => {
  const h = await render('design-system/components/TbDialog.vue', { open: true, title: '삭제할까요?', confirmLabel: '삭제', tone: 'destructive' })
  // 브리프 정규식의 둘째 갈래(>취소<…data-initial-focus)는 표시가 실행 버튼에 있어도 맞아서 뺐다. 표시는 하나뿐이고 그 요소의 라벨이 취소여야 한다
  assert.match(h, /role="alertdialog"/); assert.match(h, /aria-modal="true"/); assert.deepEqual(initialFocusLabels(h), ['취소'])
  assert.match(h, /<button[^>]*data-variant="secondary"[^>]*data-initial-focus/)
  assert.match(read('design-system/components/TbDialog.vue'), /useOverlayFocus\(/)
})
test('TbBottomSheet: dialog 역할, 높이는 --vh 대체와 @supports dvh', async () => {
  const h = await render('design-system/components/TbBottomSheet.vue', { open: true, title: '만들기' }); assert.match(h, /role="dialog"[^>]*aria-modal="true"/)
  const css = style('TbBottomSheet.vue'); assert.match(css, /calc\(var\(--vh,\s*1vh\)\s*\*\s*50\)/); assert.match(css, /@supports\s*\(height:\s*100dvh\)/); assert.match(css, /z-index:\s*var\(--z-sheet\)/)
})
test('tbConfirm은 확인 true, 취소 false로 끝나고 상태를 비운다', async () => {
  const { tbConfirm, confirmState } = await load('design-system/components/tbConfirm.js')
  const p = tbConfirm({ title: 'a', confirmLabel: '확인' }); assert.equal(confirmState.open, true); confirmState.resolve(true); assert.equal(await p, true); assert.equal(confirmState.open, false)
  const q = tbConfirm({ title: 'b', confirmLabel: '확인' }); confirmState.resolve(false); assert.equal(await q, false)
})
// 브리프는 App.vue였지만 관리자 화면(AdminApp)도 확인을 써야 해서 셸 선택기 RootApp.vue에 한 번 둔다
test('RootApp.vue에 TbConfirmHost가 한 번(App.vue·AdminApp.vue에는 없음)', () => {
  assert.equal((read('RootApp.vue').match(/<TbConfirmHost/g) || []).length, 1)
  for (const file of ['App.vue', 'AdminApp.vue']) assert.equal((read(file).match(/TbConfirmHost/g) || []).length, 0, file)
})

// ── 브리프 밖 동작 검사 ──

// 가짜 스크림 이벤트. target과 currentTarget이 같으면 스크림 자체를 누른 것이다
const scrim = () => { const el = {}; return { target: el, currentTarget: el } }
const inside = () => ({ target: {}, currentTarget: {} })

test('TbDialog: 설명은 aria-describedby로 잇고, 없으면 달지 않는다. 기본 tone은 dialog이고 처음 포커스는 실행 버튼이다(명세 6-2)', async () => {
  const h = await render('design-system/components/TbDialog.vue', { open: true, title: '보낼까요?', description: '받는 사람에게 바로 보여요.', confirmLabel: '보내기' })
  assert.match(h, /role="dialog"/); assert.doesNotMatch(h, /alertdialog/)
  const desc = h.match(/aria-describedby="([^"]+)"/)?.[1]
  assert.ok(desc); assert.match(h, new RegExp(`<p[^>]*id="${desc}"[^>]*>받는 사람에게 바로 보여요\\.</p>`))
  const label = h.match(/aria-labelledby="([^"]+)"/)?.[1]
  assert.match(h, new RegExp(`id="${label}"[^>]*>보낼까요\\?<`))
  assert.deepEqual(initialFocusLabels(h), ['보내기']); assert.equal((h.match(/data-initial-focus/g) || []).length, 1)
  const plain = await render('design-system/components/TbDialog.vue', { open: true, title: '삭제할까요?', confirmLabel: '삭제', tone: 'destructive' })
  assert.doesNotMatch(plain, /aria-describedby/)
  assert.match(plain, /data-variant="destructive"[^>]*>(?:<[^>]*>)*삭제/)
})
test('TbDialog: 닫혀 있으면 아무것도 그리지 않는다', async () => {
  assert.doesNotMatch(await render('design-system/components/TbDialog.vue', { open: false, title: 't', confirmLabel: '확인' }), /role="(?:alert)?dialog"/)
})
test('TbDialog: confirmLabel은 필수, cancelLabel 기본값은 사전(tr)에서 온다', async () => {
  const src = read('design-system/components/TbDialog.vue')
  assert.match(src, /confirmLabel:\s*\{\s*type:\s*String,\s*required:\s*true\s*\}/)
  assert.doesNotMatch(src, /default:\s*'취소'/); assert.match(src, /tr\('취소'\)/)
  const { setBodyLocale } = await load('store/locale.js')
  setBodyLocale('en')
  try { assert.match(await render('design-system/components/TbDialog.vue', { open: true, title: 't', confirmLabel: 'Delete' }), />(?:<[^>]*>)*Cancel</) } finally { setBodyLocale('ko') }
  assert.match(await render('design-system/components/TbDialog.vue', { open: true, title: 't', confirmLabel: '삭제', cancelLabel: '그대로 두기' }), /그대로 두기/)
})
test('TbDialog: 확인·취소·Esc는 알리기만 하고 스스로 닫지 않는다. 스크림은 기본 tone만 취소, 파괴적이면 무시', async () => {
  const src = read('design-system/components/TbDialog.vue')
  assert.match(src, /useOverlayFocus\(.*\{\s*onClose:\s*cancel\s*\}\)/) // Esc·Android 뒤로 가기 = 취소
  for (const tone of ['default', 'destructive']) {
    const events = []
    const { vm } = await mount('design-system/components/TbDialog.vue', { open: true, title: 't', confirmLabel: '확인', tone, onConfirm: () => events.push('confirm'), onCancel: () => events.push('cancel') })
    vm.confirm(); vm.cancel()
    vm.pressScrim(inside()); vm.clickScrim(inside()) // 카드 안을 누르면 아무 일 없음
    vm.pressScrim(scrim()); vm.clickScrim(scrim())
    assert.deepEqual(events, tone === 'default' ? ['confirm', 'cancel', 'cancel'] : ['confirm', 'cancel'], tone)
  }
})
test('TbDialog: z는 --z-modal, 폭·모서리·스크림은 토큰, 동작 줄이기를 따른다', () => {
  const css = style('TbDialog.vue')
  assert.match(css, /z-index:\s*var\(--z-modal\)/); assert.match(css, /var\(--c-scrim\)/); assert.match(css, /var\(--r-16\)/)
  assert.match(css, /prefers-reduced-motion:\s*reduce/); assert.match(css, /data-reduce-motion="on"/)
})

test('TbBottomSheet: 제목이 첫 포커스(tabindex=-1)이고 손잡이는 장식이다', async () => {
  const h = await render('design-system/components/TbBottomSheet.vue', { open: true, title: '만들기' })
  const label = h.match(/aria-labelledby="([^"]+)"/)?.[1]
  assert.match(h, new RegExp(`<h2[^>]*id="${label}"[^>]*>만들기</h2>`))
  assert.match(h, /<h2[^>]*tabindex="-1"[^>]*data-initial-focus|<h2[^>]*data-initial-focus[^>]*tabindex="-1"/)
  assert.match(h, /class="tb-sheet-handle"[^>]*aria-hidden="true"/)
  assert.doesNotMatch(await render('design-system/components/TbBottomSheet.vue', { open: false, title: '만들기' }), /role="dialog"|tb-sheet-scrim/)
})
test('TbBottomSheet: dismissible이면 닫기 버튼·스크림·Esc가 close, 아니면 닫기 버튼이 없고 셋 다 무시', async () => {
  assert.match(read('design-system/components/TbBottomSheet.vue'), /useOverlayFocus\(.*\{\s*onClose:\s*dismiss\s*\}\)/) // Esc·뒤로 가기도 같은 길
  for (const dismissible of [true, false]) {
    const closes = []
    const props = { open: true, title: '필터', dismissible, onClose: () => closes.push(1) }
    const h = await render('design-system/components/TbBottomSheet.vue', props)
    if (dismissible) assert.match(h, /aria-label="닫기"/); else assert.doesNotMatch(h, /aria-label="닫기"|>닫기</)
    const { vm } = await mount('design-system/components/TbBottomSheet.vue', props)
    vm.dismiss()
    vm.pressScrim(inside()); vm.clickScrim(inside())
    vm.pressScrim(scrim()); vm.clickScrim(scrim())
    assert.equal(closes.length, dismissible ? 2 : 0, String(dismissible))
  }
})
test('TbBottomSheet: "크게 보기"·"작게 보기" 버튼으로 높이 단계를 바꾼다. 단계가 하나면 버튼이 없다', async () => {
  const h = await render('design-system/components/TbBottomSheet.vue', { open: true, title: 't' })
  assert.match(h, /data-detent="medium"/); assert.match(h, />(?:<[^>]*>)*크게 보기/)
  const { vm } = await mount('design-system/components/TbBottomSheet.vue', { open: true, title: 't' })
  vm.toggleDetent(); assert.equal(vm.detent, 'large'); vm.toggleDetent(); assert.equal(vm.detent, 'medium')
  const big = await render('design-system/components/TbBottomSheet.vue', { open: true, title: 't', initial: 'large' })
  assert.match(big, /data-detent="large"/); assert.match(big, />(?:<[^>]*>)*작게 보기/)
  const one = await render('design-system/components/TbBottomSheet.vue', { open: true, title: 't', detents: ['large'], initial: 'medium' })
  assert.match(one, /data-detent="large"/); assert.doesNotMatch(one, /크게 보기|작게 보기/)
})

// ── 끌어 닫기(DEC-316). 포인터 이벤트는 흉내이고 실제 손가락 끌기는 기기에서 본다 ──
const SHEET = 'design-system/components/TbBottomSheet.vue'
/** 시트를 열고 손잡이·상자를 넣은 뒤, y만큼 끄는 도구를 준다. 부모는 open을 그대로 둔다. */
async function grabbed({ height = 400, shown = true, ...props } = {}) {
  const closes = [], captured = []
  const { vm } = await mount(SHEET, { open: true, title: 't', onClose: () => closes.push(1), ...props })
  vm.box = { offsetHeight: height }; vm.handle = props.dismissible === false ? null : { getClientRects: () => (shown ? [1] : []) }
  const at = (clientY, over = {}) => ({ clientY, pointerId: 1, isPrimary: true, button: 0, target: { closest: () => null }, currentTarget: { setPointerCapture: (id) => captured.push(id) }, ...over })
  return { vm, closes, captured, at, down: (y = 100, over) => vm.startDrag(at(y, over)), move: (y, over) => vm.moveDrag(at(y, over)), up: (y, over) => vm.endDrag(at(y, over)) }
}
test('a drag closes past a quarter of the sheet or 80px, and returns otherwise', async () => {
  const { closesSheet } = await load('utils/sheetDrag.mjs')
  assert.deepEqual([[80, 400], [81, 400], [50, 200], [51, 200], [0, 0]].map(([d, h]) => closesSheet(d, h)), [false, true, false, true, false])
  for (const [y, height, count] of [[180, 400, 0], [181, 400, 1], [150, 200, 0], [151, 200, 1]]) {
    const s = await grabbed({ height })
    s.down(); assert.deepEqual(s.captured, [1]); s.move(120); assert.equal(s.vm.drag, 20)
    const done = s.up(y); assert.equal(s.closes.length, count, `${y - 100}/${height}`)
    if (count) assert.equal(s.vm.drag, y - 100, '닫히는 움직임은 놓은 자리에서 이어진다')
    await done; assert.equal(s.vm.drag, 0)
    s.move(300); assert.equal(s.vm.drag, 0, '놓은 뒤에는 따라가지 않는다')
  }
  const src = read(SHEET)
  for (const part of ['tb-sheet-handle', 'tb-sheet-head']) assert.match(src, new RegExp(`class="${part}"[^>]*@pointerdown="startDrag" @pointermove="moveDrag" @pointerup="endDrag" @pointercancel="cancelDrag"`))
  assert.match(style('TbBottomSheet.vue'), /\.tb-sheet-handle,\s*\.tb-sheet-head\s*\{\s*touch-action:\s*none;?\s*\}/)
})
test('an upward drag does not move the sheet', async () => {
  const s = await grabbed(); s.down(); s.move(20); assert.equal(s.vm.drag, 0); await s.up(20); assert.equal(s.closes.length, 0)
})
test('a press that starts on a head button is not a drag', async () => {
  const s = await grabbed()
  for (const over of [{ target: { closest: (tag) => (tag === 'button' ? {} : null) } }, { isPrimary: false }, { button: 2 }]) {
    s.down(100, over); s.move(300); assert.equal(s.vm.drag, 0); await s.up(300); assert.equal(s.closes.length, 0)
  }
  // 끄는 중에 닿은 다른 손가락은 자리를 바꾸지 않는다
  s.down(); s.move(300, { pointerId: 2 }); await s.up(300, { pointerId: 2 }); assert.equal(s.vm.drag, 0); assert.equal(s.closes.length, 0)
})
test('pointercancel returns the sheet', async () => {
  const s = await grabbed(); s.down(); s.move(300); s.vm.cancelDrag(); assert.equal(s.vm.drag, 0); await s.up(300); assert.equal(s.closes.length, 0)
})
test('the sheet returns when the owner keeps it open', async () => {
  const s = await grabbed(); s.down(); await s.up(300); assert.equal(s.closes.length, 1); assert.equal(s.vm.drag, 0)
})
test('a sheet that cannot be dismissed has no handle and no drag', async () => {
  assert.doesNotMatch(await render(SHEET, { open: true, title: 't', dismissible: false }), /tb-sheet-handle/)
  const s = await grabbed({ dismissible: false }); s.down(); s.move(300); assert.equal(s.vm.drag, 0); await s.up(300); assert.equal(s.closes.length, 0); assert.deepEqual(s.captured, [])
})
test('at 600px and wider there is no drag', async () => {
  const s = await grabbed({ shown: false }); s.down(); s.move(300); assert.equal(s.vm.drag, 0); await s.up(300); assert.equal(s.closes.length, 0)
  assert.match(style('TbBottomSheet.vue'), /@media \(min-width: 600px\)[\s\S]*\.tb-sheet-handle,\s*\.tb-sheet-resize\s*\{\s*display:\s*none/, '손잡이가 보이는지로 가린다')
})
test('a leaving sheet takes no pointer events and slides for --dur-exit', () => {
  const src = read(SHEET), css = style('TbBottomSheet.vue'), leave = css.slice(css.indexOf('.tb-sheet-leave-active {'))
  assert.match(src, /<Teleport to="body">\s*<Transition name="tb-sheet">\s*<div v-if="open" class="tb-sheet-scrim"/)
  // Vue는 뿌리(바탕)의 움직임이 끝날 때 지운다. 여는 keyframes가 남아 있으면 그 길이만큼 늦는다
  assert.match(leave, /\.tb-sheet-leave-active\s*\{[^}]*animation:\s*none;[^}]*transition:\s*background-color var\(--dur-exit\) var\(--ease-exit\);[^}]*pointer-events:\s*none/)
  assert.match(leave, /\.tb-sheet-leave-active \.tb-sheet\s*\{[^}]*animation:\s*none;[^}]*transition:\s*transform var\(--dur-exit\) var\(--ease-exit\), opacity var\(--dur-exit\) var\(--ease-exit\)/)
  assert.match(leave, /\.tb-sheet-leave-to\s*\{\s*background-color:\s*transparent/); assert.match(leave, /\.tb-sheet-leave-to \.tb-sheet\s*\{\s*transform:\s*translateY\(100%\)/)
  const fades = [...leave.matchAll(/\.tb-sheet-leave-to \.tb-sheet\s*\{\s*transform:\s*none;\s*opacity:\s*0;?\s*\}/g)]
  assert.equal(fades.length, 3, '600 이상과 동작 줄이기(운영체제·앱)는 옅어지기만 한다')
  assert.ok(css.indexOf('.tb-sheet[data-drag]') < css.indexOf('.tb-sheet-leave-active {'), '닫힘 규칙이 끌기 규칙을 덮는다')
})
test('TbBottomSheet CSS: 600 미만은 아래 시트(medium 50·large 92), 600 이상은 가운데 대화상자, 동작 줄이기를 따른다', () => {
  const css = style('TbBottomSheet.vue')
  assert.match(css, /calc\(var\(--vh,\s*1vh\)\s*\*\s*92\)/); assert.match(css, /100dvh/)
  assert.match(css, /@media\s*\(min-width:\s*600px\)/)
  assert.match(css, /var\(--c-scrim\)/); assert.match(css, /var\(--r-16\)/); assert.match(css, /safe-area-inset-bottom/)
  assert.match(css, /prefers-reduced-motion:\s*reduce/); assert.match(css, /data-reduce-motion="on"/)
})

test('tbConfirm: 열린 채 두 번째를 부르면 첫째는 false로 끝나고 둘째가 열린다', async () => {
  const { tbConfirm, confirmState } = await load('design-system/components/tbConfirm.js')
  const first = tbConfirm({ title: '하나', confirmLabel: '확인' })
  const firstResolve = confirmState.resolve
  const second = tbConfirm({ title: '둘', confirmLabel: '확인', tone: 'destructive' })
  assert.equal(await first, false)
  assert.equal(confirmState.open, true); assert.equal(confirmState.opts.title, '둘'); assert.equal(confirmState.opts.tone, 'destructive')
  firstResolve(true) // 끝난 첫째의 resolve를 늦게 불러도 둘째에 영향이 없다
  assert.equal(confirmState.open, true)
  confirmState.resolve(true); assert.equal(await second, true)
  assert.deepEqual({ ...confirmState }, { open: false, opts: null, resolve: null })
})
test('tbConfirm: resolve는 한 번만 듣고, true가 아닌 값은 false다', async () => {
  const { tbConfirm, confirmState } = await load('design-system/components/tbConfirm.js')
  const p = tbConfirm({ title: 'a', confirmLabel: '확인' })
  const resolve = confirmState.resolve
  resolve(undefined); resolve(true)
  assert.equal(await p, false)
  assert.deepEqual({ ...confirmState }, { open: false, opts: null, resolve: null })
})
test('TbConfirmHost: confirmState를 TbDialog로 그리고 확인 true·취소(Esc, 기본 tone의 스크림 포함) false, 경로가 바뀌면 false', async () => {
  const src = read('design-system/components/TbConfirmHost.vue')
  assert.match(src, /@confirm="[^"]*resolve\?\.\(true\)/); assert.match(src, /@cancel="[^"]*resolve\?\.\(false\)/)
  // 열린 확인은 앞 화면의 일을 묻는 것이라 경로(path)가 바뀌면 false로 닫는다. 쿼리만 바뀌면 그대로 둔다
  assert.match(src, /watch\(\s*\(\)\s*=>\s*route\.path/)
  const { tbConfirm, confirmState } = await load('design-system/components/tbConfirm.js')
  const p = tbConfirm({ title: "'아침 운동' 루틴을 삭제할까요?", description: '지난 기록 42개도 함께 지워져요.', confirmLabel: '루틴 삭제', tone: 'destructive' })
  const h = await render('design-system/components/TbConfirmHost.vue')
  assert.match(h, /role="alertdialog"/); assert.match(h, /루틴 삭제/); assert.match(h, /지난 기록 42개도 함께 지워져요\./)
  confirmState.resolve(false); assert.equal(await p, false)
  assert.doesNotMatch(await render('design-system/components/TbConfirmHost.vue'), /role="(?:alert)?dialog"/)
})
test('RootApp.vue·RootAdmin.vue: TbConfirmHost는 셸 선택 바깥에 둔다', () => {
  for (const [file, shell, path] of [['RootApp.vue', /<App \/>\s*(?:<!--[^>]*-->\s*)?<TbConfirmHost \/>\s*<\/template>/, './'], ['admin/RootAdmin.vue', /<AdminApp v-else \/>\s*<TbConfirmHost \/>\s*<\/template>/, '../']]) {
    const root = read(file)
    assert.match(root, shell, file)
    assert.ok(root.includes(`import TbConfirmHost from '${path}design-system/components/TbConfirmHost.vue'`), file)
  }
})
// 실제 RootApp·RootAdmin과 실제 경로표를 SSR로 그린다. 관리자(meta.admin)·셸 밖(bare)·사용자 화면 모두에서 열린 확인이 그려진다
test('RootApp SSR: 관리자·bare·사용자 화면 모두 확인 대화상자를 그린다', async () => {
  const { createSSRApp } = await import('vue')
  const { renderToString } = await import('vue/server-renderer')
  const { createRouter, createMemoryHistory } = await import('vue-router')
  const { routes } = await load('router/index.js')
  const { adminRoutes } = await load('admin/router.js')
  const RootApp = (await load('RootApp.vue')).default
  const RootAdmin = (await load('admin/RootAdmin.vue')).default
  const { tbConfirm, confirmState } = await load('design-system/components/tbConfirm.js')
  for (const [url, admin, bare, Root, table] of [['/admin/content', true, undefined, RootAdmin, adminRoutes], ['/legal', undefined, true, RootApp, routes], ['/', undefined, undefined, RootApp, routes]]) {
    const router = createRouter({ history: createMemoryHistory(), routes: table })
    await router.push(url); await router.isReady()
    assert.equal(router.currentRoute.value.meta.admin, admin, url); assert.equal(router.currentRoute.value.meta.bare, bare, url)
    const p = tbConfirm({ title: `확인 ${url}`, confirmLabel: '실행' })
    const ctx = {}
    const h = (await renderToString(createSSRApp(Root).use(router), ctx)) + (ctx.teleports?.body ?? '')
    assert.match(h, /role="dialog"/, url); assert.ok(h.includes(`확인 ${url}`), url)
    confirmState.resolve(false); assert.equal(await p, false)
  }
})
// 가짜 DOM이 없어, 아무것도 그리지 않는 렌더러로 호스트를 붙였다 뗀다. 확인을 연 뒤 다시 그리기 전에(같은 틱) 떼므로 TbDialog·document가 필요 없다
async function hostRenderer() {
  const { createRenderer, ssrContextKey } = await import('vue')
  const { createRouter, createMemoryHistory } = await import('vue-router')
  const node = () => ({})
  const { createApp } = createRenderer({ insert() {}, remove() {}, createElement: node, createText: node, createComment: node, setText() {}, setElementText() {}, parentNode: () => null, nextSibling: () => null, patchProp() {}, querySelector: () => null })
  const Host = (await load('design-system/components/TbConfirmHost.vue')).default
  return () => {
    const app = createApp(Host).use(createRouter({ history: createMemoryHistory(), routes: [{ path: '/', component: { render: () => null } }] }))
    app.config.warnHandler = () => {} // SSR로 불러온 SFC에는 클라이언트 render가 없다는 경고뿐이다
    app.provide(ssrContextKey, {}) // SSR로 컴파일한 setup이 모듈 기록용으로 SSR 문맥을 읽는다
    app.mount({})
    return app
  }
}
// 회귀하면 Promise가 매달려 멈추므로 시간 제한을 둔다
test('TbConfirmHost: 마지막 호스트가 떨어지면 열린 확인은 false로 끝나고 상태를 비운다. 다른 호스트가 남아 있으면 그대로 둔다', { timeout: 5000 }, async () => {
  const mountHost = await hostRenderer()
  const { tbConfirm, confirmState } = await load('design-system/components/tbConfirm.js')
  const a = mountHost()
  const p = tbConfirm({ title: 'a', confirmLabel: '확인' })
  a.unmount()
  assert.equal(await p, false); assert.deepEqual({ ...confirmState }, { open: false, opts: null, resolve: null })
  // 새 호스트가 먼저 붙고 옛 호스트가 떨어지면(다시 그리기) 새 호스트가 이어 그린다
  const old = mountHost(), next = mountHost()
  const q = tbConfirm({ title: 'b', confirmLabel: '확인' })
  old.unmount()
  assert.equal(confirmState.open, true); assert.equal(confirmState.opts.title, 'b')
  next.unmount()
  assert.equal(await q, false); assert.equal(confirmState.open, false)
  assert.match(read('design-system/components/TbConfirmHost.vue'), /onBeforeUnmount\(release\)/)
})

// `.tb-sheet-title:focus`만 쓰면 styles.css의 `[tabindex]:focus-visible`과 우선순위가 같아 뒤에 온 쪽이 이겨, 키보드로 열 때 링이 그려진다
test('TbBottomSheet: 첫 포커스인 제목에는 키보드로 열어도 링이 없다', () => {
  assert.match(style('TbBottomSheet.vue'), /\.tb-sheet \.tb-sheet-title:focus\s*\{\s*outline:\s*none;?\s*\}/)
})
