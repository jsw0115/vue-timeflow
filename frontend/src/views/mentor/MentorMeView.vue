<script setup>
// 선배 인증 신청·상태·취소와 본인 프로필(/mentors/me). 자격과 규칙은 서버가 정하고, 증빙과 입력값은 이 화면에만 두었다가 계정이 바뀌면 비운다.
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'
import { apiRequest } from '../../features/auth/apiRequest.js'
import { session } from '../../features/auth/session.js'
import { useRestriction } from '../../features/community/restriction.mjs'
import { ACCEPT } from '../../features/career/portfolioAttachments.mjs'
import { formatBytes } from '../../features/attachments/attachmentClient.mjs'
import { COMPANY_SIZES, EMPLOYMENTS, JOB_GROUPS, PROFILE_STATUSES, TOPICS, YEARS_BANDS, createMentorClient, evidenceProblem, mentorErrorText } from '../../features/mentor/mentorClient.mjs'
import { formatDate } from '../../features/i18n/locale.mjs'
import { withdrawal } from '../../features/account/withdrawal.mjs'
import { dayBoundary } from '../../features/records/dayBoundary.mjs'
import { mayLeave, useKeptDraft } from '../../features/records/useKeptDraft.mjs'
import { bodyLocale, tr } from '../../store/locale'
import { tbConfirm } from '../../design-system/components/tbConfirm.js'
import TbBadge from '../../design-system/components/TbBadge.vue'
import TbButton from '../../design-system/components/TbButton.vue'
import TbField from '../../design-system/components/TbField.vue'
import TbPageHeader from '../../design-system/components/TbPageHeader.vue'
import TbStateView from '../../design-system/components/TbStateView.vue'
import RestrictionBanner from '../../components/community/RestrictionBanner.vue'
import KeptNotice from '../../components/KeptNotice.vue'

const client = createMentorClient({ request: apiRequest })
const { restricted, blocked } = useRestriction()
let turn = 0 // 계정이 바뀔 때마다 올려 앞 계정의 늦은 응답을 버린다

const me = ref(null)
const loadFailed = ref(false)
const notice = ref('') // 신청·취소 실패 안내. 신청 폼이 열려 있으면 제출 단추 위, 아니면 상태 영역에 보인다
const cancelling = ref(false)
const statusHead = ref(null)
const applyHead = ref(null)
const profileHead = ref(null)

const blankForm = () => ({ company: '', jobGroup: '', yearsBand: '', consent: false, files: [] })
const form = reactive(blankForm())
const formEl = ref(null)
const fileKey = ref(0) // 파일 입력은 값을 코드로 비울 수 없어 새로 만든다
const reapply = ref(false)
const tried = ref(false)
const sending = ref(false)

const draft = ref(null)
const saved = ref('') // 서버에 있는 값. draft와 다르면 저장하지 않은 변경이 있다
const profileFailed = ref(false)
const saving = ref(false)
const conflict = ref(false)
const profileNotice = ref('')
const profileDone = ref(false)

const member = computed(() => ['verified', 'expired'].includes(me.value?.state))
// 탈퇴 유예 중에는 인증을 바꿀 수 없다
const leaving = computed(() => !!withdrawal.closesAt)
const formOpen = computed(() => !!me.value && !me.value.pending && (!member.value || reapply.value))
const problems = computed(() => ({
  company: form.company.trim() ? '' : '회사 이름은 1~80자로 써 주세요.',
  jobGroup: form.jobGroup ? '' : '직무를 골라 주세요.',
  yearsBand: form.yearsBand ? '' : '연차를 골라 주세요.',
  files: evidenceProblem(form.files),
}))
const errorOf = (key) => (tried.value || (key === 'files' && form.files.length) ? tr(problems.value[key]) : '')

