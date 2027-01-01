// 사용자 창과 관리자 창이 refresh 토큰을 갱신·폐기할 때 둘 다 로그인이 유지되고, 로그아웃은 남는 토큰 없이 끝나는지 검사한다(IMP-065 (1)(2)(5)).
import test, { afterEach } from 'node:test'
import assert from 'node:assert/strict'

const KEY = 'timeflow.session.v1'
// 창마다 sessionStorage가 따로지만 시험에서는 전역 하나라, 창을 여는 순간의 저장 내용만 바꿔 끼운다
let tab = new Map()
globalThis.sessionStorage = { getItem: (key) => tab.get(key) ?? null, setItem: (key, value) => tab.set(key, String(value)) }

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const reply = (status, data) => ({ ok: status < 400, status, json: async () => ({ success: status < 400, data }) })

/**
 * 서버의 약속: 로그인 한 번의 토큰은 한 묶음이다. 갱신으로 바뀐 지 120초 안의 옛 토큰은 묶음이 살아 있으면 한 번 더 받고, 그 뒤에 오면 묶음을 모두 폐기한다.
 * 로그아웃은 토큰 없이 받고 묶음을 모두 폐기한다. bundle=false는 보낸 토큰 하나만 폐기하는 예전 서버다.
 */
function serve({ bundle = true } = {}) {
  const tokens = new Map(), access = new Map(), calls = []
  let count = 0, clock = 0, gate = null
  const issue = (user, group) => {
    count += 1
    const accessToken = `${user}-access-${count}`, refreshToken = `${user}-refresh-${count}`
    tokens.set(refreshToken, { user, group, rotated: null, reused: false, dead: false })
    access.set(accessToken, { expired: false, group })
    return { accessToken, refreshToken }
  }
  const alive = () => [...tokens].filter(([, t]) => !t.dead && t.rotated === null)
  globalThis.fetch = async (url, options = {}) => {
    const path = String(url), body = options.body ? JSON.parse(options.body) : {}
    const bearer = options.headers?.Authorization?.slice(7)
    calls.push({ path, body, bearer, keepalive: options.keepalive })
    if (path === '/api/auth/login') {
      const user = body.email.split('@')[0]
      return reply(200, { userId: user, email: body.email, nickname: user, role: 'ADMIN', ...issue(user, ++count) })
    }
    if (path === '/api/auth/refresh') {
      const row = tokens.get(body.refreshToken)
      let data = null
      if (row && !row.dead && row.rotated === null) { row.rotated = clock; data = issue(row.user, row.group) }
      else if (row && !row.dead && !row.reused && clock - row.rotated < 120 && alive().some(([, t]) => t.group === row.group)) { row.reused = true; data = issue(row.user, row.group) }
      else if (row && row.rotated !== null && clock - row.rotated >= 120) for (const other of tokens.values()) if (other.group === row.group) other.dead = true
      const held = gate
      gate = null
      await held
      return data ? reply(200, data) : reply(401)
    }
    if (path === '/api/admin/2fa/verify') {
      const { group } = access.get(bearer)
      for (const row of tokens.values()) if (row.group === group) { row.rotated ??= clock; row.reused = true }
      return reply(200, issue('u1', group))
    }
    if (path === '/api/auth/logout') {
      if (bearer && access.get(bearer)?.expired) return reply(401)
      const row = tokens.get(body.refreshToken)
      if (row) for (const other of tokens.values()) if (other === row || (bundle && other.group === row.group)) other.dead = true
      return reply(200, null)
    }
    return access.get(bearer)?.expired === false ? reply(200, []) : reply(401)
  }
  return {
    calls, alive: () => alive().map(([token]) => token),
    expire: () => { for (const row of access.values()) row.expired = true },
    pass: (seconds) => { clock += seconds },
    revokeAll: () => { for (const row of tokens.values()) row.dead = true },
    /** 다음 갱신의 답을 붙잡는다. 서버는 그대로 처리한다. */
    hold: () => { let open; gate = new Promise((resolve) => { open = resolve }); return open },
    refreshes: () => calls.filter((call) => call.path === '/api/auth/refresh').length,
    logouts: () => calls.filter((call) => call.path === '/api/auth/logout'),
  }
}

