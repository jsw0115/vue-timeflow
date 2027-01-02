// 업무일지 가져오기 화면(/work/log?mode=import, 가져오기 설계 8절): 가져올 수 없는 까닭, 프로젝트 맞추기, 한 번 만든 요청의 재시도, 409 안내, 계정 바뀜, 되돌리기를 검사한다.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { effectScope, reactive, ref } from 'vue'
import { createImportSession, DROP_TEXT, MESSAGES } from '../src/components/worklog/importSession.mjs'
import { EN } from '../src/features/i18n/dictionary.mjs'
import { render, startSsr, stopSsr } from './helpers/ssr.mjs'

before(startSsr)
after(stopSsr)

const fail = (status) => Object.assign(new Error('서버 글'), { status })
const settle = () => new Promise((done) => setTimeout(done, 0))
// 2027-03-15(월)·03-16(화)
const TEXT = '2027-03-15\n[A프로젝트]\n- 설계\n2027-03-16\n[A프로젝트]\n- 점검\n . 새 줄\n'
const log = (date, titles, version = 1) => ({ date, version, startTime: '', endTime: '', shares: [], items: titles.map((title, at) => ({ id: `${date}-${at}`, projectId: '1', projectName: 'A프로젝트', sub: '', title, details: [], status: 'done', excluded: false })) })

function setup({ logs = [], projects = [{ id: '1', title: 'A프로젝트' }], answer = true, last = null } = {}) {
  const t = { db: new Map(logs.map((row) => [row.date, row])), calls: [], asked: [], lost: 0, changed: 0, fails: {}, who: ref('me'), projects: reactive([...projects]), answer }
  const call = (name, value) => async (...args) => {
    t.calls.push([name, ...args])
    if (t.fails[name]) throw t.fails[name]
    return value(...args)
  }
  const client = {
    days: call('days', () => ({ logs: [...t.db.values()], leaves: [], holidays: [] })),
    importLogs: call('importLogs', (body) => ({ createdAt: '2027-03-20T00:00:00Z', count: body.days.length })),
    lastImport: call('lastImport', () => last),
    undoImport: call('undoImport', () => { last = null; return { restored: 0, removed: 1, kept: ['2027-03-16'] } }),
  }
  let id = 0
  const scope = effectScope()
  t.s = scope.run(() => createImportSession({
    client, owner: () => t.who.value, today: () => '2027-03-20', projects: () => t.projects, projectsReady: () => true,
    createProject: async (title) => { t.calls.push(['createProject', title]); const made = { id: String(100 + ++id), title }; t.projects.push(made); return made },
    confirm: async (options) => { t.asked.push(options); return t.answer },
    lost: () => { t.lost++ }, changed: () => { t.changed++ }, newId: () => `id-${++id}`,
  }))
  t.sent = (name) => t.calls.filter(([called]) => called === name)
  t.paste = async (text) => { t.s.setText(text); t.s.commit(); await settle(); await settle() }
  return t
}

test('맞추지 않은 프로젝트, 고르지 않은 다름, 가져올 날 없음 순서로 까닭을 알린다', async () => {
  const old = log('2027-03-16', ['다른 작업'])
  old.items[0].projectName = '옛 이름'
  const t = setup({ projects: [], logs: [old] })
  assert.equal(t.s.reason.value, MESSAGES.empty)
  await t.paste(TEXT)
  assert.equal(t.s.reason.value, MESSAGES.unmatched)
  t.projects.push({ id: '1', title: 'a프로젝트 ' })
  assert.equal(t.s.reason.value, MESSAGES.choose, '같은 이름이 하나면 자동으로 잇고, 다름은 골라야 한다')
  t.s.setChoice('2027-03-16', 'keep')
  assert.equal(t.s.reason.value, '')
  t.s.setSelected('2027-03-15', false)
  assert.equal(t.s.reason.value, MESSAGES.nothing)
  await t.s.run()
  assert.equal(t.sent('importLogs').length, 0)
})

