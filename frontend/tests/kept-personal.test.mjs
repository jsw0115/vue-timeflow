// 다이어리·할 일·D-Day에서 적던 글이 만료 뒤 같은 계정으로 다시 로그인하면 채워지는지 실제 화면의 script로 검사한다(DEC-341~343).
// 한계: helpers/kept.mjs에 적었다.
import test, { after, before, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { asking, clean, confirm, entries, expire, keys, login, notices, open, refresh, reset, server, settle, start, stop } from './helpers/kept.mjs'

before(start)
after(stop)
beforeEach(reset)

const DIARY = 'views/diary/DiaryEntryView.vue', DIARIES = '/api/diaries'
const diaryRow = (more) => ({ id: 'd1', title: '어제', date: '2026-12-30', body: '처음 글', tags: ['산책'], mood: 'calm', version: 3, ...more })
const openDiary = (query = '') => open(DIARY, '/diary/entry' + query)
const typedDiary = (vm) => [vm.entryTitle, vm.entryDate, vm.body, [...vm.tags], vm.mood]

test('다이어리: 만료된 새 글은 로그인 전에 보이지 않고, 다시 로그인하면 저장 전 상태로 모든 칸이 채워진다', async () => {
  server.lists = { [DIARIES]: [] }
  await login()
  let screen = await openDiary()
  Object.assign(screen.vm, { entryTitle: '하루', entryDate: '2026-12-29', body: '적던 글', tags: ['새 표시'], mood: 'happy' })
  await expire()
  assert.deepEqual([screen.vm.entryTitle, screen.vm.body, [...screen.vm.tags], screen.vm.isDirty], ['', '', [], false])
  assert.deepEqual([await screen.go('/login'), notices().missed], [false, false])
  clean()
  refresh()
  await login()
  screen = await openDiary()
  assert.deepEqual(typedDiary(screen.vm), ['하루', '2026-12-29', '적던 글', ['새 표시'], 'happy'])
  assert.deepEqual([screen.vm.isDirty, screen.blocksUnload(), screen.vm.keptDraft.restored.value, server.sent.length], [true, true, true, 0])
  await screen.vm.save()
  assert.deepEqual([server.lists[DIARIES].map((row) => row.title), keys()], [['하루'], []])
})

test('다이어리: 화면을 떠나지 않고 다시 로그인해도 채우고, 옛 version으로 저장해 그사이 바뀐 글은 비교한다', async () => {
  for (const changed of [false, true]) {
    await reset()
    server.lists = { [DIARIES]: [diaryRow()] }
    await login()
    const { vm } = await openDiary('?id=d1')
    vm.body = '고친 글'
    await expire()
    assert.deepEqual([vm.entryTitle, vm.body, keys()], ['', '', ['diary:d1']])
    if (changed) server.change(DIARIES, 'd1', { body: '다른 기기의 글' })
    await login()
    assert.deepEqual([vm.entryTitle, vm.body, vm.base.version], ['어제', '고친 글', 3])
    await vm.save()
    assert.equal(server.writes('PUT', DIARIES)[0].body.version, 3)
    if (changed) {
      assert.deepEqual([vm.conflict.latest.body, vm.body, keys().length], ['다른 기기의 글', '고친 글', 1])
      vm.keepMine(); await settle()
    }
    assert.deepEqual([server.lists[DIARIES][0].body, vm.conflict, keys()], ['고친 글', null, []])
  }
})

test('다이어리: 저장한 뒤 이어 적던 글은 그 글의 수정으로 채운다', async () => {
  server.lists = { [DIARIES]: [] }
  await login()
  const { vm } = await openDiary()
  vm.entryTitle = '하루'
  await vm.save()
  vm.body = '이어 적던 글'
  await expire(); await login()
  assert.deepEqual([vm.entryTitle, vm.body], ['하루', '이어 적던 글'])
  await vm.save()
  assert.deepEqual([server.lists[DIARIES].length, server.lists[DIARIES][0].body], [1, '이어 적던 글'])
})

test('다이어리: 답을 잃은 새 글은 만료 뒤에도 처음 키로 다시 보내 하나만 생긴다', async () => {
  for (const inFlight of [false, true]) {
    await reset()
    server.lists = { [DIARIES]: [] }
    await login()
    let screen = await openDiary()
    Object.assign(screen.vm, { entryTitle: '하루', body: '처음' })
    server.loses = 1
    const release = inFlight ? server.pause() : null
    const saving = screen.vm.save()
    if (!inFlight) { await saving; screen.vm.body = '고친 글' }
    await settle()
    await expire()
    release?.(); await saving; await settle()
    assert.ok(entries()[0].sent.key)
    refresh()
    await login()
    screen = await openDiary()
    if (inFlight) screen.vm.body = '고친 글'
    await screen.vm.save()
    const posts = server.writes('POST', DIARIES)
    assert.deepEqual([posts.length, posts[0].key === posts[1].key, posts[1].body.body], [2, true, '처음'])
    assert.deepEqual([server.lists[DIARIES].map((row) => row.body), screen.vm.saving.state.status, keys()], [['고친 글'], 'saved', []])
  }
})

test('다이어리: 늦게 저장된 새 글은 보관분에서 지워 다시 만들지 않는다', async () => {
  server.lists = { [DIARIES]: [] }
  await login()
  const { vm } = await openDiary()
  vm.entryTitle = '하루'
  const release = server.pause(), saving = vm.save()
  await settle(); await expire()
  assert.equal(keys().length, 1)
  release(); await saving; await settle()
  assert.deepEqual([keys(), vm.saving.state.status], [[], 'idle'])
  await login()
  assert.deepEqual([vm.entryTitle, server.lists[DIARIES].length], ['', 1])
})

test('다이어리: 만든 글을 다른 기기가 먼저 고쳤으면 다음 저장에서 비교하고 새 글을 만들지 않는다', async () => {
  server.lists = { [DIARIES]: [] }
  await login()
  const { vm } = await openDiary()
  Object.assign(vm, { entryTitle: '하루', body: '처음' })
  server.loses = 1
  await vm.save()
  server.change(DIARIES, server.lists[DIARIES][0].id, { body: '다른 기기의 글' })
  await expire(); await login()
  vm.body = '고친 글'
  await vm.save()
  assert.deepEqual([vm.saving.state.status, vm.body, keys()], ['failed', '고친 글', []])
  await vm.save()
  assert.deepEqual([vm.conflict.latest.body, server.lists[DIARIES].length], ['다른 기기의 글', 1])
})

test('다이어리: 나가기 확인의 버리기는 보관한 글도 지우고, 만료 뒤 새로 적은 글은 떠나기 전에 묻는다', async () => {
  server.lists = { [DIARIES]: [] }
  await login()
  const screen = await openDiary()
  screen.vm.body = '적던 글'
  await expire()
  screen.vm.body = '로그인 전에 새로 적은 글'
  await settle()
  assert.deepEqual([screen.blocksUnload(), await screen.go('/login')], [true, true])
  screen.vm.body = ''
  await login()
  assert.equal(screen.vm.body, '적던 글')
  assert.deepEqual([await screen.go('/tasks'), keys().length], [true, 1], '남기면 그대로다')
  assert.deepEqual([await screen.go('/tasks', true), keys()], [true, []])
})

test('다이어리: 그사이 지워진 글은 채우지 않고 지워졌다고 표시한다', async () => {
  server.lists = { [DIARIES]: [diaryRow()] }
  await login()
  const { vm } = await openDiary('?id=d1')
  vm.body = '고친 글'
  await expire()
  server.lists[DIARIES] = []
  await login()
  assert.deepEqual([vm.body, entries()[0].gone], ['', true])
})

const TASK = 'views/tasks/TaskDetailView.vue', TASKS = '/api/tasks', ITEMS = '/api/tasks/t1/checklist-items'
const taskRow = (more) => ({ id: 't1', title: '장보기', note: '우유', due: '2027-01-05', dueTime: null, categoryName: '개인', priority: 'MEDIUM', status: 'TODO', durationMin: 30, version: 4, ...more })
const item = (id, more) => ({ id, title: id, completed: false, assigneeId: null, version: 1, ...more })
const openTask = () => open(TASK, '/tasks/t1', { path: '/tasks/:id' })
const titles = (vm) => vm.draft.subtasks.map((one) => one.title)
function taskServer() {
  server.lists = { [TASKS]: [taskRow()], [ITEMS]: [item('i1', { title: '우유', assigneeId: 'u2' }), item('i2', { title: '빵' })] }
  // 항목의 이름을 정하는 요청은 완료 표시를 보내지 않고, 서버가 답에 넣어 준다
  server.on = {
    ['PUT ' + ITEMS + '/i2']: ({ title }) => Object.assign(server.lists[ITEMS][1], { title, version: 2 }),
    ['POST ' + ITEMS]: (body) => { const row = item('i9', body); server.lists[ITEMS].push(row); return row },
  }
}

test('할 일: 모든 칸과 체크리스트를 다시 채우고, 옛 version과 체크리스트 기준으로 저장한다', async () => {
  taskServer()
  await login()
  let screen = await openTask()
  const typed = { title: '장보기 두 번', body: '우유 둘', date: '2027-01-06', dueTime: '18:00', category: '업무', priority: '높음' }
  Object.assign(screen.vm.draft, typed)
  screen.vm.draft.subtasks[1].title = '통밀빵'
  screen.vm.draft.subtasks.push({ id: 'new-1', title: '사과', done: false })
  await settle(); await expire()
  assert.deepEqual([screen.vm.draft.title, screen.vm.draft.subtasks.length, keys(), await screen.go('/login')], ['', 0, ['task:t1'], false])
  clean()
  refresh(); await login()
  screen = await openTask()
  const { subtasks, ...rest } = screen.vm.draft
  assert.deepEqual([rest, subtasks.map(({ title, assigneeId }) => [title, assigneeId])], [typed, [['우유', 'u2'], ['통밀빵', null], ['사과', null]]])
  assert.deepEqual([screen.vm.keptDraft.restored.value, screen.vm.conflict, screen.blocksUnload(), server.sent.length], [true, null, true, 0])
  await screen.vm.save()
  assert.deepEqual([server.writes('PUT', TASKS + '/t1')[0].body.version, server.writes('PUT', TASKS + '/t1')[0].body.durationMin], [4, 30])
  assert.deepEqual(server.writes('POST', ITEMS).map(({ body }) => body.title), ['사과'])
  assert.deepEqual([screen.vm.saving.state.status, keys()], ['saved', []])
})

test('할 일: 그사이 내용이나 체크리스트가 바뀌었으면 채우면서 비교 화면을 보이고, 최신을 고르면 보관한 것도 지운다', async () => {
  for (const change of [() => server.change(TASKS, 't1', { note: '다른 기기' }), () => server.lists[ITEMS].push(item('i3', { title: '치즈' }))]) {
    await reset(); taskServer(); await login()
    const { vm } = await openTask()
    vm.draft.body = '내 글'
    await expire(); change(); await login()
    assert.deepEqual([vm.draft.body, Boolean(vm.conflict), keys()], ['내 글', true, ['task:t1']])
    vm.useLatest()
    assert.deepEqual([vm.conflict, keys()], [null, []])
  }
})

/** 다른 곳에서 항목 하나를 완료하고 하나를 더한다. */
const elsewhere = () => { Object.assign(server.lists[ITEMS][1], { completed: true, version: 2 }); server.lists[ITEMS].push(item('i3', { title: '치즈' })) }
const itemWrites = () => server.sent.filter((one) => one.path.startsWith(ITEMS)).map(({ method, path, body }) => [method, path.slice(ITEMS.length), body?.title ?? body?.completed])
const rows = () => server.lists[ITEMS].map((one) => [one.title, one.completed])

test('할 일: 손대지 않은 체크리스트는 그사이 바뀐 것을 따르고, 내 내용으로 다시 저장해도 지우거나 되돌리지 않는다', async () => {
  taskServer(); await login()
  const { vm } = await openTask()
  vm.draft.body = '내 글'
  await expire(); elsewhere(); await login()
  assert.deepEqual([vm.draft.body, vm.compareRows.find((row) => row.label === '체크리스트').mine, Boolean(vm.conflict)], ['내 글', '우유\n완료 · 빵\n치즈', true])
  vm.keepMine(); await settle()
  assert.deepEqual([itemWrites(), rows(), server.lists[TASKS][0].note], [[], [['우유', false], ['빵', true], ['치즈', false]], '내 글'])
})

test('할 일: 항목 하나를 고쳤으면 그것만 보내고, 다른 곳에서 더하거나 완료한 항목은 남긴다', async () => {
  taskServer(); await login()
  server.on['PUT ' + ITEMS + '/i1'] = ({ title }) => Object.assign(server.lists[ITEMS][0], { title, version: 2 })
  const { vm } = await openTask()
  vm.draft.subtasks[0].title = '두유'
  vm.draft.subtasks.push({ id: 'new-1', title: '사과', done: false })
  await expire(); elsewhere(); await login()
  vm.keepMine(); await settle()
  assert.deepEqual(itemWrites(), [['PUT', '/i1', '두유'], ['POST', '', '사과']])
  assert.deepEqual(rows(), [['두유', false], ['빵', true], ['치즈', false], ['사과', false]])
})

test('할 일: 답을 잃은 항목 추가는 채운 뒤 또 보내지 않는다', async () => {
  taskServer(); await login()
  const { vm } = await openTask()
  vm.draft.body = '내 글'
  vm.draft.subtasks.push({ id: 'new-1', title: '사과', done: false })
  await expire(); server.lists[ITEMS].push(item('i9', { title: '사과' })); await login()
  vm.keepMine(); await settle()
  assert.deepEqual([itemWrites(), server.lists[ITEMS].length], [[], 3])
})

test('할 일: 저장 중 409에서도 손대지 않은 체크리스트를 옛 값으로 덮지 않는다', async () => {
  taskServer(); await login()
  const { vm } = await openTask()
  vm.draft.body = '내 글'
  server.change(TASKS, 't1', { note: '다른 기기' }); elsewhere()
  await vm.save(); await settle()
  assert.equal(Boolean(vm.conflict), true)
  vm.keepMine(); await settle()
  assert.deepEqual([itemWrites(), rows(), server.lists[TASKS][0].note], [[], [['우유', false], ['빵', true], ['치즈', false]], '내 글'])
})

test('할 일: 체크리스트를 읽기 전에 만료되면 체크리스트는 서버의 것을 그대로 쓴다', async () => {
  taskServer()
  let release
  server.on['GET ' + ITEMS] = () => new Promise((done) => { release = () => done(server.lists[ITEMS]) })
  await login()
  const { vm } = await openTask()
  vm.draft.body = '내 글'
  await expire(); release(); server.on = {}
  await login()
  assert.deepEqual([vm.draft.body, titles(vm), vm.conflict], ['내 글', ['우유', '빵'], null])
  await vm.save()
  assert.deepEqual([server.lists[TASKS][0].note, server.lists[ITEMS].length, keys()], ['내 글', 2, []])
})

test('할 일: 이미 저장된 내용이면 채우지 않고 지우고, 지워진 할 일이면 표시만 한다', async () => {
  taskServer(); await login()
  let { vm } = await openTask()
  vm.draft.body = '내 글'
  await expire()
  server.change(TASKS, 't1', { note: '내 글' })
  await login()
  assert.deepEqual([vm.conflict, vm.keptDraft.restored.value, keys()], [null, false, []])
  vm.draft.body = '또 고친 글'
  await expire()
  server.lists[TASKS] = []
  await login()
  assert.deepEqual(entries().map((entry) => [entry.key, entry.gone]), [['task:t1', true]])
})

const DDAY = 'views/home/DdayDetailView.vue', DDAYS = '/api/ddays'
const ddayRow = (more) => ({ id: 'd1', title: '시험', date: '2027-03-01', category: '개인', body: '처음', version: 2, ...more })
const openDday = () => open(DDAY, '/dday/d1', { path: '/dday/:id' })

test('할 일·D-Day: 나가기 확인의 버리기와 삭제는 보관한 것도 지운다', async () => {
  for (const [file, url, path, edit] of [[TASK, '/tasks/t1', '/tasks/:id', (vm) => { vm.draft.body = '내 글' }], [DDAY, '/dday/d1', '/dday/:id', (vm) => { vm.draft.body = '내 글' }]]) for (const way of ['leave', 'remove']) {
    await reset(); taskServer(); server.lists[DDAYS] = [ddayRow()]; await login()
    const screen = await open(file, url, { path })
    edit(screen.vm)
    await expire(); await login()
    assert.equal(keys().length, 1, url)
    if (way === 'leave') {
      assert.deepEqual([await screen.go('/more'), keys().length], [true, 1])
      assert.deepEqual([await screen.go('/more', true), keys()], [true, []])
    } else {
      const removing = screen.vm.remove()
      await confirm(true); await removing; await settle()
      assert.deepEqual([screen.vm.removing.state.status, keys()], ['saved', []], url)
    }
  }
})

test('D-Day: 모든 칸을 다시 채우고 옛 version으로 저장하며, 그사이 바뀌었으면 비교한다', async () => {
  for (const changed of [false, true]) {
    await reset()
    server.lists = { [DDAYS]: [ddayRow()] }
    await login()
    let screen = await openDday()
    const typed = { title: '시험 당일', category: '업무', date: '2027-03-02', body: '준비물' }
    Object.assign(screen.vm.draft, typed)
    await expire()
    assert.deepEqual([screen.vm.draft.title, keys(), await screen.go('/login')], ['', ['dday:d1'], false])
    clean()
    if (changed) server.change(DDAYS, 'd1', { body: '다른 기기' })
    refresh(); await login()
    screen = await openDday()
    assert.deepEqual([{ ...screen.vm.draft }, screen.vm.base.version, Boolean(screen.vm.conflict), screen.blocksUnload()], [typed, 2, changed, true])
    if (changed) { screen.vm.keepMine(); await settle() } else await screen.vm.save()
    assert.equal(server.writes('PUT', DDAYS)[0].body.version, changed ? 3 : 2)
    assert.deepEqual([screen.vm.saving.state.status, server.lists[DDAYS][0].body, keys()], ['saved', '준비물', []])
  }
})

test('다이어리: 내 내용으로 다시 저장해도 다른 곳에서 더한 태그를 옛 목록으로 덮지 않는다', async () => {
  server.lists = { [DIARIES]: [diaryRow()] }
  await login()
  const { vm } = await openDiary('?id=d1')
  vm.body = '고친 글'
  await expire()
  server.change(DIARIES, 'd1', { tags: ['산책', '독서'] })
  await login()
  await vm.save(); await settle()
  vm.keepMine(); await settle()
  assert.deepEqual([server.lists[DIARIES][0].body, server.lists[DIARIES][0].tags], ['고친 글', ['산책', '독서']])
})

test('"버릴까요?"를 묻는 사이 로그인이 끝나면 확인 창을 닫고 적던 글은 남긴다(늦은 "버리기"가 헛돌지 않게)', async () => {
  taskServer(); await login()
  const { vm } = await openTask()
  vm.draft.body = '내 글'; await settle()
  const answer = vm.mayLeave(); await settle()
  assert.equal(asking(), true)
  await expire()
  assert.deepEqual([asking(), keys()], [false, ['task:t1']])
  assert.equal(await answer, false)
})

test('다이어리: 다시 채울 글이 계정에 이미 있으면 저장된 것으로 보고 최신 글을 연 채 보관한 것을 지운다(IMP-137)', async () => {
  server.lists = { [DIARIES]: [diaryRow()] }
  await login()
  const { vm } = await openDiary('?id=d1')
  Object.assign(vm, { entryTitle: '어제 ', body: '고친 글', tags: ['산책', '저녁'] })
  await expire()
  server.change(DIARIES, 'd1', { body: '고친 글', tags: ['산책', '저녁'] })
  await login()
  assert.deepEqual([vm.entryTitle, vm.body, vm.base.version, vm.isDirty, vm.keptDraft.restored.value, keys()], ['어제', '고친 글', 4, false, false, []])
})

test('다이어리: Enter를 누르지 않은 태그도 저장하지 않은 입력이라 떠날 때 묻고, 저장과 보관에 들어간다(IMP-081 ⑪)', async () => {
  server.lists = { [DIARIES]: [diaryRow()] }
  await login()
  let screen = await openDiary('?id=d1')
  screen.vm.tagInput = ' 저녁 '
  assert.deepEqual([screen.vm.isDirty, screen.blocksUnload(), await screen.go('/more')], [true, true, true])
  await screen.vm.save()
  assert.deepEqual([server.lists[DIARIES][0].tags, [...screen.vm.tags], screen.vm.tagInput, screen.vm.isDirty], [['산책', '저녁'], ['산책', '저녁'], '', false])
  screen.vm.tagInput = '산책'
  assert.equal(screen.vm.isDirty, false, '이미 있는 태그는 더할 것이 없다')
  screen.vm.tagInput = '아침'
  await expire()
  assert.deepEqual([screen.vm.tagInput, entries()[0].data.tags], ['', ['산책', '저녁', '아침']])
  refresh(); await login()
  screen = await openDiary('?id=d1')
  assert.deepEqual([[...screen.vm.tags], screen.vm.tagInput, screen.vm.isDirty], [['산책', '저녁', '아침'], '', true])
})
