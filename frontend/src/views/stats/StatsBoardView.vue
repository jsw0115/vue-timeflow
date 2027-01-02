<script setup>
import { CATEGORY_COLORS, donutBackground, groupSlices } from '../../design-system/donut.mjs'
import { bodyLocale, tr } from '../../store/locale'
import { formatDate } from '../../features/i18n/locale.mjs'
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { appearance } from '../../store/appearance'
import TbButton from '../../design-system/components/TbButton.vue'
import TbModal from '../../design-system/components/TbModal.vue'
import { session } from '../../features/auth/session.js'
import { apiRequest } from '../../features/auth/apiRequest.js'
import { statsClient } from '../../features/stats/stats.js'
import { FIGURES, RANGES as SERVER_RANGES, categoryShares, figureSummary, formatMinutes, groupRows, sourcePath, statsErrorText } from '../../features/stats/statsClient.mjs'
import { FOCUS_WEEKS, ITEM_LABELS, WEEK_FOCUS_TARGET, godlifeScore, goldenHour, hourTotals, longestRun, routineRates, routinesWithHistory, useLoad, weekdayTotals } from '../../features/stats/godlife.mjs'
import { accountToday, addDays } from '../../features/quickInput/parseQuickInput.mjs'
import {
  STATS_CATALOG,
  statsState,
  toggleStatsPortlet,
  moveStatsPortlet,
  resetStatsPortlets,
} from '../../store/statsPortlets'
import PageActions from '../../components/PageActions.vue'

/**
 * 통계 보드 — 포틀릿을 사용자가 직접 켜고 끄고 순서를 바꾼다. 바꾼 구성은 이 브라우저에 저장한다.
 * 모든 수치는 로그인 계정의 실제 기록이다. 로그아웃이면 예시 대신 로그인 안내만 보인다.
 */
const RANGES = ['이번 주', '이번 달', '올해']
const range = ref('이번 주')
const showConfig = ref(false)

// 점수 숨기기(UF-136)를 켜면 갓생 점수 포틀릿을 빼고 보인다. 저장된 구성은 바꾸지 않는다
const visible = computed(() => statsState.portlets.filter((p) => p.visible && !(appearance.hideScores && p.id === 'godlifeScore')))

// 모든 포틀릿은 고른 기간의 로그인 계정 기록만 보인다. 루틴 이력과 실제 기록은 그것을 쓰는 포틀릿이 켜져 있을 때만 읽는다
const router = useRouter()
const serverRange = computed(() => SERVER_RANGES.find((r) => r.label === range.value)?.id ?? 'week')
const account = () => session.userId || ''
const period = useLoad(() => account() && `${account()}|${serverRange.value}`, () => statsClient.dashboard(serverRange.value))
const stats = computed(() => period.data)
const shows = (...ids) => visible.value.some((p) => ids.includes(p.id))
const routines = useLoad(
  () => (stats.value && shows('routineRate', 'godlifeScore') ? `${account()}|${stats.value.from}|${stats.value.to}` : ''),
  () => routinesWithHistory(apiRequest, stats.value.from, stats.value.to),
)
const recordings = useLoad(() => (shows('hourHeat') ? account() : ''), () => apiRequest('/api/planner/recordings'))

const figures = computed(() => FIGURES.map((f) => figureSummary(stats.value, f.key, tr)))
function openSource(key) {
  router.push(sourcePath(key, serverRange.value, stats.value))
}

const time = (minutes) => formatMinutes(minutes, tr)
// 사용자가 지은 분류 이름은 번역하지 않는다
const categoryName = (label) => (label === '그 외' || Object.prototype.hasOwnProperty.call(CATEGORY_COLORS, label) ? tr(label) : label)
const slices = computed(() => groupSlices(categoryShares(stats.value).map((c) => ({ label: c.category, value: c.actualMinutes }))))
const sliceTotal = computed(() => slices.value.reduce((sum, c) => sum + c.value, 0))
const percent = (value, total) => (value / total < 0.01 ? tr('1% 미만') : Math.round((value / total) * 100) + '%')

const planRows = computed(() => {
  const rows = categoryShares(stats.value).filter((c) => c.plannedMinutes || c.actualMinutes)
  const max = Math.max(...rows.flatMap((c) => [c.plannedMinutes, c.actualMinutes]))
  return rows.map((c) => ({ ...c, planWidth: (c.plannedMinutes / max) * 100 + '%', actualWidth: (c.actualMinutes / max) * 100 + '%' }))
})

