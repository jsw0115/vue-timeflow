// 업무 히스토리와 인수인계 문서(DEC-258·DEC-260)의 누적 계산, 저장·내보내기와 처리방침 문구를 검증한다.
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import test, { after, before, beforeEach } from 'node:test'
import { h, nextTick } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { handoverItems, handoverSections, projectName, secretCount } from '../src/features/work/handover.mjs'
import { summarize } from '../src/features/work/workSummary.mjs'
import { drawn, load, render, startSsr, stopSsr } from './helpers/ssr.mjs'

const read = (path) => readFileSync(new URL('../src/' + path, import.meta.url), 'utf8')

test('시행 전 문구는 v2.6 본문에 넣지 않고 v2.7 초안에 둔다', () => {
  const legal = read('components/LegalDocument.vue')
  const draft = read('../../docs/policy/privacy-v2.7-draft.md')
  // 판은 시행일까지 v2.6이고, 본문도 시행할 때의 것 그대로다
  assert.match(legal, /\[PRIVACY\]: 'v2\.6 · 2027\.01\.01 시행'/)
  for (const added of ['공수 계산표', '인수인계', '로그인이 만료될 때 적던 내용']) {
    assert.ok(!legal.includes(added), added)
    assert.ok(draft.includes(added), added)
  }
})

const item = (projectId, title, extra = {}) => ({ id: projectId + title, projectId, projectName: '', sub: '', title, details: [], status: 'done', excluded: false, ...extra })
const log = (date, items, shares = []) => ({ date, items, shares })

test('프로젝트가 하나인 날은 나눈 값이 없어도 합계에 든다', () => {
  const summary = summarize({ from: '2026-12-01', to: '2026-12-03', today: '2026-12-29', leaves: [], holidays: [], holidayYears: [2026], logs: [
    log('2026-12-01', [item('p1', '화면 개발')]),
    log('2026-12-02', [item('p1', '화면 개발'), item('p2', '회의')], [{ projectId: 'p1', md: 0.25 }, { projectId: 'p2', md: 0.75 }]),
    log('2026-12-03', [item('p2', '회의')]),
  ] })
  assert.deepEqual(handoverItems(summary.projects, new Map([['p1', '타임바']])), [
    { projectId: 'p2', name: '이름 없는 프로젝트', md: 1.75, tasks: '회의' },
    { projectId: 'p1', name: '타임바', md: 1.25, tasks: '화면 개발' },
  ])
})

test('프로젝트 이름은 일지, WBS, 이름 없는 프로젝트 순이고 ID를 보이지 않는다', () => {
  const titles = new Map([['p1', 'WBS 제목']])
  assert.equal(projectName({ projectId: 'p1', name: '일지 이름' }, titles), '일지 이름')
  assert.equal(projectName({ projectId: 'p1', name: 'p1' }, titles), 'WBS 제목')
  assert.equal(projectName({ projectId: 'p2', name: 'p2' }, titles), '이름 없는 프로젝트')
  assert.equal(projectName({ projectId: 'p2', name: '  ' }, titles), '이름 없는 프로젝트')
  assert.equal(projectName({ projectId: 'p2', name: 'p2' }, titles, 'Untitled project'), 'Untitled project')
})

test('작업 제목은 전체를 이어 1000자까지 담고 글자를 반으로 자르지 않는다', () => {
  const tasks = (titles) => handoverItems([{ projectId: 'p1', name: 'A', md: 1, titles }], new Map())[0].tasks
  assert.equal(tasks(['하나', '둘', '셋', '넷', '다섯', '여섯']), '하나, 둘, 셋, 넷, 다섯, 여섯')
  assert.equal(tasks(['가'.repeat(700), '나'.repeat(700)]).length, 1000)
  assert.equal(tasks(['가'.repeat(999) + '\u{1F600}']), '가'.repeat(999))
})