let opened = []
let windows = 0
/** 새 창(또는 새로 고친 창). copy는 window.open이 복사해 주는 sessionStorage 내용이다. */
async function open(copy) {
  tab = new Map(copy ? [[KEY, copy]] : [])
  const w = await import(`../src/features/auth/session.js?window=${++windows}`)
  opened.push(w)
  return w
}
const copyOf = (w) => JSON.stringify(w.session)
/** 로그인한 사용자 창과, 거기서 window.open으로 연 관리자 창. */
async function pair(email = 'u1@example.test') {
  const user = await open()
  await user.login(email, 'password-1')
  return [user, await open(copyOf(user))]
}
/** 서버가 갱신을 n번 받을 때까지 기다린다. */
const refreshed = async (server, n) => { const stop = Date.now() + 5000; while (server.refreshes() < n && Date.now() < stop) await sleep(5); assert.ok(server.refreshes() >= n, '갱신이 서버에 닿지 않았다') }
const get = async (w) => (await w.authorizedFetch('/api/tasks')).status
afterEach(() => { for (const w of opened) w.clearSession(); opened = [] })

test('두 창이 동시에 갱신해도, 그 뒤 따로 갱신해도 둘 다 로그인이 유지된다', async () => {
  const server = serve()
  const [user, admin] = await pair()
  server.expire()
  assert.deepEqual(await Promise.all([get(user), get(admin)]), [200, 200])
  await sleep(20)
  for (const w of [user, admin]) { server.expire(); server.pass(3600); assert.equal(await get(w), 200); await sleep(20) }
  assert.deepEqual([user.session.userId, admin.session.userId], ['u1', 'u1'])
})

test('한 창이 한참 뒤에 갱신해도 로그인이 유지된다', async () => {
  const server = serve()
  const [user, admin] = await pair()
  server.expire()
  assert.equal(await get(user), 200)
  await sleep(20)
  server.pass(3600); server.expire()
  assert.equal(await get(admin), 200)
  assert.equal(admin.session.userId, 'u1')
})

test('알림을 놓친 창은 로그인을 끝내기 전에 다른 창에 묻는다. 갱신한 창이 새로 고쳐도 답한다', async () => {
  const server = serve()
  const user = await open()
  await user.login('u1@example.test', 'password-1')
  const stale = copyOf(user)
  server.expire(); await get(user)
  server.expire(); await get(user)
  const reloaded = await open(copyOf(user))
  user.clearSession()
  const behind = await open(stale)
  server.pass(3600); server.expire()
  assert.equal(await get(behind), 200)
  assert.equal(behind.session.userId, 'u1')
  await sleep(20)
  server.expire()
  assert.equal(await get(reloaded), 200, '답해 준 창도 계속 쓸 수 있다')
})

test('뒤처진 창이 먼저 답해도 가장 새로운 토큰을 가진 창까지 물은 뒤에 갱신한다', async () => {
  const server = serve()
  const user = await open()
  await user.login('u1@example.test', 'password-1')
  const oldest = copyOf(user)
  server.expire(); await get(user)
  const older = copyOf(user)
  server.expire(); await get(user)
  // 먼저 연 창이 먼저 답한다
  const late = await open(older), newest = await open(copyOf(user))
  user.clearSession()
  const behind = await open(oldest)
  server.pass(3600); server.expire()
  assert.equal(await get(behind), 200)
  await sleep(20)
  for (const w of [late, newest]) { server.expire(); assert.equal(await get(w), 200) }
})

test('관리자의 다시 확인을 놓친 창도 그 창의 새 토큰을 받아 갱신한다', async () => {
  const server = serve()
  const [user, admin] = await pair()
  const stale = copyOf(user)
  await admin.renewTokens('/api/admin/2fa/verify', { method: 'POST', body: '{}' })
  user.clearSession()
  const behind = await open(stale)
  server.pass(3600); server.expire()
  assert.equal(await get(behind), 200)
  await sleep(20)
  server.expire()
  assert.equal(await get(admin), 200)
})

test('답할 창이 없으면 잠깐만 기다리고 지금 토큰으로 한 번 갱신한다', async () => {
  const server = serve()
  const user = await open()
  await user.login('u1@example.test', 'password-1')
  server.expire()
  const started = Date.now()
  assert.deepEqual(await Promise.all([get(user), get(user)]), [200, 200])
  assert.ok(Date.now() - started < 1000)
  assert.equal(server.refreshes(), 1)
})

test('갱신이 거절될 때마다 다른 창에 묻고, 마지막 거절 뒤에 받은 토큰으로도 로그인을 잇는다', async () => {
  serve()
  const user = await open()
  await user.login('u1@example.test', 'password-1')
  globalThis.fetch = async (url, { headers }) => reply(headers?.Authorization === 'Bearer access-4' ? 200 : 401)
  // 보내기 전에 물을 때는 답하지 않고, 거절된 뒤에 물을 때만 답하는 창
  const peer = new BroadcastChannel('timeflow.auth.v1')
  let asks = 0
  peer.onmessage = ({ data }) => {
    if (data.type !== 'ask' || ++asks % 2) return
    peer.postMessage({ type: 'tokens', userId: 'u1', from: data.from, accessToken: `access-${asks}`, refreshToken: `refresh-${asks}` })
  }
  try { assert.equal(await get(user), 200) } finally { peer.close() }
  assert.deepEqual([asks, user.session.userId, user.session.refreshToken, user.sessionNotice.ended], [4, 'u1', 'refresh-4', false])
})

