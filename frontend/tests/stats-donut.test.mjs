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
const ALL = [...LABELS, '개인', '가족', '기타', '미분류']
// 일간 통계는 로그인한 내 기록만 그려 stats-screens.test.mjs가 본다
const VIEWS = ['views/stats/StatsBoardView.vue', 'views/planner/PlannerMonthlyView.vue']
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
  assert.deepEqual(Object.keys(CATEGORY_COLORS), ALL)
  for (const [label, color] of Object.entries(CATEGORY_COLORS)) {
    assert.match(color, /^var\(--(color|c-cat)-[\w-]+\)$/, label)
    assert.doesNotMatch(color, /signal|status|success|warning|danger|info/, label)
  }
})

for (const mode of ['light', 'dark', 'contrast', 'pastel']) test(`${mode}: 분류 조각이 모두 다른 색이고 표면과 3:1 이상이다`, async () => {
  const { CATEGORY_COLORS } = await helper()
  const resolve = resolver(mode)
  const colors = ALL.map((label) => resolve(CATEGORY_COLORS[label]))
  assert.ok(colors.every(isHex), colors.join(' '))
  assert.equal(new Set(colors.map((color) => color.toLowerCase())).size, colors.length, colors.join(' '))
  colors.forEach((color, i) => assert.ok(contrast(color, resolve('var(--color-card)')) >= 3, `${ALL[i]} ${color}`))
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

test('지금 네 분류의 도넛 문자열은 그대로다', async () => {
  const { REST_STRIPE, donutBackground } = await helper()
  assert.equal(donutBackground([42, 22, 18, 18].map((value, i) => ({ label: LABELS[i], value }))),
    'conic-gradient(var(--color-content-slate) 0.0% 41.0%, var(--color-card) 41.0% 42.0%, var(--color-foreground) 42.0% 63.0%, var(--color-card) 63.0% 64.0%, '
    + 'var(--color-content-ochre) 64.0% 81.0%, var(--color-card) 81.0% 82.0%, transparent 82.0% 99.0%, var(--color-card) 99.0% 100.0%), ' + REST_STRIPE)
})

test('합계 0은 NaN 없이 none이고, 1%보다 작은 조각과 0인 조각도 끝이 시작보다 앞서지 않는다', async () => {
  const { donutBackground } = await helper()
  assert.equal(donutBackground([]), 'none')
  assert.equal(donutBackground([{ label: '업무', value: 0 }]), 'none')
  const background = donutBackground([{ label: '업무', value: 995 }, { label: '공부', value: 0 }, { label: '건강', value: 5 }, { label: '처음 보는 분류', value: 1 }])
  assert.doesNotMatch(background, /NaN|undefined|--color-foreground/)
  const stops = [...background.split(', repeating-linear-gradient')[0].matchAll(/([\d.]+)% ([\d.]+)%/g)].map(([, from, to]) => [Number(from), Number(to)])
  assert.equal(stops.length, 6)
  stops.forEach(([from, to], i) => { assert.ok(to >= from, background); if (i) assert.equal(from, stops[i - 1][1]) })
})

test('모르는 이름은 이 도넛에서 남는 색을 큰 것부터 받고, 모자라면 작은 것과 기타를 그 외로 묶는다', async () => {
  const { CATEGORY_COLORS, groupSlices, donutBackground, legendMark, colorOf } = await helper()
  assert.equal(colorOf('운동'), CATEGORY_COLORS.기타)
  assert.equal(colorOf('constructor'), CATEGORY_COLORS.기타)
  assert.equal(legendMark('운동'), CATEGORY_COLORS.기타)
  const two = groupSlices([{ label: '독서', value: 10 }, { label: '업무', value: 50 }, { label: '운동', value: 40 }, { label: '공부', value: 0 }])
  assert.deepEqual(two.map((s) => s.label), ['업무', '운동', '독서'])
  assert.equal(new Set(two.map((s) => s.mark)).size, 3)
  assert.ok(donutBackground(two).includes(two[1].color + ' '))
  const many = groupSlices(['업무', '개인', '가족', '기타', 'a', 'b', 'c'].map((label, i) => ({ label, value: 70 - i * 10 })))
  assert.deepEqual(many.map((s) => [s.label, s.value]), [['업무', 70], ['개인', 60], ['가족', 50], ['a', 30], ['그 외', 40 + 20 + 10]])
  assert.deepEqual(groupSlices([]), [])
  const own = groupSlices(['그 외', 'a', 'b', 'c', 'd', 'e'].map((label, i) => ({ label, value: 60 - i * 10 })))
  assert.deepEqual(own.map((s) => [s.label, s.value]), [['a', 50], ['b', 40], ['c', 30], ['그 외', 60 + 20 + 10]], '사용자가 지은 "그 외"는 묶음에 합친다')
})

test('어떤 분류 조합이어도 한 도넛의 조각은 색이 겹치지 않고 합계가 그대로다', async () => {
  const { groupSlices } = await helper()
  for (let mask = 0; mask < 1 << ALL.length; mask++) for (let unknown = 0; unknown <= 6; unknown++) {
    const input = [...ALL.filter((_, i) => mask & (1 << i)), ...Array.from({ length: unknown }, (_, i) => '내 분류 ' + i)].map((label, i) => ({ label, value: i + 1 }))
    const grouped = groupSlices(input)
    const message = input.map((s) => s.label).join()
    assert.equal(new Set(grouped.map((s) => s.mark)).size, grouped.length, message)
    assert.ok(grouped.every((s) => s.mark && s.color), message)
    assert.equal(grouped.reduce((n, s) => n + s.value, 0), input.reduce((n, s) => n + s.value, 0), message)
  }
})

// 통계 보드는 예시 값 대신 내 기록만 보인다. 그 도넛과 범례는 stats-godlife.test.mjs에서 본다
for (const view of VIEWS.filter((v) => v !== 'views/stats/StatsBoardView.vue')) test(`${view}: 도넛과 범례가 같은 표시를 쓰고 이름과 값을 함께 보인다`, async () => {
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