const doc = { title: '<b>인수</b>인계', receiver: '받는 사람', author: '쓰는 사람', from: '2026-01-01', to: '2026-12-31', items: [{ projectId: 'p1', name: 'A<b>', md: 12.25, tasks: '화면 개발, QA 대응' }],
  pending: '남은 일\n\n  배포 확인  ', contacts: 'API 문의 - 민준 (minjun@timebar.kr)\n관리자 비밀번호: test-Pass-1234', cautions: 'VPN 비번 123456' }

test('비밀번호로 보이는 줄은 내보낼 값에서 빠지고 수가 맞는다. 담당자 줄은 남는다', () => {
  assert.equal(secretCount(doc), 2)
  assert.equal(secretCount({ title: '문서' }), 0)
  const sections = handoverSections(doc, '2026-12-29')
  assert.deepEqual(sections, [
    { type: 'title', text: '<b>인수</b>인계' },
    { type: 'meta', text: '기간 2026-01-01 ~ 2026-12-31 · 인계자 쓰는 사람 → 인수자 받는 사람 · 작성일 2026-12-29' },
    { type: 'h2', text: '업무 범위 및 누적 MD' },
    { type: 'table', head: ['프로젝트', '누적 MD', '주요 작업'], rows: [['A<b>', '12.25', '화면 개발, QA 대응']] },
    { type: 'h2', text: '진행중 · 미완료 업무' }, { type: 'list', items: ['남은 일', '배포 확인'] },
    { type: 'h2', text: '관련 담당자 · 연락처' }, { type: 'list', items: ['API 문의 - 민준 (minjun@timebar.kr)'] },
  ])
  assert.equal(handoverSections({ ...doc, author: '' }, '2026-12-29')[1].text, '기간 2026-01-01 ~ 2026-12-31 · 인수자 받는 사람 · 작성일 2026-12-29')
})

