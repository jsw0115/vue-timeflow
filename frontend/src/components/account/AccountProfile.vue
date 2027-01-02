<script setup>
// 로그인한 사람의 프로필(DEC-175). 이메일을 보이고 닉네임과 비밀번호를 바꾼다. 비밀번호와 코드는 이 칸에만 있고, 계정이 바뀌면 부모가 :key로 새로 만들어 비운다.
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate } from 'vue-router'
import { changePassword, passwordChange } from '../../features/auth/passwordChange.mjs'
import { passwordProblem } from '../../features/auth/passwordPolicy.mjs'
import { CODE_REFUSALS, codeBody, emptyCodeText } from '../../features/auth/twoFactor.mjs'
import TwoFactorField from '../../features/auth/TwoFactorField.vue'
import { accountTwoFactor, loadAccountTwoFactor } from '../../features/account/accountTwoFactor.mjs'
import { session } from '../../features/auth/session.js'
import { dayBoundary, useProfileDraft } from '../../features/records/dayBoundary.mjs'
import { createSaveState } from '../../features/records/saveState.mjs'
import { saveResult } from '../../features/records/resend.mjs'
import { useKeptDraft } from '../../features/records/useKeptDraft.mjs'
import { tbConfirm } from '../../design-system/components/tbConfirm.js'
import AppIcon from '../icons/AppIcon.vue'
import KeptNotice from '../KeptNotice.vue'
import SaveStatus from '../SaveStatus.vue'
import TbButton from '../../design-system/components/TbButton.vue'
import TbField from '../../design-system/components/TbField.vue'
import TbStateView from '../../design-system/components/TbStateView.vue'
import { tr } from '../../store/locale'

const account = dayBoundary.state

/* 닉네임 */
const { draft: profileDraft, base: profileBase, touched, save: saveProfile } = useProfileDraft(['nickname'])
const nickname = computed({ get: () => profileDraft.value.nickname, set: (value) => { profileDraft.value.nickname = value } })
const saving = createSaveState({ fields: { nickname: ['닉네임'] } })
const renamed = computed(() => touched.value.length > 0)
const conflictText = computed(() => (saving.state.status === 'conflict' ? tr('다른 기기에서 닉네임이 바뀌었어요(지금: {value}). 내 값으로 바꾸려면 다시 저장해 주세요.', { value: saving.state.error.latest.nickname }) : ''))
// 서버(SettingsService.profile)처럼 앞뒤 공백을 뺀 길이로 센다
const nicknameProblem = computed(() => {
  const name = nickname.value.trim()
  if (!name) return '닉네임을 입력해주세요.'
  return name.length > 80 ? '닉네임은 80자까지 쓸 수 있어요.' : saving.state.fieldMessage
})
async function saveNickname() {
  if (!renamed.value || nicknameProblem.value) return
  nickname.value = nickname.value.trim()
  const finish = keptDraft.begin()
  const result = await saving.run(saveProfile)
  finish(result.ok ? 'saved' : saveResult(result.error))
}
// 로그인이 만료되면 적던 닉네임만 보관했다가 같은 계정으로 다시 로그인하면 채운다(DEC-341~343). 비밀번호는 담지 않는다
const keptDraft = useKeptDraft('profile', {
  id: () => 'me',
  path: () => '/settings',
  label: () => nickname.value.trim(),
  read: () => (renamed.value ? { data: { nickname: nickname.value }, base: { nickname: profileBase.value.nickname } } : null),
  ready: () => Boolean(account.profile) && account.profile.id === session.userId,
  fill({ data, base }) {
    if (data.nickname.trim() === profileBase.value.nickname) return 'saved'
    profileBase.value.nickname = base.nickname
    nickname.value = data.nickname
    return true
  },
})
// 앞의 결과는 고친 값의 결과가 아니다
function editNickname() { if (saving.state.status !== 'saving') saving.reset() }

