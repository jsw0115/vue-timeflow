<script setup>
// 신고 처리. 회원이 신고한 글·댓글은 신고 시점과 지금 내용을 보고 가리기·삭제·문제없음으로, 채팅 메시지와 이용자는 조치함·문제없음으로 처리한다(PR-10 UF-117 7-7, IMP-101).
// 신고된 사람의 커뮤니티 이용은 행이나 제재 탭에서 제한한다. 처리는 한 번만 할 수 있고 서버가 감사 로그를 남긴다. 처리하면 서버가 신고한 사람과 글쓴이에게 알린다.
import { tr } from '../../store/locale'
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { listFocus } from '../../composables/useOverlayFocus.js'
import { tbConfirm } from '../../design-system/components/tbConfirm.js'
import TbTabs from '../../design-system/components/TbTabs.vue'
import AdminMentorReports from './AdminMentorReports.vue'
import AdminSanctionDialog from './AdminSanctionDialog.vue'
import AdminSanctions from './AdminSanctions.vue'
import { adminClient, adminRequest } from '../../features/admin/admin.js'
import { adminErrorText } from '../../features/admin/adminClient.mjs'
import { createModerationClient, decisionLabel, isChatReport, isPending, isPostReport, isUserReport, reportedUser, wordingChanged } from '../../features/admin/moderation.mjs'

const client = createModerationClient({ request: adminRequest })
const filter = ref('pending')
const tab = ref('community')
const page = ref(0)
const data = ref({ items: [], total: 0, size: 20 })
const pendingCount = ref(0)
const names = ref(new Map())
const status = ref('loading')
const loadError = ref('')
const listMessage = ref('')
const busy = ref('')
const sanctioning = ref(null) // 제재할 사람 { userId, name }
const notice = ref('')
const pages = computed(() => Math.max(1, Math.ceil(data.value.total / data.value.size)))

let latest = 0
async function load(at = page.value) {
  const ticket = ++latest, state = filter.value
  if (status.value !== 'ready') status.value = 'loading'
  try {
    const found = await client.list(state, at)
    if (ticket !== latest) return
    // 마지막 쪽을 다 처리했으면 앞쪽을 읽는다
    if (!found.items.length && at > 0) return await load(at - 1)
    data.value = found
    page.value = at
    if (state === 'pending') pendingCount.value = found.total
    status.value = 'ready'
  } catch (error) {
    if (ticket !== latest) return
    if (status.value === 'ready') listMessage.value = adminErrorText(error)
    else { loadError.value = adminErrorText(error); status.value = 'error' }
  }
}
async function loadNames() {
  try {
    const users = await adminClient.allUsers()
    names.value = new Map((users?.items ?? []).map((user) => [user.id, user.nickname || user.email || user.id]))
  } catch { names.value = new Map() }
}
async function refresh() {
  listMessage.value = notice.value = ''
  await load()
  if (status.value !== 'ready') return
  // 처리함을 보는 동안 들어온 신고도 센다
  if (filter.value === 'done') await client.list('pending').then(({ total }) => { pendingCount.value = total }, () => {})
  await loadNames()
}
onMounted(refresh)
watch(filter, () => { listMessage.value = notice.value = ''; status.value = 'loading'; load(0) })
const who = (id) => names.value.get(id) ?? tr('계정 {id}', { id: String(id ?? '').slice(0, 8) })

const text = (title, body) => [title, body].filter(Boolean).join('\n')

// 같은 버튼이 행마다 있다. 다른 행의 버튼에 두면 Enter를 거듭 눌러 다른 글을 처리하게 되므로 행에 둔다
const rowId = (report) => `mod-row-${report.ownerId}-${report.id}`
function rowFocus(report, at) {
  const items = data.value.items
  const next = items.find((each) => rowId(each) === rowId(report)) ?? items[Math.min(at, items.length - 1)]
  return next ? '#' + rowId(next) : '.mod-heading'
}
async function turn(step) {
  if (busy.value) return
  listMessage.value = notice.value = ''
  busy.value = 'page'
  const from = page.value
  await load(from + step)
  busy.value = ''
  await nextTick()
  if (page.value !== from && data.value.items.length) document.querySelector('#' + rowId(data.value.items[0]))?.focus()
}

