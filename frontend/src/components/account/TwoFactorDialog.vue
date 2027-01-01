<script setup>
// 2단계 인증을 켜고, 앱을 바꾸고, 복구 코드를 다시 받고, 끄는 창. 비밀번호·키·복구 코드는 이 창의 메모리에만 있다가 닫히면 사라진다. 계정이 바뀌면 부모가 :key로 새로 만든다. 보낸 뒤에 로그인이 끝난 때만 남아 다음에 할 일을 알린다.
import { nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { session } from '../../features/auth/session.js'
import { confirmSetup, loadAccountTwoFactor, renewCodes, startSetup, turnOff } from '../../features/account/accountTwoFactor.mjs'
import { CODE_REFUSALS, codeBody, emptyCodeText, twoFactorErrorText } from '../../features/auth/twoFactor.mjs'
import TwoFactorField from '../../features/auth/TwoFactorField.vue'
import TwoFactorSetup from '../../features/auth/TwoFactorSetup.vue'
import { tbConfirm } from '../../design-system/components/tbConfirm.js'
import TbBanner from '../../design-system/components/TbBanner.vue'
import TbButton from '../../design-system/components/TbButton.vue'
import TbField from '../../design-system/components/TbField.vue'
import TbModal from '../../design-system/components/TbModal.vue'
import { tr } from '../../store/locale'

const MODES = {
  on: { title: '2단계 인증 켜기', submit: '다음', done: '2단계 인증을 켰어요. 다른 곳의 로그인은 모두 끊었어요.' },
  app: { title: '인증 앱 바꾸기', submit: '다음', done: '인증 앱을 바꿨어요. 다른 곳의 로그인은 모두 끊었어요.' },
  codes: { title: '복구 코드 다시 받기', submit: '새로 받기', done: '복구 코드를 새로 받았어요. 예전 코드는 쓸 수 없어요.' },
  off: { title: '2단계 인증 끄기', submit: '끄기', done: '2단계 인증을 껐어요. 다른 곳의 로그인은 모두 끊었어요.' },
}
const WRONG_PASSWORD = ['비밀번호가 맞지 않아요.', '현재 비밀번호를 입력해주세요.']
const props = defineProps({ mode: { type: String, required: true, validator: (v) => ['on', 'app', 'codes', 'off'].includes(v) } })
/** close는 닫으면서 구역에 남길 글자를 준다(바뀐 것이 없으면 빈 글자). hold는 답을 알기 전에 로그인이 끝나도 남아야 하는 계정이다(없으면 빈 글자). */
const emit = defineEmits(['close', 'hold'])
const text = MODES[props.mode]
const password = ref('')
const entry = ref({ recovery: false, text: '' })
const setup = ref(null)
const codes = ref([])
const saved = ref(false)
const busy = ref(false)
const unknown = ref(false)
const errors = reactive({ password: '', code: '', form: '' })
const passwordEl = ref(null)
const codeEl = ref(null)
const unknownEl = ref(null)
let open = true // 닫힌 뒤에 온 답은 버린다
onBeforeUnmount(() => { open = false })

const clear = () => Object.assign(errors, { password: '', code: '', form: '' })
async function focusError() {
  await nextTick()
  if (errors.password) passwordEl.value?.focus()
  else if (errors.code) codeEl.value?.focus()
}
async function refuse({ code, message }) {
  // 다른 곳에서 먼저 바뀌었거나 시작한 등록이 서버에 없다. 지금 상태를 보이고 이유를 구역에 남긴다
  if (code === 409) { await loadAccountTwoFactor(); if (open) emit('close', message); return }
  const at = WRONG_PASSWORD.includes(message) ? 'password' : CODE_REFUSALS.includes(message) ? 'code' : 'form'
  errors[at] = twoFactorErrorText({ status: code, message }, '서버에 연결하지 못했습니다. 잠시 후 다시 시도해주세요.')
  await focusError()
}
function take(recoveryCodes) {
  password.value = entry.value.text = ''
  setup.value = null
  codes.value = recoveryCodes
}
async function settle(result) {
  // 로그인한 채 받은 null은 아무것도 하지 않은 것이다. 로그인이 끝난 뒤의 null은 반영됐는지 모른다
  if (!open || (!result && session.userId)) return
  const status = result?.status ?? 'unknown'
  if (status === 'refused' && !session.userId) return emit('close', '')
  unknown.value = status === 'unknown'
  if (!unknown.value) emit('hold', '')
  if (status === 'refused') await refuse(result)
  else if (status === 'done') { if (props.mode === 'off') emit('close', text.done); else take(result.recoveryCodes) }
  else await showUnknown()
}
async function showUnknown() {
  if (!session.userId) forget()
  await nextTick()
  unknownEl.value?.$el?.focus?.()
}
function forget() {
  password.value = ''
  entry.value = { recovery: false, text: '' }
  setup.value = null
}
// 보낸 뒤에 로그인이 끝나면 반영됐는지 모른다. 안내만 남기고 적은 것과 키는 버린다
watch(() => session.userId, (id) => {
  if (id || !(busy.value || unknown.value)) return
  unknown.value = true
  void showUnknown()
})
/** 켜기·바꾸기의 확인과 끄기를 보낸다. 30초에 모른다고 해도 늦게 온 답으로 고친다. */
async function change(request) {
  if (busy.value) return
  clear()
  busy.value = true
  emit('hold', session.userId)
  const result = await request()
  busy.value = false
  await settle(result)
  result?.late?.then(settle)
}

async function submit() {
  if (busy.value) return
  clear()
  const code = props.mode === 'on' ? {} : codeBody(entry.value)
  if (!password.value) errors.password = '현재 비밀번호를 입력해주세요.'
  if (!code) errors.code = emptyCodeText(entry.value)
  if (errors.password || errors.code) return focusError()
  const body = { currentPassword: password.value, ...code }
  if (props.mode === 'off') return change(() => turnOff(body))
  busy.value = true
  let failed = null
  try {
    if (props.mode === 'codes') { const fresh = await renewCodes(body); if (open) take(fresh) }
    else { setup.value = await startSetup(body); password.value = entry.value.text = '' }
  } catch (error) { failed = error }
  busy.value = false
  if (!failed || !open) return
  // 답을 모르면 서버가 예전 복구 코드를 이미 지웠을 수 있다. 503은 서버가 하지 않은 것이다
  if (props.mode === 'codes' && (!failed.status || (failed.status >= 500 && failed.status !== 503))) errors.form = '복구 코드를 새로 받았는지 확인하지 못했어요. 예전 코드는 이미 쓸 수 없을 수 있으니 [새로 받기]를 다시 눌러 주세요.'
  else await refuse({ code: failed.status, message: failed.message })
}

// ×·Esc·바깥 누르기·앱의 뒤로 가기·[완료]가 모두 여기로 온다
async function close() {
  if (busy.value && !unknown.value) return
  if (codes.value.length && !saved.value) {
    const agreed = await tbConfirm({ tone: 'destructive', title: tr('복구 코드를 저장하지 않고 닫을까요?'), description: tr('2단계 인증은 켜져 있어요. 이 코드는 다시 볼 수 없고, 필요하면 새로 받을 수 있어요.'), confirmLabel: tr('닫기') })
    // 확인 창이 먼저 떨어지며 포커스를 돌려준 뒤에 이 창을 닫아야 연 단추로 돌아간다
    await nextTick()
    if (!agreed || !open) return
  }
  emit('close', codes.value.length ? text.done : '')
}
</script>

<template>
  <TbModal size="md" :title="tr(text.title)" @close="close">
    <TwoFactorSetup v-if="codes.length" :recovery-codes="codes" :done-label="tr('완료')" @saved="saved = $event" @done="close" />
    <div v-else-if="unknown" class="two-factor-dialog">
      <TbBanner ref="unknownEl" tone="warning" tabindex="-1">{{ mode === 'off' ? tr('꺼졌는지 알 수 없어요. 로그아웃되면 다시 로그인해 확인해 주세요.') : mode === 'app' ? tr('앱을 바꿨는지 확인하지 못했어요. 새 앱이 이미 등록됐을 수 있으니 새 앱의 코드로 다시 로그인한 뒤 복구 코드를 새로 받아 두세요. 로그인되지 않으면 예전 앱의 코드를 써 주세요.') : tr('켜졌는지 알 수 없어요. 로그아웃되면 인증 앱 코드로 로그인한 뒤 복구 코드를 새로 받아 주세요.') }}</TbBanner>
      <TbButton variant="primary" @click="close">{{ tr('확인했어요') }}</TbButton>
    </div>
    <TwoFactorSetup v-else-if="setup" :setup="setup" :busy="busy" :error="errors.code || errors.form" :done-label="tr('완료')" @confirm="(code) => change(() => confirmSetup(code))">
      <template #note><p class="two-factor-dialog-note">{{ tr('이 계정은 최신 버전의 앱에서만 로그인할 수 있어요.') }}</p></template>
    </TwoFactorSetup>
    <form v-else class="two-factor-dialog" novalidate @submit.prevent="submit">
      <div v-if="mode === 'on'" class="two-factor-dialog-account">
        <b translate="no">{{ session.email }}</b>
        <p class="two-factor-dialog-note">{{ tr('초기화 요청은 이 주소에서 온 것만 받아요') }}</p>
      </div>
      <div aria-live="polite">
        <TbField v-slot="{ id, describedby, invalid }" :label="tr('현재 비밀번호')" :help="mode === 'codes' ? tr('새로 받으면 예전 복구 코드는 쓸 수 없어요.') : undefined" :error="tr(errors.password)">
          <input :id="id" ref="passwordEl" v-model="password" type="password" autocomplete="current-password" data-initial-focus :readonly="busy" :aria-describedby="describedby" :aria-invalid="invalid ? 'true' : undefined" />
        </TbField>
      </div>
      <TwoFactorField v-if="mode !== 'on'" ref="codeEl" v-model="entry" v-model:error="errors.code" :busy="busy" :allow-recovery="mode !== 'codes'" />
      <p v-if="errors.form" class="input-field-help" data-state="error" role="alert">{{ tr(errors.form) }}</p>
      <p v-if="mode === 'off'" class="two-factor-dialog-note">{{ tr('끄면 다른 곳의 로그인은 모두 끊겨요.') }}</p>
      <div class="two-factor-dialog-actions">
        <TbButton type="submit" :variant="mode === 'off' ? 'destructive' : 'primary'" :loading="busy">{{ busy ? tr('확인하는 중') : tr(text.submit) }}</TbButton>
        <TbButton :disabled="busy" @click="close">{{ tr('취소') }}</TbButton>
      </div>
    </form>
  </TbModal>
</template>

<style scoped>
.two-factor-dialog { display: grid; gap: var(--sp-16); min-width: 0; }
.two-factor-dialog > .tb-button { justify-self: start; }
.two-factor-dialog p, .two-factor-dialog-note { margin: 0; }
.two-factor-dialog-note { color: var(--c-muted); font-size: var(--t-label-size); line-height: var(--t-label-line); }
.two-factor-dialog-account { overflow-wrap: anywhere; }
.two-factor-dialog input[type='password'] { width: 100%; min-height: var(--control-h); padding: 0 var(--sp-16); border: 1px solid; font-size: var(--t-body-size); }
.two-factor-dialog-actions { display: flex; flex-wrap: wrap; gap: var(--sp-8); }
</style>
