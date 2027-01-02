import { computed, getCurrentScope, onScopeDispose, reactive, ref, watch } from 'vue'
import { authorizedFetch, session } from '../../auth/session'
import { chatApi } from '../api/chatApi'
import { chatUserId, isChatPreview } from './chatIdentity'
import { createSseParser, mergeMessages } from '../domain/messages'
import { uuid } from '../../../utils/uuid.mjs'
import { tr } from '../../../store/locale'
import { changeKept, dropKept, goneKept, kept, registerKept, takeKept } from '../../auth/keptDrafts.mjs'
import { mayLeave } from '../../records/useKeptDraft.mjs'

export const chat = reactive({ rooms: [], roomCursor: null, selectedId: null, messages: {}, synced: {}, older: {}, pending: {}, drafts: {}, mentions: {}, typing: {}, presence: {}, searchHit: null, loading: false, historyLoading: false, error: '', connection: 'idle' })
export const activeRoom = computed(() => chat.rooms.find(room => room.id === chat.selectedId))
export const unreadChats = computed(() => chat.rooms.reduce((total, room) => total + room.unreadCount, 0))
// 더보기 배지(IA O-IA-6)는 서버 대화만 센다. 로그아웃 시연 대화는 서버 값처럼 보이지 않게 0이다
export const chatBadgeCount = computed(() => (session.accessToken ? unreadChats.value : 0))
export const chatBadgeText = computed(() => (chatBadgeCount.value > 99 ? '99+' : chatBadgeCount.value ? String(chatBadgeCount.value) : ''))
export const hasUnreadMentions = ref(false)
export async function refreshMentionBadge() {
  const user = chatUserId.value
  if (!user) { hasUnreadMentions.value = false; return }
  try { const page = await chatApi.mentions({ unread: true, limit: 1 }); if (user === chatUserId.value) hasUnreadMentions.value = !!page.items.length }
  catch { /* Keep the last known state until the next successful read. */ }
}
let running = false, stream, poll, reconnect, generation = 0, synchronizing = false, again = false
let owner = chatUserId.value
let messengerActive = false, presenceTimer, clientId, presenceChain = Promise.resolve()
// 마지막 대화 화면이 떠난 뒤 SSE를 이만큼 더 연다. 서버가 끊긴 스트림을 약 60초 붙잡아, 바로 닫고 다시 열면 사용자당 5개 한도가 찬다
const STREAM_GRACE_MS = 60000
// 접속 상태 PUT 사이 최소 간격(사용자당 분당 30회 한도 아래로, 최대 24회). 사이에 온 요청은 끝에 한 번 현재 상태로 보낸다
const PRESENCE_GAP_MS = 2500
let presenceAt = -Infinity, presenceLater
export function setMessengerActive(value) { const was = messengerActive; messengerActive = value; if (running && (value || was)) void announcePresence() }
// 접속 상태는 대화 화면이 열려 있을 때만 주기적으로 보낸다. 셸 동기화만 도는 탭까지 보내면 사용자당 분당 30회 한도를 넘는다
export function refreshPresence() { return messengerActive ? announcePresence() : Promise.resolve() }
function announcePresence() {
  const user = chatUserId.value
  if (!user || isChatPreview.value) return Promise.resolve()
  const wait = presenceAt + PRESENCE_GAP_MS - Date.now()
  if (wait > 0) { presenceLater ??= setTimeout(() => { presenceLater = null; void announcePresence() }, wait); return presenceChain }
  presenceAt = Date.now()
  clientId ||= uuid()
  const active = messengerActive && !document.hidden
  presenceChain = presenceChain.catch(() => {}).then(async () => {
    if (user !== chatUserId.value) return
    await chatApi.presence(clientId, active)
    const ids = [...new Set(chat.rooms.flatMap(room => room.members.map(member => member.userId)))].slice(0, 100)
    if (!ids.length) return
    const statuses = await chatApi.peoplePresence(ids)
    if (user !== chatUserId.value) return
    for (const status of statuses) chat.presence[status.userId] = { ...status, validUntil: Date.now() + 30000 }
  }).catch(() => {})
  return presenceChain
}
function upsert(room) {
  const index = chat.rooms.findIndex(item => item.id === room.id)
  if (index >= 0) chat.rooms[index] = room
  else chat.rooms.unshift(room)
}
export async function loadRooms(more = false) {
  const user = chatUserId.value
  const page = await chatApi.rooms(more ? chat.roomCursor : null)
  if (user !== chatUserId.value) return
  if (!more) {
    const boundary = page.items[page.items.length - 1]?.id
    chat.rooms = page.hasNext ? chat.rooms.filter(room => room.id < boundary) : []
  }
  for (const room of page.items) upsert(room)
  chat.roomCursor = page.nextCursor
  void refreshMentionBadge()
}
// 로그인이 만료되면 방마다 쓰던 글과 보내지 못한 메시지를 보관했다가, 같은 계정으로 다시 로그인해 그 방을 열면 채운다(DEC-341~343)
const keptKey = (id) => 'chat:' + id
export const keptInRoom = (id) => kept.filled.includes(keptKey(id))
const arrived = (id) => new Set((chat.messages[id] || []).map(message => message.clientMessageId))
function unsent(id) {
  const known = arrived(id)
  return { roomId: id, draft: chat.drafts[id] || '', mentionIds: chat.mentions[id] || [], pending: (chat.pending[id] || []).filter(item => !known.has(item.clientMessageId)).map(({ clientMessageId, body, mentionUserIds }) => ({ clientMessageId, body, mentionUserIds: mentionUserIds || [] })) }
}
const hasText = (data) => !!data.draft.trim() || data.pending.length > 0
function rewrite(id, data) {
  if (hasText(data)) changeKept(keptKey(id), { data })
  else dropKept(keptKey(id))
}
registerKept(() => (isChatPreview.value ? [] : [...new Set([...Object.keys(chat.drafts), ...Object.keys(chat.pending)])].map(id => ({
  key: () => keptKey(id), path: () => '/chat?room=' + encodeURIComponent(id), label: () => chat.rooms.find(room => room.id === id)?.name || tr('대화'),
  read() { const data = unsent(id); return hasText(data) ? { data } : null },
}))))
async function refill(id) {
  const key = keptKey(id), entry = takeKept(key), own = chat.drafts[id] || ''
  if (!entry || keptInRoom(id)) return
  // 다시 로그인한 뒤 쓴 글은 덮지 않는다. `열기`를 골랐으면 버릴지 묻는다
  if (own.trim() && own !== entry.data.draft) {
    if (kept.opening !== key) return
    kept.opening = ''
    if (!(await mayLeave({})) || !takeKept(key)) return
  }
  const known = arrived(id), now = (chat.pending[id] || []).filter(item => !entry.data.pending.some(each => each.clientMessageId === item.clientMessageId))
  chat.drafts[id] = entry.data.draft
  chat.mentions[id] = entry.data.mentionIds
  chat.pending[id] = [...entry.data.pending.filter(item => !known.has(item.clientMessageId)).map(item => ({ ...item, status: 'failed', error: '보내지 못했어요.' })), ...now]
  kept.filled.push(key)
  if (kept.opening === key) kept.opening = ''
}
// 채운 방에서 보내거나 지운 글은 보관한 것에서도 뺀다
watch(() => JSON.stringify(kept.filled.filter(key => key.startsWith('chat:')).map(key => { const { roomId, draft, pending } = unsent(key.slice(5)); return [roomId, !draft.trim(), pending.map(item => item.clientMessageId)] })), filled => {
  for (const [id] of JSON.parse(filled)) rewrite(id, unsent(id))
})
// 이미 보고 있는 방의 `열기`는 주소가 바뀌지 않는다
watch([() => kept.opening, () => kept.moving], ([key, moving]) => {
  if (moving || !key.startsWith('chat:')) return
  const id = key.slice(5)
  if (chat.selectedId === id && chat.messages[id]) void refill(id)
  else if (chat.selectedId !== id) void selectRoom(id)
})
/** 둘 중 뒤의 순번. 차단한 사이의 메시지는 목록에 없어 방의 끝까지 받았는지는 방의 마지막 순번으로 안다. */
const later = (a = '0', b = '0') => (BigInt(a) > BigInt(b) ? a : b)
export async function selectRoom(id) {
  chat.selectedId = id
  chat.error = ''
  chat.loading = true
  const user = chatUserId.value
  try {
    // 방을 먼저 읽는다. 방의 끝보다 앞선 메시지는 뒤에 읽는 목록에 모두 있다
    const room = await chatApi.room(id), page = await chatApi.messages(id)
    if (user !== chatUserId.value) return
    upsert(room)
    chat.messages[id] = page.items
    chat.synced[id] = later(page.items[page.items.length - 1]?.sequence, room.lastSequence)
    chat.older[id] = page.nextCursor
    void refill(id)
  } catch (error) {
    if (user === chatUserId.value && [403, 404].includes(error.status)) goneKept(keptKey(id))
    if (id === chat.selectedId) chat.error = error.message
  }
  finally { if (id === chat.selectedId) chat.loading = false }
}
export async function loadOlder() {
  const id = chat.selectedId, cursor = chat.older[id], user = chatUserId.value
  if (!cursor || chat.historyLoading) return
  chat.historyLoading = true
  try {
    const page = await chatApi.messages(id, { before: cursor })
    if (user !== chatUserId.value) return
    chat.messages[id] = mergeMessages(chat.messages[id] || [], page.items)
    chat.older[id] = page.nextCursor
  } catch (error) { chat.error = error.message }
  finally { chat.historyLoading = false }
}
export async function reconcile() {
  if (synchronizing) { again = true; return }
  synchronizing = true
  const user = chatUserId.value
  try {
    do {
      again = false
      await loadRooms()
      const id = chat.selectedId
      // 방 단계는 대화 화면이 있을 때만. 셸 폴링(배지)과 같이 하기 카드는 목록만 맞추고, /chat을 떠난 뒤 마지막 방을 매번 부르지 않는다
      if (!id || !screens) continue
      const room = await chatApi.room(id)
      if (user !== chatUserId.value) return
      upsert(room)
      // A send ACK can arrive ahead of other messages. Only REST pages advance this cursor.
      let after = chat.synced[id] || '0', page
      do {
        page = await chatApi.messages(id, { after })
        if (user !== chatUserId.value) return
        chat.messages[id] = mergeMessages(chat.messages[id] || [], page.items)
        if (page.items.length) chat.synced[id] = page.items[page.items.length - 1].sequence
        after = page.nextCursor
      } while (page.hasNext && running && id === chat.selectedId)
      if (!page.hasNext) chat.synced[id] = later(chat.synced[id], room.lastSequence)
    } while (again && running)
    chat.error = ''
  } catch (error) {
    if (user !== chatUserId.value) return
    if (error.status === 404 && chat.selectedId) {
      chat.rooms = chat.rooms.filter(room => room.id !== chat.selectedId)
      chat.selectedId = null
    }
    chat.error = error.message
  } finally { synchronizing = false }
}
export async function sendMessage(roomId, body, retry, mentionUserIds = []) {
  if (!body.trim() || body.length > 4000) return false
  const pending = retry || { clientMessageId: uuid(), body: body.trim(), mentionUserIds, status: 'sending' }
  chat.pending[roomId] ||= []
  if (!retry) chat.pending[roomId].push(pending)
  pending.status = 'sending'
  const user = chatUserId.value
  try {
    const saved = await chatApi.send(roomId, { clientMessageId: pending.clientMessageId, body: pending.body, mentionUserIds: pending.mentionUserIds || [] })
    // 보내는 사이 로그인이 끝나 보관됐으면 이 메시지만 뺀다
    const entry = kept.userId === user && kept.entries.find(item => item.key === keptKey(roomId))
    if (entry) rewrite(roomId, { ...entry.data, pending: entry.data.pending.filter(item => item.clientMessageId !== pending.clientMessageId) })
    if (user !== chatUserId.value) return false
    chat.messages[roomId] = mergeMessages(chat.messages[roomId] || [], [saved])
    chat.pending[roomId] = (chat.pending[roomId] || []).filter(item => item.clientMessageId !== pending.clientMessageId)
    void chatApi.room(roomId).then(room => { if (user === chatUserId.value) upsert(room) }).catch(() => {})
    return true
  } catch (error) { pending.status = 'failed'; pending.error = error.message; return false }
}
export async function markRead(id, sequence) {
  const room = chat.rooms.find(item => item.id === id)
  const me = room?.members.find(member => member.userId === chatUserId.value)
  if (!me || BigInt(me.lastReadSequence) >= BigInt(sequence)) return
  try {
    const state = await chatApi.read(id, sequence)
    me.lastReadSequence = state.lastReadSequence
    room.unreadCount = (chat.messages[id] || []).filter(message => message.senderId !== chatUserId.value && BigInt(message.sequence) > BigInt(state.lastReadSequence)).length
  } catch (error) { chat.error = error.message }
}
// 대화 화면 밖에서 실시간 신호가 필요한 곳(같이 하기 카드). 돌려준 함수로 그만 듣는다
const listeners = new Set()
export function onChatSignal(listener) { listeners.add(listener); return () => { listeners.delete(listener) } }
const tell = (signal) => listeners.forEach(listener => listener(signal))
async function listen(epoch) {
  stream = new AbortController()
  // 창 한도 안내는 다시 시도하는 동안에도 둔다. 문구가 깜빡이거나 화면 읽기가 되풀이하지 않는다
  if (chat.connection !== 'limited') chat.connection = 'connecting'
  let next = 'reconnecting'
  try {
    const response = await authorizedFetch('/api/chat/events', { headers: { Accept: 'text/event-stream' }, signal: stream.signal })
    if (response.status === 429) next = 'limited'
    if (!response.ok) throw new Error('연결을 다시 확인하고 있어요.')
    chat.connection = 'connected'
    const parse = createSseParser((event, data) => {
      if (event === 'connected') { void reconcile(); tell({ type: 'connected' }) }
      if (event !== 'changed') return
      if (data.type === 'TYPING') { if (data.userId !== chatUserId.value) { chat.typing[data.roomId] ||= {}; chat.typing[data.roomId][data.userId] = Date.now() + 3500 } }
      // 같이 하기 신호는 대화 내용이 바뀐 것이 아니라서 다시 읽지 않는다
      else if (data.type === 'FOCUS') tell(data)
      else { void reconcile(); if (data.type === 'ROOM') tell(data) }
    })
    const reader = response.body.getReader(), decoder = new TextDecoder()
    while (epoch === streamEpoch) {
      const result = await reader.read()
      if (result.done) break
      parse(decoder.decode(result.value, { stream: true }))
    }
    await reader.cancel().catch(() => {})
  } catch (error) { if (error.name !== 'AbortError') chat.connection = next }
  finally {
    // 유예 중(보는 화면 없음)에 서버가 끊으면 다시 붙지 않고 닫는다
    if (epoch === streamEpoch && !viewers) syncStream(true)
    else if (epoch === streamEpoch) {
      chat.connection = next
      // 서버는 닫힌 창을 15초마다 알아챈다. 한도에 걸렸을 때는 그 간격에 맞춰 천천히, 다른 창을 닫으면 저절로 이어지게 다시 붙는다
      reconnect = setTimeout(() => { reconnect = null; listen(epoch) }, next === 'limited' ? 10000 + Math.random() * 5000 : 2000 + Math.random() * 1500)
    }
  }
}
// SSE는 실시간을 쓰는 쪽(viewers: 대화 화면, 같이 하기 카드)이 붙어 있을 때만 연다. 셸은 목록 폴링만 해서 빈 탭이 사용자당 SSE 5개 한도를 쓰지 않는다
// 마지막 화면이 떠나면 STREAM_GRACE_MS 뒤에 닫고, 그 안에 돌아오면 같은 스트림을 쓴다. now면 유예 없이 맞춘다
let viewers = 0, screens = 0, streaming = false, streamEpoch = 0, streamGrace = null
function syncStream(now = false) {
  const want = running && viewers > 0 && !isChatPreview.value
  if (want || now) { clearTimeout(streamGrace); streamGrace = null }
  if (want === streaming) return
  // 다시 붙기를 기다리는 중(스트림이 이미 끊김)이면 붙잡아 둘 연결이 없다. 유예 없이 닫아 보는 화면 없는 SSE를 새로 열지 않는다
  if (!want && !now && running && !reconnect) { streamGrace ??= setTimeout(() => syncStream(true), STREAM_GRACE_MS); return }
  streaming = want; streamEpoch += 1; stream?.abort(); clearTimeout(reconnect); reconnect = null
  if (want) void listen(streamEpoch); else chat.connection = isChatPreview.value && running ? 'preview' : 'idle'
}
// startChat·stopChat은 붙잡은 쪽 수를 센다(셸 + /chat 화면). 마지막 쪽이 놓을 때만 멈추고, 이미 돌고 있으면 SSE·폴링을 다시 만들지 않는다
// live: SSE가 필요한지. screen: 대화 화면(방·메시지 읽기)인지. 셸 동기화는 live: false, 같이 하기 카드는 screen: false로 붙잡는다
let holders = 0
// 유예 중(같은 SSE를 계속 쓰는 중)에 돌아오면 connected 이벤트가 없으니, 떠나 있는 동안 온 메시지를 한 번 맞춘다
export function startChat({ live = true, screen = live } = {}) {
  const resume = screen && screens === 0 && streaming
  holders += 1; if (live) viewers += 1; if (screen) screens += 1
  const started = run(); syncStream()
  if (resume) void reconcile()
  return started
}
export function stopChat({ live = true, screen = live } = {}) { holders = Math.max(0, holders - 1); if (live) viewers = Math.max(0, viewers - 1); if (screen) screens = Math.max(0, screens - 1); if (!holders) halt(); else syncStream() }
async function run() {
  if (running) return
  running = true
  const epoch = ++generation
  chat.loading = true
  try { await loadRooms() } catch (error) { chat.error = error.message }
  finally { chat.loading = false }
  if (!running || epoch !== generation) return
  if (isChatPreview.value) chat.connection = 'preview'
  syncStream()
  poll = setInterval(() => { if (!document.hidden) void reconcile() }, 15000)
  presenceTimer = setInterval(refreshPresence, 10000)
  document.addEventListener('visibilitychange', refreshPresence)
  void refreshPresence()
}
// 돌고 있지 않았으면(계정만 바뀐 경우) 새 계정의 접속 상태를 보내거나 문서 리스너를 건드리지 않는다. 비활성 알림은 메신저가 열려 있었을 때만 보낸다
function halt() {
  const was = running, wasActive = messengerActive
  messengerActive = false; running = false; generation++; streaming = false; streamEpoch++; stream?.abort(); clearTimeout(streamGrace); streamGrace = null; clearInterval(poll); clearInterval(presenceTimer); clearTimeout(reconnect); reconnect = null; chat.connection = 'idle'
  if (!was) return
  if (wasActive) void announcePresence()
  document.removeEventListener('visibilitychange', refreshPresence)
}
watch(() => chatUserId.value, value => {
  if (value === owner) return
  const restart = running
  const wasActive = messengerActive
  halt(); owner = value
  hasUnreadMentions.value = false
  Object.assign(chat, { rooms: [], roomCursor: null, selectedId: null, messages: {}, synced: {}, older: {}, pending: {}, drafts: {}, mentions: {}, typing: {}, presence: {}, searchHit: null, error: '' })
  if (restart && value) { messengerActive = wasActive; void run() }
})
// 로그인한 동안 셸이 대화 동기화를 붙잡아 둔다. /chat 밖에서도 안 읽은 대화 수가 살아 있게(떠 있는 채팅 버튼이 하던 일, IA O-IA-6)
let shellHold = false
export function holdChatWhileSignedIn() {
  watch(() => !!session.accessToken, (signedIn) => {
    if (signedIn && !shellHold) { shellHold = true; void startChat({ live: false }) }
    else if (!signedIn && shellHold) { shellHold = false; stopChat({ live: false }) }
  }, { immediate: true })
  // 붙잡은 곳(App)이 사라지면 놓는다
  if (getCurrentScope()) onScopeDispose(() => { if (shellHold) { shellHold = false; stopChat({ live: false }) } })
}
