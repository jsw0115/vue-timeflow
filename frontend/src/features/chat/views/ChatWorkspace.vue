<script setup>
import { bodyLocale, tr } from '../../../store/locale'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import TbModal from '../../../design-system/components/TbModal.vue'
import TbButton from '../../../design-system/components/TbButton.vue'
import AppIcon from '../../../components/icons/AppIcon.vue'
import SearchPanel from '../../../components/SearchPanel.vue'
import { logout, session } from '../../auth/session'
import { chatApi } from '../api/chatApi'
import { chatUserId, isChatPreview } from '../model/chatIdentity'
import { activeRoom, chat, loadOlder, loadRooms, markRead, reconcile, selectRoom, sendMessage, setMessengerActive, startChat, stopChat, unreadChats } from '../model/chatStore'
import ChatComposer from '../components/ChatComposer.vue'
import NewConversationDialog from '../components/NewConversationDialog.vue'
import '../styles/chat.css'
import { confirmBoardSignOut } from '../../../store/canvas'
import OutboxLogoutDialog from '../../../components/OutboxLogoutDialog.vue'
import { outbox } from '../../offline/offlineQueue.js'
import { useBackClose } from '../../../shell/backButton.js'

const props = defineProps({ embedded: Boolean, active: { type: Boolean, default: true } })
const route = useRoute(), router = useRouter()
// 받은 메시지 신고. 처리 결과를 알리는 기능은 없다
const reporting = ref(null), reportReason = ref(''), reportError = ref(''), reportBusy = ref(false), reported = ref(false)
function openReport(message) { reporting.value = message; reportReason.value = ''; reportError.value = ''; reported.value = false }
async function sendReport() {
  if (reportBusy.value || !reportReason.value.trim()) return
  reportBusy.value = true; reportError.value = ''
  try {
    await chatApi.report(reporting.value.roomId, reporting.value.id, reportReason.value)
    reporting.value = null; reported.value = true
  } catch (error) { reportError.value = error.message } finally { reportBusy.value = false }
}
const showSearch = ref(false), messageQuery = ref('')
const showUnifiedSearch = ref(false), searchResults = ref([]), searchCursor = ref(null), searchBusy = ref(false), searchError = ref('')
const showPresence = ref(false)
const searchIndexing = ref(false)
let searchTimer, searchVersion = 0
async function searchMessages(more = false) {
  const version = ++searchVersion, roomId = chat.selectedId, q = messageQuery.value.trim()
  if (!q || !roomId) { searchResults.value = []; searchCursor.value = null; searchBusy.value = false; return }
  searchBusy.value = true; searchError.value = ''
  try {
    const page = await chatApi.search({ q, roomId, ...(more && searchCursor.value ? { before: searchCursor.value } : {}) })
    if (version !== searchVersion || roomId !== chat.selectedId) return
    searchResults.value = more ? [...page.items.map(hit => hit.message), ...searchResults.value] : page.items.map(hit => hit.message)
    searchResults.value.sort((a, b) => BigInt(a.sequence) < BigInt(b.sequence) ? -1 : 1)
    searchCursor.value = page.nextCursor
    searchIndexing.value = !!page.indexing
  } catch (cause) { if (version === searchVersion) searchError.value = cause.message }
  finally { if (version === searchVersion) searchBusy.value = false }
}
watch(messageQuery, () => { searchVersion++; clearTimeout(searchTimer); searchResults.value = []; searchCursor.value = null; searchBusy.value = !!messageQuery.value.trim(); searchTimer = setTimeout(() => searchMessages(), 180) })
const query = ref(''), filter = ref('ALL'), showNew = ref(false), showDetails = ref(false), nextOwner = ref(''), confirmLeave = ref(false), detailError = ref('')
const scroll = ref(null), nearBottom = ref(true), hasNew = ref(false), now = ref(Date.now())
const messages = computed(() => chat.messages[chat.selectedId] || [])
const mentionDrafts = ref({}), tagFilter = ref(''), tagQuery = ref(''), tagResults = ref([]), tagCursor = ref(null), tagBusy = ref(false), tagError = ref('')
let tagRequest = 0
const mentionIds = computed(() => mentionDrafts.value[chat.selectedId] || [])
const displayed = computed(() => messageQuery.value.trim() ? searchResults.value : chat.searchHit?.message.roomId === chat.selectedId ? [chat.searchHit.message] : tagFilter.value ? tagResults.value : messages.value)
async function filterTag(tag, more = false) {
  tagFilter.value = tag; tagQuery.value = tag; tagError.value = ''
  const request = ++tagRequest, room = chat.selectedId
  if (!tag || !room) { tagResults.value = []; tagCursor.value = null; return }
  tagBusy.value = true
  try {
    const page = await chatApi.messages(room, { tag, ...(more && tagCursor.value ? { before: tagCursor.value } : {}) })
    if (request !== tagRequest || room !== chat.selectedId) return
    tagResults.value = more ? [...page.items, ...tagResults.value] : page.items
    tagCursor.value = page.nextCursor
  } catch (error) { tagError.value = error.message }
  finally { if (request === tagRequest) tagBusy.value = false }
}
function mention(member) {
  mentionDrafts.value[chat.selectedId] = [...new Set([...mentionIds.value, member.userId])]
}
const pending = computed(() => (chat.pending[chat.selectedId] || []).filter(item => !messages.value.some(message => message.clientMessageId === item.clientMessageId && message.senderId === chatUserId.value)))
const draft = computed({ get: () => chat.drafts[chat.selectedId] || '', set: value => { chat.drafts[chat.selectedId] = value } })
watch(draft, value => { if (chat.selectedId) mentionDrafts.value[chat.selectedId] = mentionIds.value.filter(id => activeRoom.value?.members.some(member => member.userId === id && value.includes('@' + member.nickname))) })
const visible = computed(() => chat.rooms.filter(room => {
  if (filter.value === 'UNREAD' && !room.unreadCount) return false
  if (['DM', 'GROUP'].includes(filter.value) && room.kind !== filter.value) return false
  return room.name.toLocaleLowerCase().includes(query.value.trim().toLocaleLowerCase())
}).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)))
const typing = computed(() => activeRoom.value?.members.filter(member => member.userId !== chatUserId.value && (chat.typing[chat.selectedId]?.[member.userId] || 0) > now.value).map(member => member.nickname).join(', ') || '')
function presenceLabel(userId) { const state = chat.presence[userId]; return tr(isChatPreview.value ? '미리보기' : state?.validUntil > now.value ? state.active ? '메신저 활성' : '메신저 닫힘' : '상태 확인 중') }
function isActive(userId) { return chat.presence[userId]?.validUntil > now.value && chat.presence[userId]?.active }
const participants = computed(() => [...new Map(chat.rooms.flatMap(room => room.members).map(member => [member.userId, member])).values()])
const activeParticipants = computed(() => participants.value.filter(member => isActive(member.userId)))
const connection = computed(() => tr({ idle: '대화를 연결해주세요', preview: '샘플 대화 미리보기', connecting: '연결하는 중', connected: '대화가 연결되었어요', reconnecting: '연결을 다시 확인하는 중', limited: '채팅 창이 너무 많이 열려 있어요. 다른 창을 닫으면 다시 연결돼요.' }[chat.connection]))
const dateLabel = value => new Date(value).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'short' })
const timeLabel = value => new Date(value).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false })
function dayStart(index) { return !index || dateLabel(displayed.value[index].createdAt) !== dateLabel(displayed.value[index - 1].createdAt) }
function unreadFor(message) { return activeRoom.value?.members.filter(member => member.userId !== chatUserId.value && BigInt(member.lastReadSequence) < BigInt(message.sequence)).length || 0 }
async function bottom() {
  await nextTick()
  scroll.value?.scrollTo({ top: scroll.value.scrollHeight })
  nearBottom.value = true; hasNew.value = false
  readVisible()
}
function readVisible() {
  if (typeof document === 'undefined') return
  if (props.active && !chat.searchHit && !tagFilter.value && !messageQuery.value.trim() && !document.hidden && nearBottom.value && chat.selectedId && messages.value.length) void markRead(chat.selectedId, chat.synced[chat.selectedId] || '0')
}
function scrolled() {
  const el = scroll.value
  nearBottom.value = el.scrollHeight - el.scrollTop - el.clientHeight < 70
  if (nearBottom.value) { hasNew.value = false; readVisible() }
}
async function pick(id) {
  chat.searchHit = null
  nearBottom.value = true; hasNew.value = false
  if (props.embedded) { await selectRoom(id); await bottom() }
  else await router.replace({ path: '/chat', query: { room: id } })
}
async function history() {
  const el = scroll.value, height = el?.scrollHeight || 0, top = el?.scrollTop || 0
  nearBottom.value = false
  await loadOlder(); await nextTick()
  if (el) el.scrollTop = top + el.scrollHeight - height
}
function send() {
  const body = draft.value, id = chat.selectedId
  if (!id || !body.trim() || body.length > 4000) return
  draft.value = ''; nearBottom.value = true
  const recipients = mentionIds.value.filter(userId => activeRoom.value?.members.some(member => member.userId === userId && body.includes('@' + member.nickname))); mentionDrafts.value[id] = []
  void sendMessage(id, body, null, recipients).then(() => { if (id === chat.selectedId) { void bottom(); if (tagFilter.value) void filterTag(tagFilter.value) } })
  void bottom()
}
const roomTitle = ref(null)
async function created(room) {
  showNew.value = false
  await loadRooms()
  await pick(room.id)
  await nextTick()
  // 새 대화를 연 단추(빈 화면, 메신저 머리)는 대화가 열리면 사라지거나 좁은 화면에서 숨는다. 그때는 대화 제목으로 보낸다
  const at = document.activeElement
  if (at === document.body || !at?.getClientRects().length) roomTitle.value?.focus()
}
// 요청 중에 방이 바뀌어도 누른 방에만 적용한다
const detailBusy = ref('')
async function transfer() {
  if (detailBusy.value) return
  const id = chat.selectedId
  detailBusy.value = 'transfer'; detailError.value = ''
  try { await chatApi.transfer(id, nextOwner.value); await reconcile(); if (chat.selectedId === id) nextOwner.value = '' }
  catch (error) { if (chat.selectedId === id) detailError.value = error.message }
  finally { detailBusy.value = '' }
}
async function leave() {
  if (!confirmLeave.value) { confirmLeave.value = true; return }
  if (detailBusy.value) return
  const id = chat.selectedId
  detailBusy.value = 'leave'
  try {
    await chatApi.leave(id)
    chat.rooms = chat.rooms.filter(room => room.id !== id)
    if (chat.selectedId !== id) return
    chat.selectedId = null; showDetails.value = false
    if (!props.embedded) await router.replace('/chat')
  } catch (error) { if (chat.selectedId === id) detailError.value = error.message }
  finally { detailBusy.value = '' }
}
// 보내지 않은 기록이 있으면 먼저 어떻게 할지 묻는다(PR-12, UF-105)
const confirmSignOut = ref(false)
async function signOut() { if (!(await confirmBoardSignOut())) return; if (outbox.state.items.length) confirmSignOut.value = true; else void finishSignOut() }
async function finishSignOut() { confirmSignOut.value = false; try { await logout() } catch { /* 연결이 없어도 이 기기의 로그인 정보는 지웠다 */ } finally { await router.push('/auth/login?redirect=/chat') } }
function backToList() {
  if (props.embedded) chat.selectedId = null
  else void router.replace('/chat')
}
// 좁은 화면(chat.css 759px)에서는 대화가 목록을 덮는다. 앱의 뒤로 가기는 목록으로 돌아간다
// shortcut: 대화를 연 채 태블릿을 돌리면 너비를 다시 재지 않는다. 한 번 더 누르게 되는 것이 불편해지면 resize를 듣는다
const coversList = () => activeRoom.value && window.matchMedia('(max-width: 759px)').matches
// 다른 화면에 다녀오면 주소에 room이 없이 대화만 열려 있다. 그때 backToList는 같은 주소라 아무 일도 하지 않아, 고른 대화도 함께 비운다
useBackClose(coversList, () => { chat.selectedId = null; backToList() })
watch(() => props.active, value => { setMessengerActive(value); if (value) void bottom() }, { immediate: true })
watch(() => chat.selectedId, () => {
  tagFilter.value = ''; tagQuery.value = ''; tagRequest++
  tagBusy.value = false; tagError.value = ''
  messageQuery.value = ''; showSearch.value = false
  showDetails.value = false; confirmLeave.value = false; nextOwner.value = ''; detailError.value = ''
})
watch(() => route.query.room, async id => {
  if (props.embedded) return
  tagFilter.value = ''; tagQuery.value = ''; tagRequest++
  if (typeof id === 'string') { await selectRoom(id); await bottom() }
  else chat.selectedId = null
})
watch(() => messages.value.length, () => {
  if (chat.historyLoading) return
  if (tagFilter.value) { void filterTag(tagFilter.value); return }
  if (nearBottom.value) void bottom()
  else hasNew.value = true
})
watch(() => chat.synced[chat.selectedId], readVisible)
let clock
onMounted(async () => {
  clock = setInterval(() => { now.value = Date.now() }, 1000)
  document.addEventListener('visibilitychange', readVisible)
  await startChat()
  if (props.embedded) { if (chat.selectedId) await bottom(); return }
  if (typeof route.query.room === 'string') { await selectRoom(route.query.room); await bottom() }
  else if (isChatPreview.value) { await pick('preview-group') }
})
onBeforeUnmount(() => { setMessengerActive(false); stopChat(); clearInterval(clock); clearTimeout(searchTimer); searchVersion++; document.removeEventListener('visibilitychange', readVisible) })
</script>

