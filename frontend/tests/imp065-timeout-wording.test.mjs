// 시간 초과를 '못 했다'고 단정하지 않는지, 영어 화면에 할 일 안내가 한국어로 남지 않는지, 409 뒤 완료 칸이 풀리는지 검사한다(IMP-065 (7)(8)(10)).
import test, { after, before, mock } from 'node:test'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { effectScope, ref } from 'vue'
import { drawn, load, mount, render, startSsr, stopSsr } from './helpers/ssr.mjs'
import { createBundleEditor } from '../src/features/career/portfolioBundles.mjs'
import { createLogEditor } from '../src/components/worklog/logEditor.mjs'
import { createSaveState, saveFailureMessage } from '../src/features/records/saveState.mjs'
import { createTaskStore } from '../src/features/records/taskStore.mjs'
import { translate } from '../src/features/i18n/translate.mjs'

const WRITE = '30초 동안 응답이 없어 서버에 반영됐는지 알 수 없어요. 이미 반영됐는지 확인한 뒤 다시 시도해 주세요.'
const timeout = () => Object.assign(new Error(WRITE), { status: 504, timeout: true })
const fail = (status, message = '안내') => Object.assign(new Error(message), status == null ? {} : { status })

const HANG = Symbol('답 없음')
const originalFetch = globalThis.fetch
let routes = () => undefined, sent = [], hanging = () => {}
globalThis.fetch = async (url, options = {}) => {
  const method = options.method ?? 'GET', path = String(url).replace(/^[a-z]+:\/\/[^/]+/, '')
  sent.push(`${method} ${path}`)
  const answer = await routes(method, path, options)
  if (answer === HANG) return new Promise((_, reject) => { options.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))); hanging() })
  const [status, data] = answer ?? [200, path.includes('?page=') ? { items: [], total: 0 } : []]
  return new Response(JSON.stringify({ success: status < 400, data, message: '안내' }), { status })
}
const flush = async () => { for (let i = 0; i < 30; i++) await new Promise(setImmediate) }
/** run()이 답 없는 요청을 보낼 때까지 기다린 뒤 30초를 흘려 실제 apiRequest의 시간 초과를 낸다. */
async function timeOut(run) {
  mock.timers.enable({ apis: ['setTimeout'] })
  try {
    const reached = new Promise((resolve) => { hanging = resolve })
    const job = run()
    await reached
    mock.timers.tick(30000)
    await flush()
    return await job
  } finally { mock.timers.reset() }
}

let session, confirmState
before(async () => {
  await startSsr()
  ;({ session } = await load('features/auth/session.js'))
  ;({ confirmState } = await load('design-system/components/tbConfirm.js'))
})
after(async () => { globalThis.fetch = originalFetch; delete globalThis.document; await stopSsr() })
/** 계정을 다시 넣어 저장소들이 지금 routes로 새로 읽게 한다. */
async function signIn(next) {
  session.userId = null
  routes = next
  Object.assign(session, { accessToken: 'a', refreshToken: 'r', userId: 'u1' })
  await flush()
  sent = []
}
/** 확인 창에 '예'를 누르며 삭제 동작을 끝까지 돌린다. */
const confirmed = async (run) => { const job = run(); await flush(); confirmState.resolve(true); await job }
const paged = (items) => [200, { items, total: items.length }]

/* ---------- (7) ---------- */
test('일정 삭제가 시간 초과면 단정하지 않고 다시 읽는다. 없어졌으면 창을 닫고, 남아 있으면 확인하라고 알린다', async () => {
  const row = { id: 'e1', version: 1, title: '회의', startDate: '2026-12-23', endDate: '2026-12-23', startTime: '09:00', endTime: '10:00', category: '업무' }
  for (const applied of [true, false]) {
    let rows = [row]
    await signIn((method, path) => {
      if (method === 'DELETE') { if (applied) rows = []; return HANG }
      if (path.startsWith('/api/schedules?')) return paged(rows)
    })
    const { vm } = await mount('views/events/EventListView.vue', {}, '/events')
    vm.openDetail()
    sent = []
    await timeOut(() => confirmed(() => vm.removeActive()))
    assert.equal(sent.filter((line) => line.startsWith('GET /api/schedules?')).length, 1, '다시 읽는다')
    assert.equal(vm.showDetailModal, !applied)
    if (!applied) assert.equal(vm.removeMessage, WRITE)
  }
  await signIn((method, path) => (method === 'DELETE' ? [500] : path.startsWith('/api/schedules?') ? paged([row]) : undefined))
  const { vm } = await mount('views/events/EventListView.vue', {}, '/events')
  vm.openDetail()
  await confirmed(() => vm.removeActive())
  assert.equal(vm.removeMessage, '삭제하지 못했어요. 잠시 뒤 다시 시도해 주세요.')
})

