// 공통 표시 컴포넌트(TbListRow·TbStateView·TbBadge·TbBanner·TbPageHeader)와 상단 바 ownHeading 분기를 검사한다(COMPONENT_SPECIFICATION 5-5·9-5·11-2·11-3·12-1).
// 한계: 가짜 DOM이 없어 마운트 뒤 동작(로딩 지연 타이머)은 아무것도 그리지 않는 렌더러로 붙여 setupState를 읽는다. 모양·대비는 브라우저 확인으로 본다.
import test, { before, after, mock } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { h as vh, createSSRApp, reactive, nextTick } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { createRouter, createMemoryHistory } from 'vue-router'
import { parse } from '@vue/compiler-sfc'
import { startSsr, stopSsr, load, render, mount } from './helpers/ssr.mjs'

const source = name => readFileSync(new URL('../src/design-system/components/' + name, import.meta.url), 'utf8')
const style = name => parse(source(name)).descriptor.styles.map(s => s.content).join('\n')
const template = name => parse(source(name)).descriptor.template.content
before(startSsr)
after(stopSsr)

// ── 브리프 테스트 ──
test('TbListRow: 본문은 링크, 선택은 aria-current, 조작은 링크 밖', async () => {
  const h = await render('design-system/components/TbListRow.vue', { title: '보고서', to: '/tasks/2', selected: true }, '/', { actions: () => vh('button', '완료') })
  assert.match(h, /<a [^>]*href="\/tasks\/2"[^>]*aria-current="true"/); const link = h.slice(h.indexOf('<a '), h.indexOf('</a>')); assert.doesNotMatch(link, /<button/)
})
test('TbStateView 역할', async () => { assert.match(await render('design-system/components/TbStateView.vue', { state: 'error', title: '불러오지 못했어요' }), /role="alert"/); assert.match(await render('design-system/components/TbStateView.vue', { state: 'empty', title: '없어요' }), /role="status"/) })
test('TbBadge: 안 읽음은 점+보이는 글자, 상태는 아이콘+글자', async () => {
  const dot = await render('design-system/components/TbBadge.vue', { variant: 'dot' }); assert.match(dot, /aria-hidden="true"/); assert.match(dot, />안 읽음</)
  const st = await render('design-system/components/TbBadge.vue', { variant: 'status', tone: 'danger', label: '실패' }); assert.match(st, /<svg/); assert.match(st, />실패</)
})
test('TbBanner demo 기본 문구', async () => assert.match(await render('design-system/components/TbBanner.vue', { tone: 'demo' }), /예시 데이터예요\. 실제 기록이 아니에요/))
test('TbPageHeader h1', async () => assert.match(await render('design-system/components/TbPageHeader.vue', { title: '할 일' }), /<h1[^>]*>할 일<\/h1>/))

// ── 브리프 밖 동작 검사 ──
const count = (s, re) => (s.match(re) || []).length
const ICONS = async () => (await load('components/icons/iconPaths.mjs')).ICONS
// 렌더한 첫 <svg>의 도형 목록(모양 비교용)
const svgShape = html => (html.match(/<svg[\s\S]*?<\/svg>/) || [''])[0].replace(/<svg[^>]*>/, '')