test('다른 창의 답을 기다리는 사이에 다른 계정으로 로그인하면 새 계정의 토큰은 갱신하지 않는다', async () => {
  const server = serve()
  const user = await open()
  await user.login('u1@example.test', 'password-1')
  server.expire()
  const waiting = get(user)
  await sleep(50)
  user.clearSession()
  await user.login('u2@example.test', 'password-1')
  await waiting
  assert.deepEqual([server.refreshes(), user.session.userId], [0, 'u2'])
})

test('갱신 도중 새로 고친 창은 서버가 옛 토큰을 한 번 더 받아 주어 로그인이 유지된다', async () => {
  const server = serve()
  const user = await open()
  await user.login('u1@example.test', 'password-1')
  server.expire()
  const release = server.hold()
  const lost = get(user)
  await refreshed(server, 1)
  const reloaded = await open(copyOf(user))
  assert.equal(await get(reloaded), 200)
  assert.equal(reloaded.session.userId, 'u1')
  release(); await lost
})

test('갱신 중에 다른 창의 새 토큰을 받아 써도 기다리던 요청은 다시 보낸다', async () => {
  const server = serve()
  const [user, admin] = await pair()
  server.expire()
  const release = server.hold()
  const waiting = get(admin)
  await refreshed(server, 1)
  assert.equal(await get(user), 200)
  await sleep(20)
  release()
  assert.equal(await waiting, 200)
})

test('로그아웃은 토큰을 새로 받지 않고 Authorization 없이 지금 refresh 토큰을 보내며, 두 창이 모두 끝난다', async () => {
  const server = serve()
  const [user, admin] = await pair()
  server.expire(); await get(admin); await sleep(20)
  server.expire()
  const refreshed = server.refreshes()
  await user.logout()
  await sleep(50)
  assert.deepEqual([user.session.userId, admin.session.userId], [undefined, undefined])
  assert.deepEqual(server.alive(), [])
  assert.equal(server.refreshes(), refreshed)
  assert.deepEqual(server.logouts().map((call) => call.bearer), server.logouts().map(() => undefined))
})

test('access 토큰이 만료된 채 로그아웃해도 살아 있는 refresh 토큰이 남지 않는다', async () => {
  const server = serve({ bundle: false })
  const user = await open()
  await user.login('u1@example.test', 'password-1')
  server.expire()
  await user.logout()
  assert.deepEqual(server.alive(), [])
})

test('로그아웃 전 마지막 저장이 갱신을 해야 해도 저장한 뒤에 그 새 토큰을 폐기한다', async () => {
  const server = serve({ bundle: false })
  const user = await open()
  await user.login('u1@example.test', 'password-1')
  let saved
  user.onSignOut(async () => { saved = (await user.authorizedFetch('/api/settings/start', { method: 'POST', body: '{}' })).status })
  server.expire()
  await user.logout()
  assert.equal(saved, 200)
  assert.deepEqual(server.alive(), [])
  assert.equal(user.sessionNotice.ended, false)
})

test('마지막 저장이 끝나지 않아도 3초 안에 로그아웃하고, refresh 토큰은 폐기한다', async () => {
  const server = serve()
  const user = await open()
  await user.login('u1@example.test', 'password-1')
  user.onSignOut(() => new Promise(() => {}))
  const started = Date.now()
  await user.logout().catch(() => {})
  assert.ok(Date.now() - started < 4000)
  assert.equal(user.session.userId, undefined)
  assert.deepEqual(server.alive(), [])
})

test('로그아웃하는 동안 갱신이 거절돼도 로그인이 끝났다고 알리지 않는다', async () => {
  const server = serve()
  const user = await open()
  await user.login('u1@example.test', 'password-1')
  user.onSignOut(() => sleep(300))
  server.expire(); server.revokeAll()
  const release = server.hold()
  const waiting = get(user)
  await refreshed(server, 1)
  const leaving = user.logout()
  release()
  await Promise.all([waiting, leaving])
  assert.equal(user.sessionNotice.ended, false)
  assert.equal(user.session.userId, undefined)
})

test('다른 계정의 창과, 같은 계정이라도 따로 로그인한 창에는 토큰이 섞이지 않는다', async () => {
  const server = serve()
  const [user, admin] = await pair()
  await admin.login('u2@example.test', 'password-1')
  const other = await open()
  await other.login('u1@example.test', 'password-1')
  const kept = [admin.session.refreshToken, other.session.refreshToken]
  server.expire()
  assert.equal(await get(user), 200)
  await sleep(20)
  assert.deepEqual([admin.session.refreshToken, other.session.refreshToken], kept)
  assert.deepEqual([admin.session.userId, other.session.userId], ['u2', 'u1'])
})