test('포트폴리오 묶음 삭제가 시간 초과면 단정하지 않고 다시 읽는다', async () => {
  let reloads = 0, thrown = timeout()
  const store = { isPending: () => false, reload: async () => { reloads++ }, remove: async () => { throw Object.assign(thrown, { kind: thrown.status ? 'server' : 'network' }) } }
  const scope = effectScope()
  const editor = scope.run(() => createBundleEditor({ store, items: () => [], owner: () => 'me', ready: () => true }))
  await editor.remove({ id: 'b1' })
  assert.deepEqual([editor.deleteErrors.value.b1, reloads], [WRITE, 1])
  thrown = fail()
  await editor.remove({ id: 'b1' })
  assert.deepEqual([editor.deleteErrors.value.b1, reloads], ['삭제하지 못했어요. 연결을 확인하고 다시 시도해 주세요.', 1])
  let release, done = false
  thrown = timeout()
  store.reload = () => new Promise((resolve) => { release = resolve })
  const job = editor.remove({ id: 'b1' }).then(() => { done = true })
  await flush()
  assert.equal(done, false, '다시 읽기를 기다린 뒤에 끝난다')
  release()
  await job
  scope.stop()
})

const NOTICE = { id: 'n1', version: 1, kind: '할 일', title: '마감', read: false, createdAt: '2026-12-23T00:00:00Z', action: { kind: 'task', id: 't1' } }
test('알림 바로 처리·읽음 저장이 시간 초과면 단정하지 않는다. 다시 읽기가 실패해도 그 안내가 남는다', async () => {
  const people = await load('store/people.js')
  for (const reread of [true, false]) {
    let listOk = true
    await signIn((method, path) => {
      if (path.startsWith('/api/notifications?')) return listOk ? [200, { items: [NOTICE] }] : [500]
      if (/\/actions\/|read-all/.test(path)) { listOk = reread; return HANG }
    })
    await people.loadNotifications()
    sent = []
    await timeOut(() => people.actOnNotification(people.notifications.value[0], 'complete'))
    assert.equal(people.notificationState.message, WRITE, `처리 reread=${reread}`)
    assert.ok(sent.includes('GET /api/tasks'), '할 일을 다시 읽는다')
    listOk = true
    sent = []
    await timeOut(() => people.actOnNotification({ ...NOTICE, action: { kind: 'routine', id: 'r1' } }, 'complete'))
    assert.ok(sent.some((line) => line.startsWith('GET /api/routine-records')), '루틴을 다시 읽는다')
    listOk = true
    sent = []
    await timeOut(() => people.actOnNotification({ ...NOTICE, action: { kind: 'routine', id: 'r1' } }, 'snooze'))
    assert.equal(sent.some((line) => line.startsWith('GET /api/routine-records')), false, '미루기는 루틴을 바꾸지 않는다')
    listOk = true
    await people.loadNotifications()
    people.notificationState.message = ''
    await timeOut(async () => { people.markAllRead(); for (let i = 0; i < 200 && !people.notificationState.message; i++) await new Promise(setImmediate); await flush() })
    assert.equal(people.notificationState.message, WRITE, `읽음 reread=${reread}`)
  }
  await signIn((method, path) => (path.startsWith('/api/notifications?') ? [200, { items: [NOTICE] }] : path.includes('read-all') ? [400] : undefined))
  await people.loadNotifications()
  people.notificationState.message = ''
  people.markAllRead()
  await flush()
  assert.equal(people.notificationState.message, '알림을 바꾸지 못했어요. 다시 시도해 주세요.')
  const { actionErrorText } = await load('features/notifications/notificationClient.mjs')
  assert.equal(actionErrorText(fail(500), NOTICE), '처리하지 못했어요. 잠시 뒤 다시 시도해 주세요.')
})

/** 서버 흉내. applied면 답이 없어도 반영됐고, readable이 false면 다시 읽기가 실패한다. */
function workLog() {
  const day = '2026-12-17'
  const saved = { id: day, date: day, version: 1, items: [], shares: [] }
  const server = { logs: [saved], history: [{ savedAt: 't', items: [] }], thrown: timeout(), applied: false, readable: true, reads: 0 }
  const client = {
    async days() { server.reads++; if (!server.readable) throw fail(500); return { logs: [...server.logs], leaves: [], holidays: [], holidayYears: [2026, 2027] } },
    async removeLog() { if (server.applied) server.logs = []; throw server.thrown },
    async history() { if (!server.readable) throw fail(500); return [...server.history] },
    async clearHistory() { if (server.applied) server.history = []; throw server.thrown },
  }
  const scope = effectScope()
  const editor = scope.run(() => createLogEditor({ client, owner: () => 'me', today: () => day, settled: async () => {}, projects: () => [], newId: () => 'n', dismiss: () => {}, confirm: async () => true, createLeave: async () => {}, createProject: async () => ({}) }))
  return { server, client, editor, scope }
}
const WORK_REMOVE = '삭제하지 못했어요. 연결을 확인하고 다시 시도해 주세요.'

test('업무일지 지우기가 시간 초과면 다시 읽기를 기다린다. 없어졌으면 지운 것으로 마무리하고 이력 판을 닫는다', async () => {
  const { server, editor, scope } = workLog()
  await flush()
  server.thrown = fail()
  assert.equal(await editor.remove(), false)
  assert.equal(editor.removeError, WORK_REMOVE)
  server.thrown = timeout()
  server.reads = 0
  assert.equal(await editor.remove(), false, '남아 있으면 지운 것이 아니다')
  assert.deepEqual([editor.removeError, server.reads, editor.base?.version], [WRITE, 1, 1])
  server.applied = true
  server.readable = false
  assert.equal(await editor.remove(), false, '다시 읽지 못하면 지웠다고 하지 않는다')
  assert.deepEqual([editor.removeError, editor.base?.version], [WRITE, 1])
  server.readable = true
  await editor.openHistory()
  assert.equal(await editor.remove(), true)
  assert.deepEqual([editor.removeError, editor.base, editor.history], ['', null, null])
  scope.stop()
})

