// 일정 템플릿이 계정에 저장되고, 적용하면 응답을 잃거나 두 번 눌러도 일정이 하나만 생기는지 검사한다(FD-20).
import test, { before, after, afterEach, mock } from 'node:test'
import assert from 'node:assert/strict'
import { h } from 'vue'
import { createRouter, createMemoryHistory } from 'vue-router'
import { startSsr, stopSsr, load, mount, drawn } from './helpers/ssr.mjs'

const DAY = '2026-12-18', NEXT = '2026-12-19'
const VIEW = 'views/events/EventTemplatesView.vue'
let session, boundary, eventStore
const original = globalThis.fetch
before(async () => {
  await startSsr()
  session = (await load('features/auth/session.js')).session
  boundary = (await load('features/records/dayBoundary.mjs')).dayBoundary
  eventStore = (await load('store/appState.js')).eventStore
})
after(stopSsr)
afterEach(async () => {
  session.userId = ''; session.accessToken = ''
  await tick()
  globalThis.fetch = original
  mock.timers.reset()
  Object.assign(boundary.state, { status: 'idle', profile: null, startHour: 0, timeZone: '' })
})

const tick = () => new Promise((resolve) => setImmediate(resolve))
const until = async (done) => { for (let i = 0; i < 50 && !done(); i++) await tick(); assert.ok(done(), '기다린 상태가 오지 않았다') }
const reply = (data, status = 200, message = '') => new Response(JSON.stringify({ success: status < 400, data, message }), { status })

/** 템플릿·일정·프로필만 흉내 낸 서버. faults·putFaults에 함수를 넣으면 다음 일정 생성·수정 하나를 가로챈다. */
function server({ templates = [] } = {}) {
  const db = { templates: templates.map((t) => ({ version: 0, ...t })), schedules: [], keys: new Map(), sent: [], faults: [], putFaults: [], down: false }
  let nextId = 0
  globalThis.fetch = async (url, options = {}) => {
    const { pathname, searchParams } = new URL(url, 'http://x'), method = options.method ?? 'GET'
    const body = options.body ? JSON.parse(options.body) : undefined
    const [, , first, second, third] = pathname.split('/')
    if (pathname === '/api/user/profile') await db.profileGate
    if (pathname === '/api/user/profile') return db.profileBroken ? reply(null, 500) : reply({ nickname: 'n', timeZone: 'Asia/Seoul', extra: { dayStartHour: 4 } })
    const rows = first === 'events' ? db.templates : db.schedules
    const id = first === 'events' ? third : second
    if (method !== 'GET') db.sent.push({ method, pathname, body, key: options.headers?.['Idempotency-Key'] })
    if (method === 'GET') {
      if (db.down && first === 'events') throw new TypeError('Failed to fetch')
      if (id) return rows.some((r) => r.id === id) ? reply(rows.find((r) => r.id === id)) : reply(null, 404)
      return reply({ items: rows, total: searchParams.has('page') ? rows.length : 0 })
    }
    if (method === 'DELETE') { rows.splice(rows.findIndex((r) => r.id === id), 1); return reply(null) }
    if (method === 'PUT') {
      const index = rows.findIndex((r) => r.id === id)
      if (index < 0) return reply(null, 404)
      if (rows[index].version !== body.version) return reply(null, 409)
      const replace = () => { rows[index] = { ...body, id, version: body.version + 1 }; return reply(rows[index]) }
      return first !== 'events' && db.putFaults.length ? db.putFaults.shift()(replace) : replace()
    }
    const insert = () => { const row = { ...body, id: 's' + ++nextId, version: 0 }; rows.push(row); return row }
    if (first === 'events') {
      const key = options.headers?.['Idempotency-Key']
      const store = () => { if (key && db.keys.has(key)) return reply(db.keys.get(key), 201); const row = insert(); if (key) db.keys.set(key, row); return reply(row, 201) }
      return db.faults.length ? db.faults.shift()(store) : store()
    }
    const key = options.headers?.['Idempotency-Key']
    const create = () => {
      const held = key && db.keys.get(key)
      if (held) {
        if (held.body !== options.body) return reply(null, 409, '같은 요청 키로 다른 내용을 보냈습니다.')
        const row = rows.find((r) => r.id === held.id)
        return row ? reply(row, 201) : reply(null, 404)
      }
      const row = insert()
      if (key) db.keys.set(key, { body: options.body, id: row.id })
      return reply(row, 201)
    }
    return db.faults.length ? db.faults.shift()(create) : create()
  }
  return db
}
const lost = (run) => { run(); throw new TypeError('Failed to fetch') } // 반영됐는데 응답만 잃었다
const posts = (db) => db.sent.filter((s) => s.method === 'POST' && s.pathname === '/api/schedules')