// ── 화면 시험. 가짜 서버: 업무일지 기간과 인계 문서 목록 ──
const VIEW = 'views/work/WorkHistoryView.vue', PANEL = 'components/workhistory/WorkHistoryPanel.vue', DIALOG = 'components/workhistory/HandoverDialog.vue'
const TODAY = '2026-12-29', RANGE_KEY = 'timeflow.work.history.range'
const saved = (n, extra = {}) => ({ id: 'h' + n, version: 0, title: '문서 ' + n, receiver: '받는 사람', author: '별명', from: '2026-01-01', to: '2026-12-29', items: [{ projectId: 'p1', name: '타임바', md: 2, tasks: '화면 개발' }], createdAt: '2026-12-28T20:00:00Z', ...extra })
let logs, docs, calls, broken, hold, refuse, confirmState, workPrivacy, session
before(async () => {
  await startSsr()
  session = (await load('features/auth/session.js')).session
  confirmState = (await load('design-system/components/tbConfirm.js')).confirmState
  workPrivacy = (await load('store/workPrivacy.js')).workPrivacy
})
after(stopSsr)
beforeEach(async () => {
  logs = [
    log('2026-12-01', [item('p1', '화면 개발', { projectName: '타임바' })]),
    log('2026-12-02', [item('p1', '화면 개발', { projectName: '타임바' }), item('p2', '회의')], [{ projectId: 'p1', md: 0.25 }, { projectId: 'p2', md: 0.75 }]),
    log('2026-12-03', [item('p2', '회의')]),
    log('2026-12-04', [item('p1', 'QA'), item('p2', '회의')]),
  ]
  docs = []; broken = new Set(); hold = null; refuse = null
  localStorage.clear()
  const { dayBoundary } = await load('features/records/dayBoundary.mjs')
  Object.assign(session, { userId: 'u1', nickname: '별명', accessToken: 't' })
  await dayBoundary.settled()
  dayBoundary.today = (now) => (now ? new Date(now.getTime() + 9 * 3600000).toISOString().slice(0, 10) : TODAY)
  workPrivacy.accessLog.splice(0)
  calls = []
})
globalThis.fetch = async (url, { method = 'GET', body, headers } = {}) => {
  const { pathname, searchParams } = new URL(String(url), 'http://x'), data = body && JSON.parse(body)
  const reply = (status, value, message = '') => ({ status, ok: status < 400, json: async () => ({ success: status < 400, data: value, message }) })
  if (pathname.startsWith('/api/work/')) calls?.push({ method, path: pathname, query: Object.fromEntries(searchParams), body: data, key: new Headers(headers).get('Idempotency-Key') })
  if (hold && method === 'GET') await hold(pathname, searchParams)
  if (broken?.has(pathname)) return reply(500, null)
  if (pathname === '/api/user/profile') return reply(200, { nickname: '별명', timeZone: 'Asia/Seoul', extra: {} })
  if (pathname === '/api/work/days') return reply(200, { logs: logs.filter((entry) => entry.date >= searchParams.get('from') && entry.date <= searchParams.get('to')), leaves: [], holidays: [], holidayYears: [2025, 2026] })
  if (pathname === '/api/work/handovers' && method === 'GET') return reply(200, { items: docs.slice(0, Number(searchParams.get('size'))), page: 0, size: Number(searchParams.get('size')), total: docs.length })
  if (pathname === '/api/work/handovers') {
    if (refuse) return reply(refuse.status, null, refuse.message)
    docs = [{ ...data, id: 'new', version: 0, createdAt: '2026-12-29T01:00:00Z' }, ...docs]
    return reply(201, docs[0])
  }
  if (method === 'DELETE') { docs = docs.filter((doc) => !pathname.endsWith('/' + doc.id)); return { status: 204, ok: true } }
  return reply(200, { items: [], total: 0 })
}
const settle = async () => { for (let i = 0; i < 12; i++) await new Promise((resolve) => setTimeout(resolve, 1)) }
const show = (tag, props) => ({ props, inheritAttrs: true, render() { return h(tag, { ...this.$props, ...this.$attrs }, [this.$slots.default?.(), this.$slots.footer?.()]) } })
const STUBS = {
  TbStateView: show('state', ['state', 'title', 'body', 'action']), TbButton: show('go', ['to', 'variant', 'disabled', 'disabledReason', 'loading']), TbModal: show('modal', ['title', 'dirty', 'locked']),
  // 실제 PeriodPicker처럼 다 읽었을 때만 slot을 그린다
  PeriodPicker: { props: ['period', 'options'], render() { return h('picker', { period: this.period }, this.period.state.status === 'ready' ? this.$slots.default() : []) } },
  ReportTable: { props: ['caption', 'columns', 'rows'], render() { return h('sheet', { rows: this.rows }, this.rows.map((row) => h('tr', [row.name, ' ', this.$slots.tasks?.({ row }) ?? row.tasks, ' ', row.md]))) } },
  ListLoadState: show('pending', ['store', 'loading', 'failed']), HelpPopover: show('help', []), PageActions: show('actions', []), RouterLink: show('link', ['to']), HandoverDialog: show('dialog', ['client', 'from', 'to', 'summary', 'titles']),
}
async function draw(file, props = {}) {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:pathMatch(.*)*', component: { render: () => null } }] })
  await router.push('/work/history')
  const view = await drawn(file, props, STUBS, [router])
  await settle()
  const button = (label) => view.find('go').find((el) => (el['aria-label'] ?? el.kids.map((kid) => kid.text).join('')).includes(label))
  return { ...view, button, press: async (label) => { button(label).onClick?.(); button(label).on.click?.(); await settle() } }
}
const HISTORY_SUMMARY = () => summarize({ from: '2026-12-01', to: '2026-12-04', today: TODAY, logs, leaves: [], holidays: [], holidayYears: [2026] })
async function dialog(extra = {}) {
  const { createWorkDaysClient } = await load('features/work/workDaysClient.mjs'), { apiRequest } = await load('features/auth/apiRequest.js')
  const out = { saved: [], closed: 0 }
  const view = await draw(DIALOG, { client: createWorkDaysClient(apiRequest), from: '2026-12-01', to: '2026-12-04', summary: HISTORY_SUMMARY(), titles: new Map(), onSaved: (record) => out.saved.push(record), onClose: () => out.closed++, ...extra })
  const field = (label) => view.find('label').find((el) => el.kids.some((kid) => kid.text.includes(label))).kids.find((kid) => ['input', 'textarea'].includes(kid.tag))
  // v-model의 input 처리기는 요소의 지금 값을 읽는다
  const type = async (label, value) => { const el = field(label); el.value = value; el.on.input({ target: el }); await nextTick() }
  return { ...view, out, type, picked: () => view.find('input').filter((el) => el.type === 'checkbox' && el.checked).length }
}
const posts = () => calls.filter((call) => call.method === 'POST')

