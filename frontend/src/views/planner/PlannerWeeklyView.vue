<script setup>
// 주간 플래너: 일곱 날의 일정·계획 블록·실제 기록 시간표, 분류별 시간, 계획 대비 실제(FD-11). 로그아웃 상태는 이 브라우저의 일정만 그린다.
import { computed, onMounted, reactive, ref, watch } from 'vue'
import AccountDayNotice from '../../components/AccountDayNotice.vue'
import ListLoadState from '../../components/ListLoadState.vue'
import { apiRequest } from '../../features/auth/apiRequest.js'
import { session } from '../../features/auth/session.js'
import { formatDate } from '../../features/i18n/locale.mjs'
import { useDayData } from '../../features/planner/dayData.js'
import { fetchExecution, hoursText } from '../../features/planner/executionRate.mjs'
import { categoryName, useAccountData, weekLayout } from '../../features/planner/weekData.js'
import { useRecording } from '../../features/recording/useRecording.js'
import { dayBoundary } from '../../features/records/dayBoundary.mjs'
import { categoryShares, createStatsClient, formatMinutes } from '../../features/stats/statsClient.mjs'
import { categoryColor } from '../../store/categories.js'
import { bodyLocale, tr } from '../../store/locale'
import { today, weekDays } from '../../store/plannerDate'

const ko = () => bodyLocale.value === 'ko'
const dayName = (d) => (ko() ? d.label : formatDate(new Date(d.key + 'T00:00:00'), bodyLocale.value, { weekday: 'short' }))
const dayAria = (d) => (ko() ? `${d.label}요일 ${d.date}일` : formatDate(new Date(d.key + 'T00:00:00'), bodyLocale.value, { weekday: 'long', month: 'long', day: 'numeric' }))
const hours = (minutes) => hoursText(minutes, tr)

// 일간 화면과 같은 자료와 하루 경계를 날마다 쓴다
// shortcut: 하루 시작이 0시가 아니면 날마다 다음 날 블록도 읽어 같은 날짜를 두 번 받는다. 느려지면 기간 조회로 바꾼다
const days = Array.from({ length: 7 }, (_, i) => {
  const date = computed(() => weekDays.value[i].key)
  return { date, ...useDayData(date) }
})
const { records, loaded: recordsLoaded, error: recordError, refresh: refreshRecords } = useRecording()
const planStore = {
  mode: 'server',
  state: reactive({
    loading: computed(() => days.some((d) => d.planPending.value)),
    error: computed(() => days.some((d) => d.planFailed.value)),
    loaded: computed(() => !days.some((d) => d.planPending.value || d.planFailed.value)),
  }),
  // 못 읽은 날만 다시 읽는다. retryPlan은 일정 목록도 다시 읽으므로 한 번만 부른다
  reload() {
    days[0].retryPlan()
    for (const day of days.slice(1)) if (day.blocksStatus.value === 'error') day.reloadBlocks()
  },
}
const recordStore = {
  mode: 'server',
  state: reactive({ loaded: recordsLoaded, error: computed(() => !!recordError.value), loading: computed(() => !recordsLoaded.value && !recordError.value) }),
  reload: refreshRecords,
}

const range = () => [weekDays.value[0].key, weekDays.value[6].key]
const stats = useAccountData(() => range()[0], () => createStatsClient({ request: apiRequest }).period(...range()))
const execution = useAccountData(() => range()[0], () => fetchExecution(apiRequest, ...range()))

// 기록이 끝나거나 바뀌면 옆 카드의 수치를 다시 읽는다. 처음 읽을 때와 진행 중인 기록의 시간이 흐를 때는 읽지 않는다(IMP-110 ②)
const finished = computed(() => (recordsLoaded.value ? records.value.filter((row) => row.state === 'COMPLETED').map((row) => [row.id, row.version, row.endedAt].join()).sort().join() : null))
watch(finished, (next, before) => {
  if (next === null || before === null) return
  stats.reload()
  execution.reload()
})

