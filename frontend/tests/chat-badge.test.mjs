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

// 가짜 fetch·document·setInterval로 chatStore를 돌린다. events는 eventsStatus로 응답한다(200이면 끝나지 않는 스트림)
async function harness(eventsStatus = 200) {
  const { session } = await load('features/auth/session.js')
  const store = await load('features/chat/model/chatStore.js')
  const calls = [], intervals = []
  const real = { fetch: globalThis.fetch, setInterval: globalThis.setInterval }
  globalThis.document = { hidden: false, addEventListener() {}, removeEventListener() {} }
  globalThis.setInterval = (fn, ms) => { intervals.push(ms); return real.setInterval(fn, 1e9) }
  globalThis.fetch = async (url, init = {}) => {
    const path = String(url)
    calls.push(`${init.method || 'GET'} ${path}`)
    const json = (data) => ({ ok: true, status: 200, json: async () => ({ success: true, data }) })
    if (path.includes('/api/chat/events')) {
      if (eventsStatus !== 200) return { ok: false, status: eventsStatus, json: async () => ({}) }
      // 열린 채 머무는 스트림. 끊으면(abort) 읽기가 끝난다
      return { ok: true, status: 200, body: { getReader: () => ({ read: () => new Promise((resolve, reject) => init.signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })))), cancel: async () => {} }) } }
    }
    if (path.includes('/api/auth/refresh')) return { ok: false, status: 401, json: async () => ({ success: false }) }
    if (path.includes('/api/chat/rooms')) return json({ items: [room('r1', 3)], hasNext: false, nextCursor: null })
    if (path.includes('/api/chat/mentions')) return json({ items: [] })
    return json(null)
  }
  Object.assign(session, { accessToken: 'test-token', userId: 'u-badge', refreshToken: 'test-refresh' })
  await flush()
  const scope = effectScope()
  const count = (needle) => calls.filter((c) => c.includes(needle)).length
  const cleanup = async () => {
    scope.stop()
    for (const k of Object.keys(session)) delete session[k]
    await flush()
    store.chat.rooms = []
    globalThis.fetch = real.fetch; globalThis.setInterval = real.setInterval; delete globalThis.document
  }
  return { session, store, calls, intervals, scope, count, cleanup }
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
    assert.equal(h.count('PUT /api/chat/presence'), 2, '떠날 때 비활성을 한 번 보낸다')
    assert.equal(h.store.chat.connection, 'idle', '대화 화면이 없으면 SSE를 닫는다')
    assert.equal(h.store.chatBadgeCount.value, 3, '셸 폴링과 배지는 이어진다')
    await h.store.startChat(); await flush()
    assert.equal(h.count('/api/chat/events'), 2, '다시 열면 새 SSE 하나')
    h.store.stopChat(); await flush()
  } finally { await h.cleanup() }
})

test('SSE가 거절되면(401, 사용자당 5개 초과도 401로 온다) 토큰 갱신을 부르지 않고 짧게 다시 붙지 않는다', async () => {
  const h = await harness(401)
  try {
    await h.store.startChat(); await flush()
    await new Promise((r) => setTimeout(r, 200)); await flush()
    assert.equal(h.count('/api/chat/events'), 1)
    assert.equal(h.count('/api/auth/refresh'), 0, 'SSE 401은 refresh를 부르지 않는다')
    assert.equal(h.store.chat.connection, 'reconnecting')
    h.store.stopChat(); await flush()
  } finally { await h.cleanup() }
})

test('ChatWorkspace는 떠날 때 메신저 활성만 끄고 자기 몫만 놓는다, App.vue는 마운트 뒤 셸 동기화를 건다', () => {
  const w = read('features/chat/views/ChatWorkspace.vue')
  assert.match(w, /onBeforeUnmount\(\(\) => \{ setMessengerActive\(false\); stopChat\(\)/)
  const a = read('App.vue')
  assert.match(a, /onMounted\(\(\) => \{[\s\S]*holdChatWhileSignedIn\(\)/)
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
