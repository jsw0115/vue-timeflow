// Critical 선수정 C1–C5(할 일 행 링크·좁은 화면 검색·드로어 포커스·숨김 해제·안 읽음 표시)가 되돌아오지 않는지 정적으로 검사한다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import postcss from 'postcss'
import { nextFocusIndex, hideOutside } from '../src/composables/useOverlayFocus.js'

const src = fileURLToPath(new URL('../src/', import.meta.url))
const read = file => readFileSync(path.join(src, file), 'utf8')
const css = read('styles.css')
// `@media(query)` 블록 본문들을 이어 붙인다(같은 조건의 블록이 여러 개다).
function mediaBlock(source, query) {
  const out = []
  postcss.parse(source).walkAtRules('media', at => { if (at.params.replace(/\s/g, '') === `(${query})`) out.push(at.nodes.map(String).join('')) })
  return out.join('')
}

test('C1 할 일 행은 링크이고 첫 항목을 상세로 고정하지 않는다', () => {
  const v = read('views/tasks/TaskListView.vue')
  assert.doesNotMatch(v, /computed\(\(\) => visible\.value\[0\]\)/)
  assert.doesNotMatch(v, /class="row"[^>]*@click="router\.push/)
  assert.match(v, /<RouterLink[^>]*:to="`\/tasks\/\$\{t\.id\}`"/)
})
test('C1 같은 패턴: 상세 되돌아가기·D-Day 카드·약관 행·다이어리 태그와 플래너 항목', () => {
  assert.doesNotMatch(read('views/tasks/TaskDetailView.vue'), /<a @click="router\.push\('\/tasks'\)"/)
  assert.doesNotMatch(read('views/home/DdayView.vue'), /<article[^>]*@click=/)
  assert.doesNotMatch(read('views/settings/SettingsSupportView.vue'), /<div class="trow" @click/)
  const d = read('views/diary/DiaryEntryView.vue')
  assert.doesNotMatch(d, /<a style="cursor: pointer[^>]*@click="removeTag/)
  assert.doesNotMatch(d, /<div class="event"[^>]*@click=/)
})
test('C2 좁은 화면에서도 검색 버튼은 숨기지 않는다', () => {
  assert.doesNotMatch(css, /\.actions \.icon\{display:none\}/)
  assert.match(read('App.vue'), /class="icon header-search"/)
})
test('C3 메뉴 버튼은 aria-expanded·aria-controls, 사이드바는 닫히면 탭 순서에서 빠진다', () => {
  const app = read('App.vue')
  assert.match(app, /:aria-expanded="mobileNav \? 'true' : 'false'"/)
  assert.match(app, /aria-controls="app-sidebar"/)
  assert.match(app, /<aside id="app-sidebar"/)
  assert.match(app, /useOverlayFocus\(mobileNav,/)
  assert.match(mediaBlock(css, 'max-width:760px'), /\.sidebar:not\(\.open\)\{visibility:hidden/)
})
test('C4 좁은 화면이 내용을 display:none으로 숨기지 않는다(D-Day 마지막 카드, 다이어리 플래너 삽입)', () => {
  assert.doesNotMatch(mediaBlock(css, 'max-width:760px'), /\.metrics article:last-child\{display:none\}|\.routine\{display:none\}/)
  assert.doesNotMatch(mediaBlock(css, 'max-width:1150px'), /\.dday\{display:none\}/)
  assert.doesNotMatch(mediaBlock(css, 'max-width:1150px'), /\.calendar\{display:none\}|,\.calendar\{display:none\}/)
})
test('C5 안 읽음은 점과 보이는 글자로도 구분한다', () => {
  assert.match(read('views/home/NotificationsView.vue'), /v-if="!n\.read"[^>]*class="unread-dot"[\s\S]*tr\('안 읽음'\)/)
  assert.doesNotMatch(read('features/inbox/views/UnifiedInbox.vue'), />N<\/span>/)
})
test('nextFocusIndex는 양 끝에서 돈다', () => {
  assert.equal(nextFocusIndex(3, 2, false), 0); assert.equal(nextFocusIndex(3, 0, true), 2)
  assert.equal(nextFocusIndex(3, 1, false), 2); assert.equal(nextFocusIndex(3, 1, true), 0)
  assert.equal(nextFocusIndex(3, -1, false), 0); assert.equal(nextFocusIndex(3, -1, true), 2)
})

// parentElement/children/속성 메서드만 가진 가짜 요소
function fakeEl(attrs = {}) {
  const a = { ...attrs }
  return { parentElement: null, children: [], getAttribute: k => (k in a ? a[k] : null), setAttribute: (k, v) => { a[k] = String(v) }, removeAttribute: k => { delete a[k] } }
}
function adopt(parent, ...kids) { parent.children = kids; kids.forEach(k => { k.parentElement = parent }) }

test('hideOutside는 형제만 숨기고 복원할 때 이전 값을 되돌린다', () => {
  // root > [a(aria-hidden="true"), b > [target, c], d(aria-hidden="false")]
  const root = fakeEl(), a = fakeEl({ 'aria-hidden': 'true' }), b = fakeEl(), target = fakeEl(), c = fakeEl(), d = fakeEl({ 'aria-hidden': 'false' })
  adopt(root, a, b, d); adopt(b, target, c)
  const restore = hideOutside(target, root)
  assert.deepEqual([a, c, d].map(e => e.getAttribute('aria-hidden')), ['true', 'true', 'true'])
  assert.equal(b.getAttribute('aria-hidden'), null); assert.equal(target.getAttribute('aria-hidden'), null)
  restore()
  assert.equal(a.getAttribute('aria-hidden'), 'true'); assert.equal(c.getAttribute('aria-hidden'), null); assert.equal(d.getAttribute('aria-hidden'), 'false')
})