const week = computed(() => weekLayout(
  days.map((d) => ({ date: d.date.value, events: d.events.value, blocks: d.blocks.value, records: d.records.value })),
  { startHour: dayBoundary.state.startHour, timeZone: dayBoundary.state.timeZone },
))
const grid = computed(() => ({
  gridTemplateColumns: 'var(--sp-48) ' + week.value.days.map((d) => `minmax(${d.lanes * 88}px, ${d.lanes}fr)`).join(' '),
  gridTemplateRows: `auto calc(var(--sp-48) * ${week.value.hours.length})`,
}))
// 이번 주를 열면 오늘 열이 보이게 가로 위치만 맞춘다. 열 폭이 달라져도 따라가되, 사용자가 옮긴 뒤에는 두고 주를 바꾸면 다시 맞춘다(IMP-110 ①)
const scroller = ref(null)
let placed = 0
function showToday(force) {
  const box = scroller.value
  if (!box || (!force && box.scrollLeft !== placed)) return
  const head = box.querySelector('.week-day-head.today')
  // 오늘 열의 오른쪽 끝을 맞춘다. 열이 상자보다 넓으면 왼쪽 끝을 맞춘다
  const left = head ? head.offsetLeft - head.parentElement.offsetLeft : 0
  box.scrollLeft = head ? Math.max(0, Math.min(left, left + head.offsetWidth - box.clientWidth)) : 0
  placed = box.scrollLeft
}
onMounted(() => showToday(true))
watch([() => range()[0], () => grid.value.gridTemplateColumns], ([start], [before]) => showToday(start !== before), { flush: 'post' })
const failed = (i) => !!session.userId && days[i].planFailed.value
const empty = computed(() => planStore.state.loaded && recordsLoaded.value && week.value.days.every((d) => !d.items.length))
function label(item) {
  const values = { from: item.from, to: item.to, title: item.title }
  if (item.kind === 'actual') return tr('실제: {from}–{to} {title}, {length}', { ...values, length: formatMinutes(Math.floor(item.seconds / 60), tr) })
  if (item.block) return tr('계획 블록: {from}–{to} {title}', values)
  return tr(item.demo ? '계획(예시): {from}–{to} {title}' : '계획: {from}–{to} {title}', values)
}

const categoryRows = computed(() => categoryShares(stats.state.data).filter((row) => row.plannedMinutes || row.actualMinutes))
const maxMinutes = computed(() => Math.max(1, ...categoryRows.value.map((row) => row.actualMinutes)))
const totals = computed(() => execution.state.data?.totals)
const barMax = computed(() => Math.max(1, totals.value?.plannedMinutes ?? 0, totals.value?.actualMinutes ?? 0))
</script>

