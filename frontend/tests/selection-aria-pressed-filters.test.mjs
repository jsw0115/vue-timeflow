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

// ---- 묶음 B·C (Task 3): aria-current와 나머지 aria-pressed ----
// 소스에서 startRe가 시작하는 곳부터 첫 endTag까지를 그대로 잘라 렌더한다. 버튼마다 [라벨, 선택 클래스 여부, 지정한 aria 속성값]과 감싼 태그 속성을 돌려준다.
async function renderCut(file, startRe, endTag, setup, components = {}) {
  const text = src(file)
  const from = text.search(startRe)
  assert.ok(from >= 0, `${file}에서 ${startRe} 블록을 못 찾음`)
  const block = text.slice(from, text.indexOf(endTag, from) + endTag.length)
  const tr = (t, vars) => (vars ? t.replace(/\{(\w+)\}/g, (_, k) => vars[k]) : t)
  const html = await renderToString(createSSRApp({ components, template: `<div class="wrap">${block}</div>`, setup: () => ({ tr, ...setup }) }))
  const wrapAttrs = html.match(/<div class="(?!wrap)[^>]*>/)?.[0] ?? ''
  return {
    wrapAttrs,
    buttons: [...html.matchAll(/<button([^>]*)>([\s\S]*?)<\/button>/g)].map(([, attrs, text]) => ({
      text: text.replace(/<[^>]*>/g, '').trim(),
      selected: /class="[^"]*\b(selected|active|chip-on)\b/.test(attrs),
      pressed: attrs.match(/aria-pressed="([^"]*)"/)?.[1] ?? null,
      current: attrs.match(/aria-current="([^"]*)"/)?.[1] ?? null,
    })),
  }
}
const RouterLinkStub = { props: ['to', 'custom'], setup: (_p, { slots }) => () => slots.default({ navigate() {} }) }

// ---- 묶음 B: aria-current ----
test('SubPageHeader 탭: 지금 경로의 탭만 aria-current="page"이고 나머지에는 속성이 없다', async () => {
  const tabs = [{ label: '피드', path: '/community' }, { label: '내 글', path: '/community/mine?id=3' }, { label: '모임', path: '/community/groups' }]
  for (const [i, t] of tabs.entries()) {
    const route = { path: t.path.split('?')[0] }
    const { buttons } = await renderCut('components/SubPageHeader.vue', /<div v-if="tabs.length" class="tabs subpage-tabs">/, '</div>', { tabs, isActive: (x) => route.path === x.path.split('?')[0] }, { 'router-link': RouterLinkStub })
    assert.equal(buttons.length, 3)
    buttons.forEach((b, j) => {
      assert.equal(b.current, j === i ? 'page' : null, `SubPageHeader ${i}/${j} aria-current`)
      assert.equal(b.selected, j === i, `SubPageHeader ${i}/${j} .selected`)
    })
  }
})

test('WorkWikiView 문서 목록: 지금 열린 문서만 aria-current="true"이다', async () => {
  const results = [{ id: 'a', title: '가', space: '개인', updatedAt: '1', pinned: false }, { id: 'b', title: '나', space: '개인', updatedAt: '2', pinned: true, parentId: 'a' }, { id: 'c', title: '다', space: '개인', updatedAt: '3' }]
  for (const [i, d] of results.entries()) {
    const { buttons } = await renderCut('views/work/WorkWikiView.vue', /<button\s+v-for="d in results"/, '</button>', { results, activeId: d.id, activeIdSetter: null }, { AppIcon: { template: '<i />' } })
    assert.equal(buttons.length, 3)
    buttons.forEach((b, j) => {
      assert.equal(b.current, j === i ? 'true' : null, `WorkWiki ${i}/${j} aria-current`)
      assert.equal(b.selected, j === i, `WorkWiki ${i}/${j} .active`)
    })
  }
})
// ---- 묶음 B 끝 ----

// ---- 묶음 C: 나머지 aria-pressed ----
test('ListFilterBar(14개 화면 공용): valueOf(g)와 같은 옵션만 aria-pressed="true"이다', async () => {
  const groups = [{ id: 'owner', options: [{ value: 'all', label: '전체' }, { value: 'me', label: '나' }] }, { id: 'state', options: [{ value: 'all', label: '전체' }, { value: 'open', label: '열림' }, { value: 'done', label: '완료' }] }]
  const picks = { owner: 'me', state: 'done' }
  const { buttons } = await renderCut('components/ListFilterBar.vue', /<div class="filter" v-for="g in groups"/, '</div>', { groups, valueOf: (g) => picks[g.id], setFilter() {} })
  // v-for 가 .filter 묶음마다 하나씩 그려 버튼 5개가 순서대로 나온다
  assert.deepEqual(buttons.map((b) => [b.text, b.pressed, b.selected]), [['전체', 'false', false], ['나', 'true', true], ['전체', 'false', false], ['열림', 'false', false], ['완료', 'true', true]])
})

