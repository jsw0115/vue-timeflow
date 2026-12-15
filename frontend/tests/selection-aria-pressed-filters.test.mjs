// 보기·필터 버튼 묶음(.filter)이 선택 상태를 aria-pressed로도 알리는지, 템플릿을 실제로 그려 확인한다(PR-11 후속).
// 한계: 화면 파일 전체가 아니라 소스에서 잘라 낸 `<div class="filter">…</div>` 블록만 그린다(라우터·저장소를 불러오지 않으려고).
// 블록 안의 :class·:aria-pressed 식은 실제 소스 그대로이고, 값(선택값·목록)만 시험이 setup으로 준다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'

const src = (file) => readFileSync(new URL('../src/' + file, import.meta.url), 'utf8')

// 소스의 `.filter` 블록(index번째)을 그대로 잘라 렌더하고, 버튼마다 [라벨, selected 클래스 여부, aria-pressed 값]을 돌려준다.
async function renderFilter(file, setup, index = 0) {
  const block = src(file).split(/(?=<div class="filter")/).slice(1)[index]?.match(/^[\s\S]*?<\/div>/)?.[0]
  assert.ok(block, `${file}에서 .filter 블록을 못 찾음`)
  const html = await renderToString(createSSRApp({ template: block, setup: () => ({ tr: (text, vars) => (vars ? text.replace(/\{(\w+)\}/g, (_, k) => vars[k]) : text), ...setup }) }))
  return [...html.matchAll(/<button([^>]*)>([\s\S]*?)<\/button>/g)].map(([, attrs, text]) => ({
    text: text.trim(),
    selected: /class="[^"]*\bselected\b/.test(attrs),
    pressed: attrs.match(/aria-pressed="([^"]*)"/)?.[1] ?? null,
  }))
}

// 선택된 버튼은 aria-pressed="true", 나머지는 "false"이고 .selected와 항상 같이 움직인다.
function assertPressedFollowsSelection(buttons, selectedIndex, label) {
  assert.ok(buttons.length > 1, `${label}: 버튼이 둘 이상이어야 함`)
  buttons.forEach((b, i) => {
    assert.equal(b.pressed, i === selectedIndex ? 'true' : 'false', `${label}: ${i}번(${b.text}) aria-pressed`)
    assert.equal(b.selected, i === selectedIndex, `${label}: ${i}번(${b.text}) .selected`)
  })
}

// ---- 묶음 A (Task 2): 단일 파일 .filter ----
const RANGE_LIST = ['이번 주', '이번 달', '올해']
const BATCH_A = [
  { name: 'StatsBoardView 기간', file: 'views/stats/StatsBoardView.vue', values: RANGE_LIST, setup: (v) => ({ RANGES: RANGE_LIST, range: v }) },
  { name: 'StatsCategoryView 분류', file: 'views/stats/StatsCategoryView.vue', values: ['개발', '회의', '운동', '독서'], setup: (v) => ({ CATS: ['개발', '회의', '운동', '독서'].map((label) => ({ label })), active: v }) },
  { name: 'StatsCompareView 기간', file: 'views/stats/StatsCompareView.vue', values: ['day', 'week', 'month'], setup: (v) => ({ RANGES: ['day', 'week', 'month'].map((key) => ({ key, label: key })), range: v }) },
  { name: 'StatsGodlifeView 기간', file: 'views/stats/StatsGodlifeView.vue', values: ['이번 주', '지난주', '이번 달'], setup: (v) => ({ RANGES: ['이번 주', '지난주', '이번 달'], range: v }) },
  { name: 'TrashView 종류', file: 'views/trash/TrashView.vue', values: ['전체', '일정', '할 일', '메모'], setup: (v) => ({ TYPES: ['전체', '일정', '할 일', '메모'], filter: v, countOf: () => 2 }) },
  { name: 'AdminBillingView 상태', file: 'views/admin/AdminBillingView.vue', values: ['전체', '결제완료', '환불 요청', '환불완료', '환불거절', '결제실패'], setup: (v) => ({ STATES: ['전체', '결제완료', '환불 요청', '환불완료', '환불거절', '결제실패'], filter: v }) },
  { name: 'ScreenDirectory 단계', file: 'views/ScreenDirectory.vue', values: ['all', 'p1', 'p2'], setup: (v) => ({ phaseTabs: ['all', 'p1', 'p2'].map((x) => ({ v: x, label: x })), phase: v }) },
  { name: 'DdayView 보기', file: 'views/home/DdayView.vue', values: ['전체', '고정됨', '지난 일정'], setup: (v) => ({ filter: v, ddays: [], isPast: () => false }) },
]
for (const { name, file, values, setup } of BATCH_A) {
  test(`${name}: aria-pressed가 선택과 함께 바뀐다`, async () => {
    for (const [i, value] of values.entries()) assertPressedFollowsSelection(await renderFilter(file, setup(value)), i, `${name}/${value}`)
  })
}
// ---- 묶음 A 끝 ----