test('확인하면 새 프로젝트를 한 번 만들고, 원문 없이 일지만 보낸다', async () => {
  const t = setup({ projects: [] })
  await t.paste(TEXT + '메모 줄\n')
  t.answer = false
  await t.s.setMapping('a프로젝트', 'new')
  await t.s.run()
  assert.equal(t.sent('createProject').length, 0)
  assert.match(t.asked[0].description, /2일을 저장해요\. 새로 만드는 프로젝트 1개는 되돌리기로 지워지지 않아요\./)
  t.answer = true
  await t.s.run()
  assert.deepEqual(t.sent('createProject'), [['createProject', 'A프로젝트']])
  const [[, body, key]] = t.sent('importLogs')
  assert.equal(key.startsWith('id-'), true)
  assert.deepEqual(body.days.map((day) => [day.date, day.log.items[0].projectId]), [['2027-03-15', t.projects[0].id], ['2027-03-16', t.projects[0].id]])
  assert.doesNotMatch(JSON.stringify(body), /new:|메모 줄/)
  assert.deepEqual([t.s.state.done.count, t.s.state.text, t.changed], [2, '', 1])
})

test('응답을 못 받으면 같은 키와 같은 본문으로 다시 보내고, 그 뒤 409는 저장됐을 수 있다고 알린다', async () => {
  const t = setup()
  await t.paste(TEXT)
  t.fails.importLogs = fail(undefined)
  await t.s.run()
  assert.deepEqual([t.s.state.uncertain, t.s.state.error], [true, MESSAGES.unsure])
  t.fails.importLogs = fail(502)
  await t.s.run()
  t.fails.importLogs = fail(409)
  await t.s.run()
  const sent = t.sent('importLogs')
  assert.equal(sent.length, 3)
  assert.equal(sent.every(([, body, key]) => body === sent[0][1] && key === sent[0][2]), true)
  assert.equal(t.asked.length, 1)
  assert.deepEqual([t.s.state.uncertain, t.s.state.error], [false, MESSAGES.maybeSaved])
})

test('첫 요청의 409는 저장하지 않았다고 알리고 다시 읽어 바뀐 날의 선택을 비운 뒤 새 키를 쓴다', async () => {
  const t = setup({ logs: [log('2027-03-16', ['다른 작업'])] })
  await t.paste(TEXT)
  t.s.setChoice('2027-03-16', 'replace')
  t.fails.importLogs = fail(409)
  t.db.set('2027-03-16', log('2027-03-16', ['또 다른 작업'], 2))
  await t.s.run()
  assert.equal(t.s.state.error, MESSAGES.conflict)
  assert.equal(t.sent('days').length, 2)
  assert.equal(t.sent('lastImport').length >= 2, true)
  assert.equal(t.s.reason.value, MESSAGES.choose)
  delete t.fails.importLogs
  t.s.setChoice('2027-03-16', 'merge')
  await t.s.run()
  const sent = t.sent('importLogs')
  assert.notEqual(sent[1][2], sent[0][2])
  assert.equal(sent[1][1].days[1].version, 2)
})

test('비밀번호로 보이는 이름은 새 프로젝트로 만들지 않고, 걸러져 항목이 없는 날은 쓰지 않는다', async () => {
  const t = setup({ projects: [], logs: [log('2027-03-16', ['남길 작업'])] })
  await t.paste('2027-03-15\n[비밀번호 : Zx!9876]\n- 작업\n2027-03-16\n- 비밀번호 : Zx!9876\n')
  const secret = t.s.names.value.find((row) => row.name.includes('Zx!'))
  assert.equal(secret.creatable, false)
  await t.s.setMapping(secret.key, 'new')
  assert.equal(t.s.names.value.find((row) => row.key === secret.key).value, '')
  const emptied = t.s.rows.value.find((row) => row.date === '2027-03-16')
  assert.deepEqual([emptied.blocked, emptied.on, emptied.writing], [true, false, false])
  t.s.setChoice('2027-03-16', 'replace')
  assert.equal(t.s.rows.value.find((row) => row.date === '2027-03-16').writing, false)
  await t.s.run()
  assert.equal(t.sent('createProject').length, 0)
  assert.equal(t.sent('importLogs').length, 0)
})