const TEMPLATE = { id: 't1', title: '주간 회의', color: 'blue', category: '업무', duration: 60, repeat: '매일', alarm: 10 }
let accounts = 0
/** 새 계정으로 로그인해 화면을 열고 목록이 올 때까지 기다린다. */
async function open(templates = [TEMPLATE], user = 'u-' + ++accounts) {
  const db = server({ templates })
  session.accessToken = 't'; session.userId = user
  const { vm } = await mount(VIEW, {}, '/events/templates')
  await until(() => vm.templates.length === templates.length && eventStore.state.loaded)
  return { vm, db }
}
const at = (time) => { mock.timers.reset(); mock.timers.enable({ apis: ['Date'], now: +new Date(`${NEXT}T${time}:00+09:00`) }) }
const where = (vm) => vm.router.currentRoute.value.fullPath

test('로그아웃: 예시를 보이고, 적용해도 창을 열거나 일정을 만들지 않고 로그인을 안내한다', async () => {
  const db = server()
  const { vm, html } = await mount(VIEW, {}, '/events/templates')
  assert.match(html, /시연용 예시/)
  assert.doesNotMatch(html, /사용 횟수|알림|반복/, '적용에 반영되지 않는 칸은 보이지 않는다')
  await vm.openApply(vm.templates[0])
  assert.equal(vm.applyTarget, null)
  assert.match(vm.notice, /로그인하면/)
  assert.deepEqual(db.sent, [])
})

test('저장: 새 템플릿은 서버에 넣고, 수정은 저장돼 있던 반복·알림을 지우지 않는다', async () => {
  const { vm, db } = await open()
  vm.openAdd()
  Object.assign(vm.draft, { title: ' 병원 ', duration: 30, category: '건강' })
  await vm.save()
  assert.deepEqual(db.sent[0].body, { title: '병원', color: 'mint', category: '건강', duration: 30 })
  assert.equal(vm.editing, null)
  vm.openEdit(vm.templates.find((t) => t.id === 't1'))
  vm.draft.duration = 90
  await vm.save()
  assert.deepEqual(db.sent[1].body, { title: '주간 회의', color: 'blue', category: '업무', duration: 90, repeat: '매일', alarm: 10, version: 0 })
})

test('저장: 응답을 못 받고 다시 저장해도 템플릿은 하나다(IMP-109 ⑤). 저장된 뒤와 내용을 바꾼 뒤는 다른 요청이다', async () => {
  const { vm, db } = await open()
  vm.openAdd(); vm.draft.title = '병원'
  db.faults.push(lost)
  await vm.save()
  assert.equal(vm.editing, 'new')
  await vm.save()
  assert.equal(db.templates.filter((t) => t.title === '병원').length, 1)
  assert.ok(db.sent[0].key)
  assert.equal(db.sent[1].key, db.sent[0].key)
  vm.openAdd(); vm.draft.title = '병원'
  db.faults.push(lost)
  await vm.save()
  vm.draft.title = '치과'
  await vm.save()
  assert.notEqual(db.sent[2].key, db.sent[1].key, '저장이 끝난 뒤의 같은 내용은 새 템플릿이다')
  assert.notEqual(db.sent[3].key, db.sent[2].key, '내용이 다르면 새 키다')
})

test('소요 시간은 1~1440의 정수만 저장한다', async () => {
  const { vm, db } = await open()
  vm.openAdd(); vm.draft.title = 'x'
  for (const duration of [0, 1441, 1.5, '']) { vm.draft.duration = duration; await vm.save() }
  assert.deepEqual(db.sent, [])
})

