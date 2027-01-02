<script setup>
// 오늘 화면(IA 12-1): 계획 대비 실제 타임라인·지금 시각·"지금부터 기록"이 주 열, 오늘 한눈에·빠른 기록·하루 마무리·위젯이 보조 열이다.
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AccountDayNotice from '../../components/AccountDayNotice.vue'
import ListLoadState from '../../components/ListLoadState.vue'
import QuickCapture from '../../components/QuickCapture.vue'
import TbBanner from '../../design-system/components/TbBanner.vue'
import TbButton from '../../design-system/components/TbButton.vue'
import TbIconButton from '../../design-system/components/TbIconButton.vue'
import TbPageHeader from '../../design-system/components/TbPageHeader.vue'
import TbRecordingBar from '../../design-system/components/TbRecordingBar.vue'
import TbSegmented from '../../design-system/components/TbSegmented.vue'
import TbStateView from '../../design-system/components/TbStateView.vue'
import RoutineUnread from '../routines/RoutineUnread.vue'
import AppIcon from '../../components/icons/AppIcon.vue'
import DayTimeline from '../../features/planner/DayTimeline.vue'
import PlanActualSummary from '../../features/planner/PlanActualSummary.vue'
import { eventsOn, nowMinutes, planGaps, recordingOn, useDayData, useNow } from '../../features/planner/dayData.js'
import { wallClock } from '../../features/quickInput/parseQuickInput.mjs'
import { useRecording } from '../../features/recording/useRecording.js'
import { clockText } from '../../features/recording/timer.mjs'
import { dayBoundary } from '../../features/records/dayBoundary.mjs'
import { bodyLocale, tr, unit } from '../../store/locale'
import { categoryText } from '../../store/categories'
import { formatDate } from '../../features/i18n/locale.mjs'
import { tasks, taskStore, routines, events, eventStore, toggleRoutine, isRoutineToday, routineStore } from '../../store/appState'
import { listFailed, listLoading } from '../../features/records/listLoadState.mjs'
import { localDate } from '../../utils/postValidation.mjs'
import { HOME_CONTENT } from '../../store/formProfile'
import LocalPickNote from '../../components/LocalPickNote.vue'
import StartSyncNote from '../../features/offline/StartSyncNote.vue'
import { dashboardState, WIDGET_CATALOG, cycleSize, toggleVisible, moveWidget, resetLayout } from '../../store/dashboard'
import { dismissPersonaHint, personaStart } from '../../store/personaStart'
import { session } from '../../features/auth/session.js'
import { apiRequest } from '../../features/auth/apiRequest.js'
import { loadPublicContent, quoteOfDay } from '../../features/content/publicContent.mjs'
import { activityStore, applicationStore } from '../../store/careerLedger'
import { activityTypeLabel, dueLabel, recentActivities, upcomingDates } from '../../features/career/careerModel.mjs'

const route = useRoute()
const router = useRouter()

/* 날짜와 지금: ?date=가 없으면 지금이 든 하루(계정 시간대·하루 시작 시각 기준)다. 자정·하루 시작 시각을 넘으면 따라 바뀐다 */
const now = useNow()
const startHour = computed(() => dayBoundary.state.startHour)
const today = computed(() => dayBoundary.today(new Date(now.value)))
const isDate = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(+new Date(v + 'T12:00:00'))
const date = computed(() => (isDate(route.query.date) ? route.query.date : today.value))
const isToday = computed(() => date.value === today.value)
const shiftDate = (n) => { const d = new Date(date.value + 'T12:00:00'); d.setDate(d.getDate() + n); return localDate(d) }
const dateLabel = computed(() => formatDate(new Date(date.value + 'T12:00:00'), bodyLocale.value, { dateStyle: 'full' }))
const wall = computed(() => new Date(wallClock(now.value, dayBoundary.state.timeZone)).toISOString())
const clock = computed(() => wall.value.slice(11, 16))
// 하루 시작 시각 뒤 새벽이면 보이는 날짜(date)는 전날이라, <time>의 기계 값은 지금의 달력 날짜로 쓴다
const clockIso = computed(() => wall.value.slice(0, 16))
const nowMin = computed(() => nowMinutes(date.value, startHour.value, now.value))
// 화면을 켜 둔 채 날이 바뀌면 루틴의 어제 체크를 비우고 다시 읽는다. 루틴 안내는 이 화면에서만 보인다
watch(now, () => void routineStore.refreshDay(), { immediate: true })
onBeforeUnmount(() => { routineStore.notice.message = '' })

/* 타임라인: 플래너 일간과 같은 데이터·컴포넌트 */
const { blocks: dayBlocks, records: dayRecords, events: dayEvents, reloadBlocks, applyBlock, planState, planFailed, planPending, retryPlan } = useDayData(date)
const filter = ref('all')
const FILTERS = computed(() => [{ value: 'all', label: tr('모두') }, { value: 'plan', label: tr('계획') }, { value: 'actual', label: tr('실제') }])

