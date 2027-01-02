<script setup>
// 집중 화면의 '같이 하기' 카드(설계 6). 채팅방 구성원의 집중·쉼과 기록한 시간을 보고, 내 타이머를 붙여 참여한다.
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import TbBadge from '../../design-system/components/TbBadge.vue'
import TbButton from '../../design-system/components/TbButton.vue'
import TbField from '../../design-system/components/TbField.vue'
import TbModal from '../../design-system/components/TbModal.vue'
import TbStateView from '../../design-system/components/TbStateView.vue'
import { tbConfirm } from '../../design-system/components/tbConfirm.js'
import ReportModal from '../ReportModal.vue'
import { apiRequest } from '../../features/auth/apiRequest.js'
import { session } from '../../features/auth/session.js'
import { chatApi } from '../../features/chat/api/chatApi'
import { chat, loadRooms, onChatSignal, startChat, stopChat } from '../../features/chat/model/chatStore'
import { joinRestrictionText, restriction, useRestriction } from '../../features/community/restriction.mjs'
import { createFocusRoomClient } from '../../features/focus/focusRoomClient.mjs'
import { shareClient } from '../../features/share/share.js'
import { shareErrorText } from '../../features/share/shareClient.mjs'
import { formatMinutes } from '../../features/stats/statsClient.mjs'
import { bodyLocale, tr } from '../../store/locale'

const props = defineProps({
  // useRecording의 진행 중 기록과 방금 끝낸 기록
  active: { type: Object, default: null },
  saved: { type: Object, default: null },
  // 타이머 확보: 진행 중이면 그 기록, 없으면 지금 고른 타이머를 시작한 기록, 실패하면 null을 돌려준다
  ensureTimer: { type: Function, required: true },
  // 비어 있지 않으면 참여를 막는다(타이머 입력 오류, 기록을 읽는 중)
  inputError: { type: String, default: '' },
})

const READ_GAP_MS = 5000, POLL_MS = 30000
const client = createFocusRoomClient({ request: apiRequest })
const phase = ref('loading'), unavailable = ref('')
const viewed = ref(''), joined = ref(''), list = ref(null), extra = ref(null)
const busy = ref(false), failed = ref(false), problem = ref(''), notice = ref('')
const managing = ref(null), reporting = ref(null)
const card = ref(null), title = ref(null)
// account: 계정·화면 수명, view: 방 바꾸기·참여·나가기, reads: 읽기 순서. 늦게 온 응답을 가른다
let account = 0, view = 0, reads = 0, lastRead = 0, later = null, poll = null, unsubscribe = null, held = false
// 자동 갱신: 마지막으로 처리한 타이머(id:state:version)와 보내는 중인 요청
let sent = '', sending = null

const options = computed(() => (extra.value && !chat.rooms.some(room => room.id === extra.value.id) ? [...chat.rooms, extra.value] : chat.rooms))
const joinedHere = computed(() => !!viewed.value && joined.value === viewed.value)
const hiddenHere = computed(() => joinedHere.value && !list.value.participants.some(person => person.userId === session.userId))
// 커뮤니티 이용이 제한된 동안 커뮤니티 방에는 참여할 수 없다(DEC-371). 제한을 읽지 못했으면 단추를 켜 두고 서버 문구를 보인다
const { restricted, blocked } = useRestriction('focus-join-restricted')
const barred = computed(() => restricted.value && !joinedHere.value && !!options.value.find(room => room.id === viewed.value)?.communityId)
const time = (seconds) => (seconds < 60 ? tr('1분 미만') : formatMinutes(Math.floor(seconds / 60), tr))

// 화면을 연 뒤에 끝낸 기록만 본다
const finished = ref(null)
watch(() => props.saved, (row) => { finished.value = row })
// 진행 중 기록이 보이면 그 전에 끝낸 기록은 다시 보낼 일이 없다
watch(() => props.active, (row) => { if (row) finished.value = null })
const latest = () => props.active ?? finished.value
const keyOf = (row) => (row ? `${row.id}:${row.state}:${row.version}` : '')
watch(() => keyOf(latest()), () => sync())