/* 비밀번호 */
const FIELDS = [
  { key: 'current', label: '현재 비밀번호', autocomplete: 'current-password' },
  { key: 'next', label: '새 비밀번호', autocomplete: 'new-password', help: '8~72자, 공백 없이, 영문·숫자·특수문자 중 2가지 이상' },
  { key: 'confirm', label: '새 비밀번호 확인', autocomplete: 'new-password' },
]
const blank = () => ({ current: '', next: '', confirm: '' })
const typed = ref(blank())
const tried = ref(false)
const sentHere = ref(false)
// 2단계 인증을 쓰는 계정만 코드를 받는다. 읽지 못했으면 칸 없이 보내고, 서버가 코드를 물으면 연다
const entry = ref({ recovery: false, text: '' })
const codeError = ref('')
const codeAsked = ref(false)
const codeEl = ref(null)
const needsCode = computed(() => codeAsked.value || accountTwoFactor.required)
void loadAccountTwoFactor()
const problems = computed(() => ({
  current: typed.value.current.trim() ? '' : '현재 비밀번호를 입력해주세요.',
  next: passwordProblem(typed.value.next),
  confirm: typed.value.confirm === typed.value.next ? '' : '새 비밀번호가 서로 달라요.',
}))
// 칸 아래에는 지금 칸의 값으로 보낸 답만 둔다. 화면을 떠났다 돌아왔으면 앞의 입력에 대한 답이라 아래 안내에 둔다
const refused = computed(() => {
  const { code, message } = passwordChange.result ?? {}
  if (!sentHere.value) return {}
  if (CODE_REFUSALS.includes(message)) return { code: message }
  if (code !== 400) return {}
  return { [message === '비밀번호가 맞지 않아요.' ? 'current' : 'next']: message }
})
const errorOf = (key) => (tried.value && problems.value[key]) || refused.value[key]
const outcome = computed(() => {
  const { status, code, message } = passwordChange.result ?? {}
  if (status === 'changed') return { tone: 'success', icon: 'success', text: [tr('비밀번호를 바꿨어요. 이 기기는 로그인된 채로 있어요.'), session.role !== 'ADMIN' && tr('재설정 코드는 새로 받아 주세요.')].filter(Boolean).join(' ') }
  if (status === 'unknown') return { tone: 'warning', icon: 'warning', text: tr('결과를 알 수 없어요. 새 비밀번호로 먼저 로그인해 보고, 안 되면 이전 비밀번호를 써 주세요.') }
  if (status === 'refused' && !Object.keys(refused.value).length) return { tone: 'danger', icon: 'alert', text: code === 409 ? tr('비밀번호를 바꾸지 못했어요. 잠시 후 다시 시도해 주세요.') : code === 400 ? `${tr('비밀번호를 바꾸지 못했어요.')} ${tr(message)}` : tr(message) }
  return null
})
const form = ref(null)
const inputs = {}
async function submitPassword() {
  if (passwordChange.busy) return
  passwordChange.result = null
  tried.value = true
  const proof = needsCode.value ? codeBody(entry.value) : {}
  codeError.value = proof ? '' : emptyCodeText(entry.value)
  if (!proof || Object.values(problems.value).some(Boolean)) return focusProblem()
  sentHere.value = true
  entry.value = { ...entry.value, text: '' } // 한 번 보낸 코드는 다시 쓸 수 없다
  await changePassword({ currentPassword: typed.value.current, newPassword: typed.value.next, ...proof }).catch(() => { /* 이유는 passwordChange.result로 보인다 */ })
}
// 화면을 떠났다 돌아온 뒤에 온 답도 바로 온 답처럼 다룬다
watch(() => passwordChange.result, (result) => {
  if (!result) return
  if (result.status === 'changed') { typed.value = blank(); tried.value = false }
  codeError.value = refused.value.code ?? ''
  if (codeError.value) codeAsked.value = true
  void focusProblem()
})
async function focusProblem() {
  await nextTick()
  // 기다리는 사이 다른 칸으로 옮겨 갔으면 포커스를 빼앗지 않는다
  if (document.activeElement !== document.body && !form.value?.contains(document.activeElement)) return
  const field = FIELDS.find(({ key }) => errorOf(key))
  if (field) inputs[field.key]?.focus()
  else if (codeError.value) codeEl.value?.focus()
}
function editPassword() { if (!passwordChange.busy) passwordChange.result = null }
// 이미 본 결과는 다시 열었을 때 보이지 않게 한다. 기다리는 중이면 돌아와서 볼 수 있게 둔다
onBeforeUnmount(editPassword)

