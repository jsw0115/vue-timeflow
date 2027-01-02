// 일정 상세 창에서 로그인이 만료된 뒤 적던 내용을 범위마다 다시 채우고, 결과를 모르는 나누기를 처음 키로 잇는지 검사한다(DEC-341~343).
import test, { after, before, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { clean, entries, expire, keys, login, open, refresh, reset, server, settle, start, stop } from './helpers/kept.mjs'
import { answerSplit } from './helpers/splitSchedule.mjs'
import { makeRecurrence } from '../src/utils/recurrence.mjs'

const EVENTS = 'views/events/EventListView.vue', API = '/api/schedules', SPLIT = API + '/e1/split'
const row = (more) => ({ id: 'e1', title: '회의', body: '안건', category: '업무', startDate: '2027-03-01', endDate: '2027-03-01', startTime: '10:00', endTime: '11:00', color: 'var(--c-cat-slate)', attendeeIds: ['acct1'], recurrence: makeRecurrence({ frequency: 'daily', count: 10 }), version: 3, ...more })
/** 나누기는 실제 서버처럼 같은 키에 처음 만든 일정을 돌려준다. */
function splits() {
  const splitKeys = new Map()
  server.on['POST ' + SPLIT] = (body, { headers }) => {
    const rows = new Map(server.lists[API].map((one) => [one.id, one])), key = headers instanceof Headers ? headers.get('Idempotency-Key') : headers['Idempotency-Key']
    const [status, data] = answerSplit({ rows, keys: splitKeys, id: 'e1', key, body, nextId: () => 'tail' + (splitKeys.size + 1) })
    server.lists[API] = [...rows.values()]
    return status < 400 ? data : { status }
  }
}
const openEvent = async (occurrence) => open(EVENTS, '/events?id=e1' + (occurrence ? '&occurrence=' + occurrence : ''))

before(start)
after(stop)
beforeEach(async () => { await reset(); server.lists = { [API]: [row()] } })

test('일정: 창을 다시 열어 모든 칸을 채우고, 옛 version으로 저장한다. 주소록 번호는 담지 않는다', async () => {
  await login()
  let screen = await openEvent()
  const typed = { title: '주간 회의', body: '새 안건', category: '개인', startDate: '2027-03-02', endDate: '2027-03-03', startTime: '13:00', endTime: '14:00', color: 'var(--c-cat-rose)', recurrence: makeRecurrence({ frequency: 'weekly', count: 4, weekdays: [2] }) }
  Object.assign(screen.vm.detailDraft, typed, { attendeeIds: ['acct1', 'acct2', 7] })
  await settle(); await expire()
  assert.deepEqual([screen.vm.showDetailModal, screen.vm.detailDraft.title, keys(), screen.blocksUnload(), await screen.go('/login')], [false, '', ['event:e1'], false, false])
  assert.deepEqual(entries()[0].data.inputs.all.detail.attendeeIds, ['acct1', 'acct2'])
  clean()
  refresh(); await login()
  screen = await open(EVENTS, '/events')
  const draft = screen.vm.detailDraft
  assert.deepEqual([screen.vm.showDetailModal, Object.fromEntries(Object.keys(typed).map((key) => [key, draft[key]])), draft.attendeeIds], [true, typed, ['acct1', 'acct2']])
  assert.deepEqual([screen.vm.keptDraft.restored.value, screen.vm.typed(), screen.blocksUnload(), server.writes('PUT', API).length], [true, true, true, 0])
  await screen.vm.saveDetail(); await settle()
  assert.deepEqual([server.writes('PUT', API)[0].body.version, server.lists[API][0].title, screen.vm.showDetailModal, keys()], [3, '주간 회의', false, []])
})

test('일정: 보던 범위와 다른 범위에 적은 것을 함께 채운다', async () => {
  await login()
  let { vm } = await openEvent('2027-03-04')
  Object.assign(vm.occurrenceDraft, { title: '이번만', startTime: '12:00', endTime: '12:30' })
  vm.selectScope('following')
  vm.detailDraft.title = '이후로'
  vm.selectScope('all')
  vm.detailDraft.title = '모두'
  await settle(); await expire(); clean()
  refresh(); await login()
  ;({ vm } = await open(EVENTS, '/events'))
  assert.deepEqual([vm.scope, vm.occurrenceDate, vm.detailDraft.title, vm.detailDraft.startDate], ['all', '2027-03-04', '모두', '2027-03-01'])
  vm.selectScope('following')
  assert.deepEqual([vm.detailDraft.title, vm.detailDraft.startDate, vm.tailDraft], ['이후로', '2027-03-04', true])
  vm.selectScope('this')
  assert.deepEqual({ ...vm.occurrenceDraft }, { title: '이번만', startTime: '12:00', endTime: '12:30' })
})

test('일정: 그사이 다른 곳에서 바뀌었으면 저장할 때 비교하고, 최신을 고르면 보관한 것도 지운다', async () => {
  await login()
  const { vm } = await openEvent()
  vm.detailDraft.title = '내 제목'
  await expire()
  server.change(API, 'e1', { title: '다른 기기' })
  await login()
  assert.equal(vm.detailDraft.title, '내 제목')
  vm.saveDetail(); await settle()
  assert.deepEqual([vm.conflict.latest.title, keys()], ['다른 기기', ['event:e1']])
  vm.useLatest()
  assert.deepEqual([vm.detailDraft.title, keys()], ['다른 기기', []])
})

test('일정: 나가기 확인의 버리기와 창 닫기는 보관한 것도 지우고, 만료 뒤 새로 적은 것은 묻는다', async () => {
  for (const way of ['leave', 'close']) {
    await reset(); server.lists = { [API]: [row()] }; await login()
    const screen = await openEvent()
    screen.vm.detailDraft.title = '내 제목'
    await expire(); await login()
    assert.equal(keys().length, 1)
    if (way === 'close') screen.vm.closeDetail()
    else {
      assert.deepEqual([await screen.go('/more'), keys().length], [true, 1])
      assert.equal(await screen.go('/more', true), true)
    }
    assert.deepEqual(keys(), [], way)
  }
})

test('일정: 지워진 일정이면 채우지 않고 지워졌다고 표시한다', async () => {
  await login()
  const { vm } = await openEvent()
  vm.detailDraft.title = '내 제목'
  await expire()
  server.lists[API] = [row({ id: 'e2' })]
  await login()
  assert.deepEqual([vm.showDetailModal, entries().map((entry) => entry.gone)], [false, [true]])
})

for (const during of ['보내는 중에', '답을 잃은 뒤에']) test(`일정: 나누기를 ${during} 만료돼도 처음 키와 본문을 먼저 보내 새 일정이 하나만 생긴다`, async () => {
  splits()
  await login()
  let { vm } = await openEvent('2027-03-04')
  vm.selectScope('following')
  vm.detailDraft.title = '이후로'
  vm.detailDraft.attendeeIds = ['acct1', 7]
  server.loses = 1
  const release = during === '보내는 중에' ? server.pause() : () => {}
  vm.saveDetail(); await settle()
  await expire(); release(); await settle()
  const first = server.writes('POST', SPLIT)[0]
  assert.deepEqual([keys(), entries()[0].sent.key, entries()[0].sent.body.tail.attendeeIds], [['event:e1'], first.key, ['acct1']])
  clean()
  refresh(); await login()
  ;({ vm } = await open(EVENTS, '/events'))
  assert.deepEqual([vm.scope, vm.detailDraft.title], ['following', '이후로'])
  vm.detailDraft.title = '이후로 고침'
  vm.saveDetail(); await settle(12)
  const again = server.writes('POST', SPLIT)
  assert.deepEqual([again.length, again[1].key, again[1].body], [2, first.key, first.body])
  assert.deepEqual([server.lists[API].map((one) => one.title), vm.showDetailModal, keys()], [['회의', '이후로 고침'], false, []])
})

test('일정: 만료된 뒤에 나누기가 저장됐다는 답을 받으면 보관한 것을 지워 다시 나누지 않는다', async () => {
  splits()
  await login()
  const { vm } = await openEvent('2027-03-04')
  vm.selectScope('following')
  vm.detailDraft.title = '이후로'
  const release = server.pause()
  vm.saveDetail(); await settle()
  await expire()
  assert.deepEqual(keys(), ['event:e1'])
  release(); await settle()
  await login()
  assert.deepEqual([keys(), vm.keptDraft.restored.value, vm.typed(), server.lists[API].map((one) => one.title)], [[], false, false, ['회의', '이후로']])
})

test('일정: 내 내용으로 다시 저장해도 다른 곳에서 더하거나 뺀 참석자를 옛 목록으로 덮지 않는다', async () => {
  server.lists = { [API]: [row({ attendeeIds: ['acct1', 'acct2'] })] }
  await login()
  const { vm } = await openEvent()
  vm.detailDraft.title = '내 제목'
  vm.detailDraft.attendeeIds.push('acct4')
  await expire()
  server.change(API, 'e1', { attendeeIds: ['acct1', 'acct3'] })
  await login()
  vm.saveDetail(); await settle()
  vm.keepMine(); await settle()
  assert.deepEqual([server.lists[API][0].title, server.lists[API][0].attendeeIds], ['내 제목', ['acct1', 'acct3', 'acct4']])
})

test('일정: 다시 채울 모든 범위의 내용이 최신 일정에 이미 있으면 창을 열지 않고 보관한 것을 지운다(IMP-137)', async () => {
  const override = { date: '2027-03-04', action: 'override', title: '이번만', startTime: '12:00', endTime: '12:30' }
  const all = (vm) => { vm.selectScope('all'); Object.assign(vm.detailDraft, { title: '모두 ', body: '새 안건' }) }
  const only = (vm) => Object.assign(vm.occurrenceDraft, { title: '이번만', startTime: '12:00', endTime: '12:30' })
  const cases = [
    ['전체 반복이 저장됨', all, { title: '모두', body: '새 안건' }, true],
    ['이 회차만이 저장됨', only, { recurrence: { ...row().recurrence, exceptions: [override] } }, true],
    ['다른 내용이 있음', all, { title: '모두', body: '남의 안건' }, false],
    ['한 범위만 저장됨', (vm) => { only(vm); all(vm) }, { recurrence: { ...row().recurrence, exceptions: [override] } }, false],
  ]
  for (const [name, type, stored, same] of cases) {
    await reset(); server.lists = { [API]: [row()] }; await login()
    let { vm } = await openEvent('2027-03-04')
    type(vm)
    await settle(); await expire()
    server.change(API, 'e1', stored)
    refresh(); await login()
    ;({ vm } = await open(EVENTS, '/events'))
    assert.deepEqual([vm.showDetailModal, keys(), server.writes('PUT', API)], [!same, same ? [] : ['event:e1'], []], name)
  }
})

test('일정: 주소에 그 일정이 남아 있어도, 이미 저장된 내용은 창과 주소를 함께 닫거나 최신 일정을 손대지 않은 창으로 보인다(IMP-137)', async () => {
  for (const remount of [true, false]) for (const same of [true, false]) {
    await reset(); server.lists = { [API]: [row()] }; await login()
    let screen = await openEvent()
    screen.vm.detailDraft.title = '모두'
    await settle(); await expire()
    server.change(API, 'e1', { title: same ? '모두' : '남의 제목' })
    if (remount) { clean(); refresh() }
    await login()
    if (remount) screen = await openEvent()
    await settle()
    const { vm } = screen, at = `remount ${remount} same ${same}`
    if (!same) assert.deepEqual([keys(), vm.showDetailModal, vm.typed(), vm.detailDraft.title], [['event:e1'], true, true, '모두'], at)
    else if (vm.showDetailModal) assert.deepEqual([keys(), vm.typed(), vm.detailDraft.title, vm.base.version], [[], false, '모두', 4], at)
    else assert.deepEqual([keys(), screen.at()], [[], '/events'], at)
  }
})
