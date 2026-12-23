<script setup>
// 공수 탭: 주차별·프로젝트별·기능별·단계별 표와 복사 글. 단가는 켠 사람에게만 보인다(설계 5-2·6-6·11-2·11-6).
import { computed, useId } from 'vue'
import PeriodPicker from './PeriodPicker.vue'
import RecordSave from './RecordSave.vue'
import ReportNotes from './ReportNotes.vue'
import ReportTable from './ReportTable.vue'
import ReportText from './ReportText.vue'
import TbButton from '../../design-system/components/TbButton.vue'
import { renderCost } from '../../features/work/costReport.mjs'
import { mdText } from '../../features/work/workSummary.mjs'
import { tr } from '../../store/locale'
import { wbsStore } from '../../store/wbs'

const props = defineProps({ period: { type: Object, required: true }, records: { type: Object, required: true } })
const totalHelp = useId(), switchId = useId()
const rates = computed(() => props.records.rates)
// 끄면 저장이 끝나기 전에도 감추고, 켜면 저장이 끝난 뒤에 보인다
const priced = computed(() => rates.value.state.record?.enabled === true && rates.value.state.draft?.enabled === true)
const summary = computed(() => props.period.summary)
const cost = computed(() => (summary.value ? renderCost({ summary: summary.value, from: props.period.state.from, to: props.period.state.to, rates: priced.value ? rates.value.state.record : null }) : null))
const worked = computed(() => summary.value?.projects.filter((project) => project.md > 0) ?? [])

const percent = (ratio) => (ratio == null ? '-' : `${ratio.toFixed(1)}%`)
const won = (amount) => (amount == null ? '-' : tr('{n}원', { n: amount.toLocaleString('ko-KR') }))
const weekColumns = computed(() => [{ key: 'week', label: tr('주차') }, ...worked.value.map((project) => ({ key: project.projectId, label: project.name, num: true })), { key: 'leave', label: tr('연차'), num: true }])
const weekRows = computed(() => props.period.weeks.map(({ key, label, summary: week }) => ({
  ...Object.fromEntries(worked.value.map(({ projectId }) => [projectId, mdText(week.projects.find((project) => project.projectId === projectId)?.md ?? 0)])),
  key, week: label, leave: mdText(week.leaveDays),
})))
const projectColumns = computed(() => [
  { key: 'name', label: tr('프로젝트') }, { key: 'md', label: 'MD', num: true },
  { key: 'all', label: tr('전체(연차 포함)'), num: true }, { key: 'net', label: tr('실투입(연차 제외)'), num: true },
  ...(priced.value ? [{ key: 'rate', label: tr('단가'), num: true }, { key: 'amount', label: tr('금액'), num: true }] : []),
])
const projectRows = computed(() => cost.value.rows.map((row) => ({ key: row.projectId, name: row.name, md: mdText(row.md), all: percent(row.ratioAll), net: percent(row.ratioWorked), ...(priced.value ? { rate: won(row.rate), amount: won(row.amount) } : {}) })))
const featureRows = computed(() => props.period.features.rows.map((row) => ({
  // '하위 구분 없음'은 계산 모듈이 붙인 이름이고 나머지는 사용자가 적은 글이다
  key: row.sub, sub: row.sub === '하위 구분 없음' ? tr('하위 구분 없음') : row.sub, md: mdText(row.md), projects: row.projects.map((project) => `${project.name} ${mdText(project.md)}`).join(', '),
})))
const phaseRows = computed(() => props.period.phases.rows.map((row) => ({ key: row.phaseId, project: summary.value.projects.find((project) => project.projectId === row.projectId)?.name, title: row.title, md: mdText(row.md) })))
const nameOf = (projectId) => summary.value?.projects.find((project) => project.projectId === projectId)?.name ?? projectId
const conflictRows = (mine, latest) => [...new Set([...Object.keys(mine.rates), ...Object.keys(latest.rates)])].map((projectId) => ({ key: projectId, label: nameOf(projectId), mine: String(mine.rates[projectId] ?? ''), latest: String(latest.rates[projectId] ?? '') }))
</script>

