<script setup>
// 업무일지 하루 편집(설계 5-1·11-2): 출퇴근, 쉬는 날 넣기, 작업 항목, 공수 나누기, 기능별 공수, 저장·이전 내용·지우기.
import { computed, nextTick, ref, useId, watch } from 'vue'
import TbButton from '../../design-system/components/TbButton.vue'
import SaveStatus from '../SaveStatus.vue'
import ConflictCompare from '../ConflictCompare.vue'
import WorkLogItem from './WorkLogItem.vue'
import WorkLogHistory from './WorkLogHistory.vue'
import DailyReport from '../workreport/DailyReport.vue'
import { LEAVE_TYPES, LIMITS } from './logEditor.mjs'
import { rescueFocus } from '../../features/career/portfolioBundles.mjs'
import { mdText } from '../../features/work/workSummary.mjs'
import { formatDate } from '../../features/i18n/locale.mjs'
import { inApp } from '../../features/auth/session.js'
import { bodyLocale, tr } from '../../store/locale'

const props = defineProps({ log: { type: Object, required: true }, projects: { type: Array, required: true } })
const KIND_TEXT = { work: '근무', half: '반차', leave: '연차', off: '휴무', holiday: '휴일', weekend: '주말' }
const id = useId(), root = ref(null), heading = ref(null)
const leaveOpen = ref(false), leaveType = ref('연차'), half = ref('오전'), dailyOpen = ref(false)
watch(() => props.log.date, () => { leaveOpen.value = false; dailyOpen.value = false })
const written = computed(() => props.log.draft.items.some((item) => item.title.trim()))

const title = computed(() => formatDate(new Date(props.log.date + 'T12:00:00'), bodyLocale.value, { month: 'long', day: 'numeric', weekday: 'short' }))
const kind = computed(() => (props.log.day.kind === 'holiday' && props.log.holidayName(props.log.date)) || KIND_TEXT[props.log.day.kind])
const resting = computed(() => ['leave', 'off'].includes(props.log.day.kind))
const nameOf = (projectId) => props.log.worked.find((project) => project.projectId === projectId)?.name ?? projectId
const effort = computed(() => {
  const { day, draft, worked } = props.log
  const shares = day.shares.map((share) => `${nameOf(share.projectId)} ${mdText(share.md)}`).join(', ')
  if (!worked.length) return tr('완료나 진행 중인 작업이 있으면 공수를 세요.')
  if (shares) return draft.split && Object.values(draft.shares).some((md) => md) ? tr('공수: 직접 나눔 ({shares})', { shares }) : tr('공수: 자동 ({shares})', { shares })
  if (day.state === 'none') return tr('근무일이 아니어서 자동으로 세지 않아요. 일한 만큼 공수를 직접 나눠 주세요.')
  return tr('프로젝트가 둘 이상이에요. 공수를 직접 나눠 주세요.')
})
const shareOf = (projectId) => props.log.day.shares.find((share) => share.projectId === projectId)
const error = (key) => props.log.errors[key]
const toNumber = (event) => (event.target.value === '' ? '' : Number(event.target.value))

const focusIn = (selector) => nextTick(() => root.value?.querySelector(selector)?.focus())
const focusHeading = () => nextTick(() => heading.value?.focus())
// 앱은 선택 칸에 초점을 주면 고르는 창이 저절로 열려, 새 항목 묶음에 초점을 둔다
function add() { const itemId = props.log.addItem(); void focusIn(`[data-item="${itemId}"]${inApp ? '' : ' select'}`) }
function removeItem(itemId) { props.log.removeItem(itemId); void focusIn('.worklog-add') }
async function save() { if ((await props.log.save()) === 'invalid') void focusIn('[aria-invalid="true"]') }
async function keepMine() { const saving = props.log.keepMine(); void focusHeading(); if ((await saving) === 'invalid') void focusIn('[aria-invalid="true"]') }
function useLatest() { props.log.useLatest(); void focusHeading() }
async function restore(record) { if ((await props.log.restore(record)) === 'saved') void focusHeading() }
// 지우는 동안 달력 같은 다른 곳을 보고 있을 수 있어, 단추가 사라져 포커스가 본문으로 빠졌을 때만 제목으로 옮긴다
async function remove() { if (await props.log.remove()) void rescueFocus(document, heading.value, nextTick) }
function closeHistory() { props.log.history = null; void focusIn('.worklog-history-open') }
async function putLeave() {
  if (!(await props.log.addLeave(leaveType.value, half.value))) return
  leaveOpen.value = false
  void focusHeading()
}
</script>