test('계정이 바뀌면 원문과 미리보기를 지우고 알린다. 늦게 온 응답은 쓰지 않는다', async () => {
  const t = setup()
  await t.paste(TEXT)
  t.answer = new Promise((done) => { t.release = done })
  const running = t.s.run()
  t.who.value = 'other'
  assert.deepEqual([t.s.state.text, t.s.state.source, t.s.rows.value.length, t.lost], ['', '', 0, 1])
  t.release(true)
  await running
  assert.equal(t.sent('importLogs').length, 0)
})

test('되돌리면 그대로 둔 날을 알리고, 되돌릴 것이 없으면 그렇게 알린다', async () => {
  const t = setup({ last: { createdAt: '2027-03-20T00:00:00Z', count: 2 } })
  await settle()
  assert.equal(t.s.state.last.count, 2)
  await t.s.undo()
  assert.deepEqual([t.s.state.undone.kept, t.s.state.last, t.changed], [['2027-03-16'], null, 1])
  t.fails.undoImport = fail(404)
  await t.s.undo()
  assert.equal(t.s.state.error, MESSAGES.undoGone)
})

test('파일은 인코딩을 알아내 읽고, 2MiB를 넘으면 읽지 않는다', async () => {
  const t = setup()
  const bytes = new TextEncoder().encode(TEXT)
  await t.s.pickFile({ size: bytes.length, arrayBuffer: async () => bytes.buffer })
  assert.deepEqual([t.s.state.encoding, t.s.state.source], ['utf-8', TEXT])
  await t.s.pickFile({ size: 3 * 1024 * 1024, arrayBuffer: async () => assert.fail('읽지 않는다') })
  assert.match(t.s.state.error, /2MiB/)
})

test('화면에 보이는 까닭·오류·버린 공수 이름은 사전에 있고, 화면은 떠나기 확인과 로그인 안내를 잇는다', async () => {
  const errors = ['2MiB, 2만 줄까지 읽어요. 나눠서 가져와 주세요.', '한 번에 800일까지예요.', '텍스트 파일이 아니에요.']
  assert.deepEqual([...Object.values(MESSAGES), ...Object.values(DROP_TEXT), ...errors].filter((ko) => !(ko in EN)), [])
  const screen = readFileSync(new URL('../src/components/worklog/WorkLogImport.vue', import.meta.url), 'utf8')
  assert.match(screen, /onBeforeRouteLeave\(leave\)/)
  assert.match(screen, /onBeforeRouteUpdate\(leave\)/)
  assert.match(screen, /beforeunload/)
  const view = readFileSync(new URL('../src/views/work/WorkLogView.vue', import.meta.url), 'utf8')
  assert.match(view, /<WorkLogImport v-if="importing"/)
  assert.match(view, /onBeforeRouteUpdate/)
  const html = await render('components/worklog/WorkLogImport.vue', { client: { lastImport: async () => null }, owner: () => 'me', today: () => '2027-03-20', projects: [], createProject: async () => {} })
  assert.match(html, /파일을 고르거나 붙여 넣어 주세요\./)
  assert.match(html, /업무일지로 돌아가기/)
})

test('되돌리기의 응답을 못 받으면 되돌려졌을 수 있다고 알린다', async () => {
  const t = setup({ last: { createdAt: '2027-03-20T00:00:00Z', count: 2 } })
  await settle()
  for (const status of [undefined, 502]) {
    t.fails.undoImport = fail(status)
    await t.s.undo()
    assert.equal(t.s.state.error, MESSAGES.undoUnsure)
  }
})

