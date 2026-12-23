<script setup>
// 업무 리포트의 탭 4개. 탭을 바꾸면 패널이 사라지므로 고치던 글·계획·분류는 모두 여기서 들고 있는다.
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'
import CheckPanel from './CheckPanel.vue'
import EffortPanel from './EffortPanel.vue'
import ResultPanel from './ResultPanel.vue'
import WeeklyPanel from './WeeklyPanel.vue'
import { usePeriod } from './usePeriod.mjs'
import { useRecords } from './useRecords.mjs'
import { useWeekly } from './useWeekly.mjs'
import TbTabs from '../../design-system/components/TbTabs.vue'
import { tbConfirm } from '../../design-system/components/tbConfirm.js'
import { apiRequest } from '../../features/auth/apiRequest.js'
import { session, sessionNotice } from '../../features/auth/session.js'
import { createWorkDaysClient } from '../../features/work/workDaysClient.mjs'
import { tr } from '../../store/locale'

// 화면은 계정마다 새로 만들어진다(WorkReportView의 key). 그 사이 끝난 확인 창이나 저장이 다른 계정으로 나가지 않게 한 번 더 막는다
const owner = session.userId
const client = createWorkDaysClient((path, options) => (session.userId === owner ? apiRequest(path, options) : Promise.reject(new Error('stale account'))))
const weekly = useWeekly(client)
const period = usePeriod(client, owner)
const records = useRecords(client)

const tab = ref('weekly')
watch(tab, (id) => {
  if (id === 'weekly') { void weekly.ensure(); return }
  void period.ensure()
  if (id === 'effort') void records.rates.ensure()
  if (id === 'result') { void records.categories.ensure(); void records.defects.ensure() }
}, { immediate: true })

const unsaved = () => weekly.unsaved || [weekly.template, records.rates, records.categories, records.defects].some((record) => record.state.dirty)
// 로그아웃하거나 계정이 바뀌었으면 남길 것이 없으므로 묻지 않는다
const mayLeave = async () => session.userId !== owner || !unsaved() || tbConfirm({ tone: 'destructive', title: tr('작성 중인 내용을 버릴까요?'), description: tr('지금까지 입력한 내용은 저장되지 않아요.'), confirmLabel: tr('버리기') })
onBeforeRouteLeave(mayLeave)
function guardUnload(event) {
  if (!unsaved()) return
  event.preventDefault()
  event.returnValue = true
}
// 로그인이 끝나거나 계정이 바뀌면 이 화면은 묻지 못하고 사라진다. 내용은 남기지 않고 사라진 사실만 알린다(DEC-103과 같다)
onBeforeUnmount(() => { if (session.userId !== owner && unsaved()) sessionNotice.lostDraft = true })
onMounted(() => window.addEventListener('beforeunload', guardUnload))
onBeforeUnmount(() => window.removeEventListener('beforeunload', guardUnload))
</script>

<template>
  <div class="work-report">
    <TbTabs v-model="tab" :label="tr('업무 리포트')" :tabs="[{ id: 'weekly', label: tr('주간보고') }, { id: 'effort', label: tr('공수') }, { id: 'result', label: tr('실적') }, { id: 'check', label: tr('점검') }]">
      <template #panel-weekly><div class="report-stack"><WeeklyPanel :weekly="weekly" /></div></template>
      <template #panel-effort><div class="report-stack"><EffortPanel :period="period" :records="records" /></div></template>
      <template #panel-result><ResultPanel :period="period" :records="records" /></template>
      <template #panel-check><div class="report-stack"><CheckPanel :period="period" /></div></template>
    </TbTabs>
  </div>
</template>

<style>
/* 네 패널이 함께 쓰는 구획. 카드 대신 선으로 나눈다 */
.work-report { margin-bottom: var(--sp-32); }
.work-report .report-stack { display: grid; gap: var(--sp-16); min-width: 0; }
.work-report .report-stack > * { min-width: 0; }
.work-report .report-section { display: grid; gap: var(--sp-12); min-width: 0; padding-top: var(--sp-16); border-top: 1px solid var(--c-line); }
.work-report .report-section > * { min-width: 0; }
.work-report .report-section :is(h3, h4, p) { margin: 0; }
.work-report .report-counts { margin: 0; font-variant-numeric: tabular-nums; }
.work-report .report-titles { margin: 0; padding-left: var(--sp-20); overflow-wrap: anywhere; }
</style>
