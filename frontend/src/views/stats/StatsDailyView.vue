<!-- 고른 날의 계획·실제·집중 시간, 완료한 할 일, 분류별 계획과 실제를 보인다(FD-40). -->
<script setup>
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import AppIcon from '../../components/icons/AppIcon.vue'
import ShareSignIn from '../../components/share/ShareSignIn.vue'
import ReportTable from '../../components/workreport/ReportTable.vue'
import { donutBackground, groupSlices } from '../../design-system/donut.mjs'
import { session } from '../../features/auth/session.js'
import { addDays } from '../../features/quickInput/parseQuickInput.mjs'
import StatsBars from '../../features/stats/StatsBars.vue'
import { categoryName, planGapText } from '../../features/stats/periods.mjs'
import { EMPTY_TEXT, FIGURES, categoryShares, figureSummary, formatMinutes, periodText, zoneText } from '../../features/stats/statsClient.mjs'
import { usePeriodStats } from '../../features/stats/usePeriodStats.js'
import { tr } from '../../store/locale'
import { today } from '../../store/plannerDate'

const router = useRouter()
// 고르기 전에는 계정 오늘을 따라간다
const picked = ref(null)
watch(() => session.userId, () => { picked.value = null })
const date = computed(() => picked.value ?? today.value)
const move = (value) => { picked.value = !value || value === today.value ? null : value }
const { stats, status, error, retry } = usePeriodStats(() => ({ from: date.value, to: date.value }))

const figures = computed(() => FIGURES.map((figure) => figureSummary(stats.value, figure.key, tr)))
const minutes = (value) => (value ? formatMinutes(value, tr) : tr('없음'))
const categories = computed(() => categoryShares(stats.value).filter((c) => c.plannedMinutes || c.actualMinutes))
const rows = computed(() => categories.value.map((c) => ({
  key: c.category, name: categoryName(c.category, tr), plan: minutes(c.plannedMinutes), actual: minutes(c.actualMinutes),
  gap: planGapText(c.plannedMinutes, c.actualMinutes, tr),
})))
const columns = computed(() => [
  { key: 'name', label: tr('분류') }, { key: 'plan', label: tr('계획'), num: true }, { key: 'actual', label: tr('실제 기록'), num: true }, { key: 'gap', label: tr('차이') },
])
const bars = computed(() => categories.value.map((c) => ({ key: c.category, short: categoryName(c.category, tr), planned: c.plannedMinutes, actual: c.actualMinutes })))
const barsLabel = computed(() => rows.value.map((r) => tr('{name} 계획 {plan}, 실제 {actual}', { name: r.name, plan: r.plan, actual: r.actual })).join('; '))
const slices = computed(() => groupSlices(categories.value.map((c) => ({ label: c.category, value: c.actualMinutes }))))
const total = computed(() => formatMinutes(stats.value.actualMinutes, tr))
</script>

<template>
  <ShareSignIn v-if="!session.userId" message="통계는 로그인한 계정의 기록으로 계산해요. 로그인하면 볼 수 있어요." />
  <template v-else>
    <div class="stats-daily-tools">
      <!-- 주간·월간은 각각 카테고리 통계·비교 분석 화면으로 이동한다(기존 동작 유지) -->
      <div class="segmented-tab" role="group" :aria-label="tr('기간')">
        <button type="button" aria-pressed="true">{{ tr('일간') }}</button>
        <button type="button" aria-pressed="false" @click="router.push('/stats/category')">{{ tr('주간') }}</button>
        <button type="button" aria-pressed="false" @click="router.push('/stats/compare')">{{ tr('월간') }}</button>
      </div>
      <div class="day-nav">
        <button type="button" class="icon-button" :aria-label="tr('이전 날')" @click="move(addDays(date, -1))"><AppIcon name="chevronLeft" /></button>
        <div class="input-field"><input type="date" :aria-label="tr('날짜')" :value="date" @change="move($event.target.value)" /></div>
        <button type="button" class="icon-button" :aria-label="tr('다음 날')" @click="move(addDays(date, 1))"><AppIcon name="chevronRight" /></button>
        <button type="button" class="button-secondary" @click="move(null)">{{ tr('오늘') }}</button>
      </div>
    </div>

    <p v-if="status === 'loading'" class="input-field-help" role="status">{{ tr('통계를 불러오는 중이에요.') }}</p>
    <section v-else-if="status === 'error'" class="card">
      <div class="empty-state" role="status"><p>{{ tr(error) }}</p><button type="button" class="button-secondary" @click="retry">{{ tr('다시 시도') }}</button></div>
    </section>
    <template v-else-if="stats">
      <div class="metrics">
        <article v-for="f in figures" :key="f.key"><span>{{ f.label }}</span><b :class="f.empty ? 'figure-empty' : 'figure'">{{ f.text }}</b></article>
      </div>
      <p class="input-field-help">{{ tr('집계 기간') }} <span class="figure">{{ periodText(stats) }}</span> · {{ zoneText(stats, tr) }} · {{ tr('완료한 할 일은 기한이 이날인 것만 셌어요.') }}</p>
      <p class="input-field-help">{{ tr('일정·계획 블록·실제 기록의 시간을 분류마다 더해요. 계획끼리, 실제 기록끼리 겹친 시간은 먼저 시작한 쪽에 한 번만 넣어요.') }}</p>

      <section v-if="!rows.length" class="card"><p class="empty-state" role="status">{{ tr(EMPTY_TEXT) }}</p></section>
      <div v-else class="daily-grid">
        <section class="card">
          <h3>{{ tr('분류별 계획과 실제') }}</h3>
          <StatsBars :items="bars" :label="barsLabel" />
          <div class="chart-legend"><span><i class="swatch plan"></i>{{ tr('계획') }}</span><span><i class="swatch actual"></i>{{ tr('실제 기록') }}</span></div>
          <ReportTable :caption="tr('분류별 시간')" :columns="columns" :rows="rows" />
        </section>
        <section v-if="slices.length" class="card cat">
          <h3>{{ tr('카테고리 비중') }}</h3>
          <strong :style="{ background: donutBackground(slices) }" role="img" :aria-label="tr('합계 {time}', { time: total })">{{ total }}</strong>
          <ul class="legend-list">
            <li v-for="s in slices" :key="s.label" class="legend-row">
              <i :style="{ background: s.mark }" aria-hidden="true"></i><span>{{ categoryName(s.label, tr) }}</span><b>{{ formatMinutes(s.value, tr) }}</b>
            </li>
          </ul>
        </section>
      </div>
    </template>
  </template>
</template>

<style scoped>
.stats-daily-tools { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--sp-12); margin-bottom: var(--sp-16); }
.day-nav { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-8); }
.daily-grid { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 1fr); gap: var(--sp-16); margin-top: var(--sp-16); align-items: start; }
.daily-grid .legend-list { padding: 0; list-style: none; }
@media (max-width: 839.98px) { .daily-grid { grid-template-columns: minmax(0, 1fr); } }
</style>
