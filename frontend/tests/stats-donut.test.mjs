// 카테고리 도넛 세 곳: 조각 사이 표면색 틈, 네 모드에서 조각 색이 모두 다름, '휴식' 줄무늬(DEC-125·DEC-164), 범례가 같은 표시·이름·값을 보이는지 검사한다.
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import postcss from 'postcss'
import { contrast, isHex } from '../src/utils/colorTheme.mjs'
import { startSsr, stopSsr, render } from './helpers/ssr.mjs'

before(startSsr)
after(stopSsr)

const read = (file) => readFileSync(new URL('../src/' + file, import.meta.url), 'utf8')
const LABELS = ['업무', '공부', '건강', '휴식']
const VIEWS = ['views/stats/StatsBoardView.vue', 'views/stats/StatsDailyView.vue', 'views/planner/PlannerMonthlyView.vue']
const helper = () => import('../src/design-system/donut.mjs')

const rules = []
postcss.parse(read('design-system/tokens.css')).walkRules((rule) => rules.push(rule))
/** 그 모드에서 var(--이름)이 가리키는 실제 값: :root 블록을 깔고 모드 블록으로 덮은 뒤 별칭을 따라간다 */
function resolver(mode) {
  const vars = {}
  for (const selector of [':root', `[data-theme="${mode}"]`]) for (const rule of rules.filter((r) => r.selectors.includes(selector))) rule.walkDecls(/^--/, (d) => { vars[d.prop] = d.value })
  const resolve = (value) => { const alias = value.match(/^var\((--[\w-]+)\)$/); return alias ? resolve(vars[alias[1]]) : value }
  return resolve
}

test('조각 색은 토큰만 쓰고 신호색·상태색이 아니다', async () => {
  const { CATEGORY_COLORS } = await helper()
  assert.deepEqual(Object.keys(CATEGORY_COLORS), LABELS)
  for (const [label, color] of Object.entries(CATEGORY_COLORS)) {
    assert.match(color, /^var\(--color-[\w-]+\)$/, label)
    assert.doesNotMatch(color, /signal|status|success|warning|danger|info/, label)
  }
})

for (const mode of ['light', 'dark', 'contrast', 'pastel']) test(`${mode}: 네 조각이 모두 다른 색이고 표면과 3:1 이상이다`, async () => {
  const { CATEGORY_COLORS } = await helper()
  const resolve = resolver(mode)
  const colors = LABELS.map((label) => resolve(CATEGORY_COLORS[label]))
  assert.ok(colors.every(isHex), colors.join(' '))
  assert.equal(new Set(colors.map((color) => color.toLowerCase())).size, colors.length, colors.join(' '))
  colors.forEach((color, i) => assert.ok(contrast(color, resolve('var(--color-card)')) >= 3, `${LABELS[i]} ${color}`))
})

test("조각마다 뒤에 표면색 틈이 있고, '휴식' 자리는 비워 줄무늬가 보인다", async () => {
  const { CATEGORY_COLORS, REST_STRIPE, donutBackground, legendMark } = await helper()
  const background = donutBackground([42, 22, 18, 18].map((value, i) => ({ label: LABELS[i], value })))
  assert.ok(background.endsWith(', ' + REST_STRIPE), background)
  const stops = [...background.slice(0, -REST_STRIPE.length).matchAll(/(var\([^)]*\)|transparent) ([\d.]+)% ([\d.]+)%/g)].map(([, color, from, to]) => ({ color, from: Number(from), to: Number(to) }))
  assert.equal(stops.length, LABELS.length * 2, background)
  stops.forEach((s, i) => {
    assert.equal(s.color, i % 2 ? 'var(--color-card)' : i === 6 ? 'transparent' : CATEGORY_COLORS[LABELS[i / 2]])
    assert.equal(s.from, i ? stops[i - 1].to : 0)
    if (i % 2) assert.ok(s.to - s.from >= 0.8 && s.to - s.from <= 2, `틈 ${s.to - s.from}%`)
  })
  assert.equal(stops.at(-1).to, 100)
  // 새 색 없이 기존 토큰 두 개만 번갈아 둔다
  assert.match(REST_STRIPE, /^repeating-linear-gradient\(45deg, var\(--color-muted\) 0 var\(--sp-2\), var\(--color-card\) var\(--sp-2\) var\(--sp-4\)\)$/)
  assert.deepEqual(LABELS.map(legendMark), [...LABELS.slice(0, 3).map((label) => CATEGORY_COLORS[label]), REST_STRIPE])
})

for (const view of VIEWS) test(`${view}: 도넛과 범례가 같은 표시를 쓰고 이름과 값을 함께 보인다`, async () => {
  const { REST_STRIPE, donutBackground, legendMark } = await helper()
  const html = (await render(view)).replace(/<!--.*?-->| data-v-[0-9a-f]+/g, '')
  assert.ok(html.includes(donutBackground([42, 22, 18, 18].map((value, i) => ({ label: LABELS[i], value })))), '도넛 배경(비율 42·22·18·18)')
  for (const label of LABELS) {
    const at = html.indexOf(`<i style="background:${legendMark(label)};"`)
    assert.ok(at >= 0, `${label} 범례 표시`)
    assert.match(html.slice(at, at + 400), new RegExp(`</i>(<span>)?${label}(</span>)?\\s*<b[^>]*>[^<]+</b>`), `${label} 이름과 값`)
  }
  assert.ok(html.includes(REST_STRIPE))
})

test('고대비에서는 범례 표시에 1px ink 테두리를 두른다', () => {
  let found
  postcss.parse(read('styles.css')).walkRules((rule) => {
    if (rule.selector.replace(/\s+/g, ' ') === '[data-theme="contrast"] :is(.donut-legend i, .legend-row i)') found = rule.toString()
  })
  assert.match(found ?? '', /border:\s*1px solid var\(--c-ink\)/)
})
