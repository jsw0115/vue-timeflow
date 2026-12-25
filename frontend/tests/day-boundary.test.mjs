// 하루 시작 시각 기준의 하루 범위, 프로필 저장 본문, 계정 전환 때 늦은 응답 폐기를 검증한다(PR-08 4단계, TS-33).
import test from 'node:test'
import assert from 'node:assert/strict'
import { ref } from 'vue'
import { createDayBoundary, dayRange, profileBody } from '../src/features/records/dayBoundary.mjs'
import { createSaveState } from '../src/features/records/saveState.mjs'

const HOUR = 3600 * 1000

test('UT-147: 하루 시작이 04:00이면 그날 04:00부터 다음 날 04:00 직전까지다', () => {
  const previous = process.env.TZ
  process.env.TZ = 'Asia/Seoul'
  try {
    const day = dayRange('2026-11-18', 4)
    assert.equal(new Date(day.start).toISOString(), '2026-11-17T19:00:00.000Z')
    assert.equal(day.end - day.start, 24 * HOUR)
    const record = Date.parse('2026-11-18T18:00:00Z') // 서울 11-19 03:00
    assert.ok(record >= day.start && record < day.end, '11-19 03:00 기록은 11-18 하루에 들어간다')
    assert.ok(record < dayRange('2026-11-19', 4).start)
    assert.ok(record >= dayRange('2026-11-19', 0).start, '자정 기준이면 11-19 기록이다')
  } finally { process.env.TZ = previous }
})

test('UT-148: 서머타임 날은 25시간·23시간이고 이웃한 날과 빈틈·겹침이 없다', () => {
  const previous = process.env.TZ
  process.env.TZ = 'America/New_York'
  try {
    assert.equal(dayRange('2026-11-01', 0).end - dayRange('2026-11-01', 0).start, 25 * HOUR)
    assert.equal(dayRange('2026-03-08', 0).end - dayRange('2026-03-08', 0).start, 23 * HOUR)
    assert.equal(dayRange('2026-10-31', 0).end, dayRange('2026-11-01', 0).start)
    assert.equal(dayRange('2026-11-01', 0).end, dayRange('2026-11-02', 0).start)
  } finally { process.env.TZ = previous }
})

test('프로필 저장은 하루 시작·시간대와 함께 이미 있는 소개를 보내 지워지지 않게 하고, 없앤 하루 모드는 보내지 않는다', () => {
  const profile = { nickname: '지수', timeZone: 'Asia/Seoul', extra: { intro: '안녕하세요', mode: 'P', dayStartHour: 0 } }
  assert.deepEqual(profileBody(profile, { timeZone: 'Asia/Seoul', dayStartHour: 4 }), { nickname: '지수', timeZone: 'Asia/Seoul', dayStartHour: 4, intro: '안녕하세요' })
  assert.deepEqual(profileBody({ nickname: '지수', extra: {} }, { timeZone: 'UTC', dayStartHour: 0 }), { nickname: '지수', timeZone: 'UTC', dayStartHour: 0 })
})

test('불러온 하루 시작·시간대를 쓰고, 저장 결과를 반영하며, 계정이 바뀐 뒤 온 응답은 버린다', async () => {
  const owner = ref('u1'), calls = []
  let release
  const request = async (url, options = {}) => {
    calls.push({ url, method: options.method ?? 'GET', body: options.body && JSON.parse(options.body) })
    if (options.method === 'PUT') return { nickname: '지수', timeZone: 'Asia/Seoul', extra: { dayStartHour: JSON.parse(options.body).dayStartHour } }
    if (owner.value === 'slow') await new Promise((resolve) => { release = resolve })
    return { nickname: '지수', timeZone: 'Asia/Seoul', extra: { dayStartHour: 2 } }
  }
  const boundary = createDayBoundary({ request, owner: () => owner.value })
  await boundary.load()
  assert.equal(boundary.state.startHour, 2)
  await boundary.save({ timeZone: 'Asia/Seoul', dayStartHour: 4 })
  assert.equal(boundary.state.startHour, 4)
  assert.deepEqual(calls.slice(1), [{ url: '/api/user/profile', method: 'GET', body: undefined }, { url: '/api/user/profile', method: 'PUT', body: { nickname: '지수', timeZone: 'Asia/Seoul', dayStartHour: 4 } }], '저장 직전에 다시 읽는다')

  owner.value = 'slow'
  const slow = boundary.load()
  owner.value = null
  await boundary.load()
  release()
  await slow
  assert.equal(boundary.state.status, 'idle')
  assert.equal(boundary.state.startHour, 0, '로그아웃 뒤 이전 계정의 늦은 응답을 반영하지 않는다')
  await assert.rejects(boundary.save({ timeZone: 'UTC', dayStartHour: 1 }), /불러온 뒤에/)
})

