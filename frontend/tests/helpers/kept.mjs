// 만료 뒤 다시 채우기 시험 도구: 로그인·만료는 실제 session.js로 일으키고, 멱등 키와 version을 검사하는 가짜 서버에 실제 화면의 script를 붙인다.
// 한계: 화면 요소는 그리지 않는다(자식 컴포넌트도 만들어지지 않는다). 모양·초점·읽어 주기는 브라우저에서 본다.
import assert from 'node:assert/strict'
import { createRenderer, h, nextTick, ssrContextKey } from 'vue'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'
import { load, startSsr, stopSsr } from './ssr.mjs'

export const settle = async (turns = 6) => { for (let i = 0; i < turns; i++) await new Promise((done) => setTimeout(done)) }
const node = () => ({})
const { createApp } = createRenderer({ insert() {}, remove() {}, createElement: node, createText: node, createComment: node, setText() {}, setElementText() {}, parentNode: () => null, nextSibling: () => null, patchProp() {} })
const memory = () => { const map = new Map(); return { getItem: (key) => map.get(key) ?? null, setItem: (key, value) => map.set(key, String(value)), removeItem: (key) => map.delete(key) } }
const answer = (status, data) => ({ ok: status < 400, status, json: async () => ({ success: status < 400, data, message: '서버 안내' }) })
const clone = (value) => JSON.parse(JSON.stringify(value))

let K, auth, confirmState, store, signedIn = false, apps = []
export const server = {
  /** 주소 → 기록 목록. 여기에 있는 주소만 목록·생성·수정·삭제를 답한다. */
  lists: {},
  /** 'GET /api/…' → (body, options) => 답할 data. 목록보다 먼저 본다. 던지면 그대로 실패한다. */
  on: {}, // 'GET /api/…' → 함수. 이 서버가 만든 기록의 ID는 made*로 적는다
  /** 받은 쓰기 요청. { method, path, key, body } */
  sent: [],
  /** 다음 쓰기를 처리한 뒤 답을 잃는다(결과를 모르는 저장). */
  loses: 0,
  /** 다음 쓰기를 처리한 뒤 502로 답한다. 연결 실패와 달리 오프라인 대기열에 들어가지 않는다. */
  breaks: 0,
  hold: null,
  change(path, id, patch) { const row = this.lists[path].find((item) => item.id === id); Object.assign(row, patch, { version: row.version + 1 }) },
  /** 다음 쓰기를 처리한 뒤 답을 붙잡는다. 돌려준 함수를 부르면 푼다. */
  pause() { let release; this.hold = new Promise((done) => { release = done }); return release },
  writes(method, path) { return this.sent.filter((one) => one.method === method && one.path.startsWith(path)) },
}
const made = new Map()
let count = 0
function write(method, base, id, body, key) {
  const rows = server.lists[base]
  if (method === 'POST') {
    if (key && made.has(key)) {
      const first = made.get(key)
      if (first.body !== JSON.stringify(body)) return answer(409)
      const row = rows.find((item) => item.id === first.id)
      return row ? answer(201, clone(row)) : answer(404)
    }
    const row = { ...body, id: 'made' + ++count, version: 1, updatedAt: '2026-12-31T00:00:00Z' }
    rows.unshift(row)
    if (key) made.set(key, { id: row.id, body: JSON.stringify(body) })
    return answer(201, clone(row))
  }
  const at = rows.findIndex((item) => item.id === id)
  if (at < 0) return answer(404)
  if (method === 'DELETE') { rows.splice(at, 1); return answer(200, null) }
  if (rows[at].version !== body.version) return answer(409)
  rows[at] = { ...body, id, version: rows[at].version + 1, updatedAt: rows[at].updatedAt }
  return answer(200, clone(rows[at]))
}
async function respond(url, options = {}) {
  const { method = 'GET' } = options, full = String(url).replace(/^https?:\/\/[^/]+/, ''), [path, query = ''] = full.split('?')
  const body = typeof options.body === 'string' ? JSON.parse(options.body) : options.body
  if (path === '/api/auth/login') { signedIn = true; const id = body.email.split('@')[0]; return answer(200, { userId: id, email: body.email, nickname: id, role: 'USER', accessToken: id + '-a', refreshToken: id + '-r' }) }
  if (path === '/api/auth/logout') return answer(200, {})
  if (!signedIn) return answer(401)
  const key = options.headers instanceof Headers ? options.headers.get('Idempotency-Key') : options.headers?.['Idempotency-Key']
  if (method !== 'GET') server.sent.push({ method, path, key: key ?? null, body })
  const custom = server.on[`${method} ${path}`] ?? server.on[`${method} ${path.replace(/\/made\d+/, '/made*')}`]
  const base = Object.keys(server.lists).filter((item) => path === item || path.startsWith(item + '/')).sort((a, b) => b.length - a.length)[0]
  const id = base && decodeURIComponent(path.slice(base.length + 1))
  let result
  if (custom) { const data = await custom(body, options); result = Number.isInteger(data?.status) ? answer(data.status, data.data) : answer(200, data) }
  else if (base && method === 'GET' && !id) result = answer(200, query.includes('page=') ? { items: clone(server.lists[base]), total: server.lists[base].length } : clone(server.lists[base]))
  else if (base && method === 'GET') { const row = server.lists[base].find((item) => item.id === id); result = row ? answer(200, clone(row)) : answer(404) }
  else if (base) result = write(method, base, id, body, key)
  else result = answer(method === 'GET' ? 404 : 200, {})
  if (method !== 'GET') {
    if (server.hold) { const held = server.hold; server.hold = null; await held }
    if (server.breaks > 0) { server.breaks--; return answer(502) }
    if (server.loses > 0) { server.loses--; throw new TypeError('Failed to fetch') }
  }
  return result
}