/* 지금부터 기록: 서버 기록(useRecording) 하나. 기록 중이면 버튼 대신 기록 막대가 신호색 면 하나다(DESIGN.md 2장) */
const { active: recording, pending, error: recordError, busy: recordBusy, loaded: recordLoaded, elapsed, undoable, refresh: refreshRecords, toggle, finish, retry } = useRecording()
// 로그인했는데 서버 기록을 아직 못 읽었으면 타임라인의 "없어요"는 사실이 아니다. 못 읽었으면 오류 상태와 다시 시도를 보인다
const recordsUnknown = computed(() => !!session.userId && !recordLoaded.value)
const recordsFailed = computed(() => recordsUnknown.value && !!recordError.value)
// '계획 대비 실제' 위젯: 못 읽은 계획·기록을 없다고 적지 않는다. 계정의 하루 시작 시각을 모르면 그날 몫을 자를 수 없어 합계를 내지 않는다
const dayLoading = computed(() => !!session.userId && dayBoundary.state.status === 'loading')
const dayFailed = computed(() => !!session.userId && dayBoundary.state.status === 'error')
const actualState = computed(() => (!session.userId ? 'login' : dayFailed.value || recordsFailed.value ? 'error' : dayLoading.value || recordsUnknown.value ? 'loading' : 'ready'))
// 타임라인의 기록 중 블록. 보는 날짜와 겹칠 때만 넘긴다
const live = computed(() => recordingOn({ date: date.value, recording: recording.value, pending: pending.value, now: now.value }))
/** 못 읽은 것만 다시 읽는다 */
const retryDay = () => Promise.all([dayFailed.value && dayBoundary.load(), retryPlan(), recordsFailed.value && refreshRecords()])
// 모르는 쪽이 있으면 시간표도 없다고 말하지 않는다. 실제만 볼 때는 계획을 못 읽은 것과 상관없다
const unknown = (state) => state === 'loading' || state === 'error'
const timelineUnknown = computed(() => unknown(actualState.value) || (filter.value !== 'actual' && unknown(planState.value)))
const gaps = computed(() => (timelineUnknown.value ? [] : planGaps({ date: date.value, events: dayEvents.value, records: dayRecords.value, recording: live.value.recording })))
const recordingShell = inject('recordingShell', null)
const recordTitle = ref(tr('실제 기록'))
const recordInput = ref(null)
const recordButton = ref(null)
const recordElapsed = computed(() => clockText(elapsed.value))
async function startRecord() {
  // 로그아웃이면 기록은 서버 전용이라 오류 대신 로그인 안내 시트를 연다(IA 3-5, F4)
  if (!session.userId) { recordingShell?.requireLogin(); return }
  const result = await toggle(recordTitle.value)
  if (!result || result.state === 'COMPLETED') return
  recordingShell?.started(result)
  // 누른 버튼이 기록 막대로 바뀌므로 포커스를 막대의 종료 버튼으로 옮긴다
  await nextTick()
  document.querySelector('.today-recording button')?.focus()
}
// 종료는 셸과 같은 길(공용 알림 영역에 한 번 알림). 보관된 종료 요청이 있으면 다시 보내고, 새 기록은 시작하지 않는다
async function stopRecord() {
  if (recordingShell) await recordingShell.stop()
  else await (pending.value?.kind === 'finish' ? retry() : finish())
  await nextTick()
  // "되돌리기"에 포커스가 있으면 빼앗지 않는다
  if (!recording.value && !document.activeElement?.closest?.('.tb-toast')) recordButton.value?.$el?.focus()
}
// R 단축키(App.vue)는 /?record=1로 온다. 기록 입력에 포커스하고 주소에서 떼어 다시 눌러도 같은 길이 되게 한다
async function focusRecord() {
  if (route.query.record !== '1') return
  await nextTick()
  recordInput.value?.focus()
  const { record, ...rest } = route.query
  router.replace({ query: rest })
}
onMounted(focusRecord)
watch(() => route.query.record, focusRecord)

