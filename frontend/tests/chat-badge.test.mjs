// 셸이 로그인한 동안 대화 동기화를 붙잡아 두고, 더보기(탭·레일·사이드바·더보기 화면)가 같은 안 읽은 대화 수를 보이는지 검사한다(IA O-IA-6, T4c 수정 1).
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { effectScope, nextTick } from 'vue'
import { startSsr, stopSsr, load, render } from './helpers/ssr.mjs'

const read = (path) => readFileSync(new URL('../src/' + path, import.meta.url), 'utf8')
before(startSsr)
after(stopSsr)
const flush = async () => { for (let i = 0; i < 6; i += 1) { await nextTick(); await new Promise((r) => setTimeout(r, 0)) } }
const room = (id, unreadCount) => ({ id, unreadCount, members: [] })

// 가짜 fetch·document·setInterval·시계로 chatStore를 돌린다. events(init, n)가 n번째 SSE 응답을 정한다(기본: 끝나지 않는 스트림)
const openStream = (init) => ({ ok: true, status: 200, body: { getReader: () => ({ read: () => new Promise((resolve, reject) => init.signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })))), cancel: async () => {} }) } })
const closedStream = () => ({ ok: true, status: 200, body: { getReader: () => ({ read: async () => ({ done: true }), cancel: async () => {} }) } })
let clockBase = Date.now()
async function harness({ events = openStream, refresh = null } = {}) {
  const { session } = await load('features/auth/session.js')
  const store = await load('features/chat/model/chatStore.js')
  const calls = [], intervals = [], live = new Set(), timers = []
  let clock = 0, eventsN = 0
  const real = { fetch: globalThis.fetch, setInterval: globalThis.setInterval, clearInterval: globalThis.clearInterval, setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout }
  // 검사마다 시계를 앞으로만 옮긴다. 모듈 상태(마지막 접속 상태 PUT 시각)가 이전 검사의 시계에 묶이지 않게
  const realNow = Date.now, base = (clockBase += 1e8)
  Date.now = () => base + clock
  globalThis.document = { hidden: false, addEventListener() {}, removeEventListener() {} }
  globalThis.setInterval = (fn, ms) => { const id = { ms, fn }; intervals.push(ms); live.add(id); return id }
  globalThis.clearInterval = (id) => { live.delete(id) }
  // 1초 이상 타이머는 가짜 시계에 둔다(advance로 진행). 짧은 것(flush 등)은 그대로 돈다
  globalThis.setTimeout = (fn, ms = 0, ...args) => { if (ms < 1000) return real.setTimeout(fn, ms, ...args); const id = { at: clock + ms, ms, fn }; timers.push(id); return id }
  globalThis.clearTimeout = (id) => { const i = timers.indexOf(id); if (i >= 0) timers.splice(i, 1); else real.clearTimeout(id) }
  const advance = async (ms) => {
    clock += ms
    for (let due = timers.filter((t) => t.at <= clock); due.length; due = timers.filter((t) => t.at <= clock)) {
      for (const t of due) { timers.splice(timers.indexOf(t), 1); t.fn() }
      await flush()
    }
  }
  globalThis.fetch = async (url, init = {}) => {
    const path = String(url)
    calls.push(`${init.method || 'GET'} ${path} ${init.headers?.Authorization || ''} ${init.body || ''}`)
    const json = (data) => ({ ok: true, status: 200, json: async () => ({ success: true, data }) })
    if (path.includes('/api/chat/events')) return events(init, eventsN++)
    if (path.includes('/api/auth/refresh')) return refresh ? json(refresh) : { ok: false, status: 401, json: async () => ({ success: false }) }
    if (path.includes('/api/chat/rooms/')) return json(path.includes('/messages') ? { items: [], hasNext: false, nextCursor: null } : room('r1', 3))
    if (path.includes('/api/chat/rooms')) return json({ items: [room('r1', 3)], hasNext: false, nextCursor: null })
    if (path.includes('/api/chat/mentions')) return json({ items: [] })
    return json(null)
  }
  Object.assign(session, { accessToken: 'test-token', userId: 'u-badge', refreshToken: 'test-refresh' })
  await flush()
  const scope = effectScope()
  const count = (needle) => calls.filter((c) => c.includes(needle)).length
  const polls = () => [...live].filter((id) => id.ms === 15000)
  const pollNow = async () => { for (const id of polls()) id.fn(); await flush() }
  const cleanup = async () => {
    scope.stop()
    // 실패한 검사가 남긴 붙잡기(모듈 상태)를 놓아 다음 검사로 새지 않게 한다. stopChat은 0 아래로 내려가지 않는다
    for (let i = 0; i < 5; i += 1) store.stopChat()
    await advance(3e5) // 남은 가짜 타이머(접속 상태 뒤 보내기 등)를 비운다
    for (const k of Object.keys(session)) delete session[k]
    await flush()
    store.chat.rooms = []; store.chat.selectedId = null
    Object.assign(globalThis, real); Date.now = realNow; delete globalThis.document
  }
  const presence = () => calls.filter((c) => c.includes('PUT /api/chat/presence'))
  const graceTimers = () => timers.filter((t) => t.ms === 60000)
  return { session, store, calls, intervals, scope, count, cleanup, timers, advance, polls, pollNow, presence, graceTimers }
}