const date = (value) => formatDate(value, bodyLocale.value, { year: 'numeric', month: 'long', day: 'numeric', timeZone: dayBoundary.state.timeZone || undefined })
const statusText = computed(() => {
  const { state, approval, pending } = me.value
  if (state === 'none') return tr('아직 선배 인증을 신청하지 않았어요.')
  if (state === 'pending') return tr('{date}에 낸 신청을 심사하고 있어요.', { date: date(pending.createdAt) })
  if (state === 'rejected') return tr('신청이 반려됐어요. 다시 신청할 수 있어요.')
  if (state === 'timedOut') return tr('30일 동안 심사하지 못해 신청이 끝났어요. 다시 신청해 주세요.')
  if (state === 'revoked') return tr('선배 자격이 해제됐어요. 다시 선배가 되려면 새로 신청해 심사를 받아야 해요.')
  if (state === 'expired') return tr('{date}에 인증이 만료됐어요.', { date: date(approval.expiresAt) })
  return tr('선배 인증은 {date}까지 유효해요.', { date: date(approval.expiresAt) })
})

// 만료된 인증으로는 서버가 공개를 거절한다. 저장값은 바꾸지 않고 사용자가 다른 상태를 고르게 한다
const expiredPublic = computed(() => me.value?.state === 'expired' && draft.value?.status === 'PUBLIC')
// 공개에는 소개와 답변 주제가 있어야 한다(DEC-248). 서버가 거절하기 전에 빠진 항목을 알리며 문구는 서버 400과 같다
const missingText = computed(() => {
  if (draft.value?.status !== 'PUBLIC') return ''
  const missing = [!draft.value.intro.trim() && '소개', !draft.value.topics.length && '답변 주제'].filter(Boolean)
  return missing.length ? `프로필을 공개하려면 ${missing.join('·')}가 필요해요.` : ''
})
const publishBlocked = computed(() => expiredPublic.value || !!missingText.value)
const hidden = computed(() => draft.value?.status === 'HIDDEN')
// 이용이 제한된 동안에는 다른 값을 그대로 두고 공개를 내리는 저장만 된다
const values = ({ status, version, ...rest }) => JSON.stringify(rest)
const locked = computed(() => restricted.value && !!draft.value && (!['DRAFT', 'RESTING'].includes(draft.value.status) || values(draft.value) !== values(JSON.parse(saved.value))))
const dirty = computed(() => !!draft.value && JSON.stringify(draft.value) !== saved.value)

const toDraft = (p) => ({
  employment: p.employment ?? '', jobSub: p.jobSub ?? '', industry: p.industry ?? '', companySize: p.companySize ?? '', intro: p.intro ?? '',
  topics: [...p.topics], showCompany: p.showCompany, showEmployment: p.showEmployment, status: p.status, version: p.version,
})
function adopt(profile) {
  draft.value = toDraft(profile)
  saved.value = JSON.stringify(draft.value)
}
async function loadProfile() {
  const mine = turn
  profileFailed.value = false
  try {
    const profile = await client.profile()
    if (mine !== turn) return
    adopt(profile)
    conflict.value = false
    profileNotice.value = ''
  } catch {
    if (mine === turn) profileFailed.value = true
  }
}
/** 이미 읽은 상태가 있으면 다시 읽기에 실패해도 화면과 입력을 지우지 않는다. */
async function load() {
  const mine = turn
  loadFailed.value = false
  try {
    const next = await client.me()
    if (mine !== turn) return
    me.value = next
    if (member.value && !draft.value) await loadProfile()
  } catch {
    if (mine === turn && !me.value) loadFailed.value = true
  }
}

function resetForm() {
  Object.assign(form, blankForm())
  fileKey.value++
  tried.value = false
  reapply.value = false
}
// 누른 단추가 사라지는 곳은 포커스를 남아 있는 제목·문구로 옮긴다
async function focusOn(target) {
  await nextTick()
  target.value?.focus()
}
const focusStatus = () => focusOn(statusHead)
function openForm() {
  notice.value = ''
  reapply.value = true
  return focusOn(applyHead)
}
function closeForm() {
  notice.value = ''
  resetForm()
  return focusStatus()
}
async function reloadProfile() {
  const mine = turn
  await loadProfile()
  // 다시 실패했으면 충돌 안내의 단추가 남아 있어 옮기지 않는다
  if (mine === turn && !conflict.value) await focusOn(profileHead)
}

