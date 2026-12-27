// 일정 화면의 서버 연결(PR-07 4단계)을 검사한다. 값 변환, 페이지 목록, "이 회차부터" 분할의 두 요청, 400 입력란, 로컬 일정 이전(UT-124).
import test from 'node:test'
import assert from 'node:assert/strict'
import { computed, ref } from 'vue'
import { createScheduleStore, scheduleFromServer, scheduleBody } from '../src/features/records/scheduleStore.mjs'
import { createRecordClient } from '../src/features/records/recordClient.mjs'
import { createLocalMigration } from '../src/features/records/localMigration.mjs'
import { createSaveState } from '../src/features/records/saveState.mjs'
import { makeRecurrence, splitRecurrence } from '../src/utils/recurrence.mjs'

const settle = () => new Promise((resolve) => setImmediate(resolve))
const failure = (status, message = '실패') => Object.assign(new Error(message), { status })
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

test('"이 회차부터" 분할은 새 일정을 먼저 만들고 원래 일정을 고친다', async () => {
  const server = fakeServer()
  const store = createScheduleStore({ local: ref([]), request: server.request, owner: () => ME })
  await settle()
  const original = await store.create(schedule())
  const split = splitRecurrence(original, '2026-11-23')
  const created = await store.split(original, split.head, { ...original, ...split.tail, title: '바뀐 회의' })
  assert.deepEqual(server.sent.slice(-2).map((entry) => entry.method), ['POST', 'PUT'])
  assert.equal(server.rows.size, 2)
  assert.equal(server.rows.get(original.id).recurrence.until ?? server.rows.get(original.id).recurrence.count, split.head.until ?? split.head.count)
  assert.equal(created.title, '바뀐 회의')
  assert.deepEqual(store.list.value.map((row) => row.title).sort(), ['바뀐 회의', '회의'])
  store.stop()
})

test('분할에서 원래 일정 수정이 실패하면 만든 일정을 지워 회차가 겹치지 않게 하고, 지우지도 못하면 알린다', async () => {
  let failPut = true
  const server = fakeServer({ fail: ({ method }) => (method === 'PUT' && failPut ? failure(409) : null) })
  const store = createScheduleStore({ local: ref([]), request: server.request, owner: () => ME })
  await settle()
  const original = await store.create(schedule())
  const split = splitRecurrence(original, '2026-11-23')
  const error = await store.split(original, split.head, { ...original, ...split.tail }).catch((e) => e)
  assert.equal(error.kind, 'conflict')
  assert.equal(server.rows.size, 1, '만든 일정을 지웠다')
  assert.equal(error.orphan, undefined)
  assert.deepEqual(store.list.value.map((row) => row.id), [original.id])
  const stuck = fakeServer({ fail: ({ method }) => (method === 'PUT' ? failure(503) : method === 'DELETE' ? new TypeError('Failed to fetch') : null) })
  const other = createScheduleStore({ local: ref([]), request: stuck.request, owner: () => ME })
  await settle()
  const base = await other.create(schedule())
  const parts = splitRecurrence(base, '2026-11-23')
  const orphaned = await other.split(base, parts.head, { ...base, ...parts.tail }).catch((e) => e)
  assert.equal(orphaned.kind, 'server')
  assert.ok(orphaned.orphan, '지우지 못한 새 일정을 알린다')
  failPut = false
  store.stop(); other.stop()
})

const timedOut = (notApplied = false) => Object.assign(failure(504, '시간 초과'), { timeout: true, notApplied })
const offline = () => { throw new TypeError('Failed to fetch') }
/**
 * 원래 일정 수정(PUT)이 error()로 끝나는 분할. applied면 서버에는 반영한 뒤에 끝난다.
 * after(rows)는 그때 서버에서 일어난 일이고, list(read, store)는 그 뒤의 목록 읽기를 대신한다.
 */