test('업무일지 지우기가 시간 초과 뒤 없어진 것을 확인해도 저장하지 않은 입력은 남는다', async () => {
  const { server, editor, scope } = workLog()
  await flush()
  editor.addItem()
  server.applied = true
  assert.equal(await editor.remove(), true)
  assert.deepEqual([editor.base, editor.draft.items.length, editor.dirty], [null, 1, true])
  scope.stop()
})

test('이력 지우기가 시간 초과면 다시 읽기를 기다린다. 비었으면 지운 것으로, 남았으면 확인하라고 알린다', async () => {
  const { server, editor, scope } = workLog()
  await flush()
  await editor.openHistory()
  server.thrown = fail(500)
  assert.equal(await editor.clearHistory(), false)
  assert.equal(editor.history.error, '이력을 지우지 못했어요. 연결을 확인하고 다시 시도해 주세요.')
  server.thrown = timeout()
  assert.equal(await editor.clearHistory(), false)
  assert.deepEqual([editor.history.error, editor.history.rows.length], [WRITE, 1])
  server.applied = true
  assert.equal(await editor.clearHistory(), true)
  assert.deepEqual([editor.history.error, editor.history.rows.length], ['', 0])
  scope.stop()
})

test('이력의 늦은 다시 읽기는 그 사이 지운 이력을 되살리지 않는다', async () => {
  const { client, editor, scope } = workLog()
  await flush()
  await editor.openHistory()
  let release
  client.history = () => new Promise((resolve) => { release = resolve })
  const slow = editor.clearHistory()
  await flush()
  client.clearHistory = async () => {}
  assert.equal(await editor.clearHistory(), true)
  release([{ savedAt: 't', items: [] }])
  await slow
  await flush()
  assert.equal(editor.history.rows.length, 0)
  scope.stop()
})

test('업무 기록 삭제가 시간 초과면 단정하지 않고 다시 읽는다', async () => {
  let answer = HANG
  await signIn((method) => (method === 'DELETE' ? answer : undefined))
  const { vm } = await mount('components/WorkRecords.vue', { projects: [] })
  const record = { id: 'w1', version: 1, title: '연차' }
  await timeOut(() => confirmed(() => vm.remove(record)))
  assert.equal(vm.removeError, WRITE)
  assert.ok(sent.some((line) => line.startsWith('GET ')), '다시 읽는다')
  answer = [500]
  sent = []
  await confirmed(() => vm.remove(record))
  assert.equal(vm.removeError, '삭제하지 못했어요. 연결을 확인하고 다시 시도해 주세요.')
  assert.equal(sent.some((line) => line.startsWith('GET ')), false)
})

test('경력 이력 지우기가 시간 초과면 다시 읽는다. 지워졌으면 지웠다고, 남아 있으면 확인하라고 알린다', async (t) => {
  globalThis.document = { body: null, activeElement: null }
  // 실패해도 지워야 뒤 시험의 확인 창이 가짜 document를 읽지 않는다
  t.after(() => { delete globalThis.document })
  const row = { careerId: 'c1', current: { title: '프로젝트 2' }, entries: [{ version: 1, action: 'updated', changedAt: '2026-12-23T00:00:00Z', snapshot: { title: '프로젝트' } }] }
  for (const [answer, applied, shown, readable = true] of [[HANG, true, '변경 이력을 지웠어요'], [HANG, false, WRITE], [HANG, false, WRITE, false], [[500], false, '이력을 지우지 못했어요. 잠시 뒤 다시 시도해 주세요.']]) {
    let rows = [row], asked = false
    await signIn((method, path) => {
      if (method === 'DELETE') { asked = true; if (applied) rows = []; return answer }
      if (path.includes('histor')) return asked && !readable ? [500] : [200, rows]
    })
    const view = await drawn('components/CareerHistoryPanel.vue', { projects: [], maskCompany: false })
    await flush()
    const button = view.find('button').find((el) => el.on.click)
    assert.ok(button, '이력 지우기 단추')
    const press = () => confirmed(() => button.on.click({ currentTarget: { focus() {}, parentElement: { scrollIntoView() {} } } }))
    await (answer === HANG ? timeOut(press) : press())
    await flush()
    assert.ok(view.text().includes(shown), shown)
    if (shown !== '이력을 지우지 못했어요. 잠시 뒤 다시 시도해 주세요.') assert.equal(view.text().includes('지우지 못했어요'), false)
    view.app.unmount()
  }
})