test('409: 덮어쓰지 않고 비교를 보이며, 내 내용으로 다시 저장하면 최신 반복·알림을 지킨다', async () => {
  const { vm, db } = await open()
  vm.openEdit(vm.templates[0])
  vm.draft.title = '내 제목'
  db.templates[0] = { ...db.templates[0], title: '서버 제목', repeat: '매월 1일', version: 1 }
  await vm.save()
  assert.equal(vm.conflict.latest.title, '서버 제목')
  assert.equal(db.sent.length, 1)
  assert.equal(vm.compareRows[0].mine, '내 제목')
  await vm.keepMine()
  assert.deepEqual([db.sent[1].body.title, db.sent[1].body.repeat, db.sent[1].body.version], ['내 제목', '매월 1일', 1])
  vm.openEdit(vm.templates[0])
  db.templates[0] = { ...db.templates[0], title: '또 서버', version: 3 }
  vm.draft.title = '또 나'
  await vm.save()
  vm.useLatest()
  assert.deepEqual([vm.draft.title, vm.conflict, db.sent.length], ['또 서버', null, 3])
})

test('적용: 계정의 오늘을 기본으로 일정 하나를 만들고 그 일정으로 간다. 두 번 눌러도 하나다', async () => {
  at('02:00') // 하루 시작 4시라 계정의 오늘은 전날이다
  const { vm, db } = await open()
  await vm.openApply(vm.templates[0])
  assert.deepEqual([vm.when.date, vm.when.start, vm.endTime], [DAY, '09:00', '10:00'])
  await Promise.all([vm.confirmApply(), vm.confirmApply()])
  assert.equal(posts(db).length, 1)
  assert.deepEqual(posts(db)[0].body, { title: '주간 회의', category: '업무', startDate: DAY, endDate: DAY, startTime: '09:00', endTime: '10:00', attendeeIds: [] }, '템플릿 색 이름은 일정 색이 아니라 보내지 않는다')
  assert.ok(posts(db)[0].key)
  assert.equal(where(vm), '/events?id=s1')
  assert.equal(vm.applyTarget, null)
  assert.ok(eventStore.list.value.some((e) => e.id === 's1'), '일정 목록에도 바로 나타난다')
})

test('응답을 잃고 다시 눌러도 같은 키를 써서 일정은 하나다', async () => {
  const { vm, db } = await open()
  await vm.openApply(vm.templates[0])
  db.faults.push(lost)
  await vm.confirmApply()
  assert.equal(vm.unsure, true)
  assert.equal(where(vm), '/events/templates')
  await vm.confirmApply()
  assert.equal(posts(db)[1].key, posts(db)[0].key)
  assert.equal(db.schedules.length, 1)
  assert.equal(where(vm), '/events?id=s1')
})

test('응답을 잃은 뒤 창을 닫고 시각을 고쳐 눌러도, 처음 만든 일정을 새 시각으로 고친다', async () => {
  const { vm, db } = await open()
  await vm.openApply(vm.templates[0])
  vm.when.start = '13:00'
  db.faults.push(lost)
  await vm.confirmApply()
  vm.closeApply()
  await vm.openApply(vm.templates[0])
  assert.deepEqual([vm.when.start, vm.unsure], ['13:00', true], '앞서 보낸 시각을 다시 보인다')
  vm.when.start = '15:00'
  await vm.confirmApply()
  assert.equal(new Set(posts(db).map((p) => p.key)).size, 1)
  assert.deepEqual([db.schedules.length, db.schedules[0].startTime, db.schedules[0].endTime], [1, '15:00', '16:00'])
})

test('만들기와 고치기의 응답을 잇달아 잃어도, 다시 누르면 화면에서 고른 시각의 일정 하나만 남는다', async () => {
  const { vm, db } = await open()
  await vm.openApply(vm.templates[0])
  db.faults.push(lost)
  await vm.confirmApply()
  vm.when.start = '10:00'
  db.putFaults.push(lost)
  await vm.confirmApply()
  assert.deepEqual([db.schedules[0].startTime, vm.unsure, where(vm)], ['10:00', true, '/events/templates'])
  vm.closeApply()
  await vm.openApply(vm.templates[0])
  assert.equal(vm.when.start, '10:00', '마지막에 고른 값을 채운다')
  vm.when.start = '09:00' // 처음 보낸 값으로 되돌려도 서버의 10:00을 고쳐야 한다
  await vm.confirmApply()
  assert.deepEqual([db.schedules.length, db.schedules[0].startTime, db.schedules[0].endTime], [1, '09:00', '10:00'])
  assert.equal(where(vm), '/events?id=s1')
})

