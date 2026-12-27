<script setup>
// 연간 플래너: 그 해의 집중 시간, 실행률, 최장 연속 기록과 열두 달 실행 히트맵.
// 로그인 상태는 집중 시간을 /api/stat/plan-actual, 실행률·날짜별 칸·연속 기록을 /api/stat/execution으로 계산한다(PR-19 UF-136, Q-40, FD-11). 시연용 예시는 로그아웃 상태에만 보인다.
// 완료한 D-Day 카드는 뺐다. D-Day에는 완료 상태가 없어 지난 날을 완료로 셀 수 없다.
import { computed } from 'vue'
import { cursor, today } from '../../store/plannerDate'
import { bodyLocale, tr, unit } from '../../store/locale'
import { formatDate } from '../../features/i18n/locale.mjs'
import { session } from '../../features/auth/session.js'
import { apiRequest } from '../../features/auth/apiRequest.js'
import { LEVELS as REAL_LEVELS, fetchExecution, rateLevel, yearRange } from '../../features/planner/executionRate.mjs'
import { longestStreak, useAccountData } from '../../features/planner/weekData.js'
import { createStatsClient, figureSummary } from '../../features/stats/statsClient.mjs'
import ListLoadState from '../../components/ListLoadState.vue'

const DEMO_LEVELS = ['기록 없음', '낮음', '보통', '높음']
const year = computed(() => cursor.value.getFullYear())
const range = () => yearRange(year.value)
const execution = useAccountData(() => year.value, () => { const { from, to } = range(); return fetchExecution(apiRequest, from, to) })
const stats = useAccountData(() => year.value, () => { const { from, to } = range(); return createStatsClient({ request: apiRequest }).period(from, to) })
const LEVELS = computed(() => (session.userId ? REAL_LEVELS : DEMO_LEVELS))
const focus = computed(() => stats.state.data && figureSummary(stats.state.data, 'focus', tr))
const rate = computed(() => execution.state.data?.totals.rate ?? null)
const streak = computed(() => longestStreak(execution.state.data?.days ?? []))
// 보는 해가 올해면 이번 달을 '진행 중', 그 뒤 달은 '예정'으로 둔다. 지난해는 모두 지난 달이다
const months = computed(() => {
  const thisMonth = today.value.slice(0, 7)
  return Array.from({ length: 12 }, (_, i) => {
    const month = year.value + '-' + String(i + 1).padStart(2, '0')
    const state = month < thisMonth ? 'past' : month === thisMonth ? 'current' : 'future'
    // 로그인 상태는 그 달의 날짜마다 한 칸(실행률 단계), 아니면 예시 단계를 달·칸 번호로 정해 화면이 흔들리지 않게 한다
    const cells = session.userId
      ? (execution.state.data?.days ?? []).filter((d) => Number(d.date.slice(5, 7)) === i + 1).map((d) => rateLevel(d.rate))
      : Array.from({ length: 14 }, (_, d) => (state === 'future' ? 0 : [3, 1, 2, 0, 1][(i * 7 + d * 3) % 5]))
    return { label: bodyLocale.value === 'ko' ? i + 1 + '월' : formatDate(new Date(year.value, i, 1), bodyLocale.value, { month: 'short' }), state, cells }
  })
})
</script>

