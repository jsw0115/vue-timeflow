// 보기·필터 버튼 묶음(.filter)이 선택 상태를 aria-pressed로도 알리는지, 템플릿을 실제로 그려 확인한다(PR-11 후속).
// 한계: 화면 파일 전체가 아니라 소스에서 잘라 낸 `<div class="filter">…</div>` 블록만 그린다(라우터·저장소를 불러오지 않으려고).
// 블록 안의 :class·:aria-pressed 식은 실제 소스 그대로이고, 값(선택값·목록)만 시험이 setup으로 준다.
// 블록 추출은 첫 `</div>`에서 끊으므로 `.filter` 안에 중첩 div가 생기면 시험 수정이 필요하다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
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
  const { buttons } = await renderCut('components/ListFilterBar.vue', /<div class="filter" v-for="g in groups"/, '</div>', { groups, valueOf: (g) => picks[g.id], nameOf: () => '거르기', setFilter() {} })
  // v-for 가 .filter 묶음마다 하나씩 그려 버튼 5개가 순서대로 나온다
  assert.deepEqual(buttons.map((b) => [b.text, b.pressed, b.selected]), [['전체', 'false', false], ['나', 'true', true], ['전체', 'false', false], ['열림', 'false', false], ['완료', 'true', true]])
})

const C_GROUPS = [
  { name: 'SidePanel 알림 거르기', file: 'components/SidePanel.vue', start: /<div class="filter"[^>]*>/, end: '</div>', values: ['전체', '안 읽음'], setup: (v) => ({ NOTIF_FILTERS: ['전체', '안 읽음'], notifFilter: v }) },
  { name: 'DiarySummaryView 기간', file: 'views/diary/DiarySummaryView.vue', start: /<div class="filter"[ >]/, end: '</div>', groupName: '기간', values: ['week', 'month', 'custom'], setup: (v) => ({ PRESETS: ['week', 'month', 'custom'].map((id) => ({ id, label: id })), preset: v, applyPreset() {} }) },
  { name: 'WorkReportView 기간', file: 'components/workreport/PeriodPicker.vue', start: /<div class="filter"[ >]/, end: '</div>', groupName: '기간', values: ['this-week', 'this-month', 'custom'], setup: (v) => ({ options: ['this-week', 'this-month', 'custom'].map((id) => ({ id, label: id })), period: { state: { id: v }, pick() {} } }) },
  { name: 'ProjectCanvasView 라벨(여러 개)', file: 'views/planner/ProjectCanvasView.vue', start: /<div class="filter"[^>]*>\s*<button v-for="l in LABELS"/, end: '</div>', multi: true, groupName: '라벨', values: ['버그', '디자인', '문서'], setup: (v) => ({ LABELS: ['버그', '디자인', '문서'], draft: { labels: v }, toggleDraftLabel() {} }) },
]
for (const { name, file, start, end, values, setup, multi, groupName } of C_GROUPS) {
  test(`${name}: aria-pressed가 선택과 함께 바뀐다`, async () => {
    for (const [i, value] of values.entries()) {
      const { wrapAttrs, buttons } = await renderCut(file, start, end, setup(multi ? values.filter((_, k) => k === i || k === (i + 1) % values.length) : value))
      // 잘라내기가 틀려 버튼이 0개여도 통과하지 않게, 먼저 버튼 수를 values와 맞춘다
      assert.equal(buttons.length, values.length, `${name}: 버튼 수`)
      if (multi) {
        buttons.forEach((b, k) => {
          const on = k === i || k === (i + 1) % values.length
          assert.equal(b.pressed, on ? 'true' : 'false', `${name}: ${k}번 aria-pressed(다중)`)
          assert.equal(b.selected, on, `${name}: ${k}번 .selected(다중)`)
        })
      } else assertPressedFollowsSelection(buttons, i, `${name}/${value}`)
      // 이름 있는 묶음은 감싼 태그가 role="group"과 aria-label을 가진다
      if (groupName) {
        assert.match(wrapAttrs, /role="group"/, `${name}: role="group"`)
        assert.ok(wrapAttrs.includes(`aria-label="${groupName}"`), `${name}: aria-label="${groupName}" (${wrapAttrs})`)
      }
    }
  })
}