async function apply() {
  if (sending.value || !form.consent) return
  notice.value = profileNotice.value = ''
  tried.value = true
  if (Object.values(problems.value).some(Boolean)) {
    await nextTick()
    formEl.value?.querySelector?.('[aria-invalid="true"]')?.focus()
    return
  }
  const mine = turn
  sending.value = true
  try {
    const next = await client.apply(form)
    if (mine !== turn) return
    me.value = next
    resetForm()
    await focusStatus()
  } catch (error) {
    if (mine !== turn) return
    // 4xx 가운데 409만 다른 곳의 신청이 있다는 뜻이다. 응답이 끊기거나 5xx면 접수됐을 수 있어 다시 읽는다
    const unknown = !(error.status < 500)
    const reread = unknown || error.status === 409
    if (reread) await load()
    if (mine !== turn) return
    const received = reread && !!me.value.pending
    // 응답만 끊겼는데 대기 신청이 생겼으면 접수된 것이다
    notice.value = received && unknown ? '' : mentorErrorText(error)
    if (received) {
      resetForm()
      await focusStatus()
    }
  } finally {
    if (mine === turn) sending.value = false
  }
}

async function cancel() {
  if (cancelling.value) return
  const mine = turn
  const agreed = await tbConfirm({ tone: 'destructive', title: tr('선배 인증 신청을 취소할까요?'), description: member.value ? tr('올린 증빙 파일은 지워져요. 이미 받은 인증은 그대로예요.') : tr('올린 증빙 파일은 지워져요.'), confirmLabel: tr('신청 취소'), cancelLabel: tr('그대로 두기') })
  // 확인 창이 떠 있는 사이 계정이 바뀌었으면 보내지 않는다
  if (!agreed || mine !== turn) return
  notice.value = ''
  cancelling.value = true
  let failure = ''
  try {
    await client.cancel()
  } catch (error) {
    failure = mentorErrorText(error)
  }
  if (mine !== turn) return
  // 지운 신청은 다시 읽기에 실패해도 화면에 남기지 않는다
  if (!failure) me.value = { ...me.value, pending: undefined, state: me.value.state === 'pending' ? 'none' : me.value.state }
  await load()
  if (mine !== turn) return
  // 응답만 끊기고 지워졌으면 실패라고 하지 않는다
  if (me.value.pending) notice.value = failure
  cancelling.value = false
  await focusStatus()
}

// 저장이 403이면 그사이 숨김·만료·해제됐을 수 있다. 배지와 폼을 서버 상태에 맞추되 저장할 수 있는 입력은 남긴다
async function refreshRefused() {
  const mine = turn
  await load()
  if (mine !== turn) return
  if (!member.value) {
    draft.value = null
    return focusStatus()
  }
  try {
    const profile = await client.profile()
    if (mine !== turn) return
    if (profile.status === 'HIDDEN') {
      adopt(profile)
      await focusOn(profileHead)
    } else if (profile.version !== draft.value.version) conflict.value = true
  } catch { /* 다시 읽지 못하면 입력과 안내를 그대로 둔다 */ }
}

async function save() {
  if (saving.value || conflict.value || hidden.value || publishBlocked.value || locked.value) return
  const mine = turn
  const sent = JSON.stringify(draft.value)
  saving.value = true
  profileNotice.value = ''
  profileDone.value = false
  try {
    const profile = await keptDraft.send(() => client.saveProfile(draft.value))
    if (mine !== turn) return
    // 보내는 동안 더 고친 값은 남기고 version만 따라간다
    if (JSON.stringify(draft.value) === sent) adopt(profile)
    else {
      saved.value = JSON.stringify(toDraft(profile))
      draft.value.version = profile.version
    }
    profileDone.value = true
  } catch (error) {
    if (mine !== turn) return
    if (error.status === 409) conflict.value = true
    else {
      profileNotice.value = mentorErrorText(error)
      if (error.status === 403) await refreshRefused()
    }
  } finally {
    if (mine === turn) saving.value = false
  }
}

