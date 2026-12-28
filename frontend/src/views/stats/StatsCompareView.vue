<!-- 계획과 실제 기록을 일 14일·주 8주·월 6개월로 비교한다(FD-40). -->
<script setup>
import { computed, ref } from 'vue'
import ShareSignIn from '../../components/share/ShareSignIn.vue'
import ReportTable from '../../components/workreport/ReportTable.vue'
import { session } from '../../features/auth/session.js'
import StatsBars from '../../features/stats/StatsBars.vue'
import { categoryName, compareRange, isOpen, planGapText } from '../../features/stats/periods.mjs'
import { categoryShares, formatMinutes, groupRows, periodText, sourcePath, zoneText } from '../../features/stats/statsClient.mjs'
import { usePeriodStats } from '../../features/stats/usePeriodStats.js'
import { tr } from '../../store/locale'
import { today } from '../../store/plannerDate'

const RANGES = [
  { key: 'day', label: '일별' },
  { key: 'week', label: '주별' },
  { key: 'month', label: '월별' },
]
const range = ref('week')
const period = computed(() => compareRange(range.value, today.value))
const { stats, status, error, retry } = usePeriodStats(() => period.value)

const minutes = (value) => (value ? formatMinutes(value, tr) : tr('없음'))
const empty = computed(() => !stats.value?.sources.planned.length && !stats.value?.sources.actual.length)
// 원본 목록은 주·월 전체만 받는다. 계획은 구간 경계를 넘는 일정에서 원본 합계와 달라질 수 있어 실제 기록만 잇는다
const link = (from, open, value) => (range.value !== 'day' && !open && value ? sourcePath('actual', range.value, { from }) : '')
const rows = computed(() => {
  const { from, to } = period.value
  const actual = groupRows(stats.value.sources.actual, range.value, from, to)
  return groupRows(stats.value.sources.planned, range.value, from, to).map((planned, i) => {
    const open = isOpen(range.value, planned.from, today.value)
    const name = range.value === 'day' ? planned.from : range.value === 'month' ? planned.from.slice(0, 7) : planned.from + ' ~ ' + planned.to
    return {
      key: planned.from, open, name,
      short: range.value === 'month' ? planned.from.slice(2, 7).replace('-', '/') : planned.from.slice(5).replace('-', '/'),
      planned: planned.minutes, spent: actual[i].minutes,
      plan: minutes(planned.minutes), actual: minutes(actual[i].minutes),
      gap: planned.minutes || actual[i].minutes ? planGapText(planned.minutes, actual[i].minutes, tr) : tr('없음'),
      actualLink: link(planned.from, open, actual[i].minutes),
    }
  })
})
const columns = computed(() => [
  { key: 'name', label: tr('기간') }, { key: 'plan', label: tr('계획'), num: true }, { key: 'actual', label: tr('실제 기록'), num: true }, { key: 'gap', label: tr('차이') },
])
const bars = computed(() => rows.value.map((r) => ({ key: r.key, short: r.short, planned: r.planned, actual: r.spent })))
const barsLabel = computed(() => rows.value.map((r) => tr('{name} 계획 {plan}, 실제 {actual}', { name: r.name, plan: r.plan, actual: r.actual })).join('; '))
const categories = computed(() => categoryShares(stats.value).filter((c) => c.plannedMinutes || c.actualMinutes).map((c) => ({
  key: c.category, name: categoryName(c.category, tr), plan: minutes(c.plannedMinutes), actual: minutes(c.actualMinutes),
  gap: planGapText(c.plannedMinutes, c.actualMinutes, tr),
})))
const categoryColumns = computed(() => [{ key: 'name', label: tr('분류') }, ...columns.value.slice(1)])
</script>

<template>
  <ShareSignIn v-if="!session.userId" message="통계는 로그인한 계정의 기록으로 계산해요. 로그인하면 볼 수 있어요." />
  <template v-else>
    <div class="page-tools">
      <div class="filter" role="group" :aria-label="tr('기간')">
        <button v-for="r in RANGES" :key="r.key" type="button" :class="{ selected: range === r.key }" :aria-pressed="range === r.key" @click="range = r.key">{{ tr(r.label) }}</button>
      </div>
    </div>

    <p v-if="status === 'loading'" class="input-field-help" role="status">{{ tr('통계를 불러오는 중이에요.') }}</p>
    <section v-else-if="status === 'error'" class="card">
      <div class="empty-state" role="status"><p>{{ tr(error) }}</p><button type="button" class="button-secondary" @click="retry">{{ tr('다시 시도') }}</button></div>
    </section>
    <template v-else-if="stats">
      <p class="input-field-help">{{ tr('집계 기간') }} <span class="figure">{{ periodText(stats) }}</span> · {{ zoneText(stats, tr) }}</p>
      <p class="input-field-help">{{ tr('일정·계획 블록·실제 기록의 시간을 분류마다 더해요. 계획끼리, 실제 기록끼리 겹친 시간은 먼저 시작한 쪽에 한 번만 넣어요.') }}</p>
      <section v-if="empty" class="card"><p class="empty-state" role="status">{{ tr('이 기간에는 계획과 실제 기록이 아직 없어요.') }}</p></section>
      <template v-else>
        <div class="metrics compare-metrics">
          <article><span>{{ tr('계획') }}</span><b :class="stats.plannedMinutes ? 'figure' : 'figure-empty'">{{ minutes(stats.plannedMinutes) }}</b></article>
          <article><span>{{ tr('실제 기록') }}</span><b :class="stats.actualMinutes ? 'figure' : 'figure-empty'">{{ minutes(stats.actualMinutes) }}</b></article>
          <article><span>{{ tr('차이') }}</span><b :class="{ 'figure-empty': !stats.plannedMinutes }">{{ planGapText(stats.plannedMinutes, stats.actualMinutes, tr) }}</b></article>
        </div>

        <section class="card compare-card">
          <h3>{{ tr('계획 대비 실제 · {range}', { range: tr(RANGES.find((r) => r.key === range).label) }) }}</h3>
          <StatsBars :items="bars" :label="barsLabel" />
          <div class="chart-legend"><span><i class="swatch plan"></i>{{ tr('계획') }}</span><span><i class="swatch actual"></i>{{ tr('실제 기록') }}</span></div>
          <ReportTable :caption="tr('기간별 계획과 실제')" :columns="columns" :rows="rows">
            <template #name="{ row }">{{ row.name }} <span v-if="row.open" class="tag">{{ tr('진행 중') }}</span></template>
            <template #actual="{ row }">
              <RouterLink v-if="row.actualLink" :to="row.actualLink" :aria-label="tr('{name} 실제 기록 {time} 원본 보기', { name: row.name, time: row.actual })">{{ row.actual }}</RouterLink>
              <template v-else>{{ row.actual }}</template>
            </template>
          </ReportTable>
          <p class="input-field-help">{{ tr('여러 날에 걸친 일정의 계획 시간은 시작한 날에 모두 넣었어요.') }}</p>
        </section>

        <section class="card compare-card">
          <ReportTable :caption="tr('분류별 차이')" :columns="categoryColumns" :rows="categories" />
        </section>
      </template>
    </template>
  </template>
</template>

<style scoped>
.compare-metrics { --metric-cols: 3; }
.compare-card { margin-top: var(--sp-16); }
.compare-card a { display: inline-flex; align-items: center; min-height: var(--hit-min); color: inherit; text-decoration: underline; }
</style>