async function lateSplit({ applied = false, error = timedOut, after = () => {}, list, owner = ref(ME), server = fakeServer() } = {}) {
  let late = false, store
  const request = async (path, options) => {
    if (options?.method === 'PUT') {
      if (applied) await server.request(path, options)
      else server.sent.push({ method: 'PUT', path })
      late = true
      after(server.rows)
      throw error()
    }
    if (late && list && !options?.method && path.includes('?')) return list(() => server.request(path, options), store)
    return server.request(path, options)
  }
  store = createScheduleStore({ local: ref([]), request, owner: () => owner.value })
  await settle()
  const original = await store.create(schedule())
  const split = splitRecurrence(original, '2026-11-23')
  const result = await store.split(original, split.head, { ...original, ...split.tail, title: '바뀐 회의' }).catch((e) => e)
  // 원래 일정 수정 뒤에 보낸 것. 충돌 때 최신 값 한 건을 읽는 것은 분할의 확인이 아니라 뺀다
  const afterPut = () => server.sent.slice(server.sent.findIndex((entry) => entry.method === 'PUT') + 1).filter((entry) => entry.method !== 'GET' || entry.path.includes('?')).map((entry) => entry.method)
  return { server, store, original, split, result, afterPut }
}

test('분할의 원래 일정 수정이 시간 초과여도 서버에 반영됐으면 새 일정을 남기고 성공으로 돌려준다', async () => {
  // 서버가 돌려주는 규칙은 필드 순서·빈 값이 다를 수 있고, 남은 앞부분에 다른 기기의 쉬는 날이 더해졌을 수 있다
  const after = (rows) => {
    const row = rows.get('s1')
    row.recurrence = Object.fromEntries(Object.entries({ ...row.recurrence, exceptions: [{ date: '2026-11-21', action: 'skip' }] }).reverse().filter(([, value]) => value !== '' && value.length !== 0))
  }
  const { server, store, result, afterPut } = await lateSplit({ applied: true, after })
  assert.equal(result instanceof Error, false)
  assert.equal(result.id, 's2')
  assert.equal(server.rows.size, 2, '새 일정을 남긴다')
  assert.deepEqual(afterPut(), ['GET'])
  assert.equal(store.list.value.find((row) => row.id === 's1').recurrence.until, '2026-11-22', '목록도 잘린 원래 일정을 보인다')
})

test('분할의 시간 초과 뒤 반영되지 않았으면(그대로·없음·다른 내용) 다시 읽은 다음에 새 일정을 지우고 오류를 던진다', async () => {
  const cases = {
    '그대로': () => {},
    '없음': (rows) => rows.delete('s1'),
    '다른 날에 끝남': (rows) => Object.assign(rows.get('s1').recurrence, { endMode: 'until', until: '2026-11-25' }),
    '자른 날 뒤의 예외가 남음': (rows) => Object.assign(rows.get('s1').recurrence, { endMode: 'until', until: '2026-11-22', exceptions: [{ date: '2026-11-25', action: 'skip' }] }),
  }
  for (const [name, after] of Object.entries(cases)) {
    const { server, result, afterPut } = await lateSplit({ after })
    assert.equal(result.timeout, true, name)
    assert.equal(result.orphan, undefined, name)
    assert.ok(!server.rows.has('s2'), name)
    assert.deepEqual(afterPut(), ['GET', 'DELETE'], name)
  }
})

test('분할의 시간 초과 뒤 원래 일정을 다시 읽어 확인하지 못하면 새 일정을 지우지 않고 알린다', async () => {
  let reads = 0
  const cases = {
    '읽기 실패': offline,
    // 확인하는 읽기가 나중에 시작한 읽기에 밀려 목록이 옛 값으로 남는다
    '다른 읽기에 밀림': (read, store) => {
      if (++reads > 1) return new Promise(() => {})
      void store.reload()
      return read()
    },
  }
  for (const [name, list] of Object.entries(cases)) {
    const { server, result, afterPut } = await lateSplit({ applied: true, list })
    assert.equal(result.timeout, true, name)
    assert.equal(result.orphan?.id, 's2', name)
    assert.equal(server.rows.size, 2, name)
    assert.ok(!afterPut().includes('DELETE'), name)
  }
})