// 실시간 연결은 방을 읽은 뒤에만 붙잡는다. 채팅을 끈 서버에서 /api/chat/events를 되풀이해 부르지 않는다
function hold() { if (!held) { held = true; void startChat({ live: true, screen: false }) } }
function release() { if (held) { held = false; stopChat({ live: true, screen: false }) } }

function reset() {
  account += 1; view += 1
  release(); clearTimeout(later); later = null; lastRead = 0; sent = ''; sending = null; finished.value = null
  phase.value = 'loading'; viewed.value = ''; joined.value = ''; list.value = null; extra.value = null
  busy.value = false; failed.value = false; problem.value = ''; notice.value = ''; managing.value = null; reporting.value = null
}
// 서버가 답한 문구는 그대로, 답이 없으면 연결 안내를 보인다
const errorText = (error) => (error.status ? error.message : shareErrorText(error))
function close(error) {
  const inside = focusInside()
  release(); view += 1
  viewed.value = ''; list.value = null
  phase.value = 'unavailable'; unavailable.value = errorText(error)
  if (inside) void rescue()
}
async function open() {
  if (!session.userId) return
  const mine = account, inside = focusInside()
  phase.value = 'loading'
  try {
    const { roomId } = await client.current()
    if (mine !== account) return
    await loadRooms()
    // 참여 방이 첫 쪽에 없어도 이름으로 고를 수 있어야 한다
    if (mine === account && roomId && !chat.rooms.some(room => room.id === roomId)) {
      const found = await chatApi.room(roomId)
      if (mine === account) extra.value = found
    }
    if (mine !== account) return
    phase.value = 'ready'
    joined.value = roomId || ''
    if (roomId) { void pick(roomId); sync() }
    // '다시 시도' 단추가 사라졌다
    if (inside) void rescue()
  } catch (error) {
    if (mine !== account) return
    close(error)
    if (inside) void rescue()
  }
}
function pick(id) {
  view += 1
  viewed.value = id; list.value = null; failed.value = false; problem.value = ''; notice.value = ''
  return read()
}
/** 보던 방의 구성원이 아니게 됐다. 방 고르기로 돌아간다. */
function lost() {
  const id = viewed.value, inside = focusInside()
  if (joined.value === id) joined.value = ''
  release(); view += 1
  viewed.value = ''; list.value = null; notice.value = tr('이 방의 구성원이 아니에요')
  chat.rooms = chat.rooms.filter(room => room.id !== id)
  if (extra.value?.id === id) extra.value = null
  if (inside) void rescue()
}
// 화면을 바꾸기 전에 초점이 카드 안에 있었는지 본다. 카드 밖에 있던 초점은 건드리지 않는다
const focusInside = () => !!card.value?.contains?.(document.activeElement)
/** 초점이 있던 것이 사라졌으면 카드 제목으로 옮긴다. */
async function rescue() {
  await nextTick()
  if (!document.activeElement || document.activeElement === document.body) title.value?.focus()
}
function apply(result) {
  if (result.joined) joined.value = viewed.value
  else if (joinedHere.value) { joined.value = ''; notice.value = tr('참여가 끝났어요') }
  const inside = focusInside()
  list.value = result
  // 방을 읽은 응답이면 어느 것이든(주기 읽기·갱신·참여) 실시간 연결을 붙잡는다
  hold()
  if (inside) void rescue()
}
async function read() {
  const id = viewed.value
  if (!id || busy.value) return
  const mine = account, at = view, seq = ++reads
  const old = () => mine !== account || at !== view || seq !== reads
  lastRead = Date.now()
  try {
    const result = await client.room(id)
    if (old()) return
    failed.value = false
    apply(result)
  } catch (error) {
    if (old()) return
    if (error.status === 404) lost()
    else if (error.status === 503) close(error)
    else failed.value = true
  }
}

