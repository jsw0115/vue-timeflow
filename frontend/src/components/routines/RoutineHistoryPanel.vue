<script setup>
// 고른 루틴의 최근 1년 이력: 달성률·연속, 날짜 칸, 월별 요약(DEC-261). 완료 바꾸기는 루틴 목록에서 한다.
import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import ListLoadState from '../ListLoadState.vue'
import ReportTable from '../workreport/ReportTable.vue'
import TbBadge from '../../design-system/components/TbBadge.vue'
import TbButton from '../../design-system/components/TbButton.vue'
import TbStateView from '../../design-system/components/TbStateView.vue'
import { apiRequest } from '../../features/auth/apiRequest.js'
import { session } from '../../features/auth/session.js'
import { dayBoundary } from '../../features/records/dayBoundary.mjs'
import { historyWeeks, monthlyHistory } from '../../features/records/routineHistory.mjs'
import { formatDate } from '../../features/i18n/locale.mjs'
import { addDays } from '../../features/work/workSummary.mjs'
import { ROUTINE_DAYS, dayLabel, routineStore } from '../../store/appState'
import { bodyLocale, tr } from '../../store/locale'

// 화면은 계정마다 새로 만들어진다. 늦게 끝난 읽기가 다른 계정으로 나가지 않게 한 번 더 막는다
const owner = session.userId
const request = (path) => (session.userId === owner ? apiRequest(path) : Promise.reject(new Error('stale account')))
const route = useRoute(), router = useRouter()

const list = computed(() => routineStore.list.value)
const state = reactive({ id: '', status: 'loading', from: '', to: '', data: null })
const routine = computed(() => list.value.find((item) => item.id === state.id))
const cells = ref(null)
let run = 0, reread = false

async function show(id) {
  const mine = ++run
  Object.assign(state, { id, status: 'loading', data: null })
  try {
    await dayBoundary.settled()
    const to = dayBoundary.today(), from = addDays(to, -364)
    const data = await request(`/api/routine-records/${encodeURIComponent(id)}/history?from=${from}&to=${to}`)
    if (mine !== run) return
    reread = false
    Object.assign(state, { status: 'ready', data, from, to })
    await nextTick()
    if (cells.value) cells.value.scrollLeft = cells.value.scrollWidth // 최근 쪽부터 보인다
  } catch (error) {
    if (mine !== run) return
    // 다른 곳에서 지운 루틴이다. 목록을 한 번만 다시 읽는다. 또 404면 오류로 멈춘다
    if (error?.status !== 404 || reread) { state.status = 'error'; return }
    reread = true
    await routineStore.reload()
    if (mine === run && list.value.length) void show(list.value[0].id)
  }
}
function pick(id) { reread = false; void show(id) }
function choose(id) {
  pick(id)
  void router.replace({ query: { ...route.query, id } })
}
watch(() => routineStore.state.loaded && list.value.length > 0, (ready) => {
  if (ready && !state.id) pick((list.value.find((item) => item.id === route.query.id) ?? list.value[0]).id)
}, { immediate: true })
onBeforeUnmount(() => { run++ })

const STATUS = computed(() => ({ done: tr('수행'), missed: tr('놓침'), skipped: tr('쉼'), pending: tr('아직') }))
const weeks = computed(() => historyWeeks(state.data.items, state.from, state.to))
const months = computed(() => monthlyHistory(state.data.items).map((row) => ({ ...row, key: row.month, label: formatDate(new Date(row.month + '-01T12:00:00'), bodyLocale.value, { year: 'numeric', month: 'long' }) })))
const columns = computed(() => [{ key: 'label', label: tr('월') }, { key: 'total', label: tr('회차'), num: true }, { key: 'done', label: tr('수행'), num: true }, { key: 'missed', label: tr('놓침'), num: true }, { key: 'skipped', label: tr('쉼'), num: true }])
// 요일 이름(0=일)은 본문 언어로 보인다. 2024-01-07은 일요일이다
const dayName = (index) => (bodyLocale.value === 'ko' ? ROUTINE_DAYS[index] : formatDate(new Date(2024, 0, 7 + index), bodyLocale.value, { weekday: 'short' }))
const cellsLabel = computed(() => tr('수행 {done}, 놓침 {missed}, 쉼 {skipped}', { done: state.data.done, missed: state.data.total - state.data.done, skipped: state.data.skipped }))
</script>