test('로그아웃이면 로그인 안내만 있다', async () => {
  session.userId = ''
  const html = (await render(VIEW)).replace(/<!--.*?-->/g, '')
  assert.match(html, /data-state="login"/)
  assert.match(html, /href="\/auth\/login"/)
  assert.doesNotMatch(html, /인수인계 문서 생성|<table/)
  assert.deepEqual(calls, [])
})

test('같은 자료·기간이면 프로젝트별 MD가 /work 공수 탭과 같다', async () => {
  const { effectScope } = await import('vue')
  const { usePeriod } = await load('components/workreport/usePeriod.mjs'), { createWorkDaysClient } = await load('features/work/workDaysClient.mjs'), { apiRequest } = await load('features/auth/apiRequest.js')
  const { useHistoryPeriod } = await load('components/workhistory/useHistoryPeriod.mjs')
  const scope = effectScope(), client = createWorkDaysClient(apiRequest)
  const [report, history] = scope.run(() => [usePeriod(client, 'u1'), useHistoryPeriod(client, 'u1')])
  await report.setRange('2026-12-01', '2026-12-04'); await history.setRange('2026-12-01', '2026-12-04')
  const md = (period) => period.summary.projects.map((project) => [project.projectId, project.md])
  assert.deepEqual(md(history), md(report))
  assert.deepEqual(md(history), [['p2', 1.75], ['p1', 1.25]])
  scope.stop()
  const view = await draw(PANEL)
  assert.deepEqual(view.find('sheet')[0].rows.map((row) => [row.name, row.md]), [['이름 없는 프로젝트', '1.75'], ['타임바', '1.25']])
  assert.match(view.text(), /고른 기간 합계3 MD/)
  view.app.unmount()
})

test('기간은 직접 고른 날짜 둘만 계정 id와 함께 timeflow.work.history.range에 남고 /work의 키를 바꾸지 않는다', async () => {
  localStorage.setItem('timeflow.work.report.range', 'keep')
  const view = await draw(PANEL), { period } = view.find('picker')[0]
  assert.deepEqual([period.state.id, period.state.from, period.state.to], ['past-year', '2025-12-30', TODAY])
  await period.pick('this-year')
  assert.deepEqual([period.state.from, period.state.to], ['2026-01-01', TODAY])
  assert.equal(localStorage.getItem(RANGE_KEY), null)
  await period.setRange('2026-12-01', '2026-12-04')
  assert.deepEqual(JSON.parse(localStorage.getItem(RANGE_KEY)), { userId: 'u1', from: '2026-12-01', to: '2026-12-04' })
  assert.equal(localStorage.getItem('timeflow.work.report.range'), 'keep')
  await period.pick('past-year'); await period.pick('custom')
  assert.deepEqual([period.state.from, period.state.to], ['2026-12-01', '2026-12-04'])
  view.app.unmount()
})

test('다른 계정이 남긴 기간은 쓰지 않는다', async () => {
  localStorage.setItem(RANGE_KEY, JSON.stringify({ userId: 'u2', from: '2026-02-01', to: '2026-02-03' }))
  const view = await draw(PANEL), { period } = view.find('picker')[0]
  await period.pick('custom')
  assert.deepEqual([period.state.from, period.state.to], ['2025-12-30', TODAY])
  view.app.unmount()
})