test('PR-09 후속 3: today는 계정 시간대·하루 시작 시각 기준이고, 계정을 불러오기 전에는 브라우저 날짜다', async () => {
  const now = new Date('2026-12-16T13:00:00Z') // 오클랜드(UTC+13) 12-17 02:00, 서울 12-16 22:00
  const boundary = createDayBoundary({ request: async () => ({ nickname: '지수', timeZone: 'Pacific/Auckland', extra: { dayStartHour: 4 } }), owner: () => 'u1' })
  const pad = (n) => String(n).padStart(2, '0')
  const browserDay = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
  assert.equal(boundary.today(now), browserDay, '불러오기 전에는 브라우저 시간대·시작 0시')
  await boundary.load()
  assert.equal(boundary.today(now), '2026-12-16', '시작 4시이므로 12-17 02:00은 아직 12-16이다')
  assert.equal(boundary.today(new Date('2026-12-16T15:30:00Z')), '2026-12-17', '오클랜드 12-17 04:30은 12-17이다')
})

test('PR-09 후속 4: settled는 마지막 load가 끝날 때까지 기다리고, 실패해도 거부하지 않으며, 다시 load하면 새 load를 기다린다', async () => {
  let release, calls = 0, fail = false
  const request = () => { calls++; return fail ? Promise.reject(new Error('down')) : new Promise((resolve) => { release = () => resolve({ nickname: '지수', timeZone: 'Pacific/Auckland', extra: { dayStartHour: 0 } }) }) }
  const boundary = createDayBoundary({ request, owner: () => 'u1' })
  const first = boundary.settled() // 첫 load 전이면 settled가 load를 시작해 기다린다
  release(); await first
  const loading = boundary.load()
  let done = false
  const waited = boundary.settled().then(() => { done = true })
  await new Promise((resolve) => setTimeout(resolve, 5))
  assert.equal(done, false, '프로필 응답 전에는 풀리지 않는다')
  release(); await loading; await waited
  assert.equal(boundary.state.timeZone, 'Pacific/Auckland')
  fail = true
  await boundary.load()
  await boundary.settled() // 실패(status error)여도 거부하지 않고 풀린다
  assert.equal(boundary.state.status, 'error')
  assert.equal(calls, 3)
  fail = false
  const again = boundary.load()
  let secondDone = false
  const secondWait = boundary.settled().then(() => { secondDone = true })
  await new Promise((resolve) => setTimeout(resolve, 5))
  assert.equal(secondDone, false, '다시 load하면 그 load를 기다린다')
  release(); await again; await secondWait
})

test('PR-09 후속 4: 계정이 없으면(로그아웃) settled는 바로 풀린다', async () => {
  const boundary = createDayBoundary({ request: async () => { throw new Error('호출되면 안 된다') }, owner: () => null })
  await boundary.load()
  await boundary.settled()
  assert.equal(boundary.state.status, 'idle')
})

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
// 끝나지 않는 대기가 시험을 멈추지 않고 실패로 보이게 상한을 둔다
const finishes = (promise) => Promise.race([promise.then(() => true), sleep(500).then(() => false)])
const auckland = { nickname: '지수', timeZone: 'Pacific/Auckland', extra: { dayStartHour: 0 } }
// 401 뒤 토큰 갱신 경로처럼 abort를 무시하고, 시험이 resolve할 때만 응답한다
function manualRequest() {
  const calls = []
  return { calls, request: (url, { signal } = {}) => new Promise((resolve) => { calls.push({ signal, resolve }) }) }
}