test('HomeView 보기·화면 편집: aria-pressed가 편집 상태와 함께 바뀐다', async () => {
  for (const editing of [false, true]) {
    const { buttons } = await renderCut('views/home/HomeView.vue', /<div class="filter"[^>]*>\s*<button :class="\{ selected: !dashboardState\.editing/, '</div>', { dashboardState: { editing } })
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

// ---- 묶음 D (Task 4): 하나만 고르는 묶음은 radiogroup, 공개 범위는 aria-pressed ----
// 소스에서 startRe가 시작하는 `<div …>`부터 첫 </div>까지를 그대로 그려 컨테이너 속성과 버튼 속성을 돌려준다.
async function renderGroup(file, startRe, setup) {
  const text = src(file)
  const from = text.search(startRe)
  assert.ok(from >= 0, `${file}에서 ${startRe} 블록을 못 찾음`)
  const block = text.slice(from, text.indexOf('</div>', from) + 6)
  const tr = (t) => t
  const html = await renderToString(createSSRApp({ template: `<div class="wrap">${block}</div>`, setup: () => ({ tr, ...setup }) }))
  return {
    block,
    group: html.match(/<div class="(?!wrap)[^>]*>/)?.[0] ?? '',
    items: [...html.matchAll(/<button([^>]*)>([\s\S]*?)<\/button>/g)].map(([, attrs, label]) => ({
      text: label.trim(),
      selected: /class="[^"]*\bselected\b/.test(attrs),
      role: attrs.match(/role="([^"]*)"/)?.[1] ?? null,
      checked: attrs.match(/aria-checked="([^"]*)"/)?.[1] ?? null,
      pressed: attrs.match(/aria-pressed="([^"]*)"/)?.[1] ?? null,
      tabindex: attrs.match(/tabindex="([^"]*)"/)?.[1] ?? null,
    })),
  }
}

// 그룹 하나를 설명한다: values는 선택값 목록, state(value)는 setup 재료.
const D_RADIO = [
  { name: 'SettingsEnvView 글자 크기', file: 'views/settings/SettingsEnvView.vue', start: /<div class="filter"[^>]*>\s*<button v-for="\(f, key\) in FONT_SIZES"/, label: '글자 크기', click: 'appearance.fontSize = key',
    values: ['sm', 'md', 'lg'], setup: (v) => ({ FONT_SIZES: { sm: { label: '작게' }, md: { label: '기본' }, lg: { label: '크게' } }, appearance: { fontSize: v } }) },
  { name: 'SettingsAutomationView 보낼 데이터 범위', file: 'views/settings/SettingsAutomationView.vue', start: /<div class="filter"[^>]*>\s*<button v-for="s in AI_SCOPES"/, label: '보낼 데이터 범위', click: 'aiSettings.scope = s.id',
    values: ['titles', 'stats', 'body'], setup: (v) => ({ AI_SCOPES: ['titles', 'stats', 'body'].map((id) => ({ id, label: id })), aiSettings: { scope: v } }) },
  { name: 'SharePreviewView 이미지 모양', file: 'views/share/SharePreviewView.vue', start: /<div class="filter"[^>]*>\s*<button v-for="s in SHAPES"/, label: '이미지 모양', click: 'shape = s.id',
    values: ['square', 'story', 'card'], setup: (v) => ({ SHAPES: ['square', 'story', 'card'].map((id) => ({ id, label: id })), shape: v }) },
  { name: 'ShareConsentModal 미리 볼 대상', file: 'components/ShareConsentModal.vue', start: /<div class="filter"[^>]*>\s*<button type="button"[^>]*kind === 'screen'/, label: '미리 볼 대상', click: "kind = 'screen'",
    values: ['screen', 'camera'], setup: (v) => ({ kind: v }) },
  { name: 'ProjectCanvasView 우선순위', file: 'views/planner/ProjectCanvasView.vue', start: /<div class="filter"[^>]*>\s*(?:<!--[^>]*-->\s*)?<button v-for="\(?p(?:, i\))?[ \S]* in PRIORITIES"/, label: '우선순위', click: 'draft.priority = p.id',
    values: ['high', 'normal', 'low'], setup: (v) => ({ PRIORITIES: ['high', 'normal', 'low'].map((id) => ({ id, label: id })), draft: { priority: v } }) },
]