test('TbListRow: 현재 경로와 같아도 selected가 아니면 aria-current가 없고, selected면 aria-current="true" 하나뿐이다', async () => {
  const off = await render('design-system/components/TbListRow.vue', { title: '보고서', to: '/tasks/2' }, '/tasks/2')
  assert.doesNotMatch(off, /aria-current/)
  const on = await render('design-system/components/TbListRow.vue', { title: '보고서', to: '/tasks/2', selected: true }, '/tasks/2')
  assert.equal(count(on, /aria-current=/g), 1); assert.match(on, /aria-current="true"/)
  // 행은 목록 항목이고, 앞·뒤 슬롯과 메타가 그려진다. 앞(체크박스 등)은 링크 밖, 뒤(값·배지)는 링크 안이다
  const full = await render('design-system/components/TbListRow.vue', { title: '보고서', meta: '오늘 15:00', to: '/tasks/2' }, '/', { leading: () => vh('input', { type: 'checkbox' }), trailing: () => vh('span', { class: 'v' }, '3') })
  assert.match(full, /^<li class="tb-row"/)
  const link = full.slice(full.indexOf('<a '), full.indexOf('</a>'))
  assert.match(link, />보고서</); assert.match(link, />오늘 15:00</); assert.match(link, /class="v"/); assert.doesNotMatch(link, /<input/)
  assert.ok(full.indexOf('<input') < full.indexOf('<a '))
})
test('TbListRow 기록 중: 색만이 아니라 보이는 "기록 중" 글자와 점 모양을 링크 안에 둔다', async () => {
  const h = await render('design-system/components/TbListRow.vue', { title: '기획 회의', meta: '42분 경과', to: '/', recording: true })
  assert.match(h, /data-recording="true"/)
  const link = h.slice(h.indexOf('<a '), h.indexOf('</a>'))
  assert.match(link, /class="tb-row-dot" aria-hidden="true"/); assert.match(link, />기록 중</)
  const plain = await render('design-system/components/TbListRow.vue', { title: '기획 회의', to: '/' })
  assert.doesNotMatch(plain, /기록 중|data-recording/)
})
test('TbListRow 스타일: 높이 --row-h, 눌림 --hit-min, 안쪽 포커스 링, 신호색은 기록 중 규칙에만', () => {
  const css = style('TbListRow.vue')
  assert.match(css, /\.tb-row-link\s*\{[^}]*min-height:\s*var\(--row-h\)/)
  assert.match(css, /\.tb-row-actions[^{]*\{[^}]*min-height:\s*var\(--hit-min\)/)
  assert.match(css, /\.tb-row-link:focus-visible\s*\{[^}]*outline-offset:\s*-2px/)
  assert.match(css, /\[data-pointer="mouse"\] \.tb-row-link:focus\s*\{[^}]*outline:\s*none/)
  for (const rule of css.match(/[^{}]+\{[^}]*--c-signal[^}]*\}/g) || []) assert.match(rule.split('{')[0], /data-recording="true"/, rule)
  assert.match(css, /--c-signal/)
  assert.match(css, /\[data-selected="true"\]\s*\{[^}]*--c-surface-sunken/)
})