// 저장하지 않은 닉네임이나 새 비밀번호가 있으면 떠나거나 새로 고치기 전에 묻는다. 계정이 바뀌면(로그아웃·만료) 부모가 이 칸을 없애 지킬 값이 없다
// 현재 비밀번호는 비밀번호 관리자가 채우기도 하고 코드는 곧 쓸 수 없게 되어 그것만으로는 묻지 않는다. 보내는 중이거나 바뀌었는지 모르면 '저장되지 않아요'가 거짓일 수 있다
const owner = session.userId
const passwordTyped = () => !passwordChange.busy && [undefined, 'refused'].includes(passwordChange.result?.status) && Boolean(typed.value.next || typed.value.confirm)
const unsaved = () => session.userId === owner && (Boolean(account.profile && renamed.value && !keptDraft.wasKept()) || passwordTyped())
async function mayLeave() {
  if (!unsaved()) return true
  const leaving = await tbConfirm({ tone: 'destructive', title: tr('작성 중인 내용을 버릴까요?'), description: tr('지금까지 입력한 내용은 저장되지 않아요.'), confirmLabel: tr('버리기') })
  if (leaving) keptDraft.discard()
  return leaving
}
onBeforeRouteLeave(mayLeave)
// 설정 구역을 옮기면 leave가 아니라 update다. /settings는 프로필을 그려 그 둘은 같은 화면이다(SettingsView)
onBeforeRouteUpdate((to, from) => (to.params.section || 'profile') === (from.params.section || 'profile') || mayLeave())
function guardUnload(event) {
  if (!unsaved()) return
  event.preventDefault()
  event.returnValue = true
}
onMounted(() => globalThis.window?.addEventListener('beforeunload', guardUnload))
onBeforeUnmount(() => globalThis.window?.removeEventListener('beforeunload', guardUnload))
</script>

