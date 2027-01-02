<script setup>
// 업무일지(/work/log, 설계 5-1): 한 달 달력에서 날짜를 고르고 그 날의 작업·공수·휴가를 적는다. 로그인해야 쓰고 계정에 저장한다.
import { computed, onBeforeUnmount, onMounted, watch } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRoute, useRouter } from 'vue-router'
import TbBanner from '../../design-system/components/TbBanner.vue'
import TbButton from '../../design-system/components/TbButton.vue'
import TbStateView from '../../design-system/components/TbStateView.vue'
import { confirmState, tbConfirm } from '../../design-system/components/tbConfirm.js'
import ListLoadState from '../../components/ListLoadState.vue'
import WorkLogCalendar from '../../components/worklog/WorkLogCalendar.vue'
import WorkLogDay from '../../components/worklog/WorkLogDay.vue'
import WorkLogImport from '../../components/worklog/WorkLogImport.vue'
import PageActions from '../../components/PageActions.vue'
import { listPending } from '../../features/records/listLoadState.mjs'
import { createLogEditor } from '../../components/worklog/logEditor.mjs'
import { createWorkDaysClient } from '../../features/work/workDaysClient.mjs'
import { apiRequest } from '../../features/auth/apiRequest.js'
import { kept, keptEntries } from '../../features/auth/keptDrafts.mjs'
import { useKeptDraft } from '../../features/records/useKeptDraft.mjs'
import KeptNotice from '../../components/KeptNotice.vue'
import { session, sessionNotice } from '../../features/auth/session.js'
import { dayBoundary } from '../../features/records/dayBoundary.mjs'
import { workRecordStore } from '../../store/workRecords'
import { wbsNodes, wbsStore } from '../../store/wbs'
import { bodyLocale, tr } from '../../store/locale'
import { formatDate } from '../../features/i18n/locale.mjs'
import { uuid } from '../../utils/uuid.mjs'

// 프로젝트는 업무 계획(WBS)의 최상위 항목이다
const projects = computed(() => wbsNodes.value.filter((node) => !node.parentId).map((node) => ({ id: String(node.id), title: node.title })))
const route = useRoute()
const router = useRouter()
const client = createWorkDaysClient(apiRequest)
const owner = () => session.userId, today = () => dayBoundary.today()
const createProject = (title) => wbsStore.create({ title, md: 1, progress: 0, owner: '미지정', body: '', startDate: '', endDate: '', parentId: null })
const importing = computed(() => route.query.mode === 'import')
const dayText = (date) => formatDate(new Date(date + 'T12:00:00'), bodyLocale.value, { month: 'long', day: 'numeric', weekday: 'short' })
const log = createLogEditor({
  client,
  owner,
  today,
  // 날짜를 고르지 않고 왔으면 로그인 전에 적던 날부터 연다
  first: () => route.query.date ?? keptEntries().filter((entry) => entry.key.startsWith('worklog:')).pop()?.data.date,
  settled: () => dayBoundary.settled(),
  projects: () => projects.value,
  confirm: tbConfirm,
  dismiss: () => confirmState.resolve?.(false),
  createLeave: (fields) => workRecordStore.create(fields),
  createProject,
  newId: () => uuid(),
  // 저장하다 로그인이 끝나면 묻지 못한다. 보관하지 못한 글은 사라진 사실만 알린다(DEC-103과 같다)
  lost: () => { sessionNotice.lostDraft = true },
  begin: () => keptDraft.begin(),
  tr,
  dayText,
})

// 누른 단추가 띠와 함께 사라지므로 본문으로 초점을 옮긴다(FailedSaves와 같다)
async function openMissed() {
  const { date } = log.missed
  if (await log.go(date, date.slice(0, 7))) document.getElementById('main-content')?.focus({ preventScroll: true })
}

// 로그인이 만료되면 적던 내용을 보관했다가 같은 계정으로 다시 로그인하면 그 날에 채운다(DEC-341~343)
const keptDraft = useKeptDraft('worklog', {
  id: () => log.date || undefined,
  path: () => '/work/log?date=' + log.date,
  label: () => tr('{date} 업무일지', { date: dayText(log.date) }),
  read: () => log.keep(),
  ready: () => log.status === 'ready',
  fill: (entry) => log.refill(entry) || 'saved',
  clear: () => log.empty(),
})
// 이 화면에서 다른 날의 `열기`를 고르면 그 날로 옮긴다. 옮기지 않기로 하면 열지 않는다
watch(() => (kept.moving ? '' : kept.opening), async (key) => {
  const [name, day] = key.split(':')
  if (name !== 'worklog' || !log.date || day === log.date) return
  await log.go(day, day.slice(0, 7))
  if (log.date !== day) kept.opening = ''
})

