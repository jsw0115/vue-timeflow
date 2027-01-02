<script setup>
// 보고 양식 다섯 칸의 편집과 미리보기, 저장, 기본 양식으로 되돌리기(설계 4-5). 주간보고와 일일 보고가 함께 쓴다.
import { computed } from 'vue'
import RecordSave from './RecordSave.vue'
import TbButton from '../../design-system/components/TbButton.vue'
import TbModal from '../../design-system/components/TbModal.vue'
import { tr } from '../../store/locale'

// weekly는 { template, preview, phaseNote, resetTemplate }다. title·fields를 주지 않으면 주간보고 것이다
const props = defineProps({ weekly: { type: Object, required: true }, title: { type: String, default: '' }, fields: { type: Array, default: null } })
const emit = defineEmits(['close'])
// 자리표시는 글에 그대로 적는 이름이라 옮기지 않는다
const WEEKLY_FIELDS = [
  { key: 'body', label: '전체 글', marks: '{날짜} {이름} {주차} {연차} {공수} {작업} {차주}', rows: 9 },
  { key: 'project', label: '프로젝트 줄', marks: '{프로젝트} {단계} {단계공수}', rows: 2 },
  { key: 'sub', label: '하위 구분 줄', marks: '{하위}', rows: 2 },
  { key: 'item', label: '작업 줄', marks: '{작업}', rows: 2 },
  { key: 'detail', label: '세부 줄', marks: '{세부}', rows: 2 },
]
const shown = computed(() => props.fields ?? WEEKLY_FIELDS)
const template = computed(() => props.weekly.template)
const state = computed(() => template.value.state)
const problem = computed(() => (state.value.draft.body.trim() ? '' : tr('전체 글을 적어 주세요.')))
const conflictRows = (mine, latest) => shown.value.map(({ key, label }) => ({ key, label, mine: mine[key], latest: latest[key] }))
function close() {
  if (state.value.saving) return
  template.value.open(state.value.record) // 저장하지 않은 양식은 버린다
  emit('close')
}
</script>

<template>
  <TbModal :title="title || tr('주간보고 양식')" size="lg" :dirty="state.dirty" :locked="state.saving" @close="close">
    <div class="template-form">
      <p class="input-field-help">{{ tr('중괄호로 적은 자리에 기록이 들어가요. 그 줄의 값이 모두 비면 줄을 빼요.') }}</p>
      <label v-for="field in shown" :key="field.key" class="input-field">{{ tr(field.label) }}<textarea v-model="state.draft[field.key]" :rows="field.rows"></textarea><span class="input-field-help">{{ field.marks }}</span></label>
      <section>
        <h3>{{ tr('미리보기') }}</h3>
        <pre>{{ weekly.preview.text }}</pre>
        <p v-if="weekly.phaseNote" class="input-field-help" role="status">{{ weekly.phaseNote === 'loading' ? tr('단계와 단계 공수를 불러오는 중이에요.') : tr('단계를 불러오지 못해 글에 넣지 못했어요.') }}</p>
      </section>
      <RecordSave :record="template" :label="tr('양식 저장')" :problem="problem" :rows="conflictRows" />
    </div>
    <template #footer>
      <TbButton variant="ghost" :disabled="state.saving || (!state.record && !state.dirty)" :disabled-reason="tr('지금 기본 양식을 쓰고 있어요.')" @click="weekly.resetTemplate()">{{ tr('기본 양식으로 되돌리기') }}</TbButton>
      <TbButton @click="close">{{ state.dirty ? tr('취소') : tr('닫기') }}</TbButton>
    </template>
  </TbModal>
</template>

<style scoped>
.template-form { display: grid; gap: var(--sp-16); }
.template-form p { margin: 0; }
.template-form section { display: grid; gap: var(--sp-8); }
.template-form pre { margin: 0; padding: var(--sp-12); border: 1px solid var(--c-line); border-radius: var(--r-6); font-family: inherit; font-size: var(--type-body-sm-size); line-height: 1.6; white-space: pre-wrap; overflow-wrap: anywhere; }
</style>
