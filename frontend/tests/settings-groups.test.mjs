// 환경설정 4묶음 목록·2열 배치, 숨긴 구역 안내, 설정 안 확인 창(tbConfirm), 테마 화면의 Tb 컴포넌트를 검사한다(T8, IA 5절·12-6).
// 한계: 가짜 DOM이 없어 포커스 이동·가로 배치는 브라우저 확인(redesign-check settings)으로 본다. 확인 창 처리기는 SSR로 붙인 뒤 setupState로 직접 부른다.
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { h, createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { createRouter, createMemoryHistory } from 'vue-router'
import { parse } from '@vue/compiler-sfc'
import { startSsr, stopSsr, load, mount } from './helpers/ssr.mjs'

const read = file => readFileSync(new URL('../src/' + file, import.meta.url), 'utf8')
// 주석은 값이 아니라 뺀다(주석 속 '18px' 같은 설명이 raw px 검사에 걸리지 않게)
const style = file => parse(read(file)).descriptor.styles.map(s => s.content).join('\n').replace(/\/\*[\s\S]*?\*\//g, '')
before(startSsr)
after(stopSsr)

// ── 브리프 테스트 ──
test('설정 묶음 4개와 이름', async () => { const { visibleSettingsGroups } = await load('router/settingsSections.js'); assert.deepEqual(visibleSettingsGroups().map(g => g.label), ['계정', '화면과 테마', '알림과 연동', '데이터와 개인정보']) })
test('설정 내비게이션은 select 없이 TbListRow', () => { const v = read('views/settings/SettingsView.vue'); assert.doesNotMatch(v, /<select/); assert.match(v, /<TbListRow/); assert.match(v, /visibleSettingsGroups\(\)/) })
test('설정 안 confirm()은 tbConfirm(destructive)', () => {
  assert.doesNotMatch(read('views/settings/SettingsProfileView.vue'), /confirm\(/)
  for (const f of ['SettingsSecurityView', 'SettingsCategoryView']) { const s = read(`views/settings/${f}.vue`); assert.doesNotMatch(s, /window\.confirm/, f); assert.match(s, /await tbConfirm\(/, f) }
})
// 브리프는 T4a 숨김 안내 문구("준비 중인 화면이에요")였다. billing·integrations는 준비 중이 아니라 제공자 미연결(IA 6절 표)이라 연결 전 띠로 알린다
test('숨긴 설정 구역을 URL로 열면 안내', () => assert.match(read('views/settings/SettingsView.vue'), /<TbBanner v-if="section\?\.hidden" tone="unconnected"/))
test('테마 설정은 TbSegmented 또는 카드 radiogroup, 적용·취소·기본값 복원 유지', () => { const t = read('views/settings/SettingsThemeView.vue'); for (const s of ['apply', 'cancel', 'restoreDefault']) assert.match(t, new RegExp(`function ${s}\\(`)); assert.match(t, /<TbButton[^>]*variant="primary"[^>]*@click="apply"/) })

// ── 더한 검사 ──
const VIEW = 'views/settings/SettingsView.vue'
// 실제 라우트 모양(/settings/:section?)으로 그린다. 공용 render()는 모든 경로를 한 라우트로 받아 params.section이 없다
async function renderAt(url) {
  const component = (await load(VIEW)).default
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/settings/:section?', component }, { path: '/:p(.*)*', component: { render: () => null } }] })
  await router.push(url); await router.isReady()
  return (await renderToString(createSSRApp({ render: () => h(component) }).use(router))).replace(/<!--[\s\S]*?-->/g, '')
}
const VISIBLE = ['profile', 'security', 'support', 'theme', 'env', 'widgets', 'menu', 'forms', 'notifications', 'automation', 'data', 'category', 'trash']
const rowLinks = html => [...html.matchAll(/<a href="\/settings\/([a-z]+)" class="tb-row-link"/g)].map(m => m[1])

test('/settings: 4묶음 h2와 보이는 13구역 행 링크, 선택 없음, 구역 열은 감춤 상태', async () => {
  const html = await renderAt('/settings')
  assert.deepEqual([...html.matchAll(/<h2[^>]*class="settings-group-title"[^>]*>([^<]+)</g)].map(m => m[1]), ['계정', '화면과 테마', '알림과 연동', '데이터와 개인정보'])
  assert.deepEqual(rowLinks(html), VISIBLE)
  assert.doesNotMatch(html, /aria-current="true"/)
  assert.match(html, /class="settings-layout"[^>]*data-section="false"/)
  assert.match(html, /<h1 class="tb-page-header-title">환경설정<\/h1>/)
  assert.doesNotMatch(html, /<select/)
  // 설정 검색은 그대로 있다
  assert.match(html, /<input[^>]*type="search"[^>]*aria-label="설정 검색"/)
})
test('/settings/theme: 그 행만 aria-current="true", 구역 열에 테마 화면, 좁은 화면용 환경설정 링크, h1은 구역 이름', async () => {
  const html = await renderAt('/settings/theme')
  assert.equal((html.match(/aria-current="true"/g) ?? []).length, 1)
  assert.match(html, /<a href="\/settings\/theme" class="tb-row-link" aria-current="true"/)
  assert.match(html, /class="settings-layout"[^>]*data-section="true"/)
  assert.match(html, /<a href="\/settings" class="tb-button[^"]*settings-back"[\s\S]*?환경설정/)
  assert.match(html, /<h1 class="tb-page-header-title">테마 · 디자인<\/h1>/)
  assert.match(html, /theme-settings/)
  assert.equal((html.match(/<h1/g) ?? []).length, 1)
})
test('숨긴 구역(/settings/billing)은 연결 전 띠와 그 화면, 목록에는 없고 선택도 없다. 보이는 구역에는 띠가 없다', async () => {
  for (const id of ['billing', 'integrations']) {
    const html = await renderAt('/settings/' + id)
    assert.match(html, /class="tb-banner" data-tone="unconnected"/, id)
    assert.doesNotMatch(html, /준비 중인 화면이에요/, id)
    assert.doesNotMatch(html, /aria-current="true"/, id)
    assert.ok(!rowLinks(html).includes(id), id)
  }
  assert.doesNotMatch(await renderAt('/settings/theme'), /data-tone="unconnected"/)
})
test('없는 구역 id는 /settings처럼 목록만 보인다(오류 없이)', async () => {
  const html = await renderAt('/settings/nope')
  assert.match(html, /data-section="false"/)
  assert.doesNotMatch(html, /aria-current="true"/)
})
test('라우터: /settings와 /settings/:section은 ownHeading(상단 바 제목을 끔)', async () => {
  const { routes } = await load('router/index.js')
  const r = createRouter({ history: createMemoryHistory(), routes })
  for (const p of ['/settings', '/settings/theme']) assert.equal(r.resolve(p).meta.ownHeading, true, p)
})
test('배치: 기본 한 열(구역을 열면 목록 display:none, 목록이면 구역 display:none), 840 이상 2열. 토큰만', () => {
  const css = style(VIEW)
  const base = css.split(/@media/)[0]
  assert.match(base, /\.settings-layout\[data-section="true"\] \.settings-list \{ display: none; \}/)
  assert.match(base, /\.settings-layout\[data-section="false"\] \.settings-pane \{ display: none; \}/)
  assert.match(css, /@media \(min-width: 840px\) \{[\s\S]*\.settings-layout\[data-section\] \.settings-list,[\s\S]*display: block/)
  assert.doesNotMatch(css, /#[0-9a-f]{3,8}\b/i)
  for (const px of css.match(/\b\d+(?:\.\d+)?px/g) ?? []) assert.ok(['1px', '2px', '840px'].includes(px), px)
})

// 확인 창이 false로 끝나면 아무것도 바뀌지 않고, true면 그때만 바뀐다. 이 처리기들은 모두 시연이라 보내는 요청이 없다(화면 주석)
async function confirmCase(file, call, expect, prep = () => {}) {
  const { confirmState } = await load('design-system/components/tbConfirm.js')
  const { vm } = await mount('views/settings/' + file + '.vue')
  prep(vm)
  const snap = () => JSON.stringify({ cats: vm.cats, devices: vm.devices, socials: vm.socials, notice: vm.notice })
  const before = snap()
  const cancel = call(vm)
  assert.equal(confirmState.open, true, file)
  assert.equal(confirmState.opts.tone, expect.tone, file)
  assert.equal(confirmState.opts.confirmLabel, expect.label, file)
  assert.ok(confirmState.opts.title, file)
  confirmState.resolve(false); await cancel
  assert.equal(snap(), before, file + ' 취소하면 그대로')
  const ok = call(vm)
  confirmState.resolve(true); await ok
  assert.notEqual(snap(), before, file + ' 확인하면 바뀜')
  return vm
}
// 카테고리 삭제는 계정에 저장하는 동작이라 로그인하고 서버를 흉내 내 확인한다(FD-72). 로그아웃은 읽기만 한다
test('카테고리 삭제: 취소면 보내지 않고 목록 그대로, 확인하면 그 카테고리만 빠진다(destructive, 지우기)', async () => {
  const { session } = await load('features/auth/session.js')
  const original = globalThis.fetch, posts = []
  globalThis.fetch = async (url, options = {}) => {
    const body = options.body && String(url) === '/api/settings/categories' ? JSON.parse(options.body) : null
    if (body) posts.push(body)
    const data = body ? { version: 1, value: body.value } : String(url) === '/api/settings/categories' ? { version: 0, value: {} } : []
    return new Response(JSON.stringify({ success: true, data }), { headers: { 'Content-Type': 'application/json' } })
  }
  try {
    session.accessToken = 'a'; session.userId = 'a'
    await new Promise(resolve => setTimeout(resolve, 20))
    const vm = await confirmCase('SettingsCategoryView', v => v.remove(v.cats[0]), { tone: 'destructive', label: '지우기' })
    assert.equal(posts.length, 1)
    assert.deepEqual(posts[0].value.items.map(c => c.label), ['공부', '건강', '휴식', '개인', '기타', '가족'])
    assert.ok(!vm.cats.some(c => c.label === '업무'))
  } finally { delete session.userId; delete session.accessToken; globalThis.fetch = original }
})
test('프로필에는 시연용 계정 삭제가 없고, 실제 탈퇴를 신청하는 보안 · 계정으로 가는 링크만 있다', async () => {
  const { vm, html } = await mount('views/settings/SettingsProfileView.vue')
  assert.equal(vm.deleteAccount, undefined)
  assert.doesNotMatch(html, /계정 삭제/)
  assert.match(html, /<a href="\/settings\/security" class="tb-button"[^>]*>[\s\S]*?보안 · 계정에서 탈퇴 신청하기/)
})
test('프로필은 없는 이메일 변경 기능을 보안 · 계정에서 할 수 있다고 말하지 않는다(IMP-063 (6))', async () => {
  const { html } = await mount('views/settings/SettingsProfileView.vue')
  assert.doesNotMatch(html, /변경할 수 있어요/)
  assert.match(html, /이메일은 아직 바꿀 수 없어요\./)
})
test('보안 · 계정: 회원 탈퇴는 로그아웃 아래, 시연 안내 위에 있다', () => {
  assert.match(read('views/settings/SettingsSecurityView.vue'), /<SignOutSection \/>\s*<WithdrawalSection [^>]*\/>\s*<p class="sample-label">/)
})
test('시연 기기 목록에는 모두 로그아웃 단추가 없다. 실제로 끊는 단추(SignOutSection)와 헷갈리지 않게 한다', async () => {
  const { vm, html } = await mount('views/settings/SettingsSecurityView.vue')
  assert.equal(vm.logoutAll, undefined)
  assert.doesNotMatch(html, /다른 기기 모두 로그아웃/)
  assert.match(html, /아래 소셜 연동·로그인 기기·보안 옵션은 시연용 예시예요/)
  assert.equal(vm.devices.length, 3)
})
test('기기 로그아웃은 destructive 로그아웃, 소셜 연동 해제는 기본 tone 연동 해제', async () => {
  await confirmCase('SettingsSecurityView', v => v.logout(v.devices[1]), { tone: 'destructive', label: '로그아웃' })
  // 연동이 하나뿐이면 확인 없이 막으므로(최소 1개 유지) 하나를 더 연동해 둔다
  const social = await confirmCase('SettingsSecurityView', v => v.toggleSocial(v.socials[0]), { tone: undefined, label: '연동 해제' }, v => { v.socials[1].linked = true })
  assert.equal(social.socials[0].linked, false)
})

test('테마 모드 카드: 고른 카드에만 보이는 "선택됨" 글자, 적용·취소·복원은 TbButton', async () => {
  const html = await (await import('./helpers/ssr.mjs')).render('views/settings/SettingsThemeView.vue')
  assert.equal((html.match(/class="option-selected"/g) ?? []).length, 1)
  const t = read('views/settings/SettingsThemeView.vue')
  assert.match(t, /<TbButton[^>]*variant="secondary"[^>]*@click="cancel"/)
  assert.match(t, /<TbButton[^>]*variant="ghost"[^>]*@click="restoreDefault"/)
  assert.doesNotMatch(t, /<button[^>]*class="primary"/)
  // 이 파일 CSS는 새 토큰만, raw px는 1·2만
  const css = style('views/settings/SettingsThemeView.vue')
  assert.doesNotMatch(css, /var\(--(color|space|radius|type|motion)-/)
  for (const px of css.match(/\b\d+(?:\.\d+)?px/g) ?? []) assert.ok(['1px', '2px', '1200px', '600px'].includes(px), px)
})
// 최종 리뷰 C: 840 이상에서 /settings를 열면 첫 구역으로 바꿔 넣는다(replace, 뒤로 가기에 /settings가 남지 않는다). 좁은 화면은 목록에 머문다
test('/settings: 넓은 화면(840 이상)은 /settings/profile로 replace(push 아님), 좁은 화면은 그대로', async () => {
  const component = (await load(VIEW)).default
  for (const [wide, want] of [[true, ['/settings/profile']], [false, []]]) {
    const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/settings/:section?', component }, { path: '/:p(.*)*', component: { render: () => null } }] })
    await router.push('/settings'); await router.isReady()
    const replaced = [], pushed = []
    router.replace = (to) => { replaced.push(to); return Promise.resolve() }
    router.push = (to) => { pushed.push(to); return Promise.resolve() }
    const had = Object.prototype.hasOwnProperty.call(globalThis, 'window')
    globalThis.window = { matchMedia: (q) => ({ matches: wide && q === '(min-width: 840px)' }) }
    try { await renderToString(createSSRApp({ render: () => h(component) }).use(router)) } finally { if (!had) delete globalThis.window }
    assert.deepEqual(replaced, want, `wide=${wide}`); assert.deepEqual(pushed, [], `wide=${wide}`)
  }
})

// 시스템 따르기를 켜면 고른 모드(고대비·파스텔 포함)가 쓰이지 않는다. 카드는 그대로 고를 수 있게 두고, 끄면 적용된다는 안내를 한 줄 보인다.
test('테마 화면: 시스템 따르기가 켜진 동안에만 "끄면 적용돼요" 안내를 보이고, 스위치 설명에 연결한다', async () => {
  const { render } = await import('./helpers/ssr.mjs')
  const { themeState } = await load('store/theme.js')
  const saved = { ...themeState }
  const NOTE = '시스템 설정 따르기를 끄면 고른 모드가 적용돼요.'
  try {
    Object.assign(themeState, { theme: 'pastel', followSystem: false })
    assert.doesNotMatch(await render('views/settings/SettingsThemeView.vue'), /id="follow-system-note"/, '꺼져 있으면 안내가 없다')
    for (const theme of ['contrast', 'pastel']) {
      Object.assign(themeState, { theme, followSystem: true })
      const html = await render('views/settings/SettingsThemeView.vue')
      assert.match(html, new RegExp(`id="follow-system-note"[^>]*>${NOTE}<`), `${theme}: 켜져 있으면 안내가 보인다`)
      assert.match(html, /aria-describedby="follow-system-help follow-system-note"/, `${theme}: 스위치 설명에 연결`)
      assert.equal((html.match(/<input[^>]*name="surface"/g) ?? []).length, 4, `${theme}: 카드는 그대로 4개`)
      assert.doesNotMatch(html, /option-input[^>]*disabled/, `${theme}: 카드는 비활성이 아니다`)
    }
  } finally { Object.assign(themeState, saved) }
})