/* 보조 열: 오늘 한눈에·오늘의 문장·위젯(실제 저장소만 읽는다) */
// 커리어 요약 위젯: 로그인 계정의 서버 지원·활동 기록만 쓴다. 로그아웃이면 안내만 보인다
const careerUpcoming = computed(() => (session.userId ? upcomingDates(applicationStore.list.value, today.value, 14).slice(0, 3) : []))
const careerRecent = computed(() => (session.userId ? recentActivities(activityStore.list.value, 1)[0] ?? null : null))
const bestStreak = computed(() => Math.max(0, ...routines.value.map((r) => r.streak ?? 0)))
const bestEver = computed(() => Math.max(0, ...routines.value.map((r) => r.best ?? 0)))
const todayRoutines = computed(() => (today.value, routines.value.filter((r) => isRoutineToday(r))))
const doneRate = computed(() => tasks.value.length ? Math.round(tasks.value.filter(x => x.done).length / tasks.value.length * 100) : 0)
const routineDone = computed(() => todayRoutines.value.filter(r => r.done).length)
const routinePercent = computed(() => todayRoutines.value.length ? Math.round(routineDone.value / todayRoutines.value.length * 100) : 0)
// 오늘의 문장(Q-29): 관리자가 공개한 명언 중 날짜마다 하나. 로그인 상태에서만 서버에서 읽고, 없거나 못 읽으면 보이지 않는다
const publicContent = ref([])
watch(() => session.userId, async (id) => {
  publicContent.value = []
  if (!id) return
  try { const rows = await loadPublicContent(apiRequest); if (session.userId === id) publicContent.value = rows ?? [] } catch { publicContent.value = [] }
}, { immediate: true })
const quote = computed(() => quoteOfDay(publicContent.value, today.value))
const todayEvents = computed(() => eventsOn(events.value, today.value))
// 목록을 아직 못 읽었으면 없다거나 0개라고 말하지 않는다(IMP-059 (2)·IMP-064 (2)). 빈 글자면 읽었다는 뜻이다
const unknownText = (store) => (listLoading(store) ? tr('불러오는 중') : listFailed(store) ? tr('확인하지 못했어요') : '')
const eventsUnknown = computed(() => unknownText(eventStore))
const tasksUnknown = computed(() => unknownText(taskStore))
const routinesUnknown = computed(() => unknownText(routineStore))
// 이력을 못 읽은 루틴의 완료·연속은 기본값이라 루틴 목록처럼 '–'로 둔다. 로그아웃 루틴에는 이 칸이 없다
const unread = (routine) => routine.historyLoaded === false
const todayUnread = computed(() => todayRoutines.value.some(unread))
// 다시 읽기에 실패한 연속·달성률은 낡았을 수 있어 숫자를 비운다
const unsure = (item) => unread(item) || routineStore.historyFailed(item)
const streakUnread = computed(() => routines.value.some(unsure))
// 로그아웃 시연 기본 일정(EVENT_SEEDS, origin 'demo')은 내가 만든 일정처럼 보이지 않게 띠·한눈에·오늘의 흐름에서 예시라고 알린다(P7)
const demoEvents = computed(() => [...dayEvents.value, ...todayEvents.value].filter((e) => e.origin === 'demo'))
const todayDemoCount = computed(() => todayEvents.value.filter((e) => e.origin === 'demo').length)
// 저장 위치 띠(local)의 기본 문구에, 시연 일정이 보이면 예시라는 문장을 한 칸 띄워 잇는다
const localNotice = computed(() => [tr('이 브라우저에만 저장돼요. 로그인하면 계정에 저장해 다른 기기에서도 볼 수 있어요.'), demoEvents.value.length ? tr('예시 표시가 붙은 일정은 직접 만든 일정이 아니에요.') : ''].filter(Boolean).join(' '))
const pendingTasks = computed(() => tasks.value.filter(t => !t.done).length)
// 위젯을 옮기거나 숨기면 누른 단추가 다시 그려지거나 사라져 포커스가 본문으로 빠진다. 그려진 뒤에 다시 잡는다(IMP-052 (4))
// 이동 단추는 편집 막대의 첫째(앞으로)·둘째(뒤로)다
const focusMove = (id, direction) => document.querySelectorAll(`[data-widget="${id}"] .widget-editbar button`)[direction < 0 ? 0 : 1]?.focus()
async function shiftWidget(id, direction) {
  const index = visibleWidgets.value.findIndex(w => w.id === id)
  const neighbor = visibleWidgets.value[index + direction]
  if (!neighbor) return
  moveWidget(id, neighbor.id)
  await nextTick()
  focusMove(id, direction)
}
// 숨긴 뒤에는 다음 위젯(없으면 앞 위젯)의 이동 단추로 간다. 이름에 위젯이 들어 있고, 한 번 더 눌러도 또 숨기지 않는다
async function hideWidget(id) {
  const index = visibleWidgets.value.findIndex(w => w.id === id)
  toggleVisible(id)
  await nextTick()
  const next = visibleWidgets.value[index] ?? visibleWidgets.value[index - 1]
  if (next) focusMove(next.id, -1)
  else document.querySelector('[data-edit="manage"]')?.focus()
}

const content = HOME_CONTENT

const visibleWidgets = computed(() => dashboardState.layout.filter((w) => w.visible))