test('문의 보내기가 시간 초과면 못 보냈다고 하지 않고 내 문의를 다시 읽는다. 쓴 내용은 남는다', async () => {
  let answer = HANG
  await signIn((method) => (method === 'POST' ? answer : undefined))
  const { vm } = await mount('views/settings/SettingsSupportView.vue')
  await flush()
  vm.writing = true
  vm.draft = { category: 'GENERAL', title: '제목', body: '내용' }
  sent = []
  await timeOut(() => vm.submit())
  assert.deepEqual([vm.send.state, vm.send.message, vm.draft.title, vm.writing], ['failed', WRITE, '제목', true])
  assert.ok(sent.some((line) => line.startsWith('GET /api/support/tickets')))
  answer = [500]
  await vm.submit()
  assert.match(vm.send.message, /^문의를 보내지 못했어요/)
})

test('메모를 할 일로 옮기다 시간 초과면 저장하지 못했다고 하지 않고 할 일을 다시 읽는다. 문장은 남기되 선택은 푼다', async () => {
  let posts = 0, second = [500]
  await signIn((method, path) => (method === 'POST' && path === '/api/tasks' ? (posts++ === 0 ? HANG : second) : undefined))
  const { vm } = await mount('views/memo/MemoInboxView.vue', {}, '/memos')
  const open = () => { posts = 0; sent = []; vm.openConvert({ id: 'm1', title: '메모', body: '첫째 문장입니다. 둘째 문장입니다.' }) }
  const checked = () => vm.candidates.map((c) => c.checked)
  open()
  await timeOut(() => vm.convertToTasks())
  // 다시 눌러도 결과를 모르는 문장이 두 번 만들어지지 않게 선택을 푼다. 확실히 실패한 문장은 그대로 고른 채다
  assert.deepEqual([vm.convertError, checked(), vm.showConvert], [`1건을 저장하지 못했어요. 연결을 확인하고 다시 시도해 주세요. ${WRITE}`, [false, true], true])
  assert.ok(sent.includes('GET /api/tasks'), '할 일 목록을 다시 읽는다')
  posts = 0
  second = [500]
  routes = (method, path) => (method === 'POST' && path === '/api/tasks' ? [500] : undefined)
  vm.candidates[0].checked = true
  await vm.convertToTasks()
  assert.equal(vm.convertError, '2건을 저장하지 못했어요. 연결을 확인하고 다시 시도해 주세요.')
  routes = (method, path) => (method === 'POST' && path === '/api/tasks' ? (posts++ === 0 ? HANG : [200, { id: 't9', version: 1, title: '둘째 문장입니다', status: 'TODO' }]) : undefined)
  open()
  await timeOut(() => vm.convertToTasks())
  assert.deepEqual([vm.convertError, checked()], [`1건은 할 일로 옮겼어요. ${WRITE}`, [false]])
})

test('메모 삭제가 시간 초과면 메모를 다시 읽고 창과 안내를 남긴다', async () => {
  await signIn((method) => (method === 'DELETE' ? HANG : undefined))
  const { vm } = await mount('views/memo/MemoInboxView.vue', {}, '/memos')
  vm.openEdit({ id: 'm1', version: 1, title: '메모', body: '' })
  sent = []
  await timeOut(() => confirmed(() => vm.removeMemo()))
  assert.deepEqual([vm.removeMessage, vm.editing?.id], [WRITE, 'm1'])
  assert.ok(sent.some((line) => line.startsWith('GET /api/memo')), '다시 읽는다')
})

test('마감 알림 저장이 시간 초과면 이전 설정을 유지했다고 하지 않고 서버 값을 다시 읽어 보인다', async () => {
  let value = {}, post = HANG
  await signIn((method, path) => {
    if (!path.startsWith('/api/settings/notifications')) return
    if (method === 'GET') return [200, { value, version: 1 }]
    if (post === HANG) value = { dueReminders: false }
    return post
  })
  const { vm } = await mount('components/DueReminderSettings.vue')
  await timeOut(() => vm.save({ enabled: false }))
  assert.deepEqual([vm.message, vm.status, vm.form.enabled], [WRITE, 'error', false])
  // 앞 저장이 답 없는 동안 다음 저장이 성공하면, 늦은 시간 초과가 성공한 값을 되돌려 보이지 않는다
  let posts = 0
  routes = (method, path) => {
    if (!path.startsWith('/api/settings/notifications')) return
    if (method === 'GET') return [200, { value, version: 1 }]
    if (posts++ === 0) return HANG
    value = { dueLeadMinutes: 30 }
    return [200, { value, version: 2 }]
  }
  mock.timers.enable({ apis: ['setTimeout'] })
  try {
    const slow = vm.save({ enabled: true })
    await flush()
    await vm.save({ leadMinutes: 30 })
    mock.timers.tick(30000)
    await slow
  } finally { mock.timers.reset() }
  assert.deepEqual([vm.form.leadMinutes, vm.status, vm.message], [30, 'saved', '저장했어요.'])
  value = { dueReminders: false }
  vm.form = { ...vm.form, enabled: false }
  routes = (method, path) => (path.startsWith('/api/settings/notifications') ? (method === 'GET' ? [200, { value, version: 1 }] : post) : undefined)
  post = [409]
  await vm.save({ enabled: true })
  assert.deepEqual([vm.form.enabled, vm.message], [false, '다른 기기에서 설정이 바뀌었어요. 화면을 새로 고친 뒤 다시 바꿔 주세요.'])
})

