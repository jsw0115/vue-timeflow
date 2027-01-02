<script setup>
// 커뮤니티 관리의 "선배" 탭. 대기 중인 선배 신고를 30일 가리기·숨김·경고·자격 해제·무시로 처리한다. 권한과 규칙은 서버가 확인한다.
// 신고자는 받지 않고, 익명 작성자는 "작성자 확인"을 누른 동안에만 이 화면에 둔다(서버가 감사 기록을 남긴다).
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { bodyLocale, tr } from '../../store/locale'
import { adminRequest, adminVerify } from '../../features/admin/admin.js'
import { adminErrorText } from '../../features/admin/adminClient.mjs'
import { session } from '../../features/auth/session.js'
import { formatDate } from '../../features/i18n/locale.mjs'
import { wordingChanged } from '../../features/admin/moderation.mjs'
import { createMentorReportClient, KINDS } from '../../features/mentor/mentorReportAdmin.mjs'
import { listFocus } from '../../composables/useOverlayFocus.js'
import { tbConfirm } from '../../design-system/components/tbConfirm.js'
import TbBadge from '../../design-system/components/TbBadge.vue'
import TbButton from '../../design-system/components/TbButton.vue'
import TbStateView from '../../design-system/components/TbStateView.vue'
import AdminSanctionDialog from './AdminSanctionDialog.vue'

const CONFIRMS = {
  HIDE: { title: '신고된 내용을 숨길까요?', description: '다른 사람에게 보이지 않게 되고, 글을 숨기면 거기에 달린 답변과 댓글도 안 보여요. 이 화면에서 되돌릴 수 없어요.', confirmLabel: '숨김' },
  REVOKE: { title: '작성자의 선배 자격을 해제할까요?', description: '신고된 내용을 숨기고 선배 자격과 대기 중인 신청을 없애요. 글을 숨기면 거기에 달린 답변과 댓글도 안 보여요. 되돌릴 수 없어요.', confirmLabel: '자격 해제' },
}
const client = createMentorReportClient({ request: adminRequest })
const owner = session.userId
let gone = false
onBeforeUnmount(() => { gone = true })
/** 화면을 떠났거나 계정이 바뀐 뒤의 늦은 응답·확인은 버린다. */
const stale = () => gone || session.userId !== owner

const data = ref({ items: [], total: 0, size: 20 })
const rows = computed(() => data.value.items)
const page = ref(0)
const pages = computed(() => Math.max(1, Math.ceil(data.value.total / data.value.size)))
const authors = ref({})
const status = ref('loading')
const loadError = ref('')
const listError = ref('')
const notice = ref('')
const busy = ref('')
const sanctioning = ref(null) // 제재할 사람 { userId, name }
let latest = 0
async function load(at = page.value) {
  const ticket = ++latest
  if (status.value !== 'ready') status.value = 'loading'
  try {
    const found = await client.list(at)
    if (stale() || ticket !== latest) return
    // 마지막 쪽을 다 처리했으면 앞쪽을 읽는다
    if (!found.items.length && at > 0) return await load(at - 1)
    data.value = found
    page.value = at
    status.value = 'ready'
  } catch (error) {
    if (stale() || ticket !== latest) return
    if (status.value === 'ready') listError.value = adminErrorText(error)
    else { loadError.value = adminErrorText(error); status.value = 'error' }
  }
}
onMounted(() => load())
/** 사용자가 다시 읽을 때는 지난 안내를 지운다. 처리 뒤의 load()는 결과 안내를 남긴다. */
function reload() {
  listError.value = notice.value = ''
  load()
}
// 코드를 다시 확인했으면 428 안내를 지운다
watch(() => adminVerify.done, (done) => { if (done) listError.value = '' })
const date = (value) => formatDate(value, bodyLocale.value, { year: 'numeric', month: 'long', day: 'numeric' })
const author = (row) => row.author ?? authors.value[row.id]
const canHideForNow = (row) => row.targetKind !== 'PROFILE' && !row.purged && Boolean(row.body) && !row.hiddenAt
const authorName = (row) => author(row).nickname || tr('계정 {id}', { id: author(row).userId.slice(0, 8) })
const needsCheck = (row) => row.anonymous && !row.authorChecked && !authors.value[row.id]
/** 같은 버튼이 행마다 있어, 화면의 글자를 앞에 두고 몇 번째 신고인지 덧붙인다. */
const named = (action, row, index) => tr('{action}: {n}번째 신고, {kind}, {reason}', { action: tr(action), n: index + 1, kind: tr(KINDS[row.targetKind]), reason: tr(row.reason) })
// 같은 버튼이 행마다 있다. 다른 행의 버튼에 두면 Enter를 거듭 눌러 다른 사람의 글을 처리하거나 작성자를 열게 되므로 행에 둔다
function rowFocus(row, at) {
  const next = rows.value.find((each) => each.id === row.id) ?? rows.value[Math.min(at, rows.value.length - 1)]
  return next ? `#mr-row-${next.id}` : '.mr-heading'
}

