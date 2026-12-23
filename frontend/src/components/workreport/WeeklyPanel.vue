<script setup>
// 주간보고 탭: 주 고르기 → 이번 주에 하기로 한 것 → 차주 계획 → 글 미리보기와 복사(설계 5-2).
import { ref, useId } from 'vue'
import ReportNotes from './ReportNotes.vue'
import ReportText from './ReportText.vue'
import TemplateDialog from './TemplateDialog.vue'
import WeekPlan from './WeekPlan.vue'
import { dateInput } from './dateInput.mjs'
import TbButton from '../../design-system/components/TbButton.vue'
import TbIconButton from '../../design-system/components/TbIconButton.vue'
import TbStateView from '../../design-system/components/TbStateView.vue'
import { addDays, weekLabel } from '../../features/work/workSummary.mjs'
import { tr } from '../../store/locale'

const props = defineProps({ weekly: { type: Object, required: true } })
const editing = ref(false)
const previewId = useId()
async function pickDate(event) {
  await props.weekly.moveTo(event.target.value)
  if (typed.value == null) event.target.value = props.weekly.state.monday // 옮기지 않기로 하면 보던 주로 되돌린다. 그새 다시 치고 있으면 둔다
}
const typed = ref(null), dateEvents = dateInput(pickDate, typed)
</script>

<template>
  <div class="week-pick">
    <TbIconButton icon="chevronLeft" :label="tr('이전 주')" :disabled="weekly.saving || !weekly.state.monday" @click="weekly.moveTo(addDays(weekly.state.monday, -7))" />
    <p class="week-name" aria-live="polite"><template v-if="weekly.state.monday"><b>{{ weekLabel(weekly.state.monday) }}</b> <span class="num">{{ weekly.state.monday }} ~ {{ weekly.sunday }}</span></template></p>
    <TbIconButton icon="chevronRight" :label="tr('다음 주')" :disabled="weekly.saving || !weekly.state.monday" @click="weekly.moveTo(addDays(weekly.state.monday, 7))" />
    <label class="input-field">{{ tr('주 고르기') }}<input type="date" max="9999-12-31" :value="typed ?? weekly.state.monday" :disabled="weekly.saving" v-on="dateEvents" /></label>
  </div>

  <TbStateView v-if="weekly.state.status === 'error'" state="error" :title="tr('주간보고에 쓸 자료를 불러오지 못했어요')" :body="tr('연결을 확인하고 다시 시도해 주세요.')" :action="{ label: tr('다시 시도'), onClick: () => weekly.load() }" />
  <TbStateView v-else-if="weekly.state.status !== 'ready'" state="loading" :title="tr('업무일지와 계획을 불러오는 중이에요')" />
  <template v-else>
    <WeekPlan :plan="weekly.current" :title="tr('이번 주에 하기로 한 것')" :save-label="tr('이번 주 계획 저장')" />
    <WeekPlan :plan="weekly.next" :title="tr('차주 계획')" :save-label="tr('차주 계획 저장')" />
    <section class="report-section" :aria-labelledby="previewId">
      <h3 :id="previewId">{{ tr('주간보고 글') }}</h3>
      <ReportNotes :summary="weekly.summary" :removed="weekly.report.removedLines" />
      <p v-if="weekly.phaseNote" class="input-field-help" role="status">{{ weekly.phaseNote === 'loading' ? tr('단계와 단계 공수를 불러오는 중이에요.') : tr('단계를 불러오지 못해 글에 넣지 못했어요.') }} <TbButton v-if="weekly.phaseNote === 'failed'" variant="ghost" @click="weekly.retryPhases()">{{ tr('다시 시도') }}</TbButton></p>
      <ReportText v-model="weekly.text" :label="tr('미리보기(고칠 수 있어요)')" editable>
        <TbButton @click="editing = true">{{ tr('양식 바꾸기') }}</TbButton>
        <TbButton :disabled="weekly.state.override == null" :disabled-reason="tr('고친 내용이 없어요.')" @click="weekly.regenerate()">{{ tr('다시 만들기') }}</TbButton>
      </ReportText>
      <p v-if="weekly.state.override != null" class="input-field-help" role="status">{{ tr('고친 글이에요. 계획이나 양식을 바꿔도 이 글은 그대로예요. 고친 글은 저장하지 않으니 복사해 두세요.') }}</p>
    </section>
    <TemplateDialog v-if="editing" :weekly="weekly" @close="editing = false" />
  </template>
</template>

<style scoped>
.week-pick { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-8) var(--sp-12); }
.week-name { margin: 0; }
.week-name span { color: var(--c-muted); font-size: var(--type-body-sm-size); }
</style>