// 못 읽은 것은 상자 하나로 말한다(IMP-059 (3)). 실제 기록은 위젯과 상관없이(막힌 기록 버튼의 이유다), 계획은 '계획 대비 실제' 위젯을 끈 사람에게만 알린다(IMP-052 (6))
// retrying은 다시 읽는 동안 붙잡는 제목이다. 다시 읽기 시작하면 실패 표시가 먼저 사라진다
const retrying = ref('')
const planError = ref(null)
const timeline = ref(null)
const planNotice = computed(() => !visibleWidgets.value.some((w) => w.id === 'planActual') && planFailed.value)
const failedTitle = computed(() => {
  if (recordsFailed.value) return planNotice.value ? tr('계획과 실제 기록을 불러오지 못했어요') : tr('실제 기록을 불러오지 못했어요')
  return planNotice.value ? tr('계획을 불러오지 못했어요') : ''
})
const noticeTitle = computed(() => retrying.value || failedTitle.value)
function retryNotice() {
  if (retrying.value) return
  retrying.value = failedTitle.value
  void retryDay()
}
watch(() => !!retrying.value && !planPending.value && !recordBusy.value && !dayLoading.value, async (done) => {
  if (!done) return
  const focused = planError.value?.$el.contains(document.activeElement)
  retrying.value = ''
  await nextTick()
  if (focused && !failedTitle.value) timeline.value?.$el.querySelector('.tl-scroll')?.focus()
}, { flush: 'post' })
// 계정 정보를 못 읽은 이유는 '계획 대비 실제'·루틴 위젯이 알린다. 둘 다 끄면 타임라인 위에서 알린다(IMP-059 (1))
const dayNotice = computed(() => !visibleWidgets.value.some((w) => w.id === 'planActual' || w.id === 'routine'))
const draggingId = ref(null)
function onDragStart(id) {
  draggingId.value = id
}
function onDrop(id) {
  if (draggingId.value && draggingId.value !== id) moveWidget(draggingId.value, id)
  draggingId.value = null
}
</script>