// 요일·날짜·달 이름은 본문 언어로 보인다. 2024-01-01은 월요일이다
const dateText = (date, options) => formatDate(new Date(date + 'T12:00:00'), bodyLocale.value, options)
const BUCKETS = {
  week: ['day', { weekday: 'short' }],
  month: ['week', { month: 'numeric', day: 'numeric' }],
  year: ['month', { month: 'short' }],
}
function bars(rows, text) {
  const max = Math.max(1, ...rows.map((r) => r.value))
  return rows.map((r) => ({ ...r, height: (r.value / max) * 100 + '%', text: text(r.value) }))
}
function bucketBars(rows, to, text) {
  const [unit, options] = BUCKETS[serverRange.value]
  return bars(groupRows(rows, unit, stats.value.from, to).map((b) => ({ label: dateText(b.from, options), value: b.minutes })), text)
}
const charts = computed(() => {
  const { from, to, timeZone, dayStartHour, sources, totalTasks } = stats.value
  const today = accountToday({ timeZone, startHour: dayStartHour })
  // 아직 오지 않은 구간을 0분으로 그리면 줄어든 것처럼 보인다
  const passed = today < to ? today : to
  const focusTotal = sources.focus.reduce((sum, r) => sum + r.minutes, 0)
  const done = sources.tasks.filter((r) => r.done && r.date).map((r) => ({ date: r.date, minutes: 1 }))
  return {
    weekdayBar: {
      empty: sources.actual.length ? '' : tr('이 기간에 실제 기록이 없어요. 플래너에서 실제 기록을 남기면 여기에 보여요.'),
      summary: tr('합계 {time}', { time: time(sources.actual.reduce((sum, r) => sum + r.minutes, 0)) }),
      bars: bars(weekdayTotals(sources.actual).map((value, i) => ({ label: dateText(addDays('2024-01-01', i), { weekday: 'short' }), value })), time),
      note: tr('실제 기록 시간을 요일별로 더했어요.'),
    },
    focusTrend: {
      empty: sources.focus.length && from <= passed ? '' : tr('이 기간에 집중 기록이 없어요. 집중 시간을 기록하면 여기에 보여요.'),
      summary: tr('합계 {time}', { time: time(focusTotal) }),
      bars: sources.focus.length && from <= passed ? bucketBars(sources.focus, passed, time) : [],
      note: tr('합계 {time} · 아직 오지 않은 날은 빼고 보여요.', { time: time(focusTotal) }),
    },
    taskThroughput: {
      empty: totalTasks ? '' : tr('이 기간에 마감인 할 일이 없어요. 할 일에 마감일을 정하면 여기에 보여요.'),
      summary: tr('{n}개', { n: done.length }),
      bars: bucketBars(done, to, (n) => tr('{n}개', { n })),
      note: tr('마감일이 이 기간인 할 일 중 완료한 수예요. 완료한 날이 아니라 마감일에 놓아요.'),
    },
  }
})

const streak = computed(() => {
  const dates = stats.value.sources.actual.map((r) => r.date)
  return { days: new Set(dates).size, longest: longestRun(dates) }
})

const hours = computed(() => (recordings.data ? hourTotals(recordings.data, stats.value) : null))
const golden = computed(() => (hours.value ? goldenHour(hours.value) : null))
const heatMax = computed(() => Math.max(1, ...(hours.value?.minutes ?? [])))

const rates = computed(() => (routines.data ? routineRates(routines.data, stats.value.from, stats.value.to) : []))
const score = computed(() => (routines.data ? godlifeScore(stats.value, routines.data, FOCUS_WEEKS[serverRange.value]) : null))
</script>

