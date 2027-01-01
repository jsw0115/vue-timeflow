// 만료 뒤 다시 채운 업무 글을 저장해도 계정의 비밀번호 줄은 남고, 브라우저 보관분에는 그 줄이 없는지 저장 본문으로 검사한다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { effectScope, ref } from 'vue'
import { createLogEditor } from '../src/components/worklog/logEditor.mjs'
import { workRecord } from '../src/components/workreport/workRecord.mjs'
import { hideSecrets, showSecrets } from '../src/features/work/secrets.mjs'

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
  ['고쳐 적은 줄은 저장돼 있던 줄', SAVED, '하나 고침\n비번: new5678', null, ['하나 고침', '비번: old1234']],
  ['지운 줄', SAVED, '하나 고침', null, ['하나 고침']],
  ['새로 적은 줄', ['하나'], '하나 고침\n비번: new5678', null, ['하나 고침']],
  ['두 줄 가운데 하나를 고침', ['비번: aaa1111', '하나', '비번: bbb2222'], '비번: aaa1111\n하나 고침\n비번: ccc3333', null, ['비번: aaa1111', '하나 고침', '비번: bbb2222']],
  ['그사이 다른 줄이 늘어남', SAVED, '하나 고침\n비번: old1234', ['비번: ddd4444', '하나', '비번: old1234'], ['하나 고침', '비번: ddd4444', '비번: old1234']],
  ['그사이 그 줄이 바뀜', SAVED, '하나 고침\n비번: old1234', ['하나', '비번: ddd4444'], ['하나 고침', '비번: ddd4444']],
  ['그사이 바뀌었고 내가 고쳐 적음', SAVED, '하나 고침\n비번: new5678', ['하나', '비번: old1234', '셋'], ['하나 고침', '비번: old1234']],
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
  assert.deepEqual(showSecrets(hideSecrets(typed, saved), saved, true), { shares: [['p1', '설명 고침\n비번: bbb2222']], features: [['p1', '가', '설명 고침\n비번: ddd4444']] })
})
