// 만료 뒤 다시 채운 업무 글을 저장해도 계정의 비밀번호 줄은 남고, 브라우저 보관분에는 그 줄이 없는지 저장 본문으로 검사한다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { effectScope, ref } from 'vue'
import { createLogEditor } from '../src/components/worklog/logEditor.mjs'
import { workRecord } from '../src/components/workreport/workRecord.mjs'
import { hasHidden, hideSecrets, showSecrets } from '../src/features/work/secrets.mjs'

const TODAY = '2026-12-17'
const SECRET = /old1234|new5678|aaa1111|bbb2222|ccc3333|ddd4444/
const settle = async () => { for (let i = 0; i < 4; i++) await new Promise((resolve) => setImmediate(resolve)) }
const row = (details, version = 1) => ({ id: TODAY, date: TODAY, version, items: [{ id: 'i1', projectId: 'p1', projectName: 'A', sub: '', title: '작업', details, status: 'done', excluded: false }], shares: [] })

async function editorOn(log) {
  const sent = []
  const editor = effectScope().run(() => createLogEditor({
    client: {
      days: async () => ({ logs: [structuredClone(log)], leaves: [], holidays: [], holidayYears: [2026] }),
      saveLog: async (date, body) => { sent.push(JSON.parse(JSON.stringify(body))); return { ...sent.at(-1), id: date, version: log.version + 1 } },
    },
    owner: () => 'me', today: () => TODAY, first: () => '', settled: async () => {}, projects: () => [{ id: 'p1', title: 'A' }], newId: () => 'n1', dismiss: () => {},
    confirm: async () => true, createLeave: async () => {}, createProject: async () => {},
  }))
  await settle()
  return { editor, sent }
}

/** saved를 typed로 고친 채 만료되고, 다시 로그인했을 때 계정에는 latest가 있다. 저장하면 보내는 세부 내용을 돌려준다. */
async function refilled(saved, typed, latest) {
  const first = await editorOn(row(saved))
  first.editor.draft.items[0].detail = typed
  const held = JSON.parse(JSON.stringify(first.editor.keep()))
  assert.doesNotMatch(JSON.stringify(held), SECRET)
  const after = await editorOn(latest ? row(latest, 2) : row(saved))
  if (!after.editor.refill(held)) return null
  assert.equal(await (latest ? after.editor.keepMine() : after.editor.save()), 'saved')
  return after.sent.at(-1).items[0].details
}

const SAVED = ['하나', '비번: old1234']
for (const [name, saved, typed, latest, expected] of [
  ['손대지 않은 줄', SAVED, '하나 고침\n비번: old1234', null, ['하나 고침', '비번: old1234']],
  ['고쳐 적은 줄은 저장돼 있던 줄', SAVED, '하나 고침\n비번: new5678', null, ['하나 고침', '하나', '비번: old1234']],
  ['지운 줄도 다시 남는다', SAVED, '하나 고침', null, ['하나 고침', '비번: old1234']],
  ['새로 적은 줄', ['하나'], '하나\n비번: new5678', null, null],
  ['평범한 줄을 비밀번호 줄로 고침', ['하나', '서버 접속 정보'], '하나\n비번: new5678', null, null],
  ['평범한 줄을 비밀번호 줄로 고치고 다른 줄도 고침', ['하나', '서버 접속 정보'], '하나 고침\n비번: new5678', null, ['하나 고침', '하나', '서버 접속 정보']],
  ['같은 줄 둘 가운데 하나를 비밀번호 줄로 고침', ['하나', '하나'], '둘\n하나\n비번: new5678', null, ['둘', '하나', '하나']],
  ['그사이 바뀌었고 평범한 줄을 비밀번호 줄로 고침', ['하나', '서버 접속 정보'], '하나 고침\n비번: new5678', ['하나', '서버 접속 정보', '셋'], ['하나 고침', '하나', '서버 접속 정보', '셋']],
  ['두 줄 가운데 하나를 고침', ['비번: aaa1111', '하나', '비번: bbb2222'], '비번: aaa1111\n하나 고침\n비번: ccc3333', null, ['비번: aaa1111', '하나 고침', '하나', '비번: bbb2222']],
  ['그사이 다른 줄이 늘어남', SAVED, '하나 고침\n비번: old1234', ['비번: ddd4444', '하나', '비번: old1234'], ['하나 고침', '비번: ddd4444', '비번: old1234']],
  ['그사이 그 줄이 바뀜', SAVED, '하나 고침\n비번: old1234', ['하나', '비번: ddd4444'], ['하나 고침', '비번: ddd4444']],
  ['그사이 바뀌었고 내가 고쳐 적음', SAVED, '하나 고침\n비번: new5678', ['하나', '비번: old1234', '셋'], ['하나 고침', '하나', '비번: old1234', '셋']],
]) test(`업무일지를 다시 채워 저장: ${name}`, async () => {
  assert.deepEqual(await refilled(saved, typed, latest), expected)
})

