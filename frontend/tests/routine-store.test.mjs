// 루틴 화면의 서버 연결(PR-07 5단계)을 검사한다. 값 변환, 이력에서 만든 최근 4주 달성률(Q-05, IM-14 3단계), 오늘 완료 저장, 로컬 루틴 이전.
import test from 'node:test'
import assert from 'node:assert/strict'
import { ref } from 'vue'
import { createRoutineStore, routineBody, routineDerived } from '../src/features/records/routineStore.mjs'
import { createLocalMigration } from '../src/features/records/localMigration.mjs'

const settle = () => new Promise((resolve) => setTimeout(resolve, 5))
const failure = (status, message = '실패') => Object.assign(new Error(message), { status })
const ME = '01HZY0000000000000000000ME'
const TODAY = '2026-11-19' // 목요일
const iso = (offset) => new Date(Date.parse(TODAY + 'T12:00:00Z') + offset * 86400000).toISOString().slice(0, 10)
const memoryStorage = () => { const map = new Map(); return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k) } }

/** 루틴 정의·이력·수행 기록 API를 흉내 내는 가짜 서버. 모든 날을 회차로 보고, 오늘 이후 미완료는 pending이다. */
function fakeServer({ fail = () => null } = {}) {
  const rows = new Map(), completions = new Map(), keys = new Map(), sent = []
  let seq = 0
  const request = async (path, options = {}) => {
    const method = options.method ?? 'GET', body = options.body ? JSON.parse(options.body) : undefined
    sent.push({ method, path, body, key: options.headers?.['Idempotency-Key'] })
    const forced = fail({ method, path, body })
    if (forced) throw forced
    const [base, query] = path.split('?'), params = new URLSearchParams(query)
    const [, , , id, sub, date] = base.split('/').map(decodeURIComponent)
    if (sub === 'history' && method === 'GET') {
      const items = []
      let done = 0, total = 0, streak = 0, best = 0
      for (let d = params.get('from'); d <= params.get('to'); d = new Date(Date.parse(d + 'T12:00:00Z') + 86400000).toISOString().slice(0, 10)) {
        const log = completions.get(id + '@' + d)
        const completed = Boolean(log?.completed)
        const status = completed ? 'done' : d >= TODAY ? 'pending' : 'missed'
        if (status === 'done') { done++; total++; streak++; best = Math.max(best, streak) } else if (status === 'missed') { total++; streak = 0 }
        items.push({ date: d, completed, status, version: log?.version ?? 0 })
      }
      return { routineId: id, items, done, total, skipped: 0, rate: total ? Math.round(100 * done / total) : 0, streak, best }
    }
    if (sub === 'history' && method === 'PUT') {
      const key = id + '@' + date, previous = completions.get(key)
      if (!previous) { const row = { completed: body.completed, version: 1 }; completions.set(key, row); return { id: key, ...row } }
      if (previous.completed === body.completed) return { id: key, ...previous }
      if (body.version !== previous.version) throw failure(409)
      Object.assign(previous, { completed: body.completed, version: previous.version + 1 })
      return { id: key, ...previous }
    }
    if (method === 'GET' && !id) { const all = [...rows.values()]; return { items: all, page: 0, size: 100, total: all.length } }
    if (method === 'POST') {
      const key = options.headers?.['Idempotency-Key']
      if (key && keys.has(key)) return { ...rows.get(keys.get(key)) }
      const row = { ...body, id: 'r' + ++seq, version: 1 }
      rows.set(row.id, row)
      if (key) keys.set(key, row.id)
      return { ...row }
    }
    const row = rows.get(id)
    if (method === 'GET') return { ...row }
    const version = Number(params.get('version') ?? body?.version)
    if (version !== row.version) throw failure(409)
    if (method === 'DELETE') { rows.delete(id); return null }
    const saved = { ...body, id, version: row.version + 1 }
    rows.set(id, saved)
    return { ...saved }
  }
  return { rows, completions, sent, request }
}
const routine = (extra = {}) => ({ title: '물 마시기', body: '', category: '건강', startDate: iso(-40), time: '08:00', duration: 10, days: [0, 1, 2, 3, 4, 5, 6], goal: { count: 8, unit: '잔' }, notify: true, reminderMinutes: 10, paused: false, ...extra })