test('마감 알림은 앞 저장의 시간 초과와 뒤 저장의 실패가 어느 순서로 와도 서버 값을 다시 읽고 알 수 없다고 알린다', async () => {
  for (const order of ['뒤 실패 먼저', '앞 시간 초과 먼저']) {
    let posts = 0, failLater = () => {}
    await signIn((method, path) => {
      if (!path.startsWith('/api/settings/notifications')) return
      if (method === 'GET') return [200, { value: {}, version: 1 }]
      if (posts++ === 0) return HANG
      return order === '뒤 실패 먼저' ? [500] : new Promise((resolve) => { failLater = () => resolve([500]) })
    })
    const { vm } = await mount('components/DueReminderSettings.vue')
    mock.timers.enable({ apis: ['setTimeout'] })
    try {
      const first = vm.save({ enabled: false })
      await flush()
      mock.timers.tick(10000)
      const second = vm.save({ routineEnabled: false })
      await flush()
      sent = []
      mock.timers.tick(20000)
      await flush()
      failLater()
      await first
      await second
    } finally { mock.timers.reset() }
    assert.deepEqual([vm.form.enabled, vm.form.routineEnabled, vm.status, vm.message], [true, true, 'error', WRITE], order)
    assert.ok(sent.some((line) => line.startsWith('GET ')), order)
  }
})

test('마감 알림은 앞 저장이 먼저 성공해도, 대기 중인 저장이 있으면 늦은 시간 초과를 버리지 않는다', async () => {
  let posts = 0, okFirst = () => {}, failThird = () => {}
  await signIn((method, path) => {
    if (!path.startsWith('/api/settings/notifications')) return
    if (method === 'GET') return [200, { value: {}, version: 1 }]
    const n = posts++
    if (n === 1) return HANG
    return new Promise((resolve) => { if (n === 0) okFirst = () => resolve([200, { value: {}, version: 2 }]); else failThird = () => resolve([500]) })
  })
  const { vm } = await mount('components/DueReminderSettings.vue')
  mock.timers.enable({ apis: ['setTimeout'] })
  try {
    const first = vm.save({ routineEnabled: false })
    await flush()
    const second = vm.save({ enabled: false })
    await flush()
    mock.timers.tick(10000)
    const third = vm.save({ routineEnabled: true })
    await flush()
    okFirst()
    await flush()
    sent = []
    mock.timers.tick(20000)
    await flush()
    failThird()
    await Promise.all([first, second, third])
  } finally { mock.timers.reset() }
  assert.deepEqual([vm.form.enabled, vm.status, vm.message], [true, 'error', WRITE])
  assert.ok(sent.some((line) => line.startsWith('GET ')))
})

test('업무일지 지우기의 시간 초과를 확인하는 동안 다른 칸에 있으면 포커스를 옮기지 않고, 남긴 입력을 알린다', async () => {
  for (const [where, expected] of [['입력 칸', 0], ['본문', 1]]) {
    const { server, editor, scope } = workLog()
    await flush()
    editor.addItem()
    server.applied = true
    const { vm } = await mount('components/worklog/WorkLogDay.vue', { log: editor, projects: [] })
    const body = {}
    let focused = 0
    globalThis.document = { activeElement: where === '본문' ? body : {}, body }
    vm.heading = { focus: () => focused++ }
    await vm.remove()
    await flush()
    assert.equal(focused, expected, where)
    assert.equal(editor.removeError, '업무일지는 지워졌어요. 저장하지 않은 입력은 남겨 두었고, 저장하면 다시 만들어요.', where)
    delete globalThis.document
    scope.stop()
  }
})

