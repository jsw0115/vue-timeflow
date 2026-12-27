<script setup>
// 글·댓글·채팅 메시지·이용자를 신고하는 창. 사유를 고르고 필요하면 설명을 더한다. 보내는 일은 부모가 준 submit이 한다(IMP-101).
import { computed, ref, useId } from 'vue'
import TbModal from '../design-system/components/TbModal.vue'
import TbButton from '../design-system/components/TbButton.vue'
import { DETAIL_LIMIT, REPORT_REASONS, canReport, reportText } from '../features/legal/reportReasons.mjs'
import { tr } from '../store/locale'

const props = defineProps({
  title: { type: String, required: true },
  quote: { type: String, default: '' },
  // 운영자에게 무엇을 보내는지
  note: { type: String, required: true },
  submit: { type: Function, required: true },
})
const emit = defineEmits(['close', 'sent'])
const formId = useId(), noteId = useId(), errorId = useId()
const kind = ref(''), detail = ref(''), error = ref(''), busy = ref(false)
const ready = computed(() => canReport(kind.value, detail.value))
async function send() {
  if (busy.value || !ready.value) return
  busy.value = true
  error.value = ''
  try { await props.submit(reportText(kind.value, detail.value)); emit('sent') } catch (e) { error.value = e?.message || '신고를 보내지 못했어요. 다시 시도해 주세요.' } finally { busy.value = false }
}
const close = () => { if (!busy.value) emit('close') }
</script>

<template>
  <TbModal :title="title" size="sm" :dirty="!!(kind || detail.trim())" :locked="busy" @close="close">
    <form :id="formId" class="report-form" @submit.prevent="send">
      <blockquote v-if="quote" class="report-quote">{{ quote }}</blockquote>
      <fieldset class="report-reasons" :aria-describedby="noteId">
        <legend>{{ tr('무엇이 문제인가요?') }}</legend>
        <label v-for="reason in REPORT_REASONS" :key="reason"><input v-model="kind" type="radio" :name="formId" :value="reason" /><span>{{ tr(reason) }}</span></label>
      </fieldset>
      <label class="input-field">{{ kind === '기타' ? tr('설명') : tr('설명(선택)') }}<textarea v-model="detail" rows="2" :maxlength="DETAIL_LIMIT" :required="kind === '기타'" :aria-invalid="error ? 'true' : undefined" :aria-describedby="error ? errorId : undefined"></textarea></label>
      <p :id="noteId" class="form-note">{{ note }}</p>
      <p v-if="error" :id="errorId" class="input-field-help" data-state="error" role="alert">{{ tr(error) }}</p>
    </form>
    <template #footer>
      <TbButton variant="secondary" :disabled="busy" @click="close">{{ tr('취소') }}</TbButton>
      <TbButton type="submit" :form="formId" :disabled="!ready" :loading="busy">{{ tr('신고하기') }}</TbButton>
    </template>
  </TbModal>
</template>

<style scoped>
.report-form { display: grid; gap: var(--sp-16); }
.report-form .form-note, .report-form .input-field-help { margin: 0; }
.report-quote { max-height: 8em; margin: 0; padding: var(--sp-12); border-radius: var(--r-6); background: var(--c-surface-sunken); overflow-y: auto; white-space: pre-wrap; overflow-wrap: anywhere; }
.report-reasons { display: grid; margin: 0; padding: 0; border: 0; }
.report-reasons legend { padding: 0; margin-bottom: var(--sp-4); font-size: var(--t-label-size); font-weight: 600; }
.report-reasons label { display: flex; flex-direction: row; align-items: center; gap: var(--sp-12); min-height: var(--hit-min); margin: 0; font-size: var(--t-body-size); font-weight: 400; cursor: pointer; }
.report-reasons label + label { border-top: 1px solid var(--c-line); }
.report-reasons input { flex: none; width: 20px; height: 20px; margin: 0; accent-color: var(--c-ink); }
</style>
