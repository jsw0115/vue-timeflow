// 일정 화면의 서버 연결(PR-07 4단계)을 검사한다. 값 변환, 페이지 목록, "이 회차부터" 나누기 요청(DEC-338·DEC-339), 400 입력란, 로컬 일정 이전(UT-124).
import test from 'node:test'
import assert from 'node:assert/strict'
import { ref } from 'vue'
import { createScheduleStore, scheduleFromServer, scheduleBody } from '../src/features/records/scheduleStore.mjs'
import { createRecordClient } from '../src/features/records/recordClient.mjs'
import { createLocalMigration } from '../src/features/records/localMigration.mjs'
import { createSaveState } from '../src/features/records/saveState.mjs'
import { makeRecurrence, splitRecurrence } from '../src/utils/recurrence.mjs'
import { answerSplit } from './helpers/splitSchedule.mjs'

const settle = () => new Promise((resolve) => setImmediate(resolve))
const failure = (status, message = '실패') => Object.assign(new Error(message), { status })
const timedOut = (notApplied = false) => Object.assign(failure(504), { timeout: true, notApplied })
const ME = '01HZY0000000000000000000ME'
const memoryStorage = () => { const map = new Map(); return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k) } }

/** feature_record API처럼 목록은 페이지, 생성은 멱등 키, 수정·삭제는 version을 검사하는 가짜 서버. */
function fakeServer({ fail = () => null } = {}) {
  const rows = new Map(), keys = new Map(), sent = []
  let seq = 0
  const request = async (path, options = {}) => {
    const method = options.method ?? 'GET', body = options.body ? JSON.parse(options.body) : undefined
    sent.push({ method, path, body, key: options.headers?.['Idempotency-Key'] })
    const forced = fail({ method, path, body, count: sent.length })
    if (forced) throw forced
    const [base, query] = path.split('?'), params = new URLSearchParams(query), id = decodeURIComponent(base.split('/')[3] ?? '')
    if (method === 'GET' && !id) {
      const page = Number(params.get('page') ?? 0), size = Number(params.get('size') ?? 20), all = [...rows.values()]
      return { items: all.slice(page * size, page * size + size), page, size, total: all.length }
    }
    if (method === 'POST' && path.endsWith('/split')) {
      const [status, data] = answerSplit({ rows, keys, id, key: options.headers?.['Idempotency-Key'], body, nextId: () => 's' + ++seq })
      if (status >= 400) throw failure(status)
      return data
    }
    if (method === 'POST') {
      const key = options.headers?.['Idempotency-Key']
      // 실제 서버(IdempotencyKeys)처럼 같은 키·같은 내용이면 처음 만든 행(지워졌으면 404), 다른 내용이면 409
      const first = key && keys.get(key)
      if (first) {
        if (first.body !== options.body) throw failure(409, '같은 요청 키로 다른 내용을 보냈습니다.')
        if (!rows.has(first.id)) throw failure(404)
        return { ...rows.get(first.id) }
      }
      const row = { ...body, id: 's' + ++seq, version: 1 }
      rows.set(row.id, row)
      if (key) keys.set(key, { id: row.id, body: options.body })
      return { ...row }
    }
    const row = rows.get(id)
    if (!row) throw failure(404)
    if (method === 'GET') return { ...row }
    const version = Number(params.get('version') ?? body?.version)
    if (version !== row.version) throw failure(409)
    if (method === 'DELETE') { rows.delete(id); return null }
    const saved = { ...body, id, version: row.version + 1 }
    delete saved.version; saved.version = row.version + 1
    rows.set(id, saved)
    return { ...saved }
  }
  return { rows, sent, request }
}
const weekly = () => makeRecurrence({ frequency: 'daily', count: 10 })
const schedule = (extra = {}) => ({ title: '회의', body: '', category: '업무', startDate: '2026-11-20', endDate: '2026-11-20', startTime: '10:00', endTime: '11:00', color: '#2f5d46', attendeeIds: [], recurrence: weekly(), ...extra })

