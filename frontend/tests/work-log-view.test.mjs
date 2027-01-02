// 업무일지 화면(/work/log, 설계 5-1·11-1·11-2): 로그아웃 요청 없음, 계정·날짜가 바뀐 뒤의 늦은 응답, 409에서 입력 유지, 비밀번호 줄 확인, 이전 내용 되돌리기, 휴가 저장, 기능별 MD 칸을 검사한다.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { effectScope, h, ref } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { createLogEditor, dayMark, toDraft, toLog } from '../src/components/worklog/logEditor.mjs'
import { drawn, load, mount, render, startSsr, stopSsr } from './helpers/ssr.mjs'
import { EN } from '../src/features/i18n/dictionary.mjs'

before(startSsr)
after(stopSsr)

const TODAY = '2026-12-17'
const settle = async () => { for (let i = 0; i < 4; i++) await new Promise((resolve) => setImmediate(resolve)) }
const fail = (status, message = '실패') => Object.assign(new Error(message), { status })
const item = (over = {}) => ({ id: 'i1', projectId: 'p1', projectName: 'A프로젝트', sub: '예약', title: '목록 화면 구현', details: ['검색 조건 반영'], status: 'done', excluded: false, ...over })
const record = (over = {}) => ({ id: over.date ?? TODAY, date: TODAY, version: 1, createdAt: 't', updatedAt: 't', items: [item()], shares: [], ...over })

/** 업무일지 서버처럼 날짜마다 한 건, version이 다르면 409다. hold(이름)는 그 응답을 붙잡는다. */
function setup({ logs = [], leaves = [], holidays = [], history = [], user = 'me', answer = true, today = TODAY, first, dismiss = () => {}, lost } = {}) {
  const db = new Map(logs.map((log) => [log.date, log])), calls = [], asked = [], leaveBodies = [], gates = {}, fails = {}
  const step = async (name, ...args) => { calls.push([name, ...args]); await gates[name]; if (fails[name]) throw fails[name] }
  const client = {
    async days(from, to) {
      const seen = [...db.values()].filter((log) => log.date >= from && log.date <= to).map((log) => structuredClone(log))
      await step('days', from, to)
      return { logs: seen, leaves: [...leaves], holidays, holidayYears: [2026, 2027] }
    },
    async saveLog(date, body) {
      const { version, ...sent } = JSON.parse(JSON.stringify(body))
      await step('saveLog', date, { ...sent, ...(version == null ? {} : { version }) })
      const old = db.get(date)
      if (old && old.version !== version) throw fail(409)
      const row = { ...sent, id: date, version: (old?.version ?? 0) + 1, createdAt: 't', updatedAt: 't' }
      db.set(date, row)
      return structuredClone(row)
    },
    async removeLog(date, version) { await step('removeLog', date, version); if (db.get(date)?.version !== version) throw fail(409); db.delete(date) },
    async history(date) { await step('history', date); return structuredClone(history) },
    async clearHistory(date) { await step('clearHistory', date) },
  }
  const owner = ref(user), projects = ref([{ id: 'p1', title: 'A프로젝트' }, { id: 'p2', title: 'B프로젝트' }]), created = []
  const replies = Array.isArray(answer) ? [...answer] : null
  const scope = effectScope()
  let ids = 0
  const editor = scope.run(() => createLogEditor({
    client, owner: () => owner.value, today: () => today, first: () => first, settled: async () => {}, projects: () => projects.value, newId: () => 'n' + ++ids, dismiss, lost,
    confirm: async (opts) => { asked.push(opts); return replies ? replies.shift() : answer },
    createLeave: async (fields) => { await step('createLeave'); leaveBodies.push(fields); leaves.push({ id: 'l' + leaveBodies.length, ...fields }) },
    createProject: async (title) => { await step('createProject', title); const row = { id: 'p' + (3 + created.length), title }; created.push(row); projects.value = [...projects.value, row]; return row },
  }))
  return {
    editor, db, calls, asked, leaveBodies, fails, owner, projects, created, scope,
    sent: (name) => calls.filter(([key]) => key === name),
    hold(name) { let open; gates[name] = new Promise((resolve) => { open = resolve }); return () => { delete gates[name]; open() } },
  }
}
async function opened(options) { const t = setup(options); await settle(); return t }

test('로그아웃이면 아무것도 요청하지 않고 로그인 안내를 보인다', async () => {
  const t = await opened({ user: null })
  assert.equal(t.editor.status, 'login')
  assert.deepEqual(t.calls, [])
  const html = await render('views/work/WorkLogView.vue')
  assert.match(html, /data-state="login"/)
  assert.match(html, /href="\/auth\/login"/)
  assert.doesNotMatch(html, /<textarea|worklog-cell/)
})

test('주소에 날짜가 있으면 그 날을, 없거나 날짜가 아니면 오늘을 연다(업무 리포트 점검에서 온다)', async () => {
  for (const [first, date, from] of [['2026-10-15', '2026-10-15', '2026-09-28'], ['2026-13-45', TODAY, '2026-11-30'], [['2026-10-15'], TODAY, '2026-11-30'], [undefined, TODAY, '2026-11-30']]) {
    const t = await opened({ first })
    assert.equal(t.editor.date, date)
    assert.equal(t.sent('days')[0][1], from)
  }
  assert.match(readFileSync(new URL('../src/views/work/WorkLogView.vue', import.meta.url), 'utf8'), /first: \(\) => route\.query\.date/)
})

test('로그인하면 그 달의 달력 범위(월요일~일요일)를 읽고 오늘 기록을 연다', async () => {
  const t = await opened({ logs: [record()] })
  assert.deepEqual(t.calls, [['days', '2026-11-30', '2027-01-03']])
  assert.equal(t.editor.date, TODAY)
  assert.equal(t.editor.draft.items[0].title, '목록 화면 구현')
  assert.equal(t.editor.dirty, false)
  assert.deepEqual([t.editor.day.state, t.editor.day.shares], ['ok', [{ projectId: 'p1', md: 1 }]])
})

test('적던 글이 있는 채로 로그인이 끝나거나 계정이 바뀌면 사라졌다고 알린다. 적던 글이 없으면 알리지 않는다', async () => {
  for (const next of [null, 'other']) {
    let told = 0
    const t = await opened({ logs: [record()], lost: () => { told++ } })
    t.owner.value = next
    assert.equal(told, 0, '저장한 그대로면 잃은 것이 없다')
    t.owner.value = 'me'
    await settle()
    t.editor.draft.items[0].title = '적던 글'
    t.owner.value = next
    assert.equal(told, 1)
    assert.deepEqual(t.editor.draft.items, [], '내용은 남기지 않는다')
  }
  assert.match(readFileSync(new URL('../src/views/work/WorkLogView.vue', import.meta.url), 'utf8'), /lost: \(\) => \{ sessionNotice\.lostDraft = true \}/)
})

test('계정이 바뀌면 앞 계정의 내용을 바로 비우고, 앞 계정·앞 달의 늦은 응답은 버린다', async () => {
  const t = setup({ logs: [record()] })
  const release = t.hold('days')
  await settle()
  t.owner.value = null
  assert.equal(t.editor.status, 'login')
  release()
  await settle()
  assert.deepEqual([t.editor.draft.items, t.editor.cells], [[], []])

  t.owner.value = 'me'
  await settle()
  t.editor.draft.items[0].title = '앞 계정이 적던 글'
  t.db.clear()
  t.owner.value = 'other'
  assert.deepEqual(t.editor.draft.items, [])
  await settle()
  assert.equal(t.editor.status, 'ready')
  assert.equal(t.editor.dirty, false)

  const late = t.hold('days')
  void t.editor.moveMonth(1)
  await settle()
  void t.editor.moveMonth(1)
  await settle()
  late()
  await settle()
  assert.deepEqual([t.editor.month, t.editor.date], ['2027-02', '2027-02-01'])
  t.scope.stop()
})

test('저장 중에 계정이 바뀌면 그 결과를 새 계정 화면에 알리거나 넣지 않는다', async () => {
  const t = await opened({ logs: [record()] })
  t.editor.draft.items[0].title = '고친 제목'
  const release = t.hold('saveLog')
  const saving = t.editor.save()
  await settle()
  t.db.clear()
  t.owner.value = 'other'
  release()
  await saving
  await settle()
  assert.equal(t.editor.saving.state.status, 'idle')
  assert.deepEqual(t.editor.draft.items, [])
})

