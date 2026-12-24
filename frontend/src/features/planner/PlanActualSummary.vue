<script setup>
// 하루의 계획 시간·실제 시간·차이를 숫자와 막대로 보인다. 타임라인(DayTimeline)과 같은 자료를 받고, 모르는 값은 없다고 하지 않는다.
import { computed, nextTick, ref, watch } from 'vue'
import TbButton from '../../design-system/components/TbButton.vue'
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
  // 못 읽은 것을 다시 읽는다(Promise)
  retry: { type: Function, default: undefined },
  // 계정 정보를 못 읽었다는 알림(AccountDayNotice)이 같은 화면에 있으면 여기서 겹쳐 알리지 않는다
  dayNoticeShown: { type: Boolean, default: false },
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
const loading = computed(() => props.planState === 'loading' || props.actualState === 'loading')
/** 합계를 내지 못한 이유. announced는 다른 알림이 이미 낭독했다는 뜻이다(실제 기록은 오늘 화면의 오류 상태가 알린다) */
const failure = computed(() => {
  if (props.planState !== 'error' && props.actualState !== 'error') return null
  if (dayBoundary.state.status === 'error') return { text: tr('하루 시작 시각을 불러오지 못해 합계를 내지 않았어요'), announced: props.dayNoticeShown }
  if (props.planState === 'error') return { text: tr('계획을 불러오지 못했어요'), announced: false }
  return { text: tr('실제 기록을 불러오지 못했어요'), announced: true }
})
const result = computed(() => {
  if (failure.value || loading.value) return ''
  if (props.actualState === 'login') return tr('실제 기록은 로그인하면 남길 수 있어요')
  if (!props.records.length) return hasPlan.value ? tr('이 날짜에 실제 기록이 없어요') : tr('이 날짜에 계획한 일과 실제 기록이 없어요')
  if (!hasPlan.value) return tr('계획한 시간이 없어서 비교하지 않았어요')
  const gap = totals.value.actual - totals.value.plan
  if (!gap) return tr('계획한 시간과 같아요')
  return gap < 0 ? tr('계획보다 {time} 적어요', { time: time(-gap) }) : tr('계획보다 {time} 많아요', { time: time(gap) })
})
/* 다시 시도: 결과가 올 때까지 단추를 남겨 포커스를 지키고, 단추가 사라질 때만 결과 문장으로 옮긴다 */
const root = ref(null), resultLine = ref(null)
const retrying = ref(false), asked = ref(false)
async function again() {
  if (retrying.value) return
  retrying.value = true
  // 응답은 기다리지 않고 상태(loading)로 끝을 안다. 기다리면 날짜를 옮기거나 로그아웃해도 앞 요청에 묶인다
  void props.retry?.()
  await nextTick()
  asked.value = true
}
// 하루 시작 시각을 받으면 날짜나 읽을 날짜 수가 바뀌어 계획을 한 번 더 읽는다. 그것까지 끝난 뒤에 마친다
watch(() => asked.value && !loading.value, async (done) => {
  if (!done) return
  const focused = root.value?.contains(document.activeElement)
  retrying.value = asked.value = false
  await nextTick()
  if (focused && !failure.value) resultLine.value?.focus()
}, { flush: 'post' })
const status = computed(() => (retrying.value ? tr('불러오는 중') : failure.value && !failure.value.announced ? failure.value.text : ''))
const hasDemo = computed(() => props.events.some((event) => event.origin === 'demo'))
// 타임라인처럼 끝낸 기록만 센다. 진행 중인 기록이 이 날짜에 걸칠 때만 알린다
const recordingHere = computed(() => {
  if (!props.recording) return false
  const day = dayRange(props.date, dayBoundary.state.startHour, dayBoundary.state.timeZone)
  return Date.parse(props.recording.startedAt) < day.end && Date.now() >= day.start
})
</script>

<template>
  <div ref="root" class="pa">
    <dl class="pa-rows">
      <div v-for="row in rows" :key="row.key" class="pa-row">
        <dt>{{ row.label }}</dt>
        <dd><span class="pa-value" :class="{ 'pa-time': row.minutes > 0 }">{{ row.text }}</span><i v-if="row.minutes > 0" class="tl-key" :class="['tl-key-' + row.key, 'pa-bar']" aria-hidden="true" :style="{ '--pa-length': (row.minutes / longest) * 100 + '%' }"></i></dd>
      </div>
    </dl>
    <!-- 알림 자리는 비어 있어도 남겨 둔다. 나중에 넣은 글자를 화면 낭독기가 읽게 하기 위해서다 -->
    <p :class="status ? 'pa-note' : 'sr-only'" role="status">{{ status }}</p>
    <p v-if="failure && !status" class="pa-note">{{ failure.text }}</p>
    <TbButton v-if="failure || retrying" class="pa-retry" :loading="retrying" @click="again">{{ tr('다시 시도') }}</TbButton>
    <p v-if="result && !retrying" ref="resultLine" class="pa-note" tabindex="-1">{{ result }}</p>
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
.pa-retry { justify-self: start; }
.pa .pa-bar { box-sizing: border-box; width: var(--pa-length); min-width: var(--sp-4); }
.today .widget .pa-note { margin: 0; color: var(--c-muted); font-size: var(--t-label-size); line-height: var(--t-label-line); }
</style>