async function turn(step) {
  if (busy.value) return
  listError.value = notice.value = ''
  busy.value = 'page'
  const from = page.value
  await load(from + step)
  busy.value = ''
  await nextTick()
  if (!stale() && page.value !== from && rows.value.length) document.querySelector('#mr-row-' + rows.value[0].id)?.focus()
}

async function check(row) {
  if (busy.value) return
  const refocus = listFocus('.mr-check', '.mr-heading')
  const at = rows.value.indexOf(row)
  busy.value = 'author:' + row.id
  listError.value = notice.value = ''
  try {
    const found = await client.author(row.id)
    if (!stale()) authors.value = { ...authors.value, [row.id]: found }
  } catch (error) {
    if (stale()) return
    listError.value = adminErrorText(error)
    if (error.status === 409 || error.status === 404) await load()
  } finally { busy.value = '' }
  // 확인 버튼은 사라진다. 이어서 할 수 있는 그 행의 자격 해제로 옮긴다
  await nextTick()
  const kept = rows.value.find((each) => each.id === row.id)
  await refocus(kept && !needsCheck(kept) ? `#mr-revoke-${row.id}` : rowFocus(row, at))
}

async function handle(row, action) {
  if (busy.value) return
  const refocus = listFocus(`.mr-${action.toLowerCase()}`, '.mr-heading')
  const confirm = CONFIRMS[action]
  if (confirm && !(await tbConfirm({ tone: 'destructive', title: tr(confirm.title), description: tr(confirm.description), confirmLabel: tr(confirm.confirmLabel) }))) return
  if (stale() || busy.value) return
  const at = rows.value.indexOf(row)
  busy.value = action + ':' + row.id
  listError.value = notice.value = ''
  try {
    await client.handle(row.id, action)
    if (!stale()) notice.value = action === 'TEMP_HIDE' ? tr('30일 동안 가렸어요.') : tr('신고를 처리했어요.')
  } catch (error) {
    if (stale()) return
    listError.value = adminErrorText(error)
    // 다른 관리자가 뒤에 확인했으면 내 확인은 무효다. 이름을 버려 다시 확인할 수 있게 한다
    authors.value = {}
  }
  // 같은 대상의 다른 신고도 닫히므로 실패해도 다시 읽는다
  await load()
  busy.value = ''
  await nextTick()
  await refocus(rowFocus(row, at))
}
function sanctioned() {
  sanctioning.value = null
  listError.value = ''
  notice.value = tr('제재했어요. 대상에게 알림이 가요.')
}
</script>