test('루틴 요청 본문은 서버 허용 필드만 보내고, 화면 계산 값(완료·연속·이력)은 보내지 않는다', () => {
  const body = routineBody({ ...routine({ title: ' 물 ' }), id: 'r1', version: 3, done: true, streak: 4, best: 9, history: [1, 0, 0, 0, 0, 0, 0], rate4w: 80, historyLoaded: true, todayVersion: 2 })
  assert.deepEqual(Object.keys(body).sort(), ['body', 'category', 'days', 'duration', 'goal', 'notify', 'paused', 'reminderMinutes', 'startDate', 'time', 'title'])
  assert.equal(body.title, '물')
})

test('Q-05 첫 수치는 최근 4주 달성률이다. 쉬는 날과 오늘 미완료는 분모에서 빼고, 연속 기록은 보조로 쓴다', () => {
  const items = []
  for (let offset = -30; offset <= 0; offset++) {
    const date = iso(offset)
    // 4주 안: 20일 완료, 4일 놓침, 3일 쉬는 날, 오늘은 아직
    const inWindow = offset >= -27
    let status = 'done'
    if (offset === 0) status = 'pending'
    else if (inWindow && offset >= -6 && offset <= -3) status = 'missed'
    else if (inWindow && offset >= -27 && offset <= -25) status = 'skipped'
    else if (!inWindow) status = 'missed'
    items.push({ date, completed: status === 'done', status, version: status === 'done' ? 1 : 0 })
  }
  const derived = routineDerived({ items, streak: 2, best: 18 }, TODAY)
  assert.equal(derived.rate4w, Math.round(100 * 20 / 24))
  assert.deepEqual([derived.streak, derived.best, derived.done, derived.todayVersion, derived.historyLoaded], [2, 18, false, 0, true])
  // 최근 7일(금~목)을 요일 자리에 놓는다. 일(0)·월(1)·화(2)·수(3)은 완료, 금(5)·토(6)은 놓침, 목(4)=오늘은 아직
  // 최근 7일(11/13 금 ~ 11/19 목): 화(11/17)·수(11/18)만 완료, 금~월은 놓침, 오늘(목)은 아직
  assert.deepEqual(derived.history, [0, 0, 1, 1, 0, 0, 0])
})

test('로그인 상태 목록을 불러오면 루틴마다 이력을 불러와 오늘 완료·연속·4주 달성률을 채운다', async () => {
  const server = fakeServer()
  const created = await server.request('/api/routine-records', { method: 'POST', body: JSON.stringify(routine()) })
  await server.request(`/api/routine-records/${created.id}/history/${iso(-1)}`, { method: 'PUT', body: JSON.stringify({ completed: true }) })
  const store = createRoutineStore({ local: ref([]), request: server.request, owner: () => ME, today: () => TODAY })
  await store.whenSettled()
  const [row] = store.list.value
  assert.equal(row.historyLoaded, true)
  assert.equal(row.streak, 1, '어제 완료했고 오늘은 아직이라 연속 1일(서버 계산)')
  assert.ok(server.sent.some((entry) => entry.path.startsWith(`/api/routine-records/${created.id}/history?from=`)))
  store.stop()
})

test('오늘 완료는 서버 성공 뒤에만 바뀌고, 취소할 때는 이력의 수행 기록 version을 보낸다', async () => {
  const server = fakeServer()
  const created = await server.request('/api/routine-records', { method: 'POST', body: JSON.stringify(routine()) })
  const store = createRoutineStore({ local: ref([]), request: server.request, owner: () => ME, today: () => TODAY })
  await store.whenSettled()
  const pending = store.toggleToday(store.list.value[0])
  assert.equal(store.list.value[0].done, false, '응답 전에는 완료로 바꾸지 않는다')
  await pending
  assert.equal(store.list.value[0].done, true)
  const put = server.sent.filter((entry) => entry.method === 'PUT')
  assert.deepEqual(put.map((entry) => [entry.path, entry.body]), [[`/api/routine-records/${created.id}/history/${TODAY}`, { completed: true }]])
  await store.toggleToday(store.list.value[0])
  assert.deepEqual(server.sent.filter((entry) => entry.method === 'PUT').at(-1).body, { completed: false, version: 1 })
  assert.equal(store.list.value[0].done, false)
  store.stop()
})