test('셸 동기화: 로그인하면 목록 폴링 하나만 돌고(SSE·접속 상태 보내기 없음), 로그아웃하면 멈춘다', async () => {
  const h = await harness()
  try {
    h.scope.run(() => h.store.holdChatWhileSignedIn())
    await flush()
    assert.equal(h.store.chatBadgeCount.value, 3); assert.equal(h.store.chatBadgeText.value, '3')
    assert.equal(h.intervals.filter((ms) => ms === 15000).length, 1, '15초 폴링 하나')
    assert.equal(h.count('/api/chat/events'), 0, '빈 탭은 SSE 한도(사용자당 5)를 쓰지 않는다')
    assert.equal(h.count('PUT /api/chat/presence'), 0, '메신저가 없으면 접속 상태를 보내지 않는다(분당 30 한도)')
    for (const k of Object.keys(h.session)) delete h.session[k]
    await flush()
    assert.equal(h.store.chat.connection, 'idle'); assert.equal(h.store.chatBadgeCount.value, 0); assert.equal(h.store.chatBadgeText.value, '')
    // 멈춘 뒤 다시 로그인하면 다시 하나만 시작한다
    Object.assign(h.session, { accessToken: 'test-token', userId: 'u-badge' }); await flush()
    assert.equal(h.intervals.filter((ms) => ms === 15000).length, 2)
  } finally { await h.cleanup() }
})

test('셸 동기화 중 /chat을 열면 SSE 하나·폴링 추가 없음, 떠나면 SSE만 닫고 폴링과 배지는 이어진다', async () => {
  const h = await harness()
  try {
    h.scope.run(() => h.store.holdChatWhileSignedIn())
    await flush()
    await h.store.startChat(); h.store.setMessengerActive(true); await flush()
    assert.equal(h.count('/api/chat/events'), 1, 'SSE 하나')
    assert.equal(h.store.chat.connection, 'connected')
    assert.equal(h.intervals.filter((ms) => ms === 15000).length, 1, '두 번째 15초 폴링이 없다')
    assert.equal(h.count('PUT /api/chat/presence'), 1, '메신저가 열리면 접속 상태를 보낸다')
    await h.store.startChat(); await flush()
    assert.equal(h.count('/api/chat/events'), 1, '대화 화면이 둘이어도 SSE 하나')
    h.store.stopChat()
    h.store.setMessengerActive(false); h.store.stopChat(); await flush()
    await h.advance(2500)
    assert.equal(h.count('PUT /api/chat/presence'), 2, '떠날 때 비활성을 한 번 보낸다')
    assert.match(h.presence().at(-1), /"active":false/)
    assert.equal(h.store.chat.connection, 'connected', '유예 동안 SSE를 열어 둔다')
    await h.advance(60000)
    assert.equal(h.store.chat.connection, 'idle', '유예가 끝나면 SSE를 닫는다')
    assert.equal(h.store.chatBadgeCount.value, 3, '셸 폴링과 배지는 이어진다')
    await h.store.startChat(); await flush()
    assert.equal(h.count('/api/chat/events'), 2, '다시 열면 새 SSE 하나')
    h.store.stopChat(); await flush()
  } finally { await h.cleanup() }
})

