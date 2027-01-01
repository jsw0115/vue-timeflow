<script setup>
// 인증 앱 코드나 복구 코드를 받는 칸과 둘을 바꾸는 단추. 폼은 부모가 갖고, 다 넣어도 저절로 보내지 않는다. 값은 { recovery, text }이고 codeBody()로 보낸다.
import { computed, nextTick, ref } from 'vue'
import TbButton from '../../design-system/components/TbButton.vue'
import TbField from '../../design-system/components/TbField.vue'
import { tr } from '../../store/locale'

defineOptions({ inheritAttrs: false }) // data-initial-focus는 칸이 받는다
const entry = defineModel({ type: Object, required: true })
/** 칸을 바꾸면 비운다. */
const error = defineModel('error', { type: String, default: '' })
defineProps({
  busy: { type: Boolean, default: false },
  /** 거짓이면 인증 앱 코드만 받는다. */
  allowRecovery: { type: Boolean, default: true },
})
const field = ref(null)
const text = computed({ get: () => entry.value.text, set: (value) => { entry.value = { ...entry.value, text: value } } })

// 틀린 코드를 지우지 않고 바로 새로 칠 수 있게 고른다
function focus() {
  field.value?.focus()
  field.value?.select?.()
}
defineExpose({ focus })
async function swap() {
  entry.value = { recovery: !entry.value.recovery, text: '' }
  error.value = ''
  await nextTick()
  focus()
}
</script>

<template>
  <div class="two-factor-field">
    <!-- 포커스가 이미 칸에 있으면 aria-describedby의 오류를 다시 읽지 않는다. 바뀐 글자를 알린다 -->
    <div aria-live="polite">
      <TbField v-slot="{ id, describedby, invalid }" :label="entry.recovery ? tr('복구 코드') : tr('인증 앱 코드를 입력해 주세요')" :help="entry.recovery ? tr('복구 코드를 입력해 주세요. 한 번 쓴 코드는 다시 쓸 수 없어요.') : tr('등록한 인증 앱에 보이는 6자리 숫자예요.')" :error="tr(error)">
        <input v-bind="$attrs" :id="id" ref="field" v-model="text" type="text" :inputmode="entry.recovery ? 'text' : 'numeric'" :autocomplete="entry.recovery ? 'off' : 'one-time-code'" autocapitalize="off" spellcheck="false" :readonly="busy" :aria-describedby="describedby" :aria-invalid="invalid ? 'true' : undefined" />
      </TbField>
    </div>
    <TbButton v-if="allowRecovery" variant="ghost" :disabled="busy" @click="swap">{{ entry.recovery ? tr('인증 앱 코드 쓰기') : tr('복구 코드 쓰기') }}</TbButton>
  </div>
</template>

<style scoped>
.two-factor-field { display: grid; justify-items: start; gap: var(--sp-8); min-width: 0; }
.two-factor-field > div { width: 100%; }
/* 설정 화면의 옛 폼 규칙(.setting-content input)을 이긴다. 본문 크기보다 작으면 iOS가 화면을 확대한다 */
.two-factor-field .tb-field input[type='text'] { width: 100%; min-height: var(--control-h); margin: 0; padding: 0 var(--sp-16); border: 1px solid var(--c-line-strong); border-radius: var(--r-6); font-size: var(--t-body-size); font-variant-numeric: tabular-nums; }
.two-factor-field .tb-field input[type='text'][aria-invalid='true'] { border-color: var(--c-danger); }
</style>
