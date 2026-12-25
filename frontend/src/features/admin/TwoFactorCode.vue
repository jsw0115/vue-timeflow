<script setup>
// 인증 앱 코드나 복구 코드를 받는 칸. 로그인, 관리자 화면에 들어올 때, 일하다 다시 확인하는 창이 함께 쓴다. 다 넣어도 저절로 보내지 않는다.
import { nextTick, ref, watch } from 'vue'
import TbButton from '../../design-system/components/TbButton.vue'
import TbField from '../../design-system/components/TbField.vue'
import { tr } from '../../store/locale'
import { cleanCode } from './twoFactor.mjs'

const props = defineProps({
  busy: { type: Boolean, default: false },
  error: { type: String, default: '' },
})
const emit = defineEmits(['submit'])
const recovery = ref(false)
const typed = ref('')
const problem = ref('')
const field = ref(null)

async function toField() {
  await nextTick()
  field.value?.focus()
  // 틀린 코드를 지우지 않고 바로 새로 칠 수 있게 고른다
  field.value?.select?.()
}
watch(() => props.error, (text) => { problem.value = text; if (text) toField() }, { immediate: true })

function swap() {
  recovery.value = !recovery.value
  typed.value = problem.value = ''
  toField()
}
function submit() {
  if (props.busy) return
  const code = cleanCode(typed.value)
  if (code) { emit('submit', recovery.value ? { recoveryCode: code } : { code }); return }
  problem.value = recovery.value ? '복구 코드를 입력해 주세요.' : '인증 앱 코드를 입력해 주세요.'
  toField()
}
</script>

<template>
  <form class="two-factor-code" novalidate @submit.prevent="submit">
    <!-- 포커스가 이미 칸에 있으면 aria-describedby의 오류를 다시 읽지 않는다. 바뀐 글자를 알린다 -->
    <div aria-live="polite">
      <TbField v-slot="{ id, describedby, invalid }" :label="recovery ? tr('복구 코드') : tr('인증 앱 코드를 입력해 주세요')" :help="recovery ? tr('복구 코드를 입력해 주세요. 한 번 쓴 코드는 다시 쓸 수 없어요.') : tr('등록한 인증 앱에 보이는 6자리 숫자예요.')" :error="tr(problem)">
        <input :id="id" ref="field" v-model="typed" type="text" data-initial-focus :inputmode="recovery ? 'text' : 'numeric'" :autocomplete="recovery ? 'off' : 'one-time-code'" autocapitalize="off" spellcheck="false" :readonly="busy" :aria-describedby="describedby" :aria-invalid="invalid ? 'true' : undefined" />
      </TbField>
    </div>
    <div class="two-factor-actions">
      <TbButton type="submit" variant="primary" :loading="busy">{{ busy ? tr('확인하는 중') : tr('확인') }}</TbButton>
      <TbButton variant="ghost" :disabled="busy" @click="swap">{{ recovery ? tr('인증 앱 코드로 들어가기') : tr('복구 코드로 들어가기') }}</TbButton>
    </div>
  </form>
</template>

<style scoped>
.two-factor-code { display: grid; gap: var(--sp-16); min-width: 0; }
.two-factor-code input { width: 100%; min-height: var(--control-h); padding: 0 var(--sp-16); border: 1px solid; font-size: var(--t-body-size); font-variant-numeric: tabular-nums; }
.two-factor-actions { display: flex; flex-wrap: wrap; gap: var(--sp-8); }
</style>
