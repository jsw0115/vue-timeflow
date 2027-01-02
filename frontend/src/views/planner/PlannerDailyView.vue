<script setup>
import { computed, inject, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { tasks, taskStore, openPostComposer } from '../../store/appState'
import { PLANNER_REVIEW_PROMPT } from '../../store/formProfile'
import { dayLabel, cursor, shift, goToday } from '../../store/plannerDate'
import { reviewStore } from '../../store/plannerReviews'
import ListLoadState from '../../components/ListLoadState.vue'
import { listPending } from '../../features/records/listLoadState.mjs'
import { localDate } from '../../utils/postValidation.mjs'
import { useRecording } from '../../features/recording/useRecording.js'
import { recordingSeconds } from '../../features/recording/recordingClient.mjs'
import LinkedRecords from '../../components/LinkedRecords.vue'
import { dayBoundary } from '../../features/records/dayBoundary.mjs'
import { wallClock } from '../../features/quickInput/parseQuickInput.mjs'
import { session } from '../../features/auth/session.js'
import { nowMinutes, planGaps, recordingOn, useDayData, useNow } from '../../features/planner/dayData.js'
import DayTimeline from '../../features/planner/DayTimeline.vue'
import RescheduleDialog from '../../components/RescheduleDialog.vue'
import TbButton from '../../design-system/components/TbButton.vue'
import TbStateView from '../../design-system/components/TbStateView.vue'
import AccountDayNotice from '../../components/AccountDayNotice.vue'
import { bodyLocale, tr } from '../../store/locale'
import { formatDate } from '../../features/i18n/locale.mjs'

const router = useRouter()
const route = useRoute()
const view = ref('모두')
// 보기 값은 그대로 두고 화면 글자만 한국어 용어로 보인다(DESIGN.md 7장 용어: Plan=계획, Actual=실제 기록)
const VIEWS = [{ id: '모두', label: '모두' }, { id: 'Plan', label: '계획' }, { id: 'Actual', label: '실제 기록' }]

// 기록 제목 기본값. 사용자가 바꿔 저장하는 값이라 화면을 연 때의 본문 언어로 한 번 정한다
const recordTitle = ref(tr('실제 기록'))
// 기록 시작·종료 시각. 예전에는 언어와 상관없이 ko-KR 형식이었다
const when = (iso) => formatDate(new Date(wallClock(Date.parse(iso), dayBoundary.state.timeZone)), bodyLocale.value, { dateStyle: 'medium', timeStyle: 'medium', timeZone: 'UTC' })
const { active: recording, records, pending, error: recordError, busy: recordBusy, loaded: recordLoaded, saved, undoable, refresh: refreshRecords, toggle: toggleRecord } = useRecording()
// 기록을 시작하면 이 화면의 기록 버튼은 숨고 셸 기록 표시(막대·칩)가 신호색 면 하나가 된다(DESIGN.md 2장 Signal color rules). 누른 버튼이 사라지므로 포커스를 그 정지 버튼으로 옮긴다
// 시작은 셸 공용 알림 영역에 한 번 알린다(COMPONENT_SPECIFICATION 10-6). 예전 화면 안 "기록 중" 상태 글자가 하던 일이다
const recordingShell = inject('recordingShell', null)
async function submitRecord() {
  const result = await toggleRecord(recordTitle.value)
  if (!result || result.state === 'COMPLETED') return
  recordingShell?.started(result)
  await nextTick()
  ;[...document.querySelectorAll('.tb-recording button')].find((button) => button.getClientRects().length)?.focus()
}
function clock(sec) {
  return String(Math.floor(sec / 60)).padStart(2, '0') + ':' + String(sec % 60).padStart(2, '0')
}

/* 회고 — 저장하면 날짜별로 보관된다 */
const reviewDate = computed(() => localDate(cursor.value))
// 하루는 계정의 하루 시작 시각부터 다음 날 같은 시각 직전까지다(UF-95). 로그아웃 상태는 자정 기준
const startHour = computed(() => dayBoundary.state.startHour)
// 24시간 보기(UF-94)는 그 하루 전체를, 기본 보기는 08~23시를 그린다. 고른 보기는 이 브라우저에 남긴다
const FULL_DAY_KEY = 'timebar.planner.fullDay.v1'
const fullDay = ref((() => { try { return localStorage.getItem(FULL_DAY_KEY) === '1' } catch { return false } })())
watch(fullDay, (value) => { try { localStorage.setItem(FULL_DAY_KEY, value ? '1' : '0') } catch { /* 저장하지 못해도 이번 화면에는 적용된다 */ } })
// 일정·계획 블록·실제 기록은 오늘 화면과 같은 dayData가 모은다(T6)
const { blocks: dayBlocks, records: dayRecords, events: dayEvents, reloadBlocks, applyBlock, planState, planFailed, planPending, retryPlan } = useDayData(reviewDate)
const selectedRecord = computed(() => records.value.find(row => row.id === route.query.recording))
const now = useNow()
const nowMin = computed(() => nowMinutes(reviewDate.value, startHour.value, now.value))
// 보기 값(Plan·Actual)은 그대로 두고 타임라인 필터 이름으로 바꾼다
const timelineFilter = computed(() => (view.value === 'Plan' ? 'plan' : view.value === 'Actual' ? 'actual' : 'all'))
// 못 읽은 것이 있으면 없다고 말하지 않는다. 하루 시작 시각을 모르면 그날 몫을 자를 기준이 없다(IMP-052 (5))
const dayUnknown = computed(() => !!session.userId && ['loading', 'error'].includes(dayBoundary.state.status))
const live = computed(() => recordingOn({ date: reviewDate.value, recording: recording.value, pending: pending.value, now: now.value }))
const timelineUnknown = computed(() => (!!session.userId && !recordLoaded.value) || dayUnknown.value || (timelineFilter.value !== 'actual' && planState.value !== 'ready'))
const gaps = computed(() => (timelineUnknown.value ? [] : planGaps({ date: reviewDate.value, events: dayEvents.value, records: dayRecords.value, recording: live.value.recording })))
// 타임라인에서 기록 블록을 누르면 그 상세의 제목으로 옮긴다. 이미 열린 기록을 다시 눌러도 같고, 목록이나 다른 화면에서 온 이동은 옮기지 않는다
const wanted = ref(''), detailTitle = ref(null)
function showDetail() {
  if (!wanted.value || selectedRecord.value?.id !== wanted.value) return
  wanted.value = ''
  detailTitle.value?.scrollIntoView({ block: 'center' })
  detailTitle.value?.focus({ preventScroll: true })
}
watch([wanted, selectedRecord], showDetail, { flush: 'post' })
// 다시 시도: 결과가 올 때까지 안내와 단추를 남겨 포커스를 지키고, 안내가 사라질 때만 타임라인으로 옮긴다
const retrying = ref(false)
const planError = ref(null)
const timeline = ref(null)
function retry() {
  if (retrying.value) return
  retrying.value = true
  void retryPlan()
}
watch(() => retrying.value && !planPending.value, async (done) => {
  if (!done) return
  const focused = planError.value?.$el.contains(document.activeElement)
  retrying.value = false
  await nextTick()
  if (focused && !planFailed.value) timeline.value?.$el.querySelector('.tl-scroll')?.focus()
}, { flush: 'post' })
const rescheduling = ref(false)
function afterReschedule() { reloadBlocks(); taskStore.reload?.() }
const browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone
const review = computed(() => reviewStore.find(reviewDate.value))
</script>

<template>
  <!-- 기간 이동·보기 전환은 앱이 그리는 PlannerViewSettings 한 줄에 있다. 타임바(계획·실제 비교)가 넓은 주 열, 할 일·회고가 좁은 보조 열이다 -->
  <div class="planner planner-day">
    <section class="card planner-timebar" aria-labelledby="timebar-title">
      <div class="head">
        <div><h3 id="timebar-title">{{ tr('오늘의 타임바') }}</h3><p>{{ tr('점선은 계획, 실선은 실제 기록이에요') }}</p></div>
        <div class="segmented-tab" role="group" :aria-label="tr('타임바에 보일 기록')"><button v-for="v in VIEWS" :key="v.id" type="button" :aria-pressed="view === v.id" @click="view = v.id">{{ tr(v.label) }}</button></div>
      </div>

      <!-- 빠른 실제 기록: 타임라인 위에 두어 화면을 내리지 않고 시작한다(DESIGN.md 1장 기록 우선) -->
      <form class="record-bar" @submit.prevent="submitRecord">
        <label for="actual-record-title" class="record-bar-label">{{ tr('기록할 활동') }}</label>
        <div class="record-bar-row">
          <input id="actual-record-title" v-model="recordTitle" maxlength="200" :disabled="!!recording || recordBusy || !!pending" />
          <button v-if="!recording" type="submit" class="record" :disabled="recordBusy || !recordLoaded" :aria-busy="recordBusy ? 'true' : undefined">
            {{ recordBusy ? tr('서버 확인 중…') : pending ? tr('기록 저장 다시 시도') : tr('지금부터 기록') }}
          </button>
        </div>
        <p v-if="recordError" class="input-field-help" data-state="error" role="alert">{{ tr(recordError) }}</p>
        <TbButton v-if="recordError" variant="ghost" size="dense" :disabled="recordBusy" @click="refreshRecords">{{ tr('서버 기록 다시 확인') }}</TbButton>
        <!-- 되돌리기 알림이 같은 종료를 읽는 동안에는 여기서 다시 읽지 않는다 -->
        <p v-if="saved" class="input-field-help" data-state="success" :role="undoable ? undefined : 'status'">{{ tr('저장했어요.') }} <RouterLink :to="{ path: '/planner/daily', query: { date: reviewDate, recording: saved.id } }">{{ tr('{title} 상세 보기', { title: saved.title }) }}</RouterLink></p>
      </form>

      <div class="timeline-tools">
        <div class="segmented-tab planner-range" role="group" :aria-label="tr('시간 범위')">
          <button type="button" :aria-pressed="!fullDay" @click="fullDay = false">{{ tr('08~23시') }}</button>
          <button type="button" :aria-pressed="fullDay" @click="fullDay = true">{{ tr('24시간') }}</button>
        </div>
        <TbButton v-if="session.userId" variant="ghost" size="dense" @click="rescheduling = true">{{ tr('계획이 밀렸나요?') }}</TbButton>
      </div>
      <p v-if="startHour" class="form-note">{{ tr('하루를 {time}에 시작해요. 그 전 기록은 전날에 들어가요.', { time: String(startHour).padStart(2, '0') + ':00' }) }}</p>
      <p v-if="dayBoundary.state.timeZone && dayBoundary.state.timeZone !== browserZone" class="form-note">{{ tr('시각과 날짜는 계정 시간대({account}) 기준이에요. 이 브라우저 시간대는 {browser}예요.', { account: dayBoundary.state.timeZone, browser: browserZone }) }}</p>
      <AccountDayNotice message="하루 시작 시각을 불러오지 못해 타임바를 0시 기준으로 그려요." />
      <TbStateView v-if="planFailed || retrying" ref="planError" state="error" :title="tr('계획을 불러오지 못했어요')" :body="retrying ? tr('불러오는 중') : tr('연결을 확인한 뒤 다시 시도해 주세요')" :action="{ label: tr('다시 시도'), onClick: retry }" />
      <!-- 모두 보기에서는 같은 시간축 위에 계획(왼쪽)과 실제 기록(오른쪽) 두 줄을 나란히 그려 겹치지 않게 비교한다. 오늘 화면과 같은 타임라인이다 -->
      <DayTimeline ref="timeline" class="planner-day-timeline" :date="reviewDate" :blocks="dayBlocks" :events="dayEvents" :records="dayRecords" :now-minutes="nowMin" :recording="live.recording" :now-ms="live.nowMs" :filter="timelineFilter" :full-day="fullDay" :loading="timelineUnknown" :gaps="gaps" :reload-blocks="reloadBlocks" :apply-block="applyBlock" :toast-blocked="!!undoable && !undoable.hidden" @open-record="wanted = $event" />

      <div class="actual-list">
        <h4>{{ tr('실제 기록') }} <span class="figure">{{ dayRecords.length }}</span></h4>
        <p v-if="!recording && !dayRecords.length && recordLoaded && !dayUnknown" class="empty-state">{{ tr('이 날짜에 저장된 실제 기록이 없어요. 위에서 \'지금부터 기록\'으로 시작해 보세요.') }}</p>
        <ul v-if="dayRecords.length">
          <li v-for="row in dayRecords" :key="row.id"><RouterLink :to="{ path: '/planner/daily', query: { date: reviewDate, recording: row.id } }" :aria-current="selectedRecord?.id === row.id ? 'true' : undefined"><span>{{ row.title }}</span><span class="figure">{{ clock(recordingSeconds(row)) }}</span></RouterLink></li>
        </ul>
      </div>
      <section v-if="selectedRecord" class="record-detail" :aria-label="tr('실제 기록 상세')">
        <h3 ref="detailTitle" tabindex="-1">{{ selectedRecord.title }}</h3>
        <dl>
          <div><dt>{{ tr('시작') }}</dt><dd class="figure">{{ when(selectedRecord.startedAt) }}</dd></div>
          <div v-if="selectedRecord.endedAt"><dt>{{ tr('종료') }}</dt><dd class="figure">{{ when(selectedRecord.endedAt) }} · {{ clock(recordingSeconds(selectedRecord)) }}</dd></div>
          <div><dt>{{ tr('상태') }}</dt><dd>{{ selectedRecord.state === 'COMPLETED' ? tr('서버 저장 완료') : selectedRecord.state === 'PAUSED' ? tr('일시정지') : tr('기록 중') }}</dd></div>
          <div v-if="selectedRecord.pauses?.length"><dt>{{ tr('일시정지') }}</dt><dd>{{ tr('{n}번 · 기록 시간에서 뺐어요', { n: selectedRecord.pauses.length }) }}</dd></div>
        </dl>
        <LinkedRecords kind="actual" :id="selectedRecord.id" :record="selectedRecord" />
      </section>
    </section>

    <section class="card planner-side" aria-labelledby="day-tasks-title">
      <div class="head">
        <div><h3 id="day-tasks-title">{{ tr('오늘의 할 일') }}</h3><p>{{ tr('완료하면 리듬이 기록돼요') }}</p></div>
        <button type="button" class="icon-button" :aria-label="tr('할 일 추가')" :title="tr('할 일 추가')" @click="router.push({ path: '/tasks', query: { new: String(Date.now()) } })">+</button>
      </div>
      <label class="task" v-for="task in tasks" :key="task.id"><input type="checkbox" :checked="task.done" :aria-busy="taskStore.isPending(task) ? 'true' : undefined" @click.prevent="taskStore.toggle(task)" /><span><b :class="{ done: task.done }">{{ task.title }}</b><small>{{ task.category }}</small></span></label>
      <ListLoadState :store="taskStore" loading="할 일을 불러오는 중이에요" failed="할 일을 불러오지 못했어요" />
      <p v-if="!tasks.length && !listPending(taskStore)" class="empty-state">{{ tr('할 일이 없어요. \'+\'로 추가해 보세요.') }}</p>
      <p v-if="taskStore.notice.message" class="input-field-help" data-state="error" role="status">{{ tr(taskStore.notice.message) }}</p>
      <div class="day-review">
        <h3>{{ tr('하루 회고') }}</h3>
        <ListLoadState :store="reviewStore" loading="회고를 불러오는 중이에요." failed="회고를 불러오지 못했어요. 연결을 확인하고 다시 시도해 주세요." />
        <template v-if="!listPending(reviewStore)">
          <p>{{ review?.body || tr(PLANNER_REVIEW_PROMPT) }}</p>
          <button type="button" class="button-secondary" @click="openPostComposer('회고', '', { date: reviewDate, body: review?.body ?? '', base: review && { ...review } })">{{ review ? tr('회고 수정') : tr('회고 작성') }}</button>
        </template>
      </div>
    </section>
    <RescheduleDialog v-if="rescheduling" :date="reviewDate" @close="rescheduling = false" @changed="afterReschedule" />
  </div>
</template>

<style scoped>
/* 넓은 열은 타임바, 좁은 열(280~340px)은 할 일·회고 */
.planner-day { grid-template-columns: minmax(0, 1fr) minmax(280px, 340px); align-items: start; }
.planner-timebar .head { gap: var(--space-lg); flex-wrap: wrap; }
.record-bar { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--space-sm); margin-top: var(--space-xxl); padding: var(--space-xl); border-radius: var(--radius-md); background: var(--color-surface); }
.record-bar-label { font-size: var(--type-body-sm-size); font-weight: 600; }
.record-bar-row { display: flex; gap: var(--space-md); }
.record-bar-row input { flex: 1; min-width: 0; min-height: var(--input-height); padding: 0 var(--input-padding); border: 1px solid var(--color-control-border); font-size: var(--type-body-size); }
.record-bar .record { margin: 0; flex: none; }
.record-bar p { margin: 0; }
.timeline-tools { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-lg); margin-top: var(--space-xxl); }
.planner-day-timeline { margin-top: var(--sp-16); }
.actual-list { margin-top: var(--space-xxl); }
.actual-list h4 { margin: 0 0 var(--space-sm); font-size: var(--type-body-sm-size); font-weight: 600; }
.actual-list h4 .figure { color: var(--color-muted); font-weight: 500; }
.actual-list ul { margin: 0; padding: 0; list-style: none; }
.actual-list a { display: flex; justify-content: space-between; gap: var(--space-md); min-height: var(--icon-button-size); align-items: center; padding: 0 var(--space-md); border-bottom: 1px solid var(--color-hairline); color: var(--color-foreground); text-decoration: none; font-size: var(--type-body-sm-size); }
.actual-list a:hover { background: var(--color-surface); }
.actual-list a[aria-current] { background: var(--color-accent-soft); box-shadow: inset 2px 0 0 var(--color-accent); font-weight: 600; }
.actual-list .empty-state { padding: var(--space-md) 0; }
.record-detail { margin-top: var(--space-xl); padding-top: var(--space-xl); border-top: 1px solid var(--color-hairline); }
.record-detail dl { display: grid; gap: var(--space-sm); margin: var(--space-md) 0; }
.record-detail dl > div { display: grid; grid-template-columns: 72px minmax(0, 1fr); gap: var(--space-md); font-size: var(--type-body-sm-size); }
.record-detail dt { color: var(--color-muted); }
.record-detail dd { margin: 0; }
.planner-side .head { align-items: center; }
.day-review { display: grid; gap: var(--space-sm); justify-items: start; margin-top: var(--space-xxl); padding-top: var(--space-xl); border-top: 1px solid var(--color-hairline); }
.day-review h3 { font-size: var(--type-body-size); }
.day-review p { margin: 0; }
@media (max-width: 1150px) { .planner-day { grid-template-columns: minmax(0, 1fr); } }
@media (max-width: 600px) { .record-bar { padding: var(--space-lg); } .record-bar-row { flex-direction: column; } .record-bar .record { width: 100%; } }
</style>