test('다시 읽을 때 version이 같아도 다시 쓴 날의 선택은 비운다', async () => {
  const t = setup({ logs: [{ ...log('2027-03-16', ['다른 작업']), updatedAt: 'a' }] })
  await t.paste(TEXT)
  t.s.setChoice('2027-03-16', 'replace')
  t.db.set('2027-03-16', { ...log('2027-03-16', ['새로 쓴 작업']), updatedAt: 'b' })
  await t.s.reload()
  assert.equal(t.s.reason.value, MESSAGES.choose)
})

test('고른 파일의 이름을 보이고, 글을 고치면 지운다', async () => {
  const t = setup()
  const bytes = new TextEncoder().encode(TEXT)
  await t.s.pickFile({ name: '3월.txt', size: bytes.length, arrayBuffer: async () => bytes.buffer })
  assert.equal(t.s.state.fileName, '3월.txt')
  t.s.setText(TEXT + '- 더\n')
  assert.equal(t.s.state.fileName, '')
})

test('날짜 역행 모두 선택은 역행한 날을 모두 고른다', async () => {
  const t = setup()
  await t.paste('[업무보고 3.16]\n[A프로젝트]\n- 나\n[업무보고 3.15]\n[A프로젝트]\n- 가\n[업무보고 3.12]\n[A프로젝트]\n- 다\n')
  assert.deepEqual(t.s.rows.value.map((row) => row.on), [true, false, false])
  t.s.selectBackwards()
  assert.deepEqual(t.s.rows.value.map((row) => row.on), [true, true, true])
})

test('겹친 날 모두 합치기는 아직 고르지 않은 날만 합치고, 정한 날과 선택 해제한 날은 둔다', async () => {
  const dates = ['2027-03-15', '2027-03-16', '2027-03-17', '2027-03-18']
  const t = setup({ logs: dates.map((date) => log(date, ['설계'])) })
  await t.paste(dates.map((date) => `${date}\n[A프로젝트]\n- 설계\n . 새 줄\n`).join('') + '2027-03-25\n[A프로젝트]\n- 미래\n')
  // 세부 줄이 늘어난 날은 처음부터 합치기라, 제목 줄을 바꿔 '다름'으로 만든다
  for (const date of dates) t.db.get(date).items[0].status = 'planned'
  await t.s.reload()
  const row = (date) => t.s.rows.value.find((one) => one.date === date)
  assert.equal(row('2027-03-18').choice, null)
  t.s.setChoice('2027-03-15', 'keep')
  t.s.setChoice('2027-03-16', 'replace')
  t.s.setSelected('2027-03-17', false)
  t.s.mergeAll()
  assert.deepEqual(dates.map((date) => [row(date).choice, row(date).on]), [['keep', false], ['replace', true], [null, false], ['merge', true]])
  assert.equal(row('2027-03-25').on, false)
})

test('날짜 역행 모두 선택은 같은 날과 기존 것 두기로 정한 날을 건드리지 않는다', async () => {
  const t = setup({ logs: [log('2027-03-16', ['점검']), log('2027-03-15', ['설계'])] })
  await t.paste('2027-03-18\n[A프로젝트]\n- 최신\n2027-03-16\n[A프로젝트]\n- 점검\n2027-03-15\n[A프로젝트]\n- 다른 일\n2027-03-12\n[A프로젝트]\n- 새 날\n')
  const row = (date) => t.s.rows.value.find((one) => one.date === date)
  assert.equal(row('2027-03-16').merged.kind, 'same')
  t.s.setChoice('2027-03-15', 'keep')
  t.s.selectBackwards()
  assert.deepEqual(['2027-03-16', '2027-03-15', '2027-03-12'].map((date) => [row(date).on, row(date).choice === 'keep']), [[false, true], [false, true], [true, false]])
})

test('409 뒤 다시 읽는 동안 계정이 바뀌면 바뀌었다고 알리지 않는다', async () => {
  const t = setup()
  await t.paste(TEXT)
  t.fails.importLogs = fail(409)
  Object.defineProperty(t.fails, 'lastImport', { configurable: true, get: () => { t.who.value = 'other'; return undefined } })
  await t.s.run()
  assert.equal(t.changed, 0)
})