<template>
  <!-- 기간 이동은 앱이 그리는 PlannerViewSettings 한 줄에 있다 -->
  <p v-if="!session.userId" class="sample-label planner-sample">{{ tr('로그인하지 않으면 이 브라우저의 일정만 보여요. 계획 블록과 실제 기록은 로그인하면 보여요. 예시 표시가 붙은 일정은 시연용 예시 데이터예요.') }}</p>
  <AccountDayNotice v-else message="하루 시작 시각을 불러오지 못해 타임바를 0시 기준으로 그려요." />
  <div class="planner planner-week">
    <section class="card" aria-labelledby="week-table-title">
      <div class="head">
        <div><h3 id="week-table-title">{{ tr('주간 시간표') }}</h3><p>{{ tr('08~23시를 같은 시간축에 놓고, 그 밖의 기록이 있으면 축을 넓혀요') }}</p></div>
        <ul class="week-legend" :aria-label="tr('범례')">
          <li><i class="week-key week-plan" aria-hidden="true"></i>{{ tr('계획') }}</li>
          <li><i class="week-key week-actual" aria-hidden="true"></i>{{ tr('실제') }}</li>
        </ul>
      </div>
      <template v-if="session.userId">
        <ListLoadState :store="planStore" loading="계획을 불러오는 중이에요." failed="계획을 불러오지 못했어요" />
        <ListLoadState :store="recordStore" loading="실제 기록을 불러오는 중이에요." failed="실제 기록을 불러오지 못했어요" />
        <p v-if="empty" class="input-field-help" role="status">{{ tr('이 주에는 계획한 일과 실제 기록이 없어요') }}</p>
      </template>
      <div ref="scroller" class="week-scroll" role="region" tabindex="0" :aria-label="tr('주간 시간표')">
        <div class="week-table" :style="grid">
          <div class="week-corner" aria-hidden="true"></div>
          <div v-for="d in weekDays" :key="d.key" class="week-day-head" :class="{ today: d.key === today }">
            <RouterLink class="week-day-link" :to="{ path: '/planner/daily', query: { date: d.key } }"><span>{{ dayName(d) }}<template v-if="d.key === today"> · {{ tr('오늘') }}</template></span><b class="figure">{{ d.date }}</b></RouterLink>
          </div>
          <div class="week-hours" aria-hidden="true"><small v-for="h in week.hours" :key="h" class="figure">{{ String(h).padStart(2, '0') }}</small></div>
          <ol v-for="(col, i) in week.days" :key="col.date" class="week-col" :class="{ today: col.date === today }" :aria-label="dayAria(weekDays[i])">
            <li v-for="item in col.items" :key="item.key" class="week-slot" :style="item.style">
              <RouterLink class="week-block" :class="['week-' + item.kind, { 'week-category': item.category }]" :to="item.link" :title="label(item)" :style="item.category ? { '--content-color': categoryColor(item.category) } : undefined">
                <span class="sr-only">{{ label(item) }}</span>
                <span class="week-text" aria-hidden="true">
                  <small class="week-time figure">{{ item.from }}–{{ item.to }}</small>
                  <span><small>{{ tr(item.kind === 'plan' ? '계획' : '실제') }}<template v-if="item.demo"> · {{ tr('예시') }}</template></small> <b>{{ item.title }}</b></span>
                </span>
              </RouterLink>
            </li>
            <li v-if="failed(i)" class="week-note">{{ tr('계획을 불러오지 못했어요') }}</li>
          </ol>
        </div>
      </div>
    </section>
    <div class="planner-week-side">
      <section class="card" aria-labelledby="week-top-title">
        <h3 id="week-top-title">{{ tr('카테고리 시간') }}</h3>
        <p class="input-field-help">{{ tr('일정·계획 블록·실제 기록의 시간을 분류마다 더해요. 계획끼리, 실제 기록끼리 겹친 시간은 먼저 시작한 쪽에 한 번만 넣어요.') }}</p>
        <ListLoadState v-if="session.userId" :store="stats" loading="계정 기록을 불러오는 중이에요." failed="계정 기록을 불러오지 못했어요." />
        <p v-else class="input-field-help">{{ tr('로그인하면 계정 기록으로 계산해요.') }}</p>
        <p v-if="stats.state.loaded && !categoryRows.length" class="input-field-help" role="status">{{ tr('이 주에는 분류별로 더할 시간이 없어요') }}</p>
        <ul class="hour-bars">
          <li v-for="c in categoryRows" :key="c.category">
            <span class="hour-bar-label"><i :style="{ background: categoryColor(c.category) }" aria-hidden="true"></i>{{ categoryName(c.category) }}</span>
            <span class="hour-bar-track" aria-hidden="true"><em :style="{ width: (c.actualMinutes / maxMinutes) * 100 + '%' }"></em></span>
            <span class="hour-bar-value figure"><b>{{ tr('실제') }} {{ hours(c.actualMinutes) }}</b><small v-if="c.plannedMinutes != null">{{ tr('계획') }} {{ hours(c.plannedMinutes) }}</small></span>
          </li>
        </ul>
      </section>
      <section class="card" aria-labelledby="week-sync-title">
        <h3 id="week-sync-title">{{ tr('계획 대비 실제') }}</h3>
        <p class="input-field-help">{{ tr('겹친 시간은 한 번만 세요. 계획대로 한 시간은 계획한 시간 중 실제 기록이 겹친 시간이에요.') }}</p>
        <ListLoadState v-if="session.userId" :store="execution" loading="계정 기록을 불러오는 중이에요." failed="계정 기록을 불러오지 못했어요." />
        <p v-else class="input-field-help">{{ tr('로그인하면 계정 기록으로 계산해요.') }}</p>
        <template v-if="totals">
          <p class="week-sync"><b class="figure">{{ totals.rate == null ? '–' : totals.rate }}<small v-if="totals.rate != null">%</small></b><span>{{ totals.rate == null ? tr('이 주는 계획이 없어요') : tr('계획한 시간 중 실제 기록이 겹친 비율') }}</span></p>
          <dl class="plan-actual-bars">
            <div v-for="[name, minutes, kind] in [[tr('계획'), totals.plannedMinutes, 'pa-plan'], [tr('계획대로'), totals.executedMinutes, 'pa-actual'], [tr('실제 활동'), totals.actualMinutes, 'pa-actual']]" :key="name">
              <dt>{{ name }}</dt><dd><span class="pa-bar" :class="kind" aria-hidden="true" :style="{ width: (minutes / barMax) * 100 + '%' }"></span><b class="figure">{{ hours(minutes) }}</b></dd>
            </div>
          </dl>
        </template>
      </section>
    </div>
  </div>
