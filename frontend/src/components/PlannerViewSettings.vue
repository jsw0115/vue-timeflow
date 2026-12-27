<script setup>
// 플래너 네 보기(일·주·월·연)가 함께 쓰는 한 줄 도구 막대: 왼쪽은 기간 이동, 오른쪽은 보기 전환과 기본 보기 저장.
// 예전에는 보기마다 기간 이동 막대가 따로 있고 보기 전환이 그 위에 한 줄을 더 차지했다(DESIGN.md 5장 Page composition: Context 한 줄).
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { defaultPlannerView, plannerViews, plannerViewStored, setDefaultPlannerView } from '../store/plannerPreferences'
import { cursor, moved, shift, goToday, refreshToday, followDateQuery, dayLabel, weekLabel, monthLabel, yearLabel } from '../store/plannerDate'
import { localDate } from '../utils/postValidation.mjs'
import { useNow } from '../features/planner/dayData.js'
import { tr } from '../store/locale'
import { session } from '../features/auth/session.js'
const route = useRoute()
followDateQuery(route)
// 플래너를 열어 둔 채 자정·하루 시작 시각을 넘으면 오늘도 따라 바뀐다
watch(useNow(), (ms) => refreshToday(ms), { immediate: true })
const current = computed(() => plannerViews.find(view => view.path === route.path)?.id)
const PERIODS = {
  daily: { unit: 'day', label: dayLabel, prev: '이전 날', next: '다음 날', today: '오늘' },
  weekly: { unit: 'week', label: weekLabel, prev: '이전 주', next: '다음 주', today: '이번 주' },
  monthly: { unit: 'month', label: monthLabel, prev: '이전 달', next: '다음 달', today: '이번 달' },
  yearly: { unit: 'year', label: yearLabel, prev: '이전 해', next: '다음 해', today: '올해' },
}
const period = computed(() => PERIODS[current.value] ?? PERIODS.daily)

const isDefault = computed(() => plannerViewStored.value && current.value === defaultPlannerView.value)
const saving = ref(false)
// 그릴 때 번역하도록 문장이 아니라 함수를 둔다
const notice = ref(null)
watch([current, () => session.userId], () => { notice.value = null })
async function saveDefault() {
  if (saving.value) return
  const id = current.value, userId = session.userId
  saving.value = true
  notice.value = null
  let next = null
  try {
    const result = await setDefaultPlannerView(id)
    if (result === 'saved') next = { state: 'success', text: () => tr('저장했어요.') }
    else if (result === 'conflict') {
      const latest = plannerViews.find(view => view.id === defaultPlannerView.value)
      next = { state: 'error', text: () => [tr('계정에 저장된 기본 보기를 불러왔어요: {view}.', { view: tr(latest.label) }), latest.id === id ? '' : tr('바꾸려면 원하는 보기에서 다시 눌러 주세요.')].join(' ') }
    }
  } catch (error) {
    // 연결 실패는 status가 없고 영어 원문이 온다. 시간 초과 문구는 저장됐는지 모른다고 이미 말한다
    const text = !error.status ? () => tr('서버에 연결하지 못했어요. 연결을 확인하고 다시 시도해 주세요.')
      : error.timeout ? () => tr(error.message)
        : () => `${tr('기본 보기를 바꾸지 못했어요: {view}. 그 보기에서 다시 눌러 주세요.', { view: tr(plannerViews.find(view => view.id === id).label) })} ${tr(error.message)}`
    next = { state: 'error', text }
  }
  saving.value = false
  // 저장 중에 보기를 옮겨도 실패는 알린다. 성공 문구는 누른 보기에서만 맞다
  if (session.userId === userId && (next?.state === 'error' || current.value === id)) notice.value = next
}
</script>
<template>
  <div class="planner-view-controls">
    <div class="planner-period" role="group" :aria-label="tr('기간 이동')">
      <button type="button" class="icon-button" :aria-label="tr(period.prev)" :title="tr(period.prev)" @click="shift(period.unit, -1)">‹</button>
      <h2 class="planner-period-label" aria-live="polite">{{ period.label.value }}</h2>
      <button type="button" class="icon-button" :aria-label="tr(period.next)" :title="tr(period.next)" @click="shift(period.unit, 1)">›</button>
      <button type="button" class="button-text" @click="goToday">{{ tr(period.today) }}</button>
    </div>
    <div class="planner-view-switch">
      <nav class="planner-mode-switch" :aria-label="tr('플래너 보기')"><router-link v-for="view in plannerViews" :key="view.id" :to="{ path: view.path, query: { ...route.query, date: moved ? localDate(cursor) : undefined } }" :aria-current="current === view.id ? 'page' : undefined">{{ tr(view.label) }}</router-link></nav>
      <button type="button" class="planner-save-default" :disabled="isDefault" :aria-busy="saving" :aria-disabled="saving" @click="saveDefault">{{ isDefault ? tr('기본 보기') : tr('이 보기를 기본으로') }}</button>
    </div>
    <p v-if="notice" class="input-field-help planner-view-notice" :data-state="notice.state" :role="notice.state === 'error' ? 'alert' : 'status'">{{ notice.text() }}</p>
  </div>
</template>
<style>
.planner-view-controls { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-lg) var(--space-xl); margin: 0 0 var(--space-xxl); }
.planner-period { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-sm); min-width: 0; }
.planner-period-label { margin: 0 var(--space-xs); font-family: var(--font-sans); font-size: var(--type-title-md-size); font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; }
.planner-view-switch { display: flex; align-items: center; gap: var(--space-md); }
.planner-view-notice { flex-basis: 100%; margin: 0; text-align: right; }
.planner-mode-switch { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: var(--sp-8); padding: var(--space-xs); border-radius: var(--radius-md); background: var(--color-surface); }
.planner-mode-switch a { display: grid; place-items: center; min-height: var(--tab-height); padding: 0 var(--space-xl); border: 1px solid transparent; border-radius: var(--radius-sm); font-size: var(--type-control-size); font-weight: 500; text-decoration: none; color: var(--color-body); text-align: center; white-space: nowrap; }
.planner-mode-switch a:hover:not([aria-current]) { background: var(--color-card); color: var(--color-foreground); }
/* 현재 보기는 세그먼트 선택 규칙과 같다: card 바탕 + 조작 경계 + 굵기(DESIGN.md 4장) */
.planner-mode-switch a[aria-current] { background: var(--color-card); border-color: var(--color-control-border); color: var(--color-foreground); font-weight: 600; }
.planner-save-default { min-height: var(--icon-button-size); padding: 0 var(--space-sm); border-radius: var(--radius-sm); font-size: var(--type-caption-size); font-weight: 600; color: var(--color-accent); white-space: nowrap; }
.planner-save-default:hover:not(:disabled) { background: var(--color-surface); }
.planner-save-default:disabled { color: var(--color-muted); cursor: default; }
@media (max-width: 600px) {
  .planner-view-switch { width: 100%; flex-direction: column; align-items: stretch; gap: var(--space-xs); }
  /* 좁은 화면: 기간 이름이 길면(주간 '11월 3주차 (11.16 ~ 11.22)') 줄을 바꾼다 */
  .planner-period-label { flex: 1 1 0; min-width: 0; white-space: normal; text-align: center; font-size: var(--type-body-size); }
  .planner-mode-switch a { padding: 0 var(--space-sm); }
  .planner-save-default { align-self: flex-end; }
}
</style>