for (const { name, file, start, label, click, values, setup } of D_RADIO) {
  test(`${name}: radiogroup 이름과 radio·aria-checked·roving tabindex가 선택을 따른다`, async () => {
    for (const [i, value] of values.entries()) {
      const { block, group, items } = await renderGroup(file, start, setup(value))
      assert.match(group, /role="radiogroup"/, `${name}: radiogroup`)
      assert.ok(group.includes(`aria-label="${label}"`), `${name}: aria-label=${label} → ${group}`)
      assert.match(block.match(/^<div[^>]*>/)[0], /@keydown="radioKeys"/, `${name}: 컨테이너 @keydown`)
      assert.ok(block.includes(`@click="${click}"`), `${name}: 클릭 동작이 그대로여야 함`)
      assert.equal(items.length, values.length, `${name}: 버튼 수`)
      items.forEach((b, j) => {
        assert.equal(b.role, 'radio', `${name}/${value}: ${j}번 role`)
        assert.equal(b.checked, j === i ? 'true' : 'false', `${name}/${value}: ${j}번 aria-checked`)
        assert.equal(b.selected, j === i, `${name}/${value}: ${j}번 .selected`)
        assert.equal(b.tabindex, j === i ? '0' : '-1', `${name}/${value}: ${j}번 tabindex`)
      })
    }
  })

  // 실제 radioKeys를 불러 화살표로 옮기고, 클릭이 선택값을 바꾼다고 보고(소스 @click과 같은 대입) 다시 그려 확인한다.
  test(`${name}: 화살표 키가 다음 항목을 고르고 양 끝에서 돌아가며 Tab 정지점도 따라간다`, async () => {
    const { radioKeys } = await import('../src/utils/radioKeys.mjs')
    for (const [key, step] of [['ArrowRight', 1], ['ArrowDown', 1], ['ArrowLeft', -1], ['ArrowUp', -1]]) {
      for (let from = 0; from < values.length; from++) {
        let current = values[from]
        const log = []
        const items = values.map((v, j) => ({ focus: () => log.push(`focus ${j}`), click: () => { current = v; log.push(`click ${j}`) } }))
        radioKeys({ key, target: items[from], currentTarget: { querySelectorAll: () => items }, preventDefault: () => log.push('prevent') })
        const to = (from + step + values.length) % values.length
        assert.deepEqual(log, ['prevent', `focus ${to}`, `click ${to}`], `${name} ${key} ${from}`)
        const { items: after } = await renderGroup(file, start, setup(current))
        assert.deepEqual(after.map((b) => [b.checked, b.tabindex]), values.map((_, j) => (j === to ? ['true', '0'] : ['false', '-1'])), `${name} ${key} ${from} 다시 그림`)
      }
    }
  })
}

test('ProjectCanvasView 우선순위: 저장값이 세 가지 밖이면 첫 항목만 Tab으로 닿는다', async () => {
  const d = D_RADIO.find((g) => g.name.startsWith('ProjectCanvasView'))
  const { items } = await renderGroup(d.file, d.start, d.setup('urgent'))
  assert.deepEqual(items.map((b) => [b.checked, b.tabindex]), [['false', '0'], ['false', '-1'], ['false', '-1']])
})

