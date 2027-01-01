// 결과를 모르는 생성의 키와 본문을 기억했다가 다음 저장 때 그것부터 다시 보내는 도우미를 검사한다(DEC-339).
import test from 'node:test'
import assert from 'node:assert/strict'
import { ref } from 'vue'
import { createResender, saveResult } from '../src/features/records/resend.mjs'
import { createRecordClient } from '../src/features/records/recordClient.mjs'
import { useRecordCollection } from '../src/features/records/useRecordCollection.mjs'
import { createFeatureStore } from '../src/features/records/featureStore.mjs'
import { createTaskStore } from '../src/features/records/taskStore.mjs'
import { careerKind, ddayKind, diaryKind, memoKind, moneyKind, wbsKind, wikiKind, workRecordKind } from '../src/features/records/featureKinds.mjs'
import { activityKind, applicationKind } from '../src/features/career/careerModel.mjs'

const failure = (status, more = {}) => Object.assign(new Error('실패'), { status, ...more })
const network = () => new TypeError('Failed to fetch')
/** 같은 키에는 처음 결과를 돌려주는 서버. next에 넣은 것은 다음 요청 하나를 바꾼다. */
function harness() {
  let made = 0, keys = 0
  const saved = new Map(), sent = [], amended = [], next = []
  const resender = createResender((body) => body, { newKey: () => 'k' + ++keys })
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

/** 제목의 앞뒤 공백을 지우고 저장하는 서버(FeatureInput). lost면 반영한 뒤 답을 잃고, refuse면 반영하지 않는다. */
const put = ({ lost, refuse } = {}) => async (row, body) => {
  if (refuse) throw refuse
  Object.assign(row, body, { title: body.title.trim(), version: (row.version ?? 1) + 1 })
  if (lost) throw network()
  return row
}
test('고치기의 결과를 여러 번 모르거나 거절돼도, 내가 보낸 고치기로 바뀐 기록은 이어서 고쳐 하나로 남는다', async () => {
  for (const refuse of [network(), failure(400), failure(409)]) {
    const t = harness()
    t.next.push({ applied: true, error: network() })
    await t.run('가')
    await t.run('나', 'a', { amend: put({ lost: true }) })
    for (let i = 0; i < 2; i++) await t.run('다', 'a', { amend: put({ refuse }) })
    // 거절된 본문은 반영되지 않았으므로 남기지 않고, 같은 본문은 한 번만 남긴다
    assert.deepEqual(t.resender.pending('a', { title: '라' }).tried, [{ title: '나' }, ...(refuse.status ? [] : [{ title: '다' }])])
    await t.run('라', 'a', { amend: put() })
    assert.deepEqual([t.titles(), t.resender.pending('a', { title: '라' })], [['라'], null])
  }
})

test('서버가 제목의 앞뒤 공백을 지워도 내가 보낸 고치기로 알아보고 이어서 고친다', async () => {
  const t = harness()
  t.next.push({ applied: true, error: network() })
  await t.run('가')
  await t.run('나 ', 'a', { amend: put({ lost: true }) })
  await t.run('다', 'a', { amend: put() })
  assert.deepEqual(t.titles(), ['다'])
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
    const resender = createResender((body) => body)
    const error = await resender.run('u1:new', { title: '가' }, { send: (body, idempotencyKey) => rows.create(body, { idempotencyKey }) }).catch((cause) => cause)
    assert.equal(error.kind, 'stale')
    assert.equal(error.cause, step.error)
    assert.equal(Boolean(resender.pending('u1:new', { title: '가' })), remembered)
  }
})