test('일정 서버 값은 화면이 쓰는 파생 값(time·date·tag·state)을 갖고, 요청 본문은 서버 허용 필드만 보낸다', () => {
  const local = scheduleFromServer({ id: 's1', version: 2, ...schedule({ attendeeIds: ['01ACCOUNT'] }), createdAt: 'x', updatedAt: 'y' })
  assert.deepEqual([local.time, local.date, local.tag, local.state], ['10:00', '2026-11-20 10:00', '업무', '예정'])
  const body = scheduleBody({ ...local, title: ' 회의 v2 ', attendeeIds: ['01ACCOUNT', 7] })
  assert.deepEqual(Object.keys(body).sort(), ['attendeeIds', 'body', 'category', 'color', 'endDate', 'endTime', 'recurrence', 'startDate', 'startTime', 'title'])
  assert.equal(body.title, '회의 v2')
  assert.deepEqual(body.attendeeIds, ['01ACCOUNT'], '주소록 연락처(숫자 ID)는 계정이 아니라 보내지 않는다')
})

test('페이지로 나뉜 목록은 끝까지 모아 한 목록으로 돌려준다', async () => {
  const server = fakeServer()
  for (let i = 0; i < 150; i++) await server.request('/api/schedules', { method: 'POST', body: JSON.stringify(schedule({ title: '일정 ' + i })) })
  server.sent.length = 0
  const rows = await createRecordClient({ request: server.request, path: '/api/schedules', paged: true }).list()
  assert.equal(rows.length, 150)
  assert.deepEqual(server.sent.map((entry) => entry.path), ['/api/schedules?page=0&size=100', '/api/schedules?page=1&size=100', '/api/schedules?page=0&size=100']) // 끝은 첫 쪽 확인
})

const OTHER = '01HZY000000000000000000YOU'
/** 나누기를 되풀이해 보내는 저장소. next에 넣은 것은 다음 split 요청 하나를 바꾼다. applied면 서버에는 반영하고 던져 응답 유실을 만든다. */
async function splitter({ owner = ref(ME) } = {}) {
  const server = fakeServer(), next = [], puts = []
  const request = async (path, options = {}) => {
    const step = path.endsWith('/split') ? next.shift() : options.method === 'PUT' ? puts.shift() : null
    if (step?.applied) await server.request(path, options)
    else if (step?.error) server.sent.push({ method: options.method, path, body: JSON.parse(options.body), key: options.headers?.['Idempotency-Key'] })
    if (step?.error) throw step.error
    return server.request(path, options)
  }
  const store = createScheduleStore({ local: ref([]), request, owner: () => owner.value })
  await settle()
  const original = await store.create(schedule())
  server.sent.length = 0
  const split = (extra = {}, date = '2026-11-23', from = original) => {
    const parts = splitRecurrence(from, date)
    return store.split(from, parts.head, { ...from, ...parts.tail, title: '바뀐 회의', ...extra }, date).catch((error) => error)
  }
  return {
    server, store, original, split, next, puts, owner,
    /** 보낸 나누기의 키. */
    keys: () => server.sent.filter((entry) => entry.path.endsWith('/split')).map((entry) => entry.key),
    sent: () => server.sent.splice(0).map(({ method, path }) => method + (path.endsWith('/split') ? ' split' : path.includes('?') ? ' list' : '')),
    tails: () => [...server.rows.values()].filter((row) => row.id !== original.id),
  }
}
const lost = () => ({ applied: true, error: new TypeError('Failed to fetch') })

