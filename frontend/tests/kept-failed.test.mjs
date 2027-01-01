// 저장하는 중에 다른 곳으로 옮겨 실패 알림에 남은 입력도 만료 때 보관해, 같은 계정으로 다시 로그인하면 그 화면에 채우는지 검사한다(DEC-341~343).
import test, { after, before, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { clean, entries, expire, keys, login, notices, open, refresh, reset, server, settle, start, stop } from './helpers/kept.mjs'
import { answerSplit } from './helpers/splitSchedule.mjs'
import { load } from './helpers/ssr.mjs'
import { makeRecurrence } from '../src/utils/recurrence.mjs'

const TASKS = '/api/tasks', ITEMS = TASKS + '/t1/checklist-items', DDAYS = '/api/ddays', MEMOS = '/api/memos', EVENTS = '/api/schedules'
let late
before(async () => { await start(); for (const file of ['tasks/TaskDetailView', 'home/DdayDetailView', 'memo/MemoInboxView', 'events/EventListView']) await load(`views/${file}.vue`); late = await load('features/records/failedSaves.mjs') })
after(stop)
beforeEach(async () => {
  await reset()
  server.lists = {
    [TASKS]: [{ id: 't1', title: '장보기', note: '우유', due: '2027-01-05', dueTime: null, categoryName: '개인', priority: 'MEDIUM', status: 'TODO', durationMin: 30, version: 4 }],
    [ITEMS]: [{ id: 'i1', title: '두부', done: false, version: 1 }],
    [DDAYS]: [{ id: 'd1', title: '시험', date: '2027-03-01', category: '개인', body: '처음', version: 2 }],
    [MEMOS]: [{ id: 'm1', title: '메모', body: '처음', version: 2 }],
    [EVENTS]: [{ id: 'e1', title: '회의', body: '안건', category: '업무', startDate: '2027-03-01', endDate: '2027-03-01', startTime: '10:00', endTime: '11:00', color: 'var(--c-cat-slate)', attendeeIds: ['acct1'], recurrence: makeRecurrence({ frequency: 'daily', count: 10 }), version: 3 }],
  }
  await login()
})
const SCREENS = [
  { key: 'task:t1', api: TASKS + '/t1', version: 4, at: '/tasks/t1', show: () => open('views/tasks/TaskDetailView.vue', '/tasks/t1', { path: '/tasks/:id' }), draft: (vm) => vm.draft, save: (vm) => vm.save() },
  { key: 'dday:d1', api: DDAYS + '/d1', version: 2, at: '/dday/d1', show: () => open('views/home/DdayDetailView.vue', '/dday/d1', { path: '/dday/:id' }), draft: (vm) => vm.draft, save: (vm) => vm.save() },
  { key: 'memo:m1', api: MEMOS + '/m1', version: 2, at: '/memos', show: () => open('views/memo/MemoInboxView.vue', '/memos'), edit: (vm) => vm.openEdit(vm.memos[0]), draft: (vm) => vm.editDraft, save: (vm) => vm.saveEdit() },
  { key: 'event:e1', api: EVENTS + '/e1', version: 3, at: '/events', show: (first) => open('views/events/EventListView.vue', first ? '/events?id=e1' : '/events', { path: '/events' }), draft: (vm) => vm.detailDraft, save: (vm) => vm.saveDetail() },
]
/** 고쳐서 저장하는 중에 다른 화면으로 옮기고, 그 저장이 실패해 알림에 남게 한다. */
async function leaveFailing(screen, save, fail = () => { server.breaks = 1 }) {
  fail()
  const release = server.pause(), saving = save(screen.vm)
  await settle(); await screen.go('/more', true)
  release(); await saving; await settle()
}
for (const one of SCREENS) test(`${one.key}: 실패 알림에 남은 입력을 허용 칸만 보관하고, 그 화면이 채워 처음 본 version으로 저장한다`, async () => {
  const list = server.lists[one.api.slice(0, one.api.lastIndexOf('/'))], before = { ...list[0] }
  let screen = await one.show(true)
  one.edit?.(screen.vm)
  one.draft(screen.vm).title = '고친 제목'
  if (one.key === 'task:t1') one.draft(screen.vm).subtasks[0].title = '순두부'
  await settle()
  await leaveFailing(screen, one.save)
  Object.assign(list[0], before)
  assert.deepEqual([late.failedSaves.map(({ key }) => key), keys()], [[one.key], []])
  await expire()
  assert.deepEqual([late.failedSaves.length, keys(), entries()[0].path, notices().missed], [0, [one.key], one.at, false])
  const K = await load('features/auth/keptDrafts.mjs')
  for (const part of ['data', 'base']) assert.ok(Object.keys(entries()[0][part]).every((key) => [...K.KEPT_FIELDS[one.key.split(':')[0]], 'id', 'version'].includes(key)))
  clean()
  refresh(); await login()
  screen = await one.show(); await settle()
  assert.deepEqual([one.draft(screen.vm).title, screen.vm.keptDraft.restored.value, late.failedSaves.length], ['고친 제목', true, 0])
  if (one.key === 'task:t1') assert.equal(screen.vm.draft.subtasks[0].title, '순두부')
  server.sent = []
  await one.save(screen.vm); await settle()
  assert.deepEqual([server.writes('PUT', one.api)[0].body.version, keys()], [one.version, []])
})

test('같은 기록을 다시 열어 적고 있으면 화면의 입력을 보관한다', async () => {
  const one = SCREENS[1]
  let screen = await one.show()
  screen.vm.draft.title = '앞 입력'; await settle()
  await leaveFailing(screen, one.save)
  screen = await one.show()
  screen.vm.draft.title = '새 입력'; await settle(); await expire()
  assert.deepEqual(entries().map(({ key, data }) => [key, data.title]), [['dday:d1', '새 입력']])
})

test('지워진 기록의 글은 줄로 남기고, 삭제 실패와 표에 없는 저장은 담지 않는다', async () => {
  const { session } = await load('features/auth/session.js')
  const save = (key, more) => late.reportFailedSave({ key, path: '/memos', name: '이름', owner: session.userId, error: { status: 500 }, store: { state: { items: [], loaded: false }, list: { value: [] }, reload() {} }, input: { base: { id: 'x', version: 1 }, draft: { title: '제목', body: '본문', phone: '010' } }, retry: async () => {}, open() {}, ...more })
  save('memo:x', { error: { kind: 'notFound', status: 404 } })
  late.reportFailedDelete({ key: 'memo:y', name: '이름', owner: session.userId, error: { status: 500 }, base: { id: 'y', version: 1 }, store: { state: { items: [], loaded: false }, list: { value: [] }, reload() {} }, open() {} })
  save('other:z')
  assert.equal(late.failedSaves.length, 3)
  await expire()
  assert.deepEqual(entries().map(({ key, gone, data }) => [key, gone, data]), [['memo:x', true, { title: '제목', body: '본문' }]])
  assert.equal(late.failedSaves.length, 0)
})

test('이 회차부터: 결과를 모르는 나누기의 실패 알림은 처음 키와 본문을 이어 하나만 만든다', async () => {
  const splitKeys = new Map()
  server.on['POST ' + EVENTS + '/e1/split'] = (body, { headers }) => {
    const rows = new Map(server.lists[EVENTS].map((row) => [row.id, row])), key = headers instanceof Headers ? headers.get('Idempotency-Key') : headers['Idempotency-Key']
    const [status, data] = answerSplit({ rows, keys: splitKeys, id: 'e1', key, body, nextId: () => 'tail' + (splitKeys.size + 1) })
    server.lists[EVENTS] = [...rows.values()]
    return status < 400 ? data : { status }
  }
  let screen = await open('views/events/EventListView.vue', '/events?id=e1&occurrence=2027-03-04', { path: '/events' })
  screen.vm.selectScope('following'); screen.vm.detailDraft.title = '이후로'; await settle()
  await leaveFailing(screen, (vm) => vm.saveDetail())
  assert.equal(late.failedSaves.length, 1)
  await expire()
  assert.ok(entries()[0].sent.key)
  refresh(); await login()
  screen = await open('views/events/EventListView.vue', '/events'); await settle()
  assert.deepEqual([screen.vm.scope, screen.vm.detailDraft.title], ['following', '이후로'])
  await screen.vm.saveDetail(); await settle()
  const posts = server.writes('POST', EVENTS + '/e1/split')
  assert.deepEqual([new Set(posts.map(({ key }) => key)).size, server.lists[EVENTS].length, keys()], [1, 2, []])
})

test('이 회차를 건너뛰기만 눌러 실패했으면 적은 글이 없어 담지 않는다', async () => {
  const screen = await open('views/events/EventListView.vue', '/events?id=e1&occurrence=2027-03-04', { path: '/events' })
  await leaveFailing(screen, (vm) => vm.skipOccurrence())
  assert.equal(late.failedSaves.length, 1)
  await expire()
  assert.deepEqual([keys(), notices().missed], [[], false])
})