<template>
  <section class="today">
    <TbPageHeader :title="tr('오늘')" :description="dateLabel">
      <template #more>
        <nav class="today-dates" :aria-label="tr('날짜 이동')">
          <RouterLink class="today-step" :to="{ path: '/', query: { date: shiftDate(-1) } }" :aria-label="tr('전날')"><AppIcon name="chevronLeft" /></RouterLink>
          <TbButton v-if="!isToday" variant="ghost" to="/">{{ tr('오늘로') }}</TbButton>
          <RouterLink class="today-step" :to="{ path: '/', query: { date: shiftDate(1) } }" :aria-label="tr('다음 날')"><AppIcon name="chevronRight" /></RouterLink>
        </nav>
      </template>
    </TbPageHeader>
    <!-- 로그아웃이면 할 일·루틴·일정은 이 브라우저에만 있다(P7). 실제 기록은 서버 전용이라 로그인해야 남는다 -->
    <TbBanner v-if="!session.userId" tone="local">{{ localNotice }}</TbBanner>

    <div class="today-grid">
      <section class="today-main" aria-labelledby="today-timeline-title">
        <h2 id="today-timeline-title" class="sr-only">{{ tr('계획과 실제 기록') }}</h2>
        <div class="today-now">
          <time v-if="isToday" class="num today-clock" :datetime="clockIso">{{ clock }}</time>
          <TbRecordingBar v-if="recording" class="today-recording" :recording="recording" :elapsed="recordElapsed" placement="bar" @stop="stopRecord" />
          <form v-else class="today-record" @submit.prevent="startRecord">
            <label for="today-record-title" class="today-record-label">{{ tr('기록할 활동') }}</label>
            <div class="today-record-row">
              <input id="today-record-title" ref="recordInput" v-model="recordTitle" class="today-record-input" maxlength="200" :disabled="!!pending" :aria-describedby="recordError && session.userId && recordLoaded ? 'today-record-error' : undefined" />
              <TbButton ref="recordButton" type="submit" variant="record" :loading="recordBusy" :disabled="!!session.userId && !recordLoaded">{{ pending ? tr('기록 저장 다시 시도') : tr('지금부터 기록') }}</TbButton>
            </div>
            <!-- 로그아웃 상태의 안내 문구는 오류로 보이지 않는다(누르면 로그인 시트) -->
            <p v-if="recordError && session.userId && recordLoaded" id="today-record-error" class="today-record-error" role="alert">{{ tr(recordError) }}</p>
          </form>
        </div>
        <!-- 아래 상자가 있으면 그 다시 시도가 계정 정보도 다시 읽으므로 겹쳐 알리지 않는다 -->
        <AccountDayNotice v-if="dayNotice && !noticeTitle" />
        <!-- 못 읽은 이유와 다시 시도. 이 화면은 쓰던 내용을 보관하지 않으므로 TbStateView 기본 본문(쓴 내용 보존 약속)을 쓰지 않는다 -->
        <TbStateView v-if="noticeTitle" ref="planError" state="error" :title="noticeTitle" :body="retrying ? tr('불러오는 중') : tr('연결을 확인한 뒤 다시 시도해 주세요')" :action="{ label: tr('다시 시도'), onClick: retryNotice }" />
        <TbSegmented v-model="filter" :options="FILTERS" :label="tr('타임라인에 보일 기록')" />
        <DayTimeline ref="timeline" :date="date" :blocks="dayBlocks" :events="dayEvents" :records="dayRecords" :now-minutes="nowMin" :recording="live.recording" :now-ms="live.nowMs" :filter="filter" :loading="timelineUnknown" :gaps="gaps" full-day :reload-blocks="reloadBlocks" :apply-block="applyBlock" :toast-blocked="!!undoable && !undoable.hidden" />
      </section>

      <div class="today-side">
        <!-- 사용자 유형을 아직 고르지 않았으면 한 번 안내한다(설계 18 5절). 강제로 바꾸지 않고 닫을 수 있다 -->
        <p v-if="!personaStart.loading && !personaStart.persona && !personaStart.hintDismissed" class="persona-hint" role="note">
          <span>{{ tr('사용자 유형을 고르면 자주 쓰는 메뉴와 홈을 내게 맞춰 줘요.') }}</span>
          <span class="persona-hint-actions"><router-link to="/settings/env" class="inline-link">{{ tr('유형 고르기') }}</router-link><TbButton variant="ghost" size="dense" @click="dismissPersonaHint">{{ tr('닫기') }}</TbButton></span>
        </p>
        <dl class="today-glance" :aria-label="tr('오늘 한눈에')">
          <div><dt>{{ tr('오늘 일정') }}</dt><dd class="num"><small v-if="eventsUnknown">{{ eventsUnknown }}</small><template v-else>{{ todayEvents.length }}<small v-if="todayDemoCount"> · {{ tr('예시 {n}', { n: todayDemoCount }) }}</small></template></dd></div>
          <div><dt>{{ tr('남은 할 일') }}</dt><dd class="num"><small v-if="tasksUnknown">{{ tasksUnknown }}</small><template v-else>{{ pendingTasks }}</template></dd></div>
          <div><dt>{{ tr('오늘 루틴') }}</dt><dd class="num"><small v-if="routinesUnknown">{{ routinesUnknown }}</small><template v-else>{{ todayUnread ? '–' : routineDone }}<small>/{{ todayRoutines.length }}</small></template></dd></div>
        </dl>
        <!-- 위젯을 꺼도 다시 읽을 수 있게 한눈에 아래에 둔다. 읽는 중은 위 글자가 알린다 -->
        <ListLoadState quiet :store="taskStore" loading="할 일을 불러오는 중이에요" failed="할 일을 불러오지 못했어요" />
        <ListLoadState quiet :store="routineStore" loading="루틴을 불러오는 중이에요." failed="루틴을 불러오지 못했어요. 연결을 확인하고 다시 시도해 주세요." />
        <ListLoadState v-if="!visibleWidgets.some((v) => v.id === 'routine')" quiet :store="routineStore.history" loading="완료 여부를 확인하는 중이에요" failed="완료 여부를 확인하지 못했어요" />
        <!-- 빠른 기록(PR-09 3단계): 해석 미리보기를 확인한 뒤 바로 저장한다. 오전·오후가 모호하면 고르기 전에는 일정으로 저장하지 않는다 -->
        <QuickCapture :placeholder="tr(content.heroPlaceholder)" />
        <RouterLink class="today-close" :to="{ path: '/planner/daily', query: { date: date } }">{{ tr('하루 마무리') }}<AppIcon name="chevronRight" :size="16" /></RouterLink>
        <figure v-if="quote" class="today-quote" :aria-label="tr('오늘의 문장')">
          <blockquote>{{ quote.text }}</blockquote>
          <figcaption v-if="quote.by">{{ quote.by }}</figcaption>
        </figure>

        <section class="dashboard" aria-labelledby="dashboard-title">
        <div class="widget-toolbar">
          <div class="widget-toolbar-copy"><h2 id="dashboard-title">{{ tr('나의 대시보드') }}</h2><p>{{ dashboardState.editing ? tr('이동 버튼이나 드래그로 순서를 바꾸세요. 숨긴 카드는 위젯 관리에서 복원할 수 있어요.') : tr('오늘의 할 일을 한눈에 보고 바로 실행하세요.') }}</p><StartSyncNote v-if="session.userId" /></div>
          <div class="filter" role="group" :aria-label="tr('대시보드 보기 방식')">
            <button :class="{ selected: !dashboardState.editing }" :aria-pressed="!dashboardState.editing" @click="dashboardState.editing = false">{{ tr('보기') }}</button>
            <button :class="{ selected: dashboardState.editing }" :aria-pressed="dashboardState.editing" @click="dashboardState.editing = true">{{ tr('화면 편집') }}</button>
          </div>
          <TbIconButton v-if="dashboardState.editing" data-edit="manage" icon="sliders" :label="tr('위젯 관리')" :title="tr('위젯 관리')" @click="router.push('/settings/widgets')" />
          <TbIconButton v-if="dashboardState.editing" icon="sync" :label="tr('레이아웃 초기화')" :title="tr('레이아웃 초기화')" @click="resetLayout" />
        </div>
        <LocalPickNote v-if="dashboardState.editing" part="layout" />

        <div class="widget-grid" :class="{ editing: dashboardState.editing }">
          <article
            v-for="w in visibleWidgets"
            :key="w.id"
            :data-widget="w.id"
            class="widget"
            :class="[
              'w-' + w.size,
              { editing: dashboardState.editing, dragging: draggingId === w.id, routine: w.id === 'routine', 'metric-widget': ['tasksProgress', 'routineRate', 'eventsCount'].includes(w.id) },
            ]"
            :draggable="dashboardState.editing"
            @dragstart="onDragStart(w.id)"
            @dragover.prevent
            @drop="onDrop(w.id)"
          >
            <div v-if="dashboardState.editing" class="widget-editbar">
              <span class="widget-editbar-name">{{ tr(WIDGET_CATALOG[w.id]?.title) }}</span>
              <TbButton variant="ghost" size="dense" :disabled="visibleWidgets[0]?.id === w.id" :aria-label="tr('{name} 앞으로 이동', { name: tr(WIDGET_CATALOG[w.id]?.title) })" @click="shiftWidget(w.id, -1)">{{ tr('앞으로') }}</TbButton>
              <TbButton variant="ghost" size="dense" :disabled="visibleWidgets[visibleWidgets.length - 1]?.id === w.id" :aria-label="tr('{name} 뒤로 이동', { name: tr(WIDGET_CATALOG[w.id]?.title) })" @click="shiftWidget(w.id, 1)">{{ tr('뒤로') }}</TbButton>
              <TbIconButton icon="grid" :label="tr('크기 변경')" :title="tr('크기 변경')" @click="cycleSize(w.id)" />
              <TbIconButton icon="close" :label="tr('숨기기')" :title="tr('숨기기')" @click="hideWidget(w.id)" />
            </div>

            <template v-if="w.id === 'events'">
              <div class="head"><div><h3>{{ tr('오늘의 흐름') }}</h3><p>{{ tr('계획과 실제 기록을 확인하세요') }}</p></div><button @click="router.push('/planner')">{{ tr('플래너 열기 →') }}</button></div>
              <div class="event" v-for="event in todayEvents" :key="event.occurrenceKey"><time>{{ event.time }}</time><i></i><span><b>{{ event.title }}<span v-if="event.origin === 'demo'" class="tag">{{ tr('예시') }}</span></b><small>{{ [categoryText(event.tag ?? ''), tr('{time}까지', { time: (event.endDate && event.endDate !== today ? event.endDate.slice(5) + ' ' : '') + event.endTime })].filter(Boolean).join(' · ') }}</small></span></div>
              <p v-if="eventsUnknown" class="empty-state">{{ eventsUnknown }}</p>
              <p v-else-if="!todayEvents.length" class="empty-state">{{ tr('오늘 예정된 일정이 없어요. \'플래너 열기\'에서 하루를 계획해 보세요.') }}</p>
            </template>

            <template v-else-if="w.id === 'planActual'">
              <div class="head"><div><h3>{{ tr('계획 대비 실제') }}</h3><p>{{ isToday ? tr('오늘 계획한 시간과 끝낸 기록') : dateLabel }}</p></div></div>
              <PlanActualSummary :date="date" :blocks="dayBlocks" :events="dayEvents" :records="dayRecords" :plan-state="planState" :actual-state="actualState" :recording="recording" :retry="retryDay" :day-notice-shown="visibleWidgets.some((v) => v.id === 'routine')" />
            </template>

            <template v-else-if="w.id === 'routine'">
              <div class="head"><div><h3>{{ tr('오늘의 루틴') }}</h3><p>{{ tr('작은 반복이 하루를 만들어요') }}</p></div><button @click="router.push('/routines')">{{ tr('전체 보기 →') }}</button></div>
              <AccountDayNotice />
              <p v-if="routineStore.notice.message" class="input-field-help" data-state="error" role="alert">{{ tr(routineStore.notice.message) }}</p>
              <label v-for="item in todayRoutines" :key="item.id"><RoutineUnread v-if="unread(item)" :failed="routineStore.historyFailed(item)" /><input v-else type="checkbox" :checked="item.done" :aria-busy="routineStore.isBusy(item) ? 'true' : undefined" @click.prevent="toggleRoutine(item)" /><span :class="{ done: item.done }">{{ item.title }}</span><small>{{ item.time }} · {{ tr('{n}일 연속', { n: unsure(item) ? '–' : item.streak }) }}</small></label>
              <ListLoadState quiet :store="routineStore.history" loading="완료 여부를 확인하는 중이에요" failed="완료 여부를 확인하지 못했어요" />
              <p v-if="routinesUnknown" class="empty-state">{{ routinesUnknown }}</p>
              <p v-else-if="!todayRoutines.length" class="empty-state">{{ tr('오늘 예정된 루틴이 없어요. \'전체 보기\'에서 루틴을 만들거나 쉬는 날을 확인해 보세요.') }}</p>
            </template>

            <template v-else-if="w.id === 'tasksProgress'">
              <span>{{ tr('할 일 진행') }}</span>
              <p v-if="tasksUnknown">{{ tasksUnknown }}</p>
              <template v-else>
                <b>{{ doneRate }}<small>%</small></b>
                <div class="progress"><em :style="{ width: doneRate + '%' }"></em></div>
                <p>{{ tr('{done}/{all} 완료', { done: tasks.filter((x) => x.done).length, all: tasks.length }) }}</p>
              </template>
            </template>

            <template v-else-if="w.id === 'routineRate'">
              <span>{{ tr('루틴 달성률') }}</span>
              <p v-if="routinesUnknown">{{ routinesUnknown }}</p>
              <template v-else>
                <b>{{ todayUnread ? '–' : routinePercent }}<small v-if="!todayUnread">%</small></b>
                <div v-if="!todayUnread" class="progress green"><em :style="{ width: routinePercent + '%' }"></em></div>
                <p>{{ tr('{done}/{all} 완료', { done: todayUnread ? '–' : routineDone, all: todayRoutines.length }) }}</p>
              </template>
            </template>

            <template v-else-if="w.id === 'eventsCount'">
              <span>{{ tr('오늘 일정') }}</span>
              <p v-if="eventsUnknown">{{ eventsUnknown }}</p>
              <template v-else><b>{{ todayEvents.length }}<small v-if="bodyLocale === 'ko'">개</small></b><p>{{ todayEvents[0] ? todayEvents[0].time + ' · ' + todayEvents[0].title : tr('등록된 일정이 없어요') }}</p></template>
            </template>

            <template v-else-if="w.id === 'streak'">
              <span>{{ tr('연속 기록') }}</span>
              <p v-if="routinesUnknown">{{ routinesUnknown }}</p>
              <template v-else>
                <b class="figure">{{ streakUnread ? '–' : bestStreak }}<small v-if="!streakUnread">{{ unit('일', bestStreak) }}</small></b>
                <p>{{ tr('가장 긴 루틴 · 최고 {n}일', { n: streakUnread ? '–' : bestEver }) }}</p>
              </template>
            </template>

            <template v-else-if="w.id === 'career'">
              <div class="head"><div><h3>{{ tr('커리어 요약') }}</h3><p>{{ tr('14일 안 지원 마감·면접과 최근 활동') }}</p></div><button @click="router.push('/career')">{{ tr('커리어 대시보드 →') }}</button></div>
              <p v-if="!session.userId" class="empty-state">{{ tr('로그인하면 지원 마감과 최근 활동을 볼 수 있어요. 로그아웃 상태에서는 커리어 기록을 저장하지 않아요.') }}</p>
              <template v-else>
                <div v-for="row in careerUpcoming" :key="row.id" class="event"><time class="figure">{{ row.date.slice(5) }}</time><i></i><span><b>{{ row.company }} · {{ row.title }}</b><small>{{ row.label }} · {{ dueLabel(row.days) }}</small></span></div>
                <p v-if="!careerUpcoming.length" class="empty-state">{{ tr('14일 안에 다가오는 지원 마감이나 면접이 없어요. 취업·이직 지원에서 마감 날짜를 넣으면 여기에 보여요.') }}</p>
                <p v-if="careerRecent" class="career-recent"><span class="tag">{{ tr(activityTypeLabel(careerRecent.activityType)) }}</span> {{ tr('최근 활동') }} · {{ careerRecent.title }} <span class="figure">{{ careerRecent.date }}</span></p>
              </template>
            </template>
          </article>
        </div>
        </section>
      </div>
    </div>
  </section>
