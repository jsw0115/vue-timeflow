<script setup>
// 선배 심사(/admin/mentor-review). 대기 신청을 증빙과 함께 보고 승인·반려하며, 선배 자격을 해제한다. 권한과 규칙은 서버가 확인한다.
// 증빙은 개인 정보 문서라 화면에 띄우지 않고 파일로만 내려받는다. 앱에서는 임시 내보내기 캐시에 파일이 남을 수 있다(saveBlob.mjs). 계정이 바뀌면 관리자 셸이 이 화면을 새로 만든다.
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { bodyLocale, tr } from '../../store/locale'
import { adminRequest, adminVerify } from '../../features/admin/admin.js'
import { adminErrorText } from '../../features/admin/adminClient.mjs'
import { authorizedFetch, session } from '../../features/auth/session.js'
import { formatBytes } from '../../features/attachments/attachmentClient.mjs'
import { SAVE_FAILED, saveBlob, savedText } from '../../features/attachments/saveBlob.mjs'
import { formatDate } from '../../features/i18n/locale.mjs'
import { createMentorReviewClient } from '../../features/mentor/mentorReviewClient.mjs'
import { listFocus } from '../../composables/useOverlayFocus.js'
import { tbConfirm } from '../../design-system/components/tbConfirm.js'
import TbBadge from '../../design-system/components/TbBadge.vue'
import TbButton from '../../design-system/components/TbButton.vue'
import TbField from '../../design-system/components/TbField.vue'
import TbModal from '../../design-system/components/TbModal.vue'
import TbStateView from '../../design-system/components/TbStateView.vue'

const client = createMentorReviewClient({ request: adminRequest, fetcher: authorizedFetch })
const owner = session.userId
let gone = false
onBeforeUnmount(() => { gone = true })
/** 화면을 떠났거나 계정이 바뀐 뒤의 늦은 응답·확인은 버린다. */
const stale = () => gone || session.userId !== owner

const applications = ref([])
const mentors = ref([])
const status = ref('loading')
const loadError = ref('')
const listError = ref('')
const notice = ref('')
const tab = ref('pending')
const busy = ref('')
let reading = 0

/** 이미 보이는 목록은 다시 읽는 동안에도, 읽지 못해도 그대로 둔다. 새 목록을 받았으면 true다. */
async function load() {
  const mine = ++reading
  if (status.value !== 'ready') status.value = 'loading'
  try {
    const [pending, held] = await Promise.all([client.applications(), client.mentors()])
    if (mine !== reading || stale()) return
    applications.value = pending
    mentors.value = held
    status.value = 'ready'
    return true
  } catch (error) {
    if (mine !== reading || stale()) return
    if (status.value === 'ready') listError.value = adminErrorText(error)
    else {
      loadError.value = adminErrorText(error)
      status.value = 'error'
    }
  }
}
function refresh() {
  notice.value = listError.value = ''
  return load()
}
onMounted(load)

const who = (row) => row.nickname || tr('계정 {id}', { id: String(row.userId).slice(0, 8) })
const date = (value) => formatDate(value, bodyLocale.value, { year: 'numeric', month: 'long', day: 'numeric' })
const expired = (row) => Date.parse(row.expiresAt) <= Date.now()

/**
 * 결정·해제를 보낸다. 성공했거나 서버 상태가 달라졌을 수 있으면(404·409·5xx·응답 없음) 두 목록을 다시 읽는다.
 * failure는 실패 안내(성공이면 빈 글), unknown은 처리됐는지 모르는 것, read는 새 목록을 받은 것이다.
 */
