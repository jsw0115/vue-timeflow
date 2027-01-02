<script setup>
// 로그인하지 않고 새 비밀번호를 정하는 칸(새 비밀번호·확인·2단계 인증 코드). 비밀번호 재설정 화면과 로그인의 새 비밀번호 단계가 함께 쓴다. 폼과 보내는 일은 부모가 갖고, 값은 이 칸에만 있다.
import { computed, nextTick, ref, watch } from 'vue'
import TbField from '../../design-system/components/TbField.vue'
import { tr } from '../../store/locale'
import { passwordProblem } from './passwordPolicy.mjs'
import TwoFactorField from './TwoFactorField.vue'
import { CODE_REFUSALS, codeBody, emptyCodeText } from './twoFactor.mjs'

const UNKNOWN = '결과를 알 수 없어요. 새 비밀번호로 먼저 로그인해 보고, 안 되면 이전 비밀번호를 써 주세요.'
const SAME_AS_TEMPORARY = '임시 비밀번호와 다른 비밀번호를 정해 주세요.'
defineOptions({ inheritAttrs: false }) // data-initial-focus는 첫 칸이 받는다
defineProps({ busy: { type: Boolean, default: false } })

const next = ref('')
const confirm = ref('')
const tried = ref(false)
const refused = ref('') // 서버가 새 비밀번호를 거절한 까닭. 고치면 지운다
const errors = computed(() => ({
  next: (tried.value && passwordProblem(next.value)) || refused.value,
  confirm: tried.value && confirm.value !== next.value ? '새 비밀번호가 서로 달라요.' : '',
}))
watch(next, () => { refused.value = '' })
// 서버는 앞의 확인이 맞은 뒤에만 2단계 인증 코드를 묻는다. 그 전에는 칸을 보이지 않는다
const asked = ref(false)
const entry = ref({ recovery: false, text: '' })
const codeError = ref('')
// 답을 잃은 뒤에는 이미 바뀌어 거절됐을 수 있다. 바뀌지 않은 것이 확실해질 때까지 기억한다
let unsure = false
const nextEl = ref(null)
const confirmEl = ref(null)
const codeEl = ref(null)

async function focusProblem() {
  await nextTick()
  if (errors.value.next) nextEl.value?.focus()
  else if (errors.value.confirm) confirmEl.value?.focus()
  else if (asked.value) codeEl.value?.focus()
}
/** 보낼 { newPassword, code 또는 recoveryCode }를 준다. 빠진 것이 있으면 칸에 알리고 null이다. focus가 거짓이면 포커스는 부모가 정한다. */
function check(focus = true) {
  tried.value = true
  const proof = asked.value ? codeBody(entry.value) : {}
  codeError.value = proof ? '' : emptyCodeText(entry.value)
  if (proof && !errors.value.next && !errors.value.confirm) return { newPassword: next.value, ...proof }
  if (focus) void focusProblem()
  return null
}
/** 거절을 읽는다. 이 칸에서 고칠 일이면 여기에 알리고 빈 목록을, 아니면 부모가 폼 위에 보일 글을 준다. */
function refuse({ status, message }) {
  entry.value = { ...entry.value, text: '' } // 한 번 보낸 코드는 다시 쓸 수 없다
  const aboutCode = CODE_REFUSALS.includes(message)
  if (status === 428 || aboutCode) {
    unsure = false
    asked.value = true
    codeError.value = status === 428 ? '' : message
  } else if (message === SAME_AS_TEMPORARY) { unsure = false; refused.value = message }
  else {
    const unknown = !status || status >= 500
    if (unknown) unsure = true
    return [...(unknown ? [] : [message]), ...(unsure ? [UNKNOWN] : [])]
  }
  void focusProblem()
  return []
}
/** 다른 계정의 것이 됐다. 코드 칸을 거두고 앞의 결과를 잊는다. */
function forget() {
  asked.value = unsure = false
  entry.value = { recovery: false, text: '' }
  codeError.value = ''
}
defineExpose({ check, refuse, forget })
</script>

<template>
  <div class="new-password-fields" aria-live="polite">
    <TbField v-slot="{ id, describedby, invalid }" :label="tr('새 비밀번호')" :help="tr('8~72자, 공백 없이, 영문·숫자·특수문자 중 2가지 이상')" :error="tr(errors.next)">
      <input :id="id" ref="nextEl" v-model="next" v-bind="$attrs" type="password" autocomplete="new-password" :readonly="busy" :aria-describedby="describedby" :aria-invalid="invalid ? 'true' : undefined" />
    </TbField>
    <TbField v-slot="{ id, describedby, invalid }" :label="tr('새 비밀번호 확인')" :error="tr(errors.confirm)">
      <input :id="id" ref="confirmEl" v-model="confirm" type="password" autocomplete="new-password" :readonly="busy" :aria-describedby="describedby" :aria-invalid="invalid ? 'true' : undefined" />
    </TbField>
  </div>
  <TwoFactorField v-if="asked" ref="codeEl" v-model="entry" v-model:error="codeError" :busy="busy" />
</template>

<style scoped>
.new-password-fields { display: grid; gap: var(--sp-16); min-width: 0; }
.new-password-fields input { width: 100%; min-height: var(--control-h); margin: 0; padding: 0 var(--sp-16); border: 1px solid var(--c-line-strong); border-radius: var(--r-6); font-size: var(--t-body-size); }
.new-password-fields input[aria-invalid='true'] { border-color: var(--c-danger); }
</style>
