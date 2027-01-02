<script setup>
// 현재 비밀번호를 확인하고 재설정 코드를 한 번 보이는 창(DEC-346). 비밀번호와 코드는 이 창의 변수에만 있다가 닫히면 사라진다. 계정이 바뀌면 부모가 :key로 없앤다.
import { nextTick, onBeforeUnmount, reactive, ref } from 'vue'
import { accountTwoFactor, loadAccountTwoFactor } from '../../features/account/accountTwoFactor.mjs'
import { issueResetCode } from '../../features/account/resetCode.mjs'
import { CODE_REFUSALS, codeBody, emptyCodeText } from '../../features/auth/twoFactor.mjs'
import TwoFactorField from '../../features/auth/TwoFactorField.vue'
import { tbConfirm } from '../../design-system/components/tbConfirm.js'
import TbButton from '../../design-system/components/TbButton.vue'
import TbField from '../../design-system/components/TbField.vue'
import TbModal from '../../design-system/components/TbModal.vue'
import ResetCodeValue from './ResetCodeValue.vue'
import { tr } from '../../store/locale'

const PASSWORD_REFUSALS = ['비밀번호가 맞지 않아요.', '현재 비밀번호를 여러 번 틀려 재설정 코드 발급을 잠시 막았어요. 15분 뒤에 다시 시도해 주세요.']
/** again은 이미 받아 둔 코드가 있어 다시 받는 것이다. */
defineProps({ again: { type: Boolean, default: false } })
/** 닫으면서 구역에 남길 글을 준다. 받지 않았으면 빈 글자다. */
const emit = defineEmits(['close'])
const password = ref('')
const entry = ref({ recovery: false, text: '' })
const asked = ref(false) // 2단계 인증 상태를 읽지 못했는데 서버가 코드를 물었다
const errors = reactive({ password: '', code: '', form: '' })
const busy = ref(false)
const code = ref('')
const saved = ref(false)
const passwordEl = ref(null)
const codeEl = ref(null)
const doneEl = ref(null)
let open = true // 닫힌 뒤에 온 답은 버린다
onBeforeUnmount(() => { open = false })
void loadAccountTwoFactor()
const needsCode = () => asked.value || accountTwoFactor.required

async function focusError() {
  await nextTick()
  if (errors.password) passwordEl.value?.focus()
  else if (errors.code) codeEl.value?.focus()
}
function refuse({ status, message }) {
  if (PASSWORD_REFUSALS.includes(message)) errors.password = message
  else if (CODE_REFUSALS.includes(message)) { asked.value = true; errors.code = message }
  // 답을 모르면 서버가 예전 코드를 이미 지웠을 수 있다. 503은 서버가 하지 않은 것이다
  else errors.form = !status || (status >= 500 && status !== 503) ? '코드를 받았는지 확인하지 못했어요. 예전 코드는 이미 쓸 수 없을 수 있으니 다시 받아 주세요.' : message
}
async function submit() {
  if (busy.value) return
  const proof = needsCode() ? codeBody(entry.value) : {}
  Object.assign(errors, { password: password.value.trim() ? '' : '현재 비밀번호를 입력해주세요.', code: proof ? '' : emptyCodeText(entry.value), form: '' })
  if (errors.password || errors.code) return focusError()
  busy.value = true
  try {
    const fresh = await issueResetCode({ currentPassword: password.value, ...proof })
    if (!open || !fresh) return
    code.value = fresh
    password.value = ''
    await nextTick()
    doneEl.value?.focus()
  } catch (error) { refuse(error); void focusError() } finally {
    entry.value = { ...entry.value, text: '' } // 한 번 보낸 코드는 다시 쓸 수 없다
    busy.value = false
  }
}

// ×·Esc·바깥 누르기·앱의 뒤로 가기·[취소]·[완료]가 모두 여기로 온다
async function close() {
  if (busy.value) return
  if (code.value && !saved.value) {
    const agreed = await tbConfirm({ tone: 'destructive', title: tr('코드를 저장하지 않고 닫을까요?'), description: tr('이 코드는 다시 볼 수 없어요. 필요하면 새로 받을 수 있어요.'), confirmLabel: tr('닫기') })
    // 확인 창이 먼저 떨어지며 포커스를 돌려준 뒤에 이 창을 닫아야 연 단추로 돌아간다
    await nextTick()
    if (!agreed || !open) return
  }
  emit('close', code.value ? '재설정 코드를 받았어요. 예전 코드는 쓸 수 없어요.' : '')
}
</script>

<template>
  <TbModal size="md" :title="tr('비밀번호 재설정 코드')" @close="close">
    <form v-if="!code" class="reset-code-dialog" novalidate @submit.prevent="submit">
      <div aria-live="polite">
        <TbField v-slot="{ id, describedby, invalid }" :label="tr('현재 비밀번호')" :help="again ? tr('새로 받으면 예전 코드는 쓸 수 없어요.') : undefined" :error="tr(errors.password)">
          <input :id="id" ref="passwordEl" v-model="password" type="password" autocomplete="current-password" data-initial-focus :readonly="busy" :aria-describedby="describedby" :aria-invalid="invalid ? 'true' : undefined" />
        </TbField>
      </div>
      <TwoFactorField v-if="needsCode()" ref="codeEl" v-model="entry" v-model:error="errors.code" :busy="busy" />
      <p v-if="errors.form" class="input-field-help" data-state="error" role="alert">{{ tr(errors.form) }}</p>
      <div class="reset-code-actions">
        <TbButton type="submit" variant="primary" :loading="busy">{{ busy ? tr('확인하는 중') : again ? tr('다시 받기') : tr('코드 받기') }}</TbButton>
        <TbButton :disabled="busy" @click="close">{{ tr('취소') }}</TbButton>
      </div>
    </form>
    <form v-else class="reset-code-dialog" @submit.prevent="close">
      <p ref="doneEl" tabindex="-1">{{ tr('이 코드는 다시 볼 수 없어요. 안전한 곳에 보관해 주세요.') }}</p>
      <ResetCodeValue :value="code" />
      <label class="reset-code-saved"><input v-model="saved" type="checkbox" /><span>{{ tr('코드를 저장했어요') }}</span></label>
      <div class="reset-code-actions">
        <TbButton type="submit" variant="primary" :disabled="!saved" :disabled-reason="tr('코드를 저장했다고 표시하면 누를 수 있어요.')">{{ tr('완료') }}</TbButton>
      </div>
    </form>
  </TbModal>
</template>

<style scoped>
.reset-code-dialog { display: grid; gap: var(--sp-16); min-width: 0; }
.reset-code-dialog p { margin: 0; }
.reset-code-dialog input[type='password'] { width: 100%; min-height: var(--control-h); padding: 0 var(--sp-16); border: 1px solid; font-size: var(--t-body-size); }
.reset-code-actions { display: flex; flex-wrap: wrap; gap: var(--sp-8); }
.reset-code-saved { display: flex; flex-direction: row; align-items: center; gap: var(--sp-12); min-height: var(--hit-min); font-size: var(--t-body-size); }
.reset-code-saved input { flex: none; width: var(--sp-20); height: var(--sp-20); margin: 0; }
</style>
