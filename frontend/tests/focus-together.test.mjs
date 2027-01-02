// 같이 하기 카드(설계 6): 상태별 화면, 참여·나가기, 자동 갱신, 신호·다시 읽기, 차단·신고를 가짜 서버로 검사한다.
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compile, effectScope, h, nextTick, onScopeDispose } from 'vue'
import { createRouter, createMemoryHistory } from 'vue-router'
import { fakeServer } from './helpers/recording-server.mjs'
import { startSsr, stopSsr, load, drawn, render } from './helpers/ssr.mjs'
import { EN } from '../src/features/i18n/dictionary.mjs'

const CARD = 'components/focus/FocusTogether.vue'
let parts, session, chatStore, confirmState
const blank = () => null
/** 실제 컴포넌트를 흉내 낸 요소에 그리게 엮는다. */
async function whole(file, components) {
  const sfc = (await load(file)).default, source = readFileSync(new URL('../src/' + file, import.meta.url), 'utf8')
  const setup = (own, context) => Object.defineProperties({}, (({ __isScriptSetup, ...state }) => state)(Object.getOwnPropertyDescriptors(sfc.setup(own, context))))
  return { ...sfc, ssrRender: undefined, setup, render: compile(source.slice(source.indexOf('<template>') + 10, source.lastIndexOf('</template>'))), components }
}
const TbModal = { props: ['title', 'size'], emits: ['close'], setup: (props, { slots, emit }) => () => h('dialog', { title: props.title, onClose: () => emit('close') }, slots.default?.()) }
const ReportModal = { props: ['title', 'submit'], emits: ['close', 'sent'], setup: (props, { emit }) => () => h('dialog', { title: props.title }, [h('button', { onClick: async () => { await props.submit('스팸'); emit('sent') } }, '보내기')]) }

before(async () => {
  await startSsr()
  session = (await load('features/auth/session.js')).session
  chatStore = await load('features/chat/model/chatStore.js')
  confirmState = (await load('design-system/components/tbConfirm.js')).confirmState
  // 기록 상태는 앱에 한 벌이다. SSR 안에서 처음 만들면 계정 감시가 걸리지 않아 먼저 만들어 둔다
  const scope = effectScope(), { useRecording } = await load('features/recording/useRecording.js')
  scope.run(() => useRecording()); scope.stop()
  const RouterLink = (_, { slots }) => slots.default?.({ href: '#', navigate: () => {} })
  const base = { AppIcon: blank, RouterLink, TbModal, ReportModal }
  for (const name of ['TbButton', 'TbField', 'TbBadge', 'TbStateView']) base[name] = await whole(`design-system/components/${name}.vue`, { ...base })
  parts = base
})
after(stopSsr)

const flush = async () => { for (let i = 0; i < 8; i += 1) { await nextTick(); await new Promise((r) => setImmediate(r)) } }
const all = (el) => [el, ...el.kids.flatMap(all)]
const words = (el) => all(el).map((each) => each.text).join('')
const person = (userId, over) => ({ userId, nickname: userId, state: 'FOCUSING', elapsedSeconds: 60, ...over })
const record = (over) => ({ id: 'recording-000000001', state: 'RUNNING', version: 1, title: '비밀 제목', ...over })
const rooms = [{ id: 'r1', name: '스터디', unreadCount: 0, members: [] }, { id: 'r2', name: '동아리', unreadCount: 0, members: [] }]

