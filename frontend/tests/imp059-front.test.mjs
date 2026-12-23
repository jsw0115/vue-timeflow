// IMP-059 (4)(6)(7)(9)의 작은 화면 결함과 IMP-039 (3)(4)의 분류색 6종(DEC-129)을 검사한다. 실제 크기는 브라우저에서 잰다.
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startSsr, stopSsr, load, mount } from './helpers/ssr.mjs'

const read = (file) => readFileSync(new URL('../src/' + file, import.meta.url), 'utf8')
const styles = read('styles.css'), chat = read('features/chat/styles/chat.css')
const TOKENS = ['slate', 'sage', 'ochre', 'rose', 'violet', 'teal'].map((name) => `var(--c-cat-${name})`)
before(startSsr)
after(stopSsr)

test('IMP-059 (4) .head 안의 세그먼트·탭 묶음 단추에는 .head button의 위 여백이 붙지 않는다', () => {
  assert.match(styles, /\n\.head :is\(\.segmented-tab,\.tabs,\.filter,\.compose-tabs\)>button\{margin-top:0\}/)
})

test('IMP-059 (6) 채팅 머리의 검색·새 대화는 한 묶음이라 같은 줄·같은 높이이고, 터치에서는 --hit-min이다', () => {
  assert.match(read('features/chat/views/ChatWorkspace.vue'), /<div class="chat-head-actions">\s*<button class="chat-detail-button"[^\n]*\n\s*<button class="chat-primary"[^\n]*\n\s*<\/div>\s*<\/header>/)
  assert.match(chat, /\n\.chat-head-actions \{[^}]*display: flex;[^}]*align-items: stretch;[^}]*margin-left: auto/)
  assert.match(chat, /@media \(hover: none\), \(pointer: coarse\) \{[^@]*\.chat-head-actions button \{ min-height: var\(--hit-min\); \}/)
  assert.doesNotMatch(chat, /\.chat-page-head>\.chat-primary|\.chat-page-head \.chat-primary \{[^}]*margin-top/) // 한 단추만 내리던 여백
})

test('IMP-059 (7) 태그 칩은 터치 기기에서 --hit-min 높이이고 메시지 태그 사이는 8px이다', () => {
  assert.match(styles, /@media \(hover: none\), \(pointer: coarse\)\{\.tag-chip\{min-height:var\(--hit-min\)\}\}/)
  assert.match(chat, /\.chat-message-tags \{ display: flex; flex-wrap: wrap; gap: var\(--sp-8\); \}/)
})

test('IMP-059 (9) 쓰지 않는 검색 결과 규칙은 없다', () => {
  assert.doesNotMatch(styles, /\.search-result/)
})

test('IMP-039 (3) 카테고리 견본과 예시 색은 분류색 6종이고, 견본은 이름과 선택 상태를 알린다', async () => {
  const { vm } = await mount('views/settings/SettingsCategoryView.vue')
  assert.deepEqual(vm.SWATCHES.map((s) => s.base), TOKENS)
  assert.deepEqual(vm.cats.filter((c) => !TOKENS.includes(c.color)), [])
  vm.openAdd()
  assert.equal(vm.draft.color, TOKENS[0])
  const view = read('views/settings/SettingsCategoryView.vue')
  assert.match(view, /:aria-label="tr\(s\.name\)"/)
  assert.match(view, /:aria-pressed="draft\.color === s\.base"/)
})

test('IMP-039 (4) 일정 색 목록은 분류색 6종이고, 이미 저장된 hex 색은 고쳐 저장해도 그대로다', async () => {
  const { events } = await load('store/appState.js')
  const backup = events.value
  try {
    events.value = [{ id: 41, title: '주간 회의', startDate: '2026-11-23', endDate: '2026-11-23', startTime: '10:00', endTime: '11:00', time: '10:00', date: '2026-11-23 10:00', category: '업무', tag: '업무', state: '예정', color: '#c25b82', body: '', attendeeIds: [] }]
    const { vm } = await mount('views/events/EventListView.vue', {}, '/events?id=41')
    assert.deepEqual(vm.COLOR_PRESETS.map((c) => c.base), TOKENS)
    assert.equal(vm.detailDraft.color, '#c25b82')
    vm.detailDraft.title = '바꾼 제목'
    vm.saveDetail()
    for (let i = 0; i < 20 && events.value[0].title !== '바꾼 제목'; i++) await new Promise((resolve) => setTimeout(resolve, 5))
    assert.equal(events.value[0].title, '바꾼 제목')
    assert.equal(events.value[0].color, '#c25b82')
  } finally { events.value = backup }
})