test('다른 곳에서 먼저 바꿨으면 최신 이력으로 바꾸고 알린다. 쉬는 날 같은 400은 서버 메시지를 알린다', async () => {
  const server = fakeServer()
  const created = await server.request('/api/routine-records', { method: 'POST', body: JSON.stringify(routine()) })
  const store = createRoutineStore({ local: ref([]), request: server.request, owner: () => ME, today: () => TODAY })
  await store.whenSettled()
  await store.toggleToday(store.list.value[0])
  // 다른 기기에서 취소하고 다시 완료해 version이 3이 됐다
  server.completions.get(created.id + '@' + TODAY).version = 3
  await store.toggleToday(store.list.value[0])
  assert.match(store.notice.message, /다른 곳에서 먼저 바뀌어/)
  assert.equal(store.list.value[0].todayVersion, 3)
  const restServer = fakeServer({ fail: ({ method, path }) => (method === 'PUT' && path.includes('/history/') ? failure(400, '쉬는 날로 정한 날짜입니다. 쉬는 날을 해제한 뒤 기록해주세요.') : null) })
  await restServer.request('/api/routine-records', { method: 'POST', body: JSON.stringify(routine()) })
  const rest = createRoutineStore({ local: ref([]), request: restServer.request, owner: () => ME, today: () => TODAY })
  await rest.whenSettled()
  await rest.toggleToday(rest.list.value[0])
  assert.equal(rest.notice.message, '쉬는 날로 정한 날짜입니다. 쉬는 날을 해제한 뒤 기록해주세요.')
  assert.equal(rest.list.value[0].done, false)
  store.stop(); rest.stop()
})

test('로그아웃 상태 오늘 완료는 지금처럼 이 브라우저의 연속 기록을 바꾼다', async () => {
  const local = ref([{ id: 1, ...routine(), done: false, streak: 2, best: 5, history: [0, 0, 0, 0, 0, 0, 0] }])
  const store = createRoutineStore({ local, request: async () => assert.fail('서버를 부르지 않는다'), owner: () => '', today: () => TODAY })
  await store.toggleToday(local.value[0])
  assert.deepEqual([local.value[0].done, local.value[0].streak], [true, 3])
  store.stop()
})

test('로컬 루틴 이전: 시연 루틴은 제목·시각으로 빼고, 오늘 완료했으면 오늘 수행 기록도 옮긴다', async () => {
  const server = fakeServer()
  const owner = ref(ME)
  const seeds = [{ id: 1, title: '물 2L 마시기', time: '08:00' }]
  const local = ref([
    { id: 1, ...routine({ title: '물 2L 마시기', time: '08:00' }), done: true, streak: 12, best: 31, history: [1, 1, 1, 0, 1, 1, 1] },
    { id: 4, ...routine({ title: '저녁 독서', time: '21:00', startDate: iso(-3) }), done: true, streak: 1, best: 1, history: [0, 0, 0, 0, 1, 0, 0] },
  ])
  const store = createRoutineStore({ local, request: server.request, owner: () => owner.value, today: () => TODAY })
  const migration = createLocalMigration({ owner: () => owner.value, storage: memoryStorage(), entries: [store.migrationEntry({ label: '루틴', seeds })] })
  await store.whenSettled()
  assert.deepEqual(migration.candidates.value.map((group) => [group.label, group.items.length]), [['루틴', 1]])
  await migration.run()
  assert.equal(migration.state.moved, 1)
  const [row] = server.rows.values()
  assert.equal(row.title, '저녁 독서')
  assert.equal(server.sent.find((entry) => entry.method === 'POST').key, 'local:routine:4')
  assert.equal(server.completions.get(row.id + '@' + TODAY)?.completed, true)
  assert.deepEqual(local.value.map((item) => item.id), [1])
  store.stop(); migration.stop()
})

/** 앞서 루틴만 계정에 만들어진 뒤 오늘 완료한 로컬 루틴을 다시 옮긴다. */
async function migrateAgain(server, { completion } = {}) {
  const local = ref([{ id: 4, ...routine({ startDate: iso(-3) }), done: true }])
  const store = createRoutineStore({ local, request: server.request, owner: () => ME, today: () => TODAY })
  const migration = createLocalMigration({ owner: () => ME, storage: memoryStorage(), keptStorage: memoryStorage(), entries: [store.migrationEntry({ label: '루틴', seeds: [] })] })
  await store.whenSettled()
  const created = await server.request('/api/routine-records', { method: 'POST', headers: { 'Idempotency-Key': 'local:routine:4' }, body: JSON.stringify(routineBody(local.value[0])) })
  const key = `${created.id}@${TODAY}`
  if (completion) server.completions.set(key, completion)
  await migration.run()
  store.stop(); migration.stop()
  return { moved: migration.state.moved, failed: migration.state.failed, left: local.value.length, rows: server.rows.size, completion: server.completions.get(key) }
}
test('로컬 루틴 이전: 계정에 오늘 기록이 이미 있으면 그 값을 두고 루틴을 옮긴 것으로 센다', async () => {
  const completion = { completed: false, version: 2 }
  assert.deepEqual(await migrateAgain(fakeServer(), { completion }), { moved: 1, failed: 0, left: 0, rows: 1, completion: { completed: false, version: 2 } })
})
test('로컬 루틴 이전: 오늘 기록이 없는데 409면 옮기지 못한 것으로 세고 로컬 루틴을 남긴다', async () => {
  const server = fakeServer({ fail: ({ method, path }) => (method === 'PUT' && path.includes('/history/') ? failure(409) : null) })
  assert.deepEqual(await migrateAgain(server), { moved: 0, failed: 1, left: 1, rows: 1, completion: undefined })
})

