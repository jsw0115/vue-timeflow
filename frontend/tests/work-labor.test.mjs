// 공수 계산(DEC-259)의 입력 정리·검사, 산정·합계, 단가 채우기와 업무일지 불러오기 계산, 화면의 저장·확정·충돌을 검증한다.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test, { after, before, beforeEach } from 'node:test'
import { h, nextTick } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { byProject, logEffort, plannedMd, rowProblems, sameItems, toBody, toDraft, totals, withRate } from '../src/features/work/labor.mjs'
import { drawn, load, mount, render, startSsr, stopSsr } from './helpers/ssr.mjs'

const row = (extra = {}) => ({ id: 'r1', title: '화면 개발', role: '프런트엔드', projectId: 'p1', people: 2, days: 10, ratio: 50, rate: 400000, actualMd: 9.5, ...extra })

test('초안은 칸 순서가 고정이고 다시 보내도 같다. 없는 값은 빈 칸이다', () => {
  const shuffled = { actualMd: 9.5, title: '화면 개발', rate: 400000, id: 'r1', days: 10, projectId: 'p1', ratio: 50, people: 2, role: '프런트엔드' }
  assert.equal(JSON.stringify(toDraft({ items: [shuffled] })), JSON.stringify({ items: [row()] }))
  assert.equal(JSON.stringify(toDraft(toBody({ items: [row()] }))), JSON.stringify({ items: [row()] }))
  assert.deepEqual(toDraft(null), { items: [] })
  assert.deepEqual(toDraft({ items: [{ id: 'r2', title: '조사', people: 1, days: 1, ratio: 100, actualMd: 0 }] }).items[0], { id: 'r2', title: '조사', role: '', projectId: '', people: 1, days: 1, ratio: 100, rate: '', actualMd: 0 })
  assert.ok(sameItems(toDraft({ items: [shuffled] }), toDraft({ items: [row()] })))
  assert.ok(!sameItems({ items: [row()] }, { items: [row({ actualMd: 9 })] }))
})

test('보낼 값은 글의 앞뒤 공백을 지우고 빈 역할·프로젝트·단가를 뺀다. 0은 남는다', () => {
  assert.deepEqual(toBody({ items: [row({ title: ' 조사 ', role: '  ', projectId: '', rate: '' })] }).items[0], { id: 'r1', title: '조사', people: 2, days: 10, ratio: 50, actualMd: 9.5 })
  assert.equal(toBody({ items: [row({ rate: 0 })] }).items[0].rate, 0)
})

test('빈 칸과 범위 밖을 칸 이름으로 알리고 서버 한도와 같다', () => {
  assert.equal(rowProblems(row()).size, 0)
  assert.equal(rowProblems(row({ role: '', projectId: '', rate: '', actualMd: 0 })).size, 0)
  for (const [key, bad] of Object.entries({
    title: ['', '  ', '가'.repeat(201)], role: ['가'.repeat(101)], people: ['', 0, 101, 1.5], days: ['', 0, 32, 1.5], ratio: ['', 0, 101, 1.5],
    rate: [-1, 100000001, 1.5], actualMd: ['', -0.01, 3100.01, 0.001],
  })) for (const value of bad) assert.deepEqual([...rowProblems(row({ [key]: value }))], [key], `${key}=${value}`)
  for (const [key, good] of Object.entries({ title: ['가'.repeat(200)], role: ['가'.repeat(100)], people: [1, 100], days: [1, 31], ratio: [1, 100], rate: [0, 100000000], actualMd: [0, 0.25, 0.29, 3100] }))
    for (const value of good) assert.equal(rowProblems(row({ [key]: value })).size, 0, `${key}=${value}`)
})

test('산정 MD는 소수 둘째 자리이고 인원·기간·투입률이 잘못되면 없다', () => {
  assert.equal(plannedMd(row()), 10)
  assert.equal(plannedMd(row({ people: 1, days: 3, ratio: 33 })), 0.99)
  assert.equal(plannedMd(row({ title: '', actualMd: '' })), 10)
  for (const extra of [{ people: '' }, { days: 0 }, { ratio: 101 }]) assert.equal(plannedMd(row(extra)), null)
})

test('합계의 비용은 실제 MD × 일단가이고 산정이 0이면 비율이 없다', () => {
  const rows = [row(), row({ id: 'r2', people: 1, days: 1, ratio: 100, actualMd: 1.25, rate: '' }), row({ id: 'r3', people: 1, days: 1, ratio: 10, actualMd: 0.2, rate: 0 })]
  assert.deepEqual(totals(rows), { planned: 11.1, actual: 10.95, diff: -0.15, cost: 3800000, pending: 1, ratio: 99 })
  assert.deepEqual(totals([row({ people: '', actualMd: 3 })]), { planned: 0, actual: 3, diff: 3, cost: 1200000, pending: 0, ratio: null })
  assert.deepEqual(totals([]), { planned: 0, actual: 0, diff: 0, cost: 0, pending: 0, ratio: null })
})