<template>
  <h3 class="mr-heading" tabindex="-1">{{ tr('선배 신고') }}</h3>
  <TbStateView v-if="status === 'loading'" state="loading" :title="tr('선배 신고를 불러오는 중이에요')" />
  <TbStateView v-else-if="status === 'error'" state="error" :title="tr(loadError)" :action="{ label: tr('다시 시도'), onClick: () => load() }" />
  <template v-else>
    <div class="mr-tools">
      <TbBadge variant="status" :label="tr('처리 대기 {n}건', { n: data.total })" />
      <TbButton @click="reload">{{ tr('새로 불러오기') }}</TbButton>
    </div>
    <p v-if="notice" class="mr-note" role="status">{{ notice }}</p>
    <p v-if="listError" class="mr-error" role="alert">{{ tr(listError) }}</p>
    <TbStateView v-if="!rows.length" state="empty" :title="tr('처리할 선배 신고가 없어요')" :body="tr('팁·질문·답변·프로필이 신고되면 여기에 보여요.')" />
    <ul v-else class="mr-list" :aria-label="tr('선배 신고')">
      <li v-for="(row, index) in rows" :id="'mr-row-' + row.id" :key="row.id" class="card mr-item" tabindex="-1">
        <p class="mr-meta">{{ tr(KINDS[row.targetKind]) }} · {{ tr(row.reason) }} · {{ date(row.createdAt) }}</p>
        <template v-if="wordingChanged(row, row.title, row.body)">
          <p class="mr-meta">{{ tr('신고 시점') }}</p>
          <h4 v-if="row.reportedTitle">{{ row.reportedTitle }}</h4>
          <p class="mr-body">{{ row.reportedBody }}</p>
          <p class="mr-meta">{{ tr('지금 글') }}</p>
        </template>
        <h4 v-if="row.title">{{ row.title }}</h4>
        <p v-if="row.body" class="mr-body">{{ row.body }}</p>
        <p v-else class="mr-note">{{ row.reportedBody ? tr('지금은 지워진 글이에요.') : tr('내용이 지워져 볼 수 없어요') }}</p>
        <p class="mr-meta">
          <TbBadge v-if="row.anonymous" variant="status" :label="tr('익명')" />
          <span v-if="author(row)">{{ tr('작성자: {name}', { name: authorName(row) }) }}</span>
        </p>
        <p v-if="row.hiddenAt" class="mr-note">{{ tr('{date}부터 가렸어요. 30일이 지나면 다시 보여요.', { date: date(row.hiddenAt) }) }}</p>
        <p v-if="!row.purged && needsCheck(row)" class="mr-note">{{ tr('작성자를 확인한 뒤에 자격을 해제할 수 있어요. 확인한 기록은 감사 로그에 남아요.') }}</p>
        <div class="mr-actions">
          <TbButton v-if="!row.purged && row.anonymous && !authors[row.id]" class="mr-check" :aria-label="named('작성자 확인', row, index)" :loading="busy === 'author:' + row.id" :disabled="Boolean(busy)" @click="check(row)">{{ tr('작성자 확인') }}</TbButton>
          <TbButton v-if="canHideForNow(row)" class="mr-temp_hide" :aria-label="named('30일 가리기', row, index)" :loading="busy === 'TEMP_HIDE:' + row.id" :disabled="Boolean(busy)" @click="handle(row, 'TEMP_HIDE')">{{ tr('30일 가리기') }}</TbButton>
          <TbButton class="mr-hide" :aria-label="named('숨김', row, index)" :loading="busy === 'HIDE:' + row.id" :disabled="Boolean(busy)" @click="handle(row, 'HIDE')">{{ tr('숨김') }}</TbButton>
          <template v-if="!row.purged">
            <TbButton class="mr-warn" :aria-label="named('경고', row, index)" :loading="busy === 'WARN:' + row.id" :disabled="Boolean(busy)" @click="handle(row, 'WARN')">{{ tr('경고') }}</TbButton>
            <TbButton :id="'mr-revoke-' + row.id" class="mr-revoke" variant="destructive" :aria-label="named('자격 해제', row, index)" :loading="busy === 'REVOKE:' + row.id" :disabled="Boolean(busy) || needsCheck(row)" :disabled-reason="needsCheck(row) ? tr('작성자를 확인한 뒤에 자격을 해제할 수 있어요.') : undefined" @click="handle(row, 'REVOKE')">{{ tr('자격 해제') }}</TbButton>
          </template>
          <!-- 익명 작성자는 작성자 확인을 누른 뒤에만 있다 -->
          <TbButton v-if="!row.purged && author(row)" class="mr-sanction" :aria-label="named('작성자 제재', row, index)" :disabled="Boolean(busy)" @click="sanctioning = { userId: author(row).userId, name: authorName(row) }">{{ tr('작성자 제재') }}</TbButton>
          <TbButton class="mr-ignore" variant="ghost" :aria-label="named('무시', row, index)" :loading="busy === 'IGNORE:' + row.id" :disabled="Boolean(busy)" @click="handle(row, 'IGNORE')">{{ tr('무시') }}</TbButton>
        </div>
      </li>
    </ul>
    <div v-if="pages > 1" class="mr-pages">
      <TbButton :disabled="page === 0 || Boolean(busy)" @click="turn(-1)">{{ tr('이전 쪽') }}</TbButton>
      <span role="status">{{ page + 1 }} / {{ pages }}</span>
      <TbButton :disabled="page + 1 >= pages || Boolean(busy)" @click="turn(1)">{{ tr('다음 쪽') }}</TbButton>
    </div>
  </template>
  <AdminSanctionDialog v-if="sanctioning" :target="sanctioning" @close="sanctioning = null" @done="sanctioned" />
</template>

<style scoped>
.mr-tools { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: var(--sp-8); margin-bottom: var(--sp-8); }
.mr-list { display: grid; gap: var(--sp-12); list-style: none; margin: 0; padding: 0; }
.mr-item { display: grid; gap: var(--sp-8); min-width: 0; overflow-wrap: anywhere; }
.mr-body { white-space: pre-wrap; }
.mr-meta { display: flex; flex-wrap: wrap; gap: var(--sp-8); align-items: center; color: var(--c-muted); }
.mr-note { color: var(--c-muted); }
.mr-error { color: var(--c-danger); }
.mr-pages { display: flex; gap: var(--sp-12); align-items: center; justify-content: center; margin-top: var(--sp-12); }
.mr-actions { display: flex; flex-wrap: wrap; gap: var(--sp-8); }
</style>