test('업무일지: 비밀번호 줄만 고쳤으면 채울 것이 없고 아무것도 보내지 않는다', async () => {
  assert.equal(await refilled(SAVED, '하나\n비번: new5678'), null)
})

test('업무 보고: 그사이 바뀌었어도 내 내용 저장이 항목의 비밀번호 줄을 남긴다', async () => {
  const plan = (title, sub, version) => ({ version, items: [{ id: 'w1', sub, title }] })
  const recordOn = async (stored) => {
    const sent = []
    const record = workRecord({ read: async () => structuredClone(stored), write: async (_, body) => { sent.push(JSON.parse(JSON.stringify(body))); return { ...sent.at(-1), version: stored.version + 1 } }, toDraft: (saved) => ({ items: saved?.items ?? [] }) })
    await record.load()
    return { record, sent }
  }
  const first = await recordOn(plan('계획', '비번: old1234', 1))
  Object.assign(first.record.state.draft.items[0], { title: '계획 고침', sub: '비번: new5678' })
  const held = JSON.parse(JSON.stringify(first.record.keep()))
  assert.doesNotMatch(JSON.stringify(held), SECRET)
  const after = await recordOn(plan('계획', '비번: old1234', 2))
  after.record.refill(held)
  await after.record.keepMine()
  assert.deepEqual(after.sent.at(-1).items, [{ id: 'w1', sub: '비번: old1234', title: '계획 고침' }])
})

test('작업·기능별 설명은 순서가 달라도 자기 칸의 비밀번호 줄을 남긴다', () => {
  const saved = { shares: [['p2', '비번: aaa1111'], ['p1', '설명\n비번: bbb2222']], features: [['p1', '나', '비번: ccc3333'], ['p1', '가', '설명\n비번: ddd4444']] }
  const typed = { shares: [['p1', '설명 고침\n비번: new5678']], features: [['p1', '가', '설명 고침\n비번: new5678']] }
  assert.deepEqual(showSecrets(hideSecrets(typed, saved), saved, true), {
    shares: [['p1', '설명 고침\n설명\n비번: bbb2222'], ['p2', '비번: aaa1111']], features: [['p1', '가', '설명 고침\n설명\n비번: ddd4444'], ['p1', '나', '비번: ccc3333']],
  })
})

/** saved를 fields처럼 고친 채 보관했다가 채워 저장할 때의 값. 보관분에는 새로 적은 값이 없다. */
const restored = (saved, typed, changed = false) => {
  const held = JSON.parse(JSON.stringify(hideSecrets(typed, saved)))
  assert.doesNotMatch(JSON.stringify(held), SECRET)
  return showSecrets(held, saved, changed)
}