test('분할을 확인하는 동안 로그아웃하거나 계정이 바뀌면 확인하지 못한 것으로 보고 지우지 않는다', async () => {
  for (const next of ['', '01HZY000000000000000000YOU']) {
    const owner = ref(ME)
    const list = async (read) => {
      if (owner.value !== ME) return { items: [], total: 0 }
      owner.value = next
      await settle()
      return read()
    }
    const { result, afterPut } = await lateSplit({ applied: true, owner, list })
    assert.equal(result.orphan?.id, 's2', next || '로그아웃')
    assert.ok(!afterPut().includes('DELETE'), next || '로그아웃')
  }
})

test('분할의 시간 초과가 반영 안 됨(notApplied)으로 확실하면 다시 읽지 않고 새 일정을 지운다', async () => {
  const { server, result, afterPut } = await lateSplit({ error: () => timedOut(true) })
  assert.equal(result.notApplied, true)
  assert.deepEqual([...server.rows.keys()], ['s1'])
  assert.deepEqual(afterPut(), ['DELETE'])
})

test('분할은 시간 초과 말고 결과를 모르는 오류(끊김·5xx·읽지 못한 응답)도 확인한 뒤에만 새 일정을 지운다', async () => {
  const errors = { '500': () => failure(500), '502': () => failure(502), '504(프록시)': () => failure(504), '연결 끊김': () => new TypeError('Failed to fetch'), 'status 0': () => failure(0), '읽지 못한 200 응답': () => failure(200) }
  for (const [name, error] of Object.entries(errors)) {
    const applied = await lateSplit({ applied: true, error })
    assert.equal(applied.result.id, 's2', name)
    assert.deepEqual(applied.afterPut(), ['GET'], name)
    const not = await lateSplit({ error })
    assert.ok(not.result instanceof Error, name)
    assert.deepEqual(not.afterPut(), ['GET', 'DELETE'], name)
    const blind = await lateSplit({ applied: true, error, list: offline })
    assert.equal(blind.result.orphan?.id, 's2', name)
    assert.ok(!blind.afterPut().includes('DELETE'), name)
  }
})

test('분할에서 서버가 거절한 것이 확실한 오류(4xx)는 지금처럼 다시 읽지 않고 새 일정을 지운다', async () => {
  for (const status of [400, 401, 403, 404, 409, 429]) {
    const { result, afterPut } = await lateSplit({ error: () => failure(status) })
    assert.equal(result.status, status)
    assert.deepEqual(afterPut(), ['DELETE'], String(status))
  }
})

test('남은 새 일정을 다시 확인하면 반영됐을 때는 성공, 중복이면 지우고, 다른 곳에서 바뀌었거나 못 읽으면 손대지 않는다', async () => {
  const touch = (id) => (rows) => rows.set(id, { ...rows.get(id), version: 2 })
  // [이름, 반영됐는지, 그 사이 서버에서 일어난 일(null이면 계속 못 읽음), 결과, 남는 일정, DELETE를 보내는지]
  const cases = [
    ['반영됨', true, () => {}, 'saved', ['s1', 's2'], false],
    ['반영 안 됨', false, () => {}, 'removed', ['s1'], true],
    ['새 일정이 이미 없음', false, (rows) => rows.delete('s2'), 'removed', ['s1'], false],
    ['원래 일정을 다른 곳에서 고침', false, touch('s1'), 'changed', ['s1', 's2'], false],
    ['새 일정을 다른 곳에서 고침', false, touch('s2'), 'changed', ['s1', 's2'], false],
    ['원래 일정이 없음', false, (rows) => rows.delete('s1'), 'changed', ['s2'], false],
    ['또 못 읽음', false, null, '', ['s1', 's2'], false],
  ]
  for (const [name, applied, after, outcome, left, deleted] of cases) {
    let down = true
    const { server, store, original, afterPut } = await lateSplit({ applied, list: (read) => (down ? offline() : read()) })
    down = !after
    after?.(server.rows)
    assert.equal(await store.recheckSplit(original.id), outcome, name)
    assert.deepEqual([...server.rows.keys()], left, name)
    assert.equal(afterPut().includes('DELETE'), deleted, name)
    assert.equal(Boolean(store.leftover(original.id)), !['saved', 'removed'].includes(outcome), name)
  }
})

