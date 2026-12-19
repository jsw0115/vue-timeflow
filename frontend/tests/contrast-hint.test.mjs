// 고대비 제안 안내(DESIGN.md Theme modes): 시스템이 prefers-contrast: more일 때만, 이미 고대비를 쓰거나 시스템 따르기를 켠 사용자가 아니면 보이고, 닫으면 이 브라우저에서 다시 보이지 않으며, 모드를 자동으로 바꾸지 않는다.
import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { startSsr, stopSsr, load, render } from './helpers/ssr.mjs'

const THEME_KEY = 'timeflow.theme.v1'
const HINT_KEY = 'timeflow.theme.contrastHint'
const MORE = '(prefers-contrast: more)'
const src = file => readFileSync(fileURLToPath(new URL('../src/' + file, import.meta.url)), 'utf8')
const tick = () => new Promise(resolve => setTimeout(resolve, 0))

const media = { more: false, listeners: {} }
function stubWindow(more) {
  media.more = more
  media.listeners = {}
  globalThis.window = { matchMedia: query => ({ get matches() { return query === MORE ? media.more : false }, addEventListener: (_type, fn) => { media.listeners[query] = fn } }) }
}
/** 저장값을 정하고 모듈 레지스트리를 새로 만들어 store/theme.js를 처음 읽는 상태로 불러온다. 닫음 표시(HINT_KEY)는 건드리지 않아 "다시 열어도 안 보임"을 검사할 수 있다. */
async function fresh({ more = true, theme = { theme: 'light', followSystem: false } } = {}) {
  await stopSsr()
  await startSsr()
  stubWindow(more)
  localStorage.setItem(THEME_KEY, JSON.stringify(theme))
  return load('store/theme.js')
}
after(stopSsr)

test('판정: 시스템이 높은 대비를 원하고 고대비도 시스템 따르기도 아니며 아직 안 닫았을 때만 제안한다', async () => {
  const { shouldSuggestContrast } = await import('../src/features/settings/contrastHint.mjs')
  const base = { prefersMore: true, theme: 'light', followSystem: false, seen: false }
  assert.equal(shouldSuggestContrast(base), true)
  for (const theme of ['light', 'dark', 'pastel']) assert.equal(shouldSuggestContrast({ ...base, theme }), true, theme)
  assert.equal(shouldSuggestContrast({ ...base, prefersMore: false }), false, '시스템이 높은 대비를 원하지 않으면 보이지 않는다')
  assert.equal(shouldSuggestContrast({ ...base, theme: 'contrast' }), false, '이미 고대비를 쓰는 사용자')
  assert.equal(shouldSuggestContrast({ ...base, followSystem: true }), false, '시스템 따르기를 켠 사용자')
  assert.equal(shouldSuggestContrast({ ...base, theme: 'contrast', followSystem: true }), false)
  assert.equal(shouldSuggestContrast({ ...base, seen: true }), false, '닫은 뒤')
})

test('저장소: 라이트 사용자는 보이고 모드는 자동으로 바뀌지 않는다', async () => {
  localStorage.removeItem(HINT_KEY)
  const store = await fresh()
  assert.equal(store.contrastHintVisible.value, true)
  assert.equal(store.themeState.theme, 'light')
  assert.equal(store.effectiveTheme(), 'light', '제안만 하고 data-theme은 라이트 그대로다')
})

test('저장소: 시스템이 높은 대비를 원하지 않으면 보이지 않는다', async () => {
  localStorage.removeItem(HINT_KEY)
  assert.equal((await fresh({ more: false })).contrastHintVisible.value, false)
})

test('저장소: 이미 고대비를 쓰거나 시스템 따르기를 켠 사용자에게는 보이지 않는다', async () => {
  localStorage.removeItem(HINT_KEY)
  assert.equal((await fresh({ theme: { theme: 'contrast', followSystem: false } })).contrastHintVisible.value, false)
  assert.equal((await fresh({ theme: { theme: 'light', followSystem: true } })).contrastHintVisible.value, false)
  assert.equal((await fresh({ theme: { theme: 'contrast', followSystem: true } })).contrastHintVisible.value, false)
})