</template>

<style scoped>
.planner-sample { display: block; margin: 0 0 var(--space-lg); }
/* 분기점 대신 폭으로 접는다. 740px = 하루 1줄인 7일 표(48 + 7×88 + 간격 28)와 카드 여백이 들어가는 폭이고, 옆에 280px가 남지 않으면 옆 카드가 아래로 간다 */
.planner-week { display: flex; flex-wrap: wrap; align-items: flex-start; gap: var(--space-xl); }
.planner-week > .card { flex: 999 1 740px; min-width: 0; }
.planner-week-side { flex: 1 1 280px; min-width: 0; display: grid; grid-template-columns: repeat(auto-fit, minmax(min(280px, 100%), 1fr)); align-items: start; gap: var(--space-xl); }
.week-legend { display: flex; flex-wrap: wrap; gap: var(--sp-12); margin: 0; padding: 0; list-style: none; font-size: var(--t-caption-size); }
.week-legend li { display: flex; align-items: center; gap: var(--sp-4); }
.week-key { width: var(--sp-20); height: var(--sp-12); border-radius: var(--r-4); }
.week-scroll { margin-top: var(--space-xl); overflow-x: auto; }
.week-table { display: grid; column-gap: var(--space-xs); }
.week-day-head { padding-bottom: var(--space-sm); font-size: var(--type-caption-size); color: var(--color-muted); }
.week-day-link { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; min-height: var(--hit-min); color: inherit; text-decoration: none; }
.week-day-head b { font-size: var(--type-body-sm-size); font-weight: 600; color: var(--color-foreground); }
.week-day-head.today b { display: grid; place-items: center; width: 28px; height: 28px; border-radius: var(--radius-full); box-shadow: inset 0 0 0 2px var(--color-accent); color: var(--color-accent); }
.week-hours { display: grid; grid-auto-rows: var(--sp-48); text-align: right; padding-right: var(--space-xs); }
.week-hours small { font-size: var(--type-caption-size); color: var(--color-muted); }
.week-col { position: relative; margin: 0; padding: 0; list-style: none; border-left: 1px solid var(--color-hairline); background: repeating-linear-gradient(to bottom, var(--color-hairline) 0, var(--color-hairline) 1px, transparent 1px, transparent var(--sp-48)); }
.week-col.today { background-color: var(--color-accent-soft); }
.week-slot { position: absolute; box-sizing: border-box; padding: 0 1px 1px; }
.week-block { display: block; box-sizing: border-box; width: 100%; height: 100%; overflow: hidden; padding: var(--sp-2) var(--sp-4); border-radius: var(--r-4); color: var(--c-ink); font-size: var(--t-caption-size); line-height: var(--t-caption-line); text-decoration: none; }
/* 계획 = 점선 윤곽, 실제 = ink 채움(DESIGN.md 4장 Plan and Actual). 이름도 블록 안에 글자로 적는다 */
.week-plan { border: 1.5px dashed var(--c-plan); background: var(--c-plan-fill); }
.week-actual { background: var(--c-ink); color: var(--c-on-ink); }
[data-theme="contrast"] .week-plan { border-width: var(--sp-2); }
.week-block.week-category { border-left: var(--sp-4) solid var(--content-color); }
/* 낮은 블록에서도 시각과 계획·실제 이름이 먼저 보이게 위에 둔다. 한 줄의 폭(88px)은 시각이 끊기지 않는 값이다 */
.week-text { display: grid; overflow-wrap: anywhere; }
.week-time { white-space: nowrap; }
.week-text b { font-weight: var(--t-body-strong-weight); }
.week-note { padding: var(--sp-8) var(--sp-4); font-size: var(--t-caption-size); line-height: var(--t-caption-line); color: var(--c-danger); }
.hour-bars { display: grid; gap: var(--space-lg); margin: var(--space-xl) 0 0; padding: 0; list-style: none; }
.hour-bars li { display: grid; grid-template-columns: 72px minmax(0, 1fr) max-content; align-items: center; gap: var(--space-md); font-size: var(--type-body-sm-size); }
.hour-bar-label { display: flex; align-items: center; gap: var(--space-sm); min-width: 0; overflow-wrap: anywhere; }
.hour-bar-label i { width: 10px; height: 10px; border-radius: var(--radius-xs); flex: none; }
.hour-bar-track { height: 8px; border-radius: var(--radius-full); background: var(--color-surface); overflow: hidden; }
.hour-bar-track em { display: block; height: 100%; border-radius: var(--radius-full); background: var(--color-data); }
.hour-bar-value { display: grid; text-align: right; }
.hour-bar-value b { font-weight: 500; }
.hour-bar-value small { color: var(--color-muted); }
.week-sync { display: flex; flex-wrap: wrap; align-items: baseline; gap: var(--space-sm); margin: var(--space-lg) 0; }
.week-sync b { font-size: 1.75rem; font-weight: 500; color: var(--color-foreground); }
.week-sync small { font-size: var(--type-body-sm-size); }
.week-sync span { color: var(--color-body); font-size: var(--type-body-sm-size); }
.plan-actual-bars { display: grid; gap: var(--space-md); margin: 0; }
.plan-actual-bars > div { display: grid; grid-template-columns: 72px minmax(0, 1fr); align-items: center; gap: var(--space-md); font-size: var(--type-body-sm-size); }
.plan-actual-bars dt { color: var(--color-body); }
.plan-actual-bars dd { display: flex; align-items: center; gap: var(--space-sm); margin: 0; }
.plan-actual-bars b { flex: none; font-weight: 500; }
/* 계획은 점선 테두리, 실제 기록은 데이터 색 채움(DESIGN.md 4장 Plan and Actual) */
.pa-bar { display: block; flex: 0 1 auto; min-width: 0; height: 14px; border-radius: var(--radius-xs); }
.pa-bar.pa-plan { border: 1px dashed var(--color-control-border); background: var(--color-card); }
.pa-bar.pa-actual { background: var(--color-data); }
</style>