<template>
  <section class="card account-profile">
    <div class="setting-head">
      <div>
        <h2>{{ tr('프로필') }}</h2>
        <p>{{ tr('다른 사용자에게 보이는 이름과 사진이에요') }}</p>
      </div>
    </div>

    <KeptNotice :draft="keptDraft" />
    <TbStateView v-if="!account.profile && account.status === 'error'" state="error" :title="tr('계정 설정을 불러오지 못했어요.')" :action="{ label: tr('다시 불러오기'), onClick: dayBoundary.load }" />
    <TbStateView v-else-if="!account.profile" state="loading" :title="tr('계정 설정을 불러오는 중이에요.')" />
    <template v-else>
      <div class="account-photo">
        <span class="profile-avatar" aria-hidden="true">{{ [...account.profile.nickname][0] }}</span>
        <TbButton disabled aria-describedby="account-photo-note">{{ tr('사진 변경') }}</TbButton>
        <span id="account-photo-note" class="account-note">{{ tr('사진 변경은 준비 중이에요.') }}</span>
      </div>
      <dl class="account-email">
        <dt>{{ tr('이메일') }}</dt>
        <dd>{{ account.profile.email }}</dd>
        <dd class="account-note">{{ tr('이메일은 아직 바꿀 수 없어요.') }}</dd>
      </dl>
      <form class="account-form" novalidate @submit.prevent="saveNickname" @input="editNickname">
        <TbField v-slot="{ id, describedby, invalid }" :label="tr('닉네임')" :help="tr('다른 사람에게 보일 이름이에요.')" :error="tr(nicknameProblem)">
          <input :id="id" v-model="nickname" autocomplete="nickname" :readonly="saving.state.status === 'saving'" :aria-describedby="describedby" :aria-invalid="invalid ? 'true' : undefined" />
        </TbField>
        <SaveStatus :state="saving.state" saved-text="닉네임을 저장했어요." @retry="saveNickname" />
        <p v-if="conflictText" class="input-field-help" data-state="error" role="alert">{{ conflictText }}</p>
        <TbButton type="submit" variant="primary" :loading="saving.state.status === 'saving'" :disabled="!renamed || !!nicknameProblem" :disabled-reason="tr(nicknameProblem || '닉네임을 바꾸면 저장할 수 있어요.')">{{ saving.state.status === 'saving' ? tr('저장하는 중') : tr('저장하기') }}</TbButton>
      </form>
    </template>

    <div id="account-password-title" class="section-label">{{ tr('비밀번호') }}</div>
    <form ref="form" class="account-form" aria-labelledby="account-password-title" novalidate @submit.prevent="submitPassword" @input="editPassword">
      <!-- 비밀번호 관리자가 어느 계정의 비밀번호인지 알게 한다. 크롬 안내대로 글자 칸을 숨겨 두고, type="hidden"은 쓰지 않는다 -->
      <input v-if="account.profile" type="text" autocomplete="username" :value="account.profile.email" readonly hidden />
      <TbField v-for="field in FIELDS" :key="field.key" v-slot="{ id, describedby, invalid }" :label="tr(field.label)" :help="field.help && tr(field.help)" :error="tr(errorOf(field.key))">
        <input :id="id" :ref="(el) => { inputs[field.key] = el }" v-model="typed[field.key]" type="password" :autocomplete="field.autocomplete" :readonly="passwordChange.busy" :aria-describedby="describedby" :aria-invalid="invalid ? 'true' : undefined" />
      </TbField>
      <TwoFactorField v-if="needsCode" ref="codeEl" v-model="entry" v-model:error="codeError" :busy="passwordChange.busy" @update:model-value="codeError = ''" />
      <div>
        <p id="account-password-warning" class="account-note">{{ tr('바꾸면 이 기기를 뺀 모든 기기에서 로그아웃돼요.') }}</p>
        <div role="status">
          <p v-if="outcome" class="account-outcome" :data-tone="outcome.tone"><AppIcon :name="outcome.icon" :size="16" />{{ outcome.text }}</p>
        </div>
      </div>
      <TbButton type="submit" :loading="passwordChange.busy" aria-describedby="account-password-warning">{{ passwordChange.busy ? tr('바꾸는 중') : tr('비밀번호 변경하기') }}</TbButton>
    </form>

    <div class="section-label">{{ tr('계정') }}</div>
    <TbButton to="/settings/security">{{ tr('보안 · 계정에서 탈퇴 신청하기') }}</TbButton>
  </section>
</template>

<style scoped>
.account-profile h2 { font-size: var(--t-title-2-size); line-height: var(--t-title-2-line); }
.account-profile .section-label { margin: var(--sp-32) 0 var(--sp-12); }
.account-photo { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-12); margin: var(--sp-16) 0; }
.account-note { margin: 0; color: var(--c-muted); font-size: var(--t-label-size); line-height: var(--t-label-line); }
.account-email { display: grid; gap: var(--sp-4); margin: 0 0 var(--sp-16); }
.account-email dt { font-size: var(--t-label-size); line-height: var(--t-label-line); font-weight: var(--t-body-strong-weight); }
.account-email dd { margin: 0; overflow-wrap: anywhere; }
.account-form { display: grid; gap: var(--sp-16); }
.account-form > .tb-button { justify-self: start; }
.account-form .save-status { margin: 0; }
.account-form input { width: 100%; min-height: var(--control-h); padding: 0 var(--sp-16); border: 1px solid; font-size: var(--t-body-size); }
.account-outcome { display: flex; align-items: flex-start; gap: var(--sp-8); margin: var(--sp-12) 0 0; font-size: var(--t-label-size); line-height: var(--t-label-line); font-weight: var(--t-body-strong-weight); }
.account-outcome > .app-icon { flex: none; margin-top: var(--sp-2); }
.account-outcome[data-tone='success'] { color: var(--c-success); }
.account-outcome[data-tone='warning'] { color: var(--c-warning); }
.account-outcome[data-tone='danger'] { color: var(--c-danger); }
</style>
