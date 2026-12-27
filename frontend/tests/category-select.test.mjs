// 기록의 분류를 내 카테고리에서 고르는 칸(FD-72): 저장된 분류 보존, 기본 분류, 불러오기 실패·빈 목록을 검사한다.
import test, { before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRouter, createMemoryHistory } from 'vue-router'
import { startSsr, stopSsr, load, mount, render, drawn } from './helpers/ssr.mjs'

const SELECT = 'components/CategorySelect.vue'
const DEFAULT_NAMES = ['업무', '공부', '건강', '휴식', '개인', '기타', '가족']
let session, store, locale, state, list, originalFetch

const reply = (status, data) => new Response(JSON.stringify(status < 300 ? { success: true, data } : { success: false }), { status, headers: { 'Content-Type': 'application/json' } })
const tick = () => new Promise((resolve) => setTimeout(resolve, 30))
const item = (label, index) => ({ id: 'c' + index, label, color: 'slate', subs: [] })
// list: 이름 배열이면 저장한 목록, null이면 저장한 적 없음, 숫자면 그 상태 코드로 실패
async function server(url) {
  if (String(url) !== '/api/settings/categories') return reply(200, [])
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
  const { app } = await drawn('components/PostComposer.vue', {}, ['TbModal'], [router, spy])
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

test('기록 화면의 분류 선택은 모두 공용 선택 칸이고, 태그의 사용자 이름을 옮기지 않는다', () => {
  const source = (path) => readFileSync(new URL('../src/' + path, import.meta.url), 'utf8')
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
