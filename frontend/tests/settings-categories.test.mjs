// 카테고리 설정(FD-72): 계정 저장·충돌·계정 전환과 로그아웃 상태를 가짜 서버로 검사한다.
import test, { before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { h, nextTick } from 'vue'
import { startSsr, stopSsr, load, mount, drawn } from './helpers/ssr.mjs'

const VIEW = 'views/settings/SettingsCategoryView.vue'
const DEFAULT_NAMES = ['업무', '공부', '건강', '휴식', '개인', '기타', '가족']
let session, store, rows, sent, hooks, originalFetch

const reply = (status, data) => ({ ok: status < 400, status, json: async () => ({ success: status < 400, data, message: status === 409 ? '충돌' : '실패' }) })
const tick = async () => { for (let i = 0; i < 20; i++) await new Promise((resolve) => setImmediate(resolve)) }
const item = (id, label, color = 'slate') => ({ id, label, color, subs: [] })
const names = () => store.categories.items.map((c) => c.label)
const posts = () => sent.filter((call) => call.method === 'POST')
async function server(url, options = {}) {
  const path = String(url), method = options.method ?? 'GET', user = String(options.headers?.Authorization ?? '').slice(7)
  if (path !== '/api/settings/categories') return reply(200, [])
  const body = options.body ? JSON.parse(options.body) : undefined
  sent.push({ method, user, body })
  const hooked = await hooks[method]?.(user, body)
  if (hooked) return hooked
  const row = rows[user] ?? { version: 0, value: {} }
  if (method === 'GET') return reply(200, row)
  if (row.version && body.version !== row.version) return reply(409)
  return reply(200, rows[user] = { version: row.version + 1, value: body.value })
}
async function signIn(user) {
  session.accessToken = user; session.userId = user
  await tick()
}
function signOut() { delete session.userId; delete session.accessToken }

before(async () => {
  originalFetch = globalThis.fetch
  globalThis.fetch = server
  await startSsr()
  ;({ session } = await load('features/auth/session.js'))
  store = await load('store/categories.js')
})
after(async () => { globalThis.fetch = originalFetch; await stopSsr() })
beforeEach(async () => { signOut(); await tick(); rows = {}; sent = []; hooks = {} })

test('로그아웃: 기본 일곱 개만 보이고 서버를 부르지 않으며 저장하지 않는다', async () => {
  assert.deepEqual(names(), DEFAULT_NAMES)
  assert.equal(await store.saveCategories([]), false)
  assert.equal(sent.length, 0)
  assert.equal(store.categoryColor('공부'), 'var(--c-cat-violet)')
  for (const unknown of ['없는 분류', '', undefined, 'constructor']) assert.equal(store.categoryColor(unknown), 'var(--c-muted)')
})

test('저장한 적이 없으면 기본 목록이고, 첫 저장은 version 없이 색 이름으로 보낸다', async () => {
  await signIn('a')
  assert.deepEqual(names(), DEFAULT_NAMES)
  assert.equal(await store.saveCategories([{ id: 'x', label: '운동', color: 'var(--c-cat-teal)', subs: ['달리기'] }]), true)
  assert.deepEqual(posts()[0].body, { value: { items: [{ id: 'x', label: '운동', color: 'teal', subs: ['달리기'] }] } })
  assert.deepEqual(names(), ['운동'])
  assert.equal(store.categoryColor('운동'), 'var(--c-cat-teal)')
  assert.equal(await store.saveCategories([]), true)
  assert.equal(posts()[1].body.version, 1)
})

test('비워서 저장한 목록은 기본 목록으로 되살리지 않는다', async () => {
  rows.a = { version: 3, value: { items: [] } }
  await signIn('a')
  assert.deepEqual(names(), [])
  assert.equal(store.categories.status, 'ready')
})

test('불러오지 못하면 저장을 막고, 다시 불러오면 쓸 수 있다', async () => {
  hooks.GET = () => reply(500)
  await signIn('a')
  assert.equal(store.categories.status, 'failed')
  assert.deepEqual(names(), [])
  assert.equal(await store.saveCategories([item('x', '덮기')]), false)
  assert.equal(posts().length, 0)
  delete hooks.GET
  await store.loadCategories()
  assert.equal(store.categories.status, 'ready')
  assert.deepEqual(names(), DEFAULT_NAMES)
})

test('다른 곳에서 먼저 바꿨으면 보내지 않고 최신 목록을 보인다', async () => {
  rows.a = { version: 1, value: { items: [item('x', '처음')] } }
  await signIn('a')
  rows.a = { version: 2, value: { items: [item('x', '다른 기기')] } }
  assert.equal(await store.saveCategories([item('x', '내가 바꿈')]), false)
  assert.equal(posts().length, 0)
  assert.deepEqual(names(), ['다른 기기'])
  assert.match(store.categories.message, /다른 곳에서/)
})

test('읽고 보내는 사이에 바뀌어 409가 와도 최신 목록을 읽고 덮어쓰지 않는다', async () => {
  rows.a = { version: 1, value: { items: [item('x', '처음')] } }
  await signIn('a')
  hooks.POST = (user) => { rows[user] = { version: 2, value: { items: [item('x', '먼저 저장')] } }; return reply(409) }
  assert.equal(await store.saveCategories([item('x', '내가 바꿈')]), false)
  assert.deepEqual(names(), ['먼저 저장'])
  assert.match(store.categories.message, /다른 곳에서/)
  assert.equal(store.categories.saving, false)
})

test('응답 시간이 넘었지만 서버에 반영됐으면 저장한 것으로 본다', async () => {
  await signIn('a')
  hooks.POST = (user, body) => { rows[user] = { version: 1, value: body.value }; throw Object.assign(new Error('시간 초과'), { status: 504, timeout: true }) }
  assert.equal(await store.saveCategories([item('x', '반영됨')]), true)
  assert.deepEqual(names(), ['반영됨'])
  assert.equal(store.categories.version, 1)
  assert.equal(store.categories.message, '')
})

test('409 뒤에 다시 읽지 못하면 최신 목록을 불러왔다고 하지 않는다', async () => {
  await signIn('a')
  hooks.POST = () => { hooks.GET = () => reply(500); return reply(409) }
  assert.equal(await store.saveCategories([item('y', '나중')]), false)
  assert.equal(store.categories.status, 'failed')
  assert.match(store.categories.message, /저장하지 않았어요/)
  assert.doesNotMatch(store.categories.message, /불러왔어요/)
})

test('저장 전 읽기가 끊기면 보내지 않고 저장하지 않았다고 알린다', async () => {
  await signIn('a')
  hooks.GET = () => { throw new TypeError('Failed to fetch') }
  assert.equal(await store.saveCategories([item('y', '나중')]), false)
  assert.equal(posts().length, 0)
  assert.match(store.categories.message, /저장하지 않았어요/)
  assert.doesNotMatch(store.categories.message, /저장됐는지/)
  assert.equal(store.categories.status, 'ready')
})

test('계정이 바뀌면 앞 계정의 목록을 바로 비우고 늦게 온 응답을 버린다', async () => {
  rows.a = { version: 1, value: { items: [item('x', 'A의 것')] } }
  rows.b = { version: 1, value: { items: [item('y', 'B의 것')] } }
  let release
  hooks.GET = (user) => (user === 'a' ? new Promise((resolve) => { release = () => resolve(reply(200, rows.a)) }) : null)
  await signIn('a')
  session.accessToken = 'b'; session.userId = 'b'
  assert.deepEqual(names(), [])
  await tick()
  release(); await tick()
  assert.deepEqual(names(), ['B의 것'])
})

test('저장 전 읽는 사이에 계정이 바뀌면 다음 계정에 보내지 않는다', async () => {
  await signIn('a')
  let release
  hooks.GET = (user) => (user === 'a' ? new Promise((resolve) => { release = () => resolve(reply(200, { version: 0, value: {} })) }) : null)
  const saving = store.saveCategories([item('x', 'A의 것')])
  await tick()
  await signIn('b')
  release()
  assert.equal(await saving, false)
  assert.equal(posts().length, 0)
  assert.deepEqual(names(), DEFAULT_NAMES)
  assert.equal(store.categories.saving, false)
  assert.equal(store.categories.message, '')
})

test('화면: 로그아웃이면 읽기만 하고 로그인하면 저장할 수 있다고 알린다', async () => {
  const { html } = await mount(VIEW)
  assert.match(html, /예시/)
  assert.match(html, /로그인하면/)
  assert.match(html, /href="\/auth\/login"/)
  assert.doesNotMatch(html, /카테고리 추가|>수정<|>삭제</)
})

test('화면: 이름을 바꾸거나 지워도 기록은 그대로이고 하위는 저장만 한다고 알린다', async () => {
  await signIn('a')
  const { html } = await mount(VIEW)
  assert.match(html, /이미 쓴 기록의 분류는 바뀌지 않아요/)
  assert.match(html, /하위 카테고리는 저장만 해요/)
  assert.doesNotMatch(html, /시연/)
})

test('화면: 겹친 이름은 알리고 보내지 않으며, 저장 실패면 창과 입력을 남긴다', async () => {
  await signIn('a')
  const { vm } = await mount(VIEW)
  await tick()
  vm.openAdd()
  vm.draft.label = ' 업무 '
  await vm.save()
  assert.match(vm.invalid, /같은 이름/)
  assert.equal(posts().length, 0)
  vm.draft.label = '운동'
  hooks.POST = () => reply(500)
  await vm.save()
  assert.equal(vm.editing, 'new')
  assert.equal(vm.draft.label, '운동')
  delete hooks.POST
  await vm.save()
  assert.equal(vm.editing, null)
  assert.deepEqual(names(), [...DEFAULT_NAMES, '운동'])
})

test('화면: 저장과 다시 읽기가 모두 실패해도 연결이 돌아오면 창에서 다시 저장한다', async () => {
  await signIn('a')
  const { vm } = await mount(VIEW)
  await tick()
  vm.openAdd()
  vm.draft.label = '운동'
  hooks.POST = () => { hooks.GET = () => reply(500); return reply(500) }
  await vm.save()
  assert.equal(store.categories.status, 'failed')
  assert.equal(vm.editing, 'new')
  hooks = {}
  await vm.save()
  assert.equal(vm.editing, null)
  assert.deepEqual(names(), [...DEFAULT_NAMES, '운동'])
})

test('화면: 오류는 틀린 칸에 붙고, 다시 불러오지 못하면 이유를 알린다', async () => {
  await signIn('a')
  const { vm } = await mount(VIEW)
  await tick()
  vm.openAdd()
  await vm.save()
  assert.equal(vm.invalidField, 'name')
  vm.draft.label = '운동'
  vm.draft.subText = '가'.repeat(61)
  await vm.save()
  assert.equal(vm.invalidField, 'subs')
  vm.draft.subText = ''
  hooks.POST = () => { hooks.GET = () => reply(500); return reply(500) }
  await vm.save()
  await vm.save()
  assert.match(vm.invalid, /불러오지 못해/)
  assert.equal(vm.invalidField, '')
  assert.equal(posts().length, 1)
})

test('화면: 다시 열면 지난 오류를 지운다', async () => {
  await signIn('a')
  store.categories.message = '지난 오류'
  const view = await drawn(VIEW, {}, ['TbModal', 'TbButton', 'TbStateView'])
  await tick()
  assert.equal(store.categories.message, '')
  view.app.unmount()
})

test('화면: 삭제하면 포커스는 그 자리의 다음 줄로, 마지막 줄이면 앞 줄로, 목록이 비면 추가 단추로 간다', async () => {
  rows.a = { version: 1, value: { items: [item('x', '처음'), item('y', '가운데'), item('z', '끝')] } }
  await signIn('a')
  const { confirmState } = await load('design-system/components/tbConfirm.js')
  const original = globalThis.document, body = {}
  let view
  const byClass = (name) => view.find('button').filter((el) => String(el.class).split(' ').includes(name))
  const textOf = (el) => el.text + el.kids.map(textOf).join('')
  // 가짜 DOM이라 listFocus가 쓰는 클래스 선택자만 흉내 낸다. 요소끼리는 서로를 가리켜 참·거짓으로 견준다
  globalThis.document = { body, activeElement: body, querySelectorAll: (s) => byClass(s.slice(1)), querySelector: (s) => byClass(s.slice(1))[0] ?? null }
  try {
    view = await drawn(VIEW, {}, { TbModal: { render: () => null }, TbStateView: { render: () => null }, TbButton: { render: () => h('button') } })
    await tick()
    const press = async (at) => {
      const button = byClass('category-delete')[at]
      button.focus()
      const done = button.on.click()
      confirmState.resolve(true)
      await done
    }
    const focusedRow = (name) => byClass('category-delete').includes(document.activeElement) && textOf(document.activeElement.up).includes(name)
    await press(0)
    assert.ok(focusedRow('가운데'), '지운 자리의 다음 줄')
    await press(1)
    assert.ok(focusedRow('가운데'), '마지막 줄을 지우면 앞 줄')
    await press(0)
    assert.ok(document.activeElement === byClass('category-add')[0], '목록이 비면 추가 단추')
    assert.equal(posts().length, 3)
  } finally {
    view?.app.unmount()
    globalThis.document = original
  }
})

test('화면: 고치던 카테고리가 다른 곳에서 지워졌으면 알리고 다시 만들지 않는다', async () => {
  rows.a = { version: 1, value: { items: [item('x', '처음'), item('y', '남음')] } }
  await signIn('a')
  const { vm } = await mount(VIEW)
  await tick()
  vm.openEdit(vm.cats[0])
  vm.draft.label = '바꿈'
  rows.a = { version: 2, value: { items: [item('y', '남음')] } }
  await vm.save()
  assert.equal(posts().length, 0)
  await vm.save()
  assert.equal(posts().length, 0)
  assert.match(vm.invalid, /지워졌어요/)
})

test('화면: 계정이 바뀌면 열어 둔 창을 닫는다', async () => {
  await signIn('a')
  const stubs = { TbModal: { render: () => null }, TbButton: { render: () => null }, TbStateView: { render: () => null } }
  const view = await drawn(VIEW, {}, stubs, [])
  await tick()
  const vm = view.app._instance.setupState
  vm.openAdd(); await nextTick()
  await signIn('b')
  assert.equal(vm.editing, null)
  view.app.unmount()
})