for (const changed of [false, true]) {
  test(`한 줄 칸을 비밀번호 줄로 고쳐 채워도 저장돼 있던 값이 남는다(${changed ? '그사이 바뀜' : '그대로'})`, () => {
    const saved = { items: [{ id: 'i1', projectName: '가', sub: '로그인', title: '작업', detail: '' }] }
    assert.deepEqual(restored(saved, { items: [{ id: 'i1', projectName: '가', sub: '비번: new5678', title: '비번: ccc3333', detail: '' }] }, changed), saved)
  })
  test(`양식의 여러 줄 칸을 비밀번호 줄로 고쳐 채워도 저장돼 있던 줄이 남는다(${changed ? '그사이 바뀜' : '그대로'})`, () => {
    const saved = { project: '머리\n꼬리', sub: '- {소분류}' }
    assert.deepEqual(restored(saved, { project: '머리\n비번: new5678', sub: '비번: ccc3333' }, changed), saved)
  })
  test(`분류의 낱말 목록은 순서가 바뀌어도 저장돼 있던 낱말을 남긴다(${changed ? '그사이 바뀜' : '그대로'})`, () => {
    const saved = { categories: [{ id: 'c1', name: '운영', keywords: ['점검', '배포', '백업'], names: [] }], moves: [] }
    const typed = { categories: [{ id: 'c1', name: '비번: new5678', keywords: ['배포', '비번: ccc3333'], names: [] }], moves: [] }
    assert.deepEqual(restored(saved, typed, changed), { categories: [{ id: 'c1', name: '운영', keywords: ['배포', '점검', '백업'], names: [] }], moves: [] })
  })
}

test('업무 보고: 평범한 값을 비밀번호 줄로 고친 채 다시 채워 저장해도 항목과 분류의 값이 남는다', async () => {
  for (const [saved, edit] of [
    [{ items: [{ id: 'w1', sub: '로그인', title: '계획' }] }, (draft) => { draft.items[0].sub = '비번: new5678'; draft.items[0].title = '계획 고침' }],
    [{ categories: [{ id: 'c1', name: '운영', keywords: ['점검', '배포'], names: [] }], moves: [] }, (draft) => { draft.categories[0].keywords = ['점검', '비번: new5678'] }],
  ]) {
    const sent = []
    const opened = async () => {
      const record = workRecord({ read: async () => structuredClone({ version: 1, ...saved }), write: async (_, body) => { sent.push(JSON.parse(JSON.stringify(body))); return { ...sent.at(-1), version: 2 } }, toDraft: (row) => Object.fromEntries(Object.keys(saved).map((key) => [key, row?.[key] ?? []])) })
      await record.load()
      return record
    }
    const first = await opened()
    edit(first.state.draft)
    const held = JSON.parse(JSON.stringify(first.keep()))
    assert.doesNotMatch(JSON.stringify(held), SECRET)
    const after = await opened()
    after.refill(held)
    await after.save()
    const { version, ...body } = sent.at(-1)
    assert.deepEqual(body, saved.items ? { items: [{ id: 'w1', sub: '로그인', title: '계획 고침' }] } : saved)
  }
})