watch(() => session.userId, () => {
  turn++
  me.value = null
  draft.value = null
  saved.value = ''
  notice.value = ''
  profileNotice.value = ''
  loadFailed.value = profileFailed.value = sending.value = cancelling.value = saving.value = conflict.value = profileDone.value = false
  resetForm()
  if (session.userId) void load()
}, { immediate: true, flush: 'sync' })

// 로그인이 만료되면 고치던 프로필을 보관했다가 같은 계정으로 다시 로그인하면 채운다(DEC-341~343). 인증 신청은 증빙 파일이 있어 보관하지 않는다
const keptDraft = useKeptDraft('mentorprofile', {
  id: () => 'me',
  path: () => '/mentors/me',
  label: () => tr('내 선배 프로필'),
  read() {
    const { version, ...data } = draft.value ?? {}
    return dirty.value ? { data, base: { version } } : null
  },
  ready: () => !!draft.value || (!!me.value && !member.value),
  fill({ data, base }) {
    if (!member.value || hidden.value) return 'gone'
    const latest = draft.value.version
    Object.assign(draft.value, data)
    if (!dirty.value) return 'saved'
    // 그사이 바뀐 프로필은 처음 본 version을 두고, 최신 내용을 불러올 때까지 저장을 막는다
    draft.value.version = base.version
    conflict.value = base.version !== latest
    return true
  },
})
const unsaved = () => dirty.value || !!(form.company.trim() || form.files.length)
onBeforeRouteLeave(async (to) => {
  if (!unsaved()) return true
  if (!(await mayLeave(to))) return false
  keptDraft.discard()
  return true
})
function guardUnload(event) {
  if (!unsaved()) return
  event.preventDefault()
  event.returnValue = true
}
onMounted(() => globalThis.window?.addEventListener?.('beforeunload', guardUnload))
onBeforeUnmount(() => globalThis.window?.removeEventListener?.('beforeunload', guardUnload))
</script>