test('IMP-040: 프로필 응답이 없으면 시간 제한 뒤 요청을 끊고 settled가 풀려 브라우저 날짜로 진행한다', async () => {
  const { calls, request } = manualRequest()
  const boundary = createDayBoundary({ request, owner: () => 'u1', timeoutMs: 20 })
  void boundary.load()
  assert.equal(await finishes(boundary.settled()), true, '응답이 없어도 풀린다')
  assert.equal(boundary.state.status, 'error')
  assert.equal(calls[0].signal.aborted, true)
  const now = new Date()
  assert.equal(boundary.today(now), now.toLocaleDateString('sv-SE'))
})

test('IMP-040: 시간 제한 뒤에 온 늦은 응답은 반영하지 않는다', async () => {
  const { calls, request } = manualRequest()
  const boundary = createDayBoundary({ request, owner: () => 'u1', timeoutMs: 20 })
  assert.equal(await finishes(boundary.load()), true)
  calls[0].resolve(auckland)
  await sleep(0)
  assert.equal(boundary.state.timeZone, '')
  assert.equal(boundary.state.status, 'error')
})

test('IMP-040: 시간 제한 뒤 다시 load하면 성공해 ready가 된다', async () => {
  const { calls, request } = manualRequest()
  const boundary = createDayBoundary({ request, owner: () => 'u1', timeoutMs: 20 })
  assert.equal(await finishes(boundary.load()), true)
  const again = boundary.load()
  calls[1].resolve(auckland)
  await again
  assert.equal(boundary.state.status, 'ready')
  assert.equal(boundary.state.timeZone, 'Pacific/Auckland')
})

test('IMP-040: 첫 load 전에 불린 settled는 프로필을 한 번 요청하고 응답까지 기다린다', async () => {
  const { calls, request } = manualRequest()
  const boundary = createDayBoundary({ request, owner: () => 'u1' })
  let done = false
  const waited = boundary.settled().then(() => { done = true })
  await sleep(5)
  assert.equal(calls.length, 1)
  assert.equal(done, false, '프로필 응답 전에는 풀리지 않는다')
  calls[0].resolve(auckland)
  await waited
  await boundary.settled()
  assert.equal(calls.length, 1, '같은 계정은 다시 요청하지 않는다')
})

test('IMP-041: 다른 계정으로 바로 바뀌면 이전 계정의 시간대·시작 시각을 버리고, 새 계정 요청이 시간 초과되면 브라우저 날짜다', async () => {
  const { calls, request } = manualRequest()
  const owner = ref('a')
  const boundary = createDayBoundary({ request, owner: () => owner.value, timeoutMs: 20 })
  const first = boundary.load()
  calls[0].resolve({ ...auckland, extra: { dayStartHour: 6 } })
  await first
  owner.value = 'b' // null을 거치지 않는 직접 전환
  assert.equal(await finishes(boundary.load()), true)
  assert.equal(boundary.state.status, 'error')
  assert.equal(boundary.state.timeZone, '')
  assert.equal(boundary.state.startHour, 0)
  assert.equal(boundary.state.profile, null)
  const now = new Date()
  assert.equal(boundary.today(now), now.toLocaleDateString('sv-SE'))
})

test('IMP-041: 같은 계정의 다시 불러오기가 실패하면 이전 값을 유지한다', async () => {
  const { calls, request } = manualRequest()
  const boundary = createDayBoundary({ request, owner: () => 'a', timeoutMs: 20 })
  const first = boundary.load()
  calls[0].resolve({ ...auckland, extra: { dayStartHour: 6 } })
  await first
  assert.equal(await finishes(boundary.load()), true)
  assert.equal(boundary.state.status, 'error')
  assert.equal(boundary.state.timeZone, 'Pacific/Auckland')
  assert.equal(boundary.state.startHour, 6)
  assert.equal(boundary.state.profile.nickname, '지수')
})

