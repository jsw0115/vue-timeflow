// 공통 겹침 컴포넌트(TbBottomSheet·TbDialog)와 함수형 확인 tbConfirm·TbConfirmHost의 역할·첫 포커스·닫기 규칙·높이 대체를 검사한다(COMPONENT_SPECIFICATION 6-2·6-4).
// 한계: 가짜 DOM이 없어 닫기·확인 처리는 setupState의 핸들러를 직접 부르고, 경로 이동 감시와 실제 포커스 이동은 소스 검사와 브라우저 확인으로 본다.
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parse } from '@vue/compiler-sfc'
import { startSsr, stopSsr, load, render, mount } from './helpers/ssr.mjs'

const read = path => readFileSync(new URL('../src/' + path, import.meta.url), 'utf8')
const style = name => parse(read('design-system/components/' + name)).descriptor.styles.map(s => s.content).join('\n')
before(startSsr)
after(stopSsr)

// ── 브리프 검사 ──

test('TbDialog destructive: alertdialog, 처음 포커스 취소', async () => {
  const h = await render('design-system/components/TbDialog.vue', { open: true, title: '삭제할까요?', confirmLabel: '삭제', tone: 'destructive' })
  // TbButton은 라벨을 <span>·조각 주석 안에 그리므로 속성과 라벨 사이의 태그·주석은 건너뛴다(브리프 정규식은 라벨이 바로 붙는 경우만 맞았다)
  assert.match(h, /role="alertdialog"/); assert.match(h, /aria-modal="true"/); assert.match(h, /data-initial-focus[^>]*>(?:<[^>]*>)*취소|>취소<[\s\S]*data-initial-focus/)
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
test('App.vue에 TbConfirmHost가 한 번', () => assert.equal((read('App.vue').match(/<TbConfirmHost/g) || []).length, 1))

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
  assert.match(h, /data-initial-focus[^>]*>(?:<[^>]*>)*보내기/); assert.equal((h.match(/data-initial-focus/g) || []).length, 1)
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
  assert.doesNotMatch(await render('design-system/components/TbBottomSheet.vue', { open: false, title: '만들기' }), /role="dialog"/)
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
test('TbBottomSheet: 끌기 없이 "크게 보기"·"작게 보기" 버튼으로 높이 단계를 바꾼다. 단계가 하나면 버튼이 없다', async () => {
  const h = await render('design-system/components/TbBottomSheet.vue', { open: true, title: 't' })
  assert.match(h, /data-detent="medium"/); assert.match(h, />(?:<[^>]*>)*크게 보기/)
  const { vm } = await mount('design-system/components/TbBottomSheet.vue', { open: true, title: 't' })
  vm.toggleDetent(); assert.equal(vm.detent, 'large'); vm.toggleDetent(); assert.equal(vm.detent, 'medium')
  const big = await render('design-system/components/TbBottomSheet.vue', { open: true, title: 't', initial: 'large' })
  assert.match(big, /data-detent="large"/); assert.match(big, />(?:<[^>]*>)*작게 보기/)
  const one = await render('design-system/components/TbBottomSheet.vue', { open: true, title: 't', detents: ['large'], initial: 'medium' })
  assert.match(one, /data-detent="large"/); assert.doesNotMatch(one, /크게 보기|작게 보기/)
  assert.doesNotMatch(read('design-system/components/TbBottomSheet.vue'), /pointermove|touchmove|@drag/)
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
test('TbConfirmHost: confirmState를 TbDialog로 그리고 확인 true·취소(Esc·스크림 포함) false, 경로가 바뀌면 false', async () => {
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
test('App.vue: TbConfirmHost는 셸 밖(로그인 등 bare 화면 포함) 마지막에 한 번 둔다', () => {
  const app = read('App.vue')
  assert.match(app, /<\/div>\s*(?:<!--[^>]*-->\s*)?<TbConfirmHost \/>\s*<\/template>/)
  assert.match(app, /import TbConfirmHost from '\.\/design-system\/components\/TbConfirmHost\.vue'/)
})