<template>
  <div class="mentor-me">
    <TbPageHeader :title="tr('선배 인증')" :description="tr('인증을 신청하고 내 선배 프로필을 관리해요')" />
    <RestrictionBanner />

    <TbStateView v-if="!session.userId" state="login" :title="tr('로그인하면 선배 인증을 신청할 수 있어요')" :action="{ label: tr('로그인'), to: '/auth/login' }" />
    <TbStateView v-else-if="loadFailed" state="error" :title="tr('선배 인증 상태를 불러오지 못했어요')" :action="{ label: tr('다시 시도'), onClick: load }" />
    <TbStateView v-else-if="!me" state="loading" :title="tr('선배 인증 상태를 불러오는 중이에요')" />
    <template v-else>
      <section class="card mentor-card" aria-labelledby="mentor-status-title">
        <h2 id="mentor-status-title">{{ tr('인증 상태') }}</h2>
        <TbBadge v-if="me.state === 'verified'" variant="status" tone="success" :label="tr('인증 선배')" />
        <p ref="statusHead" class="mentor-status" tabindex="-1">{{ statusText }}</p>
        <dl v-if="member" class="mentor-badge">
          <div><dt>{{ tr('회사') }}</dt><dd>{{ me.approval.company }}</dd></div>
          <div><dt>{{ tr('직무') }}</dt><dd>{{ tr(me.approval.jobGroup) }}</dd></div>
          <div><dt>{{ tr('경력 연차') }}</dt><dd>{{ tr(me.approval.yearsBand) }}</dd></div>
        </dl>
        <p v-if="me.rejectReason" class="mentor-reason">{{ member ? tr('다시 낸 신청이 반려됐어요. 사유: {reason}', { reason: me.rejectReason }) : tr('반려 사유: {reason}', { reason: me.rejectReason }) }}</p>
        <p v-if="notice && !formOpen" class="mentor-error" role="alert">{{ tr(notice) }}</p>
        <p v-if="profileNotice && !member" class="mentor-error" role="alert">{{ tr(profileNotice) }}</p>
        <template v-if="me.pending">
          <p v-if="me.state !== 'pending'">{{ tr('{date}에 낸 새 신청을 심사하고 있어요.', { date: date(me.pending.createdAt) }) }}</p>
          <TbButton :loading="cancelling" @click="cancel">{{ tr('신청 취소') }}</TbButton>
        </template>
        <template v-else-if="member && !reapply">
          <TbButton :disabled="leaving" :aria-describedby="leaving ? 'mentor-leaving' : undefined" @click="openForm">{{ tr('다시 신청') }}</TbButton>
          <p v-if="leaving" id="mentor-leaving" class="form-note">{{ tr('탈퇴를 신청한 계정은 선배 인증을 바꿀 수 없어요.') }}</p>
        </template>
      </section>

      <section v-if="formOpen" class="card mentor-card" aria-labelledby="mentor-apply-title">
        <h2 id="mentor-apply-title" ref="applyHead" tabindex="-1">{{ tr('인증 신청') }}</h2>
        <form ref="formEl" class="mentor-form" novalidate @submit.prevent="apply">
          <TbField v-slot="{ id, describedby, invalid }" :label="tr('회사 이름')" :error="errorOf('company')" required>
            <input :id="id" v-model="form.company" type="text" maxlength="80" autocomplete="organization" :aria-describedby="describedby" :aria-invalid="invalid ? 'true' : undefined" />
          </TbField>
          <TbField v-slot="{ id, describedby, invalid }" :label="tr('직무')" :error="errorOf('jobGroup')" required>
            <select :id="id" v-model="form.jobGroup" :aria-describedby="describedby" :aria-invalid="invalid ? 'true' : undefined">
              <option value="" disabled>{{ tr('골라 주세요') }}</option>
              <option v-for="value in JOB_GROUPS" :key="value" :value="value">{{ tr(value) }}</option>
            </select>
          </TbField>
          <TbField v-slot="{ id, describedby, invalid }" :label="tr('경력 연차')" :error="errorOf('yearsBand')" required>
            <select :id="id" v-model="form.yearsBand" :aria-describedby="describedby" :aria-invalid="invalid ? 'true' : undefined">
              <option value="" disabled>{{ tr('골라 주세요') }}</option>
              <option v-for="value in YEARS_BANDS" :key="value" :value="value">{{ tr(value) }}</option>
            </select>
          </TbField>
          <p class="mentor-warning">{{ tr('주민등록번호와 급여는 가리고 올리세요') }}</p>
          <TbField v-slot="{ id, describedby, invalid }" :label="tr('증빙 파일')" :help="tr('PDF·PNG·JPG·WEBP, 1~3개, 한 개 5 MiB, 합계 10 MiB까지')" :error="errorOf('files')" required>
            <input :id="id" :key="fileKey" type="file" multiple :accept="ACCEPT" :aria-describedby="describedby" :aria-invalid="invalid ? 'true' : undefined" @change="form.files = Array.from($event.target.files)" />
          </TbField>
          <ul v-if="form.files.length" class="mentor-files">
            <li v-for="(file, index) in form.files" :key="index">{{ file.name }} · {{ formatBytes(file.size) }}</li>
          </ul>
          <p class="mentor-note">{{ tr('증빙은 심사가 끝나면 지워요. 30일 안에 심사하지 못해도 지워요. 서버 백업에는 백업 보관 기간 동안 남을 수 있어요.') }}</p>
          <label class="mentor-check"><input v-model="form.consent" type="checkbox" />{{ tr('증빙 파일 수집·이용에 동의해요') }}</label>
          <p v-if="notice" class="mentor-error" role="alert">{{ tr(notice) }}</p>
          <div class="mentor-actions">
            <TbButton type="submit" :variant="member ? 'secondary' : 'primary'" :loading="sending" :disabled="!form.consent" :disabled-reason="tr('동의하면 신청할 수 있어요.')">{{ sending ? tr('보내는 중') : tr('인증 신청') }}</TbButton>
            <TbButton v-if="member" variant="ghost" @click="closeForm">{{ tr('닫기') }}</TbButton>
          </div>
        </form>
      </section>

      <section v-if="member" class="card mentor-card" aria-labelledby="mentor-profile-title">
        <h2 id="mentor-profile-title" ref="profileHead" tabindex="-1">{{ tr('내 선배 프로필') }}</h2>
        <TbStateView v-if="profileFailed && !draft" state="error" :title="tr('프로필을 불러오지 못했어요')" :action="{ label: tr('다시 시도'), onClick: reloadProfile }" />
        <TbStateView v-else-if="!draft" state="loading" :title="tr('프로필을 불러오는 중이에요')" />
        <form v-else class="mentor-form" novalidate @submit.prevent="save" @input="profileDone = false">
          <KeptNotice :draft="keptDraft" />
          <p v-if="hidden" class="mentor-warning">{{ tr('관리자가 숨긴 프로필은 바꿀 수 없어요.') }}</p>
          <fieldset class="mentor-fields" :disabled="hidden">
            <TbField v-slot="{ id }" :label="tr('재직 상태')">
              <select :id="id" v-model="draft.employment">
                <option value="">{{ tr('선택 안 함') }}</option>
                <option v-for="value in EMPLOYMENTS" :key="value" :value="value">{{ tr(value) }}</option>
              </select>
            </TbField>
            <TbField v-slot="{ id }" :label="tr('직무 소분류')">
              <input :id="id" v-model="draft.jobSub" type="text" maxlength="40" />
            </TbField>
            <TbField v-slot="{ id }" :label="tr('업종')">
              <input :id="id" v-model="draft.industry" type="text" maxlength="40" />
            </TbField>
            <TbField v-slot="{ id }" :label="tr('회사 규모')">
              <select :id="id" v-model="draft.companySize">
                <option value="">{{ tr('선택 안 함') }}</option>
                <option v-for="value in COMPANY_SIZES" :key="value" :value="value">{{ tr('{range}명', { range: value }) }}</option>
              </select>
            </TbField>
            <TbField v-slot="{ id, describedby }" :label="tr('소개')" :help="tr('1,000자까지 쓸 수 있어요.')">
              <textarea :id="id" v-model="draft.intro" rows="5" maxlength="1000" :aria-describedby="describedby"></textarea>
            </TbField>
            <fieldset class="mentor-group">
              <legend>{{ tr('답변 주제') }}</legend>
              <label v-for="value in TOPICS" :key="value" class="mentor-check"><input v-model="draft.topics" type="checkbox" :value="value" />{{ tr(value) }}</label>
            </fieldset>
            <fieldset class="mentor-group">
              <legend>{{ tr('공개 설정') }}</legend>
              <label class="mentor-check"><input v-model="draft.showCompany" type="checkbox" />{{ tr('회사 이름 공개') }}</label>
              <label class="mentor-check"><input v-model="draft.showEmployment" type="checkbox" />{{ tr('재직 상태 공개') }}</label>
            </fieldset>
            <fieldset class="mentor-group">
              <legend>{{ tr('프로필 상태') }}</legend>
              <label v-for="status in PROFILE_STATUSES" :key="status.id" class="mentor-check"><input v-model="draft.status" type="radio" name="mentor-status" :value="status.id" :disabled="status.id === 'PUBLIC' && me.state === 'expired'" />{{ tr(status.label) }}</label>
              <p v-if="me.state === 'expired'" class="mentor-note">{{ tr('인증이 만료돼 공개로 저장할 수 없어요. 작성 중이나 쉬는 중을 골라 주세요.') }}</p>
              <p v-else-if="!hidden" class="mentor-note" role="status">{{ tr(missingText || '공개하려면 소개와 답변 주제 1개 이상이 필요해요.') }}</p>
            </fieldset>
          </fieldset>
          <div v-if="conflict" class="mentor-conflict" role="alert">
            <p class="mentor-error">{{ tr('다른 곳에서 프로필이 바뀌어 저장하지 않았어요. 불러오면 지금 입력은 지워지니 필요한 글은 먼저 복사해 두세요.') }}</p>
            <p v-if="profileFailed" class="mentor-error">{{ tr('프로필을 불러오지 못했어요') }}</p>
            <TbButton @click="reloadProfile">{{ tr('최신 내용 불러오기') }}</TbButton>
          </div>
          <p v-if="profileNotice" class="mentor-error" role="alert">{{ tr(profileNotice) }}</p>
          <p v-if="profileDone" class="mentor-note" role="status">{{ tr('프로필을 저장했어요.') }}</p>
          <div v-if="!hidden" class="mentor-actions">
            <TbButton type="submit" variant="primary" :loading="saving" :disabled="conflict || publishBlocked || locked" v-bind="locked ? blocked : {}" :disabled-reason="conflict ? tr('최신 내용을 불러온 뒤 저장할 수 있어요.') : expiredPublic ? tr('인증이 만료돼 공개로 저장할 수 없어요. 작성 중이나 쉬는 중을 골라 주세요.') : tr(missingText)">{{ saving ? tr('저장하는 중') : tr('프로필 저장') }}</TbButton>
          </div>
        </form>
      </section>
    </template>
  </div>