test('SSE가 닫히면 2–3.5초 안에 다시 붙고, 만료 토큰 401은 토큰을 갱신해 바로 다시 붙는다(30초 대기 없음)', async () => {
  // 1번째: 서버가 토큰 만료 시각에 스트림을 닫는다. 2번째: 만료 토큰이라 401. 갱신 뒤 3번째: 열린다
  const h = await harness({ events: (init, n) => (n === 0 ? closedStream() : n === 1 ? { ok: false, status: 401, json: async () => ({}) } : openStream(init)), refresh: { accessToken: 'new-token', refreshToken: 'r2', userId: 'u-badge' } })
  try {
    await h.store.startChat(); await flush()
    assert.equal(h.count('/api/chat/events'), 1)
    const wait = h.timers.map((t) => t.ms)
    assert.equal(wait.length, 1, '닫힌 뒤 다시 붙기 하나')
    assert.ok(wait[0] >= 2000 && wait[0] <= 3500, `2–3.5초 안: ${wait[0]}`)
    assert.equal(h.store.chat.connection, 'reconnecting')
    await h.advance(4000)
    // 갱신은 다른 창에 묻고 200ms 뒤에 보낸다
    await new Promise((done) => setTimeout(done, 250)); await flush()
    assert.equal(h.count('/api/auth/refresh'), 1, 'SSE 401은 보통 요청처럼 토큰을 갱신한다')
    assert.equal(h.count('/api/chat/events'), 3, '갱신한 토큰으로 바로 다시 요청한다')
    assert.match(h.calls.filter((c) => c.includes('/api/chat/events')).at(-1), /Bearer new-token/)
    assert.equal(h.store.chat.connection, 'connected', '4초 안에 다시 연결된다')
    assert.equal(h.timers.length, 0, '남은 재연결 대기가 없다')
    h.store.stopChat(); await flush()
  } finally { await h.cleanup() }
})

test('SSE가 계속 실패해도 다시 붙기 간격은 2–3.5초로 일정하다(지수 대기 없음)', async () => {
  const h = await harness({ events: () => ({ ok: false, status: 500, json: async () => ({}) }) })
  try {
    await h.store.startChat(); await flush()
    for (let i = 1; i <= 4; i += 1) {
      assert.equal(h.timers.length, 1)
      assert.ok(h.timers[0].ms >= 2000 && h.timers[0].ms <= 3500, `${i}번째 대기 ${h.timers[0].ms}`)
      await h.advance(4000)
      assert.equal(h.count('/api/chat/events'), i + 1)
    }
    h.store.stopChat(); await flush()
    assert.equal(h.timers.length, 0, '멈추면 재연결 대기를 지운다')
  } finally { await h.cleanup() }
})

test('채팅 창 한도(429): 이유를 알리는 상태로 두고 10–15초마다 다시 붙으며, 토큰을 갱신하거나 로그아웃하지 않는다. 자리가 나면 저절로 연결된다(IMP-042)', async () => {
  const seen = []
  const h = await harness({ events: (init, n) => { seen.push(h.store.chat.connection); return n < 3 ? { ok: false, status: 429, json: async () => ({ success: false }) } : openStream(init) } })
  try {
    await h.store.startChat(); await flush()
    for (let i = 1; i <= 3; i += 1) {
      assert.equal(h.store.chat.connection, 'limited')
      assert.equal(h.count('/api/chat/events'), i)
      assert.equal(h.timers.length, 1)
      assert.ok(h.timers[0].ms >= 10000 && h.timers[0].ms <= 15000, `${i}번째 대기 ${h.timers[0].ms}`)
      await h.advance(15000)
    }
    assert.deepEqual(seen, ['connecting', 'limited', 'limited', 'limited'], '다시 시도하는 동안 안내가 깜빡이지 않는다')
    assert.equal(h.store.chat.connection, 'connected')
    assert.equal(h.count('/api/auth/refresh'), 0)
    assert.equal(h.session.userId, 'u-badge')
    h.store.stopChat(); await flush()
  } finally { await h.cleanup() }
})