test('기간 오류 문구는 /work와 같다', async () => {
  const { useHistoryPeriod } = await load('components/workhistory/useHistoryPeriod.mjs'), { usePeriod } = await load('components/workreport/usePeriod.mjs')
  const { effectScope } = await import('vue')
  const scope = effectScope()
  for (const [from, to, said] of [['', '2026-12-01', '시작 날짜와 끝 날짜를 골라 주세요.'], ['2026-12-02', '2026-12-01', '끝 날짜는 시작 날짜와 같거나 뒤여야 해요.'], ['2025-11-25', TODAY, null], ['2025-11-24', TODAY, '기간은 400일까지 고를 수 있어요.']])
    for (const use of [useHistoryPeriod, usePeriod]) {
      const period = scope.run(() => use({ days: async () => ({ logs: [] }) }, 'u1'))
      await period.setRange(from, to)
      const html = await render('components/workreport/PeriodPicker.vue', { period })
      if (said) assert.ok(html.includes(said), said)
      else assert.equal(period.state.status, 'ready')
    }
  scope.stop()
})

test('나누지 않은 날이 있으면 수와 /work 링크가 있다', async () => {
  const view = await draw(PANEL)
  assert.match(view.text(), /나누지 않은 날 1일은 합계에 없어요\./)
  assert.equal(view.find('link').find((el) => el.to === '/work').kids.map((kid) => kid.text).join(''), '업무 리포트에서 점검')
  view.app.unmount()
})

test('업무일지와 문서 목록의 실패를 따로 보이고 따로 다시 읽는다', async () => {
  broken.add('/api/work/handovers')
  const view = await draw(PANEL)
  assert.equal(view.find('sheet').length, 1)
  const failed = view.find('state').find((el) => el.state === 'error')
  assert.equal(failed.title, '인수인계 문서를 불러오지 못했어요')
  broken.clear(); calls.length = 0
  failed.action.onClick(); await settle()
  assert.deepEqual(calls.map((call) => call.path), ['/api/work/handovers'])
  assert.equal(view.find('state').filter((el) => el.state === 'error').length, 0)
  view.app.unmount()
  broken.add('/api/work/days'); docs = [saved(1)]
  const other = await draw(PANEL)
  assert.equal(other.find('picker')[0].period.state.status, 'error')
  assert.match(other.text(), /문서 1/)
  other.app.unmount()
})

test('기록이 없으면 생성 단추를 끄고 이유를 보인다', async () => {
  logs = []
  const view = await draw(PANEL)
  const empty = view.find('state').find((el) => el.state === 'empty')
  assert.deepEqual({ ...empty.action }, { label: '업무일지 쓰기', to: '/work/log' })
  const create = view.button('인수인계 문서 생성')
  assert.equal(create.disabled, true)
  assert.equal(create.disabledReason, '이 기간에 업무 기록이 있어야 만들 수 있어요.')
  view.app.unmount()
})

test('저장은 Idempotency-Key를 보내고, 같은 내용의 재시도는 같은 키, 바꾼 내용은 새 키다', async () => {
  const view = await dialog()
  await view.type('문서 제목', ' 인수인계 '); await view.type('인수자', '받는 사람')
  refuse = { status: 500 }
  await view.press('저장'); await view.press('저장')
  await view.type('주의사항', '배포는 화요일')
  refuse = null
  await view.press('저장')
  const [first, again, changed] = posts()
  assert.ok(first.key)
  assert.equal(again.key, first.key)
  assert.notEqual(changed.key, first.key)
  assert.deepEqual(first.body, { title: '인수인계', receiver: '받는 사람', author: '별명', from: '2026-12-01', to: '2026-12-04', items: [{ projectId: 'p2', name: '이름 없는 프로젝트', md: 1.75, tasks: '회의' }, { projectId: 'p1', name: '타임바', md: 1.25, tasks: '화면 개발, QA' }] })
  assert.equal(changed.body.cautions, '배포는 화요일')
  assert.equal(view.out.saved.length, 1)
  view.app.unmount()
})