// ── 키를 받는 생성을 가진 저장소마다, 서버가 저장하며 다듬는 값까지 같은 기록으로 알아본다 ──
const DAY = '2026-12-01'
const blank = (body, key) => !String(body[key] ?? '').trim()
const without = (key) => (body) => { if (blank(body, key)) delete body[key] }
const parent = (body) => { if (blank(body, 'parentId')) body.parentId = null }
/** [이름, 저장소의 종류(할 일은 null), 비운 칸이 든 화면 값, 서버가 하는 다듬기, 다른 기기가 고친 서버 칸] */
const KEYED = [
  ['다이어리', diaryKind, { date: DAY, body: '', tags: [], mood: undefined }, () => {}, { body: '남의 글' }],
  ['메모', memoKind, { body: '', color: undefined }, (body) => { if (!('date' in body)) body.date = DAY }, { body: '남의 글' }],
  ['D-Day', ddayKind, { isoDate: DAY, body: '', category: '', notifyDays: [7] }, () => {}, { category: '여행' }],
  ['머니로그', moneyKind, { date: DAY, amount: 1000.5, type: 'out', body: '', category: '' }, () => {}, { amount: 3 }],
  ['업무 기록', workRecordKind, { type: '반차', half: '오전', leaveDays: 0, owner: '나', status: '예정', startDate: DAY, endDate: DAY, startTime: '09:00', endTime: '13:00', body: ' ', projectId: '' }, (body) => { body.leaveDays = 0.5 }, { projectId: 'p1' }],
  ['WBS', wbsKind, { body: '', parentId: '', md: 1, progress: 0, owner: '', startDate: '', endDate: '' }, parent, { owner: '남' }],
  ['업무 위키', wikiKind, { body: '', space: '팀', parentId: '' }, parent, { parentId: 'w9' }],
  ['경력 프로젝트', careerKind, { role: '개발', company: '', startDate: DAY, endDate: '', employmentStatus: 'current', department: ' ', achievements: [] }, () => {}, { department: '남의 부서' }],
  ['커리어 활동', activityKind, { activityType: 'study', date: DAY, endDate: '', experienceId: '', role: '', body: '' }, without('experienceId'), { experienceId: 'c1' }],
  ['지원', applicationKind, { company: '회사', status: '관심', deadline: '', body: '' }, () => {}, { deadline: DAY }],
  ['할 일', null, { body: '', date: '', dueTime: '09:00', category: '', priority: undefined }, (body) => { body.durationMin ??= 30; body.energyLevel ??= 'MEDIUM' }, { note: '남의 글' }],
]
/** 생성·수정을 받는 서버. 답을 잃는 것(lost)과 거절(refuse)은 다음 요청 하나에만 쓴다. */
function keyedStore(kind, tidy) {
  const made = new Map(), next = []
  const request = async (path, { method = 'GET', body, headers } = {}) => {
    if (method === 'GET') return path.includes('?') || !kind ? { items: [...made.values()], total: made.size } : made.values().next().value
    const step = next.shift(), { version, ...given } = JSON.parse(body)
    if (step === 'refuse') throw failure(400)
    if ('title' in given) given.title = given.title.trim()
    tidy(given)
    const key = headers?.['Idempotency-Key']
    let row = method === 'POST' ? made.get(key) : [...made.values()].find((each) => path.endsWith('/' + each.id))
    if (method === 'PUT') {
      if (row.version !== version) throw failure(409)
      for (const each of Object.keys(row)) if (!['id', 'version'].includes(each)) delete row[each]
      Object.assign(row, given, { version: version + 1 })
    } else if (!row) made.set(key, row = { ...given, id: 'n' + (made.size + 1), version: 1, createdAt: DAY + 'T00:00:00Z' })
    if (step === 'lost') throw network()
    return { ...row }
  }
  const options = { local: ref([]), request, owner: () => 'u1' }
  return { made, next, store: kind ? createFeatureStore({ ...options, ...kind }) : createTaskStore(options) }
}
for (const [name, kind, draft, tidy, others] of KEYED) test(`${name}의 생성은 고치기의 결과를 몰라도 하나로 남고, 다른 기기가 고친 것은 덮지 않는다`, async () => {
  const start = () => {
    const t = keyedStore(kind, tidy), resender = createResender(t.store.toBody)
    return { ...t, save: (title, ...steps) => {
      t.next.push(...steps)
      return resender.run('a', { ...draft, title }, { send: (body, idempotencyKey) => t.store.create(body, { idempotencyKey }), amend: (row, body) => t.store.update(row, body) }).catch((error) => error)
    } }
  }
  const t = start(), titles = () => [...t.made.values()].map((row) => row.title)
  await t.save(' 가', 'lost')
  // 처음 키로 다시 확인한 뒤(undefined) 고치기를 보낸다
  await t.save('나 ', undefined, 'lost')
  await t.save('다', undefined, 'refuse')
  assert.deepEqual(titles(), ['나'])
  const saved = await t.save('라 ')
  assert.deepEqual([saved.title, titles()], ['라', ['라']])
  t.store.stop?.()
  const other = start()
  await other.save('가', 'lost')
  await other.save('나', undefined, 'lost')
  Object.assign([...other.made.values()][0], others, { version: 3 })
  const blocked = await other.save('다')
  assert.deepEqual([blocked.changed, [...other.made.values()].length], [true, 1])
  for (const [key, value] of Object.entries(others)) assert.equal([...other.made.values()][0][key], value)
  other.store.stop?.()
})

test('앞서 고쳐 보낸 값을 지우고 다시 저장하면 지운 것까지 반영한다', async () => {
  const t = keyedStore(diaryKind, () => {}), resender = createResender(t.store.toBody)
  const save = (fields, ...steps) => {
    t.next.push(...steps)
    return resender.run('a', { title: '가', date: DAY, mood: undefined, ...fields }, { send: (body, idempotencyKey) => t.store.create(body, { idempotencyKey }), amend: (row, body) => t.store.update(row, body) }).catch((error) => error)
  }
  await save({}, 'lost')
  await save({ mood: 'good' }, undefined, 'lost')
  assert.equal([...t.made.values()][0].mood, 'good')
  await save({})
  assert.deepEqual([...t.made.values()].map((row) => row.mood), [undefined])
  t.store.stop?.()
})

test('값을 정하지 않고 보낸 칸을 다른 기기가 채웠으면, 이어 고치지 않고 그 값을 남긴다', async () => {
  for (const [kind, draft, key, value] of [[diaryKind, { date: DAY, mood: undefined }, 'mood', 'good'], [memoKind, { body: '', color: undefined }, 'color', 'mint']]) {
    const t = keyedStore(kind, () => {}), resender = createResender(t.store.toBody)
    const save = (title, ...steps) => {
      t.next.push(...steps)
      return resender.run('a', { ...draft, title }, { send: (body, idempotencyKey) => t.store.create(body, { idempotencyKey }), amend: (row, body) => t.store.update(row, body) }).catch((error) => error)
    }
    await save('가', 'lost')
    await save('나', undefined, 'lost')
    const row = [...t.made.values()][0]
    Object.assign(row, { [key]: value, version: 3 })
    const blocked = await save('다')
    assert.deepEqual([blocked.changed, row.title, row[key], t.made.size], [true, '나', value, 1], key)
    t.store.stop?.()
  }
})