test('채팅 창 한도 뒤에 다른 이유로 실패하면 보통 재연결로 돌아간다', async () => {
  const h = await harness({ events: (init, n) => ({ ok: false, status: n ? 500 : 429, json: async () => ({}) }) })
  try {
    await h.store.startChat(); await flush()
    await h.advance(15000)
    assert.equal(h.store.chat.connection, 'reconnecting')
    assert.ok(h.timers[0].ms <= 3500)
    h.store.stopChat(); await flush()
    assert.equal(h.store.chat.connection, 'idle')
  } finally { await h.cleanup() }
})

test('채팅 창 한도 문구가 연결 상태 자리와 영어 사전에 있다', async () => {
  const text = '채팅 창이 너무 많이 열려 있어요. 다른 창을 닫으면 다시 연결돼요.'
  assert.ok(read('features/chat/views/ChatWorkspace.vue').includes(`limited: '${text}'`))
  assert.ok((await load('features/i18n/dictionary.mjs')).EN[text])
})

test('session.js는 401 토큰 갱신을 끄는 옵션(renewAuth)을 두지 않는다', () => {
  assert.doesNotMatch(read('features/auth/session.js'), /renewAuth/)
  assert.doesNotMatch(read('features/chat/model/chatStore.js'), /renewAuth|streamFailures/)
})

test('셸만 붙잡은 동안 폴링은 목록만 부르고, 마지막에 보던 방(selectedId)을 다시 부르지 않는다', async () => {
  const h = await harness()
  try {
    h.scope.run(() => h.store.holdChatWhileSignedIn())
    await flush()
    // /chat?room=r1을 보다가 떠난 상태
    await h.store.startChat(); await h.store.selectRoom('r1'); await flush()
    h.store.stopChat(); await flush()
    const before = h.count('/api/chat/rooms/r1'), lists = h.count('/api/chat/rooms ')
    await h.pollNow(); await h.pollNow()
    assert.equal(h.count('/api/chat/rooms/r1'), before, '방 상세·메시지를 부르지 않는다')
    assert.ok(h.count('/api/chat/rooms ') > lists, '목록은 부른다(배지)')
    // /chat에 다시 붙으면 방 단계도 돈다
    await h.store.startChat(); await flush()
    const back = h.count('/api/chat/rooms/r1')
    await h.pollNow()
    assert.ok(h.count('/api/chat/rooms/r1') > back, '대화 화면이 있으면 열린 방을 맞춘다')
    h.store.stopChat(); await flush()
  } finally { await h.cleanup() }
})

test('첫 로드 순서: ChatWorkspace가 셸보다 먼저 붙어도 SSE·폴링이 하나씩이고, 떠나도 셸 폴링은 남는다', async () => {
  const h = await harness()
  try {
    // 자식(onMounted)이 App(onMounted)보다 먼저 돈다
    await h.store.startChat(); h.store.setMessengerActive(true)
    h.scope.run(() => h.store.holdChatWhileSignedIn())
    await flush()
    assert.equal(h.count('/api/chat/events'), 1, 'SSE 하나')
    assert.equal(h.intervals.filter((ms) => ms === 15000).length, 1, '폴링 하나')
    h.store.setMessengerActive(false); h.store.stopChat(); await flush()
    await h.advance(60000)
    assert.equal(h.store.chat.connection, 'idle', '대화 화면을 떠나고 유예가 끝나면 SSE를 닫는다')
    assert.equal(h.polls().length, 1, '셸 폴링은 남는다')
    assert.equal(h.store.chatBadgeText.value, '3')
  } finally { await h.cleanup() }
})