test('앞서 저장한 문서가 지워져 재전송이 404면 다음 저장은 새 키다', async () => {
  const view = await dialog()
  await view.type('문서 제목', '인수인계'); await view.type('인수자', '받는 사람')
  refuse = { status: 404 }
  await view.press('저장')
  refuse = null
  await view.press('저장')
  const [gone, next] = posts()
  assert.notEqual(next.key, gone.key)
  assert.deepEqual(next.body, gone.body)
  assert.equal(view.out.saved.length, 1)
  view.app.unmount()
})

test('프로젝트 목록을 읽지 못하면 알리고 다시 읽을 수 있다', async () => {
  const view = await draw(PANEL), { wbsStore } = await load('store/wbs.js')
  assert.equal(view.find('pending')[0].store, wbsStore)
  view.app.unmount()
})

test('저장에 실패하면 창과 입력이 남고 role=alert로 알린다', async () => {
  const view = await dialog()
  await view.type('문서 제목', '인수인계'); await view.type('인수자', '받는 사람')
  refuse = { status: 500 }
  await view.press('저장')
  assert.match(view.find('p').find((el) => el.role === 'alert').text, /저장하지 못했어요/)
  assert.deepEqual([view.out.saved.length, view.out.closed, view.find('modal')[0].dirty, view.find('modal')[0].locked], [0, 0, true, false])
  assert.equal(view.find('input')[0].value, '인수인계')
  view.app.unmount()
})

test('100건이면 서버가 준 안내를 보인다', async () => {
  const view = await dialog()
  await view.type('문서 제목', '인수인계'); await view.type('인수자', '받는 사람')
  refuse = { status: 409, message: '문서는 100건까지 저장해요. 지난 문서를 지워 주세요.' }
  await view.press('저장')
  assert.equal(view.find('p').find((el) => el.role === 'alert').text, refuse.message)
  view.app.unmount()
})

test('비밀번호로 보이는 줄이 있으면 저장 전에 수를 알리고 묻는다. 취소하면 보내지 않는다', async () => {
  const view = await dialog()
  await view.type('문서 제목', '인수인계'); await view.type('인수자', '받는 사람'); await view.type('관련 담당자', 'API 문의 - 민준 (minjun@timebar.kr)\n관리자 비밀번호: test-Pass-1234')
  await view.press('저장')
  assert.match(confirmState.opts.description, /비밀번호로 보이는 줄이 1개 있어요/)
  confirmState.resolve(false); await settle()
  assert.deepEqual([posts().length, view.out.saved.length], [0, 0])
  await view.press('저장')
  confirmState.resolve(true); await settle()
  assert.equal(posts().length, 1)
  assert.match(posts()[0].body.contacts, /test-Pass-1234/)
  view.app.unmount()
})

test('작성자는 세션 별명, 작성일은 계정의 오늘이다', async () => {
  const view = await dialog()
  await view.type('문서 제목', '인수인계'); await view.type('인수자', '서연')
  assert.match(view.text(), /기간 2026-12-01 ~ 2026-12-04 · 인계자 별명 → 인수자 서연 · 작성일 2026-12-29/)
  view.app.unmount()
  // 저장한 문서는 만든 순간이 계정 시간대에서 며칠인지로 보인다(UTC로는 전날이다)
  docs = [saved(1)]
  const panel = await draw(PANEL)
  assert.match(panel.text(), /작성일 2026-12-29/)
  panel.app.unmount()
  const source = [VIEW, PANEL, DIALOG].map(read).join('')
  assert.doesNotMatch(source, /지수|2026-0|toISOString/)
})