test('다시 적용할 때 일정 화면에서 고친 제목은 덮지 않고, 그사이 고친 템플릿 제목은 넣는다', async () => {
  const { vm, db } = await open()
  await vm.openApply(vm.templates[0])
  db.faults.push(lost)
  await vm.confirmApply()
  Object.assign(db.schedules[0], { title: '팀 A 회의', version: 1 })
  vm.when.start = '15:00'
  db.putFaults.push(lost)
  await vm.confirmApply()
  assert.deepEqual([db.schedules[0].title, db.schedules[0].startTime], ['팀 A 회의', '15:00'])
  vm.closeApply()
  vm.openEdit(vm.templates[0])
  vm.draft.title = '월간 회의'
  await vm.save()
  await vm.openApply(vm.templates[0])
  await vm.confirmApply()
  assert.deepEqual([db.schedules.length, db.schedules[0].title, db.schedules[0].startTime], [1, '월간 회의', '15:00'])
})

test('409(처리 중)는 키를 지키고, 400은 잊는다', async () => {
  const { vm, db } = await open()
  await vm.openApply(vm.templates[0])
  db.faults.push((create) => { create(); return reply(null, 409, '같은 요청을 처리하는 중입니다.') })
  await vm.confirmApply()
  await vm.confirmApply()
  assert.equal(posts(db)[1].key, posts(db)[0].key)
  assert.equal(db.schedules.length, 1)
  await vm.openApply(vm.templates[0])
  db.faults.push(() => reply(null, 400, '제목을 확인해 주세요.'))
  await vm.confirmApply()
  assert.match(vm.applyFailure, /제목을 확인해 주세요/)
  assert.equal(vm.unsure, false)
  await vm.confirmApply()
  assert.notEqual(posts(db)[3].key, posts(db)[2].key)
})

test('처음 만든 일정이 그사이 지워졌으면 새 키로 다시 만든다', async () => {
  const { vm, db } = await open()
  await vm.openApply(vm.templates[0])
  db.faults.push(lost)
  await vm.confirmApply()
  db.schedules.splice(0)
  await vm.confirmApply()
  assert.equal(db.schedules.length, 1)
  assert.notEqual(posts(db).at(-1).key, posts(db)[0].key)
})

test('계정을 바꾼 뒤에는 늦게 온 응답으로 옮기지 않으며, 앞 계정의 키를 쓰지 않는다', async () => {
  const { vm, db } = await open()
  await vm.openApply(vm.templates[0])
  let release
  db.faults.push((create) => new Promise((resolve) => { release = () => resolve(create()) }))
  const pending = vm.confirmApply()
  await until(() => release)
  session.userId = 'u-other'
  release()
  await pending
  assert.equal(where(vm), '/events/templates')
  await until(() => vm.templates.length === 1)
  await vm.openApply(vm.templates[0])
  assert.equal(vm.unsure, false)
  await vm.confirmApply()
  assert.notEqual(posts(db)[1].key, posts(db)[0].key)
})

test('IMP-110 ⑥: 로그아웃 상태에서는 편집 창 안에도 예시 안내를 보인다', async () => {
  server()
  const box = { render() { return h('div', this.$slots.default?.()) } }
  const empty = { render: () => null }
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:pathMatch(.*)*', component: empty }] })
  const view = await drawn(VIEW, {}, { TbModal: box, TbButton: empty, ListFilterBar: empty, PageActions: empty, ConflictCompare: empty, SaveStatus: empty, CategorySelect: empty }, [router])
  const shown = () => view.text().split('지금 보이는 템플릿은 시연용 예시예요.').length - 1
  assert.equal(shown(), 1)
  view.find('button').find((el) => el.text.trim() === '수정').on.click()
  await tick()
  assert.equal(shown(), 2)
  view.app.unmount()
})