test('/chat을 연 채 로그아웃하면 SSE·폴링을 멈추고 배지를 지우며, 화면이 떠난 뒤 다시 로그인하면 폴링 하나만 새로 돈다', async () => {
  const h = await harness()
  try {
    h.scope.run(() => h.store.holdChatWhileSignedIn())
    await flush()
    await h.store.startChat(); h.store.setMessengerActive(true); await flush()
    assert.equal(h.store.chat.connection, 'connected')
    const firstPoll = h.polls()[0]
    for (const k of Object.keys(h.session)) delete h.session[k]
    await flush()
    assert.equal(h.store.chatBadgeText.value, '')
    assert.notEqual(h.store.chat.connection, 'connected', '서버 SSE를 닫는다')
    const eventsAfterLogout = h.count('/api/chat/events')
    // 로그아웃 뒤 화면이 로그인 화면으로 가며 떠난다
    h.store.setMessengerActive(false); h.store.stopChat(); await flush()
    assert.equal(h.polls().length, 0, '이전 폴링을 지웠다')
    assert.equal(h.count('/api/chat/events'), eventsAfterLogout, '로그아웃 뒤 SSE를 다시 열지 않는다')
    Object.assign(h.session, { accessToken: 'test-token', userId: 'u-badge' }); await flush()
    assert.equal(h.polls().length, 1, '새 폴링 하나')
    assert.notEqual(h.polls()[0], firstPoll)
    assert.equal(h.count('/api/chat/events'), eventsAfterLogout, '셸만 붙잡으면 SSE가 없다')
  } finally { await h.cleanup() }
})

test('셸 폴링 정리: 로그아웃·로그인을 되풀이해도 살아 있는 15초 폴링은 늘 하나 이하다', async () => {
  const h = await harness()
  try {
    h.scope.run(() => h.store.holdChatWhileSignedIn())
    await flush()
    for (let i = 0; i < 3; i += 1) {
      const prev = h.polls()
      assert.equal(prev.length, 1)
      for (const k of Object.keys(h.session)) delete h.session[k]
      await flush()
      assert.equal(h.polls().length, 0, `${i}: 로그아웃하면 이전 폴링을 지운다`)
      Object.assign(h.session, { accessToken: 'test-token', userId: 'u-badge' }); await flush()
      assert.equal(h.polls().length, 1); assert.notEqual(h.polls()[0], prev[0])
    }
  } finally { await h.cleanup() }
})

// 수정 3: 마지막 대화 화면이 떠나도 SSE를 60초 더 연다(서버가 끊긴 스트림을 약 60초 붙잡아 5개 한도가 차는 것을 막는다)
async function enter(h) { await h.store.startChat(); h.store.setMessengerActive(true); await flush() }
async function leave(h) { h.store.setMessengerActive(false); h.store.stopChat(); await flush() }

test('유예: 떠났다가 60초 안에 돌아오면 같은 SSE를 쓴다(새 연결 없음)', async () => {
  const h = await harness()
  try {
    h.scope.run(() => h.store.holdChatWhileSignedIn()); await flush()
    await enter(h); await leave(h)
    assert.equal(h.graceTimers().length, 1, '닫기를 60초 미룬다')
    await h.advance(30000)
    await enter(h)
    assert.equal(h.graceTimers().length, 0, '돌아오면 미룬 닫기를 지운다')
    assert.equal(h.count('/api/chat/events'), 1, 'SSE 하나만 열었다')
    assert.equal(h.store.chat.connection, 'connected')
    await h.advance(60000)
    assert.equal(h.store.chat.connection, 'connected', '보고 있는 동안은 닫지 않는다')
  } finally { await h.cleanup() }
})

test('유예: 60초 넘게 떠나 있으면 SSE를 닫고, 돌아오면 새로 하나 연다', async () => {
  const h = await harness()
  try {
    h.scope.run(() => h.store.holdChatWhileSignedIn()); await flush()
    await enter(h); await leave(h)
    await h.advance(59000)
    assert.equal(h.store.chat.connection, 'connected')
    await h.advance(1000)
    assert.equal(h.store.chat.connection, 'idle', '60초에 닫는다')
    assert.equal(h.graceTimers().length, 0)
    assert.equal(h.polls().length, 1, '셸 폴링은 그대로 하나')
    await enter(h)
    assert.equal(h.count('/api/chat/events'), 2, '새 SSE 하나')
  } finally { await h.cleanup() }
})