const ALREADY_HIDDEN = '이미 30일 동안 가렸어요. 삭제하거나 문제없음으로 마쳐 주세요.'
async function decide(report, action) {
  if (busy.value) return
  const refocus = listFocus('.review', '.mod-heading')
  if (action === 'REMOVE' && !(await tbConfirm({
    tone: 'destructive',
    title: tr('신고된 글을 삭제할까요?'),
    description: tr('글 내용이 사라지고 되돌릴 수 없어요.'),
    confirmLabel: tr('글 삭제'),
  }))) return
  if (busy.value) return
  listMessage.value = notice.value = ''
  busy.value = report.id
  const at = data.value.items.indexOf(report)
  let changed = true
  try { await client.decide(report, action) } catch (error) {
    changed = error?.status === 409
    listMessage.value = changed && error.message !== ALREADY_HIDDEN ? '다른 관리자가 먼저 처리했거나 내용이 바뀌었어요. 목록을 새로 불러왔어요.' : adminErrorText(error)
  }
  if (changed) await load()
  busy.value = ''
  await refocus(rowFocus(report, at))
}
function sanctioned() {
  sanctioning.value = null
  listMessage.value = ''
  notice.value = '제재했어요. 대상에게 알림이 가요.'
}
</script>

<template>
  <div class="admin-page-head">
    <div><h2 class="mod-heading" tabindex="-1">{{ tr('신고 처리') }}</h2><p>{{ tr('회원이 신고한 글, 댓글, 채팅 메시지, 이용자를 확인하고 처리해요. 처리는 한 번만 할 수 있어요') }}</p></div>
    <span v-if="status === 'ready' && tab === 'community'" class="badge" :class="pendingCount ? 'warn' : 'ok'">{{ tr('처리 대기 {n}건', { n: pendingCount }) }}</span>
  </div>

  <TbTabs v-model="tab" :label="tr('신고 종류')" :tabs="[{ id: 'community', label: tr('커뮤니티') }, { id: 'mentor', label: tr('선배') }, { id: 'sanctions', label: tr('제재') }]">
  <template #panel-community>
  <div class="page-tools">
    <div class="filter" role="group" :aria-label="tr('처리 상태 거르기')">
      <button type="button" :class="{ selected: filter === 'pending' }" :aria-pressed="filter === 'pending'" :disabled="Boolean(busy)" @click="filter = 'pending'">{{ tr('처리 대기') }}</button>
      <button type="button" :class="{ selected: filter === 'done' }" :aria-pressed="filter === 'done'" :disabled="Boolean(busy)" @click="filter = 'done'">{{ tr('처리함') }}</button>
    </div>
    <button type="button" class="button-secondary" @click="refresh">{{ tr('새로 불러오기') }}</button>
  </div>
  <p v-if="listMessage" class="input-field-help" data-state="error" role="alert">{{ tr(listMessage) }}</p>
  <p v-if="notice" class="input-field-help" role="status">{{ tr(notice) }}</p>

  <p v-if="status === 'loading'" class="input-field-help" role="status">{{ tr('신고를 불러오는 중이에요.') }}</p>
  <div v-else-if="status === 'error'" class="empty-state" role="status"><p>{{ tr(loadError) }}</p><button type="button" class="button-secondary" @click="refresh">{{ tr('다시 시도') }}</button></div>
  <template v-else>
    <section class="card list">
      <div class="list-head mod-row"><span>{{ tr('신고된 글') }}</span><span>{{ tr('커뮤니티') }}</span><span>{{ tr('사유 · 신고자') }}</span><span>{{ tr('접수') }}</span><span>{{ tr('처리') }}</span></div>
      <div v-for="report in data.items" :id="rowId(report)" :key="rowId(report)" class="row mod-row mod-item" tabindex="-1">
        <span class="mod-body">
          <em v-if="isUserReport(report)">{{ tr('이용자를 신고했어요') }}</em>
          <template v-else-if="isChatReport(report)"><template v-if="report.messageBody">{{ report.messageBody }}</template><em v-else>{{ tr('보낸 사람이 탈퇴해 내용을 지웠어요') }}</em></template>
          <template v-else>
            <template v-if="wordingChanged(report, report.postTitle, report.postBody)"><small>{{ tr('신고 시점') }}</small>{{ text(report.reportedTitle, report.reportedBody) }}<small>{{ tr('지금 글') }}</small></template>
            <template v-if="report.postBody !== null && report.postBody !== undefined">{{ text(report.postTitle, report.postBody) }}</template>
            <em v-else>{{ report.reportedBody ? tr('지금은 지워진 글이에요.') : tr('글이 삭제되어 내용을 볼 수 없어요') }}</em>
          </template>
          <small v-if="reportedUser(report)">{{ tr('신고된 사람: {name}', { name: who(reportedUser(report)) }) }}</small>
          <small v-if="report.hiddenAt && isPending(report)">{{ tr('{date}부터 가렸어요. 30일이 지나면 다시 보여요.', { date: String(report.hiddenAt).slice(0, 10) }) }}</small>
        </span>
        <span>{{ isUserReport(report) ? tr('이용자') : isChatReport(report) ? tr('채팅') : (report.communityTitle || tr('삭제된 커뮤니티')) + (report.commentId ? ' · ' + tr('댓글') : '') }}</span>
        <span class="mod-reason">{{ report.reason }}<small>{{ who(report.ownerId) }}</small></span>
        <span class="figure">{{ String(report.createdAt ?? '').slice(0, 10) }}</span>
        <span class="mod-actions">
          <template v-if="isPending(report)">
            <button v-if="!isPostReport(report)" type="button" class="review" :disabled="Boolean(busy)" :aria-label="tr('조치함으로 처리: {reason}', { reason: report.reason })" @click="decide(report, 'RESOLVE')">{{ tr('조치함') }}</button>
            <template v-else>
              <button type="button" class="review" :disabled="Boolean(busy) || report.postBody === null" :aria-label="tr('신고된 글 삭제: {reason}', { reason: report.reason })" @click="decide(report, 'REMOVE')">{{ tr('글 삭제') }}</button>
              <button v-if="!report.hiddenAt" type="button" class="review" :disabled="Boolean(busy) || report.postBody === null" :aria-label="tr('신고된 글 가리기: {reason}', { reason: report.reason })" @click="decide(report, 'HIDE')">{{ tr('가리기') }}</button>
            </template>
            <button type="button" class="review" :disabled="Boolean(busy)" :aria-label="tr('문제없음으로 처리: {reason}', { reason: report.reason })" @click="decide(report, 'IGNORE')">{{ tr('문제없음') }}</button>
          </template>
          <span v-else class="tag">{{ tr(decisionLabel(report)) }}</span>
          <button v-if="reportedUser(report)" type="button" class="review" :disabled="Boolean(busy)" :aria-label="tr(isPostReport(report) ? '{name}님, 작성자 제재' : '{name}님 제재하기', { name: who(reportedUser(report)) })" @click="sanctioning = { userId: reportedUser(report), name: who(reportedUser(report)) }">{{ isPostReport(report) ? tr('작성자 제재') : tr('제재하기') }}</button>
        </span>
      </div>
      <p v-if="!data.items.length" class="empty-state" role="status">{{ filter === 'pending' ? tr('처리할 신고가 없어요. 회원이 글, 댓글, 채팅 메시지, 이용자를 신고하면 여기에 보여요.') : tr('아직 처리한 신고가 없어요. 처리 대기에서 신고를 처리해 보세요.') }}</p>
    </section>
    <div v-if="pages > 1" class="mod-pages">
      <button type="button" class="button-secondary" :disabled="page === 0 || Boolean(busy)" @click="turn(-1)">{{ tr('이전 쪽') }}</button>
      <span role="status">{{ page + 1 }} / {{ pages }}</span>
      <button type="button" class="button-secondary" :disabled="page + 1 >= pages || Boolean(busy)" @click="turn(1)">{{ tr('다음 쪽') }}</button>
    </div>
    <p class="form-note mod-foot">{{ tr('글을 지우거나 가리면 쓴 사람에게, 처리를 마치면 신고한 사람에게 알림이 가요. 권리 침해인지 판단하기 어려우면 먼저 가려 두세요. 30일 안에 삭제나 문제없음으로 마쳐야 해요.') }} {{ tr('채팅 메시지는 지울 수 없어요. 필요하면 사용자 관리에서 보낸 계정을 정지한 뒤 조치함을 누르세요.') }}</p>
  </template>
  </template>
  <template #panel-mentor><AdminMentorReports /></template>
  <template #panel-sanctions><AdminSanctions /></template>
  </TbTabs>
  <AdminSanctionDialog v-if="sanctioning" :target="sanctioning" @close="sanctioning = null" @done="sanctioned" />
</template>

<style scoped>
.mod-row { grid-template-columns: minmax(0, 2.2fr) minmax(0, 1fr) minmax(0, 1.4fr) minmax(0, .8fr) minmax(0, 1.4fr); }
.mod-body { white-space: pre-wrap; overflow-wrap: anywhere; }
.mod-body small { display: block; margin-top: var(--space-xs); color: var(--color-muted); }
.mod-actions .review { margin: 0; }
.mod-body em { color: var(--color-muted); font-style: normal; }
.mod-reason { display: grid; gap: var(--space-xs); overflow-wrap: anywhere; }
.mod-reason small { color: var(--color-muted); }
.mod-actions { display: flex; flex-wrap: wrap; gap: var(--space-xs); align-items: center; }
.mod-pages { display: flex; gap: var(--space-sm); align-items: center; justify-content: center; margin-top: var(--space-sm); }
.mod-foot { margin-top: var(--space-sm); }
</style>