test('PR-09 후속 3: 오늘 완료 PUT의 날짜는 주입한 오늘(계정 기준)이다', async () => {
  const server = fakeServer()
  const created = await server.request('/api/routine-records', { method: 'POST', body: JSON.stringify(routine()) })
  const accountDay = '2026-11-18' // 브라우저 달력(TODAY)보다 하루 이른 계정 날짜(하루 시작 시각 전)
  const store = createRoutineStore({ local: ref([]), request: server.request, owner: () => ME, today: () => accountDay })
  await store.whenSettled()
  await store.toggleToday(store.list.value[0])
  assert.deepEqual(server.sent.filter((entry) => entry.method === 'PUT').map((entry) => entry.path), [`/api/routine-records/${created.id}/history/${accountDay}`])
  store.stop()
})

/** 계정 정보가 정해질 때 풀리는 약속과, 풀리기 전엔 브라우저 날짜·풀린 뒤엔 계정 날짜를 돌려주는 today를 만든다(PR-09 후속 4, IMP-038 (1)). */
function gate() {
  let open = false, release
  const settled = new Promise((resolve) => { release = () => { open = true; resolve() } })
  return { settled: () => settled, today: () => (open ? '2026-12-17' : '2026-12-16'), release }
}
const historyCalls = (server) => server.sent.filter((entry) => entry.method === 'GET' && entry.path.includes('/history'))

test('PR-09 후속 4: settled 전에는 이력을 읽지 않고, 풀린 뒤 계정 날짜로 읽는다', async () => {
  const server = fakeServer()
  await server.request('/api/routine-records', { method: 'POST', body: JSON.stringify(routine()) })
  const { settled, today, release } = gate()
  const store = createRoutineStore({ local: ref([]), request: server.request, owner: () => ME, today, settled })
  await settle(); await settle()
  assert.equal(store.list.value.length, 1, '목록은 계정 정보를 기다리지 않고 읽는다')
  assert.equal(historyCalls(server).length, 0, '계정 정보 전에는 /history 요청이 없다')
  release()
  await store.whenSettled()
  const calls = historyCalls(server)
  assert.equal(calls.length, 1)
  assert.match(calls[0].path, /to=2026-12-17$/)
  store.stop()
})

test('PR-09 후속 4: settled 전에 toggleToday를 불러도 풀린 뒤 계정 날짜로 완료를 보낸다', async () => {
  const server = fakeServer()
  const created = await server.request('/api/routine-records', { method: 'POST', body: JSON.stringify(routine()) })
  const { settled, today, release } = gate()
  const store = createRoutineStore({ local: ref([]), request: server.request, owner: () => ME, today, settled })
  await settle(); await settle()
  const pending = store.toggleToday(store.list.value[0])
  await settle()
  assert.equal(server.sent.filter((entry) => entry.method === 'PUT').length, 0, '계정 정보 전에는 PUT이 없다')
  assert.equal(store.isBusy(store.list.value[0]), true, '기다리는 동안 같은 루틴의 중복 누름은 막는다')
  release()
  await pending
  assert.deepEqual(server.sent.filter((entry) => entry.method === 'PUT').map((entry) => entry.path), [`/api/routine-records/${created.id}/history/2026-12-17`])
  assert.equal(store.isBusy(store.list.value[0]), false)
  store.stop()
})

test('PR-09 후속 4: 기다리는 동안 계정이 바뀌면 완료를 보내지 않고 busy를 푼다', async () => {
  const server = fakeServer()
  await server.request('/api/routine-records', { method: 'POST', body: JSON.stringify(routine()) })
  const { settled, today, release } = gate()
  const owner = ref(ME)
  const store = createRoutineStore({ local: ref([]), request: server.request, owner: () => owner.value, today, settled })
  await settle(); await settle()
  const row = store.list.value[0]
  const pending = store.toggleToday(row)
  owner.value = null
  release()
  await pending
  assert.equal(server.sent.filter((entry) => entry.method === 'PUT').length, 0)
  assert.equal(store.isBusy(row), false)
  store.stop()
})

