// 기록의 분류를 내 카테고리에서 고르는 칸(FD-72): 저장된 분류 보존, 기본 분류, 불러오기 실패·빈 목록을 검사한다.
import test, { before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRouter, createMemoryHistory } from 'vue-router'
import { createSSRApp, h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { startSsr, stopSsr, load, mount, render, drawn } from './helpers/ssr.mjs'

const SELECT = 'components/CategorySelect.vue'
const DEFAULT_NAMES = ['업무', '공부', '건강', '휴식', '개인', '기타', '가족']
const source = (path) => readFileSync(new URL('../src/' + path, import.meta.url), 'utf8')
let session, store, locale, state, list, originalFetch
// 기록 서버: 자원 주소별 목록과, 그 자원에 보낸 저장 본문
let records = {}, sent = []

const reply = (status, data) => new Response(JSON.stringify(status < 300 ? { success: true, data } : { success: false }), { status, headers: { 'Content-Type': 'application/json' } })
const tick = () => new Promise((resolve) => setTimeout(resolve, 30))
const item = (label, index) => ({ id: 'c' + index, label, color: 'slate', subs: [] })
// list: 이름 배열이면 저장한 목록, null이면 저장한 적 없음, 숫자면 그 상태 코드로 실패
async function server(url, init = {}) {
  if (String(url) !== '/api/settings/categories') {
    const [path, query = ''] = String(url).split('?'), base = Object.keys(records).find((key) => path === key || path.startsWith(key + '/'))
    if (!base) return reply(200, [])
    const rows = records[base]
    if (init.method === 'PUT' || init.method === 'POST') { const body = JSON.parse(init.body); sent.push(body); return reply(200, { id: 'd1', ...rows[0], ...body, version: 2 }) }
    if (path === base) return reply(200, query.includes('page=') ? { items: rows, total: rows.length } : rows)
    return reply(200, path.endsWith('/checklist-items') || path.endsWith('/history') ? [] : rows[0])
  }
  if (typeof list === 'number') return reply(list)
  return reply(200, list === null ? { version: 0 } : { version: 1, value: { items: list.map(item) } })
}
function signOut() { delete session.userId; delete session.accessToken }
async function signIn(names) {
  signOut(); await tick()
  list = names
  Object.assign(session, { accessToken: 'a', userId: 'a' })
  await tick()
}
const options = (html) => [...html.matchAll(/<option([^>]*)>([^<]*)<\/option>/g)]
  .map(([, attrs, text]) => ({ value: /value="([^"]*)"/.exec(attrs)?.[1] ?? '', selected: /\sselected/.test(attrs), text }))
const values = async (props) => options(await render(SELECT, props)).map((o) => o.value)
const picked = async (props) => options(await render(SELECT, props)).find((o) => o.selected)

before(async () => {
  originalFetch = globalThis.fetch
  globalThis.fetch = server
  await startSsr()
  ;({ session } = await load('features/auth/session.js'))
  store = await load('store/categories.js')
  locale = await load('store/locale.js')
  state = await load('store/appState.js')
})
after(async () => { globalThis.fetch = originalFetch; await stopSsr() })
beforeEach(async () => { signOut(); list = null; await tick(); state.composer.value = false; state.composerContext.value = {} })

test('선택 칸: 내 목록을 보이고, 목록에 없는 저장된 분류를 남겨 다시 고를 수 있다', async () => {
  await signIn(['회의', '산책'])
  assert.deepEqual(await values({ modelValue: '자기계발', saved: '자기계발' }), ['회의', '산책', '자기계발'])
  assert.equal((await picked({ modelValue: '자기계발', saved: '자기계발' })).value, '자기계발')
  assert.deepEqual(await values({ modelValue: '산책', saved: '자기계발' }), ['회의', '산책', '자기계발'])
  assert.deepEqual(await values({ modelValue: '산책' }), ['회의', '산책'])
})

test('선택 칸: 분류 없음은 저장된 그대로 골라져 있고, 열기만 해서는 값을 바꾸지 않는다', async () => {
  await signIn(['회의'])
  for (const blank of ['', undefined, null]) {
    const emitted = []
    const { html } = await mount(SELECT, { modelValue: blank, saved: '', 'onUpdate:modelValue': (v) => emitted.push(v) })
    assert.deepEqual(options(html).find((o) => o.selected), { value: '', selected: true, text: '분류 없음' })
    assert.deepEqual(emitted, [])
  }
  const emitted = []
  const { vm } = await mount(SELECT, { modelValue: '자기계발', saved: '자기계발', 'onUpdate:modelValue': (v) => emitted.push(v) })
  assert.deepEqual(emitted, [])
  vm.value = '회의'
  assert.deepEqual(emitted, ['회의'])
})

test('선택 칸: 읽는 중·실패는 기본 목록이고, 비워서 저장한 목록은 그대로 빈다', async () => {
  signOut(); await tick()
  assert.deepEqual(await values({ modelValue: '개인' }), DEFAULT_NAMES)
  await signIn(500)
  assert.equal(store.categories.status, 'failed')
  assert.deepEqual(await values({ modelValue: '개인' }), DEFAULT_NAMES)
  // 선택 칸이 뜨면 다시 읽어 본다. 또 실패하면 기본 목록이라고 알리고, 읽히면 내 목록으로 바뀐다
  const shown = await drawn(SELECT, { modelValue: '개인' })
  await tick()
  assert.match(shown.text(), /내 카테고리를 불러오지 못해 기본 목록을 보여요/)
  shown.app.unmount()
  list = ['회의']
  const again = await drawn(SELECT, { modelValue: '개인' })
  await tick()
  assert.equal(store.categories.status, 'ready')
  assert.doesNotMatch(again.text(), /불러오지 못해/)
  assert.deepEqual(again.find('option').map((o) => o.value), ['회의', '개인'])
  again.app.unmount()
  await signIn([])
  assert.deepEqual(await values({ modelValue: '' }), [''])
  // 빈 목록을 읽은 뒤의 재조회 실패는 기본 목록으로 되살리지 않는다
  list = 500
  await store.loadCategories()
  assert.deepEqual(await values({ modelValue: '' }), [''])
})

test('선택 칸: 영어 화면에서 기본 이름만 옮기고 사용자가 지은 이름은 그대로 둔다', async () => {
  await signIn(['개인', '저장'])
  locale.setBodyLocale('en')
  try {
    assert.deepEqual(options(await render(SELECT, { modelValue: '개인' })).map((o) => o.text), ['Personal', '저장'])
  } finally { locale.setBodyLocale('ko') }
})

test('새 기록의 분류: 목록에 있으면 그대로, 지웠으면 첫 분류, 목록이 비었으면 분류 없음', async () => {
  const { newCategory } = await load(SELECT)
  await signIn(['회의', '개인'])
  assert.equal(newCategory('개인'), '개인')
  assert.equal(newCategory('업무'), '회의')
  await signIn([])
  assert.equal(newCategory('개인'), '')
})

async function composer(kind) {
  state.openPostComposer(kind)
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:pathMatch(.*)*', component: { render: () => null } }] })
  await router.push('/'); await router.isReady()
  let vm
  const spy = { install: (app) => app.mixin({ created() { if (this.$.setupState.drafts) vm = this.$.setupState } }) }
  // 창의 상태만 보므로 자식 컴포넌트는 모두 빈 것으로 둔다
  const stubs = ['TbModal', 'TbButton', 'EventDateFields', 'RepeatSettings', 'ChecklistEditor', 'CategorySelect', 'AccountDayNotice', 'TagMentionInput', 'StorageNote', 'ConflictCompare', 'SaveStatus']
  const { app } = await drawn('components/PostComposer.vue', {}, stubs, [router, spy])
  return { vm, app }
}

test('새 글 창: 기본 분류를 지운 계정은 첫 분류를 쓰고, 손대지 않은 창은 작성 중이 아니다', async () => {
  await signIn(['회의', '산책'])
  const { vm, app } = await composer('할 일')
  for (const kind of ['할 일', '일정', '루틴', 'D-Day']) assert.equal(vm.drafts[kind].category, '회의', kind)
  assert.equal(vm.drafts['머니로그'].category, '식비')
  assert.equal(vm.unsaved(), false)
  app.unmount()
})

test('새 글 창: 창을 연 뒤 목록이 와도 작성 중이 아니고, 직접 고른 분류는 남는다', async () => {
  signOut(); await tick()
  const { vm, app } = await composer('할 일')
  assert.equal(vm.drafts['할 일'].category, '개인')
  vm.drafts['일정'].category = '업무'
  await signIn(['회의'])
  assert.equal(vm.drafts['할 일'].category, '회의')
  assert.equal(vm.drafts['일정'].category, '업무')
  assert.equal(vm.unsaved(), true)
  vm.drafts['일정'].category = '회의'
  assert.equal(vm.unsaved(), false)
  signOut(); await tick()
  assert.equal(vm.drafts['할 일'].category, '개인')
  app.unmount()
})

test('루틴 수정: 분류 없는 루틴을 열어도 분류를 채우지 않는다', async () => {
  const { vm } = await mount('views/routines/RoutineListView.vue')
  for (const category of [undefined, '', '자기계발']) {
    vm.openEdit({ id: 1, title: '산책', time: '07:00', days: [1], category })
    assert.equal(vm.draft.category, category)
  }
})

test('새 템플릿: 기본 분류를 지운 계정은 첫 분류를 쓰고 작성 중이 아니다', async () => {
  await signIn(['회의'])
  const { vm } = await mount('views/events/EventTemplatesView.vue')
  vm.openAdd()
  assert.equal(vm.draft.category, '회의')
  assert.equal(JSON.stringify(vm.draft), vm.pristine)
})

// 계정을 다시 넣어 저장소가 이 기록을 새로 읽게 하고, 화면을 열어 제목만 고쳐 저장한 뒤 보낸 본문을 돌려준다
async function retitle(base, row, { file, props, url, open = () => {}, draft, save }) {
  records = { [base]: [{ id: 'd1', version: 1, ...row }] }
  await signIn(['개인', '산책'])
  const { vm } = await mount(file, props, url)
  await tick()
  open(vm)
  vm[draft].title = '새 제목'
  const shown = [vm[draft].category, vm.base?.category]
  sent = []
  await vm[save]()
  await tick()
  records = {}
  return { shown, body: sent[0] }
}

test('제목만 고쳐 저장하면 목록에 없는 분류는 선택지에 남고 그대로 저장된다', async () => {
  const screens = [
    ['할 일', '/api/tasks', { title: '회의', status: 'TODO', categoryName: '회의' }, 'categoryName', { file: 'views/tasks/TaskDetailView.vue', props: { id: 'd1' }, url: '/tasks/d1', draft: 'draft', save: 'save' }],
    ['일정', '/api/schedules', { title: '회의', category: '회의', startDate: '2026-12-21', endDate: '2026-12-21', startTime: '09:00', endTime: '10:00' }, 'category',
      { file: 'views/events/EventListView.vue', url: '/events', open: (vm) => { vm.activeId = 'd1'; vm.openDetail() }, draft: 'detailDraft', save: 'saveDetail' }],
    ['D-Day', '/api/ddays', { title: '회의', date: '2026-12-31', category: '회의', body: '' }, 'category', { file: 'views/home/DdayDetailView.vue', url: '/dday/d1', draft: 'draft', save: 'save' }],
  ]
  for (const [name, base, row, key, screen] of screens) {
    const { shown, body } = await retitle(base, row, screen)
    assert.deepEqual(shown, ['회의', '회의'], name)
    assert.deepEqual(await values({ modelValue: shown[0], saved: shown[1] }), ['개인', '산책', '회의'], name)
    assert.deepEqual([body?.title, body?.[key]], ['새 제목', '회의'], name)
  }
})

test('분류 없는 루틴은 제목만 고쳐 저장해도 분류가 생기지 않는다', async () => {
  const row = { title: '산책', time: '07:00', duration: 30, days: [1], startDate: '2026-12-01', goal: { count: 1, unit: '회' } }
  const { body } = await retitle('/api/routine-records', row, { file: 'views/routines/RoutineListView.vue', url: '/routines', open: (vm) => vm.openEdit(vm.routines[0]), draft: 'draft', save: 'saveRoutine' })
  assert.equal(body?.title, '새 제목')
  assert.ok(!body.category, String(body.category))
})

test('분류 없는 기록은 이름 없는 거르기 칩과 빈 태그를 만들지 않는다', async () => {
  const rows = [['/api/schedules', 'views/events/EventListView.vue', '/events', { title: '회의', category: '', startDate: '2026-12-21', endDate: '2026-12-21', startTime: '09:00', endTime: '10:00' }],
    ['/api/routine-records', 'views/routines/RoutineListView.vue', '/routines', { title: '산책', time: '07:00', duration: 30, days: [1], startDate: '2026-12-01', goal: { count: 1, unit: '회' } }]]
  for (const [base, file, url, row] of rows) {
    records = { [base]: [{ id: 'd1', version: 1, ...row }] }
    await signIn(['개인'])
    const { vm } = await mount(file, {}, url)
    await tick()
    assert.deepEqual(vm.FILTER_GROUPS.find((g) => g.id === 'category').options.map((o) => o.value), ['전체'], file)
    records = {}
  }
  assert.match(source('views/events/EventListView.vue'), /<span v-if="e\.category" class="tag">/)
  assert.match(source('views/events/EventListView.vue'), /active\?\.category \? categoryText\(active\.category\) : tr\('분류 없음'\)/)
  assert.match(source('views/tasks/TaskDetailView.vue'), /<span v-if="task\.category" class="tag">/)
  assert.match(source('views/home/DdayDetailView.vue'), /<span v-if="item\.category" class="badge brand">/)
})

// '운동'은 사전에 Exercise로 있지만 여기서는 사용자가 지은 이름이다. '업무'는 기본 이름이다
const NAMED = ['운동', '업무', '']
const LISTS = [
  ['views/tasks/TaskListView.vue', '/api/tasks', '/tasks', { title: '기록', status: 'TODO' }, 'categoryName', { chips: true, tags: true }],
  ['views/home/DdayView.vue', '/api/ddays', '/dday', { title: '기록', date: '2026-12-31' }, 'category', { tags: true }],
  ['views/events/DdayManageView.vue', '/api/ddays', '/events/dday', { title: '기록', date: '2026-12-31' }, 'category', { chips: true, tags: true }],
  ['views/events/EventListView.vue', '/api/schedules', '/events', { title: '기록', startDate: '2026-12-21', endDate: '2026-12-21', startTime: '09:00', endTime: '10:00' }, 'category', { chips: true, tags: true }],
  ['views/routines/RoutineListView.vue', '/api/routine-records', '/routines', { title: '기록', time: '07:00', duration: 30, days: [1], startDate: '2026-12-01', goal: { count: 1, unit: '회' } }, 'category', { chips: true }],
  ['views/events/EventTemplatesView.vue', '/api/events/templates', '/events/templates', { title: '기록', duration: 30, color: 'mint' }, 'category', { chips: true, tags: true }],
]

test('목록 화면은 영어에서도 사용자가 지은 분류 이름을 두고, 거르기 값은 저장한 이름 그대로이며, 빈 칩·빈 태그가 없다', async () => {
  for (const [file, base, url, row, key, has] of LISTS) {
    records = { [base]: NAMED.map((name, index) => ({ id: 'd' + index, version: 1, ...row, [key]: name })) }
    await signIn(['개인'])
    await mount(file, {}, url)
    await tick()
    locale.setBodyLocale('en')
    try {
      const { vm, html } = await mount(file, {}, url)
      assert.doesNotMatch(html, /Exercise/, file)
      if (has.tags) {
        assert.match(html, />운동<\/(span|small)>/, file)
        assert.match(html, />Work<\/(span|small)>/, file)
        assert.doesNotMatch(html, /<(span|small)[^>]*(class="(tag|badge)[^"]*"|color-muted)[^>]*><\/(span|small)>/, file)
      }
      if (has.chips) {
        const values = vm.FILTER_GROUPS.find((g) => g.id === 'category').options.map((o) => o.value)
        assert.deepEqual([values[0], values.slice(1).sort()], ['전체', ['업무', '운동']], file)
        assert.match(html, />운동<\/button>/, file)
        assert.match(html, />Work<\/button>/, file)
        // '전체' 칩은 분류 이름이 아니므로 계속 옮긴다
        assert.doesNotMatch(html, />(전체|분류 전체|전체 분류)<\/button>/, file)
      }
    } finally { locale.setBodyLocale('ko'); records = {} }
  }
})

test('캘린더의 일정·할 일 설명도 사용자가 지은 이름을 옮기지 않고, 분류 없는 일정에 구분점만 남지 않는다', async () => {
  const day = '2026-12-21', event = { version: 1, title: '일정', startDate: day, endDate: day, startTime: '09:00', endTime: '10:00' }
  records = {
    '/api/tasks': [{ id: 't1', version: 1, title: '할 일', status: 'TODO', categoryName: '운동', due: day }],
    '/api/schedules': [{ ...event, id: 'e1', category: '운동' }, { ...event, id: 'e2', category: '', recurrence: { frequency: 'daily', interval: 1, weekdays: [], endMode: 'count', until: '', count: 1, exceptions: [{ date: day, action: 'override', title: '바꾼 회차' }] } }],
  }
  await signIn(['개인'])
  await mount('views/home/CalendarView.vue', {}, '/calendar')
  await tick()
  locale.setBodyLocale('en')
  try {
    const { vm } = await mount('views/home/CalendarView.vue', {}, '/calendar')
    vm.cursor = new Date(2026, 11, 1)
    const metas = [...vm.itemsByDate.values()].flat().map((item) => [item.kind, item.meta])
    assert.ok(metas.some(([kind, meta]) => kind === 'task' && meta === '운동'), JSON.stringify(metas))
    assert.ok(metas.some(([kind, meta]) => kind === 'event' && meta === '운동'), JSON.stringify(metas))
    assert.ok(metas.some(([kind, meta]) => kind === 'event' && meta === locale.tr('이 회차만 변경')), JSON.stringify(metas))
  } finally { locale.setBodyLocale('ko'); records = {} }
})

test('빠른 기록과 메모→할 일은 기본 분류를 지운 계정에서만 첫 분류를 쓴다', async () => {
  for (const [names, quick, memo] of [[['회의', '산책'], '회의', '회의'], [['회의', '개인', '업무'], '개인', '업무']]) {
    records = { '/api/tasks': [] }
    await signIn(names)
    const capture = (await mount('components/QuickCapture.vue')).vm
    capture.text = '보고서 정리'
    capture.kind = '할 일'
    sent = []
    await capture.save()
    assert.equal(sent[0]?.categoryName, quick, '빠른 기록 ' + names)
    const inbox = (await mount('views/memo/MemoInboxView.vue', {}, '/memos')).vm
    inbox.openConvert({ id: 'm1', title: '메모', body: '첫째 문장입니다.' })
    sent = []
    await inbox.convertToTasks()
    assert.equal(sent[0]?.categoryName, memo, '메모 변환 ' + names)
    records = {}
  }
})

test('오늘 화면의 일정 설명은 사용자가 지은 이름을 옮기지 않고, 분류 없는 일정에 구분점만 남지 않는다', async () => {
  const day = (await load('features/records/dayBoundary.mjs')).dayBoundary.today()
  const event = { version: 1, title: '일정', startDate: day, endDate: day, startTime: '11:00', endTime: '12:00' }
  records = { '/api/schedules': NAMED.map((category, index) => ({ ...event, id: 'd' + index, category })) }
  await signIn(['개인'])
  await mount('views/home/HomeView.vue')
  await tick()
  locale.setBodyLocale('en')
  try {
    const { html } = await mount('views/home/HomeView.vue')
    const until = locale.tr('{time}까지', { time: '12:00' })
    const shown = [...html.matchAll(/<small[^>]*>([^<]*)<\/small>/g)].map((m) => m[1]).filter((text) => text.includes(until))
    assert.deepEqual(shown.sort(), ['Work · ' + until, '운동 · ' + until, until].sort())
  } finally { locale.setBodyLocale('ko'); records = {} }
})

/** 화면 상태를 채운 뒤 그린다. 채운 값은 첫 그리기에 바로 쓰인다. */
async function patched(file, url, patch) {
  const component = (await load(file)).default
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/share/groups/:id', component: { render: () => null } }, { path: '/:pathMatch(.*)*', component: { render: () => null } }] })
  await router.push(url); await router.isReady()
  const app = createSSRApp({ render: () => h(component) }).use(router)
  app.mixin({ created() { if (this.$.type === component) patch(this.$.setupState) } })
  return (await renderToString(app)).replace(/<!--[\s\S]*?-->/g, '')
}

test('원본 목록과 그룹 일정은 사용자가 지은 분류 이름을 옮기지 않고, 서버의 미분류는 옮긴다', async () => {
  await signIn(['개인'])
  locale.setBodyLocale('en')
  try {
    const source = (category, index) => ({ kind: 'actual', id: 'r' + index, date: '2026-12-21', title: '기록', category, minutes: 30 })
    const list = await patched('views/stats/StatsSourcesView.vue', '/stats/sources?figure=actual', (state) => {
      state.stats = { sources: { actual: ['운동', '업무', '미분류', ''].map(source) } }
      state.status = 'ready'
    })
    assert.doesNotMatch(list, /Exercise/)
    for (const cell of ['운동', 'Work', locale.tr('미분류'), '-']) assert.match(list, new RegExp('<span[^>]*>' + cell + '</span>'), cell)

    const rows = NAMED.map((category, index) => ({ ownerId: 'u2', ownerName: '지연', level: 'detail', title: '일정' + index, category, startDate: '2026-12-21', startTime: '09:00', endTime: '10:00' }))
    const group = await patched('views/share/GroupDetailView.vue', '/share/groups/g1', (state) => {
      state.group = { id: 'g1', title: '그룹', role: 'member', shareLevel: 'none', version: 1 }
      state.status = 'ready'
      state.members = [{ userId: 'u2', nickname: '지연' }]
      state.previewFor = 'u2'
      state.shared = { status: 'ready', rows }
      state.preview = { status: 'ready', rows }
    })
    assert.doesNotMatch(group, /Exercise/)
    // 이번 주 일정과 상대방 시점 미리보기에 한 번씩이다. 분류 없는 일정에는 구분점이 붙지 않는다
    assert.equal(group.match(/ · 운동</g)?.length, 2)
    assert.equal(group.match(/ · Work</g)?.length, 2)
    assert.doesNotMatch(group, / · </)
  } finally { locale.setBodyLocale('ko') }
})

test('기록 화면의 분류 선택은 모두 공용 선택 칸이고, 태그의 사용자 이름을 옮기지 않는다', () => {
  const edits = {
    'views/tasks/TaskDetailView.vue': 'base?.category',
    'views/events/EventListView.vue': 'base?.category',
    'views/events/EventTemplatesView.vue': 'editingBase?.category',
    'views/routines/RoutineListView.vue': 'editingBase?.category',
    'views/home/DdayDetailView.vue': 'base?.category',
  }
  for (const [path, saved] of Object.entries(edits)) {
    assert.ok(source(path).includes(`<CategorySelect`), path)
    assert.ok(source(path).includes(saved), path)
  }
  for (const path of [...Object.keys(edits), 'components/PostComposer.vue']) {
    assert.doesNotMatch(source(path), /<option value="(업무|건강|개인)">/, path)
    assert.doesNotMatch(source(path), /tr\(\w+\??\.category( \?\? '')?\)/, path)
  }
})
