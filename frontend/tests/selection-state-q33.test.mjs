// 선택 상태를 DESIGN.md accent 방식(accent-soft 배경 + accent 테두리·글자)으로 통일했는지 확인한다(Q-33).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import postcss from 'postcss'

const src = file => readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8')
const vueStyle = file => src(file).match(/<style[^>]*>([\s\S]*?)<\/style>/)[1]
const SOURCES = { 'styles.css': src('styles.css'), 'interaction.css': src('interaction.css'), 'chat.css': src('features/chat/styles/chat.css'), 'RepeatSettings.vue': vueStyle('components/RepeatSettings.vue') }

// 선택자와 정확히 일치하는 규칙 본문을 모은다. 파일 순서대로라 마지막 값이 실제로 적용된다.
function bodies(selector) {
  const found = []
  for (const [file, css] of Object.entries(SOURCES)) {
    postcss.parse(css).walkRules(rule => {
      if (rule.selectors.map(s => s.replace(/\s+/g, ' ').trim()).includes(selector)) found.push({ file, text: rule.nodes.map(n => `${n.prop}:${n.value}`).join(';') })
    })
  }
  assert.ok(found.length, `${selector} 규칙을 찾지 못했다`)
  return found
}
const decl = (text, prop) => text.split(';').filter(d => d.startsWith(`${prop}:`)).map(d => d.slice(prop.length + 1)).pop()

const FILL = ['.domain-tabs button.selected', '.day-picker button.selected', '.cat-compare.selected', '.tag-chip.selected', '.repeat-weekdays button[aria-pressed="true"]']
const OUTLINE = ['.density-picker button.selected', '.ai-providers button.selected', '.policy-row button.selected']

for (const selector of [...FILL, ...OUTLINE, '.theme-card.selected', '.accent-chip.selected', '.tag.selected', '.switch.on', '.chat-mention-picker [aria-selected="true"]']) {
  test(`${selector}는 foreground 채움·테두리를 쓰지 않는다`, () => {
    for (const { file, text } of bodies(selector)) assert.doesNotMatch(text, /--color-foreground|--color-on-primary/, `${file}: ${text}`)
  })
}

for (const selector of FILL) {
  test(`${selector}는 accent-soft 배경 + accent 테두리·글자다`, () => {
    for (const { file, text } of bodies(selector)) {
      assert.equal(decl(text, 'background'), 'var(--color-accent-soft)', file)
      assert.equal(decl(text, 'border-color'), 'var(--color-accent)', file)
      assert.equal(decl(text, 'color'), 'var(--color-accent)', file)
    }
  })
}

for (const selector of OUTLINE) {
  test(`${selector}는 accent 테두리 + accent-soft 배경이다`, () => {
    for (const { file, text } of bodies(selector)) {
      assert.equal(decl(text, 'border-color'), 'var(--color-accent)', file)
      assert.equal(decl(text, 'background'), 'var(--color-accent-soft)', file)
    }
  })
}

test('테마 카드는 accent 테두리 + accent-soft 배경, 색상 칩·태그는 accent 테두리다', () => {
  for (const { text } of bodies('.theme-card.selected')) { assert.equal(decl(text, 'border-color'), 'var(--color-accent)'); assert.equal(decl(text, 'background'), 'var(--color-accent-soft)') }
  for (const { text } of bodies('.accent-chip.selected')) assert.equal(decl(text, 'border-color'), 'var(--color-accent)')
  for (const { text } of bodies('.tag.selected')) assert.match(text, /border:1px solid var\(--color-accent\)/)
})

test('멘션 후보 선택은 accent-soft 배경 + accent 글자 + accent 표식이다', () => {
  const { text } = bodies('.chat-mention-picker [aria-selected="true"]').pop()
  assert.equal(decl(text, 'background'), 'var(--color-accent-soft)')
  assert.equal(decl(text, 'color'), 'var(--color-accent)')
  assert.match(decl(text, 'box-shadow'), /inset 2px 0 0 var\(--color-accent\)/)
})

test('스위치 켜짐은 accent 채움이고 손잡이 위치가 색 외 신호다', () => {
  assert.equal(decl(bodies('.switch.on').pop().text, 'background'), 'var(--color-accent)')
  assert.equal(decl(bodies('.switch.on i').pop().text, 'left'), '18px')
})

test('모달 체크박스·라디오 accent-color는 accent다', () => {
  const { text } = bodies('.modal-card input:is([type="checkbox"], [type="radio"])').pop()
  assert.equal(decl(text, 'accent-color'), 'var(--color-accent)')
})

test('굵기 또는 aria로 색 외 신호를 둔 선택 칩은 font-weight 600이다', () => {
  for (const selector of ['.domain-tabs button.selected', '.day-picker button.selected', '.cat-compare.selected', '.accent-chip.selected', '.repeat-weekdays button[aria-pressed="true"]'])
    assert.equal(decl(bodies(selector).pop().text, 'font-weight'), '600', selector)
})

test('개수 배지는 선택 상태가 아니므로 foreground를 유지한다', () => {
  for (const selector of ['.icon-badge em', '.chat-unread']) assert.equal(decl(bodies(selector)[0].text, 'background'), 'var(--color-foreground)', selector)
})

test('선택된 태그 칩의 개수 글자는 accent 글자이고 투명도를 낮추지 않는다(대비 4.5:1)', () => {
  const rules = bodies('.tag-chip.selected em')
  assert.equal(decl(rules.at(-1).text, 'color'), 'var(--color-accent)')
  for (const { file, text } of rules) assert.ok(Number(decl(text, 'opacity') ?? 1) >= 1, `${file}: ${text}`)
})

test('선택된 태그 칩은 안쪽 테두리와 aria-pressed로 색 외 신호를 둔다', () => {
  assert.match(decl(bodies('.tag-chip.selected').pop().text, 'box-shadow'), /inset 0 0 0 1px var\(--color-accent\)/)
  assert.match(readFileSync(new URL('../src/views/work/WorkWikiView.vue', import.meta.url), 'utf8'), /class="tag-chip"[^>]*:aria-pressed="activeTag === t\.tag"/)
})

test('토글 스위치 켜짐은 accent 채움이고 손잡이는 on-accent다', () => {
  assert.equal(decl(bodies('.toggle.on').pop().text, 'background'), 'var(--color-accent)')
  assert.equal(decl(bodies('.toggle.on').pop().text, 'border-color'), 'var(--color-accent)')
  assert.equal(decl(bodies('.toggle.on em').pop().text, 'background'), 'var(--color-on-accent)')
})

test('채팅 태그 구름 선택은 accent 테두리·accent-soft 배경·accent 글자·600이다', () => {
  const { text } = bodies('.chat-tag-cloud button[aria-pressed=true]').pop()
  assert.equal(decl(text, 'border-color'), 'var(--color-accent)')
  assert.equal(decl(text, 'background'), 'var(--color-accent-soft)')
  assert.equal(decl(text, 'color'), 'var(--color-accent)')
  assert.equal(decl(text, 'font-weight'), '600')
})