test('PR-09 후속 4: settled가 거부돼도(프로필 불러오기 실패) 이력 읽기와 완료는 진행한다', async () => {
  const server = fakeServer()
  const created = await server.request('/api/routine-records', { method: 'POST', body: JSON.stringify(routine()) })
  const store = createRoutineStore({ local: ref([]), request: server.request, owner: () => ME, today: () => TODAY, settled: () => Promise.reject(new Error('프로필 실패')) })
  await store.whenSettled()
  assert.equal(store.list.value[0].historyLoaded, true)
  await store.toggleToday(store.list.value[0])
  assert.deepEqual(server.sent.filter((entry) => entry.method === 'PUT').map((entry) => entry.path), [`/api/routine-records/${created.id}/history/${TODAY}`])
  store.stop()
})

test('PR-09 후속 4: settled를 주지 않으면(기본) 서울·0시 계정처럼 요청 순서가 전과 같다', async () => {
  const server = fakeServer()
  const created = await server.request('/api/routine-records', { method: 'POST', body: JSON.stringify(routine()) })
  const store = createRoutineStore({ local: ref([]), request: server.request, owner: () => ME, today: () => TODAY })
  await store.whenSettled()
  await store.toggleToday(store.list.value[0])
  const base = `/api/routine-records/${created.id}`
  assert.deepEqual(server.sent.slice(1).map((entry) => `${entry.method} ${entry.path}`), [
    'GET /api/routine-records?page=0&size=100',
    `GET ${base}/history?from=${iso(-364)}&to=${TODAY}`,
    `PUT ${base}/history/${TODAY}`,
    `GET ${base}/history?from=${iso(-364)}&to=${TODAY}`,
  ])
  store.stop()
})

/** 첫 이력 GET의 응답만 release를 부를 때까지 붙잡는다. 응답 내용은 요청 시점의 것이다. */
function holdFirstHistory(server) {
  let release, held = false
  const gatePromise = new Promise((resolve) => { release = resolve })
  const request = async (path, options) => {
    const response = server.request(path, options)
    if (!held && path.includes('/history?')) { held = true; await gatePromise }
    return response
  }
  return { request, release }
}
const putBodies = (server, from) => server.sent.slice(from).filter((entry) => entry.method === 'PUT').map((entry) => entry.body)

test('PR-09 후속 5: 기다리는 동안 이력이 도착해도 누른 의도(완료)를 뒤집지 않는다', async () => {
  const server = fakeServer()
  const created = await server.request('/api/routine-records', { method: 'POST', body: JSON.stringify(routine()) })
  await server.request(`/api/routine-records/${created.id}/history/${TODAY}`, { method: 'PUT', body: JSON.stringify({ completed: true }) })
  const history = holdFirstHistory(server)
  let wait = Promise.resolve(), open
  const store = createRoutineStore({ local: ref([]), request: history.request, owner: () => ME, today: () => TODAY, settled: () => wait })
  await settle(); await settle()
  const row = store.list.value[0]
  assert.equal(row.done, false, '이력 전 화면')
  wait = new Promise((resolve) => { open = resolve })
  const from = server.sent.length
  const pending = store.toggleToday(row)
  history.release()
  await settle()
  assert.equal(row.done, true, '누른 뒤 이력이 도착했다')
  open()
  await pending
  assert.deepEqual(putBodies(server, from), [{ completed: true, version: 1 }])
  assert.equal(store.list.value[0].done, true)
  store.stop()
})

const DAY_CHANGED = '날이 바뀌어 오늘 완료 여부를 다시 불러왔어요. 확인한 뒤 눌러 주세요.'