<template>
  <div class="page-tools">
    <div class="filter" role="group" :aria-label="tr('기간')">
      <button v-for="r in RANGES" :key="r" :class="{ selected: range === r }" :aria-pressed="range === r" @click="range = r">{{ tr(r) }}</button>
    </div>
    <span class="form-note" style="margin: 0">
      {{ tr('포틀릿 {n}개', { n: visible.length }) }}
    </span>
    <PageActions><button class="primary" @click="showConfig = true">{{ tr('포틀릿 구성') }}</button></PageActions>
  </div>

  <section v-if="!session.userId" class="card empty-state">
    <p>{{ tr('로그인하면 내 계정의 실제 기록으로 계산한 수치를 볼 수 있어요. 수치를 누르면 그 수치를 만든 기록이 보여요.') }}</p>
    <TbButton variant="primary" to="/auth/login">{{ tr('로그인') }}</TbButton>
  </section>
  <section v-else-if="period.loading" class="card empty-state" role="status">
    <p>{{ tr('수치를 불러오는 중이에요.') }}</p>
  </section>
  <section v-else-if="period.error" class="card empty-state" role="alert">
    <p>{{ tr(statsErrorText(period.error)) }}</p>
    <button type="button" class="button-secondary" @click="period.reload">{{ tr('다시 시도') }}</button>
  </section>
  <div v-else-if="stats" class="stats-board">
    <template v-for="p in visible" :key="p.id">
      <!-- 한눈에 보기 -->
      <section v-if="p.id === 'summary'" class="card stats-portlet wide">
        <h3>{{ tr(STATS_CATALOG.summary.title) }}</h3>
        <div class="stat-figures">
          <button v-for="f in figures" :key="f.key" type="button" class="stat-figure" @click="openSource(f.key)">
            <span>{{ f.label }}</span>
            <b :class="f.empty ? 'stat-figure-empty' : 'figure'">{{ f.text }}</b>
            <small>{{ tr('기록 {n}건 · 원본 보기', { n: f.count }) }}</small>
          </button>
        </div>
        <p class="input-field-help stat-meta">{{ tr('집계 기간') }} <span class="figure">{{ figures[0].period }}</span> · {{ figures[0].zone }}</p>
      </section>

      <!-- 카테고리 도넛 -->
      <section v-else-if="p.id === 'categoryDonut'" class="card stats-portlet">
        <h3>{{ tr(STATS_CATALOG.categoryDonut.title) }}</h3>
        <p v-if="!slices.length" class="empty-state">{{ tr('이 기간에 실제 기록이 없어요. 플래너에서 실제 기록을 남기면 여기에 보여요.') }}</p>
        <div v-else class="donut-wrap">
          <div class="donut" :style="{ background: donutBackground(slices) }">
            <span class="figure">{{ sliceTotal < 60 ? sliceTotal + 'm' : Math.floor(sliceTotal / 60) + 'h' }}</span>
          </div>
          <ul class="donut-legend">
            <li v-for="c in slices" :key="c.label">
              <i :style="{ background: c.mark }"></i>{{ categoryName(c.label) }}
              <b class="figure">{{ percent(c.value, sliceTotal) }}</b>
            </li>
          </ul>
        </div>
      </section>

      <!-- 요일별 패턴 · 집중 시간 추이 · 할 일 처리량 -->
      <section v-else-if="charts[p.id]" class="card stats-portlet">
        <h3>{{ tr(STATS_CATALOG[p.id].title) }}</h3>
        <p v-if="charts[p.id].empty" class="empty-state">{{ charts[p.id].empty }}</p>
        <template v-else>
          <div class="chart" role="img" :aria-label="tr(STATS_CATALOG[p.id].title) + ' · ' + charts[p.id].summary">
            <div v-for="(c, i) in charts[p.id].bars" :key="i"><b :style="{ height: c.height }"></b><small>{{ c.label }}</small></div>
          </div>
          <details class="chart-values">
            <summary>{{ tr('값 보기') }}</summary>
            <ul><li v-for="(c, i) in charts[p.id].bars" :key="i">{{ c.label }} {{ c.text }}</li></ul>
          </details>
          <p class="form-note">{{ charts[p.id].note }}</p>
        </template>
      </section>

      <!-- 시간대 히트맵 -->
      <section v-else-if="p.id === 'hourHeat'" class="card stats-portlet wide">
        <h3>{{ tr(STATS_CATALOG.hourHeat.title) }}</h3>
        <p v-if="recordings.loading" class="form-note" role="status">{{ tr('실제 기록을 불러오는 중이에요.') }}</p>
        <p v-else-if="recordings.error" class="input-field-help" data-state="error" role="alert">{{ tr(statsErrorText(recordings.error)) }} <button type="button" class="button-secondary" @click="recordings.reload">{{ tr('다시 시도') }}</button></p>
        <p v-else-if="!hours?.total" class="empty-state">{{ tr('이 기간에 끝낸 실제 기록이 없어요. 플래너에서 실제 기록을 남기면 여기에 보여요.') }}</p>
        <template v-else>
          <div class="heat-row" role="img" :aria-label="tr(STATS_CATALOG.hourHeat.title) + ' · ' + tr('합계 {time}', { time: time(hours.total) })">
            <i v-for="(m, h) in hours.minutes" :key="h" :style="{ opacity: 0.12 + (m / heatMax) * 0.88 }" :title="tr('{h}시 · {v}', { h, v: time(m) })"></i>
          </div>
          <div class="heat-axis" aria-hidden="true"><span>{{ tr('0시') }}</span><span>{{ tr('6시') }}</span><span>{{ tr('12시') }}</span><span>{{ tr('18시') }}</span><span>{{ tr('23시') }}</span></div>
          <details class="chart-values">
            <summary>{{ tr('값 보기') }}</summary>
            <ul><template v-for="(m, h) in hours.minutes" :key="h"><li v-if="m">{{ tr('{h}시 · {v}', { h, v: time(m) }) }}</li></template></ul>
          </details>
          <p class="form-note">{{ golden === null ? tr('기록한 날이 3일, 합계 3시간이 되면 가장 많이 기록한 시각을 알려 드려요.') : tr('{hour}에 기록이 가장 많았어요.', { hour: tr('{h}시', { h: golden }) }) }} {{ tr('끝낸 실제 기록의 시각으로 계산해요.') }}</p>
        </template>
      </section>

      <!-- 계획 대비 실제 -->
      <section v-else-if="p.id === 'planVsActual'" class="card stats-portlet">
        <h3>{{ tr(STATS_CATALOG.planVsActual.title) }}</h3>
        <p v-if="!planRows.length" class="empty-state">{{ tr('이 기간에 계획이나 실제 기록이 없어요. 플래너에 남기면 여기에 보여요.') }}</p>
        <template v-else>
          <div v-for="c in planRows" :key="c.category" class="plan-row">
            <span>{{ categoryName(c.category) }}<small>{{ tr('계획 {plan} · 실제 기록 {actual}', { plan: time(c.plannedMinutes), actual: time(c.actualMinutes) }) }}</small></span>
            <span class="plan-bars" aria-hidden="true"><i :style="{ width: c.planWidth }"></i><b :style="{ width: c.actualWidth }"></b></span>
          </div>
          <div class="chart-legend"><span><i class="swatch plan"></i>{{ tr('계획') }}</span><span><i class="swatch actual"></i>{{ tr('실제 기록') }}</span></div>
        </template>
      </section>

      <!-- 연속 기록 -->
      <section v-else-if="p.id === 'streak'" class="card stats-portlet">
        <h3>{{ tr(STATS_CATALOG.streak.title) }}</h3>
        <p v-if="!streak.days" class="empty-state">{{ tr('이 기간에 실제 기록이 없어요. 플래너에서 실제 기록을 남기면 여기에 보여요.') }}</p>
        <template v-else>
          <div class="metrics" style="--metric-cols: 2; margin-top: 12px">
            <article><span>{{ tr('기록한 날') }}</span><b class="figure">{{ tr('{n}일', { n: streak.days }) }}</b></article>
            <article><span>{{ tr('최장 연속') }}</span><b class="figure">{{ tr('{n}일', { n: streak.longest }) }}</b></article>
          </div>
          <p class="form-note">{{ tr('고른 기간 안의 실제 기록으로 세요.') }}</p>
        </template>
      </section>

      <!-- 루틴 달성률 · 갓생 점수는 루틴 이력을 함께 쓴다 -->
      <section v-else-if="p.id === 'routineRate' || p.id === 'godlifeScore'" class="card stats-portlet">
        <h3>{{ tr(STATS_CATALOG[p.id].title) }}</h3>
        <p v-if="routines.loading" class="form-note" role="status">{{ tr('루틴 기록을 불러오는 중이에요.') }}</p>
        <p v-else-if="routines.error" class="input-field-help" data-state="error" role="alert">{{ tr(statsErrorText(routines.error)) }} <button type="button" class="button-secondary" @click="routines.reload">{{ tr('다시 시도') }}</button></p>
        <template v-else-if="p.id === 'routineRate'">
          <p v-if="!rates.length" class="empty-state">{{ tr('이 기간에 셀 루틴 기록이 없어요. 루틴을 만들고 완료하면 여기에 보여요.') }}</p>
          <div v-for="r in rates" :key="r.id" class="rate-row">
            <span>{{ r.title }}</span>
            <div class="progress" aria-hidden="true"><em :style="{ width: r.rate * 100 + '%' }"></em></div>
            <b class="figure">{{ Math.round(r.rate * 100) }}%</b>
          </div>
        </template>
        <template v-else-if="score">
          <p v-if="score.total === null" class="form-note">{{ tr('기록 없음') }}</p>
          <b v-else class="figure godlife-score">{{ score.total }}</b>
          <p class="form-note">{{ tr('루틴 40점 · 할 일 35점 · 집중 25점. 주간 집중 목표는 900분이에요.') }}</p>
          <p class="form-note">{{ tr('집중 시간') }} {{ tr('{time} / 목표 {target}', { time: time(stats.focusMinutes), target: time(WEEK_FOCUS_TARGET * FOCUS_WEEKS[serverRange]) }) }}</p>
          <p v-if="score.missing.length" class="form-note">{{ tr('{items} 기록이 없어 점수에서 빠졌어요.', { items: score.missing.map((k) => tr(ITEM_LABELS[k])).join(', ') }) }}</p>
        </template>
      </section>
    </template>
  </div>

  <TbModal v-if="showConfig" :title="tr('포틀릿 구성')" @close="showConfig = false">
    <p class="form-note" style="margin-top: 0">
      {{ tr('여기서 바꾼 구성은 이 브라우저에 저장돼요.') }}
    </p>
    <div class="portlet-config">
      <div v-for="(p, i) in statsState.portlets" :key="p.id" class="portlet-row">
        <label class="portlet-toggle">
          <input type="checkbox" :checked="p.visible" @change="toggleStatsPortlet(p.id)" />
          <span><b>{{ tr(STATS_CATALOG[p.id].title) }}</b><small>{{ tr(STATS_CATALOG[p.id].desc) }}</small></span>
        </label>
        <span class="tag">{{ STATS_CATALOG[p.id].kind }}</span>
        <button class="review" style="margin: 0" :disabled="i === 0" @click="moveStatsPortlet(p.id, -1)">↑</button>
        <button class="review" style="margin: 0" :disabled="i === statsState.portlets.length - 1" @click="moveStatsPortlet(p.id, 1)">↓</button>
      </div>
    </div>

    <template #footer>
      <TbButton variant="ghost" @click="resetStatsPortlets">{{ tr('기본 구성으로 되돌리기') }}</TbButton>
      <TbButton variant="primary" @click="showConfig = false">{{ tr('완료') }}</TbButton>
    </template>
  </TbModal>
