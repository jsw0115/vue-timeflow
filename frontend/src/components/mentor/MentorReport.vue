<script setup>
// 선배 글·답글·프로필 신고 단추와 사유 창. 대상이 바뀌면 부모가 key로 새로 만든다.
import { nextTick, ref } from 'vue'
import { apiRequest } from '../../features/auth/apiRequest.js'
import { createMentorClient, mentorErrorText } from '../../features/mentor/mentorClient.mjs'
import { REPORT_REASONS } from '../../features/mentor/mentorContent.mjs'
import { tr } from '../../store/locale'
import TbButton from '../../design-system/components/TbButton.vue'
import TbModal from '../../design-system/components/TbModal.vue'

const props = defineProps({
  targetKind: { type: String, required: true, validator: v => ['POST', 'REPLY', 'PROFILE'].includes(v) },
  targetId: { type: String, required: true },
})
const client = createMentorClient({ request: apiRequest })
const open = ref(false)
const reason = ref('')
const sending = ref(false)
const failure = ref('')
const result = ref('')
const done = ref(null)

function close() {
  if (sending.value) return
  open.value = false
  reason.value = failure.value = ''
}
async function submit() {
  if (sending.value || !reason.value) return
  sending.value = true
  failure.value = ''
  try {
    await client.report({ targetKind: props.targetKind, targetId: props.targetId, reason: reason.value })
    result.value = '신고를 접수했어요.'
    open.value = false
    // 창을 연 단추가 사라지므로 결과 글자로 포커스를 옮긴다
    await nextTick()
    done.value?.focus?.()
  } catch (error) {
    failure.value = mentorErrorText(error)
  } finally {
    sending.value = false
  }
}
</script>

<template>
  <span v-if="result" ref="done" class="mnt-meta" role="status" tabindex="-1">{{ tr(result) }}</span>
  <TbButton v-else variant="ghost" @click="open = true">{{ tr('신고') }}</TbButton>
  <TbModal v-if="open" size="sm" :title="tr('신고하기')" :locked="sending" @close="close">
    <fieldset class="mnt-group">
      <legend>{{ tr('신고 사유') }}</legend>
      <label v-for="value in REPORT_REASONS" :key="value" class="mnt-check"><input v-model="reason" type="radio" name="mentor-report" :value="value" />{{ tr(value) }}</label>
    </fieldset>
    <p v-if="failure" class="mnt-error" role="alert">{{ tr(failure) }}</p>
    <template #footer>
      <TbButton variant="ghost" @click="close">{{ tr('취소') }}</TbButton>
      <TbButton variant="primary" :loading="sending" :disabled="!reason" :disabled-reason="tr('신고 사유를 골라 주세요.')" @click="submit">{{ tr('신고 보내기') }}</TbButton>
    </template>
  </TbModal>
</template>
