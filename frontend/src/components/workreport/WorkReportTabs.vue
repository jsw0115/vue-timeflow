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
import KeptNotice from '../KeptNotice.vue'
import TbTabs from '../../design-system/components/TbTabs.vue'
import { apiRequest } from '../../features/auth/apiRequest.js'
import { keptEntries } from '../../features/auth/keptDrafts.mjs'
import { session, sessionNotice } from '../../features/auth/session.js'
import { mayLeave as askLeave, useKeptDraft } from '../../features/records/useKeptDraft.mjs'
import { hasHidden, hideSecrets, showSecrets } from '../../features/work/secrets.mjs'
import { createWorkDaysClient } from '../../features/work/workDaysClient.mjs'
import { tr } from '../../store/locale'

// 화면은 계정마다 새로 만들어진다(WorkReportView의 key). 그 사이 끝난 확인 창이나 저장이 다른 계정으로 나가지 않게 한 번 더 막는다
const owner = session.userId
const client = createWorkDaysClient((path, options) => (session.userId === owner ? apiRequest(path, options) : Promise.reject(new Error('stale account'))))
const weekly = useWeekly(client)
const period = usePeriod(client, owner)
const records = useRecords(client)
const parts = { current: weekly.current, next: weekly.next, template: weekly.template, rates: records.rates, categories: records.categories, defects: records.defects }

// 로그인 전에 적던 것이 있으면 그 주와 그 기록부터 읽는다. 다 읽은 뒤에 채운다
const waiting = keptEntries().find((entry) => entry.key === 'workreport:me')?.data ?? {}
if (waiting.monday) void weekly.load(waiting.monday)
for (const name of ['rates', 'categories', 'defects']) if (waiting[name]) void parts[name].ensure()

const tab = ref('weekly')
watch(tab, (id) => {
  if (id === 'weekly') { void weekly.ensure(); return }
  void period.ensure()
  if (id === 'effort') void records.rates.ensure()
  if (id === 'result') { void records.categories.ensure(); void records.defects.ensure() }
}, { immediate: true })

const unsaved = () => weekly.unsaved || Object.values(parts).some((record) => record.state.dirty)
// 로그인이 만료되면 고친 것만 한 항목으로 보관했다가 같은 계정으로 다시 로그인하면 채운다(DEC-341~343).
// 저장은 기록마다 따로라 그때마다 지우지 않는다. 고친 것이 모두 없어지면 지우고, 채울 때 이미 저장된 것은 최신과 같아 건너뛴다
const keptDraft = useKeptDraft('workreport', {
  id: () => 'me',
  path: () => '/work/report',
  label: () => tr('업무 리포트'),
  read() {
    if (!unsaved()) return null
    const data = {
      monday: weekly.state.monday,
      ...hideSecrets({ text: weekly.state.override ?? undefined, own: [weekly.current, weekly.next].some((plan) => plan.own.title.trim()) ? [weekly.current.own, weekly.next.own] : undefined }),
      ...Object.fromEntries(Object.entries(parts).map(([name, record]) => [name, record.keep()])),
    }
    return { data, missed: hasHidden(data) }
  },
  ready: () => weekly.state.status === 'ready' && weekly.state.monday === (waiting.monday ?? weekly.state.monday) && Object.entries(parts).every(([name, record]) => !waiting[name] || record.state.status === 'ready'),
  fill({ data }) {
    if (data.text != null) weekly.text = showSecrets(data.text)
    showSecrets(data.own)?.forEach((own, i) => Object.assign([weekly.current, weekly.next][i].own, own))
    for (const [name, record] of Object.entries(parts)) if (data[name]) record.refill(data[name])
    return unsaved() || 'saved'
  },
})
// 로그아웃하거나 계정이 바뀌었으면 남길 것이 없으므로 묻지 않는다
async function mayLeave(to) {
  if (session.userId !== owner || !unsaved()) return true
  const leaving = await askLeave(to)
  if (leaving) keptDraft.discard()
  return leaving
}
onBeforeRouteLeave(mayLeave)
function guardUnload(event) {
  if (!unsaved()) return
  event.preventDefault()
  event.returnValue = true
}
// 로그인이 끝나거나 계정이 바뀌면 이 화면은 묻지 못하고 사라진다. 보관하지 못했으면 사라진 사실만 알린다(DEC-103과 같다)
onBeforeUnmount(() => { if (session.userId !== owner && unsaved() && !keptDraft.wasKept()) sessionNotice.lostDraft = true })
onMounted(() => window.addEventListener('beforeunload', guardUnload))
onBeforeUnmount(() => window.removeEventListener('beforeunload', guardUnload))
</script>

<template>
  <div class="work-report">
    <KeptNotice :draft="keptDraft" />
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