/** 갱신이 거절되면 참여 방만 다시 읽는다. 절대 join:true로 다시 보내지 않는다(설계 5.2). */
async function recheck() {
  const mine = account
  const { roomId } = await client.current()
  // 참여·나가기는 보내는 중인 갱신을 기다리므로 busy로 충분하다. 방만 바꾼 것은 참여 상태를 버리지 않는다
  if (mine !== account || busy.value || (roomId || '') === joined.value) return
  const here = joinedHere.value
  joined.value = roomId || ''
  if (here) { notice.value = tr('참여가 끝났어요'); void read() }
}
/** 참여 방에 지금 타이머를 알린다. 한 번에 하나만 보내고, 끝나면 그 사이 바뀐 것을 보낸다. */
function sync() {
  const row = latest(), key = keyOf(row), room = joined.value
  if (sending || busy.value || !room || !key || key === sent) return
  const mine = account, at = view
  sending = (async () => {
    try {
      const result = await client.put(room, row.id, false)
      if (mine !== account) return false
      sent = key
      if (at === view && viewed.value === room) { reads += 1; failed.value = false; apply(result) }
    } catch (error) {
      // 통신 실패·429·503은 다음 주기에 다시 보낸다
      if (mine !== account || ![403, 404, 409].includes(error.status)) return false
      sent = key
      await recheck().catch(() => {})
    }
    return true
  })().then((handled) => {
    if (mine !== account) return
    sending = null
    if (handled) sync()
  })
}
async function toggle() {
  const room = viewed.value, leaving = joinedHere.value, mine = account
  if (busy.value || !room || (!leaving && (props.inputError || barred.value))) return
  busy.value = true; problem.value = ''; notice.value = ''; view += 1
  try {
    await sending
    if (mine !== account) return
    if (leaving) {
      await client.leave(room)
      if (mine !== account) return
      view += 1; joined.value = ''
    } else {
      const timer = await props.ensureTimer()
      if (mine !== account || !timer) return
      const result = await client.put(room, timer.id, true)
      if (mine !== account) return
      view += 1; sent = keyOf(timer); failed.value = false
      apply(result)
    }
  } catch (error) {
    if (mine !== account) return
    if (error.status === 404) lost()
    else problem.value = errorText(error)
  } finally {
    if (mine === account) {
      busy.value = false
      sync()
      if (leaving) void read()
    }
  }
}
const more = () => loadRooms(true).catch((error) => { problem.value = errorText(error) })

async function block() {
  const person = managing.value, mine = account
  managing.value = null
  await nextTick()
  const ok = await tbConfirm({
    tone: 'destructive',
    title: tr('{name}님을 차단할까요?', { name: person.nickname }),
    description: tr('차단하면 여기에서 서로 보이지 않아요. 친구 관계가 끊기고, 내가 만든 공유 그룹에서 상대가 빠지고, 1:1 대화를 보낼 수 없게 돼요.'),
    confirmLabel: tr('차단하기'),
  })
  if (!ok || mine !== account) return
  problem.value = ''
  try { await shareClient.block(person.userId) } catch (error) {
    if (mine === account) problem.value = shareErrorText(error)
    return
  }
  if (mine !== account) return
  notice.value = tr('{name}님을 차단했어요.', { name: person.nickname })
  // 이어진 읽기가 실패해도 목록과 인원 수에서 바로 뺀다
  const rest = list.value?.participants.filter(each => each.userId !== person.userId)
  if (rest && rest.length < list.value.participants.length) list.value = { ...list.value, total: list.value.total - 1, participants: rest }
  await nextTick()
  if (!list.value?.participants.some(each => each.userId === person.userId)) title.value?.focus()
  await read()
}
// 관리 창이 닫혀 초점이 연 단추로 돌아간 뒤에 신고 창을 연다
async function openReport() {
  const person = managing.value
  managing.value = null
  await nextTick()
  reporting.value = person
}
function closeManage() { managing.value = null; void rescue() }
function closeReport(done) {
  reporting.value = null
  if (done) notice.value = tr('신고했어요. 운영자가 확인하면 알림으로 결과를 알려 드려요.')
  void rescue()
}