// ── 저장(DEC-175): 프로필 PUT은 통째로 바꾸므로 저장 직전에 다시 읽어, 바꾸지 않은 값을 최신 값으로 보낸다 ──
/** 계정마다 프로필 하나를 가진 서버. gate를 두면 그 요청(GET·PUT)이 풀릴 때까지 답하지 않는다. */
function profileServer(owner) {
  const server = { rows: { a: { id: 'a', nickname: '지수', timeZone: 'Asia/Seoul', extra: { intro: '안녕하세요', dayStartHour: 2 } }, b: { id: 'b', nickname: '민준', timeZone: 'UTC', extra: {} } }, log: [], gate: null, fail: null }
  server.request = async (url, { method = 'GET', body } = {}) => {
    const who = owner(), sent = body && JSON.parse(body)
    server.log.push(sent ? { who, ...sent } : method)
    if (server.fail?.[method]) throw server.fail[method]
    await server.gate?.[method]
    if (sent) { const { nickname, timeZone, ...extra } = sent; server.rows[who] = { id: who, nickname, timeZone, extra } }
    return structuredClone(server.rows[who])
  }
  return server
}
async function opened(options = {}) {
  const owner = ref('a'), server = profileServer(() => owner.value), boundary = createDayBoundary({ request: server.request, owner: () => owner.value, ...options })
  await boundary.load()
  server.log.length = 0
  return { owner, server, boundary }
}
const elsewhere = (server) => { server.rows.a = { id: 'a', nickname: '지수', timeZone: 'Pacific/Auckland', extra: { intro: '새 소개', dayStartHour: 5 } } }

test('nickname save keeps the latest intro and day start: 불러온 뒤 다른 곳에서 바꾼 소개·하루 시작·시간대를 되돌리지 않는다', async () => {
  const { server, boundary } = await opened()
  elsewhere(server)
  await boundary.save({ nickname: '지수2' })
  assert.deepEqual(server.log, ['GET', { who: 'a', nickname: '지수2', timeZone: 'Pacific/Auckland', dayStartHour: 5, intro: '새 소개' }])
  assert.deepEqual([boundary.state.profile.nickname, boundary.state.startHour, boundary.state.timeZone], ['지수2', 5, 'Pacific/Auckland'])
})

test('하루의 기준을 저장해도 다른 곳에서 바꾼 닉네임·소개가 남고, 보내지 않은 시간대는 최신 값이다', async () => {
  const { server, boundary } = await opened()
  elsewhere(server); server.rows.a.nickname = '다른 이름'
  await boundary.save({ dayStartHour: 1 })
  assert.deepEqual(server.log.at(-1), { who: 'a', nickname: '다른 이름', timeZone: 'Pacific/Auckland', dayStartHour: 1, intro: '새 소개' })
})

test('소개와 하루 시작을 정한 적이 없으면 만들어 보내지 않는다', async () => {
  const { server, boundary } = await opened()
  server.rows.a = { id: 'a', nickname: '지수', timeZone: 'UTC', extra: {} }
  await boundary.save({ nickname: '지수2' })
  assert.deepEqual(server.log.at(-1), { who: 'a', nickname: '지수2', timeZone: 'UTC' })
})

for (const [name, fail, reason] of [
  ['연결이 끊기면', new TypeError('Failed to fetch'), '연결을 확인하고 다시 시도해 주세요.'],
  ['서버 오류면', Object.assign(new Error('서버 원문'), { status: 500 }), '잠시 뒤 다시 시도해 주세요.'],
]) test(`저장 직전에 다시 읽다가 ${name} 보내지 않고 이유를 알리며, 화면의 값은 그대로다`, async () => {
  const { server, boundary } = await opened(), saving = createSaveState()
  server.fail = { GET: fail }
  assert.equal((await saving.run(() => boundary.save({ nickname: '지수2' }))).ok, false)
  assert.deepEqual(server.log, ['GET'])
  assert.equal(saving.state.message, `계정 설정을 불러오지 못했어요. 저장하지 못했어요. ${reason}`)
  assert.deepEqual([boundary.state.status, boundary.state.profile.nickname, boundary.state.startHour], ['ready', '지수', 2])
  server.fail = null
  assert.equal((await saving.run(() => boundary.save({ nickname: '지수2' }))).ok, true, '다시 시도할 수 있다')
})