/** 실제 template을 그려 누른다. SSR mount에서는 watch가 돌지 않아 계정 전환은 여기서 본다. */
async function screen(user, faults = {}) {
  const db = Object.assign(server({ templates: [TEMPLATE] }), faults) // 프로필은 로그인하자마자 읽으므로 로그인 전에 둔다
  session.accessToken = 't'; session.userId = user
  const box = { render() { return h('div', [this.$attrs.title, this.$slots.default?.(), this.$slots.footer?.()]) } }
  const press = { render() { return h('button', this.$slots.default?.()) } }
  const empty = { render: () => null }
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:pathMatch(.*)*', component: empty }] })
  const view = await drawn(VIEW, {}, { TbModal: box, TbButton: press, ListFilterBar: empty, PageActions: empty, ConflictCompare: empty, SaveStatus: empty }, [router])
  const button = (name) => view.find('button').find((el) => el.text.trim() === name || el.kids.map((k) => k.text).join('').trim() === name)
  await until(() => button('적용'))
  return { db, view, button }
}

test('화면: 계정 정보를 읽는 동안 진행 중이라고 보이고, 못 읽으면 날짜가 빈 까닭을 알린다', async () => {
  let release
  const { view, button } = await screen('u-slow', { profileGate: new Promise((resolve) => { release = resolve }), profileBroken: true })
  button('적용').on.click()
  await tick()
  assert.equal(button('적용하는 중')['aria-busy'], 'true')
  release()
  await until(() => view.text().includes('일정 만들기'))
  assert.match(view.text(), /계정 정보를 불러오지 못해 날짜를 채우지 않았어요/)
  assert.ok(button('적용'))
  view.app.unmount()
})

test('화면: 적용 창은 끝나는 시각을 보이고, 계정이 바뀌면 바로 닫히며, 앞 계정의 요청이 새 창을 잠그지 않는다', async () => {
  const { db, view, button } = await screen('u-drawn')
  button('적용').on.click()
  await until(() => view.text().includes('일정 만들기'))
  assert.match(view.text(), /‘주간 회의’ 일정 만들기[\s\S]*끝나는 시각 10:00/)
  let release
  db.faults.push((create) => new Promise((resolve) => { release = () => resolve(create()) }))
  button('일정 만들기').on.click()
  await until(() => release)
  assert.equal(button('일정 만들기').loading, true)
  session.userId = 'u-drawn-2'
  await tick()
  assert.doesNotMatch(view.text(), /일정 만들기|끝나는 시각/)
  await until(() => button('적용'))
  button('적용').on.click()
  await until(() => view.text().includes('일정 만들기'))
  assert.equal(button('일정 만들기').loading, false)
  release()
  await tick()
  assert.match(view.text(), /일정 만들기/, '늦게 끝난 앞 계정 요청이 새 창을 닫지 않는다')
  view.app.unmount()
})

test('자정을 넘기면 이유를 알리고 보내지 않는다', async () => {
  const { vm, db } = await open([{ ...TEMPLATE, duration: 60 }])
  await vm.openApply(vm.templates[0])
  vm.when.start = '23:00'
  assert.match(vm.blocked, /자정/)
  await vm.confirmApply()
  vm.when.date = ''; vm.when.start = '09:00'
  await vm.confirmApply()
  assert.deepEqual(db.sent, [])
  vm.when.date = DAY; vm.when.start = '22:59'
  assert.deepEqual([vm.blocked, vm.endTime], ['', '23:59'])
})

test('분류 없는 템플릿도 검색하고 수정할 수 있다', async () => {
  const { vm } = await open([{ id: 't2', title: '산책', duration: 20 }])
  vm.query = '산'
  assert.equal(vm.visible.length, 1)
  assert.deepEqual(vm.FILTER_GROUPS[0].options.map((o) => o.value), ['전체'])
  vm.openEdit(vm.templates[0])
  assert.equal(vm.canSave, true)
})

test('불러오지 못하면 빈 목록처럼 보이지 않고 다시 시도한다', async () => {
  const db = server({ templates: [TEMPLATE] })
  db.down = true
  session.accessToken = 't'; session.userId = 'u-down'
  const store = (await load('store/eventTemplates.js')).eventTemplateStore
  await until(() => store.state.error)
  const { html } = await mount(VIEW, {}, '/events/templates')
  assert.match(html, /템플릿을 불러오지 못했어요/)
  assert.doesNotMatch(html, /저장된 템플릿이 없어요/)
  db.down = false
  await store.reload()
  assert.equal(store.list.value.length, 1)
})