test('"이 회차부터" 나누기는 요청 하나로 원래 일정과 새 일정을 함께 바꾸고 목록에 넣는다', async () => {
  const t = await splitter()
  const { original, tail } = await t.split()
  assert.deepEqual(t.server.sent.map(({ method, path, body }) => [method, path, body.version, body.date]), [['POST', '/api/schedules/s1/split', 1, '2026-11-23']])
  assert.ok(t.keys()[0])
  assert.deepEqual(Object.keys(t.server.sent[0].body).sort(), ['date', 'tail', 'version'])
  assert.equal('id' in t.server.sent[0].body.tail || 'version' in t.server.sent[0].body.tail, false)
  assert.deepEqual([original.id, original.version, original.recurrence.until, original.time], ['s1', 2, '2026-11-22', '10:00'])
  assert.deepEqual([tail.id, tail.title, tail.date], ['s2', '바뀐 회의', '2026-11-23 10:00'])
  assert.deepEqual(t.store.list.value.map((row) => [row.id, row.version]), [['s2', 1], ['s1', 2]])
  t.store.stop()
})

test('결과를 모르는 나누기는 몇 번을 다시 저장해도 처음 키로 확인해 새 일정이 하나다', async () => {
  for (const error of [() => new TypeError('Failed to fetch'), () => timedOut(), () => failure(500)]) {
    const t = await splitter()
    t.next.push({ applied: true, error: error() }, { error: error() }, { error: error() })
    for (let i = 0; i < 3; i++) assert.ok((await t.split()) instanceof Error)
    assert.equal(t.store.pendingSplit('s1', { date: '2026-11-23', tail: { title: '다른 글' } }).edited, true)
    const { tail } = await t.split()
    assert.equal(tail.id, 's2')
    assert.deepEqual([t.tails().length, new Set(t.keys()).size], [1, 1])
    // 원래 일정을 다시 읽어 version이 올랐어도 처음 보낸 본문 그대로 나간다
    assert.deepEqual([...new Set(t.server.sent.map((entry) => entry.body.version))], [1])
    assert.equal(t.store.list.value.length, 2)
    assert.equal(t.store.pendingSplit('s1', { date: '2026-11-23', tail: {} }), null)
    t.store.stop()
  }
})

test('결과를 모른 뒤 내용을 고쳐 저장하면 처음 것을 확인한 다음 그 새 일정을 고친다', async () => {
  const t = await splitter()
  t.next.push(lost())
  await t.split()
  // 고치기가 막히거나 응답을 잃어도 원래 일정의 비교 화면을 열지 않고, 다음 저장이 이어서 고친다
  t.puts.push({ error: failure(409) }, { ...lost() })
  const blocked = await t.split({ title: '고친 회의' })
  assert.deepEqual([blocked.status, blocked.kind, blocked.latest], [409, 'server', undefined])
  assert.ok((await t.split({ title: '고친 회의' })) instanceof Error)
  const { tail } = await t.split()
  assert.deepEqual(t.tails().map((row) => [row.id, row.title]), [['s2', '바뀐 회의']], '처음 내용으로 되돌려 적어도 다시 고친다')
  assert.equal(tail.version, t.tails()[0].version)
  assert.equal(new Set(t.keys()).size, 1)
  assert.equal(t.server.rows.get('s1').version, 2, '원래 일정은 한 번만 바뀐다')
  t.store.stop()
})

test('결과를 모른 뒤 나누는 날짜를 바꾸면 처음 새 일정을 고치지 않고, 이미 나뉘어 있으면 비교하게 한다', async () => {
  const t = await splitter()
  t.next.push(lost())
  await t.split()
  const error = await t.split({}, '2026-11-25')
  assert.deepEqual([error.status, error.kind, error.latest.id, error.latest.version], [409, 'conflict', 's1', 2])
  assert.deepEqual(t.tails().map((row) => [row.id, row.startDate]), [['s2', '2026-11-23']])
  assert.equal(new Set(t.keys()).size, 2)
  assert.equal(t.sent().includes('PUT'), false)
  t.store.stop()
})

test('서버에 닿지 않은 나누기 뒤에 다른 날짜로 나누면 지금 고른 날짜로만 나뉜다', async () => {
  const t = await splitter()
  t.next.push({ error: new TypeError('Failed to fetch') })
  await t.split({ title: '앞 입력' })
  const { original, tail } = await t.split({ title: '지금 입력' }, '2026-11-25')
  assert.deepEqual([original.recurrence.until, tail.title, tail.startDate], ['2026-11-24', '지금 입력', '2026-11-25'])
  assert.deepEqual([t.tails().length, t.server.sent.map((entry) => entry.body.date)], [1, ['2026-11-23', '2026-11-25']])
  t.store.stop()
})

