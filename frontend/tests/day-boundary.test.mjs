// 하루 시작 시각 기준의 하루 범위, 프로필 저장 본문, 계정 전환 때 늦은 응답 폐기를 검증한다(PR-08 4단계, TS-33).
import test from 'node:test'
import assert from 'node:assert/strict'
import { ref } from 'vue'
import { createDayBoundary, dayRange, profileBody } from '../src/features/records/dayBoundary.mjs'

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
  assert.deepEqual(calls[1], { url: '/api/user/profile', method: 'PUT', body: { nickname: '지수', timeZone: 'Asia/Seoul', dayStartHour: 4 } })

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