test('서버가 거절하고 답할 창이 없으면 로그인을 끝낸다', async () => {
  const server = serve()
  const [user] = await pair()
  server.expire(); server.revokeAll()
  assert.equal(await get(user), 401)
  assert.equal(user.session.userId, undefined)
  assert.equal(user.sessionNotice.ended, true)
})

test('BroadcastChannel이 없는 환경에서도 로그인·갱신·로그아웃이 그대로 되고 거절은 바로 끝낸다', async () => {
  const Channel = globalThis.BroadcastChannel
  globalThis.BroadcastChannel = undefined
  let user
  try { user = await open() } finally { globalThis.BroadcastChannel = Channel }
  const server = serve()
  await user.login('u1@example.test', 'password-1')
  server.expire()
  assert.equal(await get(user), 200)
  server.expire(); server.revokeAll()
  const started = Date.now()
  assert.equal(await get(user), 401)
  assert.ok(Date.now() - started < 500)
  await user.login('u1@example.test', 'password-1')
  await user.logout()
  assert.deepEqual(server.alive(), [])
})

test('로그아웃을 기다리는 사이에 같은 창에서 다시 로그인하면 옛 로그인만 끝나고 새 로그인은 남는다', async () => {
  for (const order of ['로그아웃 중에 로그인', '로그인 요청 뒤에 로그아웃']) {
    const server = serve({ bundle: false })
    const user = await open()
    await user.login('u1@example.test', 'password-1')
    const old = user.session.refreshToken
    user.onSignOut(() => sleep(300))
    const again = () => user.login('u1@example.test', 'password-1')
    let leaving, entering
    if (order === '로그아웃 중에 로그인') { leaving = user.logout(); await sleep(20); entering = again() } else { entering = again(); leaving = user.logout() }
    await Promise.all([leaving, entering])
    assert.equal(user.session.userId, 'u1', order)
    assert.deepEqual(server.logouts().map((call) => call.body.refreshToken), [old], order)
    assert.deepEqual(server.alive(), [user.session.refreshToken], order)
  }
})

test('창 셋에서 새 토큰을 가진 창의 답이 늦어 둘이 같은 토큰을 받아도 모두 로그인이 유지된다', async () => {
  const server = serve()
  const newest = await open()
  await newest.login('u1@example.test', 'password-1')
  const stale = copyOf(newest)
  server.expire(); await get(newest)
  const behind = [await open(stale), await open(stale)]
  server.pass(3600); server.expire()
  const releaseNewest = server.hold()
  const first = get(newest)
  await refreshed(server, 2)
  const others = Promise.all(behind.map(get))
  // 두 창이 받은 토큰으로 갱신하기 전에, 먼저 받아 가는 답 하나를 붙잡는다
  const releaseReuse = server.hold()
  await refreshed(server, 4)
  await sleep(300)
  releaseReuse()
  assert.deepEqual(await others, [200, 200])
  releaseNewest()
  assert.equal(await first, 200)
  assert.deepEqual([newest, ...behind].map((w) => w.session.userId), ['u1', 'u1', 'u1'])
})

test('로그아웃 전 저장을 기다리는 사이에 창을 닫아도 폐기 요청이 나간다', async () => {
  const listeners = new Set()
  globalThis.window = { addEventListener: (type, fn) => type === 'pagehide' && listeners.add(fn), removeEventListener: (type, fn) => type === 'pagehide' && listeners.delete(fn) }
  try {
    const server = serve()
    const elsewhere = await open()
    await elsewhere.login('u1@example.test', 'password-1')
    const user = await open()
    await user.login('u1@example.test', 'password-1')
    let finish
    user.onSignOut(() => new Promise((resolve) => { finish = resolve }))
    const leaving = user.logout()
    await sleep(20)
    assert.equal(server.logouts().length, 0, '저장하는 동안은 아직 폐기하지 않는다')
    for (const close of listeners) close()
    assert.deepEqual(server.logouts().map((call) => call.keepalive), [true])
    // 새로 고쳐도 로그인된 것처럼 남지 않고, 따로 로그인한 창에도 바로 알린다
    assert.equal(user.session.userId ?? null, null, '저장된 세션도 지운다')
    await sleep(50)
    assert.deepEqual([elsewhere.session.userId ?? null, server.alive()], [null, []])
    finish(); await leaving
    assert.equal(server.logouts().filter((call) => call.keepalive).length, server.logouts().length)
    assert.equal(listeners.size, 0)
  } finally { delete globalThis.window }
})