test('편차가 0.5 MD보다 작으면 일치로 본다', () => {
  assert.equal(totals([row({ actualMd: 9.51 })]).pending, 0)
  assert.equal(totals([row({ actualMd: 10.49 })]).pending, 0)
  assert.equal(totals([row({ actualMd: 10.5 })]).pending, 1)
})

test('프로젝트별 집계는 projectId로, 없으면 제목으로 묶는다', () => {
  const groups = byProject([row(), row({ id: 'r2', title: '다른 제목', actualMd: 0.5 }), row({ id: 'r3', projectId: '', title: '조사', actualMd: 1 }), row({ id: 'r4', projectId: '', title: '조사 ', people: '', actualMd: 1 })])
  assert.deepEqual(groups.map(({ projectId, title, planned, actual, cost, ratio }) => [projectId, title, planned, actual, cost, ratio]), [
    ['p1', '화면 개발', 20, 10, 4000000, 50], ['', '조사', 10, 2, 800000, 20],
  ])
})

test('프로젝트를 고르면 빈 단가만 한 번 채운다', () => {
  const rates = [{ projectId: 'p1', rate: 500000 }, { projectId: 'p2', rate: 200000000 }]
  assert.equal(withRate(row({ rate: '' }), rates).rate, 500000)
  assert.equal(withRate(row({ rate: 0 }), rates).rate, 0)
  assert.equal(withRate(row({ rate: 300000, projectId: 'p2' }), rates).rate, 300000)
  assert.equal(withRate(row({ rate: '', projectId: 'p9' }), rates).rate, '')
  assert.equal(withRate(row({ rate: '' }), undefined).rate, '')
  // 한도(1억 원)를 넘는 단가가 채워지면 그 칸이 문제로 잡힌다
  assert.deepEqual([...rowProblems(withRate(row({ rate: '', projectId: 'p2' }), rates))], ['rate'])
})

test('불러올 공수: 없음·같음·채움·바꿈을 가르고 겹침과 빠진 날을 센다', () => {
  const summary = { projects: [{ projectId: 'p1', md: 7.5 }, { projectId: 'p2', md: 0 }], needsSplit: 2, unknown: 1 }
  const target = row(), others = [target, row({ id: 'r2', actualMd: 0 }), row({ id: 'r3', projectId: 'p2', actualMd: 5 })]
  assert.deepEqual(logEffort(summary, target, others), { md: 7.5, kind: 'replace', overlap: false, left: 3 })
  assert.equal(logEffort(summary, row({ actualMd: 7.5 }), others).kind, 'same')
  for (const actualMd of ['', 0]) assert.equal(logEffort(summary, row({ actualMd }), others).kind, 'fill')
  assert.equal(logEffort(summary, target, [...others, row({ id: 'r4', actualMd: 1 })]).overlap, true)
  assert.equal(logEffort(summary, row({ projectId: 'p2' }), others).kind, 'none')
  assert.equal(logEffort(summary, row({ projectId: 'p9' }), others).kind, 'none')
})

