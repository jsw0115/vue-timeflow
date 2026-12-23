<script setup>
// 기록 한 건의 저장 단추와 결과 안내. 다른 곳에서 먼저 저장했으면 내 입력과 최신 내용을 나란히 보이고 고르게 한다.
import { computed, nextTick, ref, watch } from 'vue'
import ConflictCompare from '../ConflictCompare.vue'
import TbButton from '../../design-system/components/TbButton.vue'
import { tr } from '../../store/locale'

const props = defineProps({
  record: { type: Object, required: true },
  label: { type: String, required: true },
  // 저장할 수 없는 까닭. 있으면 단추를 막는다
  problem: { type: String, default: '' },
  // 아직 저장한 기록이 없을 때의 안내. 주면 고친 것이 없어도 저장할 수 있다
  fresh: { type: String, default: '' },
  // (내 초안, 최신 초안) → ConflictCompare의 rows
  rows: { type: Function, required: true },
})
const state = computed(() => props.record.state)
// 비교 화면에서 고르면 누른 단추가 사라진다. 포커스를 저장 단추로 돌려준다
const button = ref(null)
watch(() => state.value.latest, async (latest, before) => { if (before && !latest) { await nextTick(); button.value?.$el.focus?.() } })
const idle = computed(() => !state.value.dirty && (!!state.value.record || !props.fresh))
const note = computed(() => {
  const { failure, detail, dirty, saved, record } = state.value
  if (failure === 'conflict') return { tone: 'error', text: tr('다른 곳에서 먼저 저장했어요. 적던 내용은 그대로 있어요. 다시 저장하면 최신 내용과 비교할 수 있어요.') }
  if (failure) return { tone: 'error', text: detail ? tr(detail) : tr('저장하지 못했어요. 적던 내용은 그대로 있어요. 다시 시도해 주세요.') }
  if (props.problem) return { tone: 'error', text: props.problem }
  if (dirty) return { text: tr('저장하지 않은 내용이 있어요.') }
  if (saved) return { tone: 'success', text: tr('저장했어요.') }
  return { text: record ? '' : props.fresh }
})
</script>

<template>
  <ConflictCompare v-if="state.latest" :rows="rows(state.draft, state.latest.draft)" :busy="state.saving" @keep-mine="record.keepMine()" @use-latest="record.useLatest()" />
  <div v-else class="record-save">
    <TbButton ref="button" :loading="state.saving" :disabled="!!problem || idle" :disabled-reason="problem || tr('바뀐 내용이 없어요.')" @click="record.save()">{{ label }}</TbButton>
    <p class="input-field-help" :data-state="note.tone" :role="note.tone === 'error' ? 'alert' : 'status'">{{ note.text }}</p>
  </div>
</template>

<style scoped>
.record-save { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-8) var(--sp-12); }
.record-save p { margin: 0; }
</style>