// /focus/together로 들어온 화면이 부른다(설계 6 키보드·포커스)
defineExpose({ focusTitle: () => { title.value?.focus({ preventScroll: true }); title.value?.scrollIntoView?.({ block: 'start' }) } })

/** 주기 읽기와 문서가 다시 보일 때. 숨어 있으면 읽지 않는다. */
function catchUp() {
  if (document.hidden) return
  void read()
  sync()
}
/** 신호로 읽는 것은 5초에 한 번까지. 그 사이에 온 신호는 끝에 한 번 읽는다. */
function onSignal(signal) {
  if ((signal.type !== 'connected' && signal.roomId !== viewed.value) || later) return
  const wait = lastRead + READ_GAP_MS - Date.now()
  if (wait <= 0) catchUp()
  else later = setTimeout(() => { later = null; catchUp() }, wait)
}
watch(() => session.userId, () => { reset(); void open() }, { flush: 'sync' })
onMounted(() => {
  unsubscribe = onChatSignal(onSignal)
  poll = setInterval(catchUp, POLL_MS)
  document.addEventListener('visibilitychange', catchUp)
  void open()
})
// 카드가 사라지는 것은 나가기가 아니다(DEC-267). DELETE를 보내지 않는다
onBeforeUnmount(() => {
  reset()
  unsubscribe?.(); clearInterval(poll)
  document.removeEventListener('visibilitychange', catchUp)
})
</script>

