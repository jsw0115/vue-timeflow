// 채팅에서 쓰던 글과 보내지 못한 메시지를 만료 뒤 방마다 다시 채우고, 같은 clientMessageId로 한 번만 보내는지 검사한다(DEC-341~343).
import test, { after, before, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { KEPT_FIELDS } from '../src/features/auth/keptDrafts.mjs'
import { asking, clean, confirm, entries, expire, keys, login, open, openKept, refresh, reset, server, settle, start, stop } from './helpers/kept.mjs'
import { load } from './helpers/ssr.mjs'

const CHAT = 'features/chat/views/ChatWorkspace.vue', ROOMS = '/api/chat/rooms'
const plain = (value) => JSON.parse(JSON.stringify(value))
const member = (userId, nickname) => ({ userId, nickname, lastReadSequence: '0' })
const room = (id) => ({ id, name: id + ' 방', kind: 'GROUP', unreadCount: 0, updatedAt: '2026-12-31T00:00:00Z', members: [member('u1', '나'), member('u2', '지수')] })
let store, sent, real

before(async () => {
  await start()
  store = await load('features/chat/model/chatStore.js'); await load(CHAT)
  globalThis.document = { hidden: false, addEventListener() {}, removeEventListener() {}, getElementById: () => null }
  real = globalThis.setInterval
  globalThis.setInterval = (fn, ms) => { const id = real(fn, ms); id.unref?.(); return id }
})
after(async () => { await stop(); globalThis.setInterval = real; delete globalThis.document })
beforeEach(async () => {
  await reset()
  sent = { r1: [], r2: [] }
  server.on = { ['GET ' + ROOMS]: () => ({ items: [room('r1'), room('r2')], hasNext: false, nextCursor: null }), 'GET /api/chat/mentions': () => ({ items: [] }), 'POST /api/chat/presence/query': () => [], 'PUT /api/chat/presence': () => null }
  for (const id of ['r1', 'r2']) {
    server.on[`GET ${ROOMS}/${id}`] = () => room(id)
    server.on[`GET ${ROOMS}/${id}/messages`] = () => ({ items: plain(sent[id]), hasNext: false, nextCursor: null })
    server.on[`PUT ${ROOMS}/${id}/read`] = () => ({ lastReadSequence: '0' })
    server.on[`POST ${ROOMS}/${id}/messages`] = (body) => {
      let row = sent[id].find((each) => each.clientMessageId === body.clientMessageId)
      if (!row) sent[id].push(row = { ...body, id: 'm' + (sent[id].length + 1), senderId: 'u1', sequence: String(sent[id].length + 1), createdAt: '2026-12-31T00:00:00Z' })
      return plain(row)
    }
  }
  await login()
})
const show = async (id) => { const screen = await open(CHAT, '/chat' + (id ? '?room=' + id : ''), { path: '/chat' }); await settle(); return screen }
const again = async (id) => { refresh(); await login(); return show(id) }
const posts = (id) => server.writes('POST', `${ROOMS}/${id}/messages`)
const failed = (id) => (store.chat.pending[id] ?? []).map(({ body, status }) => [body, status])

test('방마다 쓰던 글과 멘션을 따로 보관하고, 그 방을 열 때 채운다', async () => {
  let { vm } = await show('r1')
  vm.draft = '@지수 오늘 어때요'; vm.mention({ userId: 'u2' }); await settle()
  await vm.pick('r2'); await settle()
  vm.draft = '둘째 방 글'; await settle()
  await expire()
  assert.deepEqual([plain(store.chat.drafts), keys().sort()], [{}, ['chat:r1', 'chat:r2']])
  const first = entries().find(({ key }) => key === 'chat:r1')
  assert.deepEqual([first.path, first.label, Object.keys(first.data).sort()], ['/chat?room=r1', 'r1 방', [...KEPT_FIELDS.chat].sort()])
  clean()
  ;({ vm } = await again('r2'))
  assert.deepEqual([vm.draft, vm.keptDraft.restored.value, store.chat.drafts.r1], ['둘째 방 글', true, undefined])
  await vm.pick('r1'); await settle()
  assert.deepEqual([vm.draft, plain(vm.mentionIds), vm.keptDraft.restored.value], ['@지수 오늘 어때요', ['u2'], true])
  vm.send(); await settle()
  assert.deepEqual([posts('r1').map(({ body }) => [body.body, body.mentionUserIds]), posts('r2').length, keys()], [[['@지수 오늘 어때요', ['u2']]], 0, ['chat:r2']])
  await vm.pick('r2'); vm.draft = ''; await settle()
  assert.deepEqual([keys(), vm.keptDraft.restored.value], [[], false], '지운 글은 보관한 것도 지운다')
})

test('보내는 중 만료된 메시지는 실패로 되살리고, 같은 clientMessageId로 다시 보내 하나만 남는다', async () => {
  let { vm } = await show('r1')
  // 서버에 닿지 못한 요청
  const post = server.on[`POST ${ROOMS}/r1/messages`]
  server.on[`POST ${ROOMS}/r1/messages`] = () => new Promise(() => {})
  vm.draft = '보내는 중'; vm.send(); await settle()
  const id = store.chat.pending.r1[0].clientMessageId
  vm.draft = '이어 쓰던 글'; await settle(); await expire()
  assert.deepEqual(entries()[0].data, { roomId: 'r1', draft: '이어 쓰던 글', mentionIds: [], pending: [{ clientMessageId: id, body: '보내는 중', mentionUserIds: [] }] })
  server.on[`POST ${ROOMS}/r1/messages`] = post
  ;({ vm } = await again('r1'))
  assert.deepEqual([vm.draft, failed('r1'), vm.pending[0].error], ['이어 쓰던 글', [['보내는 중', 'failed']], '보내지 못했어요.'])
  await store.sendMessage('r1', vm.pending[0].body, vm.pending[0]); await settle()
  assert.deepEqual([posts('r1').map(({ body }) => body.clientMessageId), sent.r1.length, failed('r1'), entries()[0].data.pending], [[id, id], 1, [], []])
  // 남은 글을 보낸 뒤 새로 고쳐도 보낸 글이 다시 채워지지 않는다
  vm.send(); await settle()
  assert.deepEqual([keys(), sent.r1.length], [[], 2])
  ;({ vm } = await again('r1'))
  assert.deepEqual([vm.draft, failed('r1')], ['', []])
})

test('이미 도착한 메시지는 되살리지 않고, 늦은 성공은 보관한 글에서 그 메시지만 뺀다', async () => {
  let { vm } = await show('r1')
  vm.draft = '답을 잃은 글'; server.breaks = 1; vm.send(); await settle()
  assert.deepEqual(failed('r1'), [['답을 잃은 글', 'failed']])
  await expire()
  assert.equal(entries()[0].data.pending.length, 1)
  ;({ vm } = await again('r1'))
  assert.deepEqual([failed('r1'), keys(), sent.r1.length], [[], [], 1])

  vm.draft = '늦은 글'
  const release = server.pause(); vm.send(); await settle()
  vm.draft = '쓰던 글'; await settle(); await expire()
  assert.equal(entries()[0].data.pending.length, 1)
  release(); await settle()
  assert.deepEqual([entries()[0].data.pending, entries()[0].data.draft], [[], '쓰던 글'])
  await login(); ({ vm } = await show('r1'))
  vm.draft = ''; await settle()
  vm.draft = '늦은 글만'; const free = server.pause(); vm.send(); await settle(); await expire(); free(); await settle()
  assert.deepEqual(keys(), [])
})

test('다시 로그인한 화면에서 이미 쓰던 글은 덮지 않고, 열기를 고르면 버릴지 묻고 채운다', async () => {
  let screen = await show('r1')
  screen.vm.draft = '로그인 전 글'; await settle(); await expire(); refresh(); await login()
  server.on[`GET ${ROOMS}/r1`] = () => { store.chat.drafts.r1 = '새로 쓴 글'; return room('r1') }
  screen = await show('r1')
  server.on[`GET ${ROOMS}/r1`] = () => room('r1')
  assert.deepEqual([screen.vm.draft, keys()], ['새로 쓴 글', ['chat:r1']])
  for (const [reply, left] of [[false, '새로 쓴 글'], [true, '로그인 전 글']]) {
    const opening = openKept('chat:r1', screen.router)
    await settle()
    assert.equal(asking(), true)
    await confirm(reply); await opening; await settle()
    assert.deepEqual([screen.vm.draft, keys()], [left, ['chat:r1']])
  }
})

test('다른 방에서 열기를 고르면 그 방을 열어 채우고, 들어갈 수 없는 방의 글은 줄로 남긴다', async () => {
  let screen = await show('r1')
  screen.vm.draft = '첫 방 글'; await settle(); await expire()
  screen = await again('r2')
  await openKept('chat:r1', screen.router); await settle()
  assert.deepEqual([screen.at(), store.chat.selectedId, screen.vm.draft], ['/chat?room=r1', 'r1', '첫 방 글'])
  await expire()
  server.on[`GET ${ROOMS}/r1`] = () => ({ status: 404 })
  screen = await again('r1')
  assert.deepEqual([entries().map(({ gone }) => gone), store.chat.drafts.r1], [[true], undefined])
})

test('로그인하지 않은 미리보기 채팅의 글은 보관하지 않는다', async () => {
  await expire()
  const { vm } = await show()
  await settle()
  store.chat.drafts.demo = '미리보기 글'
  const K = await load('features/auth/keptDrafts.mjs')
  K.collectKept('u1')
  assert.deepEqual([keys(), Boolean(vm)], [[], true])
})

test('차단한 사이의 메시지가 있어도 받은 데까지는 방의 끝까지 읽음으로 보낸다', async () => {
  const order = []
  const row = (sequence) => ({ id: 'm' + sequence, senderId: 'u2', clientMessageId: 'c' + sequence, body: '글', sequence, createdAt: '2026-12-31T00:00:00Z' })
  let last = '5', pages = [{ items: [row('3')], hasNext: false, nextCursor: null }]
  server.on[`GET ${ROOMS}/r1`] = () => { order.push('방'); return { ...room('r1'), lastSequence: last } }
  server.on[`GET ${ROOMS}/r1/messages`] = () => { order.push('메시지'); return pages.length > 1 ? pages.shift() : pages[0] }
  await show('r1')
  // 방을 먼저 읽어야 그 뒤에 온 메시지를 읽음으로 넘기지 않는다
  assert.deepEqual(order.slice(0, 2), ['방', '메시지'])
  assert.equal(store.chat.synced.r1, '5')
  assert.deepEqual(server.writes('PUT', `${ROOMS}/r1/read`).at(-1).body, { sequence: '5' })

  // 새로 맞출 때도 더 받을 것이 없을 때만 방의 끝으로 옮긴다
  last = '9'
  pages = [{ items: [row('6')], hasNext: true, nextCursor: '6' }, { items: [], hasNext: false, nextCursor: null }]
  await store.reconcile(); await settle()
  assert.equal(store.chat.synced.r1, '9')
  assert.deepEqual(server.writes('PUT', `${ROOMS}/r1/read`).at(-1).body, { sequence: '9' })
})
