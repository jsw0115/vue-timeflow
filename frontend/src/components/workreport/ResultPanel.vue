<script setup>
// 실적 탭: 기간의 작업을 분류하고 옮기며, #번호로 결함·개선 건수를 센다(설계 11-3·11-4).
import { computed, nextTick, ref } from 'vue'
import CategoryEditor from './CategoryEditor.vue'
import PeriodPicker from './PeriodPicker.vue'
import RecordSave from './RecordSave.vue'
import ReportNotes from './ReportNotes.vue'
import ReportTable from './ReportTable.vue'
import ReportText from './ReportText.vue'
import TbStateView from '../../design-system/components/TbStateView.vue'
import { classify } from '../../features/work/classify.mjs'
import { defectStats } from '../../features/work/defectStats.mjs'
import { tr } from '../../store/locale'

const props = defineProps({ period: { type: Object, required: true }, records: { type: Object, required: true } })
const TYPES = { defect: '결함', improve: '개선', spec: '스펙', unclassified: '미분류' }
const root = ref(null)
const logs = computed(() => props.period.state.days?.logs ?? [])
const categories = computed(() => props.records.categories.state)
const defects = computed(() => props.records.defects.state)
const result = computed(() => (categories.value.draft ? classify({ logs: logs.value, config: categories.value.draft }) : null))
const stats = computed(() => (defects.value.draft ? defectStats({ logs: logs.value, picks: defects.value.draft.items }) : null))
const tasks = computed(() => result.value.groups.reduce((total, group) => total + group.items.length, 0))
const groupName = (group) => (group.categoryId === null ? tr('미분류') : group.name || tr('이름 없는 분류'))
const movedTo = (key) => categories.value.draft.moves.find((entry) => entry.key === key && categories.value.draft.categories.some((category) => category.id === entry.categoryId))?.categoryId ?? ''
async function onMove(key, categoryId) {
  props.records.move(key, categoryId)
  // 옮긴 작업은 다른 묶음에 새로 그려진다. 고르던 칸으로 포커스를 돌려준다
  await nextTick()
  ;[...(root.value?.querySelectorAll('select[data-task]') ?? [])].find((select) => select.dataset.task === key)?.focus()
}
const pickOf = (number) => defects.value.draft.items.find((entry) => String(entry.number) === number)?.type ?? ''

const titleOf = (key) => { try { return JSON.parse(key)[2] } catch { return key } }
const categoryLines = (draft) => draft.categories.map((entry) => `${entry.name}: ${[...entry.keywords, ...entry.names, tr('프로젝트 {n}개', { n: entry.projectIds.length })].join(', ')}`).join('\n')
const moveLines = (draft) => draft.moves.map((entry) => `${titleOf(entry.key)} → ${draft.categories.find((category) => category.id === entry.categoryId)?.name ?? ''}`).join('\n')
const categoryRows = (mine, latest) => [{ label: '분류', mine: categoryLines(mine), latest: categoryLines(latest) }, { label: '옮긴 작업', mine: moveLines(mine), latest: moveLines(latest) }]
const pickLines = (draft) => draft.items.map((entry) => `#${entry.number} ${tr(TYPES[entry.type])}`).join('\n')
const defectRows = (mine, latest) => [{ label: '고른 유형', mine: pickLines(mine), latest: pickLines(latest) }]
</script>