test('유예: 60초 안에 여섯 번 들락날락해도 SSE는 하나, 접속 상태 PUT은 2.5초에 하나 이하', async () => {
  const h = await harness()
  try {
    h.scope.run(() => h.store.holdChatWhileSignedIn()); await flush()
    for (let i = 0; i < 6; i += 1) { await enter(h); await h.advance(1500); await leave(h); await h.advance(1500) }
    assert.equal(h.count('/api/chat/events'), 1, 'SSE 하나')
    assert.equal(h.polls().length, 1, '폴링 하나')
    assert.ok(h.presence().length <= Math.ceil(18000 / 2500) + 1, `접속 상태 PUT ${h.presence().length}회(18초)`)
    await h.advance(2500)
    assert.match(h.presence().at(-1) ?? '', /"active":false/, `마지막으로 보낸 상태는 떠난 상태다: ${h.presence().join(" | ")}`)
  } finally { await h.cleanup() }
})

test('유예 중 로그아웃하면 SSE와 유예 타이머를 바로 정리하고, 다시 로그인해도 중복으로 시작하지 않는다', async () => {
  const h = await harness()
  try {
    h.scope.run(() => h.store.holdChatWhileSignedIn()); await flush()
    await enter(h); await leave(h)
    assert.equal(h.graceTimers().length, 1)
    for (const k of Object.keys(h.session)) delete h.session[k]
    await flush()
    assert.equal(h.graceTimers().length, 0, '유예 타이머를 지운다')
    assert.equal(h.store.chat.connection, 'idle', 'SSE를 바로 닫는다')
    assert.equal(h.polls().length, 0)
    Object.assign(h.session, { accessToken: 'test-token', userId: 'u-badge' }); await flush()
    assert.equal(h.polls().length, 1, '폴링 하나')
    assert.equal(h.count('/api/chat/events'), 1, '셸만으로는 SSE를 다시 열지 않는다')
    assert.equal(h.graceTimers().length, 0)
    await enter(h)
    assert.equal(h.count('/api/chat/events'), 2, '들어가면 새 SSE 하나')
    await h.advance(120000)
    assert.equal(h.store.chat.connection, 'connected', '이전 유예가 새 SSE를 닫지 않는다')
  } finally { await h.cleanup() }
})

test('유예 중 서버가 스트림을 끊으면 다시 붙지 않고 닫는다', async () => {
  let release
  const h = await harness({ events: (init, n) => n === 0 ? { ok: true, status: 200, body: { getReader: () => ({ read: () => new Promise((resolve) => { release = () => resolve({ done: true }) }), cancel: async () => {} }) } } : openStream(init) })
  try {
    h.scope.run(() => h.store.holdChatWhileSignedIn()); await flush()
    await enter(h); await leave(h)
    release(); await flush()
    assert.equal(h.store.chat.connection, 'idle')
    await h.advance(120000)
    assert.equal(h.count('/api/chat/events'), 1, '보는 화면이 없으면 다시 붙지 않는다')
  } finally { await h.cleanup() }
})

test('재연결 대기 중 마지막 화면이 떠나면 유예 동안 SSE를 새로 열지 않고, 다시 들어오면 새로 연다', async () => {
  const h = await harness({ events: (init, n) => (n === 0 ? closedStream() : openStream(init)) })
  try {
    h.scope.run(() => h.store.holdChatWhileSignedIn()); await flush()
    await enter(h)
    assert.equal(h.store.chat.connection, 'reconnecting', '첫 SSE가 닫혀 다시 붙기를 기다린다')
    await leave(h)
    await h.advance(4000)
    assert.equal(h.count('/api/chat/events'), 1, '보는 화면이 없으면 다시 붙지 않는다(사용자당 SSE 한도)')
    assert.notEqual(h.store.chat.connection, 'connected')
    await h.advance(60000)
    assert.equal(h.count('/api/chat/events'), 1)
    await enter(h)
    assert.equal(h.count('/api/chat/events'), 2, '다시 들어오면 새 SSE 하나')
    assert.equal(h.store.chat.connection, 'connected')
    await h.advance(120000)
    assert.equal(h.store.chat.connection, 'connected', '보는 동안은 닫지 않는다')
  } finally { await h.cleanup() }
})

