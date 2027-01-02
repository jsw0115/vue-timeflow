<script setup>
// 최고 관리자가 본인 확인 자료를 보고 한 번 쓰는 임시 비밀번호를 발급하는 창(DEC-344·345). 발급한 값은 이 창의 변수에만 두고, 창을 닫으면 사라진다.
import { computed, nextTick, ref, useId, watch } from 'vue'
import { reveal } from '../../composables/reveal.js'
import TbBanner from '../../design-system/components/TbBanner.vue'
import TbButton from '../../design-system/components/TbButton.vue'
import TbField from '../../design-system/components/TbField.vue'
import TbModal from '../../design-system/components/TbModal.vue'
import TbStateView from '../../design-system/components/TbStateView.vue'
import { bodyLocale, tr } from '../../store/locale'
import { sessionName } from '../account/loginSessions.mjs'
import { formatDate } from '../i18n/locale.mjs'
import { adminClient, adminVerify } from './admin.js'
import { PASSWORD_REFUSALS, adminErrorLine, adminErrorText } from './adminClient.mjs'

/** refresh는 사용자 목록을 다시 불러와 user를 새 줄로 바꾼다. 발급하면 정지가 풀리기도 한다. */
const props = defineProps({ user: { type: Object, required: true }, refresh: { type: Function, required: true } })
const emit = defineEmits(['close'])
const suspended = computed(() => props.user.status === 'SUSPENDED')
const timeText = (at) => formatDate(at, bodyLocale.value, { dateStyle: 'long', timeStyle: 'short' })

// 확인 자료. 볼 때마다 감사 로그에 남으므로 창을 열 때와 [다시 시도]를 누를 때만 읽는다
const check = ref(null)
const state = ref('loading')
const loadError = ref('')
const heading = ref(null)
async function loadCheck() {
  state.value = 'loading'
  loadError.value = ''
  try { check.value = await adminClient.recoveryCheck(props.user); state.value = 'ready' } catch (e) { loadError.value = adminErrorText(e); state.value = 'error' }
}
void loadCheck()
function retry() {
  void loadCheck()
  void nextTick(() => heading.value?.focus()) // 누른 단추가 사라진다
}
// 분까지만 보이므로 올림한다. 적힌 시각에는 할 수 있어야 한다(서버와 같다)
const blocked = computed(() => (check.value?.blockedUntil ? tr('2단계 인증 초기화나 임시 비밀번호 발급 뒤 72시간이 지나야 해요. {time}부터 할 수 있어요.', { time: timeText(Date.parse(check.value.blockedUntil) + 59000) }) : ''))
const ready = computed(() => state.value === 'ready' && !blocked.value)
const timesOf = ({ signedInAt, lastSeenAt }) => [signedInAt ? tr('로그인 {date}', { date: timeText(signedInAt) }) : tr('로그인 시각을 확인할 수 없어요'), lastSeenAt && tr('마지막 이용 {time}', { time: timeText(lastSeenAt) })].filter(Boolean).join(' · ')

const discard = ref(false)
// 정지를 풀 때는 꼭 폐기한다. 창을 연 사이 정지가 풀려도 고른 대로 남고, 그때는 직접 끌 수 있다
watch(suspended, (on) => { if (on) discard.value = true }, { immediate: true })
const password = ref('')
const passwordError = ref('')
const error = ref('')
const passwordBox = ref(null)
const errorBox = ref(null)
const busy = ref(false)
const issued = ref(null)
const result = ref(null)
const copied = ref('')
const noteId = useId()
watch(() => adminVerify.done, (done) => { if (done) error.value = loadError.value = '' })
/** [발급하기] 자리에 [닫기]가 온다. 이어서 누른 것에 값을 보기 전에 닫히지 않게, 보인 뒤 0.5초는 받지 않는다. */
let shownAt = -Infinity
function close() { if (!busy.value && performance.now() - shownAt > 500) emit('close') }

async function issue() {
  if (busy.value || !ready.value) return
  error.value = ''
  passwordError.value = password.value.trim() ? '' : '현재 비밀번호를 입력해주세요.' // 공백만 있으면 서버도 빈 값으로 본다. 보낼 때는 자르지 않는다
  if (passwordError.value) return reveal(passwordBox)
  busy.value = true
  try {
    issued.value = await adminClient.issueTemporaryPassword(props.user, { currentPassword: password.value, discardPassword: discard.value, unsuspend: suspended.value || undefined })
    shownAt = performance.now()
    void props.refresh()
    await nextTick()
    result.value?.focus()
  } catch (e) {
    if (PASSWORD_REFUSALS.includes(e.message)) { passwordError.value = e.message; void reveal(passwordBox) }
    else {
      // 답을 모르면 이미 발급하고 정지를 풀었을 수 있고, 거절이면 그사이 상태가 바뀌었을 수 있다. 다시 보낼 내용이 맞도록 목록부터 새로 읽는다
      await props.refresh()
      // 503은 서버가 하지 않은 것이다
      error.value = !e.status || (e.status >= 500 && e.status !== 503) ? '발급했는지 확인하지 못했어요. 다시 발급해 주세요. 앞에서 발급된 값이 있으면 쓸 수 없게 돼요.' : adminErrorText(e)
    }
    if (error.value) void reveal(errorBox)
  } finally { password.value = ''; busy.value = false }
}
async function copy() {
  try { await navigator.clipboard.writeText(issued.value.temporaryPassword); copied.value = 'done' } catch { copied.value = 'failed' }
}
</script>

