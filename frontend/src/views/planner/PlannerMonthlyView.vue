<script setup>
// 월간 플래너: 이 달의 계획 대비 실행 히트맵, 요약, 카테고리 비중.
// 로그인 상태는 실행률·히트맵·최고 달성일을 /api/stat/execution으로, 비중을 그 달의 실제 기록(/api/stat/plan-actual)으로 그린다(PR-19 UF-136, Q-40, FD-11).
// 시연용 예시는 로그아웃 상태에만 보인다.
import { donutBackground, groupSlices } from '../../design-system/donut.mjs'
import { computed } from 'vue'
import { cursor, monthGrid, today } from '../../store/plannerDate'
import { bodyLocale, tr } from '../../store/locale'
import { formatDate } from '../../features/i18n/locale.mjs'
import { session } from '../../features/auth/session.js'
import { apiRequest } from '../../features/auth/apiRequest.js'
import { LEVELS as REAL_LEVELS, bestDay, fetchExecution, hoursText, monthRange, rateLevel } from '../../features/planner/executionRate.mjs'
import { categoryName, useAccountData } from '../../features/planner/weekData.js'
import { categoryShares, createStatsClient } from '../../features/stats/statsClient.mjs'
import ListLoadState from '../../components/ListLoadState.vue'

// 히트맵 단계는 색 진하기와 점 개수로 함께 보인다(DESIGN.md 2장 색만으로 구분하지 않는다)
const DEMO_LEVELS = ['기록 없음', '낮음', '보통', '높음']
const range = () => monthRange(cursor.value.getFullYear(), cursor.value.getMonth())
const execution = useAccountData(() => range().from, () => { const { from, to } = range(); return fetchExecution(apiRequest, from, to) })
const stats = useAccountData(() => range().from, () => { const { from, to } = range(); return createStatsClient({ request: apiRequest }).period(from, to) })
const LEVELS = computed(() => (session.userId ? REAL_LEVELS : DEMO_LEVELS))
const byDate = computed(() => new Map((execution.state.data?.days ?? []).map((d) => [d.date, d])))
const cells = computed(() => (session.userId ? monthGrid.value.map((d) => ({ ...d, level: d.out ? 0 : rateLevel(byDate.value.get(d.key)?.rate), info: byDate.value.get(d.key) })) : monthGrid.value))
const totals = computed(() => execution.state.data?.totals ?? null)
const best = computed(() => bestDay(execution.state.data?.days))
// 읽기 전이나 실패한 날은 계획이 없다고도 말하지 않는다
function cellLabel(d) {
  if (d.out) return undefined
  if (!session.userId) return tr('{day}일 실행 {level}', { day: d.date, level: tr(LEVELS.value[d.level]) })
  if (!d.info) return undefined
  return d.info.rate == null ? tr('{day}일 계획 없음', { day: d.date }) : tr('{day}일 실행률 {rate}%', { day: d.date, rate: d.info.rate })
}
// 요일 머리글(일요일부터). 2024-01-07은 일요일이다
const WEEK_HEAD = computed(() => Array.from({ length: 7 }, (_, i) => formatDate(new Date(2024, 0, 7 + i), bodyLocale.value, { weekday: 'short' })))
const hours = (minutes) => hoursText(minutes, tr)
// 카테고리 비중: 도넛과 범례에 같은 조각을 쓴다. 로그아웃 상태의 예시는 42·22·18·18이다
const DEMO_SHARES = [{ label: '업무', value: 42 }, { label: '공부', value: 22 }, { label: '건강', value: 18 }, { label: '휴식', value: 18 }]
const slices = computed(() => groupSlices(session.userId ? categoryShares(stats.state.data).map((c) => ({ label: c.category, value: c.actualMinutes })) : DEMO_SHARES))
const total = computed(() => slices.value.reduce((sum, c) => sum + c.value, 0))
const percent = (value) => (value / total.value < 0.01 ? tr('1% 미만') : Math.round((value / total.value) * 100) + '%')
</script>

