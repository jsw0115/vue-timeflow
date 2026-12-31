// 결과를 모르는 생성의 키와 본문을 기억했다가 다음 저장 때 그것부터 다시 보내는 도우미를 검사한다(DEC-339).
import test from 'node:test'
import assert from 'node:assert/strict'
import { ref } from 'vue'
import { createResender, saveResult } from '../src/features/records/resend.mjs'
import { createRecordClient } from '../src/features/records/recordClient.mjs'
import { useRecordCollection } from '../src/features/records/useRecordCollection.mjs'

const failure = (status, more = {}) => Object.assign(new Error('실패'), { status, ...more })
const network = () => new TypeError('Failed to fetch')
/** 같은 키에는 처음 결과를 돌려주는 서버. next에 넣은 것은 다음 요청 하나를 바꾼다. */
function harness() {
  let made = 0, keys = 0
  const saved = new Map(), sent = [], amended = [], next = []
  const resender = createResender({ newKey: () => 'k' + ++keys })
  const store = (body, key) => { if (!saved.has(key)) saved.set(key, { id: 's' + ++made, ...body }); return saved.get(key) }
  const options = {
    send: async (body, key) => {
      sent.push([key, body.title])
      const step = next.shift()
      if (step?.applied) store(body, key)
      if (step?.wait) await step.wait
      if (step?.error) throw step.error
      return store(body, key)
    },
    amend: async (row, body) => {
      amended.push([row.id, body.title])
      const step = next.shift()
      if (step?.error) throw step.error
      return Object.assign(row, body)
    },
  }
  const run = (title, slot = 'a', more = {}) => resender.run(slot, { title }, { ...options, ...more }).catch((error) => error)
  return { resender, saved, sent, amended, next, run, options, titles: () => [...saved.values()].map((row) => row.title) }
}

test('처음 전송이 성공하면 잊고, 다음 저장은 새 키를 쓴다', async () => {
  const t = harness()
  assert.equal((await t.run('가')).id, 's1')
  assert.equal(t.resender.pending('a', { title: '가' }), null)
  assert.equal((await t.run('가')).id, 's2')
  assert.deepEqual(t.sent.map(([key]) => key), ['k1', 'k2'])
})

test('결과를 모르면 같은 본문을 같은 키로 다시 보내 하나만 생긴다', async () => {
  for (const error of [network(), failure(0), failure(500), failure(504, { timeout: true }), failure(200)]) {
    const t = harness()
    t.next.push({ applied: true, error }, { applied: true, error })
    assert.equal(await t.run('가'), error)
    assert.deepEqual(t.resender.pending('a', { title: '가' }), { key: 'k1', body: { title: '가' }, edited: false, unsure: true })
    assert.equal(await t.run('가'), error)
    assert.equal((await t.run('가')).id, 's1')
    assert.deepEqual([t.sent.map(([key]) => key), t.saved.size, t.amended], [['k1', 'k1', 'k1'], 1, []])
    assert.equal(t.resender.pending('a', { title: '가' }), null)
  }
})

test('결과를 모른 뒤 고친 본문은 처음 것을 먼저 보낸 다음 고친다. 고치기가 실패하면 되돌려 적어도 다시 고친다', async () => {
  const t = harness()
  t.next.push({ applied: true, error: network() })
  await t.run('가')
  assert.equal(t.resender.pending('a', { title: '나' }).edited, true)
  t.next.push(undefined, { error: failure(503) })
  assert.equal((await t.run('나')).status, 503)
  assert.deepEqual([t.sent, t.amended], [[['k1', '가'], ['k1', '가']], [['s1', '나']]])
  assert.equal(t.resender.pending('a', { title: '가' }).edited, true)
  await t.run('가')
  assert.deepEqual([t.amended.at(-1), t.titles()], [['s1', '가'], ['가']])
  assert.equal(t.resender.pending('a', { title: '가' }), null)
})

test('다시 보낸 처음 것이 400·404로 거절되면 만들어지지 않은 것이라 새 키로 지금 본문을 보낸다', async () => {
  for (const status of [400, 404]) {
    const t = harness()
    t.next.push({ error: network() })
    await t.run('가')
    t.next.push({ error: failure(status) })
    assert.equal((await t.run('나')).title, '나')
    assert.deepEqual([t.sent, t.amended], [[['k1', '가'], ['k1', '가'], ['k2', '나']], []])
  }
})

test('잊을 거절은 부르는 쪽이 정할 수 있다', async () => {
  const t = harness(), forget = (error, first) => error.status === 409 && first.title === '가'
  t.next.push({ error: network() })
  await t.run('가')
  t.next.push({ error: failure(400) })
  assert.equal((await t.run('나', 'a', { forget })).status, 400)
  t.next.push({ error: failure(409) })
  assert.equal((await t.run('나', 'a', { forget })).title, '나')
  assert.deepEqual(t.sent.map(([key]) => key), ['k1', 'k1', 'k1', 'k2'])
})

test('결과를 모른 뒤의 401·429·끊김은 그 요청만의 것이라 처음 키를 계속 기억한다', async () => {
  const t = harness()
  t.next.push({ applied: true, error: network() })
  await t.run('가')
  for (const error of [failure(401), failure(429), failure(504, { timeout: true, notApplied: true }), network()]) {
    t.next.push({ error })
    assert.equal(await t.run('가'), error)
    assert.equal(t.resender.pending('a', { title: '가' }).unsure, true)
  }
  assert.equal((await t.run('가')).id, 's1')
  assert.equal(t.saved.size, 1)
})

