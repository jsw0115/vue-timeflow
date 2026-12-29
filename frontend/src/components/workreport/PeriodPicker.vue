<script setup>
// 공수·실적·점검이 함께 쓰는 기간 고르기와 불러오기 상태. 자료를 다 읽었을 때만 기본 slot을 그린다.
import { ref } from 'vue'
import { tr } from '../../store/locale'
import TbStateView from '../../design-system/components/TbStateView.vue'
import { PERIODS } from '../../features/work/projectReport.mjs'
import { dateInput } from './dateInput.mjs'

// options가 비면 시작·끝 칸만 보인다(인계 창)
const props = defineProps({ period: { type: Object, required: true }, options: { type: Array, default: () => PERIODS } })
const PROBLEMS = { empty: '시작 날짜와 끝 날짜를 골라 주세요.', order: '끝 날짜는 시작 날짜와 같거나 뒤여야 해요.', long: '기간은 400일까지 고를 수 있어요.' }
const change = (key, event) => props.period.setRange(...(key === 'from' ? [event.target.value, props.period.state.to] : [props.period.state.from, event.target.value]))
const fromTyped = ref(null), toTyped = ref(null)
const fromEvents = dateInput((event) => change('from', event), fromTyped), toEvents = dateInput((event) => change('to', event), toTyped)
</script>

<template>
  <div class="period-picker">
    <div v-if="options.length" class="filter" role="group" :aria-label="tr('기간')">
      <button v-for="p in options" :key="p.id" type="button" :class="{ selected: period.state.id === p.id }" :aria-pressed="period.state.id === p.id" @click="period.pick(p.id)">{{ tr(p.label) }}</button>
    </div>
    <template v-if="period.state.id === 'custom'">
      <label class="input-field">{{ tr('시작') }}<input type="date" max="9999-12-31" :value="fromTyped ?? period.state.from" :aria-invalid="period.state.problem ? 'true' : undefined" v-on="fromEvents" /></label>
      <label class="input-field">{{ tr('끝') }}<input type="date" max="9999-12-31" :value="toTyped ?? period.state.to" :aria-invalid="period.state.problem ? 'true' : undefined" v-on="toEvents" /></label>
    </template>
    <p v-else class="num period-range">{{ period.state.from }} ~ {{ period.state.to }}</p>
  </div>
  <p v-if="period.state.problem" class="input-field-help" data-state="error" role="alert">{{ tr(PROBLEMS[period.state.problem]) }}</p>
  <TbStateView v-else-if="period.state.status === 'error'" state="error" :title="tr('업무일지를 불러오지 못했어요')" :body="tr('연결을 확인하고 다시 시도해 주세요.')" :action="{ label: tr('다시 시도'), onClick: () => period.load() }" />
  <slot v-else-if="period.state.status === 'ready'" />
  <TbStateView v-else state="loading" :title="tr('업무일지를 불러오는 중이에요')" />
</template>

<style scoped>
.period-picker { display: flex; flex-wrap: wrap; align-items: end; gap: var(--sp-12); }
.period-picker .filter button { min-height: var(--hit-min); }
.period-range { align-self: center; margin: 0; color: var(--c-muted); font-size: var(--type-body-sm-size); }
</style>