test('저장은 읽은 version과 서버가 아는 필드만 보내고, 그 사이 더 적은 글을 지우지 않는다', async () => {
  const t = await opened({ logs: [record()] })
  const row = t.editor.draft.items[0]
  Object.assign(row, { title: ' 고친 제목 ', detail: '첫 줄\n\n둘째 줄  \n', excluded: true, status: 'doing' })
  t.editor.draft.startTime = '09:00'
  const release = t.hold('saveLog')
  const saving = t.editor.save()
  await settle()
  t.editor.draft.items[0].detail += '셋째 줄'
  release()
  assert.equal(await saving, 'saved')
  const [, date, body] = t.sent('saveLog')[0]
  assert.equal(date, TODAY)
  assert.deepEqual(body, { date: TODAY, startTime: '09:00', version: 1, shares: [], items: [{ id: 'i1', projectId: 'p1', projectName: 'A프로젝트', sub: '예약', title: '고친 제목', details: ['첫 줄', '둘째 줄'], status: 'doing', excluded: true }] })
  assert.match(t.editor.draft.items[0].detail, /셋째 줄$/)
  assert.equal(t.editor.dirty, true)
  assert.equal(await t.editor.save(), 'saved')
  assert.equal(t.sent('saveLog')[1][2].version, 2)
  assert.equal(t.editor.dirty, false)
  assert.equal(t.editor.saving.state.status, 'saved')
})

test('프로젝트·제목이 비었거나 MD가 범위를 벗어나면 보내지 않고 칸마다 알린다', async () => {
  const t = await opened()
  t.editor.addItem()
  assert.deepEqual(t.editor.errors, {}, '저장을 누르기 전에는 오류를 보이지 않는다')
  assert.equal(await t.editor.save(), 'invalid')
  assert.deepEqual(Object.keys(t.editor.errors), ['n1:project', 'n1:title'])
  Object.assign(t.editor.draft.items[0], { projectId: 'p1', title: '작업', status: 'done', detail: Array(51).fill('줄').join('\n') })
  t.editor.draft.split = true
  t.editor.draft.shares.p1 = 1.2
  assert.deepEqual(Object.keys(t.editor.errors), ['n1:detail', 'share:p1'])
  assert.equal(await t.editor.save(), 'invalid')
  assert.equal(t.sent('saveLog').length, 0)
  Object.assign(t.editor.draft.items[0], { detail: '' })
  for (const md of [0, 0.333, -1]) { t.editor.draft.shares.p1 = md; assert.ok(t.editor.errors['share:p1'], String(md)) }
  t.editor.draft.shares.p1 = 0.29
  assert.equal(await t.editor.save(), 'saved')
  assert.deepEqual(t.sent('saveLog')[0][2].shares, [{ projectId: 'p1', md: 0.29 }])
})

test('409면 적던 값을 두고 최신 내용과 비교하며, 고른 쪽만 저장한다', async () => {
  const conflicted = async () => {
    const t = await opened({ logs: [record()] })
    t.db.set(TODAY, record({ version: 2, items: [item({ title: '다른 창의 제목' })] }))
    t.editor.draft.items[0].title = '내 제목'
    assert.equal(await t.editor.save(), 'failed')
    return t
  }
  const mine = await conflicted()
  assert.equal(mine.editor.draft.items[0].title, '내 제목')
  const rows = mine.editor.compareRows
  assert.match(rows.find((row) => row.label === '작업').mine, /내 제목/)
  assert.match(rows.find((row) => row.label === '작업').latest, /다른 창의 제목/)
  assert.equal(await mine.editor.save(), 'busy', '고르기 전에는 보내지 않는다')
  assert.equal(await mine.editor.keepMine(), 'saved')
  assert.equal(mine.db.get(TODAY).items[0].title, '내 제목')
  assert.equal(mine.sent('saveLog').at(-1)[2].version, 2)

  const theirs = await conflicted()
  theirs.editor.useLatest()
  assert.equal(theirs.editor.draft.items[0].title, '다른 창의 제목')
  assert.deepEqual([theirs.editor.dirty, theirs.editor.conflict, theirs.sent('saveLog').length], [false, null, 1])
})

test('409 뒤 최신 내용을 못 읽으면 덮어쓰지 않고 알리며, 지워진 기록이면 새로 만들 수 있다', async () => {
  const t = await opened({ logs: [record()] })
  t.db.set(TODAY, record({ version: 2 }))
  t.editor.draft.items[0].title = '내 제목'
  t.fails.days = fail(500)
  assert.equal(await t.editor.save(), 'failed')
  assert.equal(t.editor.conflict, null)
  assert.match(t.editor.saving.state.message, /최신 내용을 불러오지 못했으니/)
  delete t.fails.days
  t.db.clear()
  t.fails.saveLog = fail(409)
  assert.equal(await t.editor.save(), 'failed')
  assert.match(t.editor.saving.state.message, /삭제되어/)
  delete t.fails.saveLog
  assert.equal(await t.editor.save(), 'saved')
  assert.equal('version' in t.sent('saveLog').at(-1)[2], false)
  assert.equal(t.db.get(TODAY).items[0].title, '내 제목')
})

test('비밀번호로 보이는 줄은 저장 전에 그 줄과 이력에 남는 사실을 보이고, 취소하면 보내지 않는다', async () => {
  const t = await opened({ answer: [false, true], logs: [record()] })
  t.editor.draft.items[0].detail = '검색 조건 반영\n비밀번호: abc123!'
  assert.equal(await t.editor.save(), 'cancelled')
  assert.equal(t.sent('saveLog').length, 0)
  assert.match(t.asked[0].description, /비밀번호: abc123!/)
  assert.match(t.asked[0].description, /이전 내용/)
  assert.match(t.editor.draft.items[0].detail, /abc123!/)
  assert.equal(await t.editor.save(), 'saved')
  assert.equal(t.sent('saveLog').length, 1)
})

test('비밀번호 줄 확인이 열린 채 계정이 바뀌면 그 창을 닫고 보내지 않는다. 다른 화면의 확인은 닫지 않는다', async () => {
  let close, dismissed = 0
  const t = await opened({ logs: [record()], answer: new Promise((resolve) => { close = resolve }), dismiss: () => { dismissed++; close(false) } })
  t.editor.draft.items[0].detail = '비밀번호: abc123!'
  const saving = t.editor.save()
  await settle()
  t.owner.value = 'other'
  assert.equal(dismissed, 1)
  assert.equal(await saving, 'cancelled')
  assert.equal(t.sent('saveLog').length, 0)
  t.owner.value = null
  assert.equal(dismissed, 1)
})

test('고친 것이 있으면 날짜를 옮기거나 떠나기 전에 묻고, 없으면 묻지 않는다', async () => {
  const t = await opened({ logs: [record()], answer: [false, true] })
  assert.equal(await t.editor.mayLeave(), true)
  assert.equal(t.asked.length, 0)
  t.editor.draft.items[0].title = '고친 제목'
  await t.editor.go('2026-12-16')
  assert.deepEqual([t.editor.date, t.editor.draft.items[0].title], [TODAY, '고친 제목'])
  await t.editor.go('2026-12-16')
  assert.deepEqual([t.editor.date, t.editor.draft.items.length, t.sent('days').length], ['2026-12-16', 0, 1])
  assert.match(t.asked[0].title, /버릴까요/)
})

test('저장 중에 날짜를 옮기면 저장이 끝난 뒤 옮기고 버릴지 묻지 않는다', async () => {
  const t = await opened({ logs: [record()] })
  t.editor.draft.items[0].title = '고친 제목'
  const release = t.hold('saveLog')
  void t.editor.save()
  await settle()
  const moving = t.editor.go('2026-12-16')
  await settle()
  assert.equal(t.editor.date, TODAY)
  release()
  await moving
  assert.deepEqual([t.editor.date, t.asked.length, t.db.get(TODAY).items[0].title], ['2026-12-16', 0, '고친 제목'])
})