// ── 화면 시험. 가짜 서버: 달마다 공수 문서 하나, 업무일지, 단가 ──
const VIEW = 'views/work/LaborReportView.vue', SHEET = 'components/labor/LaborSheet.vue'
const read = (path) => readFileSync(new URL('../src/' + path, import.meta.url), 'utf8')
const TODAY = '2026-12-29', MONTH = '2026-12'
const doc = (items = [row()], extra = {}) => ({ id: MONTH + '-01', date: MONTH + '-01', items, version: 1, ...extra })
let docs, logs, rates, calls, answer, session, confirmState
before(async () => {
  await startSsr()
  session = (await load('features/auth/session.js')).session
  confirmState = (await load('design-system/components/tbConfirm.js')).confirmState
})
after(stopSsr)
beforeEach(async () => {
  docs = {}; logs = []; rates = { status: 200, data: { enabled: true, rates: [{ projectId: 'p1', rate: 500000 }] } }; answer = null
  localStorage.clear()
  globalThis.document = { body: {}, activeElement: null }
  globalThis.window = { addEventListener() {}, removeEventListener() {} }
  // Vue의 v-model이 칸을 다시 그릴 때 견주는 이름이다
  globalThis.Document ??= class {}; globalThis.ShadowRoot ??= class {}
  const { dayBoundary } = await load('features/records/dayBoundary.mjs')
  Object.assign(session, { userId: 'u1', nickname: '별명', accessToken: 't' })
  await dayBoundary.settled()
  dayBoundary.today = () => TODAY
  calls = []
})
const reply = (status, data, message = '') => ({ status, ok: status < 400, json: async () => ({ success: status < 400, data, message }) })
const later = (record, change) => ({ ...record, ...change, version: record.version + 1 })
globalThis.fetch = async (url, { method = 'GET', body } = {}) => {
  const { pathname, searchParams } = new URL(String(url), 'http://x'), sent = body && JSON.parse(body)
  if (pathname.startsWith('/api/work/')) calls?.push({ method, path: pathname, query: Object.fromEntries(searchParams), body: sent })
  // answer(method, path)가 응답을 주면 그것으로 답한다
  const forced = await answer?.(method, pathname, sent)
  if (forced) return forced
  if (pathname === '/api/user/profile') return reply(200, { nickname: '별명', timeZone: 'Asia/Seoul', extra: {} })
  if (pathname === '/api/work/rates') return reply(rates.status, rates.data)
  if (pathname === '/api/work/days') return reply(200, { logs, leaves: [], holidays: [], holidayYears: [2026] })
  const [, month, action] = pathname.match(/^\/api\/work\/labor\/([^/]+)(?:\/(confirm|unlock))?$/) ?? []
  if (!month) return reply(200, { items: [], total: 0 })
  const kept = docs[month] ?? null
  if (method === 'GET') return reply(200, kept)
  if (sent.version !== (kept?.version ?? undefined)) return reply(409, null)
  if (action === 'confirm') docs[month] = later(kept, { confirmedAt: '2026-12-29T05:02:00Z' })
  else if (action === 'unlock') { const { confirmedAt, ...open } = kept; docs[month] = later(open, {}) }
  else if (kept?.confirmedAt) return reply(409, null)
  else docs[month] = kept ? later(kept, { items: sent.items }) : { ...doc(sent.items) }
  return reply(200, docs[month])
}
const settle = async () => { for (let i = 0; i < 14; i++) await new Promise((resolve) => setTimeout(resolve, 1)) }
const show = (tag, props) => ({ props, render() { return h(tag, { ...this.$props, ...this.$attrs }, [this.$slots.default?.(), this.$slots.footer?.()]) } })
const STUBS = {
  TbStateView: show('state', ['state', 'title', 'body', 'action']), TbButton: show('go', ['to', 'variant', 'disabled', 'disabledReason', 'loading']), TbIconButton: show('icon', ['icon', 'label']), TbModal: show('modal', ['title', 'dirty']),
  TbBadge: show('badge', ['variant', 'tone', 'label']), RecordSave: show('save', ['record', 'label', 'problem', 'rows']), ReportTable: show('sheet', ['caption', 'columns', 'rows']),
  ListLoadState: show('pending', ['store', 'loading', 'failed']), HelpPopover: show('help', []), TermHint: show('term', ['term']), RouterLink: show('link', ['to']),
}
async function sheet() {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:pathMatch(.*)*', component: { render: () => null } }] })
  await router.push('/work/labor')
  const view = await drawn(SHEET, {}, STUBS, [router])
  await settle()
  const words = (el) => el.text + el.kids.map(words).join('')
  const button = (label) => [...view.find('go'), ...view.find('icon')].find((el) => (el['aria-label'] ?? el.label ?? words(el)).includes(label))
  const press = async (label) => { const el = button(label); void el.onClick?.(); void el.on.click?.(); await settle() }
  const input = (name) => view.find('input').find((el) => el['aria-label'] === name)
  const type = async (name, value) => { const el = input(name); el.value = String(value); el.on.input({ target: el }); await nextTick() }
  const save = async () => { await view.find('save')[0].record.save(); await settle() }
  const choose = async (yes) => { confirmState.resolve(yes); await settle() }
  const alerts = () => view.find('p').filter((el) => el.role === 'alert').map(words).join('')
  const said = () => view.find('p').filter((el) => el.role === 'status').map(words).join('')
  return { ...view, words, button, press, input, type, save, choose, alerts, said, record: () => view.find('save')[0].record }
}
const writes = () => calls.filter((call) => call.method !== 'GET')
const logOf = (date, projectId) => ({ date, shares: [], items: [{ id: date, projectId, projectName: '', sub: '', title: '개발', details: [], status: 'done', excluded: false }] })

test('로그아웃이면 로그인 안내만 있다', async () => {
  session.userId = ''
  const html = (await render(VIEW)).replace(/<!--.*?-->/g, '')
  assert.match(html, /data-state="login"/)
  assert.match(html, /href="\/auth\/login"/)
  assert.doesNotMatch(html, /확정하기|<input/)
  assert.deepEqual(calls, [])
})

test('처음은 계정의 이번 달이고 달마다 따로 읽는다', async () => {
  docs[MONTH] = doc()
  const view = await sheet()
  assert.match(view.text(), /2026년 12월/)
  assert.match(view.text(), /화면 개발/)
  await view.press('이전 달')
  assert.match(view.text(), /2026년 11월/)
  assert.equal(view.find('state')[0].state, 'empty')
  await view.press('다음 달'); await view.press('다음 달')
  assert.match(view.text(), /2027년 1월/)
  assert.deepEqual(calls.filter((call) => /labor/.test(call.path)).map((call) => call.path.slice(-7)), ['2026-12', '2026-11', '2026-12', '2027-01'])
  view.app.unmount()
})