/* ---------- (8) ---------- */
test('영어 화면의 할 일 목록은 실패 안내와 대기 표시를 영어로 보인다', async () => {
  session.userId = null
  const { setBodyLocale } = await load('store/locale.js')
  const { tasks, taskStore } = await load('store/appState.js')
  const backup = tasks.value
  tasks.value = [{ id: 1, title: 'Report', category: '업무', done: false, offline: 'pending', subtasks: [] }]
  taskStore.notice.message = '완료 표시를 저장하지 못했어요. 연결을 확인하고 다시 눌러 주세요.'
  setBodyLocale('en')
  try {
    const html = await render('views/tasks/TaskListView.vue', {}, '/tasks')
    const alert = html.match(/<p class="input-field-help" data-state="error" role="alert">([^<]*)<\/p>/)[1]
    assert.doesNotMatch(alert, /[가-힣]/)
    assert.doesNotMatch(html.match(/<span class="tag[^"]*">([^<]*)<\/span>/)[1], /[가-힣]/)
  } finally { setBodyLocale('ko'); taskStore.notice.message = ''; tasks.value = backup }
})

/** 체크리스트 쓰기만 status로 거절하는 서버. 저장 화면(SaveStatus)에 보일 문구를 돌려준다. */
async function partialMessages() {
  const seen = new Map()
  for (const [name, status] of [['conflict', 409], ['notFound', 404], ['network', null], ['server', 500]]) {
    let row = { id: 't1', version: 1, title: '보고서', status: 'TODO' }
    const request = async (path, options = {}) => {
      const method = options.method ?? 'GET'
      if (path.includes('checklist-items')) {
        // 충돌 뒤 최신 체크리스트를 읽지 못하면 'unread'다
        if (method === 'GET' && name !== 'conflict') return []
        throw fail(status, '')
      }
      if (method === 'GET') return path === '/api/tasks' ? [row] : row
      row = { ...row, ...JSON.parse(options.body), version: row.version + 1 }
      return row
    }
    const store = createTaskStore({ local: ref([]), request, owner: () => 'u1' })
    await flush()
    const draft = { title: '보고서', body: '', date: '', category: '업무', priority: '보통' }
    const item = [{ id: 'local-1', title: '항목', done: false }]
    if (name !== 'conflict') {
      await store.createWithChecklist(draft, item).catch((error) => seen.set(`create ${name}`, saveFailureMessage(error)))
    }
    await store.saveDetail(store.list.value[0], { ...draft, title: '고친 제목', subtasks: item }, []).catch((error) => seen.set(`edit ${name}`, saveFailureMessage(error)))
    store.stop()
  }
  return seen
}
test('할 일은 저장되고 체크리스트만 실패한 문구도 영어 화면에서 영어다', async () => {
  const seen = await partialMessages()
  assert.equal(seen.size, 7)
  for (const [name, message] of seen) assert.match(message, /저장했지만 체크리스트/, name)
  assert.deepEqual([...seen.values()].filter((message) => /[가-힣]/.test(translate(message, 'en'))), [])
  const parts = [PARTIAL_NEW, '할 일 내용은 저장했지만 체크리스트 일부를 저장하지 못했어요.', '할 일은 저장했지만 체크리스트는 확인이 필요해요.',
    ...['체크리스트는 최대 100개까지 작성할 수 있습니다.', '항목 제목은 1~200자로 작성해주세요.', '먼저 담당자 후보를 등록해주세요.'].map((reason) => `저장하지 못했어요. ${reason}`)]
  assert.deepEqual(parts.filter((key) => /[가-힣]/.test(translate(key, 'en'))), [], '사전에 넣을 키')
})

const PARTIAL_NEW = '할 일은 저장했지만 체크리스트 일부를 저장하지 못했어요.'
/** SaveStatus를 영어로 그려 보이는 글만 돌려준다. */
async function englishStatus(state) {
  const { setBodyLocale } = await load('store/locale.js')
  setBodyLocale('en')
  try { return (await render('components/SaveStatus.vue', { state })).match(/<span[^>]*>([^<]*)<\/span>/)[1].replaceAll('&#39;', "'") } finally { setBodyLocale('ko') }
}
test('저장 상태는 일부 저장 문구의 앞 문장과 뒤 문장을 따로 옮긴다', async () => {
  const [head, tail] = ['저장했어요.', '저장하지 못했어요. 이전 설정을 유지했어요.']
  const shown = await englishStatus({ status: 'failed', message: `${head} ${tail}`, error: { kind: 'invalid', partialMessage: head } })
  assert.equal(shown, `${translate(head, 'en')} ${translate(tail, 'en')}`)
  assert.doesNotMatch(shown, /[가-힣]/)
})

test('새 할 일의 체크리스트가 거절돼도 저장했다는 말이 남고 할 일 제목 칸을 짚지 않는다', async () => {
  for (const [status, reason] of [[409, '체크리스트는 최대 100개까지 작성할 수 있습니다.'], [400, '항목 제목은 1~200자로 작성해주세요.']]) {
    const request = async (path, options = {}) => {
      if (path.includes('checklist-items')) {
        if ((options.method ?? 'GET') === 'GET') return []
        throw fail(status, reason)
      }
      return options.method === 'POST' ? { id: 't1', version: 1, title: '보고서', status: 'TODO' } : []
    }
    const store = createTaskStore({ local: ref([]), request, owner: () => 'u1' })
    await flush()
    const saving = createSaveState({ fields: { title: ['제목'] } })
    await saving.run(() => store.createWithChecklist({ title: '보고서', body: '', date: '', category: '업무', priority: '보통' }, [{ id: 'local-1', title: '항목', done: false }]))
    assert.deepEqual([saving.state.field, saving.state.message], ['', `${PARTIAL_NEW} 저장하지 못했어요. ${reason}`], String(status))
    assert.equal(await englishStatus(saving.state), `${translate(PARTIAL_NEW, 'en')} ${translate(`저장하지 못했어요. ${reason}`, 'en')}`)
    store.stop()
  }
})

test('체크리스트만 고친 저장이 거절돼도 할 일 제목 칸을 짚지 않는다', async () => {
  const request = async (path, options = {}) => {
    if (!path.includes('checklist-items')) return []
    if ((options.method ?? 'GET') === 'GET') return []
    throw fail(400, '항목 제목은 1~200자로 작성해주세요.')
  }
  const store = createTaskStore({ local: ref([]), request, owner: () => 'u1' })
  await flush()
  const task = { id: 't1', version: 1, title: '보고서', body: '', date: '', category: '업무', priority: '보통' }
  const saving = createSaveState({ fields: { title: ['제목'] } })
  await saving.run(() => store.saveDetail(task, { ...task, subtasks: [{ id: 'local-1', title: '항목', done: false }] }, []))
  assert.deepEqual([saving.state.status, saving.state.field, saving.state.message], ['failed', '', '저장하지 못했어요. 항목 제목은 1~200자로 작성해주세요.'])
  store.stop()
})

/* ---------- (10) ---------- */
test('409 뒤에 완료 칸을 다시 누르면 화면의 최신 version으로 저장된다. 저장은 옛 기준으로 보내 다른 곳의 변경을 덮지 않는다', async () => {
  let row = { id: 't1', version: 1, title: '보고서', status: 'TODO' }
  const versions = []
  await signIn((method, path, options) => {
    if (path === '/api/tasks') return [200, [row]]
    if (path === '/api/tasks/t1' && method === 'GET') return [200, row]
    if (path.startsWith('/api/tasks/t1/status')) {
      const version = Number(new URL(path, 'http://x').searchParams.get('version'))
      versions.push(version)
      if (version !== row.version) return [409]
      row = { ...row, version: version + 1, status: row.status === 'DONE' ? 'TODO' : 'DONE' }
      return [200, row]
    }
    if (path === '/api/tasks/t1' && method === 'PUT') return JSON.parse(options.body).version === row.version ? [200, row] : [409]
  })
  const { vm } = await mount('views/tasks/TaskDetailView.vue', { id: 't1' }, '/tasks/t1')
  await flush()
  // 기준과 화면이 같을 때 내 완료 표시는 기준도 따라 올린다
  await vm.toggleDone()
  assert.deepEqual([versions, vm.base.version], [[1], 2])
  row = { ...row, version: 3, title: '다른 기기 제목' }
  await vm.toggleDone()
  await vm.toggleDone()
  assert.deepEqual([versions.slice(1), row.status, row.version], [[2, 3], 'TODO', 4])
  assert.equal(vm.base.version, 2, '못 본 변경이 있었으면 저장 기준은 그대로다')
  vm.draft.title = '내 제목'
  await vm.save()
  assert.equal(vm.conflict?.latest.title, '다른 기기 제목')
  assert.equal(row.title, '다른 기기 제목')
})

/* ---------- 반복 일정을 "이 회차부터" 나누다 새 일정이 남은 경우 ---------- */
const LEFT = '이 회차부터 저장하는 중 문제가 생겼어요. 새 일정이 남아 있을 수 있어 저장을 막았으니, 지우기 전에 목록을 다시 불러와 확인해 주세요.'
const REMOVED = '새 일정이 남아 있지 않아요. 원래 일정을 확인하고 다시 저장해 주세요.'
const CHANGED = '일정이 다른 곳에서 바뀌어 새 일정을 지우지 않았고, 저장은 계속 막아 뒀어요. 목록에서 확인해 새 일정이 필요 없으면 지운 뒤 다시 불러와 주세요.'
const writes = () => sent.filter((line) => !line.startsWith('GET')).map((line) => line.split(' ')[0])
const openScreen = async () => (await mount('views/events/EventListView.vue', {}, '/events')).vm
/** 그 일정의 상세를 연다. 나눈 원래 일정(id가 e로 시작)은 나눈 회차로 연다. */
function open(vm, id) {
  vm.closeDetail()
  vm.activeId = id
  vm.openDetail(id.startsWith('e') ? '2026-12-24' : '')
}
let seriesNo = 0
/**
 * 매일 반복 일정의 2026-12-24 회차부터 고쳐 저장한다. 남은 새 일정은 저장소가 기억하므로 원래 일정 id는 부를 때마다 다르다.
 * 첫 원래 일정 수정은 put()으로 끝나고(applied면 반영한 뒤), offline이면 그때부터 server.online을 켤 때까지 목록을 못 읽는다.
 * remove()가 답을 돌려주면 삭제의 답을 대신한다.
 */
async function splitSave({ applied = false, offline = true, put = () => { throw new TypeError('Failed to fetch') }, remove } = {}) {
  const id = 'e' + ++seriesNo
  const series = { id, version: 1, title: '회의', startDate: '2026-12-21', endDate: '2026-12-21', startTime: '09:00', endTime: '10:00', category: '업무', recurrence: { frequency: 'daily', interval: 1, weekdays: [], endMode: 'never', until: '', count: 10 } }
  const other = { ...series, id: 'o' + seriesNo, title: '다른 일정', recurrence: { frequency: 'none' } }
  const server = { rows: [series, other], online: true }
  let made = 0, puts = 0
  await signIn((method, path, options) => {
    const target = path.split('/')[3]?.split('?')[0], body = options.body && JSON.parse(options.body)
    if (method === 'GET') {
      if (path.startsWith('/api/schedules?')) return server.online ? paged(server.rows) : [500]
      return target ? [200, server.rows.find((row) => row.id === target)] : undefined
    }
    if (method === 'POST') { const row = { ...body, id: 'n' + ++made, version: 1 }; server.rows = [...server.rows, row]; return [201, row] }
    if (method === 'DELETE') {
      const answer = remove?.()
      if (answer) return answer
      server.rows = server.rows.filter((row) => row.id !== target)
      return [200]
    }
    const saved = { ...body, id: target, version: body.version + 1 }
    const save = () => { server.rows = server.rows.map((row) => (row.id === target ? saved : row)) }
    if (puts++) { save(); return [200, saved] }
    if (applied) save()
    if (offline) server.online = false
    return put()
  })
  const vm = await openScreen()
  open(vm, id)
  vm.selectScope('following')
  vm.detailDraft.title = '바꾼 회의'
  vm.saveDetail()
  await flush()
  sent = []
  return { vm, server, id, otherId: other.id }
}
/** 이 일정을 고치는 모든 저장을 눌러 본다. */
async function pressEverySave(vm) {
  vm.saveOccurrence()
  vm.skipOccurrence()
  vm.revertOccurrence()
  vm.selectScope('following')
  vm.saveDetail()
  vm.retryAction?.()
  await flush()
}

test('나누기를 확인하지 못하면 다른 일정을 열었다 돌아와도, 화면을 다시 만들어도 모든 저장이 막힌다. 다시 불러와 반영돼 있었으면 저장한 것으로 마무리한다', async () => {
  const { vm, server, id, otherId } = await splitSave({ applied: true })
  assert.equal(vm.saving.state.status, 'idle', '저장 상태의 문구와 "다시 시도"를 남기지 않는다')
  open(vm, otherId)
  assert.deepEqual([vm.splitMessage, Boolean(vm.splitLeft)], ['', false], '다른 일정은 막지 않는다')
  open(vm, id)
  await pressEverySave(vm)
  assert.deepEqual([writes(), vm.splitMessage], [[], LEFT], '다른 일정을 열었다 돌아온 뒤')
  const again = await openScreen()
  open(again, id)
  await pressEverySave(again)
  assert.deepEqual([writes(), again.splitMessage], [[], LEFT], '화면을 다시 만든 뒤')
  await again.recheckSplit()
  assert.deepEqual([writes(), again.splitMessage, again.showDetailModal], [[], LEFT, true], '못 읽으면 안내가 남는다')
  server.online = true
  await again.recheckSplit()
  assert.deepEqual([writes(), again.showDetailModal, again.activeId], [[], false, 'n1'])
})

test('다시 불러와 반영되지 않았으면 새 일정을 지우고, 입력을 둔 채 다시 저장할 수 있다', async () => {
  const { vm, server } = await splitSave({ put: () => [502] })
  server.online = true
  await vm.recheckSplit()
  assert.deepEqual([writes(), Boolean(vm.splitLeft), vm.splitMessage, vm.showDetailModal, vm.detailDraft.title], [['DELETE'], false, REMOVED, true, '바꾼 회의'])
  sent = []
  vm.saveDetail()
  await flush()
  assert.deepEqual([writes(), vm.showDetailModal], [['POST', 'PUT'], false])
})

test('결과를 모르는 채 다른 곳에서 바뀌었으면 지우지 않고 막은 채 알린다. 새 일정이 없어지면 다시 불러와 풀린다', async () => {
  const { vm, server, id } = await splitSave()
  server.rows = server.rows.map((row) => (row.id === id ? { ...row, version: 2 } : row))
  server.online = true
  await vm.recheckSplit()
  vm.saveDetail()
  await flush()
  assert.deepEqual([writes(), vm.splitMessage], [[], CHANGED])
  open(vm, id)
  assert.deepEqual([vm.splitMessage, Boolean(vm.splitLeft)], [LEFT, true])
  server.rows = server.rows.filter((row) => !row.id.startsWith('n'))
  await vm.recheckSplit()
  assert.deepEqual([writes(), vm.splitMessage, Boolean(vm.splitLeft)], [[], REMOVED, false])
})

test('409로 거절된 뒤 새 일정을 지우지 못하면 다시 불러와 지운다. 다른 기기가 같은 날짜에서 나눴어도 저장한 것으로 보지 않는다', async () => {
  const changes = {
    '다른 곳에서 고침': (row) => ({ ...row, version: 2 }),
    '다른 기기가 같은 날짜에서 나눔': (row) => ({ ...row, version: 2, recurrence: { ...row.recurrence, endMode: 'until', until: '2026-12-23' } }),
  }
  for (const [name, change] of Object.entries(changes)) {
    let failing = true
    const { vm, server, id } = await splitSave({ offline: false, put: () => [409], remove: () => (failing ? [500] : undefined) })
    assert.deepEqual([vm.splitMessage, vm.conflict, vm.saving.state.status], [LEFT, null, 'idle'], name)
    server.rows = server.rows.map((row) => (row.id === id ? change(row) : row))
    failing = false
    await vm.recheckSplit()
    assert.deepEqual([writes(), vm.splitMessage, vm.showDetailModal], [['DELETE'], REMOVED, true], name)
  }
})

test('일정 창은 저장이 막히면(남은 새 일정 등) 모든 저장 단추를 막고, 안내 아래에 다시 불러오기 단추를 둔다', () => {
  const view = readFileSync(new URL('../src/views/events/EventListView.vue', import.meta.url), 'utf8')
  assert.match(view, /role="alert">\{\{ splitMessage \}\}<\/p>\s*<TbButton v-if="splitLeft" :loading="rechecking" @click="recheckSplit">\{\{ rechecking \? tr\('불러오는 중'\) : tr\('다시 불러오기'\) \}\}<\/TbButton>/)
  for (const handler of ['saveDetail', 'saveOccurrence', 'skipOccurrence', 'revertOccurrence']) {
    assert.match(view, new RegExp(`:disabled="[^"]*!!blocked[^"]*"[^>]*@click="${handler}"`), handler)
  }
})
