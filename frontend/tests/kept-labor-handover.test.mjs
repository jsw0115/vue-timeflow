// 공수 항목과 인수인계 문서에서 적던 내용을 만료 뒤 다시 채우는지 검사한다(DEC-341~343). 인계 문서의 연락처는 담지 않는다.
import test, { after, before, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { h, reactive } from 'vue'
import { clean, confirm, entries, expire, keys, login, notices, open, refresh, reset, server, settle, start, stop } from './helpers/kept.mjs'
import { load } from './helpers/ssr.mjs'

const SHEET = 'components/labor/LaborSheet.vue', PANEL = 'components/workhistory/WorkHistoryPanel.vue', DIALOG = 'components/workhistory/HandoverDialog.vue'
const HANDOVERS = '/api/work/handovers', DAYS = '/api/work/days'
const plain = (value) => JSON.parse(JSON.stringify(value))
const item = (more) => ({ id: 'a1', title: '리뉴얼', role: '개발', projectId: 'p1', people: 1, days: 5, ratio: 100, rate: 500000, actualMd: 3, ...more })
let months, made, lost, dayBoundary

before(async () => {
  await start()
  for (const file of [SHEET, PANEL, DIALOG]) await load(file)
  lost = (await load('features/auth/session.js')).sessionNotice
  ;({ dayBoundary } = await load('features/records/dayBoundary.mjs'))
  dayBoundary.today = () => '2026-12-29'
  globalThis.document = { body: {}, activeElement: null }
})
after(async () => { await stop(); delete globalThis.document })
beforeEach(async () => {
  await reset()
  months = { '2026-12': { items: [item()], version: 2 } }; made = new Map()
  server.lists = { '/api/work/wbs/nodes': [{ id: 'p1', title: '리뉴얼', parentId: null, version: 1 }] }
  server.on = {
    ['GET ' + DAYS]: () => ({ logs: [{ id: 'l1', date: '2026-12-01', version: 1, startTime: '09:00', endTime: '18:00', items: [{ id: 'i1', projectId: 'p1', projectName: '리뉴얼', title: '화면', details: [], status: 'done' }], shares: [] }, { id: 'l2', date: '2026-12-02', version: 1, startTime: '09:00', endTime: '18:00', items: [{ id: 'i2', projectId: 'p2', projectName: '앱', title: '배포', details: [], status: 'done' }], shares: [] }], leaves: [], holidays: [], holidayYears: [2025, 2026, 2027] }),
    ['GET ' + HANDOVERS]: () => ({ items: [...made.values()], total: made.size }),
    ['POST ' + HANDOVERS]: (body, { headers }) => { const key = new Headers(headers).get('Idempotency-Key'); if (!made.has(key)) made.set(key, { ...body, id: 'h' + (made.size + 1), version: 0 }); return made.get(key) },
  }
  for (const month of ['2026-11', '2026-12']) {
    server.on['GET /api/work/labor/' + month] = () => months[month] ?? null
    server.on['PUT /api/work/labor/' + month] = ({ version, ...body }) => ((months[month]?.version ?? undefined) === version ? (months[month] = { ...body, version: (version ?? 0) + 1 }) : { status: 409 })
    server.on[`POST /api/work/labor/${month}/unlock`] = () => { const { confirmedAt, ...rest } = months[month]; return (months[month] = { ...rest, version: rest.version + 1 }) }
  }
  await login()
})

/** 로그인이 끝나면 사라지고 다시 로그인하면 새로 만들어지는 실제 화면처럼 붙인다. */
async function shown(file, url) {
  const Panel = (await load(file)).default, auth = await load('features/auth/session.js')
  let node = null
  const screen = await open({ render: () => (node = auth.session.userId ? h(Panel, { key: auth.session.userId }) : null) }, url)
  await settle(12)
  return Object.assign(screen, { panel: () => node?.component?.setupState })
}
const labor = () => shown(SHEET, '/work/labor'), history = () => shown(PANEL, '/work/history')
const again = async (view) => { refresh(); await login(); return view() }

test('공수: 고친 항목과 추가하던 항목을 다시 채우고, 처음 본 version으로 저장한다', async () => {
  let screen = await labor()
  let vm = screen.panel()
  vm.state.draft.items[0].title = '고친 제목'
  vm.openAdd(); Object.assign(vm.draft, { title: '새 항목', role: '기획', people: 2, days: 3, ratio: 50, rate: 1000, actualMd: 1 })
  await settle(); await expire()
  assert.deepEqual([keys(), lost.lostDraft, notices().missed, screen.panel()], [['labor:2026-12'], false, false, undefined])
  assert.deepEqual([entries()[0].base.version, Object.keys(entries()[0].data.items[0])], [2, ['id', 'title', 'role', 'projectId', 'people', 'days', 'ratio', 'rate', 'actualMd']])
  clean()
  screen = await again(labor); vm = screen.panel()
  assert.deepEqual([vm.state.draft.items[0].title, vm.showAdd, vm.draft.title, vm.draft.days, vm.keptDraft.restored.value, screen.blocksUnload()], ['고친 제목', true, '새 항목', 3, true, true])
  vm.addRow(); await vm.record.save(); await settle()
  assert.deepEqual([server.writes('PUT', '/api/work/labor').map(({ body }) => body.version), months['2026-12'].items.map(({ title }) => title), keys()], [[2], ['고친 제목', '새 항목'], []])
})

test('공수: 그사이 바뀐 달은 비교하고, 다른 곳에서 확정했어도 바뀐 항목을 묻지 않고 덮지 않는다', async () => {
  let vm = (await labor()).panel()
  vm.state.draft.items[0].title = '내 제목'; await settle(); await expire()
  months['2026-12'] = { items: [item({ actualMd: 9 })], version: 4, confirmedAt: '2026-12-29T01:00:00Z' }
  vm = (await again(labor)).panel()
  assert.deepEqual([vm.state.draft.items[0].title, vm.state.failure, vm.confirmedElsewhere, vm.locked], ['내 제목', 'conflict', true, false])
  await vm.unlockAndSave(); await settle()
  assert.deepEqual([server.writes('PUT', '/api/work/labor').length, months['2026-12'].items[0].actualMd, vm.state.failure, keys()], [0, 9, 'conflict', ['labor:2026-12']])
  // 비교하는 중에 다시 만료돼도 처음 본 version을 둔다
  await expire()
  assert.deepEqual([entries()[0].base.version, entries()[0].base.items[0].actualMd], [2, 3])
  vm = (await again(labor)).panel()
  vm.record.useLatest(); await settle()
  assert.deepEqual([vm.state.draft.items[0].actualMd, keys()], [9, []])
})

test('공수: 늦게 저장된 같은 내용은 채우지 않고 지우고, 다른 달의 글은 그 달을 열어 채운다', async () => {
  let screen = await labor()
  screen.panel().state.draft.items[0].title = '늦은 저장'
  const release = server.pause(), saving = screen.panel().record.save()
  await settle(); await expire(); release(); await saving; await settle()
  assert.deepEqual([months['2026-12'].items[0].title, keys()], ['늦은 저장', []])

  await login(); screen = await labor()
  await screen.panel().moveMonth(-1); await settle(12)
  screen.panel().openAdd(); screen.panel().draft.title = '지난달 항목'; await settle(); await expire()
  assert.deepEqual(keys(), ['labor:2026-11'])
  screen = await again(labor)
  assert.deepEqual([screen.panel().state.key, screen.panel().draft.title], ['2026-11', '지난달 항목'])
  // 달을 옮기며 버리면 보관한 것도 지운다
  const moving = screen.panel().moveMonth(1)
  await confirm(true); await moving; await settle(12)
  assert.deepEqual([screen.panel().state.key, keys()], ['2026-12', []])
})

test('공수: 그사이 확정한 달에 추가하던 항목은 남겨 두고, 확정을 해제하면 채운다', async () => {
  let vm = (await labor()).panel()
  vm.openAdd(); vm.draft.title = '추가하던 항목'; await settle(); await expire()
  months['2026-12'] = { ...months['2026-12'], version: 3, confirmedAt: '2026-12-29T01:00:00Z' }
  vm = (await again(labor)).panel()
  assert.deepEqual([vm.locked, vm.showAdd, keys()], [true, false, ['labor:2026-12']])
  await vm.setConfirmed(false); await settle()
  assert.deepEqual([vm.locked, vm.showAdd, vm.draft.title], [false, true, '추가하던 항목'])
  vm.addRow(); await vm.record.save(); await settle()
  assert.deepEqual([months['2026-12'].items.map(({ title }) => title), keys()], [['리뉴얼', '추가하던 항목'], []])
})

test('공수: 떠나며 버리면 보관한 글도 지운다', async () => {
  let screen = await labor()
  screen.panel().state.draft.items[0].title = '버릴 글'; await settle(); await expire()
  screen = await again(labor)
  assert.deepEqual([await screen.go('/more'), keys().length], [true, 1])
  assert.deepEqual([await screen.go('/more', true), keys()], [true, []])
})

const typed = { title: '리뉴얼 인계', receiver: '민준', pending: '정산 화면', cautions: '배포는 화요일' }
/** 인계 창은 패널이 연다. 이 도구는 자식을 그리지 않으므로 패널이 넘길 값으로 따로 붙인다. */
async function dialog() {
  const Dialog = (await load(DIALOG)).default, { createWorkDaysClient } = await load('features/work/workDaysClient.mjs'), { apiRequest } = await load('features/auth/apiRequest.js')
  const auth = await load('features/auth/session.js'), { summarize } = await load('features/work/workSummary.mjs')
  const from = '2026-12-01', to = '2026-12-04', summary = summarize({ ...server.on['GET ' + DAYS](), from, to, today: '2026-12-29' }), out = reactive({ open: true, saved: 0 })
  let node = null
  const screen = await open({ render: () => (node = auth.session.userId && out.open ? h(Dialog, { client: createWorkDaysClient(apiRequest), from, to, summary, titles: new Map(), onSaved: () => { out.saved++; out.open = false }, onClose: () => { out.open = false } }) : null) }, '/work/history')
  await settle(12)
  return Object.assign(screen, { out, panel: () => node?.component?.setupState })
}

test('인계 문서: 연락처를 뺀 글과 고른 프로젝트·기간을 다시 채우고, 연락처가 있었으면 보관하지 못한 것이 있다고 알린다', async () => {
  let screen = await dialog(), vm = screen.panel()
  Object.assign(vm.draft, typed, { contacts: '민준 010-0000-0000' })
  await vm.period.setRange('2026-11-30', '2026-12-05'); await settle()
  vm.draft.includeIds = ['p2']; await settle(); await expire()
  assert.deepEqual([entries()[0].path, entries()[0].data, notices().missed, JSON.stringify(entries()).includes('010-0000')], ['/work/history', { ...typed, from: '2026-11-30', to: '2026-12-05', includeIds: ['p2'] }, true, false])
  clean()
  screen = await again(dialog); vm = screen.panel()
  assert.deepEqual([plain(vm.draft), vm.keptDraft.restored.value, screen.blocksUnload()], [{ ...typed, contacts: '', from: '2026-11-30', to: '2026-12-05', includeIds: ['p2'] }, true, true])
  await vm.save(); await settle()
  assert.deepEqual([made.size, keys(), screen.out.saved], [1, [], 1])
})

test('인계 문서: 결과를 모르는 저장은 같은 키로 이어 하나만 만들고, 이어 보낼 수 없으면 저장됐을 수 있다고 알린다', async () => {
  for (const [contacts, count] of [['', 1], ['민준', 2]]) {
    made.clear(); server.sent = []
    let screen = await dialog(), vm = screen.panel()
    Object.assign(vm.draft, typed, { contacts }); await settle()
    server.breaks = 1
    await vm.save(); await settle(); await expire()
    assert.deepEqual([Boolean(entries()[0].sent), entries()[0].maybeSaved, JSON.stringify(entries()).includes('"contacts"')], [!contacts, Boolean(contacts), false])
    screen = await again(dialog); vm = screen.panel()
    assert.equal(vm.keptDraft.maybeSaved.value, Boolean(contacts))
    await vm.save(); await settle()
    assert.deepEqual([made.size, new Set(server.writes('POST', HANDOVERS).map(({ key }) => key)).size, keys()], [count, count, []])
  }
})

test('인계 문서: 창을 닫거나 떠나며 버리면 지우고, 남은 글이 있으면 히스토리 화면이 창을 다시 연다', async () => {
  let screen = await dialog()
  Object.assign(screen.panel().draft, typed); await settle(); await expire()
  screen = await again(history)
  assert.equal(screen.panel().creating, true)
  screen.close()
  screen = await dialog()
  assert.equal(screen.panel().draft.title, '리뉴얼 인계')
  screen.panel().close(); await settle()
  assert.deepEqual([screen.out.open, keys()], [false, []])
  screen = await dialog()
  Object.assign(screen.panel().draft, typed); await settle(); await expire()
  screen = await again(dialog)
  assert.deepEqual([await screen.go('/more', true), keys()], [true, []])
})

test('인계 문서: 비밀번호로 보이는 줄은 어느 칸에 있어도 보관하지 않고, 뺀 것이 있으면 알린다', async () => {
  const secret = '비밀번호: abc123!'
  for (const key of ['title', 'receiver', 'pending', 'cautions']) {
    made.clear(); server.sent = []
    let screen = await dialog(), vm = screen.panel()
    Object.assign(vm.draft, typed, { [key]: ['title', 'receiver'].includes(key) ? secret : `앞줄\n${secret}\n뒷줄` }); await settle()
    // 결과를 모르는 저장의 본문에도 남지 않는다
    server.breaks = 1
    const saving = vm.save(); await settle()
    if (['pending', 'cautions'].includes(key)) await confirm(true)
    await saving; await settle(); await expire()
    assert.deepEqual([JSON.stringify(entries()).includes('abc123'), entries()[0].sent, entries()[0].maybeSaved, notices().missed], [false, null, true, true], key)
    clean()
    screen = await again(dialog); vm = screen.panel()
    assert.deepEqual(plain(vm.draft), { ...plain(vm.draft), ...typed, [key]: ['title', 'receiver'].includes(key) ? '' : '앞줄\n뒷줄' }, key)
    vm.close(); await settle()
  }
})