test('이전 내용: 보고 되돌리면 지금 version으로 새로 저장하고, 비밀번호 확인을 똑같이 거친다', async () => {
  const history = [{ savedAt: '2026-12-17T09:00:00Z', log: { date: TODAY, version: 1, items: [item({ title: '예전 제목', details: ['비번 abc123!'] })], shares: [{ projectId: 'p1', md: 0.5 }] } }]
  const t = await opened({ logs: [record({ version: 4 })], history, answer: [false, true] })
  await t.editor.openHistory()
  assert.equal(t.editor.history.rows.length, 1)
  assert.equal(await t.editor.restore(t.editor.history.rows[0].log), 'cancelled')
  assert.equal(t.sent('saveLog').length, 0)
  assert.equal(t.editor.draft.items[0].title, '목록 화면 구현', '취소하면 보던 내용으로 돌아온다')
  assert.equal(await t.editor.restore(t.editor.history.rows[0].log), 'saved')
  const body = t.sent('saveLog')[0][2]
  assert.deepEqual([body.version, body.items[0].title, body.shares], [4, '예전 제목', [{ projectId: 'p1', md: 0.5 }]])
  assert.equal(t.editor.history, null)
  assert.equal(t.editor.draft.items[0].title, '예전 제목')
})

test('이전 내용: 적던 글이 있으면 되돌리기 전에 묻고, 이력 지우기는 확인한 뒤 그 날 것만 지운다', async () => {
  const history = [{ savedAt: 't', log: { date: TODAY, items: [], shares: [] } }]
  const t = await opened({ logs: [record()], history, answer: [false, false, true] })
  await t.editor.openHistory()
  t.editor.draft.items[0].title = '적던 글'
  assert.equal(await t.editor.restore(t.editor.history.rows[0].log), 'cancelled')
  assert.equal(t.editor.draft.items[0].title, '적던 글')
  await t.editor.clearHistory()
  assert.equal(t.sent('clearHistory').length, 0)
  await t.editor.clearHistory()
  assert.deepEqual(t.sent('clearHistory'), [['clearHistory', TODAY]])
  assert.deepEqual(t.editor.history.rows, [])
  assert.equal(t.asked[2].tone, 'destructive')
})

test('이전 내용을 못 읽으면 빈 목록이 아니라 오류로 알리고, 날짜를 옮긴 뒤의 늦은 이력은 버린다', async () => {
  const t = await opened({ logs: [record()], history: [{ savedAt: 't', log: {} }] })
  t.fails.history = fail(500)
  await t.editor.openHistory()
  assert.equal(t.editor.history.status, 'error')
  delete t.fails.history
  const release = t.hold('history')
  const reading = t.editor.openHistory()
  await settle()
  await t.editor.go('2026-12-16')
  release()
  await reading
  assert.equal(t.editor.history, null)
})

test('업무일지 삭제는 이력도 지워진다고 알리고, 확인하면 version과 함께 지운다', async () => {
  const t = await opened({ logs: [record({ version: 3 })], answer: [false, true] })
  await t.editor.remove()
  assert.equal(t.sent('removeLog').length, 0)
  assert.match(t.asked[0].description, /이전 내용/)
  await t.editor.remove()
  assert.deepEqual(t.sent('removeLog'), [['removeLog', TODAY, 3]])
  assert.deepEqual([t.editor.draft.items, t.editor.base, t.editor.dirty], [[], null, false])
})

test('연차·반차·휴무는 담당 나로 업무 기록에 저장하고 달력을 다시 읽으며 적던 글을 지우지 않는다', async () => {
  const t = await opened({ logs: [record()] })
  t.editor.draft.items[0].title = '적던 글'
  for (const [type, half] of [['연차'], ['반차', '오후'], ['휴무']]) assert.equal(await t.editor.addLeave(type, half), true)
  await settle()
  const at = { startDate: TODAY, endDate: TODAY, owner: '나', status: '예정' }
  assert.deepEqual(t.leaveBodies.map(({ half, ...row }) => row), [
    { type: '연차', title: '연차', ...at, startTime: '09:00', endTime: '18:00', leaveDays: 1 },
    { type: '반차', title: '반차', ...at, startTime: '14:00', endTime: '18:00', leaveDays: 0.5 },
    { type: '휴무', title: '휴무', ...at, startTime: '09:00', endTime: '18:00', leaveDays: 0 },
  ])
  assert.equal(t.leaveBodies[1].half, '오후')
  assert.equal(t.editor.day.kind, 'off')
  assert.equal(t.editor.draft.items[0].title, '적던 글')
  t.fails.createLeave = fail(500)
  assert.equal(await t.editor.addLeave('연차'), false)
  assert.ok(t.editor.leaveError)
})

test('새 프로젝트를 바로 만들어 항목에 넣고, 같은 이름이 있으면 새로 만들지 않는다', async () => {
  const t = await opened()
  t.editor.addItem()
  const id = t.editor.draft.items[0].id
  assert.ok(await t.editor.addProject(id, '  '))
  assert.equal(await t.editor.addProject(id, ' C프로젝트 '), '')
  assert.deepEqual(t.sent('createProject'), [['createProject', 'C프로젝트']])
  assert.deepEqual([t.editor.draft.items[0].projectId, t.editor.draft.items[0].projectName], ['p3', 'C프로젝트'])
  assert.equal(await t.editor.addProject(id, 'a프로젝트'), '')
  assert.equal(t.created.length, 1)
  assert.equal(t.editor.draft.items[0].projectId, 'p1')
  t.fails.createProject = fail(undefined)
  assert.match(await t.editor.addProject(id, 'D프로젝트'), /저장하지 못했어요/)
  assert.equal(t.editor.draft.items[0].projectId, 'p1')
})

test('WBS에서 지운 프로젝트의 항목도 저장된 이름으로 그대로 다시 저장한다', async () => {
  const t = await opened({ logs: [record({ items: [item({ projectId: 'gone', projectName: '지난 프로젝트' })] })] })
  t.editor.draft.items[0].title = '고친 제목'
  assert.equal(await t.editor.save(), 'saved')
  const [saved] = t.sent('saveLog')[0][2].items
  assert.deepEqual([saved.projectId, saved.projectName], ['gone', '지난 프로젝트'])
})

test('기능별 MD 칸은 그 프로젝트의 하위 구분이 두 가지 이상일 때만 나오고, 그때만 저장한다', async () => {
  const rows = [item(), item({ id: 'i2', sub: ' 예약 ' }), item({ id: 'i3', projectId: 'p2', projectName: 'B프로젝트', sub: '결제' })]
  const t = await opened({ logs: [record({ items: rows })] })
  assert.deepEqual(t.editor.featureProjects, [])
  t.editor.draft.items[1].sub = ''
  assert.deepEqual(t.editor.featureProjects.map((project) => [project.projectId, project.subs.map((sub) => sub.sub)]), [['p1', ['예약', '']]])
  t.editor.setFeature('p1', '예약', 0.6)
  t.editor.setFeature('p1', '', 0.4)
  await t.editor.save()
  assert.deepEqual(t.sent('saveLog')[0][2].features, [{ projectId: 'p1', sub: '예약', md: 0.6 }, { projectId: 'p1', sub: '', md: 0.4 }])
  t.editor.draft.items[1].status = 'planned'
  assert.deepEqual(t.editor.featureProjects, [], '예정 항목은 공수로 세지 않는다')
  await t.editor.save()
  assert.equal('features' in t.sent('saveLog')[1][2], false)
})

test('초안과 저장 본문을 오가도 값이 그대로다', () => {
  const log = { date: TODAY, startTime: '09:00', endTime: '18:00', items: [item(), item({ id: 'i2', projectId: 'p2', projectName: 'B프로젝트', sub: '', details: [] })], shares: [{ projectId: 'p1', md: 0.6 }, { projectId: 'p2', md: 0.4 }] }
  assert.deepEqual(toLog(toDraft(log, TODAY)), log)
})