</template>

<style scoped>
.plan-row { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: var(--space-lg); align-items: center; margin-top: var(--space-lg); }
.plan-row small { display: block; color: var(--color-muted); font-size: var(--type-caption-size); }
.plan-bars { display: grid; gap: var(--space-xs); }
/* 계획은 점선 윤곽, 실제는 채움이다(색만으로 가르지 않는다) */
.plan-bars i, .plan-bars b { display: block; height: var(--sp-8); border-radius: var(--radius-xs); }
.plan-bars i { border: 1px dashed var(--color-control-border); background: var(--color-card); }
.plan-bars b { background: var(--color-data); }
.chart-values summary { min-height: var(--hit-min); line-height: var(--hit-min); cursor: pointer; }
.stat-figures { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: var(--space-lg); margin-top: var(--space-lg); }
.stat-figure { display: grid; gap: var(--space-sm); align-content: start; text-align: left; padding: var(--space-lg); background: var(--color-card); border: 1px solid var(--color-hairline); border-radius: var(--radius-md); color: var(--color-foreground); cursor: pointer; transition: border-color .15s; }
.stat-figure:hover { border-color: var(--color-foreground); }
.stat-figure > span { color: var(--color-muted); font-size: var(--type-body-size); }
.stat-figure b { font-size: 1.375rem; font-weight: var(--type-figure-weight); line-height: 1.2; }
.stat-figure small { color: var(--color-muted); font-size: var(--type-caption-size); }
/* 원본이 없는 수치는 큰 숫자 자리에 문장을 크게 쓰지 않고, 같은 줄 높이를 지키는 보조 글자로 보인다 */
.stat-figure b.stat-figure-empty { color: var(--color-muted); font-size: var(--type-body-size); font-weight: 500; line-height: 1.65rem; }
.stat-meta { margin: var(--space-lg) 0 0; }
@media (max-width: 1150px) { .stat-figures { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 420px) { .stat-figures { grid-template-columns: minmax(0, 1fr); } }
</style>
