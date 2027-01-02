<script setup>
// 일일 보고 창: 적고 있는 업무일지로 만든 글의 미리보기·복사와 일일 양식 고치기(가져오기 설계 8-5). 두 창은 한 번에 하나만 연다.
import { computed, ref } from 'vue'
import ReportText from './ReportText.vue'
import TemplateDialog from './TemplateDialog.vue'
import TbButton from '../../design-system/components/TbButton.vue'
import TbModal from '../../design-system/components/TbModal.vue'
import TbStateView from '../../design-system/components/TbStateView.vue'
import { createWorkDaysClient } from '../../features/work/workDaysClient.mjs'
import { apiRequest } from '../../features/auth/apiRequest.js'
import { tr } from '../../store/locale'
import { DAILY_FIELDS, useDaily } from './useDaily.mjs'
import { reportName } from './useWeekly.mjs'

const props = defineProps({ log: { type: Object, required: true } })
const emit = defineEmits(['close'])
const daily = useDaily(createWorkDaysClient(apiRequest), () => ({ name: reportName(), log: props.log.current, day: props.log.day }))
// returned는 양식 창에서 돌아온 것이다. 그때는 연 단추였던 `양식 고치기`에 포커스를 둔다
const editing = ref(false), returned = ref(false)
const status = computed(() => daily.template.state.status)
const notes = computed(() => [
  props.log.dirty && tr('저장하기 전의 내용으로 만들었어요.'),
  props.log.day.state === 'needsSplit' && tr('프로젝트가 둘 이상이라 공수 줄을 뺐어요. 업무일지에서 공수를 나누면 들어가요.'),
  props.log.day.state === 'unknown' && tr('완료나 진행 중인 작업이 없어 공수 줄을 뺐어요.'),
  daily.report.removedLines && tr('비밀번호로 보이는 줄 {n}개를 뺐어요. 복사하기 전에 글을 읽어 주세요.', { n: daily.report.removedLines }),
].filter(Boolean))
function back() {
  editing.value = false
  returned.value = true
}
</script>

<template>
  <TemplateDialog v-if="editing" :weekly="daily" :title="tr('일일 보고 양식')" :fields="DAILY_FIELDS" @close="back" />
  <TbModal v-else :title="tr('일일 보고')" size="lg" @close="emit('close')">
    <TbStateView v-if="status === 'error'" state="error" :title="tr('일일 보고 양식을 불러오지 못했어요')" :body="tr('연결을 확인하고 다시 시도해 주세요.')" :action="{ label: tr('다시 시도'), onClick: () => daily.template.load() }" />
    <TbStateView v-else-if="status !== 'ready'" state="loading" :title="tr('일일 보고 양식을 불러오는 중이에요')" />
    <div v-else class="daily-report">
      <p v-for="note in notes" :key="note" class="input-field-help" role="status">{{ note }}</p>
      <ReportText :model-value="daily.report.text" :label="tr('일일 보고 글')">
        <TbButton :data-initial-focus="returned ? '' : undefined" @click="editing = true">{{ tr('양식 고치기') }}</TbButton>
      </ReportText>
    </div>
  </TbModal>
</template>

<style scoped>
.daily-report { display: grid; gap: var(--sp-8); min-width: 0; }
.daily-report > p { margin: 0; }
</style>
