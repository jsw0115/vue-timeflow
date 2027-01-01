<script setup>
// 인증 앱 코드나 복구 코드만 받는 폼. 로그인, 관리자 화면에 들어올 때, 일하다 다시 확인하는 창이 함께 쓴다.
import { nextTick, ref, watch } from 'vue'
import TbButton from '../../design-system/components/TbButton.vue'
import { tr } from '../../store/locale'
import TwoFactorField from './TwoFactorField.vue'
import { codeBody, emptyCodeText } from './twoFactor.mjs'

const props = defineProps({
  busy: { type: Boolean, default: false },
  error: { type: String, default: '' },
})
const emit = defineEmits(['submit'])
const entry = ref({ recovery: false, text: '' })
const problem = ref('')
const field = ref(null)

async function toField() {
  await nextTick()
  field.value?.focus()
}
watch(() => props.error, (text) => { problem.value = text; if (text) toField() }, { immediate: true })

function submit() {
  if (props.busy) return
  const body = codeBody(entry.value)
  if (body) { emit('submit', body); return }
  problem.value = emptyCodeText(entry.value)
  toField()
}
</script>

<template>
  <form class="two-factor-code" novalidate @submit.prevent="submit">
    <TwoFactorField ref="field" v-model="entry" v-model:error="problem" :busy="busy" data-initial-focus />
    <TbButton type="submit" variant="primary" :loading="busy">{{ busy ? tr('확인하는 중') : tr('확인') }}</TbButton>
  </form>
</template>

<style scoped>
.two-factor-code { display: grid; gap: var(--sp-16); min-width: 0; }
.two-factor-code > .tb-button { justify-self: start; }
</style>