<template>
  <section ref="root" class="card worklog-day" :aria-labelledby="`${id}-title`">
    <!-- 지우는 동안 적은 글은 함께 사라지므로 막는다. 지우기 단추는 밖에 둬 포커스를 지킨다 -->
    <fieldset class="worklog-fields" role="none" :disabled="log.removing">
      <div class="worklog-head">
        <h2 :id="`${id}-title`" ref="heading" tabindex="-1" aria-live="polite">{{ title }} · {{ tr(kind) }}</h2>
        <div class="worklog-times">
          <label class="input-field">{{ tr('출근') }}<input v-model="log.draft.startTime" type="time" /></label>
          <label class="input-field">{{ tr('퇴근') }}<input v-model="log.draft.endTime" type="time" /></label>
        </div>
        <TbButton variant="secondary" :aria-expanded="leaveOpen ? 'true' : 'false'" :disabled="resting" :disabled-reason="tr('이미 쉬는 날로 넣었어요.')" @click="leaveOpen = !leaveOpen">{{ tr('연차·반차·휴무 넣기') }}</TbButton>
      </div>

      <div v-if="leaveOpen && !resting" class="worklog-leave" role="group" :aria-label="tr('연차·반차·휴무 넣기')">
        <label class="input-field">{{ tr('유형') }}<select v-model="leaveType"><option v-for="type in LEAVE_TYPES" :key="type" :value="type">{{ tr(type) }}</option></select></label>
        <label v-if="leaveType === '반차'" class="input-field">{{ tr('반차 구분') }}<select v-model="half"><option value="오전">{{ tr('오전') }}</option><option value="오후">{{ tr('오후') }}</option></select></label>
        <TbButton variant="secondary" :loading="log.leaving" @click="putLeave">{{ tr('{date}에 넣기', { date: title }) }}</TbButton>
        <p class="input-field-help">{{ tr('내 업무 기록에 바로 저장돼요. 휴무는 회사 휴무예요. 고치거나 지우려면') }} <RouterLink to="/work/wbs">{{ tr('근무 · 휴가 기록으로 가기') }}</RouterLink></p>
        <p v-if="log.leaveError" class="input-field-help" data-state="error" role="alert">{{ tr(log.leaveError) }}</p>
      </div>

      <p v-if="!log.draft.items.length" class="empty-state">{{ tr('이 날에 적은 작업이 없어요. 항목을 더해 한 일을 남겨 보세요.') }}</p>
      <WorkLogItem v-for="(item, index) in log.draft.items" :key="item.id" :log="log" :item="item" :number="index + 1" :projects="projects" @remove="removeItem(item.id)" />
      <TbButton class="worklog-add" variant="secondary" icon="plus" :disabled="log.draft.items.length >= LIMITS.items" :disabled-reason="tr('하루에 {n}개까지 적을 수 있어요.', { n: LIMITS.items })" @click="add">{{ tr('항목') }}</TbButton>

      <div class="worklog-effort">
        <p>{{ effort }}</p>
        <TbButton v-if="log.worked.length" variant="ghost" :aria-expanded="log.draft.split ? 'true' : 'false'" @click="log.draft.split = !log.draft.split">{{ log.draft.split ? tr('자동으로 세기') : tr('직접 나누기') }}</TbButton>
        <div v-if="log.draft.split && log.worked.length" class="worklog-md" role="group" :aria-label="tr('프로젝트별 공수')">
          <label v-for="(project, index) in log.worked" :key="project.projectId" class="input-field">{{ project.name }}
            <input v-model.number="log.draft.shares[project.projectId]" type="number" inputmode="decimal" min="0.01" max="1" step="0.01" :aria-invalid="error(`share:${project.projectId}`) ? 'true' : undefined" :aria-describedby="error(`share:${project.projectId}`) ? `${id}-share-${index}` : undefined" />
            <span v-if="error(`share:${project.projectId}`)" :id="`${id}-share-${index}`" class="input-field-help" data-state="error">{{ tr(error(`share:${project.projectId}`)) }}</span>
          </label>
        </div>
        <p v-if="log.day.mismatch" class="input-field-help">{{ tr('나눈 합이 하루 몫({n})과 달라요. 그대로 저장할 수 있어요.', { n: mdText(log.day.capacity) }) }}</p>
      </div>

      <fieldset v-for="(project, at) in log.featureProjects" :key="project.projectId" class="worklog-features">
        <legend>{{ tr('기능별 공수 · {name}', { name: project.name }) }}<template v-if="shareOf(project.projectId)"> ({{ mdText(shareOf(project.projectId).md) }})</template></legend>
        <div class="worklog-md">
          <label v-for="(sub, index) in project.subs" :key="sub.key" class="input-field">{{ sub.sub || tr('하위 구분 없음') }}
            <input type="number" inputmode="decimal" min="0.01" max="1" step="0.01" :value="log.draft.features[project.projectId]?.[sub.key] ?? ''" :aria-invalid="error(`feature:${project.projectId}:${sub.key}`) ? 'true' : undefined" :aria-describedby="error(`feature:${project.projectId}:${sub.key}`) ? `${id}-feature-${at}-${index}` : undefined" @input="log.setFeature(project.projectId, sub.key, toNumber($event))" />
            <span v-if="error(`feature:${project.projectId}:${sub.key}`)" :id="`${id}-feature-${at}-${index}`" class="input-field-help" data-state="error">{{ tr(error(`feature:${project.projectId}:${sub.key}`)) }}</span>
          </label>
        </div>
        <p class="input-field-help">{{ tr('비워 두면 나누지 않은 공수로 모아요.') }}</p>
      </fieldset>

      <ConflictCompare v-if="log.conflict" :rows="log.compareRows" @keep-mine="keepMine" @use-latest="useLatest" />
    </fieldset>
    <div class="worklog-actions">
      <TbButton v-if="log.base" class="worklog-history-open" variant="ghost" icon="history" :aria-expanded="log.history ? 'true' : 'false'" @click="log.history ? closeHistory() : log.openHistory()">{{ tr('이전 내용') }}</TbButton>
      <TbButton class="worklog-daily-open" variant="ghost" :disabled="!written" :disabled-reason="tr('적은 작업이 없어요')" @click="dailyOpen = true">{{ tr('일일 보고') }}</TbButton>
      <TbButton v-if="log.base" variant="ghost" icon="trash" :loading="log.removing" :disabled="log.saving.state.status === 'saving'" :disabled-reason="tr('저장이 끝나면 지울 수 있어요.')" @click="remove">{{ log.removing ? tr('지우는 중') : tr('업무일지 지우기') }}</TbButton>
      <TbButton class="worklog-save" variant="primary" :loading="log.saving.state.status === 'saving'" :disabled="log.removing || !log.dirty || !!log.conflict" :disabled-reason="log.removing ? tr('지우기가 끝나면 저장할 수 있어요.') : log.conflict ? tr('위에서 남길 내용을 먼저 골라 주세요.') : tr('바뀐 내용이 없어요.')" @click="save">{{ tr('저장') }}</TbButton>
    </div>
    <!-- 지우는 동안과 충돌한 동안에는 저장을 받지 않으므로 듣지 않는 '다시 시도'를 보이지 않는다 -->
    <SaveStatus v-if="!log.removing && !log.conflict" :state="log.saving.state" @retry="save" />
    <p v-if="log.removeError" class="input-field-help" data-state="error" role="alert">{{ tr(log.removeError) }}</p>
    <WorkLogHistory v-if="log.history" :log="log" @close="closeHistory" @restore="restore" />
    <DailyReport v-if="dailyOpen" :log="log" @close="dailyOpen = false" />
  </section>