<template>
  <ListLoadState v-if="!routineStore.state.loaded" :store="routineStore" loading="루틴을 불러오는 중이에요." failed="루틴을 불러오지 못했어요. 연결을 확인하고 다시 시도해 주세요." />
  <TbStateView v-else-if="!list.length" state="empty" :title="tr('아직 루틴이 없어요')" :body="tr('루틴을 만들고 완료를 표시하면 이력이 쌓여요.')" :action="{ label: tr('루틴 만들기'), to: '/routines' }" />
  <div v-else class="routine-history">
    <div class="history-head">
      <label class="input-field">{{ tr('루틴') }}
        <select :value="state.id" @change="choose($event.target.value)">
          <option v-for="item in list" :key="item.id" :value="item.id">{{ item.title }}</option>
        </select>
      </label>
      <TbButton variant="secondary" to="/routines">{{ tr('루틴 목록') }}</TbButton>
    </div>
    <p v-if="routine" class="history-rule">{{ dayLabel(routine, tr, dayName) }} {{ routine.time }} · {{ tr('최근 1년') }} <TbBadge v-if="routine.paused" variant="status" tone="neutral" :label="tr('중지됨')" /></p>

    <TbStateView v-if="state.status === 'loading'" state="loading" :title="tr('이력을 불러오는 중이에요')" />
    <TbStateView v-else-if="state.status === 'error'" state="error" :title="tr('이력을 불러오지 못했어요')" :body="tr('연결을 확인하고 다시 시도해 주세요.')" :action="{ label: tr('다시 시도'), onClick: () => pick(state.id) }" />
    <template v-else>
      <div class="metrics history-metrics">
        <article><span>{{ tr('달성률') }}</span><b :class="state.data.total ? 'figure' : 'figure-empty'">{{ state.data.total ? `${state.data.rate}%` : tr('기록 없음') }}</b></article>
        <article><span>{{ tr('현재 연속') }}</span><b class="figure">{{ tr('{n}일', { n: state.data.streak }) }}</b></article>
        <article><span>{{ tr('최장 연속(최근 1년)') }}</span><b class="figure">{{ tr('{n}일', { n: state.data.best }) }}</b></article>
      </div>
      <p class="history-note">{{ tr('지금의 반복 규칙으로 계산해요. 규칙이나 시작일을 바꾸면 지난 기록도 다시 계산돼요.') }}</p>
      <section class="card history-card">
        <div class="history-card-head">
          <h3>{{ tr('수행 이력') }}</h3>
          <ul class="history-legend">
            <li v-for="(label, key) in STATUS" :key="key"><i :data-status="key" aria-hidden="true"></i>{{ label }}</li>
            <li>{{ tr('빈칸은 회차가 아닌 날') }}</li>
          </ul>
        </div>
        <div ref="cells" class="history-cells" role="img" :aria-label="cellsLabel" tabindex="0">
          <div v-for="week in weeks" :key="week[0].date" class="history-week">
            <i v-for="day in week" :key="day.date" :data-status="day.status" :title="STATUS[day.status] && `${day.date} ${STATUS[day.status]}`"></i>
          </div>
        </div>
      </section>
      <ReportTable :caption="tr('월별 요약')" :columns="columns" :rows="months" />
    </template>
  </div>
</template>

<style scoped>
.routine-history { display: grid; gap: var(--sp-16); min-width: 0; }
.history-head { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: var(--sp-12); }
.history-head .input-field { flex: 0 1 20rem; }
.history-rule { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-8); margin: 0; }
.history-note { margin: 0; color: var(--c-muted); font-size: var(--t-caption-size); line-height: var(--t-caption-line); }
/* 공통 .metrics는 좁은 화면에서 두 칸이 된다. 이 화면은 세 지표를 늘 한 줄에 둔다 */
.history-metrics { grid-template-columns: repeat(3, minmax(0, 1fr)); margin: 0; }
.history-metrics article { min-height: 0; }
.history-card { min-width: 0; padding: var(--sp-16); }
.history-card-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--sp-8); margin-bottom: var(--sp-12); }
.history-card-head h3 { margin: 0; }
.history-legend { display: flex; flex-wrap: wrap; gap: var(--sp-4) var(--sp-12); margin: 0; padding: 0; list-style: none; color: var(--c-muted); font-size: var(--t-caption-size); line-height: var(--t-caption-line); }
.history-legend li { display: flex; align-items: center; gap: var(--sp-4); }
.history-cells { display: flex; gap: var(--sp-2); overflow-x: auto; padding-bottom: var(--sp-8); }
.history-week { display: grid; flex: none; gap: var(--sp-2); }
/* 상태는 색이 아니라 모양으로 가른다: 채움, 테두리와 사선, 가운데 점, 점선 테두리 */
.routine-history i { display: block; box-sizing: border-box; width: var(--sp-12); height: var(--sp-12); border: 1px solid transparent; border-radius: var(--sp-2); }
.routine-history i[data-status='done'] { background: var(--color-data); }
.routine-history i[data-status='missed'] { border-color: var(--c-line-strong); background: linear-gradient(to top right, transparent 44%, var(--c-line-strong) 44% 56%, transparent 56%); }
.routine-history i[data-status='skipped'] { background: radial-gradient(circle, var(--c-muted) 30%, transparent 34%); }
.routine-history i[data-status='pending'] { border: 1px dashed var(--c-line-strong); }
@media (max-width: 599.98px) {
  .history-head .input-field, .history-head > :last-child { flex: 1 1 100%; }
}
@media (forced-colors: active) {
  .routine-history i { forced-color-adjust: none; }
}
</style>
