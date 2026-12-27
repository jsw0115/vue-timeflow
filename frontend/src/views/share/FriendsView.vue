<!-- 친구·받은 요청·보낸 요청·차단을 서버에서 불러와 관리한다. 친구는 이메일 정확 일치로 찾는다(PR-10 2단계, UF-110·Q-24). -->
<script setup>
import { tr } from '../../store/locale'
import { computed, ref, watch } from 'vue'
import TbButton from '../../design-system/components/TbButton.vue'
import TbModal from '../../design-system/components/TbModal.vue'
import { tbConfirm } from '../../design-system/components/tbConfirm.js'
import ReportModal from '../../components/ReportModal.vue'
import PersonFinder from '../../components/share/PersonFinder.vue'
import ShareSignIn from '../../components/share/ShareSignIn.vue'
import { session } from '../../features/auth/session.js'
import { shareClient } from '../../features/share/share.js'
import { splitFriends, shareErrorText } from '../../features/share/shareClient.mjs'
import PageActions from '../../components/PageActions.vue'

const tab = ref('친구')
const rows = ref([])
const blocks = ref([])
const status = ref('idle')
const notice = ref('')
const error = ref('')
const busy = ref('')
const showFinder = ref(false)
// 찾기 창에서 보낸 친구 요청·수락·차단이 끝나기 전에는 창을 닫지 않는다
const finderBusy = computed(() => busy.value === 'invite' || busy.value === 'block' || busy.value.startsWith('accept:'))
const split = computed(() => splitFriends(rows.value, session.userId))

async function load() {
  if (!session.userId) { rows.value = []; blocks.value = []; status.value = 'idle'; return }
  if (status.value !== 'ready') status.value = 'loading'
  try {
    const [friends, blocked] = await Promise.all([shareClient.friends(), shareClient.blocks()])
    rows.value = friends
    blocks.value = blocked
    status.value = 'ready'
  } catch (e) { error.value = shareErrorText(e); status.value = 'error' }
}
watch(() => session.userId, load, { immediate: true })