<template>
  <!-- 기간 이동은 앱이 그리는 PlannerViewSettings 한 줄에 있다 -->
  <template v-if="session.userId">
    <p class="input-field-help planner-sample">{{ tr('집중 시간은 끝낸 집중 기록을 더한 값이에요. 실행률과 월별 칸은 계획 시간 중 실제 기록이 겹친 비율이고(칸 하나가 하루), 계획 없는 날은 실패로 세지 않아요.') }}</p>
    <ListLoadState :store="execution" loading="계정 기록을 불러오는 중이에요." failed="계정 기록을 불러오지 못했어요." />
    <ListLoadState :store="stats" loading="계정 기록을 불러오는 중이에요." failed="집중 시간을 불러오지 못했어요." />
  </template>
  <p v-else class="sample-label planner-sample">{{ tr('이 화면의 연간 수치·히트맵은 시연용 예시 데이터예요.') }} {{ tr('로그인하면 실행률을 계정 기록으로 계산해요.') }}</p>
  <div class="metrics">
    <template v-if="!session.userId">
      <article><span>{{ tr('{year}년 집중 시간', { year }) }}</span><b>612<small>{{ unit('시간') }}</small></b></article>
      <article><span>{{ tr('연간 실행률') }}</span><b>71<small>%</small></b></article>
      <article><span>{{ tr('최장 연속 기록') }}</span><b>23<small>{{ unit('일') }}</small></b></article>
    </template>
    <template v-else>
      <article v-if="stats.state.data"><span>{{ tr('{year}년 집중 시간', { year }) }}</span><b :class="{ 'figure-empty': focus.empty }">{{ focus.text }}</b></article>
      <template v-if="execution.state.data">
        <article><span>{{ tr('연간 실행률') }}</span><b>{{ rate == null ? '–' : rate }}<small v-if="rate != null">%</small></b></article>
        <article><span>{{ tr('최장 연속 기록') }}</span><b :class="{ 'figure-empty': !streak }">{{ streak ? tr('{n}일', { n: streak }) : tr('기록이 아직 없어요.') }}</b><p>{{ tr('실제 기록이 있는 날이 이 해 안에서 가장 길게 이어진 일수예요.') }}</p></article>
      </template>
    </template>
  </div>
  <section v-if="!session.userId || execution.state.data" class="card" aria-labelledby="year-heat-title">
    <div class="head">
      <div><h3 id="year-heat-title">{{ tr('월별 실행') }}</h3><p>{{ session.userId ? tr('칸 하나가 그 달의 하루예요') : tr('칸마다 그 달 2주 단위 기록이에요') }}</p></div>
      <ul class="heat-legend" :aria-label="tr('범례')">
        <li v-for="(name, level) in LEVELS" :key="level"><i class="heat-swatch" :class="'l' + level" aria-hidden="true"></i>{{ tr(name) }}</li>
      </ul>
    </div>
    <ol class="year-grid">
      <li v-for="m in months" :key="m.label" class="year-month" :class="m.state" :aria-current="m.state === 'current' ? 'date' : undefined">
        <span class="year-month-label">{{ m.label }}<small v-if="m.state === 'current'"> {{ tr('· 진행 중') }}</small><small v-else-if="m.state === 'future'"> {{ tr('· 예정') }}</small></span>
        <div class="year-cells" role="img" :aria-label="m.state === 'future' && !session.userId ? tr('{month} 예정', { month: m.label }) : tr('{month} 실행 높음 {high}칸, 보통 {mid}칸, 낮음 {low}칸', { month: m.label, high: m.cells.filter(c => c === 3).length, mid: m.cells.filter(c => c === 2).length, low: m.cells.filter(c => c === 1).length })">
          <i v-for="(level, d) in m.cells" :key="d" class="heat-swatch" :class="'l' + level"></i>
        </div>
      </li>
    </ol>
  </section>
</template>

<style scoped>
/* 완료한 D-Day 카드를 빼서 세 칸이다 */
.metrics { --metric-cols: 3; }
.planner-sample { display: block; margin: 0 0 var(--space-lg); }
.heat-legend { display: flex; flex-wrap: wrap; gap: var(--space-md); margin: 0; padding: 0; list-style: none; font-size: var(--type-caption-size); color: var(--color-body); }
.heat-legend li { display: flex; align-items: center; gap: var(--space-xs); }
.year-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: var(--space-lg); margin: var(--space-xl) 0 0; padding: 0; list-style: none; }
.year-month { display: grid; gap: var(--space-sm); padding: var(--space-lg); border: 1px solid transparent; border-radius: var(--radius-md); }
.year-month.current { border-color: var(--color-control-border); background: var(--color-card); box-shadow: inset 2px 0 0 var(--color-accent); }
.year-month.future { opacity: .6; }
.year-month-label { font-size: var(--type-body-sm-size); font-weight: 600; }
.year-month-label small { color: var(--color-muted); font-weight: 500; }
.year-cells { display: grid; grid-template-columns: repeat(7, 1fr); gap: 3px; }
.year-cells .heat-swatch { width: auto; aspect-ratio: 1; margin: 0; border-radius: var(--radius-xs); }
.year-cells .heat-swatch.l0 { background: var(--color-surface); box-shadow: inset 0 0 0 1px var(--color-hairline); }
</style>
