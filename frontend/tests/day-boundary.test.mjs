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
  await boundary.settled() // load 전에는 기다릴 것이 없다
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
  assert.equal(calls, 2)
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
