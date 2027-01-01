// 업무일지·업무 보고·프로젝트 보고서 초안에서 적던 내용을 만료 뒤 다시 채우는지 검사한다(DEC-341~343).
import test, { after, before, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { clean, confirm, entries, expire, keys, login, notices, open, openKept, refresh, reset, server, session, settle, start, stop } from './helpers/kept.mjs'
import { load } from './helpers/ssr.mjs'

const LOG = 'views/work/WorkLogView.vue', TABS = 'components/workreport/WorkReportTabs.vue', REPORT = 'components/ProjectReportPanel.vue'
const DAY = '2026-12-17', WEEK = '2026-12-14', NEXT = '2026-12-21', NODES = '/api/work/wbs/nodes'
const item = (more) => ({ id: 'i1', projectId: 'p1', projectName: 'A프로젝트', sub: '예약', title: '목록 화면', details: ['조건'], status: 'done', excluded: false, ...more })
const record = (more) => ({ id: DAY, date: DAY, version: 2, startTime: '09:00', endTime: '18:00', items: [item()], shares: [], ...more })
const plan = (more) => ({ id: 'w1', projectId: 'p1', sub: '', title: '목록 정리', state: 'planned', ...more })
let rows, lost

/** 주소마다 한 건인 업무 기록. version이 다르면 409다. */
function work() {
  rows = {}
  const store = (path) => {
    server.on['GET ' + path] = () => rows[path] ?? null
    server.on['PUT ' + path] = ({ version, ...body }) => ((rows[path]?.version ?? undefined) === version ? (rows[path] = { ...body, id: 'r', version: (version ?? 0) + 1 }) : { status: 409 })
  }
  for (const path of ['/api/work/report-template', '/api/work/rates', '/api/work/classify/categories', '/api/work/classify/defects', ...[DAY, '2026-12-18'].map((day) => '/api/work/logs/' + day), ...[WEEK, NEXT, '2026-12-07'].map((week) => '/api/work/weeks/' + week)]) store(path)
  for (const week of [WEEK, NEXT, '2026-12-07']) server.on['GET /api/work/weeks/' + week] = () => ({ plan: rows['/api/work/weeks/' + week] ?? null, previous: null })
  server.on['GET /api/work/days'] = () => ({ logs: Object.entries(rows).filter(([path]) => path.startsWith('/api/work/logs/')).map(([path, row]) => ({ ...row, date: path.slice(-10) })), leaves: [], holidays: [], holidayYears: [2026, 2027] })
  server.lists = { [NODES]: [{ id: 'p1', title: 'A프로젝트', parentId: null, version: 1 }, { id: 'p2', title: 'B프로젝트', parentId: null, version: 1 }], '/api/work/records': [] }
}
before(async () => { await start(); lost = (await load('features/auth/session.js')).sessionNotice })
after(stop)
beforeEach(async () => { await reset(); work() })

const openLog = (date = DAY) => open(LOG, '/work/log' + (date && '?date=' + date))
const typedLog = { startTime: '08:30', endTime: '17:30', split: true, shares: { p1: 0.4, p2: 0.6 }, features: { p1: { 예약: 0.1, phone: 0.3 } }, items: [
  { id: 'i1', projectId: 'p1', projectName: 'A프로젝트', sub: '예약', title: '고친 제목', detail: '하나\n둘', status: 'doing', excluded: false },
  { id: 'i2', projectId: 'p1', projectName: 'A프로젝트', sub: 'Phone', title: '둘째', detail: '', status: 'planned', excluded: true },
  { id: 'i3', projectId: 'p2', projectName: 'B프로젝트', sub: '', title: '셋째', detail: '', status: 'done', excluded: false },
] }

test('업무일지: 모든 칸을 다시 채우고 옛 version으로 저장하며, 보관했으면 사라졌다고 알리지 않는다', async () => {
  rows['/api/work/logs/' + DAY] = record()
  await login()
  let screen = await openLog()
  Object.assign(screen.vm.log.draft, JSON.parse(JSON.stringify(typedLog)))
  await settle(); await expire()
  assert.deepEqual([screen.vm.log.status, screen.vm.log.draft.items, keys(), lost.lostDraft, await screen.go('/auth/login')], ['login', [], ['worklog:' + DAY], false, false])
  clean()
  refresh(); await login()
  screen = await openLog('')
  const { date, ...draft } = screen.vm.log.draft
  assert.deepEqual([screen.vm.log.date, date, draft], [DAY, DAY, typedLog])
  assert.deepEqual([screen.vm.keptDraft.restored.value, screen.vm.log.conflict, screen.vm.log.dirty, screen.blocksUnload()], [true, null, true, true])
  assert.equal(await screen.vm.log.save(), 'saved')
  await settle()
  assert.deepEqual([server.writes('PUT', '/api/work/logs')[0].body.version, rows['/api/work/logs/' + DAY].items.map((one) => one.title), keys()], [2, ['고친 제목', '둘째', '셋째'], []])
})

test('업무일지: 화면을 떠나지 않고 다시 로그인해도 채우고, 그사이 바뀌었으면 비교하며 최신을 고르면 보관한 것도 지운다', async () => {
  rows['/api/work/logs/' + DAY] = record()
  await login()
  const { vm } = await openLog()
  vm.log.draft.items[0].title = '내 제목'
  await expire()
  rows['/api/work/logs/' + DAY] = record({ version: 3, items: [item({ title: '다른 기기' })] })
  await login()
  assert.deepEqual([vm.log.draft.items[0].title, vm.log.base.version, vm.log.conflict?.version], ['내 제목', 2, 3])
  vm.log.useLatest(); await settle()
  assert.deepEqual([vm.log.draft.items[0].title, keys()], ['다른 기기', []])
})

test('업무일지: 그사이 지워졌으면 글은 채우고 알리며, 같은 내용이 이미 저장됐으면 보관한 것만 지운다', async () => {
  for (const way of ['지움', '저장됨']) {
    await reset(); work()
    rows['/api/work/logs/' + DAY] = record()
    await login()
    const { vm } = await openLog()
    vm.log.draft.items[0].title = '내 제목'
    await expire()
    if (way === '지움') delete rows['/api/work/logs/' + DAY]
    else rows['/api/work/logs/' + DAY] = record({ version: 3, items: [item({ title: '내 제목' })] })
    await login()
    assert.equal(vm.log.draft.items[0].title, '내 제목')
    if (way === '지움') assert.deepEqual([vm.log.base, /지워졌어요/.test(vm.log.removeError), keys()], [null, true, ['worklog:' + DAY]])
    else assert.deepEqual([vm.log.dirty, vm.log.conflict, keys()], [false, null, []])
  }
})

test('업무일지: 다른 날을 보고 있으면 열기가 적던 날로 옮겨 채우고, 나가기·날짜 옮기기의 버리기는 보관한 것도 지운다', async () => {
  for (const way of ['leave', 'move']) {
    await reset(); work()
    await login()
    let screen = await openLog()
    screen.vm.log.addItem()
    screen.vm.log.draft.items[0].title = '내 제목'
    await expire(); refresh(); await login()
    screen = await openLog('2026-12-18')
    assert.deepEqual([screen.vm.log.date, screen.vm.log.dirty], ['2026-12-18', false])
    await openKept('worklog:' + DAY, screen.router)
    await settle()
    assert.deepEqual([screen.vm.log.date, screen.vm.log.draft.items[0].title, screen.vm.keptDraft.restored.value], [DAY, '내 제목', true])
    if (way === 'leave') {
      assert.deepEqual([await screen.go('/more'), keys().length], [true, 1])
      assert.equal(await screen.go('/more', true), true)
    } else {
      const moving = screen.vm.log.go('2026-12-18')
      await confirm(true); await moving; await settle()
    }
    assert.deepEqual(keys(), [], way)
  }
})

test('업무일지: 저장을 보내는 중에 만료되고 저장됐으면 보관한 것을 지운다', async () => {
  await login()
  const { vm } = await openLog()
  vm.log.addItem()
  Object.assign(vm.log.draft.items[0], { title: '내 제목', projectId: 'p1' })
  const release = server.pause(), saving = vm.log.save()
  await settle(); await expire()
  assert.deepEqual(keys(), ['worklog:' + DAY])
  release(); await saving; await settle()
  assert.deepEqual(keys(), [])
})

test('업무일지: 담지 못했으면 사라졌다고 알린다', async () => {
  await login()
  const { vm } = await openLog()
  vm.log.addItem()
  vm.log.draft.items[0].title = 'ㄱ'.repeat(200001)
  await expire()
  assert.deepEqual([keys(), notices().missed, lost.lostDraft], [[], true, true])
})

async function editReport(vm) {
  await vm.weekly.load(WEEK)
  await Promise.all(['rates', 'categories', 'defects'].map((key) => vm.records[key].load()))
  vm.weekly.text = '고친 보고'
  vm.weekly.current.state.draft.items.push(plan({ id: 'n1', title: '이번 주 일' }))
  vm.weekly.next.state.draft.items.push(plan({ id: 'n2', title: '다음 주 일' }))
  Object.assign(vm.weekly.next.own, { projectId: 'p1', sub: '하위', title: '더하기 전' })
  vm.weekly.template.state.draft.project = '<{프로젝트}>'
  Object.assign(vm.records.rates.state.draft, { enabled: true, rates: { p1: 300000 } })
  vm.records.addCategory()
  vm.records.categories.state.draft.categories[0].name = '개발'
  vm.records.pickDefect('12', '기능')
}
const shape = (vm) => JSON.parse(JSON.stringify({
  monday: vm.weekly.state.monday, text: vm.weekly.text, own: vm.weekly.next.own,
  drafts: [vm.weekly.current, vm.weekly.next, vm.weekly.template, vm.records.rates, vm.records.categories, vm.records.defects].map((one) => one.state.draft),
}))

test('업무 보고: 보던 주로 옮겨 고친 글·계획·양식·단가·분류·결함을 함께 채우고, 기록마다 옛 version으로 저장한다', async () => {
  rows['/api/work/weeks/' + WEEK] = { id: 'r', version: 4, items: [plan()] }
  rows['/api/work/rates'] = { id: 'r', version: 7, enabled: false, rates: [] }
  await login()
  let screen = await open(TABS, '/work')
  await editReport(screen.vm)
  const typed = shape(screen.vm)
  assert.equal(screen.blocksUnload(), true)
  await expire(); screen.close()
  assert.deepEqual([keys(), lost.lostDraft], [['workreport:me'], false])
  clean()
  refresh(); await login()
  screen = await open(TABS, '/work')
  await settle()
  assert.deepEqual(shape(screen.vm), typed)
  assert.deepEqual([screen.vm.keptDraft.restored.value, screen.vm.weekly.current.state.latest, server.sent.length], [true, null, 0])
  const { weekly, records } = screen.vm
  for (const one of [weekly.current, weekly.next, weekly.template, records.rates, records.categories]) assert.equal(await one.save(), true)
  await settle()
  assert.equal(keys().length, 1, '아직 저장하지 않은 것이 있다')
  assert.equal(await records.defects.save(), true)
  weekly.state.override = null
  weekly.next.own.title = ''
  await settle()
  assert.deepEqual([server.sent.map((one) => one.body.version), keys()], [[4, undefined, undefined, 7, undefined, undefined], []])
})

test('업무 보고: 고친 것만 담고, 그사이 바뀐 기록만 비교하게 한다', async () => {
  rows['/api/work/weeks/' + WEEK] = { id: 'r', version: 4, items: [plan()] }
  await login()
  let screen = await open(TABS, '/work')
  await screen.vm.weekly.load(WEEK)
  screen.vm.weekly.current.state.draft.items[0].state = 'hold'
  screen.vm.weekly.template.state.draft.project = '<{프로젝트}>'
  await expire(); screen.close()
  assert.deepEqual(Object.keys(entries()[0].data).sort(), ['current', 'monday', 'template'])
  rows['/api/work/weeks/' + WEEK] = { id: 'r', version: 5, items: [plan({ title: '다른 기기' })] }
  await login()
  screen = await open(TABS, '/work')
  const { current, template } = screen.vm.weekly
  assert.deepEqual([current.state.draft.items[0].state, current.state.failure, current.state.latest.draft.items[0].title, template.state.failure], ['hold', 'conflict', '다른 기기', ''])
  assert.equal(await current.keepMine(), true)
  assert.equal(server.sent.at(-1).body.version, 5)
})

test('업무 보고: 담지 못하거나 계정이 바뀌면 사라졌다고 알리고, 두 구획을 고쳤어도 한 번만 묻는다', async () => {
  await login()
  let screen = await open(TABS, '/work')
  await screen.vm.weekly.load(WEEK)
  screen.vm.weekly.text = 'ㄱ'.repeat(200001)
  assert.deepEqual([await screen.go('/more')], [true])
  await expire(); screen.close()
  assert.deepEqual([keys(), lost.lostDraft], [[], true])
})

const KEY = 'wd-p1-2026-12-14-2026-12-20', SAVED = '/api/reports/' + KEY
function reports() {
  for (const path of ['/api/work/projects/p1/actuals', '/api/work/projects/p2/actuals']) server.on['GET ' + path] = () => []
  for (const id of ['p1', 'p2']) server.on[`GET /api/work/projects/${id}/report-draft`] = () => ({ projectTitle: id, from: WEEK, to: '2026-12-20', actualMinutes: 0, sessions: [], done: [], remaining: [] })
  server.on['GET ' + SAVED] = () => rows[SAVED] ?? { status: 404 }
  server.on['POST ' + SAVED] = ({ version, ...body }) => (rows[SAVED]?.version === version ? (rows[SAVED] = { ...body, version: (version ?? 0) + 1 }) : { status: 409 })
}
async function pickReport(vm) {
  vm.period = 'custom'
  await settle()
  vm.range = { from: WEEK, to: '2026-12-20' }
  vm.projectId = 'p1'
  await settle()
}

test('프로젝트 보고서: 고른 프로젝트와 기간을 되돌려 초안을 채우고 옛 version으로 저장한다. 그사이 바뀌었으면 저장할 때 알린다', async () => {
  for (const changed of [false, true]) {
    await reset(); work(); reports()
    rows[SAVED] = { body: '앞 초안', version: 3 }
    await login()
    let screen = await open(REPORT, '/work')
    await pickReport(screen.vm)
    assert.equal(screen.vm.text, '앞 초안')
    screen.vm.text = '고친 초안'
    assert.equal(screen.blocksUnload(), true)
    await expire(); screen.close()
    assert.deepEqual(keys(), ['projectreport:' + KEY])
    clean()
    if (changed) rows[SAVED] = { body: '다른 기기', version: 4 }
    refresh(); await login()
    screen = await open(REPORT, '/work')
    await settle()
    assert.deepEqual([screen.vm.projectId, screen.vm.period, { ...screen.vm.range }, screen.vm.text, screen.vm.keptDraft.restored.value], ['p1', 'custom', { from: WEEK, to: '2026-12-20' }, '고친 초안', true])
    await screen.vm.saveDraft(); await settle()
    assert.equal(server.writes('POST', SAVED)[0].body.version, 3)
    if (!changed) { assert.deepEqual([rows[SAVED].body, keys()], ['고친 초안', []]); continue }
    assert.deepEqual([rows[SAVED].body, screen.vm.text, /다른 곳에서 먼저 저장했어요/.test(screen.vm.message), keys().length], ['다른 기기', '고친 초안', true, 1])
    assert.deepEqual([await screen.go('/more'), keys().length], [true, 1])
    assert.equal(await screen.go('/more', true), true)
    assert.deepEqual(keys(), [])
  }
})

test('업무 리포트: 보고와 초안을 모두 고쳤어도 나가기는 한 번만 묻고 둘 다 지운다', async () => {
  reports()
  await login()
  assert.ok(session().userId)
  const { defineComponent, h } = await import('vue'), tabs = (await load(TABS)).default, panel = (await load(REPORT)).default, vms = {}
  const both = defineComponent({ render: () => h('div', [h(tabs, { ref: (one) => { if (one) vms.tabs = one.$.setupState } }), h(panel, { ref: (one) => { if (one) vms.panel = one.$.setupState } })]) })
  const screen = await open(both, '/work')
  await vms.tabs.weekly.load(WEEK)
  vms.tabs.weekly.text = '고친 보고'
  await pickReport(vms.panel)
  vms.panel.text = '고친 초안'
  assert.equal(await screen.go('/more', true), true)
  assert.equal(screen.at(), '/more')
})

const SECRET = '비밀번호: abc123!', OTHER = 'PW: zxc987!'
const hasSecret = () => /abc123|zxc987/.test(JSON.stringify(entries()))

test('업무일지: 비밀번호로 보이는 줄은 보관하지 않고 알리며, 계정에 저장돼 있던 줄은 채울 때 제자리에 되돌린다', async () => {
  const saved = [item({ details: ['하나', SECRET, '둘'] }), item({ id: 'i2', title: SECRET, sub: SECRET })]
  rows['/api/work/logs/' + DAY] = record({ items: saved })
  await login()
  let screen = await openLog()
  const [first] = screen.vm.log.draft.items
  first.detail = `새 줄\n${first.detail}\n${OTHER}\n끝`
  await settle(); await expire()
  assert.deepEqual([hasSecret(), notices().missed, lost.lostDraft, entries()[0].base], [false, true, false, { version: 2 }])
  clean(); refresh(); await login()
  screen = await openLog('')
  assert.deepEqual(screen.vm.log.draft.items.map(({ title, sub, detail }) => [title, sub, detail]), [[first.title, first.sub, `새 줄\n하나\n${SECRET}\n둘\n끝`], [SECRET, SECRET, '조건']])
  const saving = screen.vm.log.save(); await settle(); await confirm(true)
  assert.deepEqual([await saving, rows['/api/work/logs/' + DAY].items[0].details], ['saved', ['새 줄', '하나', SECRET, '둘', '끝']])
  await settle()
  assert.deepEqual(keys(), [])
})

test('업무일지: 저장돼 있던 비밀번호 줄은 지운 채 만료돼도 다시 남고, 새 줄까지 늦게 저장됐으면 비교하지 않고 끝낸다', async () => {
  rows['/api/work/logs/' + DAY] = record({ items: [item({ details: ['하나', SECRET] })] })
  await login()
  let screen = await openLog()
  screen.vm.log.draft.items[0].detail = '하나'; await settle(); await expire()
  refresh(); await login(); screen = await openLog('')
  assert.deepEqual([screen.vm.log.draft.items[0].detail, screen.vm.log.dirty], [`하나\n${SECRET}`, false])
  screen.vm.log.draft.items[0].detail = `둘\n${OTHER}`; await settle(); await expire()
  rows['/api/work/logs/' + DAY] = record({ version: 3, items: [item({ details: ['둘', OTHER] })] })
  refresh(); await login(); screen = await openLog('')
  assert.deepEqual([screen.vm.log.conflict, screen.vm.log.draft.items[0].detail, keys()], [null, `둘\n${OTHER}`, []])
})

test('업무 보고: 계획과 고친 글에서 비밀번호로 보이는 줄은 보관하지 않고, 저장돼 있던 줄은 되돌린다', async () => {
  const plan = { items: [{ projectId: 'p1', sub: '', title: SECRET, state: 'planned' }, { projectId: 'p1', sub: '', title: '배포', state: 'planned' }], version: 1 }
  rows['/api/work/weeks/' + WEEK] = plan
  await login()
  let screen = await open(TABS, '/work'); await settle(12)
  const { weekly } = screen.vm
  if (weekly.state.monday !== WEEK) { await weekly.load(WEEK); await settle(12) }
  weekly.current.state.draft.items[1].title = '고친 계획'
  weekly.current.own.title = OTHER
  weekly.text = `첫 줄\n${OTHER}\n끝 줄`
  await settle(); await expire()
  assert.deepEqual([hasSecret(), notices().missed], [false, true])
  refresh(); await login()
  screen = await open(TABS, '/work'); await settle(12)
  const now = screen.vm.weekly
  assert.deepEqual([now.current.state.draft.items.map(({ title }) => title), now.current.own.title, now.text, now.current.state.failure], [[SECRET, '고친 계획'], '', '첫 줄\n끝 줄', ''])
  await now.current.save(); await settle()
  assert.deepEqual(rows['/api/work/weeks/' + WEEK].items.map(({ title }) => title), [SECRET, '고친 계획'])
})

test('업무일지·업무 보고: 저장돼 있던 비밀번호 줄을 두고 다른 칸만 고치면 잃은 것이 없다고 알리지 않는다', async () => {
  rows['/api/work/logs/' + DAY] = record({ items: [item({ details: ['하나', SECRET] })] })
  await login()
  let screen = await openLog()
  screen.vm.log.draft.items[0].title = '제목만 고침'; await settle(); await expire()
  assert.deepEqual([keys().length, hasSecret(), notices().missed], [1, false, false])

  await reset(); work()
  rows['/api/work/weeks/' + WEEK] = { items: [{ projectId: 'p1', sub: '', title: SECRET, state: 'planned' }, { projectId: 'p1', sub: '', title: '배포', state: 'planned' }], version: 1 }
  await login()
  screen = await open(TABS, '/work'); await settle(12)
  const { weekly } = screen.vm
  if (weekly.state.monday !== WEEK) { await weekly.load(WEEK); await settle(12) }
  weekly.current.state.draft.items[1].title = '고친 계획'; await settle(); await expire()
  assert.deepEqual([keys().length, hasSecret(), notices().missed], [1, false, false])
})
