// iOS 날짜·시간 입력 폭(.input-field): appearance·min-width 보정이 iOS WebKit 전용 블록에만 있는지 검사한다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import postcss from 'postcss'

const css = postcss.parse(readFileSync(new URL('../src/design-system/components.css', import.meta.url), 'utf8'))
const TYPES = ['date', 'time', 'datetime-local', 'month', 'week']
const inIosBlock = node => {
  for (let p = node.parent; p; p = p.parent) if (p.type === 'atrule' && p.name === 'supports' && p.params.replace(/\s+/g, '') === '(-webkit-touch-callout:none)') return true
  return false
}
const rules = []
css.walkRules(r => { rules.push(r) })
const targetsDate = r => new RegExp(`type=['"]?(${TYPES.join('|')})\\b|date-and-time`).test(r.selector)
const decls = r => Object.fromEntries((r?.nodes ?? []).filter(n => n.type === 'decl').map(d => [d.prop, d.value]))
const iosRule = match => rules.find(r => inIosBlock(r) && r.selector.startsWith('.input-field ') && match(r.selector))

test('.input-field의 날짜·시간 입력은 iOS WebKit에서만 appearance를 끄고 min-width 8em을 둔다', () => {
  const d = decls(iosRule(s => TYPES.every(t => s.includes(`[type='${t}']`))))
  assert.equal(d['min-width'], '8em')
  assert.equal(d['-webkit-appearance'], 'none')
  assert.equal(d.appearance, 'none')
  assert.equal(decls(iosRule(s => s.includes('::-webkit-date-and-time-value')))['text-align'], 'left')
})

test('iOS 블록 밖에는 날짜·시간 입력의 appearance 규칙이 없다(데스크톱 모양 유지)', () => {
  const outside = rules.filter(r => !inIosBlock(r) && targetsDate(r) && ('appearance' in decls(r) || '-webkit-appearance' in decls(r)))
  assert.deepEqual(outside.map(r => r.selector), [])
})
