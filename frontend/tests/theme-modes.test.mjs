// 라이트·다크·고대비 세 모드의 --c-* 값이 DESIGN_SYSTEM 2절 그대로이고, 실제 대비 비율이 기준(글자 4.5, 조작 경계 3)을 넘는지 검사한다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import postcss from 'postcss'
import { contrast, isHex, luminance } from '../src/utils/colorTheme.mjs'

const read = file => readFileSync(new URL('../src/' + file, import.meta.url), 'utf8')
const rules = []
postcss.parse(read('design-system/tokens.css')).walkRules(rule => rules.push(rule))

/** 그 모드를 직접 가리키는 블록(:root 제외)에서 정의한 --c-* 값. 미리보기처럼 안쪽 요소에 data-theme을 달아도 이 값만으로 완결돼야 한다. */
function ownTokens(mode) {
  const out = {}
  for (const rule of rules.filter(r => r.selectors.includes(`[data-theme="${mode}"]`))) rule.walkDecls(/^--c-/, d => { out[d.prop.slice(4)] = d.value })
  return out
}
/** :root(라이트) 값을 깔고 그 모드 블록 값을 덮어쓴 결과 */
function tokensFor(mode) {
  const out = {}
  for (const rule of rules.filter(r => r.selectors.includes(':root'))) rule.walkDecls(/^--c-/, d => { out[d.prop.slice(4)] = d.value })
  return { ...out, ...ownTokens(mode) }
}

test('대비 계산은 WCAG 공식 그대로다', () => {
  assert.ok(Math.abs(contrast('#000000', '#ffffff') - 21) < 0.01)
  assert.ok(Math.abs(contrast('#18191A', '#F7F7F6') - 16.42) < 0.01, 'DESIGN_SYSTEM 2-2 실측값')
  assert.equal(contrast('#123456', '#123456'), 1)
  assert.equal(luminance('#ffffff'), 1)
  assert.equal(isHex('#2F5D46'), true)
  assert.equal(isHex('2f5d46'), false)
  assert.equal(isHex('#2f5d4'), false)
})

for (const mode of ['light', 'dark', 'contrast']) test(`${mode}: 글자 4.5, 조작 경계 3`, () => {
  const c = tokensFor(mode)
  for (const [fg, bg] of [['ink','canvas'],['ink','surface'],['muted','surface'],['signal','surface'],['on-signal','signal'],['on-ink','ink'],['success','surface'],['warning','surface'],['danger','surface'],['info','surface'],
    ['muted','canvas'],['muted','surface-sunken'],['ink-2','surface'],['on-signal','signal-hover'],['on-ink','ink-2'],['signal','signal-tint'],['ink','plan-fill']])
    assert.ok(contrast(c[fg], c[bg]) >= 4.5, `${mode} ${fg}/${bg} ${c[fg]} ${c[bg]}`)
  for (const [fg, bg] of [['line-strong','surface'],['plan','canvas'],['line-strong','canvas'],['plan','surface']]) assert.ok(contrast(c[fg], c[bg]) >= 3, `${mode} ${fg}/${bg}`)
  for (const cat of ['slate', 'sage', 'ochre', 'rose', 'violet', 'teal']) assert.ok(contrast(c['cat-' + cat], c.surface) >= 3, `${mode} cat-${cat}`)
})

test('모드 블록마다 같은 --c-* 이름을 모두 정의한다(안쪽 미리보기가 바깥 모드 값을 물려받지 않게)', () => {
  const light = Object.keys(ownTokens('light')).sort()
  assert.ok(light.length >= 25, `라이트 키 ${light.length}`)
  for (const mode of ['dark', 'contrast']) assert.deepEqual(Object.keys(ownTokens(mode)).sort(), light, mode)
  for (const mode of ['light', 'dark', 'contrast']) for (const [key, value] of Object.entries(ownTokens(mode))) if (key !== 'scrim') assert.ok(isHex(value), `${mode} ${key}: ${value}`)
})

test('라이트 값은 DESIGN_SYSTEM §2 그대로', () => { assert.equal(tokensFor('light').signal, '#B8430C'); assert.equal(tokensFor('light').canvas, '#F7F7F6'); assert.equal(tokensFor('dark').signal, '#FF7A45') })
test('다크·고대비 대표 값도 §2 그대로', () => {
  assert.equal(tokensFor('dark').danger, '#FFB3C6')
  assert.equal(tokensFor('contrast').ink, '#000000')
  assert.equal(tokensFor('contrast').signal, '#B23C00')
  assert.equal(tokensFor('contrast')['on-ink'], '#FFFFFF')
})
test('JetBrains Mono를 불러오지 않는다', () => { assert.doesNotMatch(read('styles.css'), /JetBrains/) })
test('applyTheme은 data-theme만 정하고 색을 주입하지 않는다', () => { assert.doesNotMatch(read('store/theme.js'), /setProperty\(/) })