// 불변식: 다시 채운 글을 저장하면 그때 계정에 있던 비밀번호 줄은 저장 본문의 그 기록 어딘가에 모두 남는다.
const OLD = '비번: old1234', EXTRA = '비번: ddd4444', IN_TITLE = '비번: aaa1111'
const item = (id, more) => ({ id, projectId: 'p1', projectName: 'A', sub: '', title: '작업 ' + id, details: ['설명'], status: 'done', excluded: false, ...more })
const day = (items, version = 1) => ({ id: TODAY, date: TODAY, version, items, shares: [] })
const PLAIN = item('i0', { title: '평범한 작업', details: ['평범한 설명'] })
const BASE = [item('i1', { details: ['하나', OLD] }), item('i2', { title: IN_TITLE }), PLAIN]
const secretsOf = (items) => items.flatMap((one) => [one.title, one.sub, ...one.details]).filter((line) => SECRET.test(line))
const EDITS = {
  '다른 항목의 설명으로 옮김': ([a, b]) => { a.detail = '하나'; b.detail = `설명\n${OLD}` },
  '같은 항목의 다른 칸으로 옮김': ([a]) => { a.detail = '하나'; a.title = OLD },
  '복사함': ([, b]) => { b.detail = `설명\n${OLD}` },
  '서로 맞바꿈': ([a, b]) => { a.detail = `하나\n${IN_TITLE}`; b.title = OLD },
  '새 줄로 고침': ([a]) => { a.detail = '하나\n비번: new5678' },
  '새 줄을 더함': ([a]) => { a.detail = `하나\n비번: new5678\n${OLD}` },
  '줄을 지움': ([a, b]) => { a.detail = '하나'; b.title = '제목' },
  '항목을 지움': (items) => { items.splice(0, 1) },
  '항목을 모두 지우고 새로 적음': (items) => { items.splice(0, 2, { ...items[0], id: 'n9', title: '새 작업', detail: '새 설명' }) },
  '순서를 바꿈': (items) => { items.reverse() },
  '다른 칸만 고침': ([a]) => { a.title = '고친 제목' },
  '평범한 항목을 지우고 줄을 옮김': (items) => { const [a, b] = items; a.detail = '하나'; b.detail = `설명\n${OLD}`; items.splice(2, 1) },
}
const LATER = {
  '그대로': null,
  '다른 줄이 늘어남': [item('i1', { details: ['하나', OLD, EXTRA] }), item('i2', { title: IN_TITLE }), PLAIN],
  '다른 기기가 줄을 옮김': [item('i1', { details: ['하나'] }), item('i2', { title: IN_TITLE, details: ['설명', OLD] }), PLAIN],
  '다른 기기가 줄을 고침': [item('i1', { details: ['하나', EXTRA] }), item('i2', { title: IN_TITLE }), PLAIN],
  '다른 기기가 항목을 더함': [...BASE, item('i3', { sub: EXTRA })],
  '다른 기기가 항목을 지움': [item('i2', { title: IN_TITLE }), PLAIN],
}
for (const [editName, edit] of Object.entries(EDITS)) {
  for (const [laterName, later] of Object.entries(LATER)) {
    test(`저장본의 비밀번호 줄은 남는다: ${editName} × ${laterName}`, async () => {
      const first = await editorOn(day(BASE))
      edit(first.editor.draft.items)
      // 손댄 뒤 화면에 있는 평범한 줄과 지운 평범한 항목
      const typed = first.editor.draft.items.flatMap((one) => [one.title, ...one.detail.split('\n')]).filter((line) => line && !SECRET.test(line))
      const dropped = !first.editor.draft.items.some((one) => one.id === 'i0')
      const held = JSON.parse(JSON.stringify(first.editor.keep()))
      assert.doesNotMatch(JSON.stringify(held), SECRET)
      const stored = later ?? BASE
      const after = await editorOn(day(stored, later ? 2 : 1))
      // 채운 것이 계정과 같으면 보낼 것 없이 계정의 기록이 남는다
      const body = after.editor.refill(held) ? JSON.stringify(await sentBody(after, later)) : JSON.stringify(day(stored))
      assert.deepEqual(secretsOf(stored).filter((line) => !body.includes(line)), [])
      assert.deepEqual(typed.filter((line) => !body.includes(line)), [])
      if (dropped) assert.equal(body.includes('평범한'), false)
    })
  }
}

async function sentBody(after, later) {
  let result = await (later ? after.editor.keepMine() : after.editor.save())
  // 제목이 비밀번호 줄이던 항목이 다른 곳에서 지워졌으면 제목을 새로 적어야 저장된다
  if (result === 'invalid') {
    for (const one of after.editor.draft.items) one.title ||= '새 제목'
    result = await after.editor.save()
  }
  assert.equal(result, 'saved')
  assert.equal(after.sent.at(-1).items.some((one) => /\n/.test(one.title + one.sub)), false)
  return after.sent.at(-1)
}

