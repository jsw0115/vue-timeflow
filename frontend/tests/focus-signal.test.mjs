// 같이 하기 신호(설계 5.3): FOCUS는 구독자에게만 가고, 카드처럼 대화 화면 없이 실시간만 쓰는 연결은 방·메시지를 읽지 않는지 검사한다.
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { nextTick } from 'vue'
import { startSsr, stopSsr, load } from './helpers/ssr.mjs'

before(startSsr)
after(stopSsr)
const flush = async () => { for (let i = 0; i < 8; i += 1) { await nextTick(); await new Promise((r) => setImmediate(r)) } }

// 가짜 fetch로 chatStore를 돌린다. push(event, data)는 열린 SSE에 한 건을 흘린다
async function harness(t) {
  const { session } = await load('features/auth/session.js')
  const store = await load('features/chat/model/chatStore.js')
  const calls = [], heard = []
  let streams = 0, send = null
  const real = { fetch: globalThis.fetch, setInterval: globalThis.setInterval }
  globalThis.document = { hidden: false, addEventListener() {}, removeEventListener() {} }
  globalThis.setInterval = () => 0
  const stream = (signal) => {
    const queue = [], encoder = new TextEncoder()
    let wake = () => {}
    send = (event, data) => { queue.push(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)); wake() }
    signal?.addEventListener('abort', () => wake())
    const read = async () => {
      while (!queue.length) {
        if (signal?.aborted) throw Object.assign(new Error('aborted'), { name: 'AbortError' })
        await new Promise((resolve) => { wake = resolve })
      }
      return { done: false, value: queue.shift() }
    }
    return { ok: true, status: 200, body: { getReader: () => ({ read, cancel: async () => {} }) } }
  }
  const room = { id: 'r1', unreadCount: 0, members: [] }
  globalThis.fetch = async (url, init = {}) => {
    const path = String(url)
    calls.push(`${init.method || 'GET'} ${path}`)
    if (path.includes('/api/chat/events')) { streams += 1; return stream(init.signal) }
    const json = (data) => ({ ok: true, status: 200, json: async () => ({ success: true, data }) })
    if (path.includes('/messages')) return json({ items: [], hasNext: false, nextCursor: null })
    if (path.includes('/api/chat/rooms/')) return json(room)
    if (path.includes('/api/chat/rooms')) return json({ items: [room], hasNext: false, nextCursor: null })
    return json({ items: [] })
  }
  Object.assign(session, { accessToken: 'test-token', userId: 'u-focus', refreshToken: 'test-refresh' })
  await flush()
  const off = store.onChatSignal((signal) => heard.push(signal))
  t.after(async () => {
    off()
    for (let i = 0; i < 5; i += 1) store.stopChat()
    for (const key of Object.keys(session)) delete session[key]
    await flush()
    Object.assign(globalThis, real); delete globalThis.document
  })
  const count = (needle) => calls.filter((call) => call.includes(needle)).length
  return { store, calls, heard, count, push: async (event, data) => { send(event, data); await flush() }, streams: () => streams }
}

test('FOCUS 신호는 구독자에게만 알리고 대화를 다시 읽지 않는다', async (t) => {
  const h = await harness(t)
  await h.store.startChat({ live: true, screen: false }); await flush()
  assert.equal(h.streams(), 1, '카드도 실시간 연결을 연다')
  const before = h.calls.length
  await h.push('changed', { roomId: 'r1', type: 'FOCUS', userId: null })
  assert.deepEqual(h.heard, [{ roomId: 'r1', type: 'FOCUS', userId: null }])
  assert.equal(h.calls.length, before, '목록·방·메시지를 읽지 않는다')
})

test('ROOM·connected는 기존처럼 다시 맞추고 구독자에게도 알린다. 메시지·입력 중 신호는 알리지 않는다', async (t) => {
  const h = await harness(t)
  await h.store.startChat({ live: true, screen: false }); await flush()
  const lists = () => h.calls.filter((call) => call.endsWith('/api/chat/rooms')).length
  let before = lists()
  await h.push('connected', { reconcile: true })
  assert.deepEqual(h.heard, [{ type: 'connected' }])
  assert.ok(lists() > before)
  before = lists()
  await h.push('changed', { roomId: 'r1', type: 'ROOM' })
  assert.equal(h.heard.at(-1).type, 'ROOM')
  assert.ok(lists() > before)
  await h.push('changed', { roomId: 'r1', type: 'MESSAGE' })
  await h.push('changed', { roomId: 'r1', type: 'TYPING', userId: 'other' })
  assert.equal(h.heard.length, 2)
})

test('대화 화면이 없는 연결만 있으면 선택한 방과 메시지를 읽지 않는다', async (t) => {
  const h = await harness(t)
  await h.store.startChat({ live: true, screen: false }); await flush()
  h.store.chat.selectedId = 'r1'
  await h.push('changed', { roomId: 'r1', type: 'MESSAGE' })
  assert.equal(h.count('GET /api/chat/rooms/r1'), 0)
})

test('카드가 연결 중일 때 대화 화면을 열면 한 번 맞추고, 같은 SSE를 쓴다', async (t) => {
  const h = await harness(t)
  await h.store.startChat({ live: true, screen: false }); await flush()
  h.store.chat.selectedId = 'r1'
  await h.store.startChat(); await flush()
  assert.equal(h.count('GET /api/chat/rooms/r1/messages'), 1)
  assert.equal(h.streams(), 1)
  h.store.stopChat()
  await h.push('changed', { roomId: 'r1', type: 'MESSAGE' })
  assert.equal(h.count('GET /api/chat/rooms/r1/messages'), 1, '대화 화면이 떠나면 카드만 남아 메시지를 읽지 않는다')
})

test('그만 듣기를 부르면 더 알리지 않는다', async (t) => {
  const h = await harness(t)
  const mine = []
  const off = h.store.onChatSignal((signal) => mine.push(signal))
  await h.store.startChat({ live: true, screen: false }); await flush()
  off()
  await h.push('changed', { roomId: 'r1', type: 'FOCUS', userId: null })
  assert.equal(mine.length, 0)
  assert.equal(h.heard.length, 1)
})