</template>

<style scoped>
.today { display: grid; gap: var(--sp-24); min-width: 0; }
.today :deep(.tb-page-header) { margin: 0; }
.today-grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--sp-32); align-items: start; }
.today-main, .today-side { display: grid; gap: var(--sp-16); min-width: 0; }
.today-main > .tb-segmented { justify-self: start; }
.today-side { grid-template-columns: minmax(0, 1fr); gap: var(--sp-24); }

/* 날짜 이동: 눌림 영역 44, 링크라 주소(?date=)로 남는다 */
.today-dates { display: flex; align-items: center; gap: var(--sp-8); }
.today-step { display: inline-grid; place-items: center; width: var(--hit-min); height: var(--hit-min); border: 1px solid var(--c-line-strong); border-radius: var(--r-6); background: var(--c-surface); color: var(--c-ink); }
@media (hover: hover) and (pointer: fine) { .today-step:hover { background: var(--c-surface-sunken); } }
.today-step:focus, .today-close:focus, .today-record-input:focus { outline: 2px solid var(--c-ink); outline-offset: var(--sp-2); }
.today-step:focus:not(:focus-visible), .today-close:focus:not(:focus-visible) { outline: none; }
[data-pointer="mouse"] .today-step:focus, [data-pointer="mouse"] .today-close:focus { outline: none; }
[data-theme="contrast"] .today-step:focus-visible, [data-theme="contrast"] .today-close:focus-visible, [data-theme="contrast"] .today-record-input:focus { outline-width: calc(var(--sp-2) + 1px); }