test('CareerDocsView 공개 범위: radio가 아니라 group+aria-label+aria-pressed이고 radioKeys를 쓰지 않는다', async () => {
  const file = 'views/work/CareerDocsView.vue'
  const VIS = { private: { label: '나만 보기' }, link: { label: '링크가 있는 사람' } }
  for (const [i, value] of ['private', 'link'].entries()) {
    const { group, items } = await renderGroup(file, /<div class="filter"[^>]*>\s*<button v-for="\(v, key\) in VISIBILITY"/, { VISIBILITY: VIS, workPrivacy: { portfolioVisibility: value }, onVisibilityChange() {} })
    assert.match(group, /role="group"/)
    assert.ok(group.includes('aria-label="공개 범위"'), group)
    assert.doesNotMatch(group, /role="radiogroup"/)
    items.forEach((b, j) => {
      assert.equal(b.pressed, j === i ? 'true' : 'false', `${value}: ${j}번 aria-pressed`)
      assert.equal(b.selected, j === i, `${value}: ${j}번 .selected`)
      assert.equal(b.role, null, `${value}: ${j}번은 role=radio가 아니어야 함`)
    })
  }
  // 나만 보기를 고르면 공유 목록이 비워지므로 화살표 키로 자동 클릭하는 radioKeys는 붙이지 않는다(공개 범위 블록만 검사).
  const text = src(file)
  const from = text.indexOf(`<div class="filter" role="group" :aria-label="tr('공개 범위')"`)
  assert.ok(from >= 0, '공개 범위 블록을 못 찾음')
  assert.doesNotMatch(text.slice(from, text.indexOf('</div>', from)), /radioKeys|@keydown/)
})
// ---- 묶음 D 끝 ----

// 이름을 붙이지 않는 묶음: 홈·다이어리는 덩어리가 다른 작업, 휴지통은 photo-trash 설계, components/patterns는 실제 화면이 아닌 시연 부품이다
const UNNAMED_OK = /^(views\/home\/HomeView|views\/diary\/DiaryEntryView|views\/trash\/TrashView)\.vue$|^components\/patterns\//
test('버튼 묶음(.filter)은 모두 role="group"과 이름이 있다', () => {
  const files = readdirSync(new URL('../src/', import.meta.url), { recursive: true }).map((file) => file.replaceAll('\\', '/')).filter((file) => file.endsWith('.vue') && !UNNAMED_OK.test(file))
  const unnamed = files.flatMap((file) => (src(file).match(/<div class="filter"[^\n]*?>/g) ?? []).filter((tag) => !(/ role="(radio)?group"/.test(tag) && / :?aria-label="[^"]+"/.test(tag))).map((tag) => `${file} ${tag}`))
  assert.deepEqual(unnamed, [])
})

test('목록 거르기 줄은 묶음마다 이름이 있고, 검색 칸에도 이름이 있다', async () => {
  const { load, render, startSsr, stopSsr } = await import('./helpers/ssr.mjs')
  const { EN } = await import('../src/features/i18n/dictionary.mjs')
  await startSsr()
  try {
    await load('components/ListFilterBar.vue')
    const ids = ['category', 'state', 'kind', 'scope', 'type', 'source', 'sort', 'space', 'assignee', 'label', 'priority', 'other']
    const groups = [...ids.map((id) => ({ id, options: [{ value: '전체', label: '전체' }] })), { id: 'kind', label: '문서 종류', options: [] }]
    const html = await render('components/ListFilterBar.vue', { groups, placeholder: '메모 검색' })
    const names = [...html.matchAll(/<div class="filter" role="group" aria-label="([^"]*)"/g)].map((m) => m[1])
    assert.deepEqual(names, ['분류', '상태', '종류', '범위', '유형', '출처', '정렬', '공간', '담당', '라벨', '우선순위', '거르기', '문서 종류'])
    assert.deepEqual(names.filter((name) => !EN[name]), [])
    assert.match(html, /<input[^>]*aria-label="메모 검색"/)
    assert.match(await render('components/ListFilterBar.vue', {}), /<input[^>]*aria-label="검색"/)
  } finally { await stopSsr() }
})