test('저장소: 다크·파스텔 사용자에게도 보인다', async () => {
  for (const theme of ['dark', 'pastel']) {
    localStorage.removeItem(HINT_KEY)
    assert.equal((await fresh({ theme: { theme, followSystem: false } })).contrastHintVisible.value, true, theme)
  }
})

test('닫으면 이 브라우저에 기록하고, 다시 열어도 보이지 않는다', async () => {
  localStorage.removeItem(HINT_KEY)
  const store = await fresh()
  assert.equal(store.contrastHintVisible.value, true)
  store.dismissContrastHint()
  assert.equal(store.contrastHintVisible.value, false)
  assert.equal(localStorage.getItem(HINT_KEY), 'seen', '이 브라우저 저장소에 닫음을 남긴다(계정 appearance 구조는 바꾸지 않는다)')
  assert.equal((await fresh()).contrastHintVisible.value, false, '앱을 다시 열어도 보이지 않는다')
})

test('고대비로 바꾼 적이 있으면 다시 다른 모드로 돌아가도 보이지 않는다', async () => {
  localStorage.removeItem(HINT_KEY)
  const store = await fresh()
  store.themeState.theme = 'contrast'
  await tick()
  assert.equal(store.contrastHintVisible.value, false)
  store.themeState.theme = 'light'
  await tick()
  assert.equal(store.contrastHintVisible.value, false, '이미 고대비를 골랐던 사용자에게 다시 권하지 않는다')
})

test('시스템 설정이 실행 중에 바뀌면 따라간다', async () => {
  localStorage.removeItem(HINT_KEY)
  const store = await fresh({ more: false })
  store.watchSystemTheme()
  assert.equal(store.contrastHintVisible.value, false)
  assert.equal(typeof media.listeners[MORE], 'function', 'prefers-contrast 변화를 듣는다')
  media.more = true
  media.listeners[MORE]()
  assert.equal(store.contrastHintVisible.value, true)
  media.more = false
  media.listeners[MORE]()
  assert.equal(store.contrastHintVisible.value, false)
})

test('안내 컴포넌트: 배너·문구·테마 모드로 가는 링크·닫기를 보이고 닫으면 사라진다', async () => {
  localStorage.removeItem(HINT_KEY)
  const store = await fresh()
  const html = await render('shell/ContrastHint.vue', {}, '/')
  assert.match(html, /data-tone="info"/)
  assert.match(html, /고대비/)
  assert.match(html, /href="\/settings\/theme"/, '고르는 일은 기존 테마 모드 화면(미리보기·적용·취소)에서 한다')
  assert.match(html, /aria-label="닫기"/)
  assert.doesNotMatch(html, /자동으로 바꿨/)
  store.dismissContrastHint()
  assert.doesNotMatch(await render('shell/ContrastHint.vue', {}, '/'), /tb-banner/)
})

test('안내는 아래 내용에 붙지 않도록 간격 토큰으로 띄운다(셸 main > *는 좌우 여백만 준다)', () => {
  const component = src('shell/ContrastHint.vue')
  assert.match(component, /class="contrast-hint"/)
  assert.match(component, /\.contrast-hint\s*\{[^}]*margin-bottom:\s*var\(--sp-16\)/)
  assert.doesNotMatch(component, /margin[^;}]*\d+px/, '간격은 토큰만 쓴다')
})

test('셸(App.vue)이 세피아 이관 안내 다음에 안내를 둔다', () => {
  const app = src('App.vue')
  assert.match(app, /import ContrastHint from '\.\/shell\/ContrastHint\.vue'/)
  assert.match(app, /v-if="themeMigrationNotice"[\s\S]*<ContrastHint\b/)
})

test('안내 문구가 영어 사전에 있다', async () => {
  const { EN } = await import('../src/features/i18n/dictionary.mjs')
  const text = src('shell/ContrastHint.vue')
  const used = [...text.matchAll(/\btr\('((?:\\'|[^'])*)'/g)].map(m => m[1])
  assert.ok(used.length >= 2)
  for (const ko of used) assert.ok(EN[ko], ko)
})