export async function start() {
  await startSsr()
  K = await load('features/auth/keptDrafts.mjs')
  auth = await load('features/auth/session.js')
  ;({ confirmState } = await load('design-system/components/tbConfirm.js'))
}
export async function stop() { leaveAll(); auth.clearSession(); await settle(); delete globalThis.window; await stopSsr() }
/** 시험마다 부른다. 로그아웃하고 서버·보관분을 비운다. */
export async function reset() {
  leaveAll()
  auth.clearSession()
  await settle()
  signedIn = false
  Object.assign(server, { lists: {}, on: {}, sent: [], loses: 0, breaks: 0, hold: null })
  made.clear()
  globalThis.fetch = respond
  K.setupKept({ storage: store = memory() })
  Object.assign(auth.sessionNotice, { ended: false, lostBoard: false, lostDraft: false })
}
const leaveAll = () => { for (const app of apps.splice(0)) app.unmount(); confirmState.resolve?.(false) }
export async function login(id = 'u1') { await auth.login(id + '@example.test', 'password-1'); await settle() }
/** 서버가 로그인을 끝낸다. 다음 요청이 401을 받고 갱신도 거절돼 이 창의 로그인이 끝난다. */
export async function expire() { signedIn = false; await auth.authorizedFetch('/api/any').catch(() => {}); await settle() }
/** 새로 고침. 화면과 메모리는 사라지고 탭 저장소만 남는다. */
export function refresh() { leaveAll(); K.setupKept({ storage: store }) }
export const entries = () => clone(K.kept.entries)
export const keys = () => K.kept.entries.map((entry) => entry.key)
export const notices = () => K.kept.notices
export const session = () => auth.session
export const openKept = (key, router) => load('features/records/useKeptDraft.mjs').then((helper) => helper.openWaiting(key, router))

/** 화면 하나(파일이나 컴포넌트)를 RouterView 아래에 붙인다. path는 주소 모양, url은 여는 주소다. */
export async function open(file, url, { path = url.split('?')[0], props = {} } = {}) {
  const component = typeof file === 'string' ? (await load(file)).default : file
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path, component: { render: () => h(component, props) } }, { path: '/:p(.*)*', component: { render: () => null } }] })
  await router.push(url)
  const unload = new Set()
  globalThis.window = { addEventListener: (type, fn) => { if (type === 'beforeunload') unload.add(fn) }, removeEventListener: (type, fn) => { if (type === 'beforeunload') unload.delete(fn) }, matchMedia: () => ({ matches: false }), scrollTo() {} }
  let vm
  const app = createApp({ render: () => h(RouterView) }).use(router)
  app.mixin({ created() { if (this.$.type === component) vm = this.$.setupState } })
  app.config.warnHandler = () => {} // SSR로 불러온 SFC에는 클라이언트 render가 없다는 경고뿐이다
  app.provide(ssrContextKey, {})
  app.mount({})
  apps.push(app)
  await settle()
  return {
    get vm() { return vm }, router, at: () => router.currentRoute.value.fullPath,
    close() { apps.splice(apps.indexOf(app), 1); app.unmount() },
    /** to로 가 본다. 물었는지를 돌려주고, 물었으면 reply로 답한다. */
    async go(to, reply = false) {
      const moving = router.push(to)
      await settle()
      const asked = Boolean(confirmState.open)
      if (asked) confirmState.resolve(reply)
      await moving; await settle()
      return asked
    },
    blocksUnload() { let blocked = false; for (const fn of unload) fn({ preventDefault() { blocked = true } }); return blocked },
  }
}
/** 확인 창이 떠 있으면 답한다. */
export async function confirm(reply) { await nextTick(); assert.ok(confirmState.open, '확인 창이 없다'); confirmState.resolve(reply); await settle() }
export const asking = () => Boolean(confirmState.open)

const NEVER = /password|passwd|token|phone|mobile|email|secret|file/i
/** 보관된 것 어디에도 담지 않는 칸이 없다. */
export function clean(value = entries()) {
  if (!value || typeof value !== 'object') return
  for (const [key, inner] of Object.entries(value)) { assert.ok(!NEVER.test(key) && key !== 'code', key); clean(inner) }
}