// 가져오기 화면의 날짜 링크는 이 화면이 그대로 남아 있어 주소의 날짜를 여기서 따라간다
watch(importing, (on) => {
  const day = route.query.date
  if (!on && day && day !== log.date) void log.go(day, day.slice(0, 7))
})

onBeforeRouteLeave(async () => {
  const leaving = await log.mayLeave()
  if (leaving && log.dirty) keptDraft.discard()
  return leaving
})
// 가져오기 화면으로 가면 달력과 날짜 칸이 가려지므로 적던 일지를 먼저 저장하거나 버린다
onBeforeRouteUpdate(async (to, from) => {
  if (to.query.mode !== 'import' || from.query.mode === 'import') return true
  if (!(await log.mayLeave())) return false
  if (log.dirty) { keptDraft.discard(); log.discard() }
  return true
})
// 로그인이 만료돼 보관한 일지가 있으면 가져오기보다 일지를 먼저 보인다
if (importing.value && keptEntries().some((entry) => entry.key.startsWith('worklog:'))) void router.replace({ query: { ...route.query, mode: undefined } })
function guardUnload(event) {
  if (!log.dirty) return
  event.preventDefault()
  event.returnValue = true
}
onMounted(() => window.addEventListener('beforeunload', guardUnload))
onBeforeUnmount(() => window.removeEventListener('beforeunload', guardUnload))
</script>

<template>
  <TbStateView v-if="log.status === 'login'" state="login" :title="tr('로그인하면 업무일지를 쓸 수 있어요')" :body="tr('업무일지는 계정에 저장돼 다른 기기에서도 이어 쓸 수 있어요.')" :action="{ label: tr('로그인'), to: '/auth/login' }" />
  <div v-else class="worklog">
    <KeptNotice :draft="keptDraft" />
    <WorkLogImport v-if="importing" :client="client" :owner="owner" :today="today" :projects="projects" :projects-ready="!listPending(wbsStore)" :create-project="createProject" @changed="log.load()" />
    <ListLoadState v-if="importing" :store="wbsStore" loading="프로젝트를 불러오는 중이에요." failed="프로젝트를 불러오지 못했어요. 연결을 확인하고 다시 시도해 주세요." />
    <template v-else>
    <PageActions><TbButton variant="ghost" :to="{ query: { mode: 'import' } }">{{ tr('기록 가져오기') }}</TbButton></PageActions>
    <!-- 띠는 한 번에 하나만 둔다(DESIGN.md 4장) -->
    <TbBanner v-if="log.missed" tone="danger" :title="tr('{date} 업무일지', { date: dayText(log.missed.date) })">{{ tr(log.missed.reason) }}<template #action><TbButton variant="secondary" @click="openMissed">{{ tr('그 날 보기') }}</TbButton></template></TbBanner>
    <TbBanner v-else-if="log.stale" tone="warning">{{ tr('달력을 새로 불러오지 못했어요. 적던 내용은 그대로 있어요.') }}<template #action><TbButton variant="secondary" @click="log.load()">{{ tr('다시 시도') }}</TbButton></template></TbBanner>
    <WorkLogCalendar v-if="log.month" :log="log" :today="dayBoundary.today()" />
    <TbStateView v-if="log.status === 'loading'" state="loading" :title="tr('업무일지를 불러오는 중이에요')" />
    <TbStateView v-else-if="log.status === 'error'" state="error" :title="tr('업무일지를 불러오지 못했어요')" :body="tr('연결을 확인한 뒤 다시 시도해 주세요.')" :action="{ label: tr('다시 시도'), onClick: () => log.load() }" />
    <template v-else>
      <ListLoadState :store="wbsStore" loading="프로젝트를 불러오는 중이에요." failed="프로젝트를 불러오지 못했어요. 연결을 확인하고 다시 시도해 주세요." />
      <WorkLogDay :log="log" :projects="projects" />
    </template>
    </template>
  </div>
</template>

<style scoped>
.worklog { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--sp-16); }
</style>
