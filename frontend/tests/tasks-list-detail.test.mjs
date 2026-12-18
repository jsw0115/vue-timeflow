// 할 일 목록·상세 2열(경로 /tasks/:id가 선택), 상세의 id·embedded·삭제 확인, 기록 하위 내비게이션을 검사한다(T7, IA 12-3).
// 한계: 가짜 DOM이 없어 포커스 이동·가로 배치는 브라우저 확인(redesign-check tasks)으로 본다. 마운트 뒤 동작은 아무것도 그리지 않는 렌더러로 붙여 setupState를 읽는다.
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { h, createSSRApp, reactive, ref, nextTick } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { createRouter, createMemoryHistory } from 'vue-router'
import { parse } from '@vue/compiler-sfc'
import { startSsr, stopSsr, load, render } from './helpers/ssr.mjs'

const read = file => readFileSync(new URL('../src/' + file, import.meta.url), 'utf8')
const style = file => parse(read(file)).descriptor.styles.map(s => s.content).join('\n')
before(startSsr)
after(stopSsr)

// ── 브리프 테스트 ──
test('/tasks/:id는 목록 화면이 상세를 함께 그린다', async () => { const { routes } = await load('router/index.js'); const r = createRouter({ history: createMemoryHistory(), routes }).resolve('/tasks/7'); assert.match(r.matched.at(-1).components.default.__file, /TaskListView\.vue$/) })
test('행은 TbListRow 링크, 선택은 경로 id를 따른다, 첫 항목 고정 없음', () => {
  const v = read('views/tasks/TaskListView.vue')
  assert.match(v, /<TbListRow[^>]*:to="`\/tasks\/\$\{t\.id\}`"[^>]*:selected="String\(t\.id\) === String\(route\.params\.id\)"/); assert.doesNotMatch(v, /visible\.value\[0\]/)
  assert.match(v, /<TaskDetailView v-if="route\.params\.id" :id="String\(route\.params\.id\)" embedded/)
})
test('로딩·오류·빈 상태는 TbStateView, 시연 저장 안내는 유지', () => {
  const v = read('views/tasks/TaskListView.vue'); for (const s of ['state="loading"', 'state="error"', 'state="empty"']) assert.ok(v.includes(s), s); assert.match(v, /<StorageNote /)
})
test('삭제 확인은 tbConfirm(destructive)', () => { const d = read('views/tasks/TaskDetailView.vue'); assert.doesNotMatch(d, /window\.confirm/); assert.match(d, /tbConfirm\(\{[^}]*tone: 'destructive'/) })
test('기록 하위 내비게이션', async () => { const h = await render('views/records/RecordsNav.vue', {}, '/routines'); assert.match(h, /<nav aria-label="기록"/); assert.match(h, /href="\/routines"[^>]*aria-current="page"|aria-current="page"[^>]*href="\/routines"/) })
test('좁은 화면 상세 전환은 840 기준', () => assert.match(style('views/tasks/TaskListView.vue'), /@media\s*\(max-width:\s*839\.98px\)[^{]*\{[^}]*\[data-detail="true"\] \.tasks-list/))

// ── 더한 검사 ──
const TASKS = [
  { id: 'a', title: 'T7 가', category: '업무', done: false, date: '', dueTime: '', priority: '보통', body: '', subtasks: [] },
  { id: 'b', title: 'T7 나', category: '공부', done: true, date: '', dueTime: '', priority: '보통', body: '', subtasks: [] },
]
const LIST = 'views/tasks/TaskListView.vue'
const DETAIL = 'views/tasks/TaskDetailView.vue'
const copy = () => TASKS.map(t => ({ ...t, subtasks: [] }))
// 실제 라우트 모양(/tasks, /tasks/:id 둘 다 같은 화면)으로 그린다
async function renderAt(url, path = LIST, props = {}) {
  const component = (await load(path)).default
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/tasks', component }, { path: '/tasks/:id', component }, { path: '/:p(.*)*', component: { render: () => null } }] })
  await router.push(url); await router.isReady()
  return renderToString(createSSRApp({ render: () => h(component, props) }).use(router))
}
// 아무것도 그리지 않는 렌더러로 붙여 감시·props 변경을 실제로 돌린다(tb-display의 clientMount + 라우터)
async function clientMount(path, props, url) {
  const { createRenderer, ssrContextKey } = await import('vue')
  const node = () => ({})
  const { createApp } = createRenderer({ insert() {}, remove() {}, createElement: node, createText: node, createComment: node, setText() {}, setElementText() {}, parentNode: () => null, nextSibling: () => null, patchProp() {}, querySelector: () => null })
  const component = (await load(path)).default
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/tasks', component: { render: () => null } }, { path: '/tasks/:id', component: { render: () => null } }, { path: '/:p(.*)*', component: { render: () => null } }] })
  await router.push(url); await router.isReady()
  let vm
  const app = createApp({ render: () => h(component, props) }).use(router)
  app.mixin({ created() { if (this.$.type === component) vm = this.$.setupState } })
  app.config.warnHandler = () => {} // SSR로 불러온 SFC에는 클라이언트 render가 없다는 경고뿐이다
  app.provide(ssrContextKey, {})
  app.mount({})
  return { app, router, get vm() { return vm } }
}
async function withTasks(fn) {
  const { tasks } = await load('store/appState.js')
  const backup = tasks.value
  tasks.value = copy()
  try { return await fn(tasks) } finally { tasks.value = backup }
}

test('목록: /tasks/b면 그 행만 aria-current="true"이고 상세를 함께 그린다. /tasks면 선택·상세가 없다', () => withTasks(async () => {
  const picked = await renderAt('/tasks/b')
  assert.equal((picked.match(/aria-current="true"/g) ?? []).length, 1)
  assert.match(picked, /<a href="\/tasks\/b" class="tb-row-link" aria-current="true"/)
  assert.match(picked, /class="tasks-layout"[^>]*data-detail="true"/)
  assert.match(picked, /<h2[^>]*id="task-detail-title"[^>]*>T7 나</)
  const list = await renderAt('/tasks')
  assert.doesNotMatch(list, /aria-current="true"/)
  assert.match(list, /class="tasks-layout"[^>]*data-detail="false"/)
  assert.doesNotMatch(list, /task-detail-title/)
  // 행 링크는 실제 <a href>이고 체크박스는 그 밖(앞 슬롯)에 있으며 이름에 제목이 들어간다
  assert.match(list.replace(/<!--[\s\S]*?-->/g, ''), /<div class="tb-row-leading"><label[^>]*><span class="check-hit"><input type="checkbox"[^>]*aria-label="T7 가 완료"/)
  assert.doesNotMatch(list, /<a [^>]*class="tb-row-link"[^>]*>(?:(?!<\/a>)[\s\S])*<input/)
  // h1은 본문 머리 하나다(상단 바 제목은 ownHeading으로 꺼진다)
  assert.equal((list.match(/<h1/g) ?? []).length, 1)
}))

test('목록: 검색 결과가 없으면 조건 문구, 할 일이 하나도 없으면 처음 문구(둘 다 TbStateView empty)', () => withTasks(async (tasks) => {
  const { vm, app } = await clientMount(LIST, {}, '/tasks')
  vm.query = 'zzzz'; await nextTick()
  assert.equal(vm.visible.length, 0)
  assert.equal(vm.emptyTitle, '조건에 맞는 할 일이 없어요')
  tasks.value = []; vm.query = ''; await nextTick()
  assert.equal(vm.emptyTitle, '아직 할 일이 없어요')
  app.unmount()
}))

test('라우터: /tasks·/tasks/:id는 본문 h1(ownHeading)이고 기록 목적지다', async () => {
  const { routes } = await load('router/index.js')
  const router = createRouter({ history: createMemoryHistory(), routes })
  assert.equal(router.resolve('/tasks').meta.ownHeading, true)
  assert.equal(router.resolve('/tasks/7').meta.ownHeading, true)
  const { activeDestination } = await load('shell/destinations.mjs')
  assert.equal(activeDestination('/tasks/7', {}), 'records')
})

test('상세: 없는 id는 가짜 내용 없이 찾을 수 없음 상태를 그린다', () => withTasks(async () => {
  const html = await renderAt('/tasks/zzz', DETAIL, { id: 'zzz', embedded: true })
  assert.match(html, /class="tb-state"[^>]*data-state="empty"/)
  assert.match(html, />할 일을 찾을 수 없어요</)
  assert.doesNotMatch(html, /<input|저장하기/)
  // embedded면 자기 머리(h1)와 되돌아가기 링크가 없다. 아니면 있다
  assert.doesNotMatch(html, /<h1|href="\/tasks"/)
  const alone = await renderAt('/tasks/a', DETAIL, { id: 'a' })
  assert.match(alone, /<h1/); assert.match(alone, /href="\/tasks"/)
}))

test('상세: 같은 인스턴스에서 id가 바뀌면 다른 할 일의 입력·메시지가 남지 않는다', () => withTasks(async () => {
  const props = reactive({ id: 'a', embedded: true })
  const m = await clientMount(DETAIL, props, '/tasks/a')
  assert.equal(m.vm.draft.title, 'T7 가')
  m.vm.recordRunning = true
  m.vm.removing.state.status = 'failed'; m.vm.removing.state.error = { kind: 'network' }
  assert.ok(m.vm.removeMessage)
  props.id = 'b'; await nextTick()
  assert.equal(m.vm.draft.title, 'T7 나')
  assert.equal(m.vm.recordRunning, false)
  assert.equal(m.vm.removeMessage, '')
  m.app.unmount()
}))

test('상세: 이전 id의 체크리스트 응답이 늦게 와도 새 할 일의 입력을 덮지 않는다', () => withTasks(async () => {
  const { taskStore } = await load('store/appState.js')
  const saved = { mode: taskStore.mode, loadChecklist: taskStore.loadChecklist }
  const wait = {}
  taskStore.mode = ref('server')
  taskStore.loadChecklist = task => new Promise(done => { wait[task.id] = items => done({ status: 'ready', items, error: null }) })
  try {
    const props = reactive({ id: 'a', embedded: true })
    const m = await clientMount(DETAIL, props, '/tasks/a')
    props.id = 'b'; await nextTick()
    wait.b([{ id: 'nb', title: '나 하위', done: false }]); await nextTick(); await nextTick()
    assert.deepEqual(m.vm.draft.subtasks.map(i => i.title), ['나 하위'])
    wait.a([{ id: 'na', title: '가 하위', done: false }]); await nextTick(); await nextTick()
    assert.deepEqual(m.vm.draft.subtasks.map(i => i.title), ['나 하위'])
    assert.equal(m.vm.draft.title, 'T7 나')
    assert.deepEqual(m.vm.baseline.map(i => i.title), ['나 하위'])
    m.app.unmount()
  } finally { Object.assign(taskStore, saved) }
}))

test('상세: 앞 할 일의 저장·완료 응답이 다른 할 일로 옮긴 뒤 와도 새 할 일의 기준·입력·저장 상태를 바꾸지 않는다', () => withTasks(async () => {
  const { taskStore } = await load('store/appState.js')
  const saved = { saveDetail: taskStore.saveDetail, toggle: taskStore.toggle }
  const wait = {}
  taskStore.saveDetail = (base) => new Promise((ok, fail) => { wait.save = { ok, fail, id: base.id } })
  taskStore.toggle = (task) => new Promise(ok => { wait.toggle = { ok, id: task.id } })
  try {
    const props = reactive({ id: 'a', embedded: true })
    const m = await clientMount(DETAIL, props, '/tasks/a')
    m.vm.draft.title = 'T7 가 고침'; await nextTick()
    const saving = m.vm.save(); await nextTick()
    assert.equal(wait.save.id, 'a')
    const toggling = m.vm.toggleDone(); await nextTick()
    props.id = 'b'; await nextTick(); await nextTick()
    assert.equal(m.vm.base.id, 'b')
    // 앞 저장이 끝나기 전에는 B 저장을 겹쳐 보내지 않는다('저장하는 중'을 남겨 둔다)
    assert.equal(m.vm.saving.state.status, 'saving')
    await m.vm.save(); assert.equal(wait.save.id, 'a')
    // 앞 할 일 저장이 끝나도 B의 기준(id·version)·체크리스트·입력을 A로 바꾸지 않는다(다음 저장이 A를 덮어쓰지 않게)
    wait.save.ok({ task: { id: 'a', title: 'T7 가 고침', version: 9 }, baseline: [{ id: 'sa', title: '가 하위', done: false }], subtasks: [{ id: 'sa', title: '가 하위', done: false }] }); await saving
    wait.toggle.ok({ id: 'a', version: 10, status: 'DONE', done: true }); await toggling
    await nextTick()
    assert.equal(m.vm.base.id, 'b'); assert.notEqual(m.vm.base.version, 9); assert.notEqual(m.vm.base.version, 10)
    assert.equal(m.vm.draft.title, 'T7 나')
    assert.deepEqual(m.vm.draft.subtasks.map(i => i.title), [])
    assert.deepEqual(m.vm.baseline.map(i => i.title), [])
    assert.equal(m.vm.conflict, null)
    assert.equal(m.vm.saving.state.status, 'idle')
    m.app.unmount()
  } finally { Object.assign(taskStore, saved) }
}))

test('상세: 삭제는 파괴 확인을 거친다. 취소하면 남고, 확인하면 지우고 /tasks로 옮긴다(뒤로 가기가 지운 상세로 돌아오지 않게 replace)', () => withTasks(async (tasks) => {
  const { confirmState } = await load('design-system/components/tbConfirm.js')
  const m = await clientMount(DETAIL, reactive({ id: 'a', embedded: true }), '/tasks/a')
  const cancel = m.vm.remove(); await nextTick()
  assert.equal(confirmState.open, true); assert.equal(confirmState.opts.tone, 'destructive')
  confirmState.resolve(false); await cancel
  assert.ok(tasks.value.some(t => t.id === 'a')); assert.equal(m.router.currentRoute.value.path, '/tasks/a')
  const ok = m.vm.remove(); await nextTick()
  confirmState.resolve(true); await ok
  await new Promise(r => setTimeout(r, 0))
  assert.ok(!tasks.value.some(t => t.id === 'a'))
  assert.equal(m.router.currentRoute.value.path, '/tasks')
  m.app.unmount()
}))
test('상세: 삭제 뒤 이동은 replace다', () => assert.match(read(DETAIL), /router\.replace\('\/tasks'\)/))

test('기록 하위 내비게이션: 4개 항목, /tasks/7에서도 할 일이 현재, 일정·D-Day는 넣지 않는다. 세 화면에 붙어 있다', async () => {
  const at = await render('views/records/RecordsNav.vue', {}, '/tasks/7')
  assert.deepEqual([...at.matchAll(/<a [^>]*>([^<]+)</g)].map(m => m[1]), ['할 일', '루틴', '메모', '다이어리'])
  assert.deepEqual([...at.matchAll(/<a [^>]*aria-current="page"[^>]*>([^<]+)</g)].map(m => m[1]), ['할 일'])
  assert.doesNotMatch(read('views/records/RecordsNav.vue'), /\/events|\/dday|\/planner/)
  for (const file of ['views/tasks/TaskListView.vue', 'views/routines/RoutineListView.vue', 'views/memo/MemoInboxView.vue', 'views/diary/DiaryListView.vue']) assert.match(read(file), /<RecordsNav \/>/, file)
})

test('배치 CSS: 840 이상 2열, 좁으면 상세일 때 목록 열을, 목록일 때 상세 열을 display:none으로 뺀다(포커스·낭독에서도 빠진다). 토큰만 쓴다', () => {
  const css = style(LIST)
  assert.match(css, /@media\s*\(min-width:\s*840px\)\s*\{[^}]*\.tasks-layout\s*\{[^}]*grid-template-columns/)
  assert.match(css, /\[data-detail="true"\] \.tasks-list\s*\{\s*display:\s*none/)
  assert.match(css, /\[data-detail="false"\] \.tasks-detail\s*\{\s*display:\s*none/)
  assert.doesNotMatch(css, /#[0-9a-fA-F]{3,8}\b/)
  assert.doesNotMatch(css.replace(/839\.98px|840px/g, ''), /\b(?![12]px)\d+(?:\.\d+)?px/)
})
