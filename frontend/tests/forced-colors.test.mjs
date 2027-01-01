// 강제 색 모드(Windows 고대비)에서 배경·그림자로만 그린 상태(스위치·선택 표식·실제 기록 채움·지금선)를 시스템 색으로 다시 그리는지 검사한다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import postcss from 'postcss'

const css = readFileSync(new URL('../src/design-system/components.css', import.meta.url), 'utf8')
function forcedRules() {
  const rules = []
  postcss.parse(css).walkAtRules('media', (at) => {
    if (at.params.replace(/\s/g, '') !== '(forced-colors:active)') return
    at.walkRules((rule) => { rules.push({ selectors: rule.selectors.map((s) => s.replace(/\s+/g, ' ')), decls: Object.fromEntries(rule.nodes.filter((n) => n.type === 'decl').map((d) => [d.prop, d.value])) }) })
  })
  return rules
}
const find = (selector) => forcedRules().filter((r) => r.selectors.includes(selector)).reduce((all, r) => ({ ...all, ...r.decls }), {})
const SYSTEM = /^(Canvas|CanvasText|Highlight|HighlightText|GrayText|ButtonText|ButtonFace|LinkText)$/

test('강제 색 블록이 design-system/components.css에 한 곳 있다', () => {
  assert.ok(forcedRules().length > 0)
  assert.equal((css.match(/@media \(forced-colors: active\)/g) ?? []).length, 1)
})
test('스위치: 손잡이와 켜짐 면을 시스템 색으로 그린다(켜짐·꺼짐이 다르다)', () => {
  assert.equal(find(':root .toggle')['forced-color-adjust'] ?? find(':root .toggle em')['forced-color-adjust'], 'none')
  assert.match(find(':root .toggle em').background, SYSTEM)
  const off = find(':root .toggle').background, on = find(':root .toggle.on').background
  assert.match(off, SYSTEM); assert.match(on, SYSTEM); assert.notEqual(on, off)
  assert.notEqual(find(':root .toggle.on em').background, find(':root .toggle em').background)
})
test('선택 표식: 탭 바·탭·목록 행 막대, 세그먼트·눌린 아이콘 버튼, 레일·사이드바 현재 위치', () => {
  for (const s of [':root .tab-item[aria-current="page"]::before', ':root .tb-tab[aria-selected="true"]::after', ':root .tb-row[data-selected="true"]::before']) {
    const d = find(s); assert.equal(d['forced-color-adjust'], 'none', s); assert.equal(d.background, 'Highlight', s)
  }
  for (const s of [':root .tb-segment:is([aria-checked="true"], [aria-current="page"])', ':root .tb-icon-button[aria-pressed="true"]']) {
    const d = find(s); assert.equal(d['forced-color-adjust'], 'none', s); assert.equal(d.background, 'Highlight', s); assert.equal(d.color, 'HighlightText', s)
  }
  assert.match(find(':root .rail-item[aria-current="page"] .rail-pill').outline ?? '', /2px solid Highlight/)
})
test('사이드바 현재 위치는 포커스 링(outline)과 겹치지 않게 막대로 그린다', () => {
  // outline으로 그리면 포커스 링과 모양이 같아, 현재 메뉴에 포커스가 와도 변화가 없고 다른 메뉴의 포커스가 현재 위치처럼 보인다
  const link = find(':root .sidebar .nav-link[aria-current="page"]')
  assert.equal(link.outline, undefined)
  assert.equal(link['forced-color-adjust'], undefined, '링크 전체의 강제 색 보정은 끄지 않는다(아이콘·글자는 시스템 색을 따른다)')
  const bar = find(':root .sidebar .nav-link[aria-current="page"]::before')
  assert.equal(bar['forced-color-adjust'], 'none'); assert.equal(bar.background, 'Highlight')
})
test('포커스 링은 시스템 강조색, 실제 기록은 실선 윤곽(계획 점선과 구분), 지금선은 강조색', () => {
  assert.equal(find(':root :focus-visible')['outline-color'], 'Highlight')
  for (const s of [':root .tl-actual', ':root .tl-key-actual']) assert.equal(find(s).border, '2px solid CanvasText', s)
  assert.equal(find(':root .tl-recording').border, '2px solid Highlight')
  for (const s of [':root .tl-now', ':root .tl-now::before']) { const d = find(s); assert.equal(d['forced-color-adjust'], 'none', s); assert.equal(d.background, 'Highlight', s) }
})
// 배경색으로만 그린 손잡이는 강제 색에서 바탕과 같아진다. 끌어 닫는 자리가 보여야 한다(DEC-316)
test('바텀 시트의 손잡이는 강제 색에서도 보인다', () => {
  assert.equal(find(':root .tb-sheet-handle').background, 'CanvasText')
})