test('하루 상태는 색이 아니라 글자와 모양으로 구분한다', async () => {
  const day = (over) => ({ kind: 'work', state: 'ok', mismatch: false, ...over })
  const mark = (over, log = { items: [item()] }) => { const { shape, text } = dayMark(day(over), log); return [shape, text] }
  assert.deepEqual(mark({}), ['done', '기록'])
  assert.deepEqual(mark({ state: 'unknown' }, null), ['empty', '비어 있음'])
  assert.deepEqual(mark({ state: 'needsSplit' }), ['check', '나누기 필요'])
  assert.deepEqual(mark({ mismatch: true }), ['check', '공수 확인'])
  assert.deepEqual(mark({ kind: 'weekend', state: 'none' }, null), ['', ''])
  assert.deepEqual(mark({ state: 'remaining' }, null), ['', ''])
  assert.equal(dayMark(day({ kind: 'leave', state: 'none' })).rest, '연차')
  assert.equal(dayMark(day({ kind: 'half', state: 'unknown' })).rest, '반차')
  assert.equal(dayMark(day({ kind: 'off', state: 'none' })).rest, '휴무')
  assert.equal(dayMark(day({ kind: 'holiday', state: 'none' }), undefined, '성탄절').rest, '성탄절')

  const t = await opened({ logs: [record({ date: '2026-12-16' })], holidays: [{ date: '2026-12-25', name: '성탄절' }] })
  const html = await render('components/worklog/WorkLogCalendar.vue', { log: t.editor })
  const cell = (date) => html.match(new RegExp(`<button[^>]*data-date="${date}"[\\s\\S]*?</button>`))[0]
  assert.match(cell('2026-12-16'), /aria-label="[^"]*기록"/)
  assert.match(cell('2026-12-16'), /data-shape="done"/)
  assert.match(cell('2026-12-15'), />비어 있음</)
  assert.match(cell('2026-12-25'), /성탄절/)
  assert.match(cell(TODAY), /aria-pressed="true"/)
  assert.match(cell(TODAY), /tabindex="0"/)
  assert.equal((html.match(/tabindex="0"/g) ?? []).length, 1, '달력은 한 번만 Tab으로 들어가고 화살표로 옮긴다')
})

test('하루 편집은 칸마다 이름이 있고 공수·상태를 글자로 보인다', async () => {
  const t = await opened({ logs: [record({ items: [item(), item({ id: 'i2', projectId: 'gone', projectName: '지난 프로젝트' })] })] })
  const show = () => render('components/worklog/WorkLogDay.vue', { log: t.editor, projects: t.projects.value })
  let html = await show()
  for (const text of ['출근', '퇴근', '프로젝트', '하위 구분', '제목', '상태', '보고에서 빼기', '이전 내용', '지난 프로젝트', '직접 나누기', '업무일지 지우기']) assert.ok(html.includes(text), text)
  assert.match(html, /직접 나눠/, '프로젝트가 둘이면 나누기가 필요하다고 글자로 알린다')
  t.editor.draft.items.splice(1, 1)
  html = await show()
  assert.match(html, /공수: 자동 \(A프로젝트 1\)/)
  assert.doesNotMatch(html, /기능별 공수/)
  t.editor.addItem()
  await t.editor.save()
  html = await show()
  assert.match(html, /aria-invalid="true"/)
  assert.match(html, /제목을 적어 주세요/)
})

test('공휴일 자료가 없는 해는 달력에 알린다', async () => {
  const t = await opened({ today: '2028-01-05' })
  assert.deepEqual(t.editor.missingYears, [2027, 2028].filter((year) => year === 2028))
  assert.match(await render('components/worklog/WorkLogCalendar.vue', { log: t.editor }), /2028년 공휴일 자료가 없어요/)
})

test('달력을 처음 못 읽으면 오류로 알리고 다시 시도하면 연다. 다시 읽기만 실패하면 적던 화면을 지우지 않는다', async () => {
  const t = setup({ logs: [record()] })
  t.fails.days = fail(500)
  await settle()
  assert.equal(t.editor.status, 'error')
  assert.equal(await t.editor.save(), 'busy')
  delete t.fails.days
  await t.editor.load()
  assert.deepEqual([t.editor.status, t.editor.draft.items.length], ['ready', 1])
  t.fails.days = fail(500)
  await t.editor.load()
  assert.deepEqual([t.editor.status, t.editor.stale, t.editor.draft.items.length], ['ready', true, 1])
})