test('다시 읽는 답이 없으면 시간 제한 뒤 끊고 보내지 않는다. 저장됐는지 모른다고 하지 않는다', async () => {
  const { server, boundary } = await opened({ timeoutMs: 20 }), saving = createSaveState()
  server.gate = { GET: new Promise(() => {}) }
  assert.equal(await finishes(saving.run(() => boundary.save({ nickname: '지수2' }))), true)
  assert.deepEqual(server.log, ['GET'])
  assert.match(saving.state.message, /저장하지 못했어요/)
})

test('다시 읽는 사이 계정이 바뀌면 앞 계정의 값을 새 계정에 보내지 않는다', async () => {
  const { owner, server, boundary } = await opened()
  let open
  server.gate = { GET: new Promise((resolve) => { open = resolve }) }
  const saving = boundary.save({ nickname: '지수2' })
  await sleep(0)
  owner.value = 'b'; server.gate = null
  const loading = boundary.load()
  open()
  await assert.rejects(saving, { kind: 'stale' })
  await loading
  assert.deepEqual([server.log.filter((each) => each.who), server.rows.b.nickname, boundary.state.profile.nickname], [[], '민준', '민준'])
})

test('겹친 저장은 하나씩 해서, 뒤의 저장이 앞의 저장을 되돌리지 않는다. 앞이 실패해도 뒤는 한다', async () => {
  const { server, boundary } = await opened()
  await Promise.all([boundary.save({ dayStartHour: 6 }), boundary.save({ nickname: '지수2' })])
  assert.deepEqual([server.rows.a.nickname, server.rows.a.extra], ['지수2', { intro: '안녕하세요', dayStartHour: 6 }])
  server.fail = { PUT: Object.assign(new Error('x'), { status: 500 }) }
  const first = boundary.save({ dayStartHour: 3 }).catch(() => { server.fail = null })
  await Promise.all([first, boundary.save({ nickname: '지수3' })])
  assert.deepEqual([server.rows.a.nickname, server.rows.a.extra.dayStartHour], ['지수3', 6])
})

test('앞 계정의 저장이 멈춰 있어도 다음 계정의 저장은 기다리지 않는다', async () => {
  const { owner, server, boundary } = await opened()
  server.gate = { PUT: new Promise(() => {}) }
  void boundary.save({ nickname: '지수2' })
  await sleep(0)
  owner.value = 'b'; server.gate = null
  await boundary.load()
  assert.equal(await finishes(boundary.save({ nickname: '민준2' })), true)
  assert.equal(server.rows.b.nickname, '민준2')
})

test('저장하는 사이 시작한 불러오기의 옛 답이 저장 결과를 덮지 않는다', async () => {
  const { server, boundary } = await opened(), old = structuredClone(server.rows.a)
  let open
  server.gate = { PUT: new Promise((resolve) => { open = resolve }) }
  const saving = boundary.save({ nickname: '지수3' })
  await sleep(0)
  let late
  server.gate.GET = new Promise((resolve) => { late = resolve })
  const loading = boundary.load()
  open(); await saving
  server.rows.a = old
  late(); await loading
  assert.deepEqual([boundary.state.status, boundary.state.profile.nickname], ['ready', '지수3'])
})

test('계정 행이 잠겨 난 409는 비교할 것이 없으므로 충돌이 아니라 다시 시도할 실패로 알린다', async () => {
  const { server, boundary } = await opened(), saving = createSaveState()
  server.fail = { PUT: Object.assign(new Error('다른 요청에서 변경되었습니다. 다시 조회해주세요.'), { status: 409 }) }
  await saving.run(() => boundary.save({ nickname: '지수2' }))
  assert.deepEqual([saving.state.status, saving.state.message], ['failed', '저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.'])
})