test('PR-09 후속 5: 화면의 값이 지난 날짜 것이면 누른 것을 보내지 않고 새 오늘을 읽은 뒤 알린다. 다시 누르면 그 version으로 보낸다', async () => {
  const server = fakeServer()
  const created = await server.request('/api/routine-records', { method: 'POST', body: JSON.stringify(routine()) })
  await server.request(`/api/routine-records/${created.id}/history/${TODAY}`, { method: 'PUT', body: JSON.stringify({ completed: true }) })
  server.completions.set(`${created.id}@${iso(1)}`, { completed: true, version: 3 })
  let day = TODAY // 반응형이 아닌 오늘(자정 지남)
  const store = createRoutineStore({ local: ref([]), request: server.request, owner: () => ME, today: () => day })
  await store.whenSettled()
  day = iso(1)
  const from = server.sent.length
  const pending = store.toggleToday(store.list.value[0])
  assert.deepEqual([store.list.value[0].done, store.list.value[0].historyLoaded], [false, false], '어제 체크는 바로 비우고 확인하는 중이 된다')
  await pending
  assert.deepEqual(putBodies(server, from), [])
  assert.equal(store.notice.message, DAY_CHANGED)
  assert.equal(store.list.value[0].done, true, '새 오늘의 값이다')
  await store.toggleToday(store.list.value[0])
  assert.deepEqual(putBodies(server, from), [{ completed: false, version: 3 }])
  assert.equal(store.notice.message, '', '409가 나지 않는다')
  assert.equal(store.list.value[0].done, false)
  store.stop()
})

test('IMP-041 (c-4): 날이 바뀐 것을 확인하면 어제 체크를 비우고 새 오늘의 이력을 읽는다. 같은 날이면 읽지 않는다', async () => {
  const server = fakeServer()
  const created = await server.request('/api/routine-records', { method: 'POST', body: JSON.stringify(routine()) })
  await server.request(`/api/routine-records/${created.id}/history/${TODAY}`, { method: 'PUT', body: JSON.stringify({ completed: true }) })
  let day = TODAY
  const store = createRoutineStore({ local: ref([]), request: server.request, owner: () => ME, today: () => day })
  await store.whenSettled()
  await store.refreshDay()
  assert.equal(historyCalls(server).length, 1)
  day = iso(1)
  const pending = store.refreshDay()
  const [row] = store.list.value
  assert.deepEqual([row.done, row.historyLoaded, store.history.state.loading], [false, false, true])
  await store.refreshDay() // 읽는 중에 다시 불러도 또 보내지 않는다
  await pending
  assert.equal(historyCalls(server).length, 2)
  assert.match(historyCalls(server)[1].path, new RegExp(`to=${iso(1)}$`))
  assert.deepEqual([row.done, row.historyLoaded], [false, true])
  store.stop()
})

test('IMP-041 (c-3): 이력을 못 읽은 루틴은 날이 바뀌면 다시 읽고, 같은 날에는 되풀이하지 않는다', async () => {
  let broken = true
  const server = fakeServer({ fail: ({ method, path }) => (broken && method === 'GET' && path.includes('/history') ? failure(500) : null) })
  await server.request('/api/routine-records', { method: 'POST', body: JSON.stringify(routine()) })
  let day = TODAY
  const store = createRoutineStore({ local: ref([]), request: server.request, owner: () => ME, today: () => day })
  await store.whenSettled()
  broken = false
  await store.refreshDay()
  assert.equal(historyCalls(server).length, 1)
  day = iso(1)
  await store.refreshDay()
  assert.equal(historyCalls(server).length, 2)
  assert.deepEqual([store.list.value[0].historyLoaded, store.historyFailed(store.list.value[0])], [true, false])
  store.stop()
})

for (const [label, oldFails] of [['늦게 온 옛 응답', false], ['늦게 온 옛 실패', true]]) {
  test(`IMP-041 (c-1): 같은 루틴의 이력은 마지막 요청 것만 쓴다(${label})`, async () => {
    const server = fakeServer()
    const created = await server.request('/api/routine-records', { method: 'POST', body: JSON.stringify(routine()) })
    let holding = false, release
    const request = async (path, options) => {
      if (!holding || !path.includes('/history?')) return server.request(path, options)
      holding = false
      const old = server.request(path, options)
      await new Promise((resolve) => { release = resolve })
      if (oldFails) throw failure(500)
      return old
    }
    const store = createRoutineStore({ local: ref([]), request, owner: () => ME, today: () => TODAY })
    await store.whenSettled()
    const [row] = store.list.value
    holding = true
    const first = store.loadHistory(row)
    await settle()
    server.completions.set(`${created.id}@${TODAY}`, { completed: true, version: 2 })
    await store.loadHistory(row)
    release()
    assert.equal(await first, undefined, '밀린 요청은 마지막 요청의 결과를 돌려준다')
    assert.deepEqual([row.done, row.todayVersion, store.historyFailed(row)], [true, 2, false])
    store.stop()
  })
}