/** 서버 변경 하나를 보내고 목록을 다시 불러온다. 성공하면 true다. */
async function act(key, run, done) {
  if (busy.value) return false
  busy.value = key
  error.value = ''
  notice.value = ''
  try { await run(); notice.value = done; await load(); return true } catch (e) { error.value = shareErrorText(e); return false } finally { busy.value = '' }
}
const request = (person) => act('invite', () => shareClient.inviteFriend(person.id), tr('{name}님에게 친구 요청을 보냈어요.', { name: person.nickname }))
const accept = (row, key = row.id) => act(key, () => shareClient.acceptFriend(row.id), tr('{name}님과 친구가 됐어요.', { name: row.friendName }))
/** 찾은 사람과의 사이를 서버 목록으로 정해 단추의 글과 동작을 돌려준다. done이면 누를 수 없다. */
function finderAction(person) {
  const of = (list) => list.find((row) => row.friendId === person.id)
  if (of(split.value.friends)) return { label: tr('친구'), done: true }
  const received = of(split.value.received)
  if (received) {
    const key = 'accept:' + received.id
    return busy.value === key ? { label: tr('수락하는 중'), loading: true } : { label: tr('요청 수락'), run: () => accept(received, key) }
  }
  if (busy.value === 'invite') return { label: tr('보내는 중'), loading: true }
  return of(split.value.sent) ? { label: tr('요청 보냄'), done: true } : { label: tr('친구 요청'), run: () => request(person) }
}
// 보내는 동안 창이 본문 단추를 잠가 누른 단추의 포커스가 풀리므로, 잠기기 전에 그 사람의 줄로 옮긴다
const focusRow = (event) => event.currentTarget?.closest('.event')?.focus()
async function reject(row) {
  if (!(await tbConfirm({
    title: tr('{name}님의 친구 요청을 거절할까요?', { name: row.friendName }),
    description: tr('받은 요청이 사라져요. 상대에게 알림은 가지 않고, 내가 되돌릴 수도 없어요. 다시 친구가 되려면 상대가 새로 요청해야 해요.'),
    confirmLabel: tr('거절'),
  }))) return
  await act(row.id, () => shareClient.rejectFriend(row.id), tr('친구 요청을 거절했어요.'))
}
async function cancel(row) {
  if (!(await tbConfirm({
    title: tr('{name}님에게 보낸 친구 요청을 취소할까요?', { name: row.friendName }),
    description: tr('보낸 요청이 사라져요. 상대에게 새 알림은 가지 않고, 언제든 다시 요청할 수 있어요.'),
    confirmLabel: tr('요청 취소'),
  }))) return
  await act(row.id, () => shareClient.removeFriend(row.id), tr('보낸 친구 요청을 취소했어요.'))
}
async function unfriend(row) {
  if (!(await tbConfirm({
    tone: 'destructive',
    title: tr('{name}님을 친구 목록에서 삭제할까요?', { name: row.friendName }),
    description: tr('친구 관계가 끊기고 되돌릴 수 없어요. 상대에게 알림은 가지 않아요. 다시 친구가 되려면 새로 요청하고 상대가 수락해야 해요.'),
    confirmLabel: tr('친구 삭제'),
  }))) return
  await act(row.id, () => shareClient.removeFriend(row.id), tr('{name}님을 친구 목록에서 삭제했어요.', { name: row.friendName }))
}
// 이용자 신고(IMP-101)
const reporting = ref(null)
function reportSent() {
  reporting.value = null
  error.value = ''
  notice.value = tr('신고했어요. 운영자가 확인하면 알림으로 결과를 알려 드려요.')
}
async function block(userId, name) {
  if (!(await tbConfirm({
    tone: 'destructive',
    title: tr('{name}님을 차단할까요?', { name }),
    description: tr('친구 관계가 끊기고, 내가 만든 모든 그룹에서 상대가 빠지며, 서로 초대할 수 없고 서로의 일정이 그룹 캘린더에서 보이지 않아요. 차단은 언제든 풀 수 있지만 끊긴 친구 관계와 그룹 멤버십은 돌아오지 않아요.'),
    confirmLabel: tr('차단하기'),
  }))) return
  if (await act('block', () => shareClient.block(userId), tr('{name}님을 차단했어요.', { name }))) showFinder.value = false
}
const unblock = (row) => act(row.userId, () => shareClient.unblock(row.userId), tr('{name}님의 차단을 풀었어요.', { name: row.nickname }))
function openFinder() {
  notice.value = ''
  error.value = ''
  showFinder.value = true
}
function closeFinder() {
  if (!finderBusy.value) showFinder.value = false
}
</script>