test('비밀번호 줄을 옮기거나 새로 적었으면 보관하지 못했다고 알리고, 그대로 두거나 지웠으면 알리지 않는다', async () => {
  const missed = async (edit) => { const { editor } = await editorOn(day(BASE)); edit(editor.draft.items); return editor.keep().missed }
  const results = {}
  for (const [name, edit] of Object.entries(EDITS)) results[name] = await missed(edit)
  assert.deepEqual(Object.keys(results).filter((name) => results[name]), ['다른 항목의 설명으로 옮김', '같은 항목의 다른 칸으로 옮김', '복사함', '서로 맞바꿈', '새 줄로 고침', '새 줄을 더함', '평범한 항목을 지우고 줄을 옮김'])
})

// 같은 불변식을 항목에 id가 없는 기록(계획·목록)과 [이름, 글] 목록에도 검사한다
test('저장본의 비밀번호 줄은 남는다: id 없는 항목과 [이름, 글] 목록의 옮김·지움·더함', () => {
  const saved = { items: [{ title: '가', sub: OLD, note: `하나\n${EXTRA}` }, { title: '나', sub: '', note: '둘' }], pairs: [['p1', IN_TITLE]], words: ['말', OLD] }
  const edits = [
    (v) => { v.items.splice(0, 1) }, (v) => { v.items.reverse() }, (v) => { v.items = [] }, (v) => { v.items.unshift({ title: '새', sub: '', note: '' }) },
    (v) => { v.items[1].note = v.items[0].note; v.items[0].note = '' }, (v) => { v.items[0].sub = '비번: new5678' },
    (v) => { v.pairs = [] }, (v) => { v.pairs = [['p2', IN_TITLE]] }, (v) => { v.words = [] }, (v) => { delete v.words; delete v.items },
  ]
  for (const [index, edit] of edits.entries()) {
    const typed = structuredClone(saved)
    edit(typed)
    const held = JSON.parse(JSON.stringify(hideSecrets(typed, saved)))
    assert.doesNotMatch(JSON.stringify(held), SECRET)
    const body = JSON.stringify(showSecrets(held, saved))
    assert.deepEqual([OLD, EXTRA, IN_TITLE].filter((line) => !body.includes(line)), [], `edit ${index}`)
    assert.equal(showSecrets(held, saved).items.some((one) => /\n/.test(one.title + one.sub)), false, `edit ${index}`)
  }
})

// id 없는 항목은 비밀번호 줄을 가린 모양으로 짝을 찾는다
test('id 없는 항목의 앞 행을 지워도 남은 행은 자기 줄을 받고, 지운 행은 되살아나지 않으며, 알릴 것도 없다', () => {
  const saved = { items: [{ title: '가', note: '하나' }, { title: OLD, note: '둘' }], features: [['p1', OLD, '1'], ['p2', IN_TITLE, '2']] }
  const typed = { items: [structuredClone(saved.items[1])], features: [['p2', IN_TITLE, '3']] }
  const held = JSON.parse(JSON.stringify(hideSecrets(typed, saved)))
  assert.equal(hasHidden(held), false)
  // 지운 행의 줄은 남은 행에 있으므로 행을 되살리지 않는다
  assert.deepEqual(showSecrets(held, saved), typed)
})

test('id 없는 행을 지워 순번이 밀려도, 지운 행의 비밀번호 줄은 남은 행에 붙지 않고 자기 행으로 돌아온다', () => {
  const saved = { items: [{ title: OLD, note: '하나' }, { title: '배포', note: '둘' }] }, typed = { items: [structuredClone(saved.items[1])] }
  assert.deepEqual(showSecrets(JSON.parse(JSON.stringify(hideSecrets(typed, saved))), saved), { items: [...typed.items, saved.items[0]] })
})
