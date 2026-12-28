<!-- 최근 8주의 분류별 실제 시간 추이와, 8주 앞 같은 길이 기간과의 차이를 보인다(FD-40). -->
<script setup>
import { computed, ref } from 'vue'
import ShareSignIn from '../../components/share/ShareSignIn.vue'
import ReportTable from '../../components/workreport/ReportTable.vue'
import { session } from '../../features/auth/session.js'
import StatsBars from '../../features/stats/StatsBars.vue'
import { categoryName, categoryRange, isOpen } from '../../features/stats/periods.mjs'
import { formatMinutes, groupRows, periodChange, sourcePath, zoneText } from '../../features/stats/statsClient.mjs'
import { usePeriodStats } from '../../features/stats/usePeriodStats.js'
import { tr } from '../../store/locale'
import { today } from '../../store/plannerDate'

const range = computed(() => categoryRange(today.value))
// 앞 기간까지 한 번에 읽는다(16주라 367일 안이다)
const { stats, status, error, retry } = usePeriodStats(() => ({ from: range.value.previousFrom, to: range.value.to }))

const sum = (rows) => rows.reduce((total, row) => total + row.minutes, 0)
const inside = (from, to) => (stats.value?.sources.actual ?? []).filter((row) => row.date >= from && row.date <= to)
const current = computed(() => inside(range.value.from, range.value.to))
const previous = computed(() => inside(range.value.previousFrom, range.value.previousTo))

const CATS = computed(() => [...new Set([...current.value, ...previous.value].map((row) => row.category))]
  .map((label) => ({ label, name: categoryName(label, tr), minutes: sum(current.value.filter((row) => row.category === label)) }))
  .sort((a, b) => b.minutes - a.minutes))
const picked = ref(null)
const active = computed({
  get: () => (CATS.value.some((c) => c.label === picked.value) ? picked.value : CATS.value[0]?.label),
  set: (label) => { picked.value = label },
})
const name = computed(() => categoryName(active.value, tr))
const most = computed(() => Math.max(1, ...CATS.value.map((c) => c.minutes)))
const minutes = (value) => (value ? formatMinutes(value, tr) : tr('없음'))

const mine = computed(() => sum(current.value.filter((row) => row.category === active.value)))
const before = computed(() => sum(previous.value.filter((row) => row.category === active.value)))
const change = computed(() => {
  const { difference, ratio } = periodChange(mine.value, before.value)
  if (ratio === null) return tr('앞 기간에 기록이 없어 비교하지 않았어요')
  if (!difference) return tr('앞 기간과 같아요')
  const time = formatMinutes(Math.abs(difference), tr)
  return difference > 0 ? tr('앞 기간보다 {time} 많아요', { time }) : tr('앞 기간보다 {time} 적어요', { time })
})

const weeks = computed(() => {
  const { from, to, previousFrom } = range.value
  const rows = stats.value?.sources.actual ?? []
  // 첫 주의 '지난주 대비'에도 값이 있도록 앞 기간부터 묶고 뒤의 8주를 쓴다
  const own = groupRows(rows.filter((row) => row.category === active.value), 'week', previousFrom, to)
  const all = groupRows(rows, 'week', previousFrom, to)
  return own.map((week, i) => {
    const open = isOpen('week', week.from, today.value)
    const difference = week.minutes - (own[i - 1]?.minutes ?? 0)
    return {
      key: week.from, short: week.from.slice(5).replace('-', '/'), open, value: week.minutes,
      week: week.from + ' ~ ' + week.to,
      actual: minutes(week.minutes),
      diff: open ? tr('진행 중') : difference ? (difference > 0 ? '+' : '−') + formatMinutes(Math.abs(difference), tr) : tr('변화 없음'),
      total: minutes(all[i].minutes),
      link: !open && all[i].minutes ? sourcePath('actual', 'week', { from: week.from }) : '',
    }
  }).filter((week) => week.key >= from)
})
const columns = computed(() => [
  { key: 'week', label: tr('주') }, { key: 'actual', label: tr('{name} 실제 기록', { name: name.value }), num: true },
  { key: 'diff', label: tr('지난주 대비'), num: true }, { key: 'total', label: tr('전체 실제 기록'), num: true },
])
const bars = computed(() => weeks.value.map((w) => ({ key: w.key, short: w.short, actual: w.value })))
const barsLabel = computed(() => weeks.value.map((w) => `${w.week} ${w.actual}${w.open ? ' ' + tr('진행 중') : ''}`).join('; '))
</script>

<template>
  <ShareSignIn v-if="!session.userId" message="통계는 로그인한 계정의 기록으로 계산해요. 로그인하면 볼 수 있어요." />
  <p v-else-if="status === 'loading'" class="input-field-help" role="status">{{ tr('통계를 불러오는 중이에요.') }}</p>
  <section v-else-if="status === 'error'" class="card">
    <div class="empty-state" role="status"><p>{{ tr(error) }}</p><button type="button" class="button-secondary" @click="retry">{{ tr('다시 시도') }}</button></div>
  </section>
  <template v-else-if="stats">
    <p class="input-field-help">{{ tr('집계 기간') }} <span class="figure">{{ range.from + ' ~ ' + range.to }}</span> · {{ tr('앞 기간') }} <span class="figure">{{ range.previousFrom + ' ~ ' + range.previousTo }}</span> · {{ zoneText(stats, tr) }}</p>
    <p class="input-field-help">{{ tr('일정·계획 블록·실제 기록의 시간을 분류마다 더해요. 계획끼리, 실제 기록끼리 겹친 시간은 먼저 시작한 쪽에 한 번만 넣어요.') }}</p>
    <section v-if="!CATS.length" class="card"><p class="empty-state" role="status">{{ tr('최근 8주에는 실제 기록이 아직 없어요.') }}</p></section>
    <template v-else>
      <section class="card category-card">
        <div class="filter" role="group" :aria-label="tr('분류')">
          <button v-for="c in CATS" :key="c.label" type="button" :class="{ selected: active === c.label }" :aria-pressed="active === c.label" @click="active = c.label">{{ c.name }}</button>
        </div>
        <h3>{{ tr('{name} 시간 추이', { name }) }}</h3>
        <p><b class="figure">{{ minutes(mine) }}</b> · {{ change }}</p>
        <StatsBars :items="bars" :label="barsLabel" />
        <ReportTable :caption="tr('주별 실제 기록')" :columns="columns" :rows="weeks">
          <template #total="{ row }">
            <RouterLink v-if="row.link" :to="row.link" :aria-label="tr('{week} 전체 실제 기록 {time} 원본 보기', { week: row.week, time: row.total })">{{ row.total }}</RouterLink>
            <template v-else>{{ row.total }}</template>
          </template>
        </ReportTable>
      </section>

      <section class="card category-card">
        <h3>{{ tr('카테고리 비교') }}</h3>
        <div v-for="c in CATS" :key="c.label" class="rate-row">
          <button type="button" class="cat-compare" :class="{ selected: active === c.label }" :aria-pressed="active === c.label" @click="active = c.label">{{ c.name }}</button>
          <div class="progress" aria-hidden="true"><em :style="{ width: (c.minutes / most) * 100 + '%' }"></em></div>
          <b class="figure">{{ minutes(c.minutes) }}</b>
        </div>
      </section>
    </template>
  </template>
</template>

<style scoped>
.category-card { margin-top: var(--sp-16); }
.category-card a { display: inline-flex; align-items: center; min-height: var(--hit-min); color: inherit; text-decoration: underline; }
.category-card .filter { flex-wrap: wrap; width: fit-content; max-width: 100%; margin-bottom: var(--sp-16); }
</style>
