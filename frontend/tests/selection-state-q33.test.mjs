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

// 선택 상태를 화면 낭독기에도 알린다(PR-11 후속). 속성 값은 .selected 클래스와 같은 조건이어야 한다.
const openTags = (file, pattern) => src(file).match(pattern) ?? []
const has = (tag, ...attrs) => { for (const attr of attrs) assert.ok(tag?.includes(attr), `${attr} 없음: ${tag}`) }
// 속성 값의 `=>`·`>`에서 끊기지 않도록 따옴표 값을 통째로 건너뛴다.
const tag = (name, cls) => new RegExp(`<${name}(?=[^>]*?${cls})(?:[^>"]|"[^"]*")*>`, 'g')

test('보기 바꾸기 버튼은 .selected와 같은 조건의 aria-pressed를 둔다', () => {
  for (const [file, pattern, condition] of [
    ['views/settings/SettingsFormStyleView.vue', /<button v-for="d in domains"(?:[^>"]|"[^"]*")*>/g, 'editingDomain === d'],
    ['views/stats/StatsCategoryView.vue', tag('button', 'class="cat-compare"'), 'active === c.label'],
  ]) has(openTags(file, pattern)[0], `:class="{ selected: ${condition} }"`, `:aria-pressed="${condition}"`)
})

const RADIO_GROUPS = [
  ['views/settings/SettingsEnvView.vue', 'density-picker', 0, '화면 밀도', 'appearance.density === key', '../../utils/radioKeys.mjs'],
  ['components/CommunityCreateModal.vue', 'policy-row', 0, '공개 설정', 'draft.visibility === v.id', '../utils/radioKeys.mjs'],
  ['components/CommunityCreateModal.vue', 'policy-row', 1, '가입 정책', 'draft.joinPolicy === j.id', '../utils/radioKeys.mjs'],
]
for (const [file, cls, index, name, condition, path] of RADIO_GROUPS) {
  test(`${name} 묶음은 radiogroup·radio·aria-checked·roving tabindex·화살표 키를 둔다`, () => {
    const group = src(file).split(new RegExp(`(?=<div class="${cls}")`)).slice(1)[index]?.split('</div>')[0]
    has(group?.match(tag('div', `class="${cls}"`))?.[0], 'role="radiogroup"', `:aria-label="tr('${name}')"`, '@keydown="radioKeys"')
    const button = group?.match(tag('button', 'role="radio"'))?.[0]
    assert.ok(button, `role="radio" 버튼 태그 없음: ${group}`)
    has(button, 'type="button"', 'role="radio"', `:class="{ selected: ${condition} }"`, `:aria-checked="${condition}"`, `:tabindex="${condition} ? 0 : -1"`)
    has(src(file), `import { radioKeys } from '${path}'`)
  })
}

function pressKey(key, from, extra = {}) {
  const log = []
  const items = [0, 1, 2].map(i => ({ focus: () => log.push(`focus ${i}`), click: () => log.push(`click ${i}`) }))
  return import('../src/utils/radioKeys.mjs').then(({ radioKeys }) => {
    radioKeys({ key, ...extra, target: items[from], currentTarget: { querySelectorAll: () => items }, preventDefault: () => log.push('prevent') })
    return log
  })
}

test('radioKeys는 화살표로 옮겨 고르고 양 끝에서 돌아간다', async () => {
  for (const [key, from, to] of [['ArrowRight', 0, 1], ['ArrowDown', 2, 0], ['ArrowLeft', 0, 2], ['ArrowUp', 1, 0]])
    assert.deepEqual(await pressKey(key, from), ['prevent', `focus ${to}`, `click ${to}`], `${key} ${from}`)
})

test('radioKeys는 보조키와 함께 누른 화살표와 다른 키를 그대로 둔다', async () => {
  for (const extra of [{ altKey: true }, { ctrlKey: true }, { metaKey: true }]) assert.deepEqual(await pressKey('ArrowLeft', 0, extra), [])
  for (const key of ['Tab', 'Enter', ' ', 'a']) assert.deepEqual(await pressKey(key, 0), [])
})