test('TbStateView: SSR의 loading은 빈 role="status"만 그린다(400ms 전에는 아무것도 보이지 않는다)', async () => {
  const h = await render('design-system/components/TbStateView.vue', { state: 'loading' })
  assert.equal(h.replace(/<!--[\s\S]*?-->/g, ''), '<div class="tb-state" role="status" data-state="loading"></div>', h)
})
test('TbStateView 기본 문구는 명세 그대로이고, 제목을 주면 기본 본문을 붙이지 않는다', async () => {
  const cases = {
    empty: ['오늘 계획한 일이 없어요', '시간을 정해 두면 실제 기록과 나란히 볼 수 있어요'],
    error: ['할 일을 불러오지 못했어요', '연결을 확인한 뒤 다시 시도해 주세요. 지금까지 쓴 내용은 그대로 있어요'],
    login: ['로그인하면 이 목록을 계정에 저장할 수 있어요'],
    unconnected: ['아직 연결되지 않은 기능이에요', '준비되면 이 화면에서 바로 쓸 수 있어요'],
    forbidden: ['이 내용을 볼 수 있는 권한이 없어요'],
  }
  for (const [state, texts] of Object.entries(cases)) {
    const h = await render('design-system/components/TbStateView.vue', { state })
    for (const t of texts) assert.ok(h.includes('>' + t + '<'), `${state}: ${t}\n${h}`)
  }
  const own = await render('design-system/components/TbStateView.vue', { state: 'empty', title: '메모가 없어요' })
  assert.match(own, />메모가 없어요</); assert.doesNotMatch(own, /시간을 정해 두면/)
  assert.match(await render('design-system/components/TbStateView.vue', { state: 'empty', title: '메모가 없어요', body: '첫 메모를 적어 보세요' }), />첫 메모를 적어 보세요</)
})
test('TbStateView: 상태별 아이콘(error=alert, login=user, unconnected=info, forbidden=lock)과 empty의 눈금 그림', async () => {
  const icons = await ICONS()
  const want = { error: 'alert', login: 'user', unconnected: 'info', forbidden: 'lock' }
  for (const [state, name] of Object.entries(want)) {
    assert.ok(icons[name], name)
    const h = await render('design-system/components/TbStateView.vue', { state })
    const ref = await render('components/icons/AppIcon.vue', { name })
    assert.equal(svgShape(h), svgShape(ref), state)
  }
  assert.match(await render('design-system/components/TbStateView.vue', { state: 'empty' }), /class="tb-state-art"[^>]*aria-hidden="true"/)
})
test('TbStateView 기본 문구에 쓰지 않는 말이 없다', () => {
  const s = source('TbStateView.vue') + source('TbBanner.vue')
  for (const bad of ['오류가 발생했습니다', '실패', '잘못된', '먼저 로그인해주세요']) assert.ok(!s.includes(bad), bad)
})
test('TbStateView 행동: to는 링크, onClick은 버튼, 둘 다·둘 다 없음은 그리지 않는다. empty는 primary, 나머지는 secondary', async () => {
  const link = await render('design-system/components/TbStateView.vue', { state: 'forbidden', action: { label: '돌아가기', to: '/more' } })
  assert.match(link, /<a [^>]*href="\/more"[^>]*class="tb-button"[^>]*data-variant="secondary"/); assert.match(link, />돌아가기</)
  const btn = await render('design-system/components/TbStateView.vue', { state: 'empty', action: { label: '계획 추가', onClick: () => {} }, secondaryAction: { label: '필터 지우기', onClick: () => {} } })
  assert.match(btn, /<button type="button" class="tb-button" data-variant="primary"[^>]*>[\s\S]*계획 추가/)
  assert.match(btn, /<button type="button" class="tb-button" data-variant="secondary"[^>]*>[\s\S]*필터 지우기/)
  const warn = console.warn; console.warn = () => {}
  try {
    for (const action of [{ label: '둘 다', to: '/', onClick: () => {} }, { label: '없음' }, { to: '/' }]) {
      const h = await render('design-system/components/TbStateView.vue', { state: 'error', action })
      assert.doesNotMatch(h, /tb-button/, JSON.stringify(action))
    }
  } finally { console.warn = warn }
  // 판정 함수와 템플릿 연결(onClick → TbButton @click). 누르면 click을 한 번 내보내는 동작은 tb-controls의 TbButton 테스트가 본다
  const { vm } = await mount('design-system/components/TbStateView.vue', { state: 'error' })
  assert.equal(vm.valid({ label: '다시 시도', onClick: () => {} }), true); assert.equal(vm.valid({ label: 'x', to: '/', onClick: () => {} }), false)
  assert.match(template('TbStateView.vue'), /<TbButton[^>]*:to="action\.to"[^>]*@click="action\.onClick"/)
  assert.match(template('TbStateView.vue'), /<TbButton[^>]*:to="secondaryAction\.to"[^>]*@click="secondaryAction\.onClick"/)
})
// 최종 리뷰 C: 템플릿 연결 정규식만이 아니라, 실제로 그려진 TbButton을 누르면 그 행동의 onClick이 한 번만 불린다
test('TbStateView 행동 버튼을 누르면 그 행동의 onClick만 한 번 불린다(보조 행동은 안 불린다)', async () => {
  const [TbStateView, TbButton] = await Promise.all(['TbStateView.vue', 'TbButton.vue'].map(async (f) => (await load('design-system/components/' + f)).default))
  const calls = { primary: 0, secondary: 0 }
  const props = { state: 'empty', action: { label: '계획 추가', onClick: () => { calls.primary += 1 } }, secondaryAction: { label: '필터 지우기', onClick: () => { calls.secondary += 1 } } }
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:p(.*)*', component: { render: () => null } }] })
  await router.push('/'); await router.isReady()
  const buttons = []
  const app = createSSRApp({ render: () => vh(TbStateView, props) }).use(router)
  app.mixin({ created() { if (this.$.type === TbButton) buttons.push(this.$) } })
  await renderToString(app)
  assert.equal(buttons.length, 2)
  // TbButton 자신의 클릭 처리기를 부른다(emit('click') → 부모가 붙인 @click="action.onClick")
  buttons[0].setupState.onClick({ preventDefault() {} })
  assert.deepEqual(calls, { primary: 1, secondary: 0 })
  buttons[1].setupState.onClick({ preventDefault() {} })
  assert.deepEqual(calls, { primary: 1, secondary: 1 })
})
test('TbStateView 스타일: 움직임 없음(반짝임·회전 없음), 신호색 없음', () => {
  const css = style('TbStateView.vue')
  assert.doesNotMatch(css, /animation|@keyframes|transition/); assert.doesNotMatch(css, /--c-signal/)
  assert.match(css, /--c-surface-sunken/)
})

