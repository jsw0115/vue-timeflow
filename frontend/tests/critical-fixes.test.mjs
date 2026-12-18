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
  // T7: 행은 TbListRow이고, TbListRow 본문은 키보드로 열 수 있는 실제 <a href>다(클릭 div가 아니다)
  assert.match(v, /<TbListRow[^>]*:to="`\/tasks\/\$\{t\.id\}`"/)
  assert.doesNotMatch(v, /visible\.value\[0\]/)
  const row = read('design-system/components/TbListRow.vue')
  assert.match(row, /<RouterLink v-slot="\{ href, navigate \}" :to="to" custom>\s*<a :href="href" class="tb-row-link"/)
  assert.doesNotMatch(row, /<(?:div|li|span)[^>]*@click/)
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
  // 상단 바는 shell/AppHeader.vue에 있다(T4b). 검색 버튼을 숨기는 창 크기 규칙이 없는지는 shell-layout 테스트(layout.css)가 함께 본다
  assert.match(read('shell/AppHeader.vue'), /class="icon header-search"/)
})
// C3(모바일 드로어의 aria-expanded·포커스 가두기)는 T4b에서 드로어·햄버거가 없어져 지웠다.
// 그 자리는 shell-layout.test.mjs '내비게이션' 검사(탭 바·레일이 드로어 없이 목적지 5개를 보인다)와 'App.vue에 드로어·햄버거·@ 버튼이 없다'가 맡는다.
test('C4 좁은 화면이 내용을 display:none으로 숨기지 않는다(D-Day 마지막 카드, 다이어리 플래너 삽입)', () => {
  // T9: 좁은 화면 폭은 760→839.98, 1150→1199.98로 옮겼다. 블록이 비면 검사가 헛돌므로 비어 있지 않음도 본다
  const narrow = mediaBlock(css, 'max-width:839.98px'), mid = mediaBlock(css, 'max-width:1199.98px')
  assert.ok(narrow.length > 0 && mid.length > 0)
  assert.doesNotMatch(narrow, /\.metrics article:last-child\{display:none\}|\.routine\{display:none\}/)
  assert.doesNotMatch(mid, /\.dday\{display:none\}/)
  assert.doesNotMatch(mid, /\.calendar\{display:none\}|,\.calendar\{display:none\}/)
})
// 폭 문자열만 보면 760→839.98 같은 교체가 숨는 구간을 넓혀도 통과한다. 두 블록이 숨기는 선택자 전체를 허용 목록으로 고정한다
function hiddenAt(query) {
  const out = []
  for (const file of ['styles.css', 'interaction.css', 'typography.css']) {
    postcss.parse(read(file)).walkAtRules('media', at => {
      if (at.params.replace(/\s/g, '') !== `(${query})`) return
      at.walkDecls('display', d => { if (d.value.trim() === 'none') out.push(d.parent.selector) })
    })
  }
  return out.sort()
}
test('C4 좁은 화면 블록의 display:none은 대체 표시가 있는 것만(갓생 총점·곁 상세 패널을 숨기지 않는다)', () => {
  // .setting-menu는 같은 폭에서 관리자 정책 화면의 구획 선택(.policy-pick)으로 바뀐다(아래 검사)
  assert.deepEqual(hiddenAt('max-width:839.98px'), ['.setting-menu'])
  assert.deepEqual(hiddenAt('max-width:1199.98px'), [])
})
test('관리자 정책 화면: 구획 메뉴가 숨는 폭과 구획 선택이 보이는 폭이 같다(둘 중 하나만 보인다)', () => {
  const admin = read('views/admin/AdminSettingsView.vue')
  assert.match(admin, /\.policy-pick \{ display: none; \}/)
  assert.match(admin, /@media \(max-width: 839\.98px\) \{ \.policy-pick \{ display: grid;/)
  assert.doesNotMatch(admin, /max-width: 760px/)
  assert.ok(hiddenAt('max-width:839.98px').includes('.setting-menu'))
})
test('좁은 화면에서 쌓이는 곁 상세 패널은 고른 항목이 있을 때만 그린다(빈 카드 없음)', () => {
  assert.match(read('views/events/EventListView.vue'), /<aside class="card detail" v-if="active">/)
  assert.match(read('views/planner/PlannerTemplatesView.vue'), /<aside class="card detail" v-if="active">/)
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