<template>
  <ShareSignIn v-if="!session.userId" />
  <template v-else>
    <div class="page-tools">
      <div class="tabs">
        <button type="button" :aria-pressed="tab === '친구'" @click="tab = '친구'">{{ tr('친구') }} {{ split.friends.length }}</button>
        <button type="button" :aria-pressed="tab === '요청'" @click="tab = '요청'">{{ tr('요청') }} {{ split.received.length + split.sent.length }}</button>
        <button type="button" :aria-pressed="tab === '차단'" @click="tab = '차단'">{{ tr('차단') }} {{ blocks.length }}</button>
      </div>
      <span></span>
      <PageActions><button type="button" class="primary" :disabled="!!busy" @click="openFinder">{{ tr('+ 친구 찾기') }}</button></PageActions>
    </div>
    <p v-if="notice && !showFinder" class="input-field-help share-message" data-state="success" role="status">{{ tr(notice) }}</p>
    <p v-if="error && status === 'ready' && !showFinder" class="input-field-help share-message" data-state="error" role="alert">{{ tr(error) }}</p>

    <section class="card">
      <p v-if="status === 'loading'" class="input-field-help" role="status">{{ tr('친구 목록을 불러오는 중이에요.') }}</p>
      <div v-else-if="status === 'error'" class="empty-state" role="status"><p>{{ tr('친구 목록을 불러오지 못했어요. 연결을 확인하고 다시 시도해 주세요.') }}</p><button type="button" class="button-secondary" @click="load">{{ tr('다시 시도') }}</button></div>

      <template v-else-if="tab === '요청'">
        <div class="event" v-for="r in split.received" :key="r.id">
          <span class="share-name"><b>{{ r.friendName }}</b><small>{{ tr('받은 요청') }}</small></span>
          <button type="button" class="button-secondary" :disabled="!!busy" @click="reject(r)">{{ tr('거절') }}</button>
          <button type="button" class="button-secondary" :disabled="!!busy" :aria-busy="busy === r.id ? 'true' : undefined" @click="accept(r)">{{ tr('수락') }}</button>
        </div>
        <div class="event" v-for="r in split.sent" :key="r.id">
          <span class="share-name"><b>{{ r.friendName }}</b><small>{{ tr('보낸 요청 · 상대가 수락하기를 기다려요') }}</small></span>
          <button type="button" class="button-secondary" :disabled="!!busy" @click="cancel(r)">{{ tr('요청 취소') }}</button>
        </div>
        <p v-if="!split.received.length && !split.sent.length" class="empty-state">{{ tr('주고받은 친구 요청이 없어요. \'+ 친구 찾기\'로 먼저 요청을 보내 보세요.') }}</p>
      </template>

      <template v-else-if="tab === '차단'">
        <div class="event" v-for="b in blocks" :key="b.userId">
          <span class="share-name"><b>{{ b.nickname || tr('이름 없음') }}</b><small>{{ tr('차단함') }}</small></span>
          <button type="button" class="button-secondary" :disabled="!!busy" @click="unblock(b)">{{ tr('차단 해제') }}</button>
        </div>
        <p v-if="!blocks.length" class="empty-state">{{ tr('차단한 사용자가 없어요. 친구 목록이나 친구 찾기에서 차단할 수 있어요.') }}</p>
      </template>

      <template v-else>
        <div class="event" v-for="f in split.friends" :key="f.id">
          <span class="share-name"><b>{{ f.friendName }}</b><small>{{ tr('친구') }}</small></span>
          <button type="button" class="button-secondary" :disabled="!!busy" @click="unfriend(f)">{{ tr('삭제') }}</button>
          <button type="button" class="button-secondary" :disabled="!!busy" @click="block(f.friendId, f.friendName)">{{ tr('차단') }}</button>
          <button type="button" class="button-text" :disabled="!!busy" @click="reporting = { id: f.friendId, name: f.friendName }">{{ tr('신고') }}</button>
        </div>
        <p v-if="!split.friends.length" class="empty-state">{{ tr('아직 친구가 없어요. \'+ 친구 찾기\'에서 이메일로 친구를 찾아 보세요.') }}</p>
      </template>
    </section>

    <TbModal v-if="showFinder" size="sm" :title="tr('친구 찾기')" :locked="finderBusy" @close="closeFinder">
      <PersonFinder v-slot="{ person }">
        <TbButton variant="secondary" :disabled="!!busy" @click="block(person.id, person.nickname)">{{ tr('차단') }}</TbButton>
        <TbButton variant="ghost" :disabled="!!busy" @click="showFinder = false; reporting = { id: person.id, name: person.nickname }">{{ tr('신고') }}</TbButton>
        <!-- 단추는 하나로 두고 글과 동작만 바꾼다 -->
        <TbButton v-for="action in [finderAction(person)]" key="relation" variant="secondary" :loading="action.loading" :disabled="action.done || (!!busy && !action.loading)" @click="focusRow($event); action.run()">{{ action.label }}</TbButton>
      </PersonFinder>
      <p v-if="notice" class="input-field-help" data-state="success" role="status">{{ tr(notice) }}</p>
      <p v-if="error" class="input-field-help" data-state="error" role="alert">{{ tr(error) }}</p>
      <template #footer>
        <TbButton variant="secondary" :disabled="finderBusy" @click="closeFinder">{{ tr('닫기') }}</TbButton>
      </template>
    </TbModal>
    <ReportModal v-if="reporting" :title="tr('{name}님 신고', { name: reporting.name })" :note="tr('이 사람의 계정과 신고 사유를 운영자에게 보내요. 상대에게는 누가 신고했는지 알리지 않아요. 바로 보이지 않게 하려면 차단도 함께 쓰세요.')" :submit="(reason) => shareClient.reportUser(reporting.id, reason)" @close="reporting = null" @sent="reportSent" />
  </template>
</template>

<style scoped>
.share-name { flex: 1; min-width: 0; }
.share-message { margin: 0 0 var(--space-lg); }
.event { flex-wrap: wrap; }
</style>