</template>

<style scoped>
.worklog-day, .worklog-fields { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--sp-16); }
.worklog-day { padding: var(--sp-16); }
.worklog-fields { min-width: 0; margin: 0; padding: 0; border: 0; }
.worklog-fields > .tb-button { justify-self: start; }
.worklog-fields:disabled :deep(:is(.tb-button, .tb-icon-button)) { background: var(--c-disabled-bg); color: var(--c-disabled-fg); border-color: transparent; cursor: not-allowed; }
.worklog-head { display: flex; flex-wrap: wrap; align-items: flex-end; gap: var(--sp-12) var(--sp-16); }
.worklog-head h2 { flex: 1 1 220px; margin: 0; font-size: var(--t-title-3-size); line-height: var(--t-title-3-line); font-weight: var(--t-title-3-weight); overflow-wrap: anywhere; }
.worklog-times { display: flex; gap: var(--sp-8); min-width: 0; }
.worklog-times > .input-field { flex: 1 1 0; min-width: 0; }
.worklog-leave { display: flex; flex-wrap: wrap; align-items: flex-end; gap: var(--sp-8); padding: var(--sp-12); border-radius: var(--r-6); background: var(--c-surface-sunken); }
.worklog-leave > .input-field { flex: 0 1 160px; }
.worklog-leave > p { flex-basis: 100%; margin: 0; }
.worklog-effort { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-4) var(--sp-12); padding-top: var(--sp-16); border-top: 1px solid var(--c-line); }
.worklog-effort > p { margin: 0; overflow-wrap: anywhere; }
.worklog-md { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 180px), 1fr)); gap: var(--sp-12); width: 100%; }
.worklog-md > .input-field { overflow-wrap: anywhere; }
.worklog-md input { font-variant-numeric: tabular-nums; }
.worklog-md [aria-invalid="true"] { border-color: var(--c-danger); box-shadow: inset 0 0 0 1px var(--c-danger); }
.worklog-features { display: grid; gap: var(--sp-8); min-width: 0; margin: 0; padding: 0; border: 0; }
.worklog-features legend { margin-bottom: var(--sp-8); font-size: var(--t-label-size); font-weight: var(--t-body-strong-weight); overflow-wrap: anywhere; }
.worklog-actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-8); }
.worklog-actions > .worklog-save { margin-left: auto; }
</style>