test('거절이 확실했던 분할의 남은 새 일정은 원래 일정이 어떻게 바뀌었든 중복이라 지우고, 성공으로 보지 않는다', async () => {
  const errors = { '409': () => failure(409), '400': () => failure(400), 'notApplied 시간 초과': () => timedOut(true) }
  const changes = {
    '그대로': () => {},
    '다른 곳에서 고침': (rows) => { rows.get('s1').version = 2 },
    '다른 기기가 같은 날짜에서 나눔': (rows) => { const row = rows.get('s1'); row.version = 2; Object.assign(row.recurrence, { endMode: 'until', until: '2026-11-22' }) },
    '원래 일정이 없음': (rows) => rows.delete('s1'),
  }
  for (const [code, error] of Object.entries(errors)) {
    for (const [name, change] of Object.entries(changes)) {
      let failures = 1
      const server = fakeServer({ fail: ({ method }) => (method === 'DELETE' && failures-- > 0 ? new TypeError('Failed to fetch') : null) })
      const { result, store, original } = await lateSplit({ server, error })
      assert.equal(result.orphan?.id, 's2', `${code} ${name}`)
      change(server.rows)
      assert.equal(await store.recheckSplit(original.id), 'removed', `${code} ${name}`)
      assert.ok(!server.rows.has('s2'), `${code} ${name}`)
    }
  }
})

test('남은 새 일정을 지우는 중에 다시 확인하면 지워졌다고 하지 않는다. 그 삭제가 실패하면 계속 막는다', async () => {
  for (const fails of [true, false]) {
    let finish, deletes = 0
    const server = fakeServer(), send = server.request
    server.request = async (path, options) => {
      if (options?.method === 'DELETE') {
        if (deletes++ === 0) throw new TypeError('Failed to fetch')
        await new Promise((resolve) => { finish = resolve })
        if (fails) throw new TypeError('Failed to fetch')
      }
      return send(path, options)
    }
    const { store, original } = await lateSplit({ server, error: () => failure(409) })
    const first = store.recheckSplit(original.id)
    while (!finish) await settle()
    assert.deepEqual([await store.recheckSplit(original.id), Boolean(store.leftover(original.id))], ['', true], '지우는 중')
    finish()
    assert.deepEqual([await first, Boolean(store.leftover(original.id)), server.rows.has('s2')], fails ? ['', true, true] : ['removed', false, false])
  }
})

test('목록을 다시 읽는 사이 새 일정을 직접 지우기 시작하면 막힘을 먼저 풀지 않는다', async () => {
  let gate = null, finish, deletes = 0
  const server = fakeServer(), send = server.request
  server.request = async (path, options) => {
    if (options?.method === 'DELETE') {
      if (deletes++ > 0) await new Promise((resolve) => { finish = resolve })
      throw new TypeError('Failed to fetch')
    }
    return send(path, options)
  }
  const { store, original } = await lateSplit({ server, error: () => failure(409), list: async (read) => { await gate; return read() } })
  let release
  gate = new Promise((resolve) => { release = resolve })
  const recheck = store.recheckSplit(original.id)
  await settle()
  const direct = assert.rejects(store.remove(store.state.items.find((row) => row.id === 's2')))
  while (!finish) await settle()
  release()
  assert.deepEqual([await recheck, Boolean(store.leftover(original.id)), deletes], ['', true, 2])
  finish()
  await direct
  assert.deepEqual([Boolean(store.leftover(original.id)), server.rows.has('s2')], [true, true], '그 삭제가 실패하면 계속 막는다')
})