test('저장하지 않은 입력이 있으면 달을 옮기거나 떠나기 전에 묻는다', async () => {
  docs[MONTH] = doc()
  const view = await sheet()
  await view.type('화면 개발 실제 MD', 3)
  await view.press('이전 달')
  assert.equal(confirmState.opts.title, '작성 중인 내용을 버릴까요?')
  await view.choose(false)
  assert.match(view.text(), /2026년 12월/)
  assert.equal(view.input('화면 개발 실제 MD').value, '3')
  await view.press('이전 달'); await view.choose(true)
  assert.match(view.text(), /2026년 11월/)
  view.app.unmount()
  assert.match(read(SHEET), /^onBeforeRouteLeave\(mayDrop\)$/m)
  assert.match(read(SHEET), /addEventListener\('beforeunload'/)
  const { vm } = await mount(SHEET)
  await settle()
  assert.equal(await vm.mayDrop(), true, '고친 것이 없으면 묻지 않는다')
  vm.state.draft.items[0].actualMd = 1
  const leaving = vm.mayDrop()
  confirmState.resolve(false)
  assert.equal(await leaving, false)
})

test('저장은 items와 version만 보낸다', async () => {
  docs[MONTH] = doc([row()], { createdAt: 'a', updatedAt: 'b' })
  const view = await sheet()
  await view.type('화면 개발 실제 MD', 3.25)
  assert.deepEqual(writes(), [], '저장을 누르기 전에는 보내지 않는다')
  await view.save()
  assert.deepEqual(writes(), [{ method: 'PUT', path: '/api/work/labor/2026-12', query: {}, body: { items: [row({ actualMd: 3.25 })], version: 1 } }])
  assert.equal(view.record().state.dirty, false)
  view.app.unmount()
})

test('확정한 달은 입력·추가·저장·불러오기·삭제가 없고 확정 시각과 확정 해제가 있다', async () => {
  docs[MONTH] = doc([row()], { confirmedAt: '2026-12-29T05:02:00Z' })
  const view = await sheet()
  for (const tag of ['input', 'select', 'save']) assert.equal(view.find(tag).length, 0, tag)
  for (const label of ['공수 항목', '불러오기', '삭제', '이번 달 확정하기']) assert.equal(view.button(label), undefined, label)
  assert.ok(view.find('badge').some((el) => el.label === '확정됨'))
  assert.match(view.text(), /12월 29일 14:02/)
  assert.ok(view.button('확정 해제'))
  assert.match(view.text(), /화면 개발/)
  view.app.unmount()
})

test('저장하지 않았거나 항목이 없으면 확정을 끄고 이유를 보인다', async () => {
  const empty = await sheet()
  assert.deepEqual([empty.button('이번 달 확정하기').disabled, empty.button('이번 달 확정하기').disabledReason], [true, '저장한 공수 항목이 있어야 확정할 수 있어요.'])
  empty.app.unmount()
  docs[MONTH] = doc()
  const view = await sheet()
  assert.equal(view.button('이번 달 확정하기').disabled, false)
  await view.type('화면 개발 실제 MD', 3)
  assert.deepEqual([view.button('이번 달 확정하기').disabled, view.button('이번 달 확정하기').disabledReason], [true, '저장한 뒤에 확정할 수 있어요.'])
  view.app.unmount()
})

test('확정·해제가 끝나면 응답 문서를 그린다', async () => {
  docs[MONTH] = doc()
  const view = await sheet()
  // 다른 곳에서 이미 확정했으면 서버는 바꾸지 않고 그 문서를 준다. 항목이 화면과 다를 수 있다
  answer = (method, path) => (path.endsWith('/confirm') ? reply(200, doc([row({ title: '서버 항목' })], { version: 5, confirmedAt: '2026-12-29T05:02:00Z' })) : null)
  await view.press('이번 달 확정하기')
  assert.deepEqual(writes().map((call) => [call.path, call.body]), [['/api/work/labor/2026-12/confirm', { version: 1 }]])
  assert.match(view.text(), /서버 항목/)
  assert.ok(view.button('확정 해제'))
  answer = (method, path) => (path.endsWith('/unlock') ? reply(200, doc([row({ title: '해제한 항목' })], { version: 6 })) : null)
  await view.press('확정 해제')
  assert.match(confirmState.opts.title, /확정을 해제할까요\?/)
  await view.choose(false)
  assert.equal(writes().length, 1)
  await view.press('확정 해제'); await view.choose(true)
  assert.deepEqual(writes()[1].body, { version: 5 })
  assert.match(view.text(), /해제한 항목/)
  assert.ok(view.input('해제한 항목 실제 MD'))
  view.app.unmount()
})

/** 주소가 tail로 끝나는 요청의 응답을 붙잡아 둔다. 돌려준 함수를 부르면 instead로, 없으면 가짜 서버가 답한다 */
function holdReply(tail, instead = null) {
  let go
  const gate = new Promise((resolve) => { go = resolve })
  answer = async (_method, path) => { if (!path.endsWith(tail)) return null; await gate; return instead }
  return async () => { answer = null; go(); await settle() }
}
const list = (view) => view.find('section').find((el) => el['aria-label'] === '공수 항목')
const inside = (el, tag) => el.kids.flatMap((kid) => [...(kid.tag === tag ? [kid] : []), ...inside(kid, tag)])

test('확정 응답을 기다리는 동안 항목의 모든 칸과 단추, 항목 추가를 막는다', async () => {
  for (const status of [200, 409, 500]) {
    docs[MONTH] = doc(); answer = null
    const view = await sheet(), go = holdReply('/confirm', status === 500 ? reply(500, null) : null)
    assert.ok(!list(view).inert)
    await view.press('이번 달 확정하기')
    assert.equal(list(view).inert, true)
    // 화면의 입력 칸은 모두 막은 영역 안에 있다
    for (const tag of ['input', 'select']) assert.equal(inside(list(view), tag).length, view.find(tag).length, tag)
    assert.equal(view.button('+ 공수 항목').disabled, true)
    if (status === 409) docs[MONTH] = doc([row({ actualMd: 7 })], { version: 4 })
    await go()
    assert.ok(!list(view).inert, `${status}`)
    if (status === 200) assert.ok(view.button('확정 해제'))
    else assert.equal(view.button('+ 공수 항목').disabled, false)
    if (status === 409) assert.equal(Number(view.input('화면 개발 실제 MD').value), 7)
    if (status === 500) assert.match(view.alerts(), /확정하지 못했어요/)
    view.app.unmount()
  }
})

test('확정을 기다리거나 확정한 뒤에 끝난 삭제·추가·불러오기는 항목을 바꾸지 않는다', async () => {
  docs[MONTH] = doc(); logs = [logOf('2026-12-01', 'p1')]
  const view = await sheet()
  await view.press('+ 공수 항목')
  const title = view.find('label').find((el) => el.kids.some((kid) => kid.text.includes('제목'))).kids.find((kid) => kid.tag === 'input')
  title.value = '늦은 항목'; title.on.input({ target: title }); await nextTick()
  await view.press('화면 개발 삭제')
  const go = holdReply('/confirm')
  await view.press('이번 달 확정하기')
  await view.choose(true)
  assert.match(view.text(), /화면 개발/, '기다리는 동안의 삭제')
  await view.press('추가하기')
  await go()
  await view.press('추가하기')
  assert.ok(view.button('확정 해제'))
  assert.deepEqual([list(view).kids.length > 0, /늦은 항목/.test(view.words(list(view))), /화면 개발/.test(view.words(list(view)))], [true, false, true])
  assert.equal(view.find('modal').length, 1, '적던 추가 창은 닫지 않는다')
  view.app.unmount()
})

test('업무일지를 불러오는 동안에는 확정을 끄고 이유를 보인다', async () => {
  docs[MONTH] = doc([row({ actualMd: 0 })]); logs = [logOf('2026-12-01', 'p1')]
  const view = await sheet(), go = holdReply('/days')
  await view.press('업무일지 공수 불러오기')
  assert.deepEqual([view.button('이번 달 확정하기').disabled, view.button('이번 달 확정하기').disabledReason], [true, '업무일지 공수를 다 불러온 뒤에 확정할 수 있어요.'])
  await go()
  assert.equal(Number(view.input('화면 개발 실제 MD').value), 1)
  view.app.unmount()
})

test('확정에 실패하면 저장이 아니라 확정이 실패했다고 알리고, 다음 저장에서 지운다', async () => {
  docs[MONTH] = doc()
  const view = await sheet()
  answer = (_method, path) => (path.endsWith('/confirm') ? reply(500, null) : null)
  await view.press('이번 달 확정하기')
  assert.match(view.alerts(), /확정하지 못했어요\. 저장한 내용은 그대로 있어요\./)
  assert.equal(view.record().state.failure, '')
  answer = null
  await view.type('화면 개발 실제 MD', 3); await view.save()
  assert.equal(view.alerts(), '')
  view.app.unmount()
})

test('프로젝트 목록을 읽지 못하면 알리고 다시 읽을 수 있다', async () => {
  docs[MONTH] = doc()
  const view = await sheet(), { wbsStore } = await load('store/wbs.js')
  assert.equal(view.find('pending')[0].store, wbsStore)
  view.app.unmount()
})

/** 내가 고치는 사이 다른 곳에서 확정한 상태까지 만든다. theirs는 그때 서버의 항목이다 */
async function confirmedElsewhere(theirs) {
  docs[MONTH] = doc()
  const view = await sheet()
  await view.type('화면 개발 실제 MD', 3)
  docs[MONTH] = doc(theirs, { version: 4, confirmedAt: '2026-12-29T05:02:00Z' })
  await view.save()
  calls.length = 0
  return view
}
// 서버가 준 JSON은 칸 순서가 다를 수 있다
const shuffled = (item) => Object.fromEntries(Object.entries(item).reverse())

test('409 뒤 최신 문서가 확정됐으면 입력을 남기고 확정 해제와 최신 내용 보기를 준다', async () => {
  const view = await confirmedElsewhere([row()])
  assert.match(view.alerts(), /다른 곳에서 이 달을 확정했어요\./)
  assert.equal(view.find('save').length, 0)
  assert.equal(view.input('화면 개발 실제 MD').value, '3')
  assert.ok(view.button('확정 해제'))
  await view.press('최신 내용 보기'); await view.choose(false)
  assert.equal(view.input('화면 개발 실제 MD').value, '3', '버리지 않기를 고르면 입력이 남는다')
  await view.press('최신 내용 보기'); await view.choose(true)
  assert.equal(view.find('input').length, 0)
  assert.ok(view.find('badge').some((el) => el.label === '확정됨'))
  assert.deepEqual(writes(), [])
  view.app.unmount()
})

test('409 해제: 최신 항목이 내 기준과 같으면 받은 version으로 바로 저장한다', async () => {
  const view = await confirmedElsewhere([shuffled(row())])
  await view.press('확정 해제')
  assert.deepEqual(writes().map((call) => [call.method, call.path.slice(-6), call.body]), [['POST', 'unlock', { version: 4 }], ['PUT', '026-12', { items: [row({ actualMd: 3 })], version: 5 }]])
  assert.equal(view.record().state.dirty, false)
  assert.equal(docs[MONTH].items[0].actualMd, 3)
  view.app.unmount()
})

test('409 해제: 고칠 칸이 있으면 해제를 막고 이유를 보인다', async () => {
  const view = await confirmedElsewhere([row()])
  assert.equal(view.button('확정 해제').disabled, false)
  await view.type('화면 개발 인원', '')
  assert.equal(view.button('확정 해제').disabled, true)
  assert.match(view.button('확정 해제').disabledReason, /표시한 칸을 확인해 주세요/)
  assert.match(view.alerts(), /표시한 칸을 확인해 주세요/)
  view.app.unmount()
})

test('409 해제: 최신 항목이 다르면 저장하지 않고 비교를 보인다', async () => {
  const view = await confirmedElsewhere([row({ actualMd: 7 })])
  await view.press('확정 해제')
  assert.deepEqual(writes().map((call) => call.path.slice(-6)), ['unlock'])
  const { record, rows } = view.find('save')[0]
  assert.equal(record.state.latest.draft.items[0].actualMd, 7)
  assert.equal(record.state.draft.items[0].actualMd, 3)
  const [compared] = rows(record.state.draft, record.state.latest.draft)
  assert.match(compared.label, /화면 개발/)
  assert.match(compared.mine, /실제 3 MD/)
  assert.match(compared.latest, /실제 7 MD/)
  view.app.unmount()
})

test('409 해제가 실패하면 입력을 남기고 알린다', async () => {
  const view = await confirmedElsewhere([row()])
  answer = (method, path) => (path.endsWith('/unlock') ? reply(500, null) : null)
  await view.press('확정 해제')
  assert.match(view.alerts(), /확정을 해제하지 못했어요/)
  assert.equal(view.input('화면 개발 실제 MD').value, '3')
  // 그 사이 다른 곳에서 풀고 고쳤으면 최신 문서를 다시 읽어 일반 비교로 간다
  answer = null
  docs[MONTH] = doc([row({ actualMd: 8 })], { version: 9 })
  await view.press('확정 해제')
  assert.equal(view.find('save')[0].record.state.latest.draft.items[0].actualMd, 8)
  assert.equal(writes().filter((call) => call.method === 'PUT').length, 0)
  view.app.unmount()
})

test('확정되지 않은 409는 일반 비교를 보인다', async () => {
  docs[MONTH] = doc()
  const view = await sheet()
  await view.type('화면 개발 실제 MD', 3)
  docs[MONTH] = doc([row({ people: 3 }), row({ id: 'r9', title: '새 항목' })], { version: 4 })
  await view.save()
  const { record, rows } = view.find('save')[0]
  assert.equal(record.state.latest.draft.items.length, 2)
  assert.deepEqual(rows(record.state.draft, record.state.latest.draft).map((entry) => [entry.key, Boolean(entry.mine), Boolean(entry.latest)]), [['r1', true, true], ['r9', false, true]])
  assert.doesNotMatch(view.text(), /다른 곳에서 이 달을 확정했어요/)
  view.app.unmount()
})

test('확정·해제의 409는 최신 문서를 다시 그리고 알린다', async () => {
  docs[MONTH] = doc()
  const view = await sheet()
  docs[MONTH] = doc([row({ title: '다른 곳 항목' })], { version: 4 })
  await view.press('이번 달 확정하기')
  assert.match(view.text(), /다른 곳 항목/)
  assert.match(view.said(), /최신 내용을 불러왔어요/)
  await view.press('이번 달 확정하기')
  assert.ok(docs[MONTH].confirmedAt)
  docs[MONTH] = { ...docs[MONTH], version: 20 }
  await view.press('확정 해제'); await view.choose(true)
  assert.match(view.said(), /최신 내용을 불러왔어요/)
  answer = (method, path) => (path.endsWith('/unlock') ? reply(500, null) : null)
  await view.press('확정 해제'); await view.choose(true)
  assert.match(view.alerts(), /확정을 해제하지 못했어요/)
  view.app.unmount()
})

test('불러오기: 공수가 없거나 0이면 행을 바꾸지 않고 알린다', async () => {
  docs[MONTH] = doc()
  const view = await sheet()
  await view.press('업무일지 공수 불러오기')
  assert.match(view.said(), /이 달 업무일지에 이 프로젝트 공수가 없어요\./)
  assert.deepEqual(calls.at(-1).query, { from: '2026-12-01', to: '2026-12-31' })
  assert.equal(view.record().state.dirty, false)
  view.app.unmount()
})

test('불러오기: 0보다 큰 다른 값은 묻고, 같은 프로젝트의 다른 행이 있으면 겹침을 함께 알린다', async () => {
  docs[MONTH] = doc([row(), row({ id: 'r2', title: '검수', projectId: 'p2' })])
  logs = [logOf('2026-12-01', 'p1'), logOf('2026-12-02', 'p1')]
  const view = await sheet()
  await view.press('업무일지 공수 불러오기')
  assert.equal(confirmState.opts.title, '9.5 MD를 2 MD로 바꿀까요?')
  assert.doesNotMatch(confirmState.opts.description, /겹쳐/)
  await view.choose(false)
  assert.equal(String(view.input('화면 개발 실제 MD').value), '9.5')
  await view.press('업무일지 공수 불러오기'); await view.choose(true)
  assert.equal(String(view.input('화면 개발 실제 MD').value), '2')
  assert.match(view.said(), /2 MD/)
  // 근무일인데 기록이 없는 날은 합계에 없다
  assert.match(view.said(), /나누지 않았거나 비어 있는 날 \d+일은 빠졌어요/)
  view.app.unmount()
  docs[MONTH] = doc([row(), row({ id: 'r2', title: '검수' })])
  const other = await sheet()
  await other.press('업무일지 공수 불러오기')
  assert.match(confirmState.opts.description, /내 업무일지 공수 전체라 겹쳐 셀 수 있어요\./)
  await other.choose(false)
  other.app.unmount()
})

test('불러오기는 저장을 누르기 전까지 서버에 보내지 않는다', async () => {
  docs[MONTH] = doc([row({ actualMd: 0 })])
  logs = [logOf('2026-12-01', 'p1')]
  const view = await sheet()
  await view.press('업무일지 공수 불러오기')
  assert.equal(String(view.input('화면 개발 실제 MD').value), '1')
  assert.equal(view.record().state.dirty, true)
  assert.deepEqual(writes(), [])
  view.app.unmount()
})

test('프로젝트 없는 행은 불러오기를 끈다', async () => {
  docs[MONTH] = doc([row({ projectId: '' })])
  const view = await sheet(), button = view.button('업무일지 공수 불러오기')
  assert.deepEqual([button.disabled, button.disabledReason], [true, '프로젝트를 고르면 불러올 수 있어요.'])
  // WBS에서 지운 프로젝트가 걸린 행은 값을 지우지 않는다
  view.app.unmount()
  docs[MONTH] = doc([row({ projectId: 'gone' })])
  const kept = await sheet()
  assert.equal(kept.find('select')[0].value, 'gone')
  assert.ok(kept.find('option').some((el) => el.value === 'gone' && kept.words(el) === '이름 없는 프로젝트'))
  kept.app.unmount()
})

test('금액 표시가 꺼졌거나 못 읽으면 단가·비용이 없고 안내가 있다. 저장한 단가는 그대로 보낸다', async () => {
  docs[MONTH] = doc()
  const priced = await sheet()
  assert.ok(priced.input('화면 개발 일단가'))
  assert.match(priced.text(), /3,800,000원/)
  priced.app.unmount()
  for (const [state, said] of [[{ status: 200, data: { enabled: false, rates: [] } }, /금액 표시는 업무 리포트의 공수 탭에서 켜요\./], [{ status: 200, data: null }, /금액 표시는 업무 리포트의 공수 탭에서 켜요\./], [{ status: 500, data: null }, /단가를 불러오지 못해 금액을 숨겼어요/]]) {
    rates = state; calls.length = 0
    const view = await sheet()
    assert.equal(view.input('화면 개발 일단가'), undefined)
    assert.doesNotMatch(view.text(), /\d원|비용|일단가/)
    assert.match(view.text(), said)
    await view.type('화면 개발 실제 MD', docs[MONTH].items[0].actualMd + 1)
    await view.save()
    assert.equal(writes()[0].body.items[0].rate, 400000)
    view.app.unmount()
  }
})

test('프로젝트를 고르면 빈 단가를 채운다', async () => {
  docs[MONTH] = doc([row({ projectId: '', rate: '' }), row({ id: 'r2', title: '검수', projectId: '', rate: 0 })].map((item) => (item.rate === '' ? (({ rate, ...rest }) => rest)(item) : item)))
  const view = await sheet(), [first, second] = view.find('select')
  first.on.change({ target: { value: 'p1' } }); second.on.change({ target: { value: 'p1' } }); await nextTick()
  assert.deepEqual(view.record().state.draft.items.map((item) => [item.projectId, item.rate]), [['p1', 500000], ['p1', 0]])
  view.app.unmount()
})

test('빈 칸·범위 밖은 aria-invalid, 산정 MD는 —, 저장은 꺼진다', async () => {
  docs[MONTH] = doc()
  const view = await sheet()
  assert.equal(view.find('save')[0].problem, '')
  await view.type('화면 개발 인원', '')
  assert.equal(view.input('화면 개발 인원')['aria-invalid'], 'true')
  assert.equal(view.input('화면 개발 기간(일)')['aria-invalid'], undefined)
  assert.match(view.find('save')[0].problem, /표시한 칸을 확인해 주세요/)
  assert.match(view.words(view.find('li')[0]), /산정 MD—/)
  await view.type('화면 개발 인원', 2); await view.type('화면 개발 투입률', 101)
  assert.equal(view.input('화면 개발 투입률')['aria-invalid'], 'true')
  await view.type('화면 개발 투입률', 100); await view.type('화면 개발 실제 MD', 0.001)
  assert.equal(view.input('화면 개발 실제 MD')['aria-invalid'], 'true')
  view.app.unmount()
})

test('항목을 더하면 저장 전 초안에 들어가고, 고칠 칸이 있으면 창에 남는다', async () => {
  const view = await sheet()
  await view.press('+ 공수 항목')
  assert.equal(view.find('modal')[0].dirty, false)
  await view.press('추가하기')
  assert.match(view.alerts(), /표시한 칸을 확인해 주세요/)
  const field = (label) => view.find('label').find((el) => el.kids.some((kid) => kid.text.trim() === label)).kids.find((kid) => kid.tag === 'input')
  const title = field('제목')
  title.value = ' 설계 '; title.on.input({ target: title }); await nextTick()
  assert.equal(view.find('modal')[0].dirty, true)
  await view.press('추가하기')
  assert.equal(view.find('modal').length, 0)
  const [added] = view.record().state.draft.items
  assert.deepEqual({ ...added, id: 'x' }, { id: 'x', title: '설계', role: '', projectId: '', people: 1, days: 5, ratio: 100, rate: '', actualMd: 0 })
  assert.deepEqual(writes(), [])
  await view.press('설계 삭제')
  assert.equal(confirmState.opts.description, '저장해야 계정에 반영돼요.')
  await view.choose(true)
  assert.equal(view.record().state.draft.items.length, 0)
  view.app.unmount()
})

test('100행이면 추가를 끄고 이유를 보인다', async () => {
  docs[MONTH] = doc(Array.from({ length: 100 }, (_, i) => row({ id: 'r' + i })))
  const view = await sheet(), button = view.button('+ 공수 항목')
  assert.deepEqual([button.disabled, button.disabledReason], [true, '100개까지 적을 수 있어요.'])
  view.app.unmount()
})

test('못 읽으면 오류와 다시 시도가 있다', async () => {
  answer = (method, path) => (/labor/.test(path) ? reply(500, null) : null)
  const view = await sheet()
  assert.equal(view.find('state')[0].state, 'error')
  answer = null
  docs[MONTH] = doc()
  view.find('state')[0].action.onClick(); await settle()
  assert.match(view.text(), /화면 개발/)
  view.app.unmount()
})

test('시연 문구와 고정 행이 없고 역할은 적은 그대로 보인다', () => {
  const source = read(VIEW) + read(SHEET)
  assert.doesNotMatch(source, /시연용|sample-label|title: '타임바 리뉴얼'|유지보수|8월/)
  assert.doesNotMatch(source, /tr\((?:r|row|item)\.role\)/)
  assert.doesNotMatch(source, /\s:?style="/)
})

test('달 옮기기 단추의 아이콘은 있는 이름이다', async () => {
  const { ICON_PATHS } = await import('../src/components/icons/iconPaths.mjs').then((icons) => ({ ICON_PATHS: Object.values(icons).find((value) => value?.chevronLeft) }))
  const names = [...read(SHEET).matchAll(/ icon="([^"]+)"/g)].map((match) => match[1])
  assert.deepEqual(names, ['chevronLeft', 'chevronRight'])
  for (const name of names) assert.ok(ICON_PATHS[name], name)
})

test('본문 속 링크는 공용 inline-link 모양을 쓴다(RouterLink는 빈 class를 붙여 기본 링크 규칙에 걸리지 않는다)', () => {
  for (const file of [SHEET, 'components/workhistory/WorkHistoryPanel.vue']) {
    const links = readFileSync(new URL('../src/' + file, import.meta.url), 'utf8').match(/<RouterLink [^>]*>/g)
    assert.ok(links?.length, file)
    for (const link of links) assert.match(link, /class="inline-link"/, `${file} ${link}`)
  }
})