const C_GROUPS = [
  { name: 'SidePanel 알림 거르기', file: 'components/SidePanel.vue', start: /<div class="filter">/, end: '</div>', values: ['전체', '안 읽음'], setup: (v) => ({ NOTIF_FILTERS: ['전체', '안 읽음'], notifFilter: v }) },
  { name: 'DiarySummaryView 기간', file: 'views/diary/DiarySummaryView.vue', start: /<div class="filter"[ >]/, end: '</div>', values: ['week', 'month', 'custom'], setup: (v) => ({ PRESETS: ['week', 'month', 'custom'].map((id) => ({ id, label: id })), preset: v, applyPreset() {} }) },
  { name: 'WorkReportView 기간', file: 'views/work/WorkReportView.vue', start: /<div class="toolbar">\s*<b>/, end: '</div>', values: ['일간', '주간', '월간'], setup: (v) => ({ active: { caption: 'c' }, PERIODS: ['일간', '주간', '월간'].map((key) => ({ key })), view: v }) },
  { name: 'ProjectCanvasView 라벨(여러 개)', file: 'views/planner/ProjectCanvasView.vue', start: /<div class="filter"[^>]*>\s*<button v-for="l in LABELS"/, end: '</div>', multi: true, values: ['버그', '디자인', '문서'], setup: (v) => ({ LABELS: ['버그', '디자인', '문서'], draft: { labels: v }, toggleDraftLabel() {} }) },
]
for (const { name, file, start, end, values, setup, multi } of C_GROUPS) {
  test(`${name}: aria-pressed가 선택과 함께 바뀐다`, async () => {
    for (const [i, value] of values.entries()) {
      const { buttons } = await renderCut(file, start, end, setup(multi ? values.filter((_, k) => k === i || k === (i + 1) % values.length) : value))
      if (multi) buttons.forEach((b, k) => assert.equal(b.pressed, k === i || k === (i + 1) % values.length ? 'true' : 'false', `${name}: ${k}번 aria-pressed(다중)`))
      else assertPressedFollowsSelection(buttons, i, `${name}/${value}`)
    }
  })
}

test('HomeView 보기·화면 편집: aria-pressed가 편집 상태와 함께 바뀐다', async () => {
  for (const editing of [false, true]) {
    const { buttons } = await renderCut('views/home/HomeView.vue', /<div class="filter">\s*<button :class="\{ selected: !dashboardState\.editing/, '</div>', { dashboardState: { editing } })
    assert.deepEqual(buttons.map((b) => [b.text, b.pressed, b.selected]), [['보기', String(!editing), !editing], ['화면 편집', String(editing), editing]])
  }
})

test('ProjectCanvasView 지연만 보기: aria-pressed가 켜짐과 함께 바뀐다', async () => {
  for (const overdue of [false, true]) {
    const { buttons } = await renderCut('views/planner/ProjectCanvasView.vue', /<button class="review"[^>]*:class="\{ 'chip-on': filters\.overdue \}"/, '</button>', { filters: { overdue }, overdueCount: 2, toggleOverdue() {} })
    assert.deepEqual(buttons.map((b) => [b.pressed, b.selected]), [[String(overdue), overdue]])
  }
})

// 탭처럼 패널을 바꾸는 3곳은 저장소 선례(FocusView·SharedFilesView·LegalViewerView)대로 role="group"+aria-label+aria-pressed로 알린다(정식 tablist는 후속).
const C_TABS = [
  { name: 'SettingsAutomationView 탭', file: 'views/settings/SettingsAutomationView.vue', values: ['rules', 'ai'], setup: (v) => ({ tab: v }) },
  { name: 'SettingsFormStyleView 탭', file: 'views/settings/SettingsFormStyleView.vue', values: ['form', 'screen'], setup: (v) => ({ tab: v }) },
  { name: 'CareerDocsView 탭', file: 'views/work/CareerDocsView.vue', values: ['career', 'resume', 'cover'], setup: (v) => ({ tab: v, TABS: ['career', 'resume', 'cover'].map((id) => ({ id, label: id })) }) },
]
for (const { name, file, values, setup } of C_TABS) {
  test(`${name}: role="group"+aria-label이 있고 aria-pressed가 선택을 따른다`, async () => {
    for (const [i, value] of values.entries()) {
      const { wrapAttrs, buttons } = await renderCut(file, /<div class="tabs"/, '</div>', setup(value))
      assert.match(wrapAttrs, /role="group"/, `${name}: role="group"`)
      assert.match(wrapAttrs, /aria-label="[^"]+"/, `${name}: aria-label`)
      assertPressedFollowsSelection(buttons, i, `${name}/${value}`)
    }
  })
}
// ---- 묶음 C 끝 ----