test('다시 읽는 사이 다른 호출이 먼저 정리했으면 같은 결과를 주고, 그 뒤 새로 남은 새 일정의 막힘은 풀지 않는다', async () => {
  for (const again of [false, true]) {
    const gates = []
    let failing = true, held = false
    const server = fakeServer({ fail: ({ method }) => (method === 'DELETE' && failing ? new TypeError('Failed to fetch') : null) })
    const list = async (read) => { if (held) { held = false; await new Promise((resolve) => gates.push(resolve)) } return read() }
    const { store, original, split } = await lateSplit({ server, error: () => failure(409), list })
    failing = false
    held = true
    const slow = store.recheckSplit(original.id)
    await settle()
    assert.equal(await store.recheckSplit(original.id), 'removed')
    if (again) {
      failing = true
      await assert.rejects(store.split(original, split.head, { ...original, ...split.tail }))
      failing = false
    }
    const sent = server.sent.length
    gates[0]()
    assert.equal(await slow, again ? '' : 'removed')
    assert.deepEqual([store.leftover(original.id)?.created.id, server.sent.slice(sent).filter((entry) => entry.method === 'DELETE')], [again ? 's3' : undefined, []])
  }
})

test('남은 새 일정은 계정별로 기억해 다른 계정에는 보이지 않고, 돌아오면 남아 있다. 화면의 computed가 그 변화를 따라온다', async () => {
  const owner = ref(ME)
  let down = true
  const { store, original } = await lateSplit({ owner, applied: true, list: (read) => (down ? offline() : read()) })
  const shown = computed(() => Boolean(store.leftover(original.id)))
  assert.equal(shown.value, true)
  owner.value = '01HZY000000000000000000YOU'
  await settle()
  assert.equal(shown.value, false)
  owner.value = ME
  await settle()
  assert.equal(shown.value, true)
  down = false
  assert.equal(await store.recheckSplit(original.id), 'saved')
  assert.equal(shown.value, false)
})