test('화면은 떠나기 확인과 실제 저장 경로를 잇고, 금지한 코드를 쓰지 않는다', async () => {
  const src = new URL('../src/', import.meta.url), read = (file) => readFileSync(new URL(file, src), 'utf8')
  const view = read('views/work/WorkLogView.vue')
  assert.match(view, /onBeforeRouteLeave\(async \(\) => \{\s+const leaving = await log\.mayLeave\(\)[\s\S]*?return leaving\s+\}\)/)
  assert.match(view, /beforeunload/)
  assert.match(view, /createLeave: \(fields\) => workRecordStore\.create\(fields\)/)
  assert.match(view, /wbsStore\.create\(/)
  assert.match(view, /dismiss: \(\) => confirmState\.resolve\?\.\(false\)/)
  const files = ['views/work/WorkLogView.vue', ...readdirSync(new URL('components/worklog/', src)).map((file) => 'components/worklog/' + file)]
  for (const file of files) {
    const text = read(file)
    assert.doesNotMatch(text, /\sstyle="|:style="|#[0-9a-fA-F]{3,8}\b(?=[;" ])|\.at\(|structuredClone|randomUUID|findLast|\.toSorted|\.toReversed|Object\.groupBy|showModal|\binset:|<TbModal/, file)
    assert.match(text.split('\n').slice(0, 3).join('\n'), /[가-힣]/, `${file} 한국어 설명`)
  }
})

test('worklog delete with unsaved input: 저장하지 않은 입력이 있으면 삭제 확인 창이 그것도 사라진다고 말한다', async () => {
  const t = await opened({ logs: [record()], answer: false })
  await t.editor.remove()
  assert.doesNotMatch(t.asked[0].description, /저장하지 않은 입력/)
  t.editor.draft.items[0].title = '내 제목'
  await t.editor.remove()
  assert.match(t.asked[1].description, /이전 내용.*저장하지 않은 입력도 함께 사라져요\./)
  assert.equal(t.sent('removeLog').length, 0)
})

/** 적던 글이 있는 채로, 다른 곳에서 먼저 고친 일지를 지워 막힌 상태. */
async function blockedDelete() {
  const t = await opened({ logs: [record()] })
  t.editor.draft.items[0].title = '내 제목'
  t.db.set(TODAY, record({ version: 2, items: [item({ title: '남의 제목' })] }))
  assert.equal(await t.editor.remove(), false)
  return t
}
const removed = (t) => t.sent('removeLog').map(([, , version]) => version)
const work = (editor) => editor.compareRows.find((row) => row.label === '작업')

test('업무일지 삭제 409: 적던 글은 두고 최신 내용을 비교로 보이며, 다시 지우면 거기 보인 version을 보낸다', async () => {
  const t = await blockedDelete()
  assert.match(work(t.editor).latest, /남의 제목/)
  assert.deepEqual([t.editor.draft.items[0].title, t.editor.base.version, t.db.has(TODAY)], ['내 제목', 1, true])
  assert.match(t.editor.removeError, /지우지 않았어요/)
  assert.equal(await t.editor.save(), 'busy', '고르기 전에는 저장하지 않는다')
  t.db.set(TODAY, record({ version: 3, items: [item({ title: '또 남의 제목' })] }))
  assert.equal(await t.editor.remove(), false)
  assert.match(work(t.editor).latest, /또 남의 제목/)
  assert.equal(await t.editor.remove(), true)
  assert.deepEqual(removed(t), [1, 2, 3])
  assert.deepEqual([t.editor.conflict, t.editor.base, t.editor.draft.items, t.editor.removeError, t.db.has(TODAY)], [null, null, [], '', false])
})

test('업무일지 삭제 409 뒤 "내 내용으로 다시 저장"은 내 글을 저장하고 지우지 않는다. "서버 내용 쓰기" 뒤의 삭제는 그 version이다', async () => {
  const mine = await blockedDelete()
  assert.equal(await mine.editor.keepMine(), 'saved')
  assert.deepEqual([mine.db.get(TODAY).items[0].title, mine.sent('saveLog').map(([, , body]) => body.version), removed(mine), mine.editor.removeError], ['내 제목', [2], [1], ''])

  const theirs = await blockedDelete()
  theirs.editor.useLatest()
  assert.deepEqual([theirs.editor.draft.items[0].title, theirs.editor.dirty, theirs.editor.removeError], ['남의 제목', false, ''])
  assert.equal(await theirs.editor.remove(), true)
  assert.deepEqual(removed(theirs), [1, 2])
})

test('업무일지 삭제 409: 적던 글이 없으면 최신 내용을 채우고 다시 확인받아 지운다', async () => {
  const t = await opened({ logs: [record()] })
  t.db.set(TODAY, record({ version: 2, items: [item({ title: '남의 제목' })] }))
  assert.equal(await t.editor.remove(), false)
  assert.deepEqual([t.editor.draft.items[0].title, t.editor.base.version, t.editor.conflict, removed(t)], ['남의 제목', 2, null, [1]])
  assert.equal(await t.editor.remove(), true)
  assert.deepEqual([t.asked.length, removed(t)], [2, [1, 2]])
})

test('업무일지 삭제 때 이미 지워졌으면 알리고, 적던 글은 남겨 새로 만들 수 있다', async () => {
  for (const status of [404, 409]) {
    const clean = await opened({ logs: [record()] })
    clean.db.clear()
    clean.fails.removeLog = fail(status)
    assert.equal(await clean.editor.remove(), true)
    assert.deepEqual([clean.editor.base, clean.editor.draft.items, clean.editor.dirty, clean.editor.removeError], [null, [], false, '다른 곳에서 이미 지웠어요.'], String(status))

    const typed = await opened({ logs: [record()] })
    typed.editor.draft.items[0].title = '내 제목'
    typed.db.clear()
    typed.fails.removeLog = fail(status)
    assert.equal(await typed.editor.remove(), true)
    assert.deepEqual([typed.editor.base, typed.editor.conflict, typed.editor.draft.items[0].title, typed.editor.dirty], [null, null, '내 제목', true], String(status))
    assert.match(typed.editor.removeError, /저장하면 다시 만들어요/)
    assert.equal(await typed.editor.save(), 'saved')
    assert.deepEqual(['version' in typed.sent('saveLog')[0][2], typed.editor.removeError], [false, ''], String(status))
  }
})

test('업무일지 삭제가 409·404로 막힌 뒤 최신 내용을 못 읽으면 못 읽었다고만 알리고, 화면과 기준을 그대로 둔다', async () => {
  for (const status of [409, 404]) {
    const t = await opened({ logs: [record()] })
    t.editor.draft.items[0].title = '내 제목'
    Object.assign(t.fails, { removeLog: fail(status), days: fail(status) })
    assert.equal(await t.editor.remove(), false)
    assert.equal(t.editor.removeError, '삭제하지 않았어요. 최신 내용을 불러오지 못했으니 다시 시도해 주세요.', String(status))
    assert.deepEqual([t.editor.draft.items[0].title, t.editor.base.version, t.editor.conflict], ['내 제목', 1, null])
  }
})

/** 확인 창을 열어 둔 채로 다른 일이 끝나게 한다. yes()가 '지우기'를 누른다. */
const openConfirm = () => { let yes; const answer = new Promise((resolve) => { yes = () => resolve(true) }); return { answer, yes } }

test('저장 중에는 업무일지를 지우지 않는다. 확인 창 뒤에서 바뀐 version으로 지우거나 내 저장을 다른 곳의 변경이라고 하지 않는다', async () => {
  for (const theirs of [true, false]) {
    const { answer, yes } = openConfirm()
    const t = await opened({ logs: [record()], answer })
    if (theirs) t.db.set(TODAY, record({ version: 2, items: [item({ title: '남의 제목' })] }))
    t.editor.draft.items[0].title = '내 제목'
    const release = t.hold('saveLog')
    const saving = t.editor.save()
    await settle()
    const removing = t.editor.remove()
    release()
    await saving
    yes()
    assert.equal(await removing, false, String(theirs))
    assert.deepEqual([removed(t), t.asked.length, t.db.has(TODAY), t.editor.removeError], [[], 0, true, ''], String(theirs))
  }
})

test('업무일지 삭제가 오가는 중에 다시 눌러도 받지 않는다(보낸 삭제, 막힌 뒤 다시 읽기)', async () => {
  for (const held of ['removeLog', 'days']) {
    const { answer, yes } = openConfirm()
    const t = await opened({ logs: [record()], answer: [true, answer] })
    t.db.set(TODAY, record({ version: 2, items: [item({ title: '남의 제목' })] }))
    const release = t.hold(held)
    const first = t.editor.remove()
    await settle()
    const busy = t.editor.removing
    const second = t.editor.remove()
    release()
    await first
    yes()
    await second
    assert.deepEqual([removed(t), t.asked.length, t.db.has(TODAY)], [[1], 1, true], held)
    assert.deepEqual([busy, t.editor.removing], [true, false], held)
  }
})

test('확인 창이 떠 있는 동안 달력을 다시 읽어 version이 바뀌어도, 창을 연 때의 version만 지운다', async () => {
  const { answer, yes } = openConfirm()
  const t = await opened({ logs: [record()], answer })
  t.db.set(TODAY, record({ version: 2, items: [item({ title: '남의 제목' })] }))
  const removing = t.editor.remove()
  await t.editor.load()
  yes()
  assert.equal(await removing, false)
  assert.deepEqual([removed(t), t.db.has(TODAY), t.editor.draft.items[0].title], [[1], true, '남의 제목'])
})

test('업무일지 지우기 단추는 저장 중에는 까닭과 함께 막고, 지우는 중에는 진행으로 보이며 둘 다 포커스를 남긴다', async () => {
  const button = async (t) => (await render('components/worklog/WorkLogDay.vue', { log: t.editor, projects: t.projects.value }))
    .match(/<button[^>]*>(?:(?!<\/button>)[\s\S])*?(?:업무일지 지우기|지우는 중)[\s\S]*?<\/button>/)[0]
  const t = await opened({ logs: [record()] })
  assert.doesNotMatch(await button(t), /aria-disabled|aria-busy/)
  t.editor.draft.items[0].title = '내 제목'
  let release = t.hold('saveLog')
  const saving = t.editor.save()
  await settle()
  let html = await button(t)
  assert.match(html, /aria-disabled="true"/)
  assert.match(html, /aria-describedby="[^"]+"[\s\S]*저장이 끝나면 지울 수 있어요\./)
  assert.doesNotMatch(html, /\sdisabled(=|\s|>)/, 'disabled 속성은 포커스를 놓는다')
  release()
  await saving
  release = t.hold('removeLog')
  const removing = t.editor.remove()
  await settle()
  html = await button(t)
  assert.match(html, /aria-busy="true"[\s\S]*지우는 중/)
  assert.doesNotMatch(html, /\sdisabled(=|\s|>)/)
  release()
  await removing
  assert.match(readFileSync(new URL('../src/features/i18n/dictionary.mjs', import.meta.url), 'utf8'), /"저장이 끝나면 지울 수 있어요\.": "/)
})

test('지우는 중에는 저장도 "내 내용으로 다시 저장"도 되돌리기도 보내지 않는다. 삭제가 실패하면 적던 글과 비교 화면이 그대로 있고 다시 저장된다', async () => {
  for (const compared of [false, true]) {
    const t = compared ? await blockedDelete() : await opened({ logs: [record()] })
    t.editor.draft.items[0].title = '내 제목'
    const release = t.hold('removeLog'), before = [t.editor.base.version, t.editor.conflict?.version, t.editor.removeError]
    t.fails.removeLog = fail(500)
    const asked = t.asked.length, removing = t.editor.remove()
    await settle()
    assert.deepEqual([await t.editor.save(), await t.editor.restore(record({ items: [item({ title: '옛 제목' })] }))], ['busy', 'cancelled'], String(compared))
    if (compared) { assert.equal(await t.editor.keepMine(), 'busy'); t.editor.useLatest() }
    assert.deepEqual([t.sent('saveLog'), t.asked.length - asked, t.editor.base.version, t.editor.conflict?.version, t.editor.draft.items[0].title], [[], 1, before[0], before[1], '내 제목'], String(compared))
    release()
    assert.equal(await removing, false)
    assert.deepEqual([t.editor.removing, t.editor.draft.items[0].title, t.editor.removeError], [false, '내 제목', '삭제하지 못했어요. 연결을 확인하고 다시 시도해 주세요.'])
    assert.equal(await (compared ? t.editor.keepMine() : t.editor.save()), 'saved', String(compared))
  }
})

test('지우는 중에는 그 날의 입력과 저장 단추를 막고 까닭을 알린다. 지우기 단추는 막는 칸 밖에 있어 포커스를 잃지 않고, 실패하면 다시 풀린다', async () => {
  const t = await blockedDelete()
  t.editor.history = { status: 'ready', rows: [{ savedAt: '2026-10-05T09:00:00', log: record() }], error: '' }
  const html = () => render('components/worklog/WorkLogDay.vue', { log: t.editor, projects: t.projects.value })
  const field = /<fieldset[^>]*class="worklog-fields"[^>]*>/
  const save = (text) => text.match(/<button[^>]*worklog-save[\s\S]*?<\/button>/)[0]
  assert.doesNotMatch((await html()).match(field)[0], /disabled/)
  t.fails.removeLog = fail(500)
  const release = t.hold('removeLog'), removing = t.editor.remove()
  await settle()
  const blocked = await html(), actions = blocked.indexOf('class="worklog-actions"')
  assert.match(blocked.match(field)[0], /\sdisabled/)
  // 입력과 비교 화면은 막는 칸 안에, 지우기·저장 단추는 밖에 있다
  const end = blocked.slice(0, actions).lastIndexOf('</fieldset>')
  assert.ok(blocked.indexOf('conflict-compare') > 0 && blocked.indexOf('conflict-compare') < end && !/<(input|select|textarea)/.test(blocked.slice(end)))
  assert.match(save(blocked), /aria-disabled="true"[\s\S]*지우기가 끝나면 저장할 수 있어요\./)
  assert.doesNotMatch(blocked.slice(end), /\sdisabled(=|\s|>)/, 'disabled 속성은 포커스를 놓는다')
  release()
  await removing
  assert.doesNotMatch((await html()).match(field)[0], /disabled/)
  assert.match(readFileSync(new URL('../src/components/worklog/WorkLogHistory.vue', import.meta.url), 'utf8'), /:disabled="!!log\.conflict \|\| log\.removing"/)
  assert.match(readFileSync(new URL('../src/features/i18n/dictionary.mjs', import.meta.url), 'utf8'), /"지우기가 끝나면 저장할 수 있어요\.": "/)
})

const SLOW = '30초 동안 응답이 없어 서버에 반영됐는지 알 수 없어요. 이미 반영됐는지 확인한 뒤 다시 시도해 주세요.'
const slow = () => Object.assign(fail(504, SLOW), { timeout: true })
const CANNOT = '삭제하지 못했어요. 연결을 확인하고 다시 시도해 주세요.'
const CHANGED = '다른 곳에서 먼저 바꿔서 지우지 않았어요. 새로 불러온 내용을 확인해 주세요.'
const OTHER = '2026-12-16'
// 오늘 칸은 기록이 있으면 'done', 없으면 ''다
const marked = (editor) => editor.cells.find((cell) => cell.date === TODAY).shape

/** 삭제를 보낸 채로 다른 날로 옮긴 상태. release()가 삭제의 답을 돌려준다. */
async function movedAway(options) {
  const t = await opened({ logs: [record()], ...options })
  const release = t.hold('removeLog'), removing = t.editor.remove()
  await settle()
  await t.editor.go(OTHER)
  return { ...t, release, removing }
}

test('지우는 중에 다른 날에 갔다 돌아오면 아직 지우는 중이라 저장을 받지 않고, 지워지면 화면과 달력에서 없어진다', async () => {
  const t = await movedAway()
  assert.equal(t.editor.removing, false, '다른 날은 막지 않는다')
  await t.editor.go(TODAY)
  const again = t.editor.remove()
  await settle()
  assert.deepEqual([t.editor.removing, await t.editor.save(), t.sent('removeLog').length], [true, 'busy', 1])
  t.release()
  assert.deepEqual([await t.removing, await again], [true, false])
  assert.deepEqual([t.editor.removing, t.editor.base, t.editor.draft.items, t.editor.dirty, marked(t.editor), t.sent('saveLog').length], [false, null, [], false, '', 0])
})

test('다른 날을 보는 동안 지워지면 달력에서 빼고, 보던 날의 적던 글은 그대로 둔다', async () => {
  const t = await movedAway()
  t.editor.addItem()
  t.editor.draft.items[0].title = '다른 날의 글'
  t.release()
  assert.equal(await t.removing, false)
  assert.deepEqual([t.editor.date, t.editor.draft.items[0].title, marked(t.editor), t.editor.removeError, t.editor.missed], [OTHER, '다른 날의 글', '', '', null])
  await t.editor.go(TODAY)
  assert.deepEqual([t.editor.base, t.editor.draft.items], [null, []])
})

test('다른 날을 보는 동안 지우지 못하면 날짜와 까닭을 알리고, 그 날에 가면 지우기 단추 아래로 옮긴다', async () => {
  const cases = [
    ['연결 실패', (t) => { t.fails.removeLog = fail(500) }, CANNOT, '목록 화면 구현'],
    ['시간 초과, 남아 있음', (t) => { t.fails.removeLog = slow() }, SLOW, '목록 화면 구현'],
    ['다른 곳에서 먼저 고침', (t) => { t.db.set(TODAY, record({ version: 2, items: [item({ title: '남의 제목' })] })) }, CHANGED, '남의 제목'],
    ['409 뒤 다시 읽기 실패', (t) => { Object.assign(t.fails, { removeLog: fail(409), days: fail(500) }) }, '삭제하지 않았어요. 최신 내용을 불러오지 못했으니 다시 시도해 주세요.', '목록 화면 구현'],
    ['시간 초과 뒤 다시 읽기 실패', (t) => { Object.assign(t.fails, { removeLog: slow(), days: fail(500) }) }, SLOW, '목록 화면 구현'],
  ]
  for (const [name, break_, reason, title] of cases) {
    const t = await movedAway()
    break_(t)
    t.release()
    assert.equal(await t.removing, false, name)
    assert.deepEqual([t.editor.missed, t.editor.removeError, marked(t.editor)], [{ date: TODAY, reason }, '', 'done'], name)
    delete t.fails.days
    await t.editor.go(TODAY)
    assert.deepEqual([t.editor.missed, t.editor.removeError, t.editor.removing, t.editor.draft.items[0].title], [null, reason, false, title], name)
  }
})

test('다른 날을 지우는 중에 적은 글을 두고 화면을 떠나려 하면, 결과를 본 뒤에 묻고 지우지 못했으면 그 날짜와 까닭을 창에 보인다. 날짜만 옮길 때는 기다리지 않는다', async () => {
  const typed = async (options) => {
    const t = await movedAway(options)
    t.editor.addItem()
    t.editor.draft.items[0].title = '다른 날의 글'
    return t
  }
  const PLAIN = '지금까지 입력한 내용은 저장되지 않아요.'
  for (const [broken, description] of [[true, `${TODAY} 업무일지 — ${CANNOT} ${PLAIN}`], [false, PLAIN]]) {
    const t = await typed({ answer: [true, false] })
    if (broken) t.fails.removeLog = fail(500)
    const leaving = t.editor.mayLeave()
    await settle()
    const early = t.asked.length
    t.release()
    assert.equal(await leaving, false)
    assert.deepEqual([early, t.asked[1].description], [1, description])
  }
  // 날짜를 옮기면 실패는 위쪽 띠에 남으므로 바로 묻고 옮긴다
  const t = await typed()
  await t.editor.go('2026-12-15')
  assert.deepEqual([t.editor.date, t.asked.length, t.asked[1].description], ['2026-12-15', 2, PLAIN])
  t.release()
  await t.removing
})

test('저장을 기다리는 사이 끝난 삭제의 실패도 화면을 떠날 때 묻는 창에 보인다', async () => {
  const t = await movedAway({ answer: [true, false] })
  t.editor.addItem()
  Object.assign(t.editor.draft.items[0], { projectId: 'p1', title: '다른 날의 글' })
  const releaseSave = t.hold('saveLog'), saving = t.editor.save()
  await settle()
  const leaving = t.editor.mayLeave()
  await settle()
  t.fails.removeLog = fail(500)
  t.release()
  await t.removing
  t.fails.saveLog = fail(500)
  releaseSave()
  assert.deepEqual([await saving, await leaving], ['failed', false])
  assert.equal(t.asked[1].description, `${TODAY} 업무일지 — ${CANNOT} 지금까지 입력한 내용은 저장되지 않아요.`)
})

test('기다리는 사이 새로 시작한 삭제도 끝난 뒤에 묻고, 지우지 못했으면 창에 보인다', async () => {
  for (const firstEndsFirst of [true, false]) {
    const t = await movedAway({ logs: [record(), record({ date: OTHER })], answer: [true, true, false] })
    t.editor.draft.items[0].title = '다른 날의 글'
    const leaving = t.editor.mayLeave()
    await settle()
    const releaseSecond = t.hold('removeLog'), second = t.editor.remove()
    await settle()
    const endFirst = async () => { delete t.fails.removeLog; t.release(); await t.removing; await settle() }
    const failSecond = async () => { t.fails.removeLog = fail(500); releaseSecond(); await second; await settle() }
    await (firstEndsFirst ? endFirst() : failSecond())
    const early = t.asked.length
    await (firstEndsFirst ? failSecond() : endFirst())
    assert.equal(await leaving, false)
    assert.deepEqual([early, t.asked.at(-1).description], [2, `${CANNOT} 지금까지 입력한 내용은 저장되지 않아요.`], String(firstEndsFirst))
  }
})

test('다른 날을 보는 동안 확인해 보니 이미 지워졌으면 알릴 것 없이 달력에서 뺀다', async () => {
  for (const error of [slow(), fail(404), fail(409)]) {
    const t = await movedAway()
    t.db.clear()
    t.fails.removeLog = error
    t.release()
    await t.removing
    assert.deepEqual([t.editor.missed, t.editor.removeError, marked(t.editor)], [null, '', ''], String(error.status))
  }
})

test('지우는 중에 계정이 바뀌면 그 결과를 알리지 않고, 새 계정의 같은 날은 막히지 않는다', async () => {
  const t = await movedAway()
  t.fails.removeLog = fail(500)
  t.owner.value = 'other'
  await settle()
  assert.equal(t.editor.removing, false)
  t.release()
  assert.equal(await t.removing, false)
  assert.deepEqual([t.editor.missed, t.editor.removeError, t.editor.removing], [null, '', false])
})

test('화면: 다른 날을 보는 동안 지우지 못하면 띠 하나로 날짜와 까닭을 알리고, 그 날 보기를 누르면 옮겨 간다. 문구는 영어도 있다', async () => {
  const { session } = await load('features/auth/session.js'), { confirmState } = await load('design-system/components/tbConfirm.js')
  const originalFetch = globalThis.fetch
  let release, editor, focused = 0
  const held = new Promise((resolve) => { release = resolve })
  const reply = (status, data) => ({ ok: status < 400, status, json: async () => ({ success: status < 400, data }) })
  globalThis.fetch = async (url, options = {}) => {
    if (options.method === 'DELETE') { await held; return reply(500) }
    if (String(url).includes('/api/work/days')) return reply(200, { logs: [record()], leaves: [], holidays: [], holidayYears: [2026, 2027] })
    return reply(200, { items: [], total: 0, value: {}, version: 1 })
  }
  globalThis.window = { addEventListener() {}, removeEventListener() {} }
  globalThis.document = { activeElement: null, body: {}, getElementById: () => ({ focus: () => { focused++ } }) }
  Object.assign(session, { accessToken: 'a', refreshToken: 'r', userId: 'u1' })
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:pathMatch(.*)*', component: { render: () => null } }] })
  await router.push(`/work/log?date=${TODAY}`)
  const stubs = {
    TbBanner: { props: ['tone', 'title'], setup: (props, { slots }) => () => h('div', { tone: props.tone }, [props.title, slots.default?.(), slots.action?.()]) },
    TbButton: { setup: (_, { slots, attrs }) => () => h('button', attrs, slots.default?.()) },
    WorkLogDay: { props: ['log', 'projects'], setup: (props) => { editor = props.log; return () => null } },
    WorkLogCalendar: { render: () => null }, ListLoadState: { render: () => null }, TbStateView: { render: () => null }, RouterLink: { render: () => null },
  }
  const wait = async () => { for (let i = 0; i < 5; i++) await settle() }
  try {
    const view = await drawn('views/work/WorkLogView.vue', {}, stubs, [router])
    await wait()
    const removing = editor.remove()
    await wait()
    confirmState.resolve(true)
    await wait()
    await editor.go(OTHER)
    release()
    await removing
    await wait()
    const banners = () => view.find('div').filter((el) => el.tone)
    assert.deepEqual(banners().map((el) => el.tone), ['danger'])
    assert.match(view.text(), /12월 17일.*업무일지.*삭제하지 못했어요/)
    view.find('button').find((el) => el.on.click).on.click()
    await wait()
    assert.deepEqual([editor.date, banners().length, editor.removeError, focused], [TODAY, 0, CANNOT, 1])
    view.app.unmount()
  } finally {
    session.userId = null
    globalThis.fetch = originalFetch
    delete globalThis.document
    delete globalThis.window
  }
  for (const key of ['{date} 업무일지', '그 날 보기']) assert.ok(EN[key], key)
})

test('지우는 중에는 실패한 저장의 다시 시도를 보이지 않고, 지우지 못하면 다시 보인다', async () => {
  const t = await opened({ logs: [record()] })
  const day = () => render('components/worklog/WorkLogDay.vue', { log: t.editor, projects: t.projects.value })
  t.editor.draft.items[0].title = '내 제목'
  t.fails.saveLog = fail(500)
  assert.equal(await t.editor.save(), 'failed')
  assert.match(await day(), /class="save-status"[\s\S]*다시 시도/)
  t.fails.removeLog = fail(500)
  const release = t.hold('removeLog'), removing = t.editor.remove()
  await settle()
  assert.doesNotMatch(await day(), /class="save-status"/)
  release()
  await removing
  assert.match(await day(), /class="save-status"[\s\S]*다시 시도/)
})

test('삭제 결과를 다시 읽지 못했어도 그때 읽던 달은 다시 읽어, 읽히면 옛 달력 띠를 남기지 않는다', async () => {
  const t = await opened({ logs: [record()] })
  const releaseMonth = t.hold('days'), loading = t.editor.load()
  const releaseDay = t.hold('days') // 뒤의 한 날짜 읽기만 따로 붙잡는다
  t.fails.removeLog = slow()
  const removing = t.editor.remove()
  await settle()
  let reads = 2 // 한 날짜 읽기 한 번만 실패한다(한 번에 두 번 본다)
  Object.defineProperty(t.fails, 'days', { configurable: true, get: () => (reads-- > 0 ? fail(500) : undefined) })
  releaseDay()
  assert.equal(await removing, false)
  releaseMonth()
  await loading
  await settle()
  assert.deepEqual([t.editor.status, t.editor.stale, t.editor.removeError], ['ready', false, SLOW])
})

test('충돌한 동안에는 듣지 않는 다시 시도를 보이지 않는다', async () => {
  const t = await opened({ logs: [record()] })
  const html = async () => render('components/worklog/WorkLogDay.vue', { log: t.editor, projects: t.projects.value })
  t.editor.draft.items[0].title = '내 제목'
  t.fails.saveLog = fail(500)
  assert.equal(await t.editor.save(), 'failed')
  delete t.fails.saveLog
  assert.match(await html(), /class="button-secondary"[^>]*>다시 시도</)
  t.db.set(TODAY, record({ version: 2 }))
  await t.editor.remove()
  assert.ok(t.editor.conflict)
  assert.doesNotMatch(await html(), /class="button-secondary"[^>]*>다시 시도</)
})

test('삭제가 시간 초과한 뒤 다시 읽는 동안에는 지우는 중만 보이고, 까닭은 읽고 나서 보인다', async () => {
  const t = await opened({ logs: [record()] })
  t.fails.removeLog = slow()
  const release = t.hold('days'), removing = t.editor.remove()
  await settle()
  assert.deepEqual([t.editor.removing, t.editor.removeError], [true, ''])
  release()
  assert.equal(await removing, false)
  assert.deepEqual([t.editor.removing, t.editor.removeError], [false, SLOW])
})

/** 적던 글이 있는 채로 삭제를 붙잡고, leave로 나가려 한 다음에 삭제의 답을 돌려준다. reply(버리기 여부)가 버릴지 묻는 창에 답한다. */
async function leftWhileRemoving(leave, breakRemove) {
  let reply
  const discard = new Promise((resolve) => { reply = resolve })
  const t = await opened({ logs: [record()], answer: [true, discard, false] })
  t.editor.draft.items[0].title = '내 제목'
  breakRemove?.(t)
  const release = t.hold('removeLog'), removing = t.editor.remove()
  await settle()
  const leaving = leave(t.editor)
  await settle()
  release()
  await removing
  await settle()
  return { ...t, reply, leaving }
}

test('지우는 중에 나가려 하면 결과를 본 뒤에 묻고, 지우지 못한 까닭을 버릴지 묻는 창에 보인다. 어느 쪽으로 닫아도 잃지 않는다', async () => {
  const cases = [[fail(500), CANNOT], [slow(), SLOW], [fail(409), CHANGED]]
  for (const [error, reason] of cases) for (const leave of [(editor) => editor.go(OTHER), (editor) => editor.mayLeave()]) for (const discard of [true, false]) {
    const t = await leftWhileRemoving(leave, (t) => { t.fails.removeLog = error })
    assert.equal(t.asked[1].description, reason + ' 지금까지 입력한 내용은 저장되지 않아요.')
    t.reply(discard)
    await t.leaving
    if (discard) continue
    assert.deepEqual([t.editor.date, t.editor.removeError, t.editor.draft.items[0].title], [TODAY, reason, '내 제목'])
    // 이미 본 까닭은 다음에 나갈 때 다시 붙이지 않는다
    await t.editor.mayLeave()
    assert.equal(t.asked[2].description, '지금까지 입력한 내용은 저장되지 않아요.')
  }
})

test('지우는 중에 나가려 했는데 지워지면 사라질 글이 없어 묻지 않는다', async () => {
  const t = await leftWhileRemoving((editor) => editor.mayLeave())
  // 묻지 않으면 쓰이지 않는 답이다. 물었을 때 시험이 매달리지 않게 둔다
  t.reply(false)
  assert.deepEqual([await t.leaving, t.asked.length, t.db.has(TODAY)], [true, 1, false])
})

test('일일 보고 단추는 저장한 적 없는 날에도 있고, 적은 작업이 없으면 까닭과 함께 막는다. 글은 적고 있는 내용으로 만든다', async () => {
  const t = await opened()
  const button = async () => (await render('components/worklog/WorkLogDay.vue', { log: t.editor, projects: t.projects.value }))
    .match(/<button[^>]*worklog-daily-open[^>]*>[\s\S]*?<\/button>/)[0]
  assert.match(await button(), /aria-disabled="true"[\s\S]*적은 작업이 없어요/)
  const id = t.editor.addItem()
  assert.match(await button(), /aria-disabled="true"/, '제목을 적기 전에는 만들 글이 없다')
  Object.assign(t.editor.draft.items.find((row) => row.id === id), { projectId: 'p1', title: ' 새 화면 ', detail: '세부\n\n' })
  assert.doesNotMatch(await button(), /aria-disabled/)
  assert.deepEqual(t.editor.current.items.map((row) => [row.projectName, row.title, row.details]), [['A프로젝트', '새 화면', ['세부']]])
})

// 앱인지는 모듈을 불러올 때 정해져 불러오는 서버를 새로 띄운다. 파일 끝에 둔다
test('항목을 더하면 웹은 새 항목의 프로젝트 칸에, 앱은 고르는 창이 저절로 열리지 않게 새 항목 묶음에 초점을 둔다', async () => {
  for (const app of [false, true]) {
    await stopSsr()
    if (app) globalThis.Capacitor = { isNativePlatform: () => true }
    await startSsr()
    const t = await opened({ logs: [record()] })
    const { vm, html } = await mount('components/worklog/WorkLogDay.vue', { log: t.editor, projects: t.projects.value })
    assert.match(html, /<fieldset[^>]*class="worklog-item"[^>]*tabindex="-1"/)
    const asked = []
    vm.root = { querySelector: (selector) => { asked.push(selector); return null } }
    vm.add()
    await settle()
    assert.deepEqual(asked, [app ? '[data-item="n1"]' : '[data-item="n1"] select'])
  }
  delete globalThis.Capacitor
})

test('지우는 중에 화면이 버려지면 떠나기를 기다리던 것은 묻지 않고 끝난다', async (context) => {
  const t = await opened({ logs: [record()] })
  t.editor.draft.items[0].title = '고친 제목'
  const release = t.hold('removeLog'), removing = t.editor.remove()
  await settle()
  const leaving = t.editor.mayLeave()
  await settle()
  t.scope.stop()
  // 끝나지 않는 대기 루프는 마이크로태스크만 돌아 시험 시간 제한이 걸리지 않는다. 횟수로 끊는다
  const all = Promise.all
  let rounds = 0
  context.mock.method(Promise, 'all', function (list) { if (++rounds > 100) throw new Error('대기 루프가 끝나지 않아요'); return all.call(this, list) })
  release()
  assert.equal(await leaving, true)
  assert.equal(t.asked.length, 1, '지우기 확인뿐이다')
  await removing
})

test('가져오기로 버리기를 고르면 초안을 저장된 내용으로 되돌린다', async () => {
  const t = await opened({ logs: [record()] })
  t.editor.draft.items[0].title = '적던 글'
  assert.equal(t.editor.dirty, true)
  t.editor.discard()
  assert.deepEqual([t.editor.dirty, t.editor.base.version], [false, 1])
})

test('가져오기 화면의 날짜 링크로 돌아오면 그 날을 연다', async () => {
  const { session } = await load('features/auth/session.js')
  const reply = (status, data) => ({ ok: status < 400, status, json: async () => ({ success: status < 400, data }) })
  const originalFetch = globalThis.fetch
  let editor
  globalThis.fetch = async (url) => (String(url).includes('/api/work/days')
    ? reply(200, { logs: [], leaves: [], holidays: [], holidayYears: [2026, 2027] })
    : reply(200, { items: [], total: 0, value: {}, version: 1 }))
  globalThis.window = { addEventListener() {}, removeEventListener() {} }
  Object.assign(session, { accessToken: 'a', refreshToken: 'r', userId: 'u1' })
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:pathMatch(.*)*', component: { render: () => null } }] })
  await router.push('/work/log?mode=import')
  const stubs = {
    TbBanner: { render: () => null }, TbButton: { render: () => null },
    WorkLogDay: { props: ['log', 'projects'], setup: (props) => { editor = props.log; return () => null } },
    WorkLogImport: { render: () => null }, WorkLogCalendar: { render: () => null }, ListLoadState: { render: () => null }, TbStateView: { render: () => null }, RouterLink: { render: () => null },
  }
  const wait = async () => { for (let i = 0; i < 5; i++) await settle() }
  try {
    const view = await drawn('views/work/WorkLogView.vue', {}, stubs, [router])
    await wait()
    await router.push(`/work/log?date=${OTHER}`)
    await wait()
    assert.equal(editor?.date, OTHER)
    view.app.unmount()
  } finally {
    session.userId = null
    globalThis.fetch = originalFetch
    delete globalThis.window
  }
})

test('409 비교 중에 가져오기로 버리면 충돌을 지우고 최신 내용을 채운다', async () => {
  const t = await opened({ logs: [record()] })
  t.editor.draft.items[0].title = '내 제목'
  t.db.set(TODAY, { ...record(), version: 2, items: [{ ...record().items[0], title: '남의 제목' }] })
  assert.equal(await t.editor.save(), 'failed')
  assert.ok(t.editor.conflict)
  t.editor.discard()
  assert.deepEqual([t.editor.conflict, t.editor.base.version, t.editor.draft.items[0].title, t.editor.dirty, t.editor.saving.state.status], [null, 2, '남의 제목', false, 'idle'])
})
