<script setup>
// 보고 글 상자와 복사 단추. 보이는 글을 그대로 복사한다.
import { ref, watch } from 'vue'
import TbButton from '../../design-system/components/TbButton.vue'
import { tr } from '../../store/locale'

const props = defineProps({
  modelValue: { type: String, required: true },
  label: { type: String, required: true },
  editable: { type: Boolean, default: false },
})
const emit = defineEmits(['update:modelValue'])
const result = ref('')
watch(() => props.modelValue, () => { result.value = '' })
async function copy() {
  try { await navigator.clipboard.writeText(props.modelValue); result.value = 'done' } catch { result.value = 'failed' }
}
</script>

<template>
  <div class="report-text">
    <label class="input-field">{{ label }}<textarea :value="modelValue" :readonly="!editable" rows="14" @input="emit('update:modelValue', $event.target.value)"></textarea></label>
    <div class="report-text-actions">
      <TbButton variant="primary" @click="copy">{{ tr('복사') }}</TbButton>
      <slot />
      <p class="input-field-help" :data-state="result === 'failed' ? 'error' : result === 'done' ? 'success' : undefined" role="status">{{ result === 'done' ? tr('복사했어요') : result === 'failed' ? tr('복사하지 못했어요. 글을 직접 골라 복사해 주세요.') : '' }}</p>
    </div>
  </div>
</template>

<style scoped>
.report-text { display: grid; gap: var(--sp-12); min-width: 0; }
.report-text textarea { resize: vertical; }
.report-text-actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-8) var(--sp-12); }
.report-text-actions p { margin: 0; }
</style>