/* 지금 시각(display, 탭형 숫자)과 기록 입력. 지금 시각은 매분 바뀌지만 낭독하지 않는다 */
.num { font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1; }
.today-now { display: grid; gap: var(--sp-12); }
.today-clock { color: var(--c-ink); font-size: var(--t-display-size); line-height: var(--t-display-line); font-weight: var(--t-display-weight); letter-spacing: var(--t-display-track); }
.today-record { display: grid; gap: var(--sp-8); }
.today-record-label { color: var(--c-ink); font-size: var(--t-label-size); line-height: var(--t-label-line); font-weight: var(--t-body-strong-weight); }
.today-record-row { display: grid; gap: var(--sp-8); }
.today-record-input {
  min-width: 0; min-height: var(--control-h); padding: 0 var(--sp-12);
  border: 1px solid var(--c-line-strong); border-radius: var(--r-6); background: var(--c-surface); color: var(--c-ink);
  font-family: var(--font-sans); font-size: var(--t-body-size); line-height: var(--t-body-line);
}
.today-record-input:disabled { background: var(--c-disabled-bg); color: var(--c-disabled-fg); }
.today-record-error { margin: 0; color: var(--c-danger); font-size: var(--t-label-size); line-height: var(--t-label-line); }
.today-recording { min-height: var(--row-h); border-radius: var(--r-6); }

