// 통계 도넛: 조각 사이 표면색 틈, 네 모드에서 이웃 조각의 실제 색이 다름, 범례가 같은 색·이름·값을 유지하는지 검사한다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import postcss from 'postcss'
import { contrast, isHex } from '../src/utils/colorTheme.mjs'

const read = (file) => readFileSync(new URL('../src/' + file, import.meta.url), 'utf8')
const view = read('views/stats/StatsBoardView.vue')
const block = view.slice(view.indexOf('const CATEGORIES'), view.indexOf('const WEEKDAYS'))
const { CATEGORIES, donutStops, share } = new Function('computed', 'scale', block + '\nreturn { CATEGORIES, donutStops, share: typeof share === "function" ? share : null }')((f) => ({ value: f() }), { value: 1 })

const rules = []
postcss.parse(read('design-system/tokens.css')).walkRules((rule) => rules.push(rule))
/** 그 모드에서 var(--이름)이 가리키는 실제 값: :root 블록을 깔고 모드 블록으로 덮은 뒤 별칭을 따라간다 */
function resolver(mode) {
  const vars = {}
  for (const selector of [':root', `[data-theme="${mode}"]`]) for (const rule of rules.filter((r) => r.selectors.includes(selector))) rule.walkDecls(/^--/, (d) => { vars[d.prop] = d.value })
  const resolve = (value) => { const alias = value.match(/^var\((--[\w-]+)\)$/); return alias ? resolve(vars[alias[1]]) : value }
  return resolve
}

test('조각 색은 토큰만 쓰고 신호색·상태색이 아니다', () => {
  for (const c of CATEGORIES) {
    assert.match(c.color, /^var\(--color-[\w-]+\)$/, c.label)
    assert.doesNotMatch(c.color, /signal|status|success|warning|danger|info/, c.label)
  }
})

for (const mode of ['light', 'dark', 'contrast', 'pastel']) test(`${mode}: 이웃 조각(마지막과 첫 조각 포함)의 색이 다르고, 네 조각이 모두 다른 색이고 표면과 3:1 이상이다`, () => {
  const resolve = resolver(mode)
  const colors = CATEGORIES.map((c) => resolve(c.color))
  assert.ok(colors.every(isHex), colors.join(' '))
  colors.forEach((color, i) => assert.notEqual(color.toLowerCase(), colors[(i + 1) % colors.length].toLowerCase(), `${CATEGORIES[i].label} 다음 조각`))
  // 맞닿지 않아도 범례 표식이 같으면 안 된다(고대비의 공부·휴식)
  assert.equal(new Set(colors.map((color) => color.toLowerCase())).size, colors.length, colors.join(' '))
  CATEGORIES.forEach((c, i) => assert.ok(contrast(colors[i], resolve('var(--color-card)')) >= 3, `${c.label} ${colors[i]}`))
})

test('조각마다 뒤에 표면색(--color-card) 틈이 있고 원 전체가 빈틈없이 이어진다', () => {
  const stops = [...donutStops.value.matchAll(/(var\([^)]*\)) ([\d.]+)% ([\d.]+)%/g)].map(([, color, from, to]) => ({ color, from: Number(from), to: Number(to) }))
  assert.equal(stops.length, CATEGORIES.length * 2, donutStops.value)
  stops.forEach((s, i) => {
    assert.equal(s.color, i % 2 ? 'var(--color-card)' : CATEGORIES[i / 2].color)
    assert.equal(s.from, i ? stops[i - 1].to : 0)
    if (i % 2) assert.ok(s.to - s.from >= 0.8 && s.to - s.from <= 2, `틈 ${s.to - s.from}%`)
  })
  assert.equal(stops.at(-1).to, 100)
})

test('범례는 조각과 같은 색을 쓰고 이름과 값을 함께 보인다', () => {
  assert.match(view, /<li v-for="c in CATEGORIES"[^>]*>\s*<i :style="\{ background: c\.color \}"><\/i>\{\{ tr\(c\.label\) \}\}\s*<b class="figure">\{\{[^}]*share\(c\)[^}]*\}\}%<\/b>/)
})

test('범례 비율은 항목 합에 대한 몫이라 합이 100%다', () => {
  assert.ok(share, 'share 함수')
  assert.deepEqual(CATEGORIES.map((c) => Math.round(share(c))), [42, 22, 18, 18])
})