// 아무것도 그리지 않는 렌더러로 붙였다 떼며 setupState를 읽는다(tb-overlays.test.mjs의 호스트 확인과 같은 방식)
async function clientMount(path, props) {
  const { createRenderer, ssrContextKey, h } = await import('vue')
  const node = () => ({})
  const { createApp } = createRenderer({ insert() {}, remove() {}, createElement: node, createText: node, createComment: node, setText() {}, setElementText() {}, parentNode: () => null, nextSibling: () => null, patchProp() {}, querySelector: () => null })
  const component = (await load(path)).default
  let vm
  const app = createApp({ render: () => h(component, props) })
  app.mixin({ created() { if (this.$.type === component) vm = this.$.setupState } })
  app.config.warnHandler = () => {} // SSR로 불러온 SFC에는 클라이언트 render가 없다는 경고뿐이다
  app.provide(ssrContextKey, {})
  app.mount({})
  return { app, get vm() { return vm } }
}
test('TbStateView loading: 400ms 뒤에 자리 막대, 1초 뒤에 보이는 글자. 빨리 끝나면 깜빡이지 않고, 떼면 타이머를 지운다', async () => {
  await load('design-system/components/TbStateView.vue')
  mock.timers.enable({ apis: ['setTimeout'] })
  try {
    const props = reactive({ state: 'loading' })
    const a = await clientMount('design-system/components/TbStateView.vue', props)
    assert.equal(a.vm.phase, 0)
    mock.timers.tick(399); assert.equal(a.vm.phase, 0)
    mock.timers.tick(1); assert.equal(a.vm.phase, 1)
    mock.timers.tick(599); assert.equal(a.vm.phase, 1)
    mock.timers.tick(1); assert.equal(a.vm.phase, 2)
    a.app.unmount()
    // 빠른 로딩: 400ms 전에 empty로 바뀌면 자리 막대를 한 번도 보이지 않는다
    const fast = reactive({ state: 'loading' })
    const b = await clientMount('design-system/components/TbStateView.vue', fast)
    mock.timers.tick(200); fast.state = 'empty'; await nextTick()
    mock.timers.tick(2000); assert.equal(b.vm.phase, 0)
    // 다시 loading이 되면 처음부터 400ms를 기다린다
    fast.state = 'loading'; await nextTick()
    mock.timers.tick(399); assert.equal(b.vm.phase, 0); mock.timers.tick(1); assert.equal(b.vm.phase, 1)
    b.app.unmount()
    // 400ms 전에 떼면 타이머가 지워져 나중에 상태를 바꾸지 않는다
    const c = await clientMount('design-system/components/TbStateView.vue', reactive({ state: 'loading' }))
    mock.timers.tick(100); c.app.unmount(); mock.timers.tick(5000)
    assert.equal(c.vm.phase, 0)
  } finally { mock.timers.reset() }
})
test('TbStateView loading 템플릿: 400ms 뒤 막대는 aria-hidden, 글자는 1초 전 sr-only', () => {
  const t = template('TbStateView.vue')
  assert.match(t, /class="tb-state-bars" aria-hidden="true"/)
  assert.match(t, /phase > 1 \? 'tb-state-title' : 'sr-only'/)
  assert.match(source('TbStateView.vue'), /onMounted\(arm\)/); assert.match(source('TbStateView.vue'), /onBeforeUnmount\(clear\)/)
})