async function send(key, task) {
  busy.value = key
  notice.value = listError.value = ''
  let failure = '', unknown = false, conflict = false
  try { await task() } catch (error) {
    unknown = !(error.status < 500)
    conflict = error.message === '요청이 현재 상태와 충돌합니다.'
    failure = conflict ? '다른 관리자가 먼저 처리했거나 내용이 바뀌었어요. 목록을 새로 불러왔어요.' : adminErrorText(error)
    if (!unknown && error.status !== 404 && error.status !== 409) {
      busy.value = ''
      return { failure }
    }
  }
  const read = !stale() && await load()
  // 읽지 못했으면 새로 불러왔다고 하지 않고 읽기 실패를 알린다
  if (conflict && !read) failure = listError.value || failure
  busy.value = ''
  return { failure, unknown, read }
}
/** 응답을 못 받았어도 새 목록에 없으면 다시 보낼 일이 아니다. 누가 처리했는지는 몰라 gone 문구를 따로 받는다. */
function report({ failure, unknown, read }, done, remains, gone = '응답을 받지 못했지만 새로 읽은 목록에서는 이미 처리됐어요.') {
  if (!failure) notice.value = tr(done)
  else if (unknown && read && !remains) notice.value = tr(gone)
  else listError.value = failure
}
const waiting = (id) => applications.value.find((row) => row.id === id)
const drop = (id) => { applications.value = applications.value.filter((row) => row.id !== id) }

async function approve(row) {
  if (busy.value) return
  const refocus = listFocus('.review-approve', '.review-heading')
  const agreed = await tbConfirm({
    title: tr('{name}님의 선배 신청을 승인할까요?', { name: who(row) }),
    description: tr('올린 증빙 파일은 바로 지워지고 되돌릴 수 없어요. 선배 인증은 1년 동안 유효해요.'),
    confirmLabel: tr('승인하기'),
  })
  if (!agreed || stale() || busy.value) return
  const result = await send('approve:' + row.id, async () => {
    await client.decide(row.id, { action: 'APPROVE', version: row.version })
    drop(row.id)
  })
  if (stale()) return
  report(result, '선배 신청을 승인했어요.', waiting(row.id))
  await refocus()
}

const rejecting = ref(null) // { row, reason, tried, error }
let rejectFocus = async () => {}
function openReject(row) {
  if (busy.value) return
  rejectFocus = listFocus('.review-reject', '.review-heading')
  rejecting.value = { row, reason: '', tried: false, error: '' }
}
function closeReject() {
  if (!busy.value) rejecting.value = null
}
async function reject() {
  const draft = rejecting.value
  if (!draft || busy.value) return
  draft.error = ''
  draft.tried = true
  if (!draft.reason.trim()) return
  const { row, reason } = draft
  const result = await send('reject:' + row.id, async () => {
    await client.decide(row.id, { action: 'REJECT', reason, version: row.version })
    drop(row.id)
  })
  if (stale()) return
  // 신청이 남아 있으면 사유를 고쳐 다시 보낼 수 있게 창을 둔다
  const still = waiting(row.id)
  if (result.failure && still) {
    draft.row = still // 다시 읽은 버전으로 보낸다
    draft.error = result.failure
    return
  }
  rejecting.value = null
  report(result, '선배 신청을 반려했어요.', still)
  await nextTick()
  await rejectFocus()
}

async function revoke(row) {
  if (busy.value) return
  const refocus = listFocus('.review-revoke', '.review-heading')
  const agreed = await tbConfirm({
    tone: 'destructive',
    title: tr('{name}님의 선배 자격을 해제할까요?', { name: who(row) }),
    description: tr('대기 중인 새 신청도 취소되고 증빙은 지워져요. 다시 선배가 되려면 새로 신청해 심사를 받아야 해요.'),
    confirmLabel: tr('자격 해제'),
  })
  if (!agreed || stale() || busy.value) return
  const result = await send('revoke:' + row.userId, async () => {
    await client.revoke(row.userId)
    mentors.value = mentors.value.filter((other) => other.userId !== row.userId)
  })
  if (stale()) return
  const done = '선배 자격을 해제했어요.'
  report(result, done, mentors.value.some((other) => other.userId === row.userId), done)
  await refocus()
}

// 받을 때마다 감사 기록이 남는다. 한 번에 하나만 받고, 받은 파일은 저장에만 넘긴다
const downloading = ref('')
async function download(row, file) {
  if (downloading.value) return
  downloading.value = file.id
  notice.value = listError.value = ''
  try {
    const blob = await client.evidence(row.id, file.id)
    if (stale()) return
    try { notice.value = savedText(await saveBlob(blob, file.name), tr('‘{name}’을(를) 내려받았어요.', { name: file.name })) } catch { listError.value = SAVE_FAILED }
  } catch (error) {
    if (stale()) return
    if (error.status === 428) adminVerify.open = true
    // 심사가 끝났거나 정리된 증빙이다
    if (error.status === 404) await load()
    listError.value = adminErrorText(error)
  } finally { downloading.value = '' }
}
// 코드를 다시 확인했으면 428 안내를 지운다
watch(() => adminVerify.done, (done) => {
  if (!done) return
  listError.value = ''
  if (rejecting.value) rejecting.value.error = ''
})
</script>

