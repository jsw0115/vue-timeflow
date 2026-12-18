<script setup>
// 입력 공통 틀(COMPONENT_SPECIFICATION 4-1). 라벨·도움말·오류를 같은 자리에 두고, 기본 slot에 id·aria-describedby·invalid 값을 넘긴다.
import { computed, useId } from 'vue'
import AppIcon from '../../components/icons/AppIcon.vue'
import { tr } from '../../store/locale'

const props = defineProps({
  label: { type: String, required: true },
  help: { type: String, default: undefined },
  error: { type: String, default: undefined },
  required: { type: Boolean, default: false },
  optional: { type: Boolean, default: false },
  id: { type: String, default: undefined },
})
const autoId = useId()
const fieldId = computed(() => props.id || autoId)
const helpId = computed(() => `${fieldId.value}-help`)
const errId = computed(() => `${fieldId.value}-error`)
const describedby = computed(() => [props.help && helpId.value, props.error && errId.value].filter(Boolean).join(' ') || undefined)
</script>

<template>
  <div class="tb-field" :data-invalid="error ? 'true' : undefined">
    <label :for="fieldId" class="tb-field-label">{{ label }}<span v-if="required" class="tb-field-mark"> {{ tr('(필수)') }}</span><span v-else-if="optional" class="tb-field-mark"> {{ tr('(선택)') }}</span></label>
    <slot :id="fieldId" :describedby="describedby" :invalid="!!error" />
    <p v-if="help" :id="helpId" class="tb-field-help">{{ help }}</p>
    <p v-if="error" :id="errId" class="tb-field-error"><AppIcon name="alert" :size="16" />{{ error }}</p>
  </div>
</template>

<style>
.tb-field { display: grid; gap: var(--sp-8); min-width: 0; }
.tb-field-label { color: var(--c-ink); font-size: var(--t-label-size); line-height: var(--t-label-line); font-weight: var(--t-body-strong-weight); }
.tb-field-mark { color: var(--c-muted); font-weight: var(--t-label-weight); }
.tb-field-help, .tb-field-error { margin: 0; font-size: var(--t-label-size); line-height: var(--t-label-line); font-weight: var(--t-label-weight); }
.tb-field-help { color: var(--c-muted); }
/* 오류는 글자·아이콘·테두리 셋으로 알린다(감사 B5). 테두리는 2px로 보이되 자리를 밀지 않게 안쪽 1px 선을 더한다 */
.tb-field-error { display: flex; align-items: flex-start; gap: var(--sp-4); color: var(--c-danger); }
.tb-field-error > .app-icon { flex: none; margin-top: var(--sp-2); }
.tb-field [aria-invalid="true"] { border-color: var(--c-danger); box-shadow: inset 0 0 0 1px var(--c-danger); }
</style>