test('다시 저장하는 사이 다른 기기가 새 일정을 고쳤으면 덮지 않고 비교하게 한다. 같은 내용이면 저장된 것이다', async () => {
  for (const same of [false, true]) {
    const t = await splitter()
    t.next.push(lost())
    await t.split()
    Object.assign(t.server.rows.get('s2'), { body: '다른 기기의 메모', version: 2, ...(same ? { body: '', title: '고친 회의' } : {}) })
    const result = await t.split({ title: '고친 회의' })
    assert.equal(t.sent().includes('PUT'), false)
    if (same) assert.equal(result.tail.title, '고친 회의')
    else assert.deepEqual([result.kind, result.latest.id, result.latest.version], ['conflict', 's1', 2])
    assert.equal(t.server.rows.get('s2').body, same ? '' : '다른 기기의 메모')
    assert.equal(t.tails().length, 1)
    t.store.stop()
  }
})

test('새 일정을 고치는 요청이 반영된 뒤 다음 고치기가 거절돼도, 내가 고친 것이므로 비교 없이 이어서 저장한다', async () => {
  const t = await splitter()
  t.next.push(lost())
  await t.split()
  t.puts.push({ ...lost() }, { error: failure(400) })
  await t.split({ title: '고친 회의 ' })
  await t.split({ title: '거절된 회의' })
  const { tail } = await t.split({ title: '마지막 회의' })
  assert.deepEqual([tail?.title, t.tails().map((row) => row.title)], ['마지막 회의', ['마지막 회의']])
  t.store.stop()
})

test('편집 창을 다시 연 뒤에는 처음 요청을 다시 보내지 않고 지금 입력을 새 키로 보낸다', async () => {
  for (const applied of [false, true]) {
    const t = await splitter()
    t.next.push(applied ? lost() : { error: new TypeError('Failed to fetch') })
    await t.split({ title: '앞 입력' })
    assert.equal(t.store.forgetSplit('s1'), true, '결과를 모르는 요청을 잊었다고 알린다')
    assert.equal(t.store.forgetSplit('s1'), false)
    const result = await t.split({ title: '지금 입력' })
    assert.equal(new Set(t.keys()).size, 2)
    assert.equal(t.sent().includes('PUT'), false)
    assert.deepEqual([result.kind, t.tails().map((row) => row.title)], applied ? ['conflict', ['앞 입력']] : [undefined, ['지금 입력']])
    t.store.stop()
  }
})

test('나누기가 409면 최신 일정을 주고 아무것도 만들지 않는다. 비교 화면에서 최신 기준을 고르면 새 키로 보낸다', async () => {
  // 처음 요청이 반영되지 않은 채 다른 기기가 고쳤다
  const t = await splitter()
  t.next.push({ error: new TypeError('Failed to fetch') })
  await t.split()
  t.server.rows.set('s1', { ...t.server.rows.get('s1'), title: '남이 고침', version: 2 })
  const error = await t.split()
  assert.deepEqual([error.kind, error.latest.title, error.latest.version, t.tails()], ['conflict', '남이 고침', 2, []])
  assert.equal(t.store.list.value[0].title, '남이 고침')
  const { tail } = await t.split({}, '2026-11-23', error.latest)
  assert.equal(tail.id, 's2')
  assert.deepEqual([new Set(t.keys()).size, t.tails().length], [2, 1])
  t.store.stop()
})

test('다시 보낸 요청이 400으로 거절되면 새 키로 지금 입력을 보내고, 401·429·503이면 처음 키를 계속 쓴다', async () => {
  const never = await splitter()
  never.next.push({ error: new TypeError('Failed to fetch') }, { error: failure(400) })
  await never.split()
  assert.equal((await never.split({ title: '고친 회의' })).tail.title, '고친 회의')
  assert.equal(new Set(never.keys()).size, 2)
  never.store.stop()
  for (const error of [failure(401), failure(429), failure(503), timedOut(true)]) {
    const t = await splitter()
    t.next.push(lost(), { error })
    await t.split()
    assert.equal(await t.split(), error)
    assert.equal((await t.split()).tail.id, 's2')
    assert.deepEqual([new Set(t.keys()).size, t.tails().length], [1, 1])
    t.store.stop()
  }
})