<template>
  <section ref="card" class="card focus-together" aria-labelledby="focus-together-title">
    <h3 id="focus-together-title" ref="title" tabindex="-1">{{ tr('같이 하기') }}</h3>
    <p v-if="notice" role="status">{{ notice }}</p>
    <TbStateView v-if="phase === 'loading'" state="loading" :title="tr('같이 하기를 불러오는 중이에요')" />
    <TbStateView v-else-if="phase === 'unavailable'" state="error" :title="tr(unavailable)" :action="{ label: tr('다시 시도'), onClick: open }" />
    <TbStateView v-else-if="!options.length" state="empty" :title="tr('함께할 채팅방이 없어요')" :body="tr('커뮤니티 방은 채팅을 한 번 열면 여기에 나와요')" :action="{ label: tr('대화 만들기'), to: '/chat' }" />
    <template v-else>
      <TbField v-slot="{ id }" :label="tr('방')">
        <select :id="id" :value="viewed" :disabled="busy" @change="pick($event.target.value)">
          <option value="">{{ tr('방을 골라 주세요') }}</option>
          <option v-for="room in options" :key="room.id" :value="room.id">{{ room.name }}</option>
        </select>
      </TbField>
      <TbButton v-if="chat.roomCursor" variant="ghost" @click="more">{{ tr('방 더 보기') }}</TbButton>
      <TbStateView v-if="viewed && !list && !failed" state="loading" :title="tr('같이 하기를 불러오는 중이에요')" />
      <div v-if="failed" class="stale" role="alert">
        <p>{{ tr('목록을 새로 읽지 못했어요') }}</p>
        <TbButton @click="catchUp">{{ tr('다시 시도') }}</TbButton>
      </div>
      <template v-if="list">
        <!-- 낭독은 인원 수가 바뀔 때만. 목록은 알리지 않는다 -->
        <p aria-live="polite">{{ list.total ? tr('{n}명 참여 중', { n: list.total }) : tr('아직 집중하는 사람이 없어요') }}</p>
        <ul v-if="list.participants.length">
          <li v-for="person in list.participants" :key="person.userId">
            <span class="name">{{ person.userId === session.userId ? tr('나') : person.nickname }}</span>
            <span class="state"><TbBadge variant="status" :label="person.state === 'FOCUSING' ? tr('집중') : tr('쉼')" /><span>{{ time(person.elapsedSeconds) }}</span></span>
            <TbButton v-if="person.userId !== session.userId" class="manage-person" variant="ghost" :aria-label="tr('관리, {name}님 차단·신고', { name: person.nickname })" @click="managing = person">{{ tr('관리') }}</TbButton>
          </li>
        </ul>
        <p v-if="hiddenHere">{{ tr('타이머를 시작하면 다시 보여요') }}</p>
        <p v-if="!joinedHere" class="form-note">{{ tr('이 방 구성원에게 닉네임, 집중·쉼, 기록한 시간이 보여요. 참여하지 않은 구성원도 볼 수 있어요. 타이머 제목은 보이지 않아요.') }}</p>
        <p class="form-note">{{ tr('앱을 닫거나 로그아웃해도, 타이머가 돌거나 멈춰 있는 동안과 끝낸 뒤 15분 동안 보여요(참여한 지 12시간까지). 끝낸 지 15분이 지나면 숨겨지지만 참여는 남아 있어요. 참여한 지 12시간 안에 집중 화면에서 타이머를 시작하거나, 다른 화면에서 시작한 타이머가 있는 채로 집중 화면을 열거나 돌아오면 다시 보여요. 바로 사라지려면 \'참여 끝내기\'를 누르세요. 타이머는 계속 돌아요.') }}</p>
        <TbButton block :variant="joinedHere ? 'secondary' : 'primary'" :loading="busy" :disabled="!joinedHere && (!!inputError || barred)" v-bind="barred ? blocked : {}" @click="toggle">{{ joinedHere ? tr('참여 끝내기') : !active ? tr('타이머 시작하고 참여') : joined ? tr('이 방으로 옮기기') : tr('참여하기') }}</TbButton>
        <p v-if="barred" id="focus-join-restricted" class="form-note">{{ joinRestrictionText(restriction, tr, bodyLocale) }}</p>
      </template>
      <p v-if="problem" class="form-error" role="alert">{{ tr(problem) }}</p>
    </template>

    <TbModal v-if="managing" size="sm" :title="tr('{name}님 차단·신고', { name: managing.nickname })" @close="closeManage">
      <div class="manage-actions">
        <TbButton variant="destructive" @click="block">{{ tr('차단하기') }}</TbButton>
        <TbButton @click="openReport">{{ tr('신고하기') }}</TbButton>
      </div>
    </TbModal>
    <ReportModal v-if="reporting" :title="tr('{name}님 신고', { name: reporting.nickname })" :note="tr('이 사람의 계정과 신고 사유를 운영자에게 보내요. 상대에게는 누가 신고했는지 알리지 않아요. 바로 보이지 않게 하려면 차단도 함께 쓰세요.')" :submit="(reason) => shareClient.reportUser(reporting.userId, reason)" @close="closeReport(false)" @sent="closeReport(true)" />
  </section>
</template>

<style scoped>
.focus-together { display: grid; gap: var(--sp-12); min-width: 0; margin-bottom: var(--sp-24); text-align: left; }
.focus-together h3, .focus-together p { margin: 0; overflow-wrap: anywhere; word-break: keep-all; }
.focus-together select { width: 100%; min-width: 0; min-height: var(--hit-min); }
.stale { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-8); }
ul { margin: 0; padding: 0; list-style: none; }
li { display: grid; grid-template-columns: minmax(0, 1fr) auto calc(var(--sp-40) * 2); grid-template-areas: 'name state manage'; align-items: center; gap: var(--sp-8); min-height: var(--row-h); border-top: 1px solid var(--c-line); }
.name { grid-area: name; font-weight: 600; overflow-wrap: anywhere; }
.state { grid-area: state; display: flex; align-items: center; gap: var(--sp-8); font-variant-numeric: tabular-nums; }
.manage-person { grid-area: manage; justify-self: end; }
.manage-actions { display: flex; flex-wrap: wrap; gap: var(--sp-8); }
@media (max-width: 599.98px) {
  li { grid-template-columns: minmax(0, 1fr) auto; grid-template-areas: 'name manage' 'state manage'; gap: 0 var(--sp-8); }
}
</style>