<template>
  <PeriodPicker :period="period">
    <p class="report-counts">{{ tr('근무일 {n}일', { n: summary.workdays }) }} · {{ tr('연차 {n}일', { n: mdText(summary.leaveDays) }) }}</p>
    <ReportNotes :summary="summary" :removed="cost.removedLines" />
    <p v-if="!summary.projects.length && !summary.leaveDays" class="empty-state">{{ tr('이 기간에 센 공수가 없어요. 업무일지를 적거나 기간을 바꿔 주세요.') }}</p>
    <template v-else>
      <section class="report-section">
        <h3>{{ tr('프로젝트별 공수') }}</h3>
        <label class="input-field total-field">{{ tr('총 공수(선택)') }}<input v-model="period.state.total" type="number" min="0" step="0.01" inputmode="decimal" :aria-describedby="totalHelp" /></label>
        <p :id="totalHelp" class="input-field-help" :data-state="summary.totalTooSmall ? 'error' : undefined" role="status">{{ summary.totalTooSmall ? tr('적은 총 공수가 기록보다 작아요.') : tr('적으면 비율을 이 값으로 나눠요. 저장하지 않고, 기간을 바꾸면 비워요.') }}</p>
        <ReportTable :caption="tr('프로젝트별 MD와 비율')" :columns="projectColumns" :rows="projectRows" />
        <p v-if="priced && cost.total != null" class="report-counts">{{ cost.rows.some((row) => row.amount == null) ? tr('합계 {amount} (단가를 넣은 프로젝트만)', { amount: won(cost.total) }) : tr('합계 {amount}', { amount: won(cost.total) }) }}</p>
        <p v-if="rates.state.status === 'error'" class="input-field-help" data-state="error" role="alert">{{ tr('금액 설정을 불러오지 못했어요.') }} <TbButton variant="ghost" @click="rates.load()">{{ tr('다시 시도') }}</TbButton></p>
        <div v-else class="amount-switch">
          <span :id="switchId">{{ tr('금액도 보기') }}</span>
          <button type="button" role="switch" class="toggle" :class="{ on: rates.state.draft?.enabled }" :aria-checked="rates.state.draft?.enabled === true" :aria-labelledby="switchId" :disabled="rates.state.status !== 'ready' || rates.state.saving" @click="records.toggleAmounts()"><em></em></button>
          <span>{{ rates.state.draft?.enabled ? tr('켜짐') : tr('꺼짐') }}</span>
          <p v-if="!priced && rates.state.failure" class="input-field-help" data-state="error" role="alert">{{ rates.state.record?.enabled ? tr('끈 설정을 저장하지 못했어요. 지금은 감췄지만 다시 열면 보일 수 있어요.') : tr('켠 설정을 저장하지 못했어요. 다시 시도해 주세요.') }}</p>
        </div>
        <template v-if="priced">
          <div class="rate-fields">
            <label v-for="project in summary.projects" :key="project.projectId" class="input-field">{{ tr('{name} 단가(MD당 원)', { name: project.name }) }}<input v-model="rates.state.draft.rates[project.projectId]" type="number" min="0" step="1" inputmode="numeric" /></label>
          </div>
          <p class="input-field-help">{{ tr('금액은 저장한 단가로 계산해요. 칸을 비우고 저장하면 단가를 지워요.') }}</p>
          <RecordSave :record="rates" :label="tr('단가 저장')" :problem="records.rateProblem()" :rows="conflictRows" />
        </template>
      </section>
      <section class="report-section">
        <h3>{{ tr('주차별 공수') }}</h3>
        <ReportTable :caption="tr('주차별 프로젝트 MD와 연차')" :columns="weekColumns" :rows="weekRows" />
      </section>
      <section class="report-section">
        <h3>{{ tr('기능별 공수') }}</h3>
        <ReportTable v-if="featureRows.length" :caption="tr('하위 구분별 MD')" :columns="[{ key: 'sub', label: tr('기능(하위 구분)') }, { key: 'md', label: 'MD', num: true }, { key: 'projects', label: tr('프로젝트별') }]" :rows="featureRows" />
        <p v-if="period.features.unsplit" class="report-counts">{{ tr('나누지 않음 {n}', { n: mdText(period.features.unsplit) }) }}</p>
        <p v-if="!featureRows.length && !period.features.unsplit" class="empty-state">{{ tr('기능별로 센 공수가 없어요. 업무일지의 하위 구분을 적으면 여기에 모여요.') }}</p>
      </section>
      <section class="report-section">
        <h3>{{ tr('단계별 공수') }}</h3>
        <p v-if="wbsStore.state.error" class="input-field-help" data-state="error" role="alert">{{ tr('WBS 단계를 불러오지 못했어요.') }} <TbButton variant="ghost" @click="wbsStore.reload()">{{ tr('다시 시도') }}</TbButton></p>
        <p v-else-if="wbsStore.state.loading" class="input-field-help" role="status">{{ tr('WBS 단계를 불러오는 중이에요.') }}</p>
        <template v-else>
          <ReportTable v-if="phaseRows.length" :caption="tr('WBS 단계별 MD')" :columns="[{ key: 'title', label: tr('단계') }, { key: 'project', label: tr('프로젝트') }, { key: 'md', label: 'MD', num: true }]" :rows="phaseRows" />
          <p v-else class="empty-state">{{ tr('단계로 센 공수가 없어요. WBS에서 프로젝트 바로 아래 작업에 시작일과 종료일을 넣어 주세요.') }}</p>
          <p v-if="period.phases.outside || period.phases.overlap" class="report-counts">{{ tr('단계 밖 {outside} · 단계 겹침 {overlap}', { outside: mdText(period.phases.outside), overlap: mdText(period.phases.overlap) }) }}</p>
        </template>
      </section>
      <section class="report-section">
        <h3>{{ tr('주요 작업') }}</h3>
        <template v-for="project in summary.projects" :key="project.projectId">
          <template v-if="project.titles.length"><h4>{{ project.name }}</h4><ul class="report-titles"><li v-for="title in project.titles" :key="title">{{ title }}</li></ul></template>
        </template>
      </section>
      <section class="report-section">
        <h3>{{ tr('공수 보고 글') }}</h3>
        <ReportText :model-value="cost.text" :label="tr('복사할 글')" />
      </section>
    </template>
  </PeriodPicker>
</template>

<style scoped>
.total-field { max-width: 240px; }
.amount-switch { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-8) var(--sp-12); min-height: var(--hit-min); }
.amount-switch p { margin: 0; }
.rate-fields { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: var(--sp-12); }
</style>