test('로그아웃 상태 분할은 지금처럼 이 브라우저 목록에서 한 번에 바꾼다', async () => {
  const local = ref([{ id: 1, ...schedule(), time: '10:00', date: '2026-11-20 10:00', tag: '업무', state: '예정' }])
  const store = createScheduleStore({ local, request: async () => assert.fail('서버를 부르지 않는다'), owner: () => '' })
  const split = splitRecurrence(local.value[0], '2026-11-23')
  const created = await store.split(local.value[0], split.head, { ...local.value[0], ...split.tail, title: '바뀐 회의' })
  assert.equal(created.id, 2)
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

/** 새 일정 POST와 원래 일정 PUT을 hook으로 가로채는 나누기. hook은 send()로 서버에 반영한 뒤에 던져 응답 유실을 만든다. */
async function flakySplit({ owner = ref(ME) } = {}) {
  const server = fakeServer(), hooks = [], posted = []
  const request = async (path, options = {}) => {
    // 서버에 닿지 않고 끝난 POST의 키도 센다
    if (options.method === 'POST') posted.push(options.headers?.['Idempotency-Key'])
    const at = hooks.findIndex((hook) => hook.method === options.method)
    if (at < 0) return server.request(path, options)
    const [{ run }] = hooks.splice(at, 1)
    return run(() => server.request(path, options), options)
  }
  const store = createScheduleStore({ local: ref([]), request, owner: () => owner.value })
  await settle()
  const original = await store.create(schedule())
  server.sent.length = posted.length = 0
  const split = (extra = {}, date = '2026-11-23') => {
    const parts = splitRecurrence(original, date)
    return store.split(original, parts.head, { ...original, ...parts.tail, title: '바뀐 회의', ...extra }).catch((e) => e)
  }
  /** 다음 method 요청 하나를 error로 끝낸다. applied면 서버에는 반영한다. */
  const fail = (method, { applied = false, error = () => new TypeError('Failed to fetch') } = {}) =>
    hooks.push({ method, run: async (send) => { if (applied) await send(); throw error() } })
  const keys = () => posted
  const tails = () => [...server.rows.values()].filter((row) => row.id !== original.id)
  return { server, store, original, split, fail, keys, tails, owner, hooks }
}

test('나누기의 새 일정 응답을 잃고 같은 내용으로 다시 저장하면 같은 키를 써 하나만 생긴다', async () => {
  for (const [name, error] of Object.entries({ '끊김': () => new TypeError('Failed to fetch'), '시간 초과': () => timedOut(), '500': () => failure(500) })) {
    const t = await flakySplit()
    t.fail('POST', { applied: true, error })
    assert.ok((await t.split()) instanceof Error, name)
    const created = await t.split()
    assert.equal(created.id, t.tails()[0].id, name)
    assert.equal(t.tails().length, 1, name)
    const [first, second] = t.keys()
    assert.ok(first && first === second, name)
    assert.deepEqual(t.server.sent.map((entry) => entry.method), ['POST', 'POST', 'PUT'], name)
    assert.equal(t.server.rows.get(t.original.id).recurrence.until, '2026-11-22', name)
    assert.equal(t.store.list.value.length, 2, name)
    t.store.stop()
  }
})

test('응답을 잃은 뒤 내용이나 나누는 날짜를 고쳐 저장하면 처음 만든 일정을 확인해 그 일정을 고친다', async () => {
  for (const [extra, date, title, start] of [[{ title: '고친 회의' }, '2026-11-23', '고친 회의', '2026-11-23'], [{}, '2026-11-24', '바뀐 회의', '2026-11-24']]) {
    const t = await flakySplit()
    t.fail('POST', { applied: true })
    await t.split()
    const created = await t.split(extra, date)
    assert.deepEqual(t.tails().map((row) => [row.id, row.title, row.startDate]), [[created.id, title, start]])
    assert.equal(new Set(t.keys()).size, 1, '새 키로 만들지 않는다')
    assert.deepEqual(t.server.sent.map((entry) => entry.method), ['POST', 'POST', 'PUT', 'PUT'])
    assert.equal(created.version, t.tails()[0].version)
    t.store.stop()
  }
})

test('처음 만든 일정이 지워졌거나(404) 만들어진 적이 없으면(400) 기억을 지우고 새 키로 만든다', async () => {
  const deleted = await flakySplit()
  deleted.fail('POST', { applied: true })
  await deleted.split()
  deleted.server.rows.delete('s2')
  assert.equal((await deleted.split()).id, 's3')
  const never = await flakySplit()
  never.fail('POST')
  await never.split()
  never.fail('POST', { error: () => failure(400) })
  assert.equal((await never.split()).id, 's2')
  for (const t of [deleted, never]) {
    assert.equal(t.tails().length, 1)
    assert.equal(new Set(t.keys()).size, 2)
    t.store.stop()
  }
})

test('다시 보낸 요청이 거절돼도 첫 요청의 결과는 모르므로 같은 키를 계속 쓴다', async () => {
  const errors = { '409 처리 중': () => failure(409), '401': () => failure(401), '429': () => failure(429), 'notApplied': () => timedOut(true), '503': () => failure(503) }
  for (const [name, error] of Object.entries(errors)) {
    const t = await flakySplit()
    t.fail('POST', { applied: true })
    await t.split()
    t.fail('POST', { error })
    const rejected = await t.split()
    assert.notEqual(rejected.kind, 'conflict', name)
    assert.equal(rejected.latest, undefined, name)
    assert.equal((await t.split()).id, 's2', name)
    assert.equal(t.tails().length, 1, name)
    assert.equal(new Set(t.keys()).size, 1, name)
    t.store.stop()
  }
})

test('첫 요청이 확실히 거절됐거나 새 일정을 만든 뒤에는 다음 저장이 새 키를 쓴다', async () => {
  for (const error of [() => failure(400), () => failure(409), () => timedOut(true)]) {
    const t = await flakySplit()
    t.fail('POST', { error })
    const rejected = await t.split()
    assert.notEqual(rejected.kind, 'conflict', '새 일정에는 비교할 최신 값이 없다')
    await t.split()
    assert.equal(new Set(t.keys()).size, 2)
    t.store.stop()
  }
  // 원래 일정 수정이 거절돼 새 일정을 지운 뒤
  const t = await flakySplit()
  t.fail('PUT', { error: () => failure(400) })
  await t.split()
  await t.split()
  assert.equal(new Set(t.keys()).size, 2)
  assert.equal(t.tails().length, 1)
  t.store.stop()
})

test('처음 만든 일정을 고치다 실패해도 원래 일정의 비교 화면을 열지 않고, 다시 저장하면 하나로 끝난다', async () => {
  // 다른 곳에서 새 일정을 그사이 고쳐 409
  const conflicted = await flakySplit()
  conflicted.fail('POST', { applied: true })
  await conflicted.split()
  conflicted.hooks.push({ method: 'PUT', run: (send) => { conflicted.server.rows.get('s2').version = 2; return send() } })
  const error = await conflicted.split({ title: '고친 회의' })
  assert.deepEqual([error.status, error.kind, error.latest, error.orphan], [409, 'server', undefined, undefined])
  assert.equal(conflicted.server.rows.get('s1').version, 1, '원래 일정은 건드리지 않는다')
  await conflicted.split({ title: '고친 회의' })
  // 고친 것이 반영된 뒤 응답을 잃고, 입력을 처음 내용으로 되돌린 경우
  const reverted = await flakySplit()
  reverted.fail('POST', { applied: true })
  await reverted.split()
  reverted.fail('PUT', { applied: true })
  assert.ok((await reverted.split({ title: '고친 회의' })) instanceof Error)
  await reverted.split()
  for (const [t, title] of [[conflicted, '고친 회의'], [reverted, '바뀐 회의']]) {
    assert.deepEqual(t.tails().map((row) => row.title), [title])
    assert.equal(new Set(t.keys()).size, 1)
    assert.equal(t.store.leftover(t.original.id), undefined)
    t.store.stop()
  }
})

test('고쳐서 다시 저장한 나누기에서 원래 일정 수정이 거절되면 고친 새 일정까지 지운다', async () => {
  const t = await flakySplit()
  t.fail('POST', { applied: true })
  await t.split()
  t.hooks.push({ method: 'PUT', run: (send) => send() })
  t.fail('PUT', { error: () => failure(400) })
  assert.equal((await t.split({ title: '고친 회의' })).status, 400)
  assert.deepEqual([t.tails(), t.store.leftover(t.original.id)], [[], undefined])
  await t.split()
  assert.equal(new Set(t.keys()).size, 2)
  t.store.stop()
})

test('같은 일정의 나누기가 겹치면 하나만 보내, 늦은 쪽의 되돌리기가 새 일정을 지우지 않는다', async () => {
  const t = await flakySplit()
  t.fail('POST', { applied: true })
  await t.split()
  const [first, second] = await Promise.all([t.split(), t.split()])
  assert.deepEqual([first.id, second.kind], ['s2', 'busy'])
  assert.deepEqual(t.tails().map((row) => row.id), ['s2'])
  assert.equal(t.server.rows.get(t.original.id).recurrence.until, '2026-11-22')
  t.store.stop()
})

test('계정을 바꾼 뒤에는 앞 계정의 키를 쓰지 않고, 돌아오면 다시 쓴다', async () => {
  const t = await flakySplit()
  t.fail('POST', { applied: true })
  await t.split()
  t.owner.value = '01HZY000000000000000000YOU'
  await settle()
  await t.split({ title: '다른 계정' })
  t.owner.value = ME
  await settle()
  await t.split()
  const [mine, yours, again] = t.keys()
  assert.notEqual(yours, mine)
  assert.equal(again, mine)
  t.store.stop()
})
