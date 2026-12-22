<script setup>
// 하루의 계획 시간·실제 시간·차이를 숫자와 막대로 보인다. 타임라인(DayTimeline)과 같은 자료를 받고, 모르는 값은 없다고 하지 않는다.
import { computed } from 'vue'
import { dayBoundary, dayRange } from '../records/dayBoundary.mjs'
import { formatMinutes } from '../stats/statsClient.mjs'
import { dayTotals } from './dayData.js'
import { tr } from '../../store/locale'

const props = defineProps({
  date: { type: String, required: true },
  blocks: { type: Array, default: () => [] },
  events: { type: Array, default: () => [] },
  records: { type: Array, default: () => [] },
  // ready·loading·error. 실제 기록은 서버에만 있어 로그아웃이면 login이다
  planState: { type: String, default: 'ready' },
  actualState: { type: String, default: 'ready' },
  // 진행 중인 기록(없으면 null)
  recording: { type: Object, default: null },
})

const totals = computed(() => dayTotals(props))
const hasPlan = computed(() => totals.value.plan > 0)
const longest = computed(() => Math.max(props.planState === 'ready' ? totals.value.plan : 0, props.actualState === 'ready' ? totals.value.actual : 0))
const time = (minutes) => formatMinutes(minutes, tr)
function valueText(state, exists, minutes) {
  if (state === 'loading') return tr('불러오는 중')
  if (state === 'error') return tr('확인하지 못했어요')
  if (state === 'login') return tr('로그인 필요')
  return exists ? time(minutes) : tr('없음')
}
const rows = computed(() => [
  { key: 'plan', label: tr('계획'), minutes: props.planState === 'ready' ? totals.value.plan : 0, text: valueText(props.planState, hasPlan.value, totals.value.plan) },
  { key: 'actual', label: tr('실제'), minutes: props.actualState === 'ready' ? totals.value.actual : 0, text: valueText(props.actualState, props.records.length > 0, totals.value.actual) },
])
const result = computed(() => {
  if (props.planState === 'error') return tr('계획을 불러오지 못했어요. 화면을 새로 고쳐 주세요')
  if (props.actualState === 'error') return tr('실제 기록을 불러오지 못했어요')
  if (props.actualState === 'login') return tr('실제 기록은 로그인하면 남길 수 있어요')
  if (props.planState !== 'ready' || props.actualState !== 'ready') return ''
  if (!props.records.length) return hasPlan.value ? tr('이 날짜에 실제 기록이 없어요') : tr('이 날짜에 계획한 일과 실제 기록이 없어요')
  if (!hasPlan.value) return tr('계획한 시간이 없어서 비교하지 않았어요')
  const gap = totals.value.actual - totals.value.plan
  if (!gap) return tr('계획한 시간과 같아요')
  return gap < 0 ? tr('계획보다 {time} 적어요', { time: time(-gap) }) : tr('계획보다 {time} 많아요', { time: time(gap) })
})
const hasDemo = computed(() => props.events.some((event) => event.origin === 'demo'))
// 타임라인처럼 끝낸 기록만 센다. 진행 중인 기록이 이 날짜에 걸칠 때만 알린다
const recordingHere = computed(() => {
  if (!props.recording) return false
  const day = dayRange(props.date, dayBoundary.state.startHour)
  return Date.parse(props.recording.startedAt) < day.end && Date.now() >= day.start
})
</script>

<template>
  <div class="pa">
    <dl class="pa-rows">
      <div v-for="row in rows" :key="row.key" class="pa-row">
        <dt>{{ row.label }}</dt>
        <dd><span class="pa-value" :class="{ 'pa-time': row.minutes > 0 }">{{ row.text }}</span><i v-if="row.minutes > 0" class="tl-key" :class="['tl-key-' + row.key, 'pa-bar']" aria-hidden="true" :style="{ '--pa-length': (row.minutes / longest) * 100 + '%' }"></i></dd>
      </div>
    </dl>
    <p v-if="result" class="pa-note">{{ result }}</p>
    <p v-if="hasDemo" class="pa-note">{{ tr('예시 일정은 더하지 않았어요') }}</p>
    <p v-if="recordingHere" class="pa-note">{{ tr('기록 중인 시간은 끝낸 뒤에 더해요') }}</p>
  </div>
</template>

<style>
/* 막대 무늬(점선 윤곽·잉크 채움)와 고대비·강제 색 규칙은 타임라인의 tl-key를 그대로 쓴다(DayTimeline.vue) */
.pa { display: grid; gap: var(--sp-8); min-width: 0; margin-top: var(--sp-12); }
.pa-rows { display: grid; gap: var(--sp-12); margin: 0; }
.pa-row dt { color: var(--c-muted); font-size: var(--t-label-size); line-height: var(--t-label-line); }
.pa-row dd { display: grid; gap: var(--sp-4); margin: 0; }
.pa-value { color: var(--c-ink); font-size: var(--t-body-size); line-height: var(--t-body-line); }
.pa-time { font-size: var(--t-title-2-size); line-height: var(--t-title-2-line); font-weight: var(--t-title-2-weight); font-variant-numeric: tabular-nums; }
.pa .pa-bar { box-sizing: border-box; width: var(--pa-length); min-width: var(--sp-4); }
.today .widget .pa-note { margin: 0; color: var(--c-muted); font-size: var(--t-label-size); line-height: var(--t-label-line); }
</style>