test('PR-09 후속 5: 계정의 오늘이 뒤에 바뀌면 읽어 둔 이력을 새 범위로 한 번 다시 읽고, 로그아웃 뒤에는 읽지 않는다', async () => {
  const server = fakeServer()
  const created = await server.request('/api/routine-records', { method: 'POST', body: JSON.stringify(routine()) })
  server.completions.set(`${created.id}@${iso(1)}`, { completed: true, version: 1 })
  const day = ref(TODAY), owner = ref(ME)
  const store = createRoutineStore({ local: ref([]), request: server.request, owner: () => owner.value, today: () => day.value })
  await store.whenSettled()
  day.value = iso(1)
  await settle(); await settle()
  assert.equal(historyCalls(server).length, 2)
  assert.match(historyCalls(server)[1].path, new RegExp(`to=${iso(1)}$`))
  assert.equal(store.list.value[0].done, true)
  owner.value = null
  day.value = iso(2)
  await settle(); await settle()
  assert.equal(historyCalls(server).length, 2, '로그아웃 상태에서는 다시 읽지 않는다')
  store.stop()
})

test('PR-09 후속 5: 이력 응답을 기다리는 동안 오늘이 바뀌면 다시 읽어 옛 날짜 값을 남기지 않는다', async () => {
  const server = fakeServer()
  const created = await server.request('/api/routine-records', { method: 'POST', body: JSON.stringify(routine()) })
  server.completions.set(`${created.id}@${iso(1)}`, { completed: true, version: 1 })
  const history = holdFirstHistory(server)
  let day = TODAY
  const store = createRoutineStore({ local: ref([]), request: history.request, owner: () => ME, today: () => day })
  await settle(); await settle()
  day = iso(1)
  history.release()
  await store.whenSettled()
  assert.equal(store.list.value[0].done, true, '새 오늘 기준 값이다')
  assert.match(historyCalls(server).at(-1).path, new RegExp(`to=${iso(1)}$`))
  store.stop()
})

test('PR-09 후속 5: 완료를 누른 뒤 이력 읽기가 실패하면 PUT 없이 알리고, 연결이 돌아오면 다시 눌러 저장한다', async () => {
  let broken = true
  const server = fakeServer({ fail: ({ method, path }) => (broken && method === 'GET' && path.includes('/history') ? failure(500) : null) })
  const created = await server.request('/api/routine-records', { method: 'POST', body: JSON.stringify(routine()) })
  server.completions.set(`${created.id}@${TODAY}`, { completed: false, version: 1 })
  const store = createRoutineStore({ local: ref([]), request: server.request, owner: () => ME, today: () => TODAY })
  await store.whenSettled()
  const row = store.list.value[0]
  await store.toggleToday(row)
  assert.deepEqual(putBodies(server, 0), [])
  assert.equal(store.notice.message, '오늘 완료를 저장하지 못했어요. 연결을 확인하고 다시 눌러 주세요.')
  assert.equal(store.isBusy(row), false)
  broken = false
  await store.toggleToday(row)
  assert.deepEqual(putBodies(server, 0), [{ completed: true, version: 1 }])
  assert.equal(store.notice.message, '')
  assert.equal(store.list.value[0].done, true)
  store.stop()
})

test('PR-09 후속 5: 누른 뒤 이력을 읽는 동안 오늘이 바뀌면 새 오늘에 그 version으로 보낸다', async () => {
  let broken = true // 누를 때 아직 못 읽은 줄이게 한다
  const server = fakeServer({ fail: ({ method, path }) => (broken && method === 'GET' && path.includes('/history') ? failure(500) : null) })
  const created = await server.request('/api/routine-records', { method: 'POST', body: JSON.stringify(routine()) })
  server.completions.set(`${created.id}@${iso(2)}`, { completed: false, version: 3 })
  let day = TODAY, duringRead = null
  const request = (path, options) => {
    const response = server.request(path, options)
    if (path.includes('/history?')) { duringRead?.(); duringRead = null }
    return response
  }
  const store = createRoutineStore({ local: ref([]), request, owner: () => ME, today: () => day })
  await store.whenSettled()
  broken = false
  day = iso(1)
  duringRead = () => { day = iso(2) }
  const from = server.sent.length
  await store.toggleToday(store.list.value[0])
  assert.deepEqual(server.sent.slice(from).filter((entry) => entry.method === 'PUT').map((entry) => [entry.path, entry.body]), [[`/api/routine-records/${created.id}/history/${iso(2)}`, { completed: true, version: 3 }]])
  assert.equal(store.list.value[0].done, true)
  store.stop()
})