<template>
  <div class="chat-workspace chat-workspace-live" :class="{ 'in-conversation': activeRoom, 'chat-messenger': embedded }">
    <header v-if="!embedded || !activeRoom" class="chat-page-head">
      <div><!-- 다른 화면 위에 뜬 채팅 창의 제목은 h2(화면 제목 h1과 겹치지 않게), 채팅 화면(/chat)에서는 이 창이 본문이라 h1이다(IMP-023) -->
      <component :is="embedded && route.path !== '/chat' ? 'h2' : 'h1'" class="chat-title">{{ embedded ? tr('채팅') : tr('함께 나누는 하루') }} <span v-if="embedded && unreadChats" class="chat-count">{{ unreadChats > 99 ? '99+' : unreadChats }}</span></component></div>
      <div class="chat-head-actions">
        <button class="chat-detail-button" :aria-label="tr('통합 검색')" @click="showUnifiedSearch = true">{{ tr('⌕ 검색') }}</button>
        <button class="chat-primary" @click="showNew = true"><span aria-hidden="true">＋</span> {{ tr('새 대화') }}</button>
      </div>
    </header>
    <nav v-if="!embedded" class="chat-nav" :aria-label="tr('채팅 기능')"><router-link to="/chat" aria-current="page">{{ tr('대화') }}</router-link><router-link to="/mentions">{{ tr('멘션함') }}</router-link><router-link to="/tags">{{ tr('태그함') }}</router-link><button v-if="session.accessToken" class="chat-signout" @click="signOut">{{ tr('로그아웃') }}</button></nav>
      <div v-if="chat.error" class="chat-banner" role="alert"><span>{{ tr(chat.error) }}</span><button @click="reconcile">{{ tr('다시 불러오기') }}</button></div>
      <section class="chat-layout" :class="{ 'has-room': activeRoom }" :aria-label="tr('채팅')">
        <aside class="chat-sidebar" :aria-label="tr('대화 목록')">
          <div v-if="!embedded" class="chat-sidebar-title"><h2>{{ tr('대화') }}</h2><span v-if="unreadChats" class="chat-count">{{ unreadChats > 99 ? '99+' : unreadChats }}</span><small>{{ chat.rooms.length }}<template v-if="bodyLocale === 'ko'">개</template></small></div>
          <label class="chat-search input-field"><span class="chat-sr">{{ tr('대화 이름 검색') }}</span><input v-model="query" type="search" :placeholder="tr('대화 이름 검색')" /></label>
          <div class="chat-filters" role="group" :aria-label="tr('대화 필터')"><button v-for="item in [{ id: 'ALL', label: '전체' }, { id: 'UNREAD', label: '안 읽음' }, { id: 'DM', label: '개인' }, { id: 'GROUP', label: '그룹' }]" :key="item.id" :aria-pressed="filter === item.id" @click="filter = item.id">{{ tr(item.label) }}</button></div>
          <div class="chat-room-list">
            <p v-if="chat.loading && !chat.rooms.length" class="chat-note" role="status">{{ tr('대화를 불러오고 있어요…') }}</p>
            <button v-for="room in visible" :key="room.id" class="chat-room-item" :class="{ selected: chat.selectedId === room.id }" :aria-current="chat.selectedId === room.id ? 'true' : undefined" @click="pick(room.id)">
              <span class="chat-avatar" aria-hidden="true">{{ room.name.slice(0, 1) }}<i v-if="room.members.some(member => member.userId !== chatUserId && isActive(member.userId))" class="chat-presence-dot"></i></span>
              <span class="chat-room-copy"><span><strong>{{ room.name }}</strong><time v-if="room.lastMessage">{{ timeLabel(room.lastMessage.createdAt) }}</time></span><small>{{ room.lastMessage?.body || tr('첫 이야기를 나눠보세요') }}</small><span v-if="room.kind === 'GROUP'" class="chat-room-meta">{{ room.communityId ? tr('커뮤니티') : tr('그룹') }} · {{ tr('{n}명', { n: room.members.length }) }}</span></span>
              <span v-if="room.unreadCount" class="chat-count">{{ room.unreadCount > 99 ? '99+' : room.unreadCount }}</span>
            </button>
            <div v-if="!visible.length && !chat.loading" class="chat-list-empty"><strong>{{ query || filter !== 'ALL' ? tr('조건에 맞는 대화가 없어요') : tr('아직 나눈 이야기가 없어요') }}</strong><p>{{ query || filter !== 'ALL' ? tr('검색어나 필터를 바꿔보세요.') : tr('새 대화에서 상대를 찾아보세요.') }}</p></div>
            <button v-if="chat.roomCursor" class="chat-more" @click="loadRooms(true).catch(error => chat.error = error.message)">{{ tr('대화 더 불러오기') }}</button>
          </div>
          <button class="chat-sidebar-foot chat-presence-open" @click="showPresence = true">{{ isChatPreview ? tr('참여자 상태') : tr('메신저 활성 {n}명', { n: activeParticipants.length }) }} · {{ tr('확인하기') }}</button>
        </aside>
        <section v-if="activeRoom" class="chat-conversation" :aria-label="tr('{name} 대화', { name: activeRoom.name })">
          <header class="chat-conversation-head">
            <button class="chat-back" :aria-label="tr('대화 목록으로')" @click="backToList">←</button><span class="chat-avatar" aria-hidden="true">{{ activeRoom.name.slice(0, 1) }}</span>
            <div><h2 ref="roomTitle" tabindex="-1">{{ activeRoom.name }}</h2><p role="status"><span class="chat-status-dot" :class="{ connected: chat.connection === 'connected' }"></span>{{ connection }} · {{ tr('{n}명', { n: activeRoom.members.length }) }}</p></div>
            <button class="chat-detail-button" :aria-label="tr('통합 검색')" @click="showUnifiedSearch = true">⌕</button>
            <button class="chat-detail-button chat-search-toggle" :aria-label="tr('메시지 검색')" :aria-expanded="showSearch" @click="showSearch = !showSearch"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg></button>
            <button class="chat-detail-button" @click="showDetails = true; confirmLeave = false; detailError = ''">{{ tr('참여자') }}</button>
          </header>
          <label v-if="showSearch" class="chat-message-search input-field"><span class="chat-sr">{{ tr('메시지 검색') }}</span><input v-model="messageQuery" type="search" :placeholder="tr('이 대화에서 메시지 검색')" /></label>
          <form v-if="tagFilter" class="chat-tag-filter" @submit.prevent="filterTag(tagQuery)"><label for="chat-filter-tag">{{ tr('태그') }}</label><input id="chat-filter-tag" v-model="tagQuery" maxlength="32" :placeholder="tr('태그 이름')" /><button :disabled="tagBusy">{{ tr('찾기') }}</button><button type="button" @click="filterTag('')">{{ tr('전체 메시지') }}</button></form>
          <p v-if="tagError" role="alert" class="chat-note">{{ tr(tagError) }}</p>
          <div v-if="chat.searchHit?.message.roomId === chat.selectedId" class="chat-search-match"><span>{{ tr('검색한 메시지') }}</span><button @click="chat.searchHit = null; bottom()">{{ tr('최근 대화로') }}</button></div>
          <p v-if="searchBusy || searchError" class="chat-note" role="status">{{ searchBusy ? tr('검색 중…') : tr(searchError) }}</p>
          <p v-if="messageQuery.trim() && searchIndexing" class="chat-note" role="status">{{ tr('이전 메시지의 검색 색인을 준비하고 있어요.') }} <button @click="searchMessages()">{{ tr('다시 검색') }}</button></p>
          <div ref="scroll" class="chat-message-list" role="log" :aria-label="tr('메시지')" aria-live="polite" aria-relevant="additions" @scroll="scrolled">
            <button v-if="!tagFilter && !messageQuery.trim() && !chat.searchHit && chat.older[chat.selectedId]" class="chat-more" :disabled="chat.historyLoading" @click="history">{{ chat.historyLoading ? tr('불러오는 중…') : tr('이전 메시지 보기') }}</button>
            <button v-if="messageQuery.trim() && searchCursor" class="chat-more" :disabled="searchBusy" @click="searchMessages(true)">{{ tr('이전 검색 결과') }}</button>
            <button v-if="tagFilter && tagCursor" class="chat-more" :disabled="tagBusy" @click="filterTag(tagFilter, true)">{{ tr('이전 검색 결과') }}</button>
            <p v-if="tagFilter && !displayed.length" class="chat-note">{{ tagBusy ? tr('태그를 찾는 중…') : tr('이 태그가 포함된 메시지가 없어요.') }}</p>
            <p v-if="messageQuery.trim() && !displayed.length && !searchBusy && !searchError && !searchIndexing" class="chat-note">{{ tr('검색한 메시지가 없어요.') }}</p>
            <p v-if="chat.loading" class="chat-note" role="status">{{ tr('메시지를 불러오고 있어요…') }}</p>
            <div v-if="!messages.length && !chat.loading" class="chat-first"><h3>{{ tr('이야기의 시작') }}</h3><p>{{ tr('가벼운 인사부터 건네보세요.') }}</p></div>
            <template v-for="(message, index) in displayed" :key="message.id">
              <div v-if="dayStart(index)" class="chat-date"><span>{{ dateLabel(message.createdAt) }}</span></div>
              <article class="chat-message" :class="{ mine: message.senderId === chatUserId }">
                <span v-if="message.senderId !== chatUserId && embedded" class="chat-message-avatar" aria-hidden="true">{{ message.senderName?.slice(0, 1) }}</span>
                <span v-if="message.senderId !== chatUserId" class="chat-sender">{{ message.senderName }}</span><p>{{ message.body }}</p>
                <div v-if="message.tags?.length" class="chat-message-tags"><button v-for="tag in message.tags" :key="tag" @click="filterTag(tag)">#{{ tag }}</button></div>
                <small v-if="message.mentionUserIds?.includes(chatUserId)" class="chat-mention-label">{{ tr('나를 멘션한 메시지') }}</small>
                <div class="chat-message-meta"><time :datetime="message.createdAt">{{ timeLabel(message.createdAt) }}</time><button v-if="session.userId && message.senderId !== chatUserId" type="button" class="chat-report" :aria-label="tr('{name}님의 메시지 신고', { name: message.senderName })" @click="openReport(message)">{{ tr('신고') }}</button><span v-if="message.senderId === chatUserId">{{ unreadFor(message) ? tr('{n}명 안 읽음', { n: unreadFor(message) }) : tr('모두 읽음') }}</span></div>
              </article>
            </template>
            <article v-for="message in pending" :key="message.clientMessageId" class="chat-message mine pending"><p>{{ message.body }}</p><div class="chat-message-meta"><span>{{ message.status === 'sending' ? tr('보내는 중…') : tr(message.error) }}</span><button v-if="message.status === 'failed'" @click="sendMessage(chat.selectedId, message.body, message)">{{ tr('다시 보내기') }}</button></div></article>
          </div>
          <button v-if="hasNew" class="chat-new-messages" @click="bottom">{{ tr('새 메시지 ↓') }}</button>
          <p v-if="reported" class="chat-note" role="status">{{ tr('신고했어요. 운영자가 확인해요.') }}</p>
          <div class="chat-typing" role="status">{{ typing ? tr('{name}님이 입력 중이에요…', { name: typing }) : '' }}</div>
          <ChatComposer v-model="draft" :disabled="chat.loading" :members="activeRoom.members.filter(member => member.userId !== chatUserId)" :mentions="mentionIds" @mention="mention" @unmention="id => mentionDrafts[chat.selectedId] = mentionIds.filter(item => item !== id)" @send="send" @typing="chatApi.typing(chat.selectedId).catch(() => {})" />
        </section>
        <section v-else class="chat-no-selection"><span class="chat-empty-symbol" aria-hidden="true"><AppIcon name="message" :size="32" /></span><h2>{{ tr('오늘의 이야기를 나눠요') }}</h2><p>{{ tr('대화를 선택하거나 새로 시작해보세요.') }}<br />{{ tr('함께하는 계획은 조금 더 가벼워질 거예요.') }}</p><button @click="showNew = true">{{ tr('새 대화 시작하기 ↗') }}</button></section>
      </section>
    <TbModal v-if="showUnifiedSearch" :title="tr('통합 검색')" @close="showUnifiedSearch = false"><SearchPanel @room="showUnifiedSearch = false" @close="showUnifiedSearch = false" /><template #footer><TbButton variant="secondary" @click="showUnifiedSearch = false">{{ tr('닫기') }}</TbButton></template></TbModal>
    <TbModal v-if="showPresence" :title="tr('메신저 활성 상태')" size="sm" @close="showPresence = false"><p class="form-note">{{ tr('함께 대화하는 참여자의 메신저 상태를 표시해요.') }}</p><ul class="chat-members"><li v-for="member in participants" :key="member.userId"><span>{{ member.nickname }}{{ member.userId === chatUserId ? ' ' + tr('(나)') : '' }}</span><small :class="{ 'chat-presence-active': isActive(member.userId) }">{{ presenceLabel(member.userId) }}</small></li></ul><template #footer><TbButton variant="secondary" @click="showPresence = false">{{ tr('닫기') }}</TbButton></template></TbModal>
    <NewConversationDialog v-if="showNew" @close="showNew = false" @created="created" />
    <TbModal v-if="showDetails && activeRoom" :title="tr('대화 참여자')" @close="showDetails = false">
      <ul class="chat-members"><li v-for="member in activeRoom.members" :key="member.userId"><span>{{ member.nickname }}{{ member.userId === chatUserId ? ' ' + tr('(나)') : '' }}</span><small :class="{ 'chat-presence-active': isActive(member.userId) }">{{ presenceLabel(member.userId) }}</small><small v-if="member.userId === activeRoom.ownerId && activeRoom.kind === 'GROUP' && !activeRoom.communityId">{{ tr('방장') }}</small></li></ul>
      <p v-if="activeRoom.communityId" class="chat-note">{{ tr('커뮤니티 채팅방이에요. 커뮤니티 회원이 함께하고, 커뮤니티를 나가면 이 채팅방에서도 나가져요.') }}</p>
      <template v-if="activeRoom.kind === 'GROUP' && !activeRoom.communityId">
        <div v-if="activeRoom.ownerId === chatUserId && activeRoom.members.length > 1" class="chat-owner"><label class="input-field">{{ tr('방장 넘기기') }}<select v-model="nextOwner"><option disabled value="">{{ tr('참여자 선택') }}</option><option v-for="member in activeRoom.members.filter(item => item.userId !== chatUserId)" :key="member.userId" :value="member.userId">{{ member.nickname }}</option></select></label></div>
        <p v-if="confirmLeave" class="chat-note">{{ tr('나가면 이 대화의 메시지를 더 이상 볼 수 없어요. 계속할까요?') }}</p>
      </template>
      <p v-if="detailError" role="alert">{{ tr(detailError) }}</p>
      <template #footer>
        <TbButton variant="secondary" @click="showDetails = false">{{ tr('닫기') }}</TbButton>
        <TbButton v-if="activeRoom.kind === 'GROUP' && !activeRoom.communityId && activeRoom.ownerId === chatUserId && activeRoom.members.length > 1" variant="secondary" :disabled="!nextOwner || detailBusy === 'leave'" :loading="detailBusy === 'transfer'" @click="transfer">{{ tr('방장 넘기기') }}</TbButton>
        <TbButton v-if="activeRoom.kind === 'GROUP' && !activeRoom.communityId" variant="secondary" :disabled="detailBusy === 'transfer'" :loading="detailBusy === 'leave'" @click="leave">{{ confirmLeave ? tr('확인하고 대화 나가기') : tr('대화 나가기') }}</TbButton>
      </template>
    </TbModal>
    <TbModal v-if="reporting" :title="tr('메시지 신고')" size="sm" :dirty="!!reportReason.trim()" @close="reporting = null">
      <form id="chat-report-form" @submit.prevent="sendReport">
        <blockquote class="chat-report-quote">{{ reporting.body }}</blockquote>
        <p class="form-note">{{ tr('이 메시지의 내용과 보낸 사람, 신고 사유를 운영자에게 보내요. 다른 대화는 보내지 않아요.') }}</p>
        <label class="input-field">{{ tr('신고 사유(운영자만 봐요)') }}<input v-model="reportReason" maxlength="200" required :aria-invalid="!!reportError" /></label>
        <p v-if="reportError" class="input-field-help" data-state="error" role="alert">{{ tr(reportError) }}</p>
      </form>
      <template #footer>
        <TbButton variant="secondary" @click="reporting = null">{{ tr('취소') }}</TbButton>
        <TbButton type="submit" form="chat-report-form" :disabled="!reportReason.trim()" :loading="reportBusy">{{ tr('신고하기') }}</TbButton>
      </template>
    </TbModal>
    <OutboxLogoutDialog v-if="confirmSignOut" @logout="finishSignOut" @close="confirmSignOut = false" />
  </div>
</template>
