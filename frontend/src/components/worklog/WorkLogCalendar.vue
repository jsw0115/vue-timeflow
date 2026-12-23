<script setup>
// 업무일지의 한 달 달력(설계 5-1). 날마다 쉬는 까닭과 기록 상태를 모양과 글자로 보인다. Tab으로 한 번 들어와 화살표로 옮기고 Enter로 고른다.
import { computed, nextTick, ref, watch } from 'vue'
import TbIconButton from '../../design-system/components/TbIconButton.vue'
import TbButton from '../../design-system/components/TbButton.vue'
import { addDays } from '../../features/work/workSummary.mjs'
import { formatDate } from '../../features/i18n/locale.mjs'
import { bodyLocale, tr } from '../../store/locale'

const props = defineProps({ log: { type: Object, required: true }, today: { type: String, default: '' } })
const root = ref(null), focused = ref('')
const at = (date) => new Date(date + 'T12:00:00')
const monthLabel = computed(() => (props.log.month ? formatDate(at(props.log.month + '-01'), bodyLocale.value, { year: 'numeric', month: 'long' }) : ''))
// 2024-01-01은 월요일이다
const weekdays = computed(() => Array.from({ length: 7 }, (_, i) => formatDate(new Date(2024, 0, 1 + i), bodyLocale.value, { weekday: 'short' })))
const name = (cell) => [formatDate(at(cell.date), bodyLocale.value, { month: 'long', day: 'numeric', weekday: 'long' }), cell.today && tr('오늘'), tr(cell.rest), tr(cell.text)].filter(Boolean).join(', ')
// 고른 날이 이 달력 밖이면(달을 옮긴 직후) 첫 칸으로 들어온다
const entry = computed(() => (props.log.cells.some((cell) => cell.date === focused.value) ? focused.value : props.log.date))
watch(() => props.log.date, () => { focused.value = '' })

const STEPS = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }
function move(event, cell) {
  const next = STEPS[event.key] && addDays(cell.date, STEPS[event.key])
  if (!next || !props.log.cells.some((other) => other.date === next)) return
  event.preventDefault()
  focused.value = next
  void nextTick(() => root.value?.querySelector(`[data-date="${next}"]`)?.focus())
}
</script>

<template>
  <section class="card worklog-calendar" :aria-label="tr('업무일지 달력')">
    <div class="worklog-month">
      <TbIconButton icon="chevronLeft" :label="tr('이전 달')" @click="log.moveMonth(-1)" />
      <h2 aria-live="polite">{{ monthLabel }}</h2>
      <TbIconButton icon="chevronRight" :label="tr('다음 달')" @click="log.moveMonth(1)" />
      <TbButton v-if="today && log.date !== today" variant="ghost" @click="log.go(today, today.slice(0, 7))">{{ tr('오늘') }}</TbButton>
      <ul class="worklog-legend">
        <li><i class="worklog-mark" data-shape="done" aria-hidden="true"></i>{{ tr('기록') }}</li>
        <li><i class="worklog-mark" data-shape="empty" aria-hidden="true"></i>{{ tr('비어 있음') }}</li>
        <li><i class="worklog-mark" data-shape="check" aria-hidden="true"></i>{{ tr('나누기 필요') }}</li>
      </ul>
    </div>
    <p v-for="year in log.missingYears" :key="year" class="input-field-help">{{ tr('{year}년 공휴일 자료가 없어요. 쉬는 날은 휴무로 넣어 주세요.', { year }) }}</p>
    <div class="worklog-grid" aria-hidden="true"><span v-for="weekday in weekdays" :key="weekday" class="worklog-weekday">{{ weekday }}</span></div>
    <div ref="root" class="worklog-grid" role="group" :aria-label="tr('날짜 고르기. 화살표 키로 옮겨요.')">
      <button
        v-for="cell in log.cells"
        :key="cell.date"
        type="button"
        class="worklog-cell"
        :data-date="cell.date"
        :data-out="cell.out ? 'true' : undefined"
        :data-today="cell.today ? 'true' : undefined"
        :aria-pressed="cell.date === log.date ? 'true' : 'false'"
        :aria-label="name(cell)"
        :tabindex="cell.date === entry ? 0 : -1"
        @keydown="move($event, cell)"
        @click="log.go(cell.date)"
      >
        <b class="worklog-number">{{ Number(cell.date.slice(8)) }}</b>
        <span v-if="cell.rest" class="worklog-rest">{{ tr(cell.rest) }}</span>
        <span v-if="cell.shape" class="worklog-state"><i class="worklog-mark" :data-shape="cell.shape" aria-hidden="true"></i><span>{{ tr(cell.text) }}</span></span>
      </button>
    </div>
  </section>