<template>
  <div class="admin-page-head">
    <div><h2 class="review-heading" tabindex="-1">{{ tr('선배 심사') }}</h2><p>{{ tr('선배 인증 신청의 증빙을 확인해 승인하거나 반려해요') }}</p></div>
    <TbBadge v-if="status === 'ready'" variant="status" :label="tr('심사 대기 {n}건', { n: applications.length })" />
  </div>

  <TbStateView v-if="status === 'loading'" state="loading" :title="tr('선배 인증 신청을 불러오는 중이에요')" />
  <TbStateView v-else-if="status === 'error'" state="error" :title="tr(loadError)" :action="{ label: tr('다시 시도'), onClick: load }" />
  <template v-else>
    <div class="review-tools">
      <div class="filter" role="group" :aria-label="tr('심사 목록 고르기')">
        <button type="button" :class="{ selected: tab === 'pending' }" :aria-pressed="tab === 'pending'" @click="tab = 'pending'">{{ tr('대기 신청') }} {{ applications.length }}</button>
        <button type="button" :class="{ selected: tab === 'mentors' }" :aria-pressed="tab === 'mentors'" @click="tab = 'mentors'">{{ tr('선배 목록') }} {{ mentors.length }}</button>
      </div>
      <TbButton @click="refresh">{{ tr('새로 불러오기') }}</TbButton>
    </div>
    <p v-if="notice" class="review-notice" role="status">{{ notice }}</p>
    <p v-if="listError" class="review-error" role="alert">{{ tr(listError) }}</p>

    <template v-if="tab === 'pending'">
      <p class="review-note">{{ tr('내려받은 파일은 결정한 뒤 기기에서 지워요.') }}</p>
      <TbStateView v-if="!applications.length" state="empty" :title="tr('심사할 신청이 없어요')" :body="tr('새 신청이 들어오면 여기에 보여요.')" />
      <ul v-else class="review-list" :aria-label="tr('대기 신청')">
        <li v-for="row in applications" :key="row.id" class="card review-item">
          <h3>{{ who(row) }}</h3>
          <dl class="review-facts">
            <div><dt>{{ tr('회사') }}</dt><dd>{{ row.company }}</dd></div>
            <div><dt>{{ tr('직무') }}</dt><dd>{{ tr(row.jobGroup) }}</dd></div>
            <div><dt>{{ tr('경력 연차') }}</dt><dd>{{ tr(row.yearsBand) }}</dd></div>
            <div><dt>{{ tr('신청일') }}</dt><dd>{{ date(row.createdAt) }}</dd></div>
            <div><dt>{{ tr('이전 해제') }}</dt><dd><TbBadge v-if="row.revokedBefore" variant="status" tone="warning" :label="tr('{n}회', { n: row.revokedBefore })" /><template v-else>{{ tr('없음') }}</template></dd></div>
          </dl>
          <ul class="review-files" :aria-label="tr('증빙 파일')">
            <li v-for="file in row.files" :key="file.id">
              <span>{{ file.name }} · {{ formatBytes(file.sizeBytes) }}</span>
              <TbButton variant="ghost" :loading="downloading === file.id" :aria-label="tr('{name}님의 증빙 {file} 내려받기', { name: who(row), file: file.name })" @click="download(row, file)">{{ tr('내려받기') }}</TbButton>
            </li>
          </ul>
          <div class="review-actions">
            <TbButton class="review-approve" :loading="busy === 'approve:' + row.id" :disabled="Boolean(busy)" :aria-label="tr('{name}님의 신청 승인하기', { name: who(row) })" @click="approve(row)">{{ tr('승인하기') }}</TbButton>
            <TbButton class="review-reject" variant="ghost" :disabled="Boolean(busy)" :aria-label="tr('{name}님의 신청 반려하기', { name: who(row) })" @click="openReject(row)">{{ tr('반려하기') }}</TbButton>
          </div>
        </li>
      </ul>
    </template>
    <template v-else>
      <TbStateView v-if="!mentors.length" state="empty" :title="tr('인증받은 선배가 없어요')" :body="tr('신청을 승인하면 여기에 보여요.')" />
      <ul v-else class="review-list" :aria-label="tr('선배 목록')">
        <li v-for="row in mentors" :key="row.userId" class="card review-item">
          <h3>{{ who(row) }}</h3>
          <TbBadge v-if="row.withdrawing" variant="status" :label="tr('탈퇴 신청 중')" />
          <dl class="review-facts">
            <div><dt>{{ tr('회사') }}</dt><dd>{{ row.company }}</dd></div>
            <div><dt>{{ tr('인증 만료일') }}</dt><dd>{{ date(row.expiresAt) }} <TbBadge v-if="expired(row)" variant="status" :label="tr('만료됨')" /></dd></div>
            <div><dt>{{ tr('신고 수') }}</dt><dd>{{ tr('{n}건', { n: row.reportCount }) }}</dd></div>
          </dl>
          <div class="review-actions">
            <TbButton class="review-revoke" :loading="busy === 'revoke:' + row.userId" :disabled="Boolean(busy)" :aria-label="tr('{name}님의 선배 자격 해제', { name: who(row) })" @click="revoke(row)">{{ tr('자격 해제') }}</TbButton>
          </div>
        </li>
      </ul>
    </template>
  </template>

  <TbModal v-if="rejecting" size="sm" :title="tr('{name}님의 신청을 반려할까요?', { name: who(rejecting.row) })" :locked="Boolean(busy)" :dirty="!busy && Boolean(rejecting.reason.trim())" @close="closeReject">
    <p class="review-note">{{ tr('올린 증빙 파일은 지워지고 되돌릴 수 없어요. 사유는 신청자에게 보여요.') }}</p>
    <form novalidate @submit.prevent="reject">
      <TbField v-slot="{ id, describedby, invalid }" :label="tr('반려 사유')" :help="tr('한 줄로 500자까지 써 주세요.')" :error="rejecting.tried && !rejecting.reason.trim() ? tr('반려 사유를 써 주세요.') : ''" required>
        <input :id="id" v-model="rejecting.reason" class="review-reason" type="text" maxlength="500" data-initial-focus :aria-describedby="describedby" :aria-invalid="invalid ? 'true' : undefined" />
      </TbField>
    </form>
    <p v-if="rejecting.error" class="review-error" role="alert">{{ tr(rejecting.error) }}</p>
    <template #footer>
      <TbButton :disabled="Boolean(busy)" @click="closeReject">{{ tr('취소') }}</TbButton>
      <TbButton variant="destructive" :loading="Boolean(busy)" @click="reject">{{ tr('반려하기') }}</TbButton>
    </template>
  </TbModal>