<template>
  <TbModal size="md" :title="issued ? tr('임시 비밀번호') : tr('‘{name}’에게 임시 비밀번호를 발급할까요?', { name: user.name })" @close="close">
    <div v-if="issued" class="temporary-password">
      <p ref="result" tabindex="-1">{{ tr('이 창을 닫으면 다시 볼 수 없어요. 가입한 이메일 주소로만 보내 주세요.') }}</p>
      <p class="temporary-value num" translate="no">{{ issued.temporaryPassword }}</p>
      <div class="temporary-copy">
        <TbButton @click="copy">{{ tr('복사') }}</TbButton>
        <p class="temporary-note" role="status">{{ copied === 'done' ? tr('복사했어요') : copied === 'failed' ? tr('복사하지 못했어요. 글을 직접 골라 복사해 주세요.') : '' }}</p>
      </div>
      <p>{{ tr('24시간 안에 한 번 쓸 수 있어요.') }} {{ tr('{time}까지', { time: timeText(issued.expiresAt) }) }}</p>
    </div>
    <div v-else class="temporary-password">
      <p tabindex="-1" data-initial-focus>{{ tr('가입한 이메일로 온 요청인지 먼저 확인해 주세요. 모든 기기에서 로그아웃돼요.') }}</p>
      <p v-if="suspended">{{ tr('이용 규칙 위반으로 정지한 계정이면 발급하지 마세요.') }}</p>
      <section>
        <h3 ref="heading" tabindex="-1">{{ tr('본인 확인 자료') }}</h3>
        <p class="temporary-note">{{ tr('요청한 사람이 알려 준 내용과 견주고, 확신할 수 없으면 발급하지 마세요.') }}</p>
        <TbStateView v-if="state === 'loading'" state="loading" :title="tr('확인 자료를 불러오는 중이에요')" />
        <TbStateView v-else-if="state === 'error'" state="error" :title="tr('확인 자료를 불러오지 못했어요')" :body="tr(loadError)" :action="{ label: tr('다시 시도'), onClick: retry }" />
        <template v-else>
          <p><b>{{ tr('마지막 로그인') }}</b> {{ check.lastLoginAt ? timeText(check.lastLoginAt) : tr('로그인한 기록이 없어요') }}</p>
          <ul v-if="check.sessions.length">
            <li v-for="(row, index) in check.sessions" :key="index"><b>{{ sessionName(row, tr) }}</b><span class="temporary-note">{{ timesOf(row) }}</span></li>
          </ul>
          <p v-else class="temporary-note">{{ tr('남아 있는 로그인 기록이 없어요.') }}</p>
        </template>
      </section>
      <TbBanner v-if="blocked" tone="warning">{{ blocked }}</TbBanner>
      <form novalidate @submit.prevent="issue">
        <label class="check-field"><input type="checkbox" :checked="discard" :disabled="suspended || busy" :aria-describedby="suspended ? noteId : undefined" @change="discard = $event.target.checked" />{{ tr('기존 비밀번호 폐기(유출이 의심될 때)') }}</label>
        <p v-if="suspended" :id="noteId" class="temporary-note">{{ tr('정지를 풀면서 발급할 때는 기존 비밀번호를 꼭 폐기해요.') }}</p>
        <div ref="passwordBox" aria-live="polite">
          <TbField v-slot="{ id, describedby, invalid }" :label="tr('현재 비밀번호')" :help="tr('내 계정의 비밀번호를 입력해 주세요.')" :error="tr(passwordError)">
            <input :id="id" v-model="password" type="password" autocomplete="current-password" :readonly="busy" :aria-describedby="describedby" :aria-invalid="invalid ? 'true' : undefined" />
          </TbField>
        </div>
      </form>
      <p v-if="error" ref="errorBox" class="input-field-help" data-state="error" role="alert">{{ adminErrorLine(error, tr, bodyLocale) }}</p>
    </div>
    <template #footer>
      <TbButton v-if="issued" variant="primary" @click="close">{{ tr('닫기') }}</TbButton>
      <template v-else>
        <TbButton :disabled="busy" @click="close">{{ tr('취소') }}</TbButton>
        <TbButton variant="primary" :disabled="!ready" :disabled-reason="blocked || tr('확인 자료를 불러온 뒤에 발급할 수 있어요.')" :loading="busy" @click="issue">{{ busy ? tr('발급하는 중') : suspended ? tr('정지 해제하고 발급하기') : tr('발급하기') }}</TbButton>
      </template>
    </template>
  </TbModal>
</template>

<style scoped>
.temporary-password, .temporary-password section, .temporary-password form { display: grid; gap: var(--sp-16); min-width: 0; }
.temporary-password section { gap: var(--sp-8); }
.temporary-password form { gap: var(--sp-8); }
.temporary-password p, .temporary-password h3 { margin: 0; font-size: var(--t-body-size); line-height: var(--t-body-line); overflow-wrap: anywhere; }
.temporary-password h3 { font-size: var(--t-title-3-size); line-height: var(--t-title-3-line); font-weight: var(--t-title-3-weight); }
.temporary-password .temporary-note { color: var(--c-muted); font-size: var(--t-label-size); line-height: var(--t-label-line); }
.temporary-password ul { margin: 0; padding: 0; list-style: none; }
.temporary-password li { display: grid; gap: var(--sp-4); padding: var(--sp-8) 0; border-top: 1px solid var(--c-line); overflow-wrap: anywhere; }
.temporary-password input[type='password'] { width: 100%; }
.temporary-password .temporary-value { padding: var(--sp-12) var(--sp-16); border: 1px solid var(--c-line-strong); border-radius: var(--r-10); background: var(--c-surface); font-weight: var(--t-body-strong-weight); user-select: text; }
.temporary-copy { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-8); }
</style>