test('IMP-041: 다른 곳에서 삭제된 루틴은 이력이 404면 PUT 없이 삭제 안내를 보인다', async () => {
  const server = fakeServer({ fail: ({ method, path }) => (method === 'GET' && path.includes('/history') ? failure(404) : null) })
  await server.request('/api/routine-records', { method: 'POST', body: JSON.stringify(routine()) })
  const store = createRoutineStore({ local: ref([]), request: server.request, owner: () => ME, today: () => TODAY })
  await store.whenSettled()
  const row = store.list.value[0]
  await store.toggleToday(row)
  assert.deepEqual(putBodies(server, 0), [])
  assert.equal(store.notice.message, '다른 곳에서 삭제된 루틴이에요.')
  assert.equal(store.isBusy(row), false)
  store.stop()
})

const ACCOUNT_UNKNOWN = '계정 정보를 불러오지 못해 오늘 완료를 저장하지 않았어요. 다시 불러온 뒤 눌러 주세요.'

for (const [label, offset] of [['브라우저보다 뒤(LA)', -1], ['브라우저보다 앞(오클랜드)', 1]]) {
  test(`IMP-041 (a): 계정 정보를 못 불러왔으면(${label}) 완료를 보내지 않고 안내한다`, async () => {
    const server = fakeServer()
    const created = await server.request('/api/routine-records', { method: 'POST', body: JSON.stringify(routine()) })
    server.completions.set(`${created.id}@${iso(offset)}`, { completed: false, version: 1 })
    const status = ref('error')
    const store = createRoutineStore({ local: ref([]), request: server.request, owner: () => ME, today: () => TODAY, accountStatus: () => status.value })
    await store.whenSettled()
    const row = store.list.value[0], before = server.sent.length
    await store.toggleToday(row)
    assert.deepEqual(server.sent.slice(before), []) // 이력 읽기도 PUT도 없다
    assert.equal(store.notice.message, ACCOUNT_UNKNOWN)
    assert.equal(store.isBusy(row), false)
    assert.equal(store.list.value[0].done, false)
    store.stop()
  })
}

test('IMP-041 (c-5): 다시 불러오기에 성공하면(error 뒤 ready) 이전 안내가 사라지고, 그다음 클릭은 계정 날짜로 보낸다', async () => {
  const server = fakeServer({ fail: ({ method }) => (method === 'PUT' && bad ? failure(400, '루틴 회차 날짜를 확인해주세요.') : null) })
  let bad = true
  const created = await server.request('/api/routine-records', { method: 'POST', body: JSON.stringify(routine()) })
  const status = ref('ready'), day = ref(TODAY)
  const store = createRoutineStore({ local: ref([]), request: server.request, owner: () => ME, today: () => day.value, accountStatus: () => status.value })
  await store.whenSettled()
  const row = store.list.value[0]
  await store.toggleToday(row) // 서버가 날짜를 거부한 400
  assert.equal(store.notice.message, '루틴 회차 날짜를 확인해주세요.')
  status.value = 'error'
  assert.equal(store.notice.message, '루틴 회차 날짜를 확인해주세요.') // 실패로 바뀐다고 지우지 않는다
  await store.toggleToday(row)
  assert.equal(store.notice.message, ACCOUNT_UNKNOWN)
  status.value = 'loading'
  assert.equal(store.notice.message, ACCOUNT_UNKNOWN) // 불러오는 중에는 남겨 둔다
  bad = false
  day.value = iso(-1) // 다시 불러와 계정의 오늘을 알게 됐다
  status.value = 'ready'
  assert.equal(store.notice.message, '')
  await store.toggleToday(row)
  assert.deepEqual(putBodies(server, 0).slice(-1), [{ completed: true }])
  assert.equal(server.sent.filter((entry) => entry.method === 'PUT').at(-1).path, `/api/routine-records/${created.id}/history/${iso(-1)}`)
  store.stop()
})

test('IMP-041 (c-5): 실패한 적 없는 정상 상태의 재조회(loading 뒤 ready)는 안내를 지우지 않는다', async () => {
  const server = fakeServer({ fail: ({ method }) => (method === 'PUT' ? failure(400, '쉬는 날로 정한 날짜입니다.') : null) })
  await server.request('/api/routine-records', { method: 'POST', body: JSON.stringify(routine()) })
  const status = ref('ready')
  const store = createRoutineStore({ local: ref([]), request: server.request, owner: () => ME, today: () => TODAY, accountStatus: () => status.value })
  await store.whenSettled()
  await store.toggleToday(store.list.value[0])
  status.value = 'loading'
  status.value = 'ready'
  assert.equal(store.notice.message, '쉬는 날로 정한 날짜입니다.')
  store.stop()
})