</template>

<style scoped>
.worklog-calendar { padding: var(--sp-16); }
.worklog-month { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-4); margin-bottom: var(--sp-8); }
.worklog-month h2 { margin: 0; font-size: var(--t-body-strong-size); line-height: var(--t-body-strong-line); font-weight: var(--t-body-strong-weight); font-variant-numeric: tabular-nums; }
.worklog-legend { display: flex; flex-wrap: wrap; gap: var(--sp-4) var(--sp-12); margin: 0 0 0 auto; padding: 0; list-style: none; color: var(--c-muted); font-size: var(--t-caption-size); line-height: var(--t-caption-line); }
.worklog-legend li { display: flex; align-items: center; gap: var(--sp-4); }
.worklog-grid { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); }
.worklog-weekday { padding: var(--sp-4) var(--sp-8); color: var(--c-muted); font-size: var(--t-caption-size); line-height: var(--t-caption-line); }
.worklog-cell {
  position: relative; display: flex; flex-wrap: wrap; align-items: baseline; align-content: flex-start; gap: var(--sp-2) var(--sp-8);
  min-width: 0; min-height: calc(var(--hit-min) + var(--sp-16)); padding: var(--sp-8);
  border: 0; border-top: 1px solid var(--c-line); border-radius: 0; background: transparent; color: var(--c-ink);
  font-size: var(--t-caption-size); line-height: var(--t-caption-line); text-align: left; cursor: pointer;
}
.worklog-cell[data-out="true"] { color: var(--c-muted); }
.worklog-cell[aria-pressed="true"] { background: var(--c-surface-sunken); box-shadow: inset 0 0 0 2px var(--c-ink); border-radius: var(--r-6); }
.worklog-cell:focus-visible { z-index: 1; outline: 2px solid var(--c-ink); outline-offset: 2px; }
.worklog-number { font-size: var(--t-label-size); font-weight: var(--t-body-strong-weight); font-variant-numeric: tabular-nums; }
.worklog-cell[data-today="true"] .worklog-number { text-decoration: underline; text-decoration-thickness: 2px; text-underline-offset: 3px; }
.worklog-rest, .worklog-state { min-width: 0; overflow-wrap: anywhere; }
.worklog-state { display: inline-flex; align-items: baseline; gap: var(--sp-4); }
/* 모양: 기록은 채운 원, 비어 있음은 빈 원, 확인할 날은 반만 채운 원. 색은 쓰지 않는다 */
.worklog-mark { flex: none; width: var(--sp-8); height: var(--sp-8); border: 1px solid currentColor; border-radius: var(--r-full); }
.worklog-mark[data-shape="done"] { background: currentColor; }
.worklog-mark[data-shape="check"] { background: linear-gradient(90deg, currentColor 50%, transparent 50%); }
@media (hover: hover) and (pointer: fine) { .worklog-cell:hover { background: var(--c-surface-sunken); } }
@media (max-width: 599.98px) {
  .worklog-calendar { padding: var(--sp-8); }
  .worklog-legend { flex-basis: 100%; margin: 0; }
  .worklog-weekday { padding: var(--sp-4); }
  .worklog-cell { flex-direction: column; flex-wrap: nowrap; align-items: flex-start; padding: var(--sp-4); }
  .worklog-state { flex-direction: column; gap: var(--sp-2); }
}
</style>