test('접근 기록에 제목·인수자가 없고, 저장과 내보내기를 따로 적는다', async () => {
  docs = [{ ...saved(1), cautions: '<img src=x>' }]
  const view = await draw(PANEL)
  await view.press('인수인계 문서 생성')
  const made = view.find('dialog')[0]
  assert.ok(made)
  await made.on.saved({ ...saved(2), title: '새 문서' }); await settle()
  assert.equal(view.find('dialog').length, 0)
  assert.match(view.text(), /인수인계 문서를 저장했어요\./)
  assert.deepEqual(workPrivacy.accessLog.map((entry) => entry.what), ['인수인계 문서 생성'])
  const kept = globalThis.window
  const written = []
  globalThis.window = { ...kept, open: () => ({ document: { write: (html) => written.push(html), close() {} }, focus() {}, print() {} }) }
  try { await view.press('문서 1 PDF') } finally { globalThis.window = kept }
  assert.match(written[0], /<h1>문서 1<\/h1>/)
  // 적은 글은 태그가 아니라 글자로 나간다
  assert.match(written[0], /&lt;img src=x&gt;/)
  assert.doesNotMatch(written[0], /<img/)
  assert.deepEqual(workPrivacy.accessLog.map((entry) => entry.what), ['인수인계 문서 내보내기', '인수인계 문서 생성'])
  assert.doesNotMatch(JSON.stringify(workPrivacy.accessLog), /문서 1|새 문서|받는 사람/)
  view.app.unmount()
})

test('기간을 바꾸면 그 기간으로 다시 계산해 모두 선택하고, 늦은 응답은 버린다', async () => {
  const view = await dialog(), { period } = view.find('picker')[0]
  assert.equal(view.picked(), 2)
  assert.equal(view.find('modal')[0].dirty, false)
  let release
  hold = (path, query) => (query.get('to') === '2026-12-03' ? new Promise((resolve) => { release = resolve }) : undefined)
  const late = period.setRange('2026-12-03', '2026-12-03'); await settle()
  await period.setRange('2026-12-01', '2026-12-01'); await settle()
  release(); await late; await settle()
  assert.equal(view.picked(), 1)
  assert.deepEqual(period.summary.projects.map((project) => project.projectId), ['p1'])
  assert.equal(localStorage.getItem(RANGE_KEY), null)
  await period.setRange('2026-12-01', '2026-12-04'); await settle()
  assert.equal(view.find('modal')[0].dirty, false, '처음 기간으로 돌아오면 작성한 것이 없다')
  view.app.unmount()
})

/** 포커스를 옮기는 화면은 문서가 있어야 한다 */
async function withDocument(run) {
  const kept = globalThis.document
  globalThis.document = { body: {}, activeElement: null }
  try { await run() } finally { globalThis.document = kept }
}
test('지운 뒤 목록을 다시 읽고 포커스를 목록 제목으로 옮긴다', async () => {
  docs = [saved(1), saved(2)]
  await withDocument(async () => {
    const view = await draw(PANEL)
    await view.press('문서 1 삭제')
    assert.match(confirmState.opts.description, /문서 1[\s\S]*계정에서 지워져/)
    confirmState.resolve(false); await settle()
    assert.equal(calls.filter((call) => call.method === 'DELETE').length, 0)
    await view.press('문서 1 삭제')
    calls.length = 0
    confirmState.resolve(true); await settle()
    assert.deepEqual(calls.map((call) => [call.method, call.path]), [['DELETE', '/api/work/handovers/h1'], ['GET', '/api/work/handovers']])
    assert.doesNotMatch(view.text(), /문서 1/)
    assert.equal(document.activeElement?.tag, 'h3')
    view.app.unmount()
  })
})

test('더 보기는 20건씩 100건까지 늘린다', async () => {
  docs = Array.from({ length: 100 }, (_, i) => saved(i + 1))
  await withDocument(async () => {
    const view = await draw(PANEL), sizes = () => calls.filter((call) => call.path === '/api/work/handovers').map((call) => call.query)
    for (let i = 0; i < 4; i++) await view.press('더 보기')
    assert.deepEqual(sizes(), [20, 40, 60, 80, 100].map((size) => ({ page: '0', size: String(size) })))
    assert.equal(view.button('더 보기'), undefined)
    assert.match(view.text(), /인수인계 문서100건/)
    assert.equal(document.activeElement?.tag, 'h3', '사라진 단추에 있던 포커스는 목록 제목으로 간다')
    view.app.unmount()
  })
})