<template>
  <div ref="root" class="report-stack">
    <PeriodPicker :period="period">
      <ReportNotes :summary="period.summary" :removed="period.summary.removedLines" />
      <section class="report-section">
        <h3>{{ tr('실적 분류') }}</h3>
        <TbStateView v-if="categories.status === 'error'" state="error" :title="tr('분류를 불러오지 못했어요')" :body="tr('연결을 확인하고 다시 시도해 주세요.')" :action="{ label: tr('다시 시도'), onClick: () => records.categories.load() }" />
        <TbStateView v-else-if="categories.status !== 'ready'" state="loading" :title="tr('분류를 불러오는 중이에요')" />
        <template v-else>
          <CategoryEditor :period="period" :records="records" />
          <p v-if="!tasks" class="empty-state">{{ tr('이 기간에 분류할 작업이 없어요. 업무일지를 적거나 기간을 바꿔 주세요.') }}</p>
          <template v-for="group in result.groups" :key="group.categoryId ?? ''">
            <template v-if="group.items.length || group.missingNames.length">
              <h4>{{ groupName(group) }} <span class="num">{{ tr('{n}건', { n: group.items.length }) }}</span></h4>
              <ul class="result-list">
                <li v-for="task in group.items" :key="task.key">
                  <div class="result-text"><b>{{ task.title }}</b><small>{{ [task.projectName, task.sub, ...task.names].filter(Boolean).join(' · ') }}</small></div>
                  <div class="input-field"><select :value="movedTo(task.key)" :data-task="task.key" :aria-label="tr('{title} 분류', { title: task.title })" @change="onMove(task.key, $event.target.value)">
                    <option value="">{{ tr('자동 배정') }}</option>
                    <option v-for="category in categories.draft.categories" :key="category.id" :value="category.id">{{ category.name || tr('이름 없는 분류') }}</option>
                  </select></div>
                </li>
                <li v-for="name in group.missingNames" :key="`none-${name}`"><div class="result-text"><b>{{ name }}</b></div><span>{{ tr('기록 없음') }}</span></li>
              </ul>
            </template>
          </template>
          <RecordSave :record="records.categories" :label="tr('분류 저장')" :problem="records.categoryProblem()" :rows="categoryRows" />
          <ReportText v-if="tasks" :model-value="result.text" :label="tr('복사할 글')" />
        </template>
      </section>

      <section class="report-section">
        <h3>{{ tr('결함·개선') }}</h3>
        <TbStateView v-if="defects.status === 'error'" state="error" :title="tr('고른 유형을 불러오지 못했어요')" :body="tr('연결을 확인하고 다시 시도해 주세요.')" :action="{ label: tr('다시 시도'), onClick: () => records.defects.load() }" />
        <TbStateView v-else-if="defects.status !== 'ready'" state="loading" :title="tr('고른 유형을 불러오는 중이에요')" />
        <p v-else-if="!stats.rows.length" class="empty-state">{{ tr('완료하거나 진행 중인 작업에 적은 번호가 없어요. 작업이나 세부 줄에 #1234처럼 적으면 여기에 모여요. 예정인 작업의 번호는 세지 않아요.') }}</p>
        <template v-else>
          <p class="report-counts">{{ tr('결함 {defect}건 · 개선 {improve}건 · 스펙 {spec}건 · 미분류 {unclassified}건 · 재오픈 {reopened}건', stats.counts) }}</p>
          <ReportTable :caption="tr('번호별 유형과 처리일')" :columns="[{ key: 'number', label: tr('번호') }, { key: 'type', label: tr('유형') }, { key: 'reopened', label: tr('재오픈') }, { key: 'first', label: tr('처음 처리일') }, { key: 'last', label: tr('마지막 처리일') }, { key: 'pick', label: tr('유형 고르기') }]" :rows="stats.rows.map((row) => ({ ...row, key: row.number }))">
            <template #number="{ row }">#{{ row.number }}</template>
            <template #type="{ row }">{{ tr(TYPES[row.type]) }}</template>
            <template #reopened="{ row }">{{ row.reopened ? tr('재오픈') : '-' }}</template>
            <template #pick="{ row }"><span class="input-field"><select :value="pickOf(row.number)" :aria-label="tr('#{number} 유형', { number: row.number })" @change="records.pickDefect(row.number, $event.target.value)">
              <option value="">{{ tr('자동') }}</option>
              <option value="defect">{{ tr('결함') }}</option>
              <option value="improve">{{ tr('개선') }}</option>
              <option value="spec">{{ tr('스펙') }}</option>
            </select></span></template>
          </ReportTable>
          <RecordSave :record="records.defects" :label="tr('유형 저장')" :problem="records.defectProblem()" :rows="defectRows" />
        </template>
      </section>
    </PeriodPicker>
  </div>
</template>

<style scoped>
.result-list { display: grid; margin: 0; padding: 0; list-style: none; }
.result-list li { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-8) var(--sp-12); min-height: var(--row-height); padding: var(--sp-8) 0; border-bottom: 1px solid var(--c-line); }
.result-text { display: grid; flex: 1 1 220px; gap: var(--sp-2); min-width: 0; overflow-wrap: anywhere; }
.result-text small { color: var(--c-muted); font-size: var(--type-caption-size); }
</style>