test('처음 요청이 확실히 거절되면 다음 저장은 새 키를 쓴다', async () => {
  for (const error of [failure(400), failure(401), failure(409), timedOut(true)]) {
    const t = await splitter()
    t.next.push({ error })
    await t.split()
    assert.equal((await t.split()).tail.id, 's2')
    assert.equal(new Set(t.keys()).size, 2)
    t.store.stop()
  }
})

test('나누기의 404는 원래 일정을 다시 읽어 없을 때만 삭제된 것이다. 읽지 못하거나 405면 저장 실패다', async () => {
  const kinds = {}
  for (const name of ['있음', '없음', '못 읽음', '405']) {
    const t = await splitter(), read = t.server.request
    t.next.push({ error: failure(name === '405' ? 405 : 404) })
    if (name === '없음') t.server.rows.delete('s1')
    if (name === '못 읽음') t.server.request = async (path, options) => { if (path === '/api/schedules/s1') throw failure(503); return read(path, options) }
    kinds[name] = [(await t.split()).kind, t.store.list.value.length]
    t.store.stop()
  }
  assert.deepEqual(kinds, { '있음': ['server', 1], '없음': ['notFound', 0], '못 읽음': ['server', 1], '405': ['server', 1] })
})

test('저장된 뒤 새 일정이나 원래 일정이 지워졌으면 같은 입력은 저장된 것으로 끝낸다', async () => {
  for (const gone of [['s2'], ['s1'], ['s1', 's2']]) {
    const t = await splitter()
    t.next.push(lost())
    await t.split()
    for (const id of gone) t.server.rows.delete(id)
    const result = await t.split()
    await settle()
    assert.deepEqual([result.original?.id, result.tail?.id], ['s1', 's2'].map((id) => (gone.includes(id) ? undefined : id)))
    assert.deepEqual(t.store.list.value.map((row) => row.id).sort(), ['s1', 's2'].filter((id) => !gone.includes(id)))
    t.store.stop()
  }
})

test('새 일정이 지워진 뒤 고친 입력은 저장 실패로 알리고, 다음 저장은 지금 입력으로 다시 나눈다', async () => {
  const t = await splitter()
  t.next.push(lost())
  await t.split()
  t.server.rows.delete('s2')
  assert.equal((await t.split({ title: '고친 회의' })).kind, 'server')
  assert.equal((await t.split({ title: '고친 회의' })).kind, 'conflict', '원래 일정은 이미 나뉘어 비교하게 된다')
  assert.equal(new Set(t.keys()).size, 2)
  t.store.stop()
})

test('나누는 중에는 같은 일정의 다른 저장을 보내지 않고, 다른 일정은 막지 않는다', async () => {
  const t = await splitter()
  const other = await t.store.create(schedule({ title: '다른 일정' }))
  const results = await Promise.all([t.split(), t.split(), t.store.update(t.original, { title: '겹침' }).catch((error) => error), t.store.update(other, { title: '고침' })])
  assert.deepEqual([results[0].tail.id, results[1].kind, results[2].kind, results[3].title], ['s3', 'busy', 'busy', '고침'])
  assert.equal(t.keys().length, 1)
  t.store.stop()
})