test('TbBadge count: 99 넘으면 99+, 0 이하면 그리지 않는다', async () => {
  assert.match(await render('design-system/components/TbBadge.vue', { variant: 'count', value: 120 }), />99\+</)
  assert.match(await render('design-system/components/TbBadge.vue', { variant: 'count', value: 7 }), />7</)
  assert.doesNotMatch(await render('design-system/components/TbBadge.vue', { variant: 'count', value: 0 }), /tb-badge/)
})
test('TbBadge status: 톤마다 서로 다른 모양 아이콘과 보이는 글자', async () => {
  const icons = await ICONS()
  const shapes = new Set()
  for (const tone of ['success', 'warning', 'danger', 'info', 'neutral']) {
    const h = await render('design-system/components/TbBadge.vue', { variant: 'status', tone, label: '라벨' })
    assert.match(h, /<svg[^>]*aria-hidden="true"/, tone); assert.match(h, />라벨</, tone); assert.match(h, new RegExp(`data-tone="${tone}"`))
    shapes.add(svgShape(h))
  }
  assert.equal(shapes.size, 5)
  for (const name of ['success', 'warning', 'alert', 'info', 'tag']) assert.ok(icons[name], name)
  assert.match(await render('design-system/components/TbBadge.vue', { variant: 'dot', label: '새 글' }), />새 글</)
})
test('TbBadge 스타일: dot 글자 600, 상태 배지 1px line-strong 테두리, 신호색 없음', () => {
  const css = style('TbBadge.vue')
  assert.match(css, /\[data-variant="dot"\][^{]*\{[^}]*font-weight:\s*var\(--t-body-strong-weight\)/)
  assert.match(css, /\[data-variant="status"\]\s*\{[^}]*border:\s*1px solid var\(--c-line-strong\)/)
  assert.doesNotMatch(css, /--c-signal/)
})

test('TbBanner: 톤마다 아이콘과 역할(danger=alert, 나머지는 live 역할 없음 — role=status는 셸 공용 알림 영역 하나), 사실 표시 톤의 기본 문구', async () => {
  const icons = await ICONS()
  const want = { info: 'info', success: 'success', warning: 'warning', danger: 'alert', local: 'device', demo: 'info', offline: 'cloudOff', unconnected: 'info' }
  for (const [tone, name] of Object.entries(want)) {
    assert.ok(icons[name], name)
    const h = await render('design-system/components/TbBanner.vue', { tone }, '/', { default: () => '본문' })
    if (tone === 'danger') assert.match(h, /role="alert"/, tone)
    else assert.doesNotMatch(h, /role="(status|alert)"|aria-live/, tone)
    assert.equal(svgShape(h), svgShape(await render('components/icons/AppIcon.vue', { name })), tone)
  }
  const text = async (tone) => render('design-system/components/TbBanner.vue', { tone })
  assert.match(await text('local'), />이 브라우저에만 저장돼요\. 로그인하면 계정에 저장해 다른 기기에서도 볼 수 있어요\.</)
  assert.match(await text('unconnected'), />아직 연결되지 않은 기능이에요\. 화면은 볼 수 있지만 실행하면 결과가 나오지 않아요</)
  assert.match(await text('offline'), />연결이 끊겼어요</)
  // slot을 주면 기본 문구 대신 그 글자, 제목은 따로
  const own = await render('design-system/components/TbBanner.vue', { tone: 'unconnected', title: '연결 전' }, '/', { default: () => '외부 서비스와 아직 연결되지 않았어요.', action: () => vh('a', { href: '/more' }, '돌아가기') })
  assert.match(own, />연결 전</); assert.match(own, /외부 서비스와 아직 연결되지 않았어요\./); assert.doesNotMatch(own, /화면은 볼 수 있지만/); assert.match(own, /href="\/more"/)
})
test('TbBanner 닫기: info·success·local만 44px 닫기 버튼(이름 "닫기")을 보이고, 누르면 dismiss를 알린다', async () => {
  for (const tone of ['info', 'success', 'local']) assert.match(await render('design-system/components/TbBanner.vue', { tone, dismissible: true }, '/', { default: () => 'x' }), /class="tb-icon-button[^"]*"[^>]*aria-label="닫기"/, tone)
  for (const tone of ['warning', 'danger', 'demo', 'offline', 'unconnected']) assert.doesNotMatch(await render('design-system/components/TbBanner.vue', { tone, dismissible: true }, '/', { default: () => 'x' }), /aria-label="닫기"/, tone)
  assert.doesNotMatch(await render('design-system/components/TbBanner.vue', { tone: 'info' }, '/', { default: () => 'x' }), /aria-label="닫기"/)
  const fired = []
  const { vm } = await mount('design-system/components/TbBanner.vue', { tone: 'info', dismissible: true, onDismiss: () => fired.push(1) }, '/', { default: () => 'x' })
  vm.dismiss(); assert.deepEqual(fired, [1])
  assert.match(template('TbBanner.vue'), /<TbIconButton v-if="canDismiss"[^>]*icon="close"[^>]*@click="dismiss"/)
})
test('TbBanner 스타일: 테두리·아이콘만 의미 색, 신호색 없음', () => {
  const css = style('TbBanner.vue')
  assert.match(css, /\.tb-banner\s*\{[^}]*border:\s*1px solid/); assert.match(css, /\.tb-banner\s*\{[^}]*background:\s*var\(--c-surface\)/)
  assert.doesNotMatch(css, /--c-signal/)
})

test('TbPageHeader: h1 하나, 설명, 주 행동·더보기 슬롯, 긴 제목은 줄바꿈', async () => {
  const h = await render('design-system/components/TbPageHeader.vue', { title: '할 일', description: '오늘 할 일을 모아 봐요' }, '/', { primary: () => vh('button', { class: 'p' }, '추가'), more: () => vh('button', { class: 'm' }, '더') })
  assert.equal(count(h, /<h1/g), 1); assert.match(h, />오늘 할 일을 모아 봐요</); assert.match(h, /class="p"/); assert.match(h, /class="m"/)
  assert.ok(h.indexOf('class="p"') < h.indexOf('class="m"'))
  assert.doesNotMatch(await render('design-system/components/TbPageHeader.vue', { title: '할 일' }), /tb-page-header-actions|tb-page-header-desc/)
  assert.doesNotMatch(h, /^<header/)
  const css = style('TbPageHeader.vue')
  assert.match(css, /\.tb-page-header-title\s*\{[^}]*overflow-wrap:\s*anywhere/); assert.match(css, /\.tb-page-header-title\s*\{[^}]*font-size:\s*var\(--t-title-1-size\)/)
  assert.doesNotMatch(css, /--c-signal/)
})

test('다섯 컴포넌트 모두 뿌리가 하나라 화면이 준 class가 뿌리에 붙는다', async () => {
  const cases = [['TbListRow.vue', { title: 'a', to: '/' }, 'tb-row'], ['TbStateView.vue', { state: 'empty' }, 'tb-state'], ['TbBadge.vue', { variant: 'dot' }, 'tb-badge'], ['TbBanner.vue', { tone: 'demo' }, 'tb-banner'], ['TbPageHeader.vue', { title: 'a' }, 'tb-page-header']]
  for (const [name, props, cls] of cases) assert.match(await render('design-system/components/' + name, { ...props, class: 'from-screen' }), new RegExp(`^<\\w+ class="${cls} from-screen"`), name)
})

// 상단 바는 라우트 meta.ownHeading이면 제목을 h1 대신 p로 그린다(본문 TbPageHeader의 h1과 겹치지 않게)
async function renderHeader(ownHeading) {
  const AppHeader = (await load('shell/AppHeader.vue')).default
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/', meta: { ownHeading }, component: { render: () => null } }] })
  await router.push('/'); await router.isReady()
  return renderToString(createSSRApp({ render: () => vh(AppHeader, { pageName: '할 일', pageGroup: '기록', pageDesc: '오늘 해야 할 일' }) }).use(router))
}
test('AppHeader: ownHeading이 아니면 h1·묶음 이름·설명, ownHeading이면 바에 제목·묶음 이름·설명을 두지 않는다(본문 h1 하나)', async () => {
  const plain = await renderHeader(false)
  assert.equal(count(plain, /<h1/g), 1); assert.match(plain, /<h1>할 일<\/h1>/)
  assert.match(plain, /class="eyebrow">기록</); assert.match(plain, /class="page-desc">오늘 해야 할 일</)
  const own = await renderHeader(true)
  // 제목이 바와 본문에 두 번 보이지 않는다. 바의 제목 자리(div.page-heading)는 배치를 위해 하나 남는다
  assert.equal(count(own, /<h1/g), 0); assert.doesNotMatch(own, />할 일</); assert.doesNotMatch(own, /eyebrow|page-desc/)
  assert.equal(count(own, /class="page-heading"/g), 1)
})