</template>

<style scoped>
.review-tools { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--sp-8); margin-bottom: var(--sp-16); }
.review-notice, .review-error { margin: 0 0 var(--sp-12); overflow-wrap: anywhere; }
.review-error { color: var(--c-danger); font-weight: var(--t-body-strong-weight); }
.review-list, .review-files { display: grid; gap: var(--sp-12); margin: 0; padding: 0; list-style: none; }
.review-item { display: grid; gap: var(--sp-12); min-width: 0; }
.review-item h3 { margin: 0; overflow-wrap: anywhere; font-size: var(--t-title-3-size); line-height: var(--t-title-3-line); font-weight: var(--t-title-3-weight); }
.review-facts { display: grid; gap: var(--sp-4); margin: 0; }
.review-facts > div { display: flex; flex-wrap: wrap; gap: var(--sp-8); }
.review-facts dt { color: var(--c-muted); }
.review-facts dd { min-width: 0; margin: 0; overflow-wrap: anywhere; }
.review-files { gap: var(--sp-8); }
.review-files li { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--sp-8); padding-top: var(--sp-8); border-top: 1px solid var(--c-line); }
.review-files span { min-width: 0; overflow-wrap: anywhere; }
.review-actions { display: flex; flex-wrap: wrap; gap: var(--sp-8); }
.review-note { margin: 0 0 var(--sp-16); }
.review-reason { width: 100%; }
</style>