test('처음 전송이 확실히 거절되면 잊는다', async () => {
  for (const error of [failure(400), failure(401), failure(409), failure(429), failure(504, { notApplied: true })]) {
    const t = harness()
    t.next.push({ error })
    assert.equal(await t.run('가'), error)
    assert.equal(t.resender.pending('a', { title: '가' }), null)
    await t.run('가')
    assert.deepEqual(t.sent.map(([key]) => key), ['k1', 'k2'])
  }
})

test('보내는 중에도 키와 본문을 알려 주고, 겹친 저장은 보내지 않는다. 보낸 뒤 본문 객체를 고쳐도 보낸 것은 그대로다', async () => {
  const t = harness(), body = { title: '가', rule: { count: 1 } }
  let open
  t.next.push({ wait: new Promise((resolve) => { open = resolve }) })
  const running = t.resender.run('a', body, t.options)
  assert.deepEqual(t.resender.pending('a', body), { key: 'k1', body: { title: '가', rule: { count: 1 } }, edited: false, unsure: false })
  body.rule.count = 2
  assert.deepEqual(t.resender.pending('a', body).body.rule, { count: 1 })
  assert.equal(t.resender.pending('a', body).edited, true)
  assert.equal((await t.run('나')).kind, 'busy')
  open()
  assert.equal((await running).id, 's1')
  assert.deepEqual([t.sent.length, t.resender.pending('a', body)], [1, null])
})

test('되돌린 요청은 처음 키와 본문이 먼저 나간다. 보내는 중에 보관한 것도 결과를 모르는 것으로 본다', async () => {
  for (const unsure of [true, false]) {
    const t = harness()
    t.saved.set('old', { id: 's9', title: '가' })
    t.resender.restore('a', { key: 'old', body: { title: '가' }, edited: false, unsure })
    assert.equal((await t.run('나')).id, 's9')
    assert.deepEqual([t.sent, t.amended], [[['old', '가']], [['s9', '나']]])
  }
  const t = harness()
  t.resender.restore('a', { key: 'old', body: { title: '가' }, edited: false, unsure: true })
  t.resender.clear('a')
  await t.run('가')
  assert.deepEqual(t.sent, [['k1', '가']])
})

test('저장 결과는 성공한 것이 확실할 때만 성공으로, 보내지 않았거나 거절된 것만 거절로 가른다', () => {
  const stale = (more) => Object.assign(new Error('계정 바뀜'), { kind: 'stale', ...more })
  for (const [error, plain, keyed] of [
    [failure(401), 'refused', 'refused'], [stale({ cause: failure(401) }), 'refused', 'refused'], [stale({ notApplied: true }), 'refused', 'refused'],
    [stale({ saved: true }), 'saved', 'unknown'], [stale(), 'unknown', 'unknown'], [stale({ cause: network() }), 'unknown', 'unknown'], [failure(504, { timeout: true }), 'unknown', 'unknown'],
  ]) assert.deepEqual([saveResult(error), saveResult(error, { keyed: true })], [plain, keyed])
})

test('받은 기록이 만든 뒤 바뀌었으면 고치지 않는다. 내가 보낸 고치기로 바뀐 것이면 이어서 고친다', async () => {
  const t = harness()
  t.next.push({ applied: true, error: network() })
  await t.run('가')
  Object.assign(t.saved.get('k1'), { title: '남이 고침', version: 2 })
  assert.equal((await t.run('나')).kind, 'server')
  assert.deepEqual([t.amended, t.resender.pending('a', { title: '나' })], [[], null])
  const mine = harness()
  mine.next.push({ applied: true, error: network() })
  await mine.run('가')
  const amend = async (row, body) => { Object.assign(row, body, { version: 2 }); throw network() }
  await mine.run('나', 'a', { amend })
  await mine.run('다')
  assert.deepEqual(mine.titles(), ['다'])
})

test('자리가 다르면 섞이지 않는다', async () => {
  const t = harness()
  t.next.push({ applied: true, error: network() })
  await t.run('가', 'me:e1')
  assert.equal(t.resender.pending('you:e1', { title: '가' }), null)
  await t.run('가', 'you:e1')
  await t.run('가', 'me:e1')
  assert.deepEqual(t.sent.map(([key]) => key), ['k1', 'k2', 'k1'])
})

test('기록 저장소를 거친 요청도 거절인지 모르는 것인지 가린다. 계정이 바뀌며 버린 답은 원인을 함께 준다', async () => {
  // 로그인이 끝나며 거절된 첫 요청은 반영되지 않았다. 성공한 답을 버렸으면 다음에 같은 키로 확인한다
  for (const [step, remembered] of [[{ error: failure(401) }, false], [{ error: network() }, true], [{}, true]]) {
    const owner = ref('u1')
    const request = async (path, options) => {
      if (options?.method !== 'POST') return { items: [], total: 0 }
      owner.value = ''
      if (step.error) throw step.error
      return { id: 's1', version: 1 }
    }
    const rows = useRecordCollection(createRecordClient({ request, path: '/api/memos', paged: true }), { owner: () => owner.value })
    const resender = createResender()
    const error = await resender.run('u1:new', { title: '가' }, { send: (body, idempotencyKey) => rows.create(body, { idempotencyKey }) }).catch((cause) => cause)
    assert.equal(error.kind, 'stale')
    assert.equal(error.cause, step.error)
    assert.equal(Boolean(resender.pending('u1:new', { title: '가' })), remembered)
  }
})