/* 보조 열 */
.persona-hint { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--sp-8) var(--sp-16); margin: 0; padding: var(--sp-12) var(--sp-16); border: 1px solid var(--c-line); border-radius: var(--r-10); background: var(--c-surface); color: var(--c-ink); font-size: var(--t-label-size); line-height: var(--t-label-line); }
.persona-hint-actions { display: flex; align-items: center; gap: var(--sp-12); }
.today-glance { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--sp-16); margin: 0; }
.today-glance dt { color: var(--c-muted); font-size: var(--t-label-size); line-height: var(--t-label-line); }
.today-glance dd { margin: var(--sp-4) 0 0; color: var(--c-ink); font-size: var(--t-title-1-size); line-height: var(--t-title-1-line); font-weight: var(--t-title-1-weight); }
.today-glance dd small { color: var(--c-muted); font-size: var(--t-label-size); font-weight: var(--t-label-weight); }
.today-close { display: inline-flex; align-items: center; gap: var(--sp-4); justify-self: start; min-height: var(--hit-min); color: var(--c-ink); font-weight: var(--t-body-strong-weight); text-decoration: underline; text-underline-offset: var(--sp-4); }
/* 오늘의 문장(Q-29). 주 행동보다 눈에 띄지 않게 작은 글씨와 흐린 색으로 둔다 */
.today-quote { margin: 0; color: var(--c-muted); font-size: var(--t-label-size); line-height: var(--t-label-line); }
.today-quote blockquote { margin: 0; overflow-wrap: anywhere; }
.today-quote figcaption { margin-top: var(--sp-4); font-size: var(--t-caption-size); line-height: var(--t-caption-line); }
.career-recent { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-4); margin: var(--sp-8) 0 0; color: var(--c-ink-2); font-size: var(--t-label-size); overflow-wrap: anywhere; }

/* 위젯: 좁은 화면과 보조 열(1200 이상)은 한 줄, 그 사이는 두 줄. 편집 기능(순서·크기·숨기기)은 그대로다 */
.dashboard { display: grid; gap: var(--sp-16); }
.dashboard .widget-toolbar { flex-wrap: wrap; margin: 0; }
.widget-toolbar-copy { flex: 1 1 auto; min-width: 0; }
.widget-toolbar-copy h2 { font-size: var(--t-title-2-size); line-height: var(--t-title-2-line); }
.today .widget-grid { grid-template-columns: minmax(0, 1fr); grid-auto-rows: auto; gap: var(--sp-16); }
.today .widget { grid-column: auto; grid-row: auto; padding: var(--sp-16); }
.today .widget-editbar { flex-wrap: wrap; }
.widget-editbar-name { flex: 1 1 auto; min-width: 0; }

@media (min-width: 600px) {
  .today-record-row { grid-template-columns: minmax(0, 1fr) auto; }
  .today .widget-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .today .widget.w-md, .today .widget.w-lg { grid-column: span 2; }
}
@media (min-width: 1200px) {
  .today-grid { grid-template-columns: minmax(0, 8fr) minmax(0, 4fr); }
  .today .widget-grid { grid-template-columns: minmax(0, 1fr); }
  .today .widget.w-md, .today .widget.w-lg { grid-column: auto; }
}
</style>