</template>

<style scoped>
.mentor-me { display: grid; gap: var(--sp-24); min-width: 0; max-width: 38em; }
@media (min-width: 600px) { .mentor-me { gap: var(--sp-32); } }
.mentor-me > .tb-page-header { margin-bottom: 0; }
.mentor-card { display: grid; justify-items: start; gap: var(--sp-12); min-width: 0; }
.mentor-card h2 { margin: 0; font-size: var(--t-title-3-size); line-height: var(--t-title-3-line); font-weight: var(--t-title-3-weight); }
.mentor-card p, .mentor-badge, .mentor-badge dd, .mentor-files { margin: 0; overflow-wrap: anywhere; }
.mentor-badge { display: grid; gap: var(--sp-4); }
.mentor-badge > div { display: flex; flex-wrap: wrap; gap: var(--sp-8); }
.mentor-badge dt { color: var(--c-muted); }
.mentor-form, .mentor-fields { display: grid; gap: var(--sp-16); width: 100%; min-width: 0; }
.mentor-fields, .mentor-group { margin: 0; padding: 0; border: 0; min-width: 0; }
.mentor-group { display: flex; flex-wrap: wrap; column-gap: var(--sp-16); }
.mentor-group legend { padding: 0; font-size: var(--t-label-size); line-height: var(--t-label-line); font-weight: var(--t-body-strong-weight); }
.mentor-group p { flex-basis: 100%; }
.mentor-form input[type='text'], .mentor-form select, .mentor-form textarea { width: 100%; min-width: 0; min-height: var(--control-h); padding: 0 var(--sp-16); border: 1px solid; font: inherit; font-size: var(--t-body-size); }
.mentor-form textarea { padding: var(--sp-12) var(--sp-16); resize: vertical; }
.mentor-form input[type='file'] { width: 100%; min-width: 0; min-height: var(--hit-min); font-size: var(--t-body-size); }
.mentor-check { display: flex; align-items: center; gap: var(--sp-8); min-height: var(--hit-min); }
.mentor-check input { width: var(--sp-20); height: var(--sp-20); margin: 0; flex: none; }
.mentor-files { padding-left: var(--sp-20); list-style: disc; font-size: var(--t-label-size); line-height: var(--t-label-line); }
.mentor-note, .mentor-reason { color: var(--c-ink-2); font-size: var(--t-label-size); line-height: var(--t-label-line); }
.mentor-warning { font-weight: var(--t-body-strong-weight); }
.mentor-error { color: var(--c-danger); font-weight: var(--t-body-strong-weight); }
.mentor-conflict { display: grid; justify-items: start; gap: var(--sp-8); }
.mentor-actions { display: flex; flex-wrap: wrap; gap: var(--sp-8); }
</style>
