// iOS 날짜·시간 입력 폭: appearance·min-width 보정이 iOS WebKit 전용 블록에만 있고 .input-field 밖 입력에도 닿는지 검사한다.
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
const decls = r => Object.fromEntries((r?.nodes ?? []).filter(n => n.type === 'decl').map(d => [d.prop, d.value]))
/** 선택자에서 꾸밈을 받는 마지막 조각. 괄호 안에서는 자르지 않는다. */
const subject = selector => {
  let depth = 0, start = 0
  for (const [i, c] of [...selector].entries()) {
    if ('(['.includes(c)) depth++
    else if (')]'.includes(c)) depth--
    else if (!depth && /[\s>+~]/.test(c)) start = i + 1
  }
  return selector.slice(start)
}
/** 선택자 하나가 날짜·시간 입력에 닿는지. 날짜 종류를 모두 :not으로 뺐거나 다른 type만 지정하면 닿지 않는다. */
const hitsDateInput = selector => {
  const target = subject(selector.trim())
  if (target.includes('::')) return target.includes('date-and-time')
  const excluded = [...target.matchAll(/:not\(\[type=['"]?([\w-]+)['"]?\]\)/g)].map(m => m[1])
  if (TYPES.every(t => excluded.includes(t))) return false
  const named = [...target.replace(/:not\(\[[^\]]*\]\)/g, '').matchAll(/\[type=['"]?([\w-]+)['"]?\]/g)].map(m => m[1])
  if (named.length) return named.some(t => TYPES.includes(t))
  return /(?<![\w.#-])input(?![\w-])/.test(target)
}
// 조상 조건 없이 input으로 시작해야 EventDateFields의 <label> 안 입력에도 닿는다
const iosRule = match => rules.find(r => inIosBlock(r) && r.selector.startsWith('input:') && match(r.selector))
const dateRule = () => iosRule(s => TYPES.every(t => s.includes(`[type='${t}']`)))

test('.input-field 밖까지 모든 날짜·시간 입력은 iOS WebKit에서만 appearance를 끄고 min-width 8em을 둔다', () => {
  const rule = dateRule()
  assert.ok(rule, 'iOS 블록에 .input-field 밖 날짜·시간 입력까지 닿는 규칙이 없다')
  const d = decls(rule)
  assert.equal(d['min-width'], '8em')
  assert.equal(d['-webkit-appearance'], 'none')
  assert.equal(d.appearance, 'none')
  assert.equal(decls(iosRule(s => s.includes('::-webkit-date-and-time-value')))['text-align'], 'left')
})

// .input-field 입력 규칙의 min-width: 0과 우선순위가 같아 뒤에 있어야 8em이 이긴다
test('iOS 날짜·시간 규칙은 .input-field 입력 규칙 뒤에 있다', () => {
  const base = rules.findIndex(r => r.selector === '.input-field :is(input, select, textarea)')
  assert.ok(base >= 0)
  assert.ok(rules.indexOf(dateRule()) > base)
})

test('날짜·시간 입력에 닿는 선택자를 가려낸다', () => {
  const all = TYPES.map(t => `:not([type='${t}'])`).join('')
  for (const s of ['input', '.row input', 'input:focus', '.input-field :is(input, select, textarea)', ":is(input:not([type='checkbox']):not([type='radio']), select, textarea)", "input:not([type='date'])", "input[type='time']"]) assert.ok(hitsDateInput(s), s)
  for (const s of ["input:is([type='checkbox'], [type='radio'])", '.tb-modal input[type=checkbox]', '.input-field textarea', '.input-field-help', 'input::placeholder', `input${all}`]) assert.ok(!hitsDateInput(s), s)
})

test('iOS 블록 밖에는 날짜·시간 입력의 appearance 규칙이 없다(데스크톱 모양 유지)', () => {
  const outside = rules.filter(r => !inIosBlock(r) && r.selectors.some(hitsDateInput) && ('appearance' in decls(r) || '-webkit-appearance' in decls(r)))
  assert.deepEqual(outside.map(r => r.selector), [])
})