test('계정을 바꾼 뒤에는 앞 계정의 키를 쓰지 않고, 돌아오면 다시 쓴다. 보관했던 것을 되돌리면 처음 키부터 나간다', async () => {
  const t = await splitter()
  t.next.push(lost())
  await t.split()
  const sent = t.store.pendingSplit('s1', { date: '2026-11-23', tail: {} })
  t.owner.value = OTHER
  await settle()
  assert.equal(t.store.pendingSplit('s1', { date: '2026-11-23', tail: {} }), null)
  await t.split({ title: '다른 계정' })
  t.owner.value = ME
  await settle()
  await t.split()
  const [mine, yours, again] = t.keys()
  assert.notEqual(yours, mine)
  assert.equal(again, mine)
  // 새로 고쳐 기억을 잃은 화면
  t.store.restoreSplit('s1', JSON.parse(JSON.stringify(sent)))
  assert.equal((await t.split()).tail.id, 's2')
  assert.deepEqual([t.keys().at(-1), t.tails().length], [mine, 1])
  t.store.stop()
})

test('로그아웃 상태 나누기는 이 브라우저 목록에서 한 번에 바꾼다', async () => {
  const local = ref([{ id: 1, ...schedule(), time: '10:00', date: '2026-11-20 10:00', tag: '업무', state: '예정' }])
  const store = createScheduleStore({ local, request: async () => assert.fail('서버를 부르지 않는다'), owner: () => '' })
  const split = splitRecurrence(local.value[0], '2026-11-23')
  const { original, tail } = await store.split(local.value[0], split.head, { ...local.value[0], ...split.tail, title: '바뀐 회의' }, '2026-11-23')
  assert.deepEqual([original.id, tail.id], [1, 2])
  assert.deepEqual(local.value.map((row) => row.title), ['바뀐 회의', '회의'])
  assert.deepEqual(local.value[1].recurrence, split.head)
  store.stop()
})

test('UT-124 종료가 시작보다 빠른 일정을 서버가 400으로 거절하면 메시지를 종료 입력란 옆에 붙이고 입력을 남긴다', async () => {
  const server = fakeServer({ fail: ({ method }) => (method === 'PUT' ? failure(400, '일정 종료는 시작 이후, 최대 366일입니다.') : null) })
  const store = createScheduleStore({ local: ref([]), request: server.request, owner: () => ME })
  await settle()
  const original = await store.create(schedule())
  const draft = { ...original, endTime: '09:00' }
  const saving = createSaveState({ fields: { title: ['제목'], end: ['종료'] } })
  const result = await saving.run(() => store.update(original, draft))
  assert.equal(result.ok, false)
  assert.deepEqual([saving.state.field, saving.state.fieldMessage], ['end', '일정 종료는 시작 이후, 최대 366일입니다.'])
  assert.equal(draft.endTime, '09:00')
  assert.equal(server.rows.get(original.id).endTime, '11:00')
  store.stop()
})

test('로컬 일정 이전: 시연 일정은 날짜가 달라도 제목·시각이 같으면 빼고, 주소록 참석자는 빼고 수를 알린다', async () => {
  const server = fakeServer()
  const seeds = [{ id: 1, title: '디자인 싱크 미팅', startDate: '2026-11-01', startTime: '11:00', endTime: '12:00' }]
  const local = ref([
    { id: 1, ...schedule({ title: '디자인 싱크 미팅', startDate: '2026-11-18', endDate: '2026-11-18', startTime: '11:00', endTime: '12:00' }) },
    { id: 3, ...schedule({ title: '내 일정', attendeeIds: [2, 5] }) },
  ])
  const owner = ref(ME)
  const store = createScheduleStore({ local, request: server.request, owner: () => owner.value })
  const migration = createLocalMigration({ owner: () => owner.value, storage: memoryStorage(), entries: [store.migrationEntry({ label: '일정', seeds })] })
  await settle()
  assert.deepEqual(migration.candidates.value.map((group) => [group.label, group.items.length, group.droppedAttendees]), [['일정', 1, 2]])
  await migration.run()
  assert.equal(migration.state.moved, 1)
  const [row] = server.rows.values()
  assert.deepEqual([row.title, row.attendeeIds], ['내 일정', []])
  assert.equal(server.sent.find((entry) => entry.method === 'POST').key, 'local:event:3')
  assert.deepEqual(local.value.map((item) => item.id), [1])
  store.stop(); migration.stop()
})
