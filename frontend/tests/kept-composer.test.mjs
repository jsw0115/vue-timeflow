// 메모·루틴 편집 창, 글쓰기 창, 빠른 기록, 닉네임에서 적던 내용을 만료 뒤 다시 채우는지 검사한다(DEC-339·341~343).
import test, { after, before, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { clean, confirm, entries, expire, keys, login, open, openKept, refresh, reset, server, settle, start, stop } from './helpers/kept.mjs'
import { load } from './helpers/ssr.mjs'
import { makeRecurrence } from '../src/utils/recurrence.mjs'

const MEMO = 'views/memo/MemoInboxView.vue', MEMOS = '/api/memos', ROUTINE = 'views/routines/RoutineListView.vue', ROUTINES = '/api/routine-records'
const COMPOSER = 'components/PostComposer.vue', CAPTURE = 'components/QuickCapture.vue', PROFILE = 'components/account/AccountProfile.vue'
const TASKS = '/api/tasks', EVENTS = '/api/schedules', DIARIES = '/api/diaries'
const memo = (more) => ({ id: 'm1', title: '장보기', body: '우유', version: 3, ...more })
const weekly = makeRecurrence({ frequency: 'weekly', weekdays: [1, 3] })
const routine = (more) => ({ id: 'r1', title: '걷기', body: '', category: '건강', startDate: '2027-01-01', time: '07:00', duration: 30, days: [1, 3], goal: { count: 1, unit: '회' }, notify: true, reminderMinutes: 10, recurrence: weekly, version: 2, ...more })
const all = () => Object.fromEntries([MEMOS, ROUTINES, TASKS, EVENTS, DIARIES, '/api/ddays', '/api/money/entries', '/api/work/wiki', '/api/work/records', '/api/planner/reviews'].map((path) => [path, []]))
let post, app

// 라우터는 window가 없을 때만 메모리 기록을 쓰므로 앱 셸부터 불러온다
before(async () => { await start(); await load('App.vue'); post = await load('store/postComposer.js'); app = await load('store/appState.js') })
after(stop)
beforeEach(async () => { app.composer.value = false; await reset(); server.lists = all() })
const openWindow = (kind, title, context) => { app.openPostComposer(kind, title, context); return open(COMPOSER, '/more') }

test('메모: 편집 창을 다시 열어 채우고 옛 version으로 저장하며, 그사이 바뀌었으면 비교한다', async () => {
  for (const changed of [false, true]) {
    await reset(); server.lists = { ...all(), [MEMOS]: [memo()] }; await login()
    let screen = await open(MEMO, '/memos')
    screen.vm.openEdit(screen.vm.visibleMemos[0])
    Object.assign(screen.vm.editDraft, { title: '장보기 둘', body: '빵' })
    assert.equal(screen.blocksUnload(), true)
    await expire()
    assert.deepEqual([screen.vm.editing, screen.vm.editDraft.title, keys(), await screen.go('/login')], [null, '', ['memo:m1'], false])
    clean()
    if (changed) server.change(MEMOS, 'm1', { body: '다른 기기' })
    refresh(); await login()
    screen = await open(MEMO, '/memos')
    assert.deepEqual([screen.vm.editing.version, { ...screen.vm.editDraft }, Boolean(screen.vm.conflict), screen.vm.keptDraft.restored.value], [3, { title: '장보기 둘', body: '빵' }, changed, true])
    if (changed) { screen.vm.useLatest(); assert.deepEqual([screen.vm.editDraft.body, keys()], ['다른 기기', []]); continue }
    await screen.vm.saveEdit()
    assert.deepEqual([server.writes('PUT', MEMOS)[0].body.version, server.lists[MEMOS][0].body, screen.vm.editing, keys()], [3, '빵', null, []])
  }
})

test('메모·루틴: 적던 창을 두고 나가면 묻고, 버리기와 창 닫기는 보관한 것도 지운다', async () => {
  for (const [file, url, edit, close] of [
    [MEMO, '/memos', (vm) => { vm.openEdit(vm.visibleMemos[0]); vm.editDraft.body = '내 글' }, 'closeEdit'],
    [ROUTINE, '/routines', (vm) => { vm.openEdit(app.routines.value[0]); vm.draft.body = '내 글' }, 'closeRoutine'],
  ]) for (const way of ['leave', 'close']) {
    await reset(); server.lists = { ...all(), [MEMOS]: [memo()], [ROUTINES]: [routine()] }; await login()
    const screen = await open(file, url)
    edit(screen.vm)
    await expire(); await login()
    assert.equal(keys().length, 1, url)
    if (way === 'close') { screen.vm[close](); await settle() }
    else {
      assert.deepEqual([await screen.go('/more'), keys().length], [true, 1])
      assert.equal(await screen.go('/more', true), true)
    }
    assert.deepEqual(keys(), [], url + way)
  }
})

test('루틴: 모든 칸을 다시 채우고 옛 version으로 저장하며, 그사이 바뀌었으면 비교한다', async () => {
  const typed = { title: '달리기', body: '공원', category: '운동', startDate: '2027-01-02', time: '06:30', duration: 45, days: [0, 2], goalCount: 3, goalUnit: 'km', notify: false, reminderMinutes: 5, recurrence: makeRecurrence({ frequency: 'weekly', weekdays: [0, 2] }) }
  for (const changed of [false, true]) {
    await reset(); server.lists = { ...all(), [ROUTINES]: [routine()] }; await login()
    let screen = await open(ROUTINE, '/routines')
    screen.vm.openEdit(app.routines.value[0])
    Object.assign(screen.vm.draft, typed)
    await expire()
    assert.deepEqual([screen.vm.showModal, screen.vm.draft.title, keys()], [false, '', ['routine:r1']])
    clean()
    if (changed) server.change(ROUTINES, 'r1', { title: '다른 기기' })
    refresh(); await login()
    screen = await open(ROUTINE, '/routines')
    assert.deepEqual([screen.vm.showModal, { ...screen.vm.draft }, Boolean(screen.vm.conflict)], [true, typed, changed])
    if (changed) continue
    await screen.vm.saveRoutine(); await settle()
    assert.deepEqual([server.writes('PUT', ROUTINES)[0].body.version, server.lists[ROUTINES][0].title, screen.vm.showModal, keys()], [2, '달리기', false, []])
  }
})

const typedDraft = (kind) => {
  const draft = post.makePostDraft(kind), text = { title: kind + ' 제목', body: kind + ' 본문' }
  for (const [key, value] of Object.entries(draft)) if (typeof value === 'number') draft[key] = value + 3; else if (value === '') draft[key] = key
  return Object.assign(draft, text, { category: '업무', date: '2027-02-03', startDate: '2027-02-03', endDate: '2027-02-04', dueTime: '09:10', attendeeIds: ['acct1'], days: [1], notifyDays: [3, 7], recurrence: weekly, subtasks: [{ id: 's1', title: '하나', done: true }], parentId: 'w0', notify: false, leaveDays: 2 })
}
test('글쓰기: 종류마다 모든 칸을 다시 채우고, 다른 종류에 적은 것과 회고의 기준도 남는다. 주소록 번호는 담지 않는다', async () => {
  for (const kind of post.postKinds) {
    await reset(); server.lists = all(); app.composer.value = false; await login()
    let screen = await openWindow(kind)
    const other = kind === '메모' ? '다이어리' : '메모', typed = typedDraft(kind)
    Object.assign(screen.vm.drafts[kind], typed, { attendeeIds: ['acct1', 7] }, kind === '회고' && { base: { id: '2027-02-03', body: '앞 회고', version: 4 } })
    screen.vm.drafts[other].body = '다른 종류의 글'
    await settle()
    assert.equal(screen.blocksUnload(), true)
    await expire()
    assert.deepEqual([app.composer.value, entries().length], [false, 1], kind)
    clean()
    refresh(); await login()
    screen = await openWindow('할 일')
    const { base, ...filled } = screen.vm.drafts[kind]
    assert.deepEqual([screen.vm.kind, filled, screen.vm.drafts[other].body], [kind, typed, '다른 종류의 글'])
    if (kind === '회고') assert.deepEqual([base.id, base.body, base.version], ['2027-02-03', '앞 회고', 4])
    assert.deepEqual([screen.vm.keptDraft.restored.value, screen.vm.unsaved(), server.sent.filter((one) => !one.path.startsWith('/api/notifications')).map((one) => one.path)], [true, true, []])
    screen.vm.close()
    assert.deepEqual([app.composer.value, keys()], [false, []])
  }
})

const KEYED = { '할 일': TASKS, '일정': EVENTS, '다이어리': DIARIES, '메모': MEMOS, 'D-Day': '/api/ddays', '머니로그': '/api/money/entries', '업무 위키': '/api/work/wiki', '업무 기록': '/api/work/records' }
for (const [kind, path] of Object.entries(KEYED)) test(`글쓰기: 답을 잃은 ${kind}은(는) 만료 뒤에도 처음 키로 다시 보내 하나만 생긴다`, async () => {
  server.on[`GET ${TASKS}/made*/checklist-items`] = () => []
  await login()
  let screen = await openWindow(kind)
  Object.assign(screen.vm.draft, { title: '처음', body: '본문', attendeeIds: ['acct1', 7], amount: 100 })
  server.breaks = 1
  await screen.vm.save()
  assert.deepEqual([screen.vm.saving.state.status, app.composer.value], ['failed', true])
  await expire(); clean()
  refresh(); await login()
  screen = await openWindow('일정')
  assert.deepEqual([screen.vm.kind, screen.vm.keptDraft.maybeSaved.value], [kind, false])
  screen.vm.draft.title = '고침'
  await screen.vm.save(); await settle()
  const sent = server.writes('POST', path)
  assert.deepEqual([sent.length, sent[1].key, sent[1].body], [2, sent[0].key, sent[0].body])
  assert.ok(sent[0].key)
  assert.deepEqual([server.lists[path].map((row) => row.title), app.composer.value, keys()], [['고침'], false, []])
})

test('글쓰기: 키 없는 루틴은 이미 저장됐을 수 있다고 알리고, 회고는 알리지 않는다', async () => {
  for (const kind of ['루틴', '회고']) {
    await reset(); server.lists = all(); app.composer.value = false; await login()
    let screen = await openWindow(kind)
    Object.assign(screen.vm.draft, { title: '처음', body: '본문' })
    server.on[`PUT /api/planner/reviews/${screen.vm.draft.date}`] = () => ({ status: 502 })
    server.breaks = kind === '루틴' ? 1 : 0
    await screen.vm.save()
    await expire(); refresh(); await login()
    screen = await openWindow('일정')
    assert.deepEqual([screen.vm.kind, screen.vm.keptDraft.maybeSaved.value], [kind, kind === '루틴'])
  }
})

test('글쓰기: 체크리스트를 보내다 만료돼도 할 일은 하나고 항목은 두 번 생기지 않는다', async () => {
  const items = []
  server.lists[TASKS] = []
  await login()
  let screen = await openWindow('할 일')
  Object.assign(screen.vm.draft, { title: '장보기', subtasks: [{ id: 'a', title: '우유', done: false }, { id: 'b', title: '빵', done: false }] })
  let release = null
  server.on[`GET ${TASKS}/made*/checklist-items`] = () => items
  server.on[`POST ${TASKS}/made*/checklist-items`] = async ({ title }) => {
    const row = { id: 'i' + (items.length + 1), title, completed: false, assigneeId: null, version: 1 }
    items.push(row)
    if (items.length === 2) await new Promise((done) => { release = done })
    return row
  }
  const saving = screen.vm.save()
  await settle(12)
  assert.equal(items.length, 2)
  await expire(); clean()
  assert.deepEqual([keys().length, Boolean(entries()[0].sent?.key)], [1, true])
  release(); await saving; await settle()
  assert.equal(keys().length, 1)
  refresh(); await login()
  screen = await openWindow('할 일')
  assert.deepEqual(screen.vm.draft.subtasks.map((one) => one.title), ['우유', '빵'])
  await screen.vm.save(); await settle(12)
  const created = server.writes('POST', TASKS).filter((one) => one.path === TASKS)
  assert.deepEqual([server.lists[TASKS].length, created.length, created[1].key], [1, 2, created[0].key])
  assert.deepEqual([items.map((one) => one.title), server.sent.filter((one) => one.method === 'DELETE').length, keys()], [['우유', '빵'], 0, []])
})

test('글쓰기: 다시 저장할 때 그사이 다른 기기가 더하고 완료한 체크리스트 항목은 남는다', async () => {
  const items = []
  server.lists[TASKS] = []
  await login()
  let screen = await openWindow('할 일')
  Object.assign(screen.vm.draft, { title: '장보기', subtasks: [{ id: 'a', title: '우유', done: false }, { id: 'b', title: '빵', done: false }] })
  let release = null, failOnce = true
  server.on[`GET ${TASKS}/made*/checklist-items`] = () => items.map((row) => ({ ...row }))
  server.on[`POST ${TASKS}/made*/checklist-items`] = async ({ title }) => {
    if (title === '계란' && failOnce) { failOnce = false; return { status: 502 } }
    const row = { id: 'i' + (items.length + 1), title, completed: false, assigneeId: null, version: 1 }
    items.push(row)
    if (items.length === 2) await new Promise((done) => { release = done })
    return row
  }
  const saving = screen.vm.save()
  await settle(12)
  await expire(); clean()
  release(); await saving; await settle()
  Object.assign(items[0], { completed: true, version: 2 })
  items.push({ id: 'other', title: '버터', completed: false, assigneeId: null, version: 1 })
  refresh(); await login()
  screen = await openWindow('할 일')
  screen.vm.draft.subtasks.push({ id: 'c', title: '계란', done: false })
  await screen.vm.save(); await settle(12)
  assert.deepEqual(screen.vm.draft.subtasks.map((one) => [one.title, one.done]), [['우유', true], ['빵', false], ['계란', false], ['버터', false]])
  await screen.vm.save(); await settle(12)
  assert.deepEqual([items.map((one) => one.title), items[0].completed, server.sent.filter((one) => one.method === 'DELETE' || one.path.endsWith('/completion')).length], [['우유', '빵', '버터', '계란'], true, 0])
  const { tasks, taskStore } = await load('store/appState.js')
  assert.deepEqual(taskStore.checklist(tasks.value[0]).items.map((one) => one.title).sort(), ['계란', '버터', '빵', '우유'])
})

test('글쓰기: 먼저 만들어진 글이 다른 곳에서 바뀌었으면 덮어쓰지 않고 확인하라고 알린다', async () => {
  await login()
  const screen = await openWindow('다이어리')
  Object.assign(screen.vm.draft, { title: '처음', body: '본문' })
  server.breaks = 1
  await screen.vm.save()
  server.change(DIARIES, server.lists[DIARIES][0].id, { body: '다른 기기' })
  screen.vm.draft.body = '내 글'
  await screen.vm.save()
  assert.deepEqual([server.lists[DIARIES].map((row) => row.body), screen.vm.draft.body, app.composer.value], [['다른 기기'], '내 글', true])
  assert.match(screen.vm.saving.state.message, /이미 저장됐을 수 있어요\. 목록을 확인한 뒤 저장해 주세요\./)
})

test('앱 셸: 적던 주소로 돌아오거나 열기를 고르면 글쓰기 창을 열고, 다른 화면에서는 열지 않는다', async (t) => {
  globalThis.document = { addEventListener() {}, removeEventListener() {}, visibilityState: 'hidden', documentElement: {}, getElementById: () => null }
  t.after(() => { delete globalThis.document })
  const shell = (url) => open('App.vue', url, { path: '/:page(memos|money|tasks)' })
  await login()
  app.openPostComposer('머니로그')
  let screen = await open(COMPOSER, '/money')
  screen.vm.draft.title = '점심'
  await expire(); refresh(); await login()
  screen = await shell('/tasks')
  assert.equal(app.composer.value, false)
  assert.equal(await openKept(keys()[0], screen.router), undefined)
  await settle()
  assert.deepEqual([screen.at(), app.composer.value, app.composerKind.value], ['/money', true, '머니로그'])
  app.composer.value = false
  screen.close()
  screen = await shell('/money')
  assert.equal(app.composer.value, true)
  screen.close()
})

test('빠른 기록: 글·종류·고른 시각을 다시 채우고, 답을 잃은 저장은 처음 키로 하나만 만든다', async () => {
  await login()
  let screen = await open(CAPTURE, '/')
  screen.vm.text = '내일 3시 치과'
  await settle()
  screen.vm.pickKind('일정')
  screen.vm.chosenTime = '15:00'
  assert.equal(screen.blocksUnload(), true)
  server.breaks = 1
  await screen.vm.save()
  await expire()
  assert.deepEqual([screen.vm.text, entries().length], ['', 1])
  clean()
  refresh(); await login()
  screen = await open(CAPTURE, '/')
  await settle()
  assert.deepEqual([screen.vm.text, screen.vm.kind, screen.vm.chosenTime, server.writes('POST', EVENTS).length], ['내일 3시 치과', '일정', '15:00', 1])
  assert.deepEqual([await screen.go('/more'), keys().length], [true, 1])
  await screen.vm.save()
  const sent = server.writes('POST', EVENTS)
  assert.deepEqual([server.lists[EVENTS].length, sent.length, sent[1].key, screen.vm.text, keys()], [1, 2, sent[0].key, '', []])
})

test('빠른 기록: 답을 잃은 뒤 자세히 쓰기로 옮겨도 처음 키로 잇는다', async () => {
  await login()
  const capture = await open(CAPTURE, '/')
  capture.vm.text = '우유 사기'
  await settle()
  capture.vm.pickKind('메모')
  server.breaks = 1
  await capture.vm.save()
  capture.vm.openDetail()
  await settle()
  const screen = await open(COMPOSER, '/more')
  await screen.vm.save()
  const sent = server.writes('POST', MEMOS)
  assert.deepEqual([server.lists[MEMOS].length, sent.length, sent[1].key], [1, 2, sent[0].key])
})

test('닉네임: 기준값과 함께 다시 채우고, 비밀번호는 담지 않는다. 그사이 바뀌었으면 저장할 때 알린다', async () => {
  let profile = { id: 'u1', nickname: '처음', timeZone: 'Asia/Seoul', extra: {} }, patched
  const serve = () => {
    server.on['GET /api/user/profile'] = () => profile
    server.on['PATCH /api/user/profile'] = (body) => { patched = body; if (body.base.nickname !== profile.nickname) return { status: 409 }; profile = { ...profile, ...body.changes }; return profile }
  }
  for (const changed of [false, true]) {
    await reset(); profile = { ...profile, nickname: '처음' }; serve(); await login()
    let screen = await open(PROFILE, '/settings')
    screen.vm.nickname = '새 이름'
    Object.assign(screen.vm.typed, { current: 'a', next: 'b', confirm: 'b' })
    await settle(); await expire()
    assert.deepEqual([keys(), JSON.stringify(entries()).includes('"b"')], [['profile:me'], false])
    clean()
    if (changed) profile = { ...profile, nickname: '다른 기기' }
    refresh(); await login()
    screen = await open(PROFILE, '/settings')
    assert.deepEqual([screen.vm.nickname, screen.vm.renamed, screen.vm.typed.next], ['새 이름', true, ''])
    screen.vm.saveNickname(); await settle()
    assert.deepEqual([patched.base.nickname, screen.vm.saving.state.status, keys().length], ['처음', changed ? 'conflict' : 'saved', changed ? 1 : 0])
    if (!changed) continue
    assert.deepEqual([await screen.go('/more'), keys().length], [true, 1])
    assert.equal(await screen.go('/more', true), true)
    assert.deepEqual(keys(), [])
  }
})

test('빠른 기록: 자정을 넘겨 다시 채워도 "내일"은 처음 적은 날을 따르고, 비운 뒤에는 오늘을 따른다', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date(2027, 0, 10, 23, 50) })
  refresh(); await login()
  let screen = await open(CAPTURE, '/')
  screen.vm.text = '내일 3시 치과'
  await settle()
  screen.vm.pickKind('일정')
  screen.vm.chosenTime = '15:00'
  server.breaks = 1
  await screen.vm.save()
  await expire(); clean()
  t.mock.timers.setTime(+new Date(2027, 0, 11, 0, 10))
  refresh(); await login()
  screen = await open(CAPTURE, '/')
  await settle()
  assert.deepEqual([screen.vm.text, screen.vm.result.date], ['내일 3시 치과', '2027-01-11'])
  await screen.vm.save()
  const sent = server.writes('POST', EVENTS)
  assert.deepEqual([server.lists[EVENTS].length, sent.length, sent[1].body, sent[1].key], [1, 2, sent[0].body, sent[0].key])
  screen.vm.text = '내일 점심'
  await settle()
  assert.equal(screen.vm.result.date, '2027-01-12')
})

test('글쓰기: 업무 기록을 다시 채워도 연결 작업을 보고 바꿀 수 있다', async () => {
  const projects = [{ id: 'p1', title: '설비 교체' }, { id: 'p2', title: '점검' }]
  await login()
  let screen = await openWindow('업무 기록', '', { projects })
  Object.assign(screen.vm.draft, { title: '현장 방문', projectId: 'p2' })
  await expire(); clean()
  refresh(); await login()
  app.composer.value = false
  screen = await openWindow('업무 기록')
  await settle()
  assert.deepEqual([screen.vm.kind, screen.vm.draft.title, screen.vm.draft.projectId, screen.vm.draft.projects.map((one) => ({ ...one }))], ['업무 기록', '현장 방문', 'p2', projects])
})