test('유예 안에 돌아오면 같은 SSE를 쓰되, 그사이 온 메시지를 바로 맞춘다(마지막 방을 다시 읽는다)', async () => {
  const h = await harness()
  try {
    h.scope.run(() => h.store.holdChatWhileSignedIn()); await flush()
    await enter(h)
    h.store.chat.selectedId = 'r1'
    await leave(h)
    await h.advance(20000)
    const before = h.calls.length
    await enter(h)
    const after = h.calls.slice(before)
    assert.equal(h.count('/api/chat/events'), 1, 'SSE는 새로 열지 않는다')
    assert.ok(after.some((c) => c.includes('/api/chat/rooms/r1/messages')), `방 메시지를 바로 읽는다: ${after.join(' | ')}`)
    // 이미 보고 있던 화면이 하나 더 붙을 때는(0→1이 아니면) 다시 읽지 않는다
    const again = h.calls.length
    await h.store.startChat(); await flush()
    assert.equal(h.calls.slice(again).filter((c) => c.includes('/messages')).length, 0)
    h.store.stopChat(); await flush()
  } finally { await h.cleanup() }
})

test('ChatWorkspace는 떠날 때 메신저 활성만 끄고 자기 몫만 놓는다, App.vue는 마운트 뒤 셸 동기화를 건다', () => {
  const w = read('features/chat/views/ChatWorkspace.vue')
  assert.match(w, /onBeforeUnmount\(\(\) => \{ setMessengerActive\(false\); stopChat\(\)/)
  const a = read('App.vue')
  assert.match(a, /\nonMounted\(\(\) => \{\n(?:  [^\n]*\n)*?  holdChatWhileSignedIn\(\)\n/, 'App의 onMounted 본문 안에서 부른다')
})

async function withUnread(count, signedIn, fn) {
  const { session } = await load('features/auth/session.js')
  const { chat } = await load('features/chat/model/chatStore.js')
  if (signedIn) Object.assign(session, { accessToken: 'test-token', userId: 'u-badge' })
  await flush() // 계정이 바뀌면 대화 상태를 비우는 감시가 먼저 돈다
  chat.rooms = count === null ? [] : [room('a', count)]
  try { return await fn() } finally { chat.rooms = []; for (const k of Object.keys(session)) delete session[k]; await flush() }
}
const moreLinks = (h) => [...h.matchAll(/<a [^>]*href="\/more"[^>]*>[\s\S]*?<\/a>/g)].map((m) => m[0])

test('더보기 배지: 탭 바·레일·사이드바 모두 숫자와 이름에 개수를 넣고, 99+로 줄인다', async () => {
  await withUnread(3, true, async () => {
    const links = moreLinks(await render('shell/AppNav.vue'))
    assert.equal(links.length, 3)
    for (const l of links) {
      assert.match(l, /aria-label="더보기, 안 읽은 대화 3개"/)
      assert.match(l, /<em class="nav-count" aria-hidden="true">3<\/em>/)
    }
  })
  await withUnread(120, true, async () => {
    for (const l of moreLinks(await render('shell/AppNav.vue'))) {
      assert.match(l, /aria-label="더보기, 안 읽은 대화 120개"/)
      assert.match(l, /<em class="nav-count" aria-hidden="true">99\+<\/em>/)
    }
  })
})

test('더보기 배지: 0이거나 로그아웃(시연 대화)이면 없다', async () => {
  for (const [count, signedIn] of [[0, true], [5, false], [null, true]]) {
    await withUnread(count, signedIn, async () => {
      const h = await render('shell/AppNav.vue')
      assert.doesNotMatch(h, /nav-count|안 읽은 대화/, `${count} ${signedIn}`)
    })
  }
})

test('더보기 화면 채팅 행과 내비게이션은 같은 값(chatBadgeText)을 읽는다', async () => {
  ;(await load('store/navFavorites.js')).initNavFavorites((await load('router/index.js')).navGroups)
  for (const file of ['shell/AppNav.vue', 'views/more/MoreView.vue']) {
    const s = read(file)
    assert.match(s, /chatBadgeText/, file); assert.doesNotMatch(s, /unreadChats/, file)
  }
  await withUnread(120, true, async () => assert.match(await render('views/more/MoreView.vue'), /안 읽음 99\+/))
  await withUnread(5, false, async () => assert.doesNotMatch(await render('views/more/MoreView.vue'), /안 읽음/))
})