/** 가짜 서버·시계·문서를 두고 카드를 그린다. options로 서버 상태와 카드 입력을 정한다. */
async function card(t, { hold = [], joined = null, people = { r1: [person('민준')], r2: [] }, roomList = rooms, offPage = [], props = {}, fail = {}, restriction = null } = {}) {
  const server = { joined, people: structuredClone(people), total: {}, calls: [], fail: { ...fail }, gates: {}, release: {} }
  for (const key of hold) server.gates[key] = [(resolve) => { server.release[key] = resolve }]
  const timers = [], intervals = [], heard = {}
  let clock = 0, push = () => {}
  const real = { fetch: globalThis.fetch, setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout, setInterval: globalThis.setInterval, clearInterval: globalThis.clearInterval, now: Date.now, document: globalThis.document }
  const base = real.now()
  Date.now = () => base + clock
  globalThis.setTimeout = (fn, ms = 0, ...args) => { if (ms < 1000) return real.setTimeout(fn, ms, ...args); const id = { at: clock + ms, fn }; timers.push(id); return id }
  globalThis.clearTimeout = (id) => { const i = timers.indexOf(id); if (i >= 0) timers.splice(i, 1); else real.clearTimeout(id) }
  globalThis.setInterval = (fn, ms) => { const id = { fn, ms }; intervals.push(id); return id }
  globalThis.clearInterval = (id) => { const i = intervals.indexOf(id); if (i >= 0) intervals.splice(i, 1) }
  const body = {}
  globalThis.document = { body, activeElement: body, hidden: false, addEventListener: (name, fn) => { (heard[name] ??= new Set()).add(fn) }, removeEventListener: (name, fn) => { heard[name]?.delete(fn) } }
  const stream = (signal) => {
    const queue = [], encoder = new TextEncoder()
    let wake = () => {}
    push = (data) => { queue.push(encoder.encode(`event: changed\ndata: ${JSON.stringify(data)}\n\n`)); wake() }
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
  const view = (roomId) => {
    const list = server.people[roomId] ?? []
    return { joined: server.joined === roomId, total: server.total[roomId] ?? list.length, participants: list }
  }
  const answer = (method, path, data) => {
    if (path === '/api/user/community-restriction') return restriction
    if (path === '/api/focus/room') return { roomId: server.joined }
    const focus = path.match(/^\/api\/focus\/rooms\/(\w+)$/)
    if (focus && method === 'DELETE') { if (server.joined === focus[1]) server.joined = null; return undefined }
    if (focus) {
      if (method === 'PUT' && data.join) server.joined = focus[1]
      return view(focus[1])
    }
    const blocked = path.match(/^\/api\/share\/blocks\/(.+)$/)
    if (blocked) { for (const key of Object.keys(server.people)) server.people[key] = server.people[key].filter((p) => p.userId !== decodeURIComponent(blocked[1])); return null }
    if (path === '/api/chat/rooms') return { items: roomList, hasNext: false, nextCursor: null }
    if (path.startsWith('/api/chat/rooms/')) return [...roomList, ...offPage].find((r) => path.endsWith(r.id))
    return { items: [] }
  }
  globalThis.fetch = async (url, init = {}) => {
    const method = init.method || 'GET', path = String(url).split('?')[0], data = init.body ? JSON.parse(init.body) : undefined
    const key = `${method} ${path}`
    server.calls.push({ key, data })
    if (path === '/api/chat/events') return stream(init.signal)
    // 실패는 한 번만 쓰고 지운다. 배열이 아니면 계속 실패한다
    const failure = Array.isArray(server.fail[key]) ? server.fail[key].shift() : server.fail[key]
    const result = failure ? undefined : answer(method, path, data)
    const snapshot = result === undefined ? result : structuredClone(result)
    if (server.gates[key]?.length) await new Promise(server.gates[key].shift())
    if (failure?.status === 0) throw new TypeError('network')
    if (failure) return { ok: false, status: failure.status, json: async () => ({ success: false, message: failure.message }) }
    if (method === 'DELETE' && path.startsWith('/api/focus/')) return { ok: true, status: 204, json: async () => null }
    return { ok: true, status: 200, json: async () => ({ success: true, data: snapshot }) }
  }
  Object.assign(session, { accessToken: 'token', refreshToken: 'refresh' })
  session.userId = 'me'
  await flush()
  const started = []
  const app = await drawn(CARD, { active: null, saved: null, ensureTimer: async () => { started.push(1); return record() }, inputError: '', ...props }, parts)
  await flush()
  const h2 = {
    server, started, root: app.root, text: app.text,
    // 초점. 가짜 요소는 서로를 가리키므로 참·거짓으로 견준다
    on: (el) => globalThis.document.activeElement === el, away: () => globalThis.document.activeElement === globalThis.document.body,
    title: () => app.find('h3')[0], exposed: () => app.app._instance.exposed,
    set: async (name, value) => { app.app._instance.props[name] = value; await flush() },
    buttons: () => app.find('button'),
    button: (label) => app.find('button').find((b) => words(b).trim() === label || b['aria-label'] === label),
    press: async (label) => { const target = h2.button(label); assert.ok(target, `단추 ${label}`); target.on.click({ preventDefault() {} }); await flush() },
    choose: async (id) => { app.find('select')[0].on.change({ target: { value: id } }); await flush() },
    rows: () => app.find('li').map((li) => words(li)),
    dialog: () => app.find('dialog')[0],
    sent: (key) => server.calls.filter((call) => call.key === key),
    puts: () => server.calls.filter((call) => call.key.startsWith('PUT /api/focus/')).map((call) => call.data),
    events: () => server.calls.filter((call) => call.key === 'GET /api/chat/events').length,
    advance: async (ms) => {
      clock += ms
      for (const t of timers.filter((each) => each.at <= clock)) { timers.splice(timers.indexOf(t), 1); t.fn() }
      await flush()
    },
    tick: async () => { clock += 30000; for (const each of intervals.filter((i) => i.ms === 30000)) each.fn(); await flush() },
    signal: async (data) => { push(data); await flush() },
    visible: async (value) => { globalThis.document.hidden = !value; for (const fn of heard.visibilitychange ?? []) fn(); await flush() },
    gate: (key) => { let release; (server.gates[key] ??= []).push((resolve) => { release = resolve }); return async () => { release(); await flush() } },
    unmount: async () => { app.app.unmount(); await flush() },
  }
  let mounted = true
  const unmount = h2.unmount
  h2.unmount = async () => { mounted = false; await unmount() }
  t.after(async () => {
    if (mounted) app.app.unmount()
    confirmState.resolve?.(false)
    for (const key of Object.keys(session)) delete session[key]
    for (let i = 0; i < 5; i += 1) chatStore.stopChat()
    await flush()
    Object.assign(globalThis, { fetch: real.fetch, setTimeout: real.setTimeout, clearTimeout: real.clearTimeout, setInterval: real.setInterval, clearInterval: real.clearInterval, document: real.document })
    Date.now = real.now
  })
  return h2
}
const GET1 = 'GET /api/focus/rooms/r1', PUT1 = 'PUT /api/focus/rooms/r1'

test('참여 중이 아니면 방을 고르지 않은 채 시작하고, 고르고 읽은 뒤에만 실시간 연결을 연다', async (t) => {
  const c = await card(t)
  assert.match(c.text(), /방을 골라 주세요/)
  assert.match(c.text(), /스터디/)
  assert.equal(c.events(), 0)
  assert.equal(c.sent(GET1).length, 0)
  await c.choose('r1')
  assert.equal(c.events(), 1)
  assert.match(c.text(), /1명 참여 중/)
  assert.match(c.text(), /참여하지 않은 구성원도 볼 수 있어요/)
  assert.ok(c.button('타이머 시작하고 참여'))
  assert.equal(c.sent('GET /api/chat/rooms/r1').length, 0, '대화 화면이 아니라 방·메시지는 읽지 않는다')
})

test('503이면 서버 문구와 다시 시도만 보이고 방도 실시간 연결도 부르지 않는다', async (t) => {
  const message = '이 서버에서는 같이 하기를 쓸 수 없어요.'
  const c = await card(t, { fail: { 'GET /api/focus/room': [{ status: 503, message }] } })
  assert.match(c.text(), /이 서버에서는 같이 하기를 쓸 수 없어요\./)
  assert.equal(c.sent('GET /api/chat/rooms').length, 0)
  assert.equal(c.events(), 0)
  await c.press('다시 시도')
  assert.match(c.text(), /방을 골라 주세요/)
})

test('방을 읽다가 503이면 연결을 놓고 쓸 수 없음을 보인다', async (t) => {
  const c = await card(t)
  await c.choose('r1')
  c.server.fail[GET1] = { status: 503, message: '같이 하기를 잠시 쓸 수 없어요.' }
  await c.tick()
  assert.match(c.text(), /같이 하기를 잠시 쓸 수 없어요\./)
  assert.doesNotMatch(c.text(), /1명 참여 중/)
  assert.equal(chatStore.chat.connection, 'idle', '카드만 붙잡고 있었으므로 놓으면 연결도 닫힌다')
})

test('함께할 방이 없으면 대화 만들기로 안내한다', async (t) => {
  const c = await card(t, { roomList: [] })
  assert.match(c.text(), /함께할 채팅방이 없어요/)
  assert.match(c.text(), /커뮤니티 방은 채팅을 한 번 열면 여기에 나와요/)
  assert.match(c.text(), /대화 만들기/)
  assert.equal(c.events(), 0)
})

test('인원 수는 서버의 total이고, 나는 나로, 상태는 글자로, 시간은 분으로 보인다. 타이머 제목은 없다', async (t) => {
  const c = await card(t, { people: { r1: [person('me', { elapsedSeconds: 59 }), person('민준', { elapsedSeconds: 1139 }), person('서연', { state: 'RESTING', elapsedSeconds: 3600 })] }, props: { active: record() } })
  c.server.total.r1 = 101
  await c.choose('r1')
  assert.match(c.text(), /101명 참여 중/)
  const [mine, focusing, resting] = c.rows()
  assert.match(mine, /^나.*집중.*1분 미만$/)
  assert.match(focusing, /민준.*집중.*18분.*관리/)
  assert.match(resting, /서연.*쉼.*1시간/)
  assert.ok(c.button('관리, 민준님 차단·신고'))
  assert.equal(c.buttons().filter((b) => b['aria-label']?.endsWith('차단·신고')).length, 2, '내 줄에는 관리가 없다')
  assert.doesNotMatch(c.text(), /비밀 제목/)
  assert.ok(c.button('참여하기'))
})

test('관리 단추의 접근 이름은 보이는 글자로 시작한다(영어도 같다)', () => {
  const key = '관리, {name}님 차단·신고'
  assert.ok(key.startsWith('관리'))
  assert.equal(EN[key], `${EN['관리']}, block or report {name}`)
})

test('참여자가 없으면 그 사실을 말한다', async (t) => {
  const c = await card(t)
  await c.choose('r2')
  assert.match(c.text(), /아직 집중하는 사람이 없어요/)
})

test('타이머 입력이 틀리면 참여를 누를 수 없다', async (t) => {
  const c = await card(t, { props: { inputError: '1분부터' } })
  await c.choose('r1')
  assert.equal(c.button('타이머 시작하고 참여')['aria-disabled'], 'true')
  await c.press('타이머 시작하고 참여')
  assert.equal(c.started.length, 0)
  assert.equal(c.puts().length, 0)
})

test('타이머 없이 참여하면 타이머를 시작한 뒤 join:true를 보낸다. 시작에 실패하면 보내지 않는다', async (t) => {
  let result = null
  const c = await card(t, { props: { ensureTimer: async () => result } })
  await c.choose('r1')
  await c.press('타이머 시작하고 참여')
  assert.equal(c.puts().length, 0)
  result = record()
  await c.press('타이머 시작하고 참여')
  assert.deepEqual(c.puts(), [{ recordingId: record().id, join: true }])
  assert.ok(c.button('참여 끝내기'))
  assert.match(c.text(), /타이머를 시작하면 다시 보여요/, '내 줄이 없는 참여 중')
  await c.set('active', record())
  assert.equal(c.puts().length, 1, '방금 붙인 타이머는 다시 보내지 않는다')
})

test('참여가 실패하면 문구를 보이고 같은 단추로 다시 한다', async (t) => {
  const c = await card(t, { props: { active: record() }, fail: { [PUT1]: [{ status: 409, message: '진행 중인 타이머가 없어요.' }] } })
  await c.choose('r1')
  await c.press('참여하기')
  assert.match(c.text(), /진행 중인 타이머가 없어요\./)
  await c.press('참여하기')
  assert.ok(c.button('참여 끝내기'))
})

test('다른 방에서는 이 방으로 옮기기가 된다', async (t) => {
  const c = await card(t, { joined: 'r1', props: { active: record() } })
  await c.choose('r2')
  await c.press('이 방으로 옮기기')
  assert.deepEqual(c.sent('PUT /api/focus/rooms/r2').map((call) => call.data), [{ recordingId: record().id, join: true }])
  assert.ok(c.button('참여 끝내기'))
})

test('타이머가 없으면 다른 방에서도 타이머 시작하고 참여라고 알린다', async (t) => {
  const c = await card(t, { joined: 'r1' })
  await c.choose('r2')
  assert.ok(c.button('타이머 시작하고 참여'))
  assert.equal(c.button('이 방으로 옮기기'), undefined)
})

test('참여 끝내기는 DELETE를 보내고 알림 없이 참여 전 모양이 된다', async (t) => {
  const c = await card(t, { joined: 'r1' })
  await c.press('참여 끝내기')
  assert.equal(c.sent('DELETE /api/focus/rooms/r1').length, 1)
  assert.doesNotMatch(c.text(), /참여가 끝났어요/)
  assert.ok(c.button('타이머 시작하고 참여'))
})

test('다른 곳에서 참여가 끝나면 알리고 자동 갱신을 멈춘다', async (t) => {
  const c = await card(t, { joined: 'r1', props: { active: record() } })
  assert.equal(c.puts().length, 1)
  c.server.joined = null
  await c.tick()
  assert.match(c.text(), /참여가 끝났어요/)
  assert.ok(c.button('참여하기'))
  await c.set('active', record({ state: 'PAUSED', version: 2 }))
  assert.equal(c.puts().length, 1)
})

test('열 때 참여 중이고 진행 중 타이머가 있으면 join:false를 한 번만 보낸다', async (t) => {
  const c = await card(t, { joined: 'r1', props: { active: record() } })
  assert.deepEqual(c.puts(), [{ recordingId: record().id, join: false }])
  await c.tick()
  await c.tick()
  assert.equal(c.puts().length, 1)
})

test('타이머가 늦게 읽혀도 붙이고, 일시정지·종료·되돌리기에 각각 보내며 취소에는 보내지 않는다', async (t) => {
  const c = await card(t, { joined: 'r1' })
  assert.equal(c.puts().length, 0)
  await c.set('active', record())
  await c.set('active', record({ state: 'PAUSED', version: 2 }))
  await c.set('active', null)
  await c.set('saved', record({ state: 'COMPLETED', version: 3 }))
  await c.set('saved', null)
  await c.set('active', record({ version: 4 }))
  assert.deepEqual(c.puts(), Array(4).fill({ recordingId: record().id, join: false }))
  await c.set('active', null)
  assert.equal(c.puts().length, 4, '취소는 보낼 것이 없다')
})

test('새 타이머를 본 뒤에는 그 전에 끝낸 기록을 다시 보내지 않는다', async (t) => {
  const c = await card(t, { joined: 'r1' })
  await c.set('active', record())
  await c.set('active', null)
  await c.set('saved', record({ state: 'COMPLETED', version: 2 }))
  await c.set('active', record({ id: 'recording-000000002' }))
  await c.set('active', null)
  assert.deepEqual(c.puts().map((data) => data.recordingId), [record().id, record().id, 'recording-000000002'])
})

test('열기 전에 끝낸 기록(saved)은 보내지 않는다', async (t) => {
  const c = await card(t, { joined: 'r1', props: { saved: record({ state: 'COMPLETED' }) } })
  await c.tick()
  assert.equal(c.puts().length, 0)
})

test('열 때 갱신 응답이 첫 읽기보다 먼저 와도 실시간 연결을 연다', async (t) => {
  const c = await card(t, { hold: [GET1], joined: 'r1', props: { active: record() } })
  assert.equal(c.puts().length, 1)
  c.server.release[GET1]()
  await flush()
  assert.equal(c.events(), 1)
})

test('통신 실패는 연결 안내 문구로 보인다', async (t) => {
  const c = await card(t, { fail: { 'GET /api/focus/room': [{ status: 0 }] } })
  assert.match(c.text(), /서버에 연결하지 못했어요/)
})

test('409면 참여 방만 다시 읽고 같은 값을 다시 보내지 않으며 join:true를 보내지 않는다. 옮긴 방에도 보내지 않는다', async (t) => {
  const c = await card(t, { joined: 'r1' })
  c.server.fail[PUT1] = { status: 409, message: '참여 중이 아니에요.' }
  c.server.joined = 'r2'
  const before = c.sent('GET /api/focus/room').length
  await c.set('active', record())
  assert.equal(c.sent('GET /api/focus/room').length, before + 1)
  assert.match(c.text(), /참여가 끝났어요/)
  await c.tick()
  await c.tick()
  assert.equal(c.puts().length, 1)
  assert.equal(c.sent('PUT /api/focus/rooms/r2').length, 0)
})

test('참여 방을 다시 확인하는 사이 방을 바꿔도 참여 상태는 맞춘다', async (t) => {
  const c = await card(t, { joined: 'r1' })
  c.server.fail[PUT1] = { status: 409, message: '참여 중이 아니에요.' }
  c.server.joined = null
  const release = c.gate('GET /api/focus/room')
  await c.set('active', record())
  await c.choose('r2')
  await release()
  assert.ok(c.button('참여하기'))
  assert.doesNotMatch(c.text(), /참여가 끝났어요/, '알림은 보던 방의 참여가 끝났을 때만')
})

test('갱신이 통신 실패면 30초 뒤 다시 보낸다', async (t) => {
  const c = await card(t, { joined: 'r1', fail: { [PUT1]: [{ status: 0 }] } })
  await c.set('active', record())
  assert.equal(c.puts().length, 1)
  await c.tick()
  assert.equal(c.puts().length, 2)
  await c.tick()
  assert.equal(c.puts().length, 2)
})

test('갱신은 한 번에 하나만 보내고, 사이에 바뀐 것은 마지막 값만 보낸다', async (t) => {
  const c = await card(t, { joined: 'r1' })
  const release = c.gate(PUT1)
  await c.set('active', record())
  await c.set('active', record({ state: 'PAUSED', version: 2 }))
  await c.set('active', record({ id: 'recording-000000002', version: 1 }))
  assert.equal(c.puts().length, 1)
  await release()
  assert.deepEqual(c.puts().map((data) => data.recordingId), [record().id, 'recording-000000002'])
})

test('참여 전에 보낸 읽기가 참여 뒤에 도착해도 버린다', async (t) => {
  const c = await card(t, { props: { active: record() } })
  await c.choose('r1')
  const release = c.gate(GET1)
  await c.tick()
  await c.press('참여하기')
  await release()
  assert.doesNotMatch(c.text(), /참여가 끝났어요/)
  assert.ok(c.button('참여 끝내기'))
})

test('참여를 보내는 동안에는 읽지 않고 방을 바꾸지 못하며 단추는 처리 중이다', async (t) => {
  const c = await card(t, { props: { active: record() } })
  await c.choose('r1')
  const release = c.gate(PUT1)
  await c.press('참여하기')
  const reads = c.sent(GET1).length
  await c.tick()
  assert.equal(c.sent(GET1).length, reads)
  assert.equal(all(c.root).find((el) => el.tag === 'select').disabled, true)
  assert.equal(c.button('참여하기')['aria-busy'], 'true')
  await release()
  assert.ok(c.button('참여 끝내기'))
})

test('계정이 바뀌면 비우고, 이전 계정의 늦은 응답은 버린다', async (t) => {
  const c = await card(t)
  await c.choose('r1')
  const release = c.gate(GET1)
  await c.tick()
  session.userId = 'other'
  await flush()
  assert.match(c.text(), /방을 골라 주세요/)
  const opened = c.events()
  await release()
  assert.doesNotMatch(c.text(), /명 참여 중/)
  assert.equal(c.events(), opened, '이전 계정의 응답으로 연결을 열지 않는다')
})

test('방 이름을 읽는 사이 계정이 바뀌면 선택 목록에는 지금 계정의 방만 보인다', async (t) => {
  const c = await card(t, { hold: ['GET /api/chat/rooms/r3'], joined: 'r3', offPage: [{ id: 'r3', name: '앞 계정 방', unreadCount: 0, members: [] }] })
  c.server.joined = null
  session.userId = 'other'
  await flush()
  c.server.release['GET /api/chat/rooms/r3']()
  await flush()
  assert.match(c.text(), /방을 골라 주세요/)
  assert.doesNotMatch(c.text(), /앞 계정 방/)
})

test('404면 구성원이 아니라고 알리고 방 고르기로 돌아간다', async (t) => {
  const c = await card(t)
  await c.choose('r1')
  c.server.fail[GET1] = { status: 404, message: '없어요' }
  await c.tick()
  assert.match(c.text(), /이 방의 구성원이 아니에요/)
  assert.doesNotMatch(c.text(), /1명 참여 중/)
})

test('갱신 실패는 마지막 목록을 두고 다시 시도를 보인다', async (t) => {
  const c = await card(t)
  await c.choose('r1')
  c.server.fail[GET1] = [{ status: 429, message: '잠시 뒤' }]
  await c.tick()
  assert.match(c.text(), /목록을 새로 읽지 못했어요/)
  assert.match(c.text(), /1명 참여 중/)
  await c.press('다시 시도')
  assert.doesNotMatch(c.text(), /목록을 새로 읽지 못했어요/)
})

test('보는 방의 신호만, 5초에 한 번까지 읽고, 그 사이 신호는 끝에 한 번 읽는다. 숨은 문서는 읽지 않고 다시 보이면 읽는다', async (t) => {
  const c = await card(t)
  await c.choose('r1')
  const reads = () => c.sent(GET1).length
  await c.signal({ roomId: 'r2', type: 'FOCUS', userId: null })
  await c.advance(6000)
  assert.equal(reads(), 1, '다른 방')
  await c.signal({ roomId: 'r1', type: 'FOCUS', userId: null })
  assert.equal(reads(), 2)
  await c.signal({ roomId: 'r1', type: 'FOCUS', userId: null })
  await c.signal({ roomId: 'r1', type: 'FOCUS', userId: null })
  assert.equal(reads(), 2)
  await c.advance(5000)
  assert.equal(reads(), 3)
  await c.visible(false)
  await c.tick()
  await c.signal({ roomId: 'r1', type: 'ROOM' })
  await c.advance(6000)
  assert.equal(reads(), 3)
  await c.visible(true)
  assert.equal(reads(), 4)
})

test('차단하면 다시 읽어 줄과 인원 수가 함께 줄고, 신고는 사유를 보낸다', async (t) => {
  const c = await card(t, { people: { r1: [person('민준'), person('서연')] } })
  await c.choose('r1')
  await c.press('관리, 민준님 차단·신고')
  assert.equal(c.dialog().title, '민준님 차단·신고')
  await c.press('차단하기')
  assert.match(confirmState.opts.description, /차단하면 여기에서 서로 보이지 않아요/)
  confirmState.resolve(true)
  await flush()
  assert.equal(c.sent('PUT /api/share/blocks/%EB%AF%BC%EC%A4%80').length, 1)
  assert.match(c.text(), /1명 참여 중/)
  assert.equal(c.rows().length, 1)
  await c.press('관리, 서연님 차단·신고')
  await c.press('신고하기')
  assert.equal(c.dialog().title, '서연님 신고')
  await c.press('보내기')
  assert.deepEqual(c.sent('POST /api/users/%EC%84%9C%EC%97%B0/report').map((call) => call.data), [{ reason: '스팸' }])
  assert.equal(c.dialog(), undefined)
  assert.match(c.text(), /신고했어요/)
})

test('차단한 사람은 이어진 읽기에 실패해도 목록과 인원 수에서 바로 빠진다', async (t) => {
  const c = await card(t, { people: { r1: [person('민준'), person('서연')] } })
  await c.choose('r1')
  await c.press('관리, 민준님 차단·신고')
  await c.press('차단하기')
  c.server.fail[GET1] = [{ status: 429, message: '잠시 뒤' }]
  confirmState.resolve(true)
  await flush()
  assert.equal(c.rows().length, 1)
  assert.match(c.text(), /1명 참여 중/)
  assert.match(c.text(), /목록을 새로 읽지 못했어요/)
  assert.ok(c.on(c.title()))
})

test('카드가 사라져도 참여는 끝내지 않고 더 읽지 않는다', async (t) => {
  const c = await card(t, { joined: 'r1' })
  await c.unmount()
  const count = c.server.calls.length
  await c.tick()
  await c.advance(6000)
  assert.equal(c.server.calls.length, count)
  assert.equal(c.server.calls.some((call) => call.key.startsWith('DELETE ')), false)
})

test('주기 읽기는 초점을 옮기지 않고, 초점 있던 줄이 사라지면 카드 제목으로 옮긴다', async (t) => {
  const c = await card(t, { people: { r1: [person('민준'), person('서연')] } })
  await c.choose('r1')
  const manage = c.button('관리, 민준님 차단·신고')
  manage.focus()
  await c.tick()
  assert.ok(c.on(manage))
  c.server.people.r1 = [person('서연')]
  await c.tick()
  assert.ok(c.on(c.title()))
})

test('404·503으로 초점 있던 것이 사라지면 카드 제목으로 옮기고, 카드 밖에 있던 초점은 두고 본다', async (t) => {
  const c = await card(t)
  await c.choose('r1')
  c.button('관리, 민준님 차단·신고').focus()
  c.server.fail[GET1] = [{ status: 404, message: '없어요' }]
  await c.tick()
  assert.ok(c.on(c.title()))
  await c.choose('r1')
  globalThis.document.activeElement = globalThis.document.body
  c.server.fail[GET1] = [{ status: 404, message: '없어요' }]
  await c.tick()
  assert.ok(c.away())
  await c.choose('r1')
  c.button('타이머 시작하고 참여').focus()
  c.server.fail[GET1] = [{ status: 503, message: '잠시' }]
  await c.tick()
  assert.ok(c.on(c.title()))
  c.button('다시 시도').focus()
  await c.press('다시 시도')
  assert.ok(c.on(c.title()))
})

test('읽기 실패의 다시 시도 단추가 사라지면 카드 제목으로 옮긴다', async (t) => {
  const c = await card(t)
  await c.choose('r1')
  c.server.fail[GET1] = [{ status: 429, message: '잠시 뒤' }]
  await c.tick()
  c.button('다시 시도').focus()
  await c.press('다시 시도')
  assert.ok(c.on(c.title()))
})

test('참여하고 끝내도 초점은 같은 단추에 있다', async (t) => {
  const c = await card(t, { props: { active: record() } })
  await c.choose('r1')
  const button = c.button('참여하기')
  button.focus()
  await c.press('참여하기')
  assert.ok(c.on(button) && c.button('참여 끝내기') === button)
  await c.press('참여 끝내기')
  assert.ok(c.on(button) && c.button('참여하기') === button)
})

test('차단이 성공해 줄이 사라지면 카드 제목에 초점을 둔다', async (t) => {
  const c = await card(t)
  await c.choose('r1')
  await c.press('관리, 민준님 차단·신고')
  await c.press('차단하기')
  confirmState.resolve(true)
  await flush()
  assert.ok(c.on(c.title()))
})

test('서버 문구와 카드 문구는 영어 사전에 있다', () => {
  for (const ko of ['이 서버에서는 같이 하기를 쓸 수 없어요.', '같이 하기를 잠시 쓸 수 없어요.', '진행 중인 타이머가 없어요.', '참여 중이 아니에요.', '참여가 끝났어요', '이 방의 구성원이 아니에요']) assert.ok(EN[ko], ko)
})

const VIEW = 'views/focus/FocusView.vue'

test('카드는 focusTitle로 제목에 초점을 둘 수 있다', async (t) => {
  const c = await card(t)
  c.title().scrollIntoView = () => { c.scrolled = true }
  c.exposed().focusTitle()
  assert.ok(c.on(c.title()) && c.scrolled)
})

test('집중 화면: 카드는 오른쪽 열 맨 위에 있고 로그인했을 때만 그린다', async (t) => {
  t.after(() => { session.userId = '' })
  session.userId = ''
  assert.doesNotMatch(await render(VIEW, {}, '/focus'), /focus-together-title/)
  session.userId = 'me'
  const html = await render(VIEW, {}, '/focus')
  const at = ['focus-together-title', '오늘 집중 기록', '내 화면 녹화'].map((each) => html.indexOf(each))
  assert.ok(at[0] > 0 && at[0] < at[1] && at[1] < at[2], String(at))
})

/** 집중 화면을 가짜 기록 서버와 함께 그린다. 카드는 받은 값과 초점 요청만 남기는 대역이다. */
async function focusView(t, { url = '/focus', userId = 'me', hold = false } = {}) {
  const real = { fetch: globalThis.fetch, document: globalThis.document }
  const body = {}
  globalThis.document = { body, activeElement: body, addEventListener() {}, removeEventListener() {} }
  const server = fakeServer(session)
  let release = () => {}
  if (hold) server.gate.me = new Promise((resolve) => { release = resolve })
  const seen = { focused: 0, card: null }
  const FocusTogether = { props: ['active', 'saved', 'ensureTimer', 'inputError'], setup(props, { expose }) { seen.card = props; expose({ focusTitle: () => { seen.focused += 1 } }); return () => h('together') } }
  Object.assign(session, { accessToken: 'token', refreshToken: 'refresh', userId })
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:all(.*)*', component: { render: () => null } }] })
  await router.push(url)
  await router.isReady()
  const app = await drawn(VIEW, {}, { FocusTogether, ShareSignIn: blank, ShareConsentModal: blank, RouterLink: blank }, [router])
  await flush()
  t.after(async () => { release(); app.app.unmount(); session.userId = ''; await flush(); Object.assign(globalThis, real) })
  return { app, server, seen, go: async (path) => { await router.push(path); await flush() }, release: async () => { release(); await flush() } }
}

test('/focus/together는 처음 열 때와 경로가 바뀔 때 카드 제목으로 간다', async (t) => {
  const v = await focusView(t, { url: '/focus/together' })
  assert.equal(v.seen.focused, 1)
  await v.go('/focus')
  assert.equal(v.seen.focused, 1)
  await v.go('/focus/together')
  assert.equal(v.seen.focused, 2)
})

test('/focus/together는 로그인 복원이 늦어 카드가 나중에 생겨도 제목으로 간다', async (t) => {
  const v = await focusView(t, { url: '/focus/together', userId: '' })
  assert.equal(v.seen.focused, 0)
  session.userId = 'me'
  await flush()
  assert.equal(v.seen.focused, 1)
})

test('타이머를 읽는 동안에는 참여를 막고, 타이머 확보는 진행 중 기록이 없을 때만 새로 시작한다', async (t) => {
  const v = await focusView(t, { hold: true })
  assert.ok(v.seen.card.inputError)
  await v.release()
  assert.equal(v.seen.card.inputError, '')
  const first = await v.seen.card.ensureTimer()
  await flush()
  assert.equal(first.state, 'RUNNING')
  assert.equal((await v.seen.card.ensureTimer()).id, first.id)
  assert.equal(v.server.starts, 1)
})

test('혼자 타이머의 녹화 문구는 이 기기 안의 미리 보기라고 말하고 영어도 있다(설계 6)', async (t) => {
  t.after(() => { session.userId = '' })
  session.userId = ''
  const view = await render(VIEW, {}, '/focus'), consent = await render('components/ShareConsentModal.vue')
  for (const [html, ko, en] of [
    [view, '내 화면 녹화', 'Record my screen'],
    [view, '이 기기에서만 미리 보고 녹화해요. 다른 사람에게는 보이지 않아요.', 'Preview and record on this device only. No one else can see it.'],
    [view, '화면 미리 보기 시작', 'Start preview'],
    [consent, '내 화면 녹화 동의', 'Consent to record my screen'],
    [consent, '내 화면이나 캠을 이 기기에서 미리 보고 녹화할 수 있어요. 동의한 뒤 브라우저 권한 창에서 대상을 직접 고릅니다.', 'You can preview and record your screen or camera on this device. After agreeing, choose the source in the browser prompt.'],
    [consent, '미리 볼 대상', 'What to preview'],
    [consent, '녹화되는 범위를 확인해 주세요', 'Check what gets recorded'],
    [consent, '영상은 이 기기 밖으로 보내지 않아요. 녹화에 알림 팝업이나 다른 창이 담길 수 있으니 민감한 창을 닫아 주세요.', 'Video never leaves this device. Notifications or other windows may be recorded, so close anything sensitive.'],
    [consent, '화면·캠 사용에 동의합니다', 'I agree to use my screen or camera'],
    [consent, '동의해야 미리 보기를 시작해요(필수)', 'Required to start the preview'],
    [consent, '녹화에 동의합니다', 'I agree to recording'],
    [consent, '동의하고 미리 보기 시작', 'Agree and start preview'],
  ]) {
    assert.ok(html.includes(ko), ko)
    assert.equal(EN[ko], en, ko)
  }
  // 공유 중일 때만 보이는 문구
  const source = readFileSync(new URL('../src/' + VIEW, import.meta.url), 'utf8')
  for (const ko of ['미리 보는 중', '미리 보기 끝내기', '녹화는 동의하지 않아 꺼져 있어요. 미리 보기를 다시 시작하면 선택할 수 있어요.']) assert.ok(source.includes(`tr('${ko}')`) && EN[ko], ko)
  assert.equal(EN['미리 보는 중'], 'Previewing')
  assert.doesNotMatch(source + consent, /공유 (시작|중|종료)|세션에/)
})

const communityRooms = [{ ...rooms[0], communityId: 'c1' }, rooms[1]]
const RESTRICTED = '커뮤니티 이용이 정지된 동안에는 커뮤니티 방에 참여할 수 없어요.'

test('커뮤니티 이용이 정지되면 커뮤니티 방의 참여만 막고 단추에 이유를 잇는다', async (t) => {
  const c = await card(t, { roomList: communityRooms, restriction: { kind: 'SUSPEND', endsAt: '2027-01-08T15:00:00Z', reason: '광고' }, props: { active: record() } })
  await c.choose('r1')
  const button = c.button('참여하기'), note = all(c.root).find((el) => el.id === 'focus-join-restricted')
  assert.equal(button['aria-disabled'], 'true')
  assert.equal(button['aria-describedby'], note.id)
  assert.equal(words(note), '커뮤니티 이용이 정지된 동안에는 커뮤니티 방에 참여할 수 없어요. (1월 9일까지)')
  await c.press('참여하기')
  assert.equal(c.puts().length, 0)
  await c.choose('r2')
  assert.doesNotMatch(c.text(), /정지된 동안/)
  await c.press('참여하기')
  assert.equal(c.puts().length, 1)
})

test('영구 정지 안내에는 날짜가 없다', async (t) => {
  const c = await card(t, { roomList: communityRooms, restriction: { kind: 'BAN', endsAt: null, reason: '광고' } })
  await c.choose('r1')
  assert.ok(c.text().includes(RESTRICTED))
  assert.doesNotMatch(c.text(), /참여할 수 없어요\. \(/)
})

test('제한을 읽지 못하면 단추를 켜 두고 서버 문구를 보인다', async (t) => {
  const c = await card(t, { roomList: communityRooms, props: { active: record() }, fail: { 'GET /api/user/community-restriction': { status: 500 }, [PUT1]: [{ status: 403, message: RESTRICTED }] } })
  await c.choose('r1')
  assert.notEqual(c.button('참여하기')['aria-disabled'], 'true')
  await c.press('참여하기')
  assert.ok(c.text().includes(RESTRICTED))
})

test('참여 중에 정지되면 갱신을 되풀이하지 않고 참여가 끝났다고 알린다', async (t) => {
  const c = await card(t, { roomList: communityRooms, joined: 'r1', props: { active: record() } })
  c.server.fail[PUT1] = { status: 403, message: RESTRICTED }
  c.server.joined = null
  await c.set('active', record({ state: 'PAUSED', version: 2 }))
  assert.equal(c.puts().length, 2)
  assert.match(c.text(), /참여가 끝났어요/)
  await c.tick()
  await c.set('active', record({ version: 3 }))
  assert.equal(c.puts().length, 2)
})