<template>
  <!-- 기간 이동은 앱이 그리는 PlannerViewSettings 한 줄에 있다 -->
  <template v-if="session.userId">
    <p class="input-field-help planner-sample">{{ tr('실행률은 계획 시간(일정·계획 블록) 중 실제 기록이 겹친 시간의 비율이에요. 계획 밖에서 한 활동은 실패로 세지 않고 실제 활동 시간에만 넣어요.') }}</p>
    <ListLoadState :store="execution" loading="계정 기록을 불러오는 중이에요." failed="계정 기록을 불러오지 못했어요." />
  </template>
  <p v-else class="sample-label planner-sample">{{ tr('이 화면의 실행률·비중은 시연용 예시 데이터예요.') }} {{ tr('로그인하면 실행률을 계정 기록으로 계산해요.') }}</p>
  <div class="planner planner-month">
    <section class="card" aria-labelledby="month-heat-title">
      <div class="head">
        <div><h3 id="month-heat-title">{{ tr('계획 대비 실행') }}</h3><p>{{ tr('칸이 진하고 점이 많을수록 계획을 잘 지킨 날이에요') }}</p></div>
        <ul class="heat-legend" :aria-label="tr('범례')">
          <li v-for="(name, level) in LEVELS" :key="level"><i class="heat-swatch" :class="'l' + level" aria-hidden="true"></i>{{ tr(name) }}</li>
        </ul>
      </div>
      <div class="month-heat month-weekdays" aria-hidden="true">
        <span class="weekday" v-for="w in WEEK_HEAD" :key="w">{{ w }}</span>
      </div>
      <div class="month-heat" role="list">
        <div
          v-for="d in cells"
          :key="d.key"
          role="listitem"
          class="cell"
          :class="['heat-l' + d.level, { 'heat-out': d.out, today: d.key === today }]"
          :aria-label="d.out ? undefined : cellLabel(d)"
          :title="d.out ? undefined : cellLabel(d)"
        >
          <b>{{ d.date }}</b>
          <small v-if="!d.out && d.level" class="heat-dots" aria-hidden="true">{{ '•'.repeat(d.level) }}</small>
        </div>
      </div>
    </section>
    <div class="planner-month-side">
      <section v-if="!session.userId || totals" class="card" aria-labelledby="month-summary-title">
        <h3 id="month-summary-title">{{ tr('이 달 요약') }}</h3>
        <template v-if="session.userId">
          <p class="month-rate"><b class="figure">{{ totals.rate == null ? '–' : totals.rate }}<small v-if="totals.rate != null">%</small></b><span>{{ totals.rate == null ? tr('이 달은 계획이 없어요') : tr('이 달 실행률') }}</span></p>
          <div v-if="totals.rate != null" class="progress" role="img" :aria-label="tr('이 달 실행률 {rate}%', { rate: totals.rate })"><em :style="{ width: Math.min(100, totals.rate) + '%' }"></em></div>
          <dl class="month-facts">
            <div><dt>{{ tr('계획 시간') }}</dt><dd class="figure">{{ hours(totals.plannedMinutes) }}</dd></div>
            <div><dt>{{ tr('계획대로 한 시간') }}</dt><dd class="figure">{{ hours(totals.executedMinutes) }}</dd></div>
            <div><dt>{{ tr('실제 활동 시간') }}</dt><dd class="figure">{{ hours(totals.actualMinutes) }}</dd></div>
            <div><dt>{{ tr('최고 달성일') }}</dt><dd class="figure">{{ best ? tr('{day}일 ({rate}%)', { day: Number(best.date.slice(8)), rate: best.rate }) : tr('없음') }}</dd></div>
          </dl>
        </template>
        <template v-else>
          <p class="month-rate"><b class="figure">76<small>%</small></b><span>{{ tr('평균 실행률(예시)') }}</span></p>
          <div class="progress" role="img" :aria-label="tr('평균 실행률 예시 76%')"><em style="width: 76%"></em></div>
          <dl class="month-facts">
            <div><dt>{{ tr('최고 달성일') }}</dt><dd class="figure">{{ tr('12일 (92%)') }}</dd></div>
            <div><dt>{{ tr('연속 기록일') }}</dt><dd>{{ tr('9일째') }}</dd></div>
          </dl>
        </template>
      </section>
      <section class="card" aria-labelledby="month-cat-title">
        <h3 id="month-cat-title">{{ tr('카테고리 비중') }} <small v-if="!session.userId" class="sample-label">{{ tr('예시') }}</small></h3>
        <template v-if="session.userId">
          <p class="input-field-help">{{ tr('실제 기록 시간으로 나눈 비중이에요. 겹친 시간은 먼저 시작한 기록에 한 번만 넣어요.') }}</p>
          <ListLoadState :store="stats" loading="계정 기록을 불러오는 중이에요." failed="계정 기록을 불러오지 못했어요." />
          <p v-if="stats.state.loaded && !slices.length" class="input-field-help" role="status">{{ tr('이 달은 실제 기록이 없어요') }}</p>
        </template>
        <div v-if="slices.length" class="donut-wrap">
          <div class="donut" :style="{ background: donutBackground(slices) }" role="img" :aria-label="slices.map(c => `${categoryName(c.label)} ${percent(c.value)}`).join(', ')"><span class="figure">{{ tr('{n}개', { n: slices.length }) }}</span></div>
          <ul class="donut-legend">
            <li v-for="c in slices" :key="c.label"><i :style="{ background: c.mark }" aria-hidden="true"></i>{{ categoryName(c.label) }}<b class="figure">{{ percent(c.value) }}</b></li>
          </ul>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.planner-sample { display: block; margin: 0 0 var(--space-lg); }
.planner-month { grid-template-columns: minmax(0, 1fr) minmax(280px, 340px); align-items: start; }
.planner-month-side { display: grid; gap: var(--space-xl); }
.heat-legend { display: flex; flex-wrap: wrap; gap: var(--space-md); margin: 0; padding: 0; list-style: none; font-size: var(--type-caption-size); color: var(--color-body); }
.heat-legend li { display: flex; align-items: center; gap: var(--space-xs); }
.month-weekdays { margin: var(--space-xl) 0 var(--space-sm); }
.month-heat { grid-template-columns: repeat(7, minmax(0, 1fr)); }
.month-heat .cell { min-width: 0; overflow: hidden; }
@media (max-width: 600px) { .month-heat { gap: 3px; } .month-heat .cell { padding: 3px; } }
.heat-dots { letter-spacing: 1px; line-height: 1; }
.month-rate { display: flex; align-items: baseline; gap: var(--space-sm); margin: var(--space-lg) 0 var(--space-sm); }
.month-rate b { font-size: 1.75rem; font-weight: 500; color: var(--color-foreground); }
.month-rate small { font-size: var(--type-body-sm-size); }
.month-rate span { color: var(--color-body); font-size: var(--type-body-sm-size); }
.month-facts { display: grid; margin: var(--space-lg) 0 0; }
.month-facts > div { display: flex; justify-content: space-between; gap: var(--space-md); padding: var(--space-lg) 0; border-top: 1px solid var(--color-hairline); font-size: var(--type-body-sm-size); }
.month-facts dt { color: var(--color-body); }
.month-facts dd { margin: 0; font-weight: 600; }
@media (max-width: 1150px) { .planner-month { grid-template-columns: minmax(0, 1fr); } }
</style>
