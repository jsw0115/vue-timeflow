<script setup>
import { bodyLocale, tr, unit } from '../../store/locale'
import { formatDate } from '../../features/i18n/locale.mjs'
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  routines, openPostComposer, ROUTINE_DAYS, isRoutineToday, routineRate, dayLabel, toggleRoutine,
  isRestToday, routineRule, routinePlannedDates, routineStore,
} from '../../store/appState'
import { createSaveState, saveFailureMessage } from '../../features/records/saveState.mjs'
import { saveResult } from '../../features/records/resend.mjs'
import { useKeptDraft } from '../../features/records/useKeptDraft.mjs'
import KeptNotice from '../../components/KeptNotice.vue'
import SaveStatus from '../../components/SaveStatus.vue'
import ConflictCompare from '../../components/ConflictCompare.vue'
import StorageNote from '../../components/StorageNote.vue'
import AccountDayNotice from '../../components/AccountDayNotice.vue'
import { isAutomationOn, automationParam } from '../../store/automations'
import RepeatSettings from '../../components/RepeatSettings.vue'
import { makeRecurrence, skipDates, addSkipDates, removeSkipDate, recurrenceError, datesBetween, MAX_EXCEPTIONS, RETRO_SKIPS_PER_YEAR, retroSkipCount } from '../../utils/recurrence.mjs'
import { dayBoundary } from '../../features/records/dayBoundary.mjs'
import TagMentionInput from '../../components/TagMentionInput.vue'
import { listFocus } from '../../composables/useOverlayFocus.js'
import { routineError } from '../../utils/postValidation.mjs'
import TbModal from '../../design-system/components/TbModal.vue'
import TbButton from '../../design-system/components/TbButton.vue'
import ListFilterBar from '../../components/ListFilterBar.vue'
import HelpPopover from '../../components/HelpPopover.vue'
import { currentVersion } from '../../store/formProfile'
import PageActions from '../../components/PageActions.vue'
import CategorySelect from '../../components/CategorySelect.vue'
import { categoryText } from '../../store/categories'
import { tbConfirm } from '../../design-system/components/tbConfirm.js'
import { deleteScopeText } from '../../features/records/deleteNotice.mjs'
import RecordsNav from '../records/RecordsNav.vue'
import ListLoadState from '../../components/ListLoadState.vue'
import RoutineUnread from './RoutineUnread.vue'

const route = useRoute()
const router = useRouter()

/* ---------- 검색 · 필터 ---------- */
const query = ref('')
const filters = ref({ scope: '오늘', category: '전체' })
const FILTER_GROUPS = computed(() => [
  {
    id: 'scope',
    all: '전체',
    options: [
      { value: '오늘', label: '오늘' },
      { value: '전체', label: '전체' },
      { value: '미완료', label: '미완료' },
      { value: '쉬는 중', label: '쉬는 중' },
    ],
  },
  {
    id: 'category',
    all: '전체',
    options: [
      { value: '전체', label: '전체 분류' },
      ...[...new Set(routines.value.map((r) => r.category).filter(Boolean))].map((c) => ({ value: c, label: categoryText(c), translated: true })),
    ],
  },
])

// 이력을 못 읽은 루틴은 완료 여부를 모른다. 안 한 것으로 세지 않는다. 로그아웃 루틴에는 이 칸이 없다
const unread = (routine) => routine.historyLoaded === false
// 다시 읽기에 실패한 연속·달성률은 낡았을 수 있어 숫자를 비운다
const unsure = (routine) => unread(routine) || routineStore.historyFailed(routine)
const visible = computed(() => {
  const k = query.value.trim()
  return routines.value.filter((r) => {
    const scope = filters.value.scope
    if (scope === '오늘' && !isRoutineToday(r)) return false
    if (scope === '미완료' && (r.done || r.paused || unread(r))) return false
    if (scope === '쉬는 중' && !r.paused && !isRestToday(r)) return false
    if (filters.value.category !== '전체' && r.category !== filters.value.category) return false
    if (k && !r.title.includes(k) && !(r.category ?? '').includes(k)) return false
    return true
  })
})
const todayList = computed(() => routines.value.filter((r) => isRoutineToday(r)))
const doneCount = computed(() => todayList.value.filter((r) => r.done).length)
const progress = computed(() => (todayList.value.length ? Math.round((doneCount.value / todayList.value.length) * 100) : 0))
const todayUnread = computed(() => todayList.value.some(unread))

/* ---------- 만들기 · 수정 ---------- */
const showModal = ref(false)
const editingId = ref(null)
const routineMode = routineStore.mode
// 수정 창을 연 때의 루틴. 저장은 이 version으로 보내 다른 곳의 변경을 모르고 덮어쓰지 않는다(UF-84)
const editingBase = ref(null)
const saving = createSaveState({ fields: { title: ['title', '이름', '제목'], time: ['time', '시간'], goal: ['goal', '목표'], days: ['요일', 'days'] } })
const conflict = ref(null)
// 중지·쉬는 날·삭제처럼 창 없이 바로 저장하는 동작의 실패 안내
const actionMessage = ref('')
async function quick(run) {
  actionMessage.value = ''
  try { await run() } catch (error) {
    if (error.kind === 'stale') return
    actionMessage.value = error.kind === 'conflict' ? tr('다른 곳에서 먼저 바뀌어 최신 내용으로 바꿨어요. 확인한 뒤 다시 시도해 주세요.') : tr(saveFailureMessage(error))
  }
}
const DAY_PRESETS = [
  { label: '매일', days: [0, 1, 2, 3, 4, 5, 6] },
  { label: '평일', days: [1, 2, 3, 4, 5] },
  { label: '주말', days: [0, 6] },
]
const draft = ref(emptyDraft())
function emptyDraft() {
  return { startDate: dayBoundary.today(), recurrence: makeRecurrence({ frequency: 'weekly', weekdays: [0,1,2,3,4,5,6] }), title: '', time: '19:00', duration: 30, reminderMinutes: 10, body: '', category: '건강', days: [0, 1, 2, 3, 4, 5, 6], goalCount: 1, goalUnit: '회', notify: true }
}
// 수정 창을 연 순간의 글양식으로 필드를 고정한다. 열려 있는 동안 설정에서 글양식을 바꿔도 입력 항목이 그대로다
const formFields = ref([...(currentVersion().fields.routine ?? [])])
function on(key) {
  return formFields.value.includes(key)
}
function openModal() { openPostComposer('루틴') }
const locked = computed(() => saving.state.status === 'saving')
const pristine = ref('')
// 요일은 켠 순서가 달라도 같은 값이다
const snapshot = () => JSON.stringify({ ...draft.value, days: [...draft.value.days].sort() })
let editFocus = () => {}
function openEdit(r) {
  // 최신 내용 쓰기로 다시 부를 때는 처음 연 버튼의 자리를 지킨다
  if (!showModal.value) editFocus = listFocus('.routine-edit', '.list-filter .filter button.selected')
  editingId.value = r.id
  editingBase.value = { ...r }
  conflict.value = null
  saving.reset()
  draft.value = {
    startDate: r.startDate ?? dayBoundary.today(), recurrence: makeRecurrence(r.recurrence ?? { frequency: 'weekly', weekdays: r.days?.length ? r.days : [0,1,2,3,4,5,6] }),
    title: r.title,
    time: r.time,
    duration: r.duration ?? 30,
    reminderMinutes: r.reminderMinutes ?? 10,
    body: r.body ?? '',
    category: r.category,
    days: [...(r.days ?? [])],
    goalCount: r.goal?.count ?? 1,
    goalUnit: r.goal?.unit ?? '회',
    notify: r.notify !== false,
  }
  formFields.value = [...(currentVersion().fields.routine ?? [])]
  pristine.value = snapshot()
  showModal.value = true
}
function closeRoutine() {
  if (locked.value) return
  showModal.value = false
  editFocus()
}
watch(() => route.query.new, (v) => { if (v) openModal() }, { immediate: true })

function toggleDay(d) {
  const list = draft.value.days
  const i = list.indexOf(d)
  if (i >= 0) list.splice(i, 1)
  else list.push(d)
}
function applyPreset(p) {
  draft.value.days = [...p.days]
}
const validationError = computed(() => routineError(draft.value))
const canSave = computed(() => !validationError.value)

async function saveRoutine() {
  if (!canSave.value || locked.value) return
  const payload = {
    startDate: draft.value.startDate, recurrence: makeRecurrence(draft.value.recurrence),
    title: draft.value.title.trim(),
    time: draft.value.time,
    duration: draft.value.duration,
    reminderMinutes: draft.value.reminderMinutes,
    body: draft.value.body,
    category: draft.value.category,
    days: [...draft.value.days].sort(),
    goal: { count: draft.value.goalCount, unit: draft.value.goalUnit },
    notify: draft.value.notify,
  }
  conflict.value = null
  const finish = keptDraft.begin()
  const result = await saving.run(() => editingId.value
    ? routineStore.update(editingBase.value, payload)
    : routineStore.create({ ...payload, done: false, streak: 0, best: 0, history: [0, 0, 0, 0, 0, 0, 0], paused: false }))
  finish(result.ok ? 'saved' : saveResult(result.error))
  if (result.ok) { showModal.value = false; editFocus(); return }
  if (result.error.kind === 'conflict') conflict.value = { latest: { ...result.error.latest } }
}
// 목표 단위는 사용자가 쓴 값이다. 처음 값 '회'만 본문 언어 단위로 보이고 저장값은 그대로 둔다(IMP-017)
function goalText(goal) {
  const count = goal?.count ?? ''
  const u = goal?.unit ?? ''
  return u === '회' ? count + unit('회', Number(count)) : count + u
}
const compareRows = computed(() => {
  if (!conflict.value) return []
  const latest = conflict.value.latest, mine = draft.value
  return [
    { label: '루틴 이름', mine: mine.title.trim(), latest: latest.title },
    { label: '시작 시간', mine: mine.time + ' · ' + mine.duration + '분', latest: latest.time + ' · ' + (latest.duration ?? 30) + '분' },
    { label: '목표', mine: goalText({ count: mine.goalCount, unit: mine.goalUnit }), latest: goalText(latest.goal) },
    { label: '분류', mine: mine.category, latest: latest.category },
    { label: '반복 시작일', mine: mine.startDate, latest: latest.startDate ?? '' },
  ]
})
// 내 내용으로 다시 저장: 최신 version으로 내 입력을 다시 보낸다. 서버 내용 쓰기: 입력을 최신 값으로 바꾼다
function keepMine() {
  editingBase.value = { ...conflict.value.latest }
  conflict.value = null
  saveRoutine()
}
function useLatest() {
  keptDraft.discard()
  const latest = conflict.value.latest
  editingBase.value = { ...latest }
  conflict.value = null
  saving.reset()
  openEdit(latest)
}
// 로그인이 만료되면 적던 내용을 보관했다가 같은 계정으로 다시 로그인하면 창을 열어 채운다(DEC-341~343)
const keptDraft = useKeptDraft('routine', {
  id: () => (showModal.value ? editingId.value : undefined),
  path: () => '/routines',
  label: () => draft.value.title.trim() || tr('제목 없음'),
  read: () => (snapshot() === pristine.value ? null : { data: draft.value, base: editingBase.value }),
  ready: () => routineStore.state.loaded,
  fill({ data, base }) {
    const latest = routines.value.find((r) => r.id === base.id)
    if (!latest) return 'gone'
    openEdit({ ...latest, ...base })
    draft.value = { ...data }
    if (latest.version !== base.version) conflict.value = { latest: { ...latest } }
    return true
  },
  clear() {
    showModal.value = false
    draft.value = emptyDraft()
  },
  guard: true,
})
function togglePause(r) {
  quick(() => routineStore.update(r, { paused: !r.paused }))
}

/* ---------- 쉬는 날 (UF-134) ---------- */
// 저장할 때마다 목록 항목이 최신 값으로 바뀌므로 ID로 찾아 쓴다
const restTargetId = ref(null)
const restTarget = computed(() => routines.value.find((r) => r.id === restTargetId.value) ?? null)
const restFrom = ref('')
const restTo = ref('')
const restMessage = ref('')
const restSaving = ref(false)
const restPristine = ref('')
const restRange = () => `${restFrom.value}~${restTo.value}`
let restFocus = async () => {}
function closeRest() {
  if (restSaving.value) return
  restTargetId.value = null
  restFocus() // 오늘을 쉬는 날로 정하면 '오늘' 거르기에서 줄이 빠져 연 버튼이 사라진다
}
const today = computed(() => dayBoundary.today()) // 서버로 보내는 쉬는 날·완료 비교 기준이라 계정 기준 오늘이다
function openRest(r) {
  restFocus = listFocus('.rest-open', '.list-filter .filter button.selected')
  restTargetId.value = r.id
  restMessage.value = ''
  restFrom.value = today.value
  restTo.value = today.value
  restPristine.value = restRange()
}
const restDates = computed(() => {
  if (!restTarget.value || !restFrom.value || !restTo.value || restTo.value < restFrom.value) return []
  return routinePlannedDates(restTarget.value, restFrom.value, restTo.value)
})
// 지난 날짜는 루틴마다 한 해에 RETRO_SKIPS_PER_YEAR번까지 쉬는 날로 추가할 수 있다(Q-19). 미리 정한 쉬는 날은 세지 않는다
const restNextRule = computed(() => (restTarget.value ? addSkipDates(routineRule(restTarget.value), restDates.value, { today: today.value }) : null))
const retroThisYear = computed(() => retroSkipCount(restTarget.value?.recurrence, today.value.slice(0, 4)))
const retroOver = computed(() => {
  if (!restNextRule.value) return ''
  const years = [...new Set(restDates.value.filter((date) => date < today.value).map((date) => date.slice(0, 4)))]
  const year = years.find((y) => retroSkipCount(restNextRule.value, y) > RETRO_SKIPS_PER_YEAR)
  return year ? tr('지난 날짜는 한 해에 {max}번까지 쉬는 날로 추가할 수 있어요. {year}년에 남은 횟수는 {left}번이에요.', { max: RETRO_SKIPS_PER_YEAR, year, left: Math.max(0, RETRO_SKIPS_PER_YEAR - retroSkipCount(restTarget.value.recurrence, year)) }) : ''
})
const restError = computed(() => {
  const r = restTarget.value
  if (!r) return ''
  if (!restFrom.value || !restTo.value) return tr('시작일과 종료일을 선택해주세요.')
  if (r.startDate && restFrom.value < r.startDate) return tr('루틴 시작일 이후 날짜만 쉬는 날로 정할 수 있어요.')
  if (restTo.value < restFrom.value) return tr('종료일은 시작일 이후로 선택해주세요.')
  if (!datesBetween(restFrom.value, restTo.value).length) return tr('기간은 최대 {n}일까지 정할 수 있어요.', { n: MAX_EXCEPTIONS })
  if (!restDates.value.length) return tr('이 기간에는 예정된 회차가 없어요.')
  const already = skipDates(r.recurrence)
  if (restDates.value.every((date) => already.has(date))) return tr('이미 쉬는 날로 정한 기간이에요.')
  if (unread(r) && restDates.value.includes(today.value)) return tr('오늘 완료 여부를 확인하지 못해 오늘은 쉬는 날로 정할 수 없어요. 확인한 뒤 정해주세요.')
  if (r.done && restDates.value.includes(today.value)) return tr('오늘 완료한 루틴은 쉬는 날로 정할 수 없어요. 체크를 해제한 뒤 정해주세요.')
  if (retroOver.value) return retroOver.value
  return recurrenceError(restNextRule.value, r.startDate ?? today.value)
})
const restUpcoming = computed(() => [...skipDates(restTarget.value?.recurrence)].filter((date) => date >= today.value).sort())
const restPastCount = computed(() => [...skipDates(restTarget.value?.recurrence)].filter((date) => date < today.value).length)
async function saveRest(recurrence) {
  if (restSaving.value) return false
  restSaving.value = true
  restMessage.value = ''
  try { await routineStore.update(restTarget.value, { recurrence }) } catch (error) {
    if (error.kind !== 'stale') restMessage.value = error.kind === 'conflict' ? tr('다른 곳에서 먼저 바뀌어 최신 내용으로 바꿨어요. 확인한 뒤 다시 시도해 주세요.') : tr(saveFailureMessage(error))
    return false
  } finally { restSaving.value = false }
  return true
}
async function addRest() {
  if (restError.value) return
  const sent = restRange() // 저장 중에 바꾼 날짜는 저장한 것이 아니다
  if (await saveRest(restNextRule.value)) restPristine.value = sent
}
async function removeRest(date) {
  const rescue = listFocus('.rest-release', '.rest-range input') // 해제한 줄은 버튼까지 사라진다
  await saveRest(removeSkipDate(restTarget.value.recurrence, date))
  await rescue()
}
// 요일 이름(0=일)은 본문 언어로 보인다. 2024-01-07은 일요일이다
const dayName = (index) => (bodyLocale.value === 'ko' ? ROUTINE_DAYS[index] : formatDate(new Date(2024, 0, 7 + index), bodyLocale.value, { weekday: 'short' }))
function restLabel(date) {
  return `${date} (${dayName(new Date(date + 'T12:00:00').getDay())})`
}
async function removeRoutine(r) {
  if (!(await tbConfirm({
    tone: 'destructive',
    title: tr('‘{title}’ 루틴을 삭제할까요?', { title: r.title }),
    description: tr('연속 기록도 함께 사라져요.') + ' ' + deleteScopeText(routineMode.value),
    confirmLabel: tr('루틴 삭제'),
  }))) return
  quick(() => routineStore.remove(r))
}
</script>

<template>
  <RecordsNav />
  <div class="page-tools">
    <HelpPopover
      :title="tr('루틴 사용법')"
      :summary="tr('반복 주기와 목표를 정해두면, 오늘 해야 할 루틴만 골라 보여주고 연속 기록을 이어줘요.')"
      :steps="[
        tr('‘+ 새 루틴’으로 이름·시간·요일·목표를 정해요.'),
        tr('오늘 탭에서 체크하면 연속 기록이 하루 올라가요.'),
        tr('‘쉬는 날’에서 오늘이나 휴가 기간을 정해요. 그날은 오늘 목록에서 빠지고 연속 기록이 이어져요.'),
        tr('기간 없이 멈추려면 ‘중지’를 눌러요. ‘재개’하면 다시 오늘 목록에 나와요.'),
        tr('검색과 필터로 분류·미완료만 골라 볼 수 있어요.'),
      ]"
      :terms="[
        { term: tr('연속 기록'), desc: tr('빠짐없이 이어온 날수예요. 체크를 해제하면 하루 줄어들어요.') },
        { term: tr('쉬는 날'), desc: tr('달성률과 연속 기록 계산에서 빼는 날이에요. 반복에 없는 날처럼 다뤄요. 지난 날짜는 루틴마다 한 해에 5번까지 정할 수 있어요.') },
        { term: tr('쉬는 중'), desc: tr('중지했거나 오늘이 쉬는 날인 루틴이에요. 오늘 목록에서 빠지고 연속 기록도 유지돼요.') },
        { term: tr('최근 7일'), desc: tr('지난 7일 중 실제로 체크한 비율이에요.') },
      ]"
      :tips="[tr('요일을 고르면 그 요일에만 오늘 목록에 나타나요.')]"
    />
    <span></span>
    <PageActions><button class="primary" @click="openModal">{{ tr('+ 새 루틴') }}</button></PageActions>
  </div>

  <div class="callout" v-if="isAutomationOn('routine-streak-alert')">
    <b>{{ tr('자동화 켜짐') }}</b>
    <p>{{ tr('{n}일 이상 연속으로 놓치면 알림을 보내드려요 ·', { n: automationParam('routine-streak-alert') }) }}
      <RouterLink to="/settings/automation" class="inline-link">{{ tr('설정 바꾸기') }}</RouterLink>
    </p>
  </div>

  <StorageNote :mode="routineMode" />
  <AccountDayNotice />
  <p v-if="routineStore.notice.message || actionMessage" class="input-field-help" data-state="error" role="status">{{ tr(routineStore.notice.message || actionMessage) }}</p>
  <section class="card" style="margin-bottom: 16px">
    <div style="display: flex; align-items: baseline; gap: 4px; margin-bottom: 10px">
      <b class="figure" style="font-size: 1.5625rem; letter-spacing: -1px">{{ todayUnread ? '–' : doneCount }}<small>/{{ todayList.length }}</small></b>
      <span style="font-size: 0.875rem; color: var(--color-muted)">{{ tr('오늘 완료 · {n}%', { n: todayUnread ? '–' : progress }) }}</span>
    </div>
    <div v-if="!todayUnread" class="progress green"><em :style="{ width: progress + '%' }"></em></div>
  </section>

  <ListFilterBar
    v-model:query="query"
    v-model:filters="filters"
    :groups="FILTER_GROUPS"
    :placeholder="tr('루틴 이름·분류 검색')"
    :result-count="visible.length"
    :total-count="routines.length"
  />

  <section class="card list">
    <div class="list-head routine-grid">
      <span>{{ tr('루틴') }}</span><span>{{ tr('주기') }}</span><span>{{ tr('목표') }}</span><span>{{ routineMode === 'server' ? tr('4주 달성률') : tr('연속') }}</span><span>{{ tr('최근 7일') }}</span><span>{{ tr('관리') }}</span>
    </div>
    <div class="row routine-grid" v-for="r in visible" :key="r.id" :class="{ 'routine-paused': r.paused }">
      <label>
        <RoutineUnread v-if="unread(r)" :failed="routineStore.historyFailed(r)" />
        <input v-else type="checkbox" :checked="r.done" :disabled="r.paused || isRestToday(r)" :aria-busy="routineStore.isBusy(r) ? 'true' : undefined" @click.prevent="toggleRoutine(r)" />
        <span :class="{ done: r.done }">{{ r.title }}</span>
        <small style="color: var(--color-muted); margin-left: 6px">{{ r.time }} · {{ tr('{n}분', { n: r.duration ?? 30 }) }}<template v-if="isRestToday(r)"> {{ tr('· 오늘 쉬는 날') }}</template></small>
      </label>
      <span class="tag">{{ dayLabel(r, tr, dayName) }}</span>
      <span class="figure">{{ goalText(r.goal) }}</span>
      <span v-if="routineMode === 'server'" class="figure">{{ unsure(r) ? '–' : r.rate4w + '%' }}<small style="color: var(--color-muted)"> · {{ tr('연속 {n}일', { n: unsure(r) ? '–' : r.streak }) }}</small></span>
      <span v-else class="figure">{{ tr('{n}일', { n: r.streak }) }}<small style="color: var(--color-muted)"> · {{ tr('최고 {n}', { n: r.best }) }}</small></span>
      <span class="week-dots">
        <b v-if="unsure(r)" class="figure">–</b>
        <template v-else>
          <i v-for="(h, i) in r.history" :key="i" :class="{ on: h }" :title="ROUTINE_DAYS[i]"></i>
          <b class="figure">{{ routineRate(r) }}%</b>
        </template>
      </span>
      <span style="display: flex; flex-wrap: wrap; gap: 6px">
        <button class="review routine-edit" style="margin: 0" @click="openEdit(r)">{{ tr('수정') }}</button>
        <button class="review rest-open" style="margin: 0" :aria-label="tr('{name} 쉬는 날 정하기', { name: r.title })" @click="openRest(r)">{{ tr('쉬는 날') }}</button>
        <button class="review" style="margin: 0" @click="togglePause(r)">{{ r.paused ? tr('재개') : tr('중지') }}</button>
        <button class="review" style="margin: 0" @click="removeRoutine(r)">{{ tr('삭제') }}</button>
      </span>
    </div>
    <ListLoadState quiet :store="routineStore.history" loading="완료 여부를 확인하는 중이에요" failed="완료 여부를 확인하지 못했어요" />
    <p v-if="routineMode === 'server' && routineStore.state.loading && !routineStore.state.loaded" class="input-field-help" role="status">{{ tr('루틴을 불러오는 중이에요.') }}</p>
    <div v-else-if="routineMode === 'server' && routineStore.state.error && !routineStore.state.loaded" class="empty-state" role="status"><p>{{ tr('루틴을 불러오지 못했어요. 연결을 확인하고 다시 시도해 주세요.') }}</p><button type="button" class="button-secondary" @click="routineStore.reload()">{{ tr('다시 시도') }}</button></div>
    <p v-else-if="!visible.length" class="empty-state" role="status">{{ tr('조건에 맞는 루틴이 없어요. 검색어나 필터를 바꾸거나 \'+ 새 루틴\'으로 만들어 보세요.') }}</p>
  </section>

  <TbModal v-if="showModal" :title="editingId ? tr('루틴 수정') : tr('새 루틴 만들기')" :edit-resource="editingId ? 'routine:' + editingId : ''" :locked="locked" :dirty="!locked && snapshot() !== pristine" @close="closeRoutine">
    <KeptNotice :draft="keptDraft" />
    <label class="input-field">{{ tr('루틴 이름') }}<input v-model="draft.title" :placeholder="tr('예: 저녁 러닝 30분')" autofocus /></label>
    <div class="form-row">
      <label class="input-field">{{ tr('시작 시간') }}<input v-model="draft.time" type="time" /></label>
      <label class="input-field">{{ tr('진행 시간 (분)') }}<input type="number" min="1" max="1440" v-model.number="draft.duration" /></label>
      <label v-if="on('category')" class="input-field">{{ tr('분류') }}
        <CategorySelect v-model="draft.category" :saved="editingBase?.category ?? ''" />
      </label>
    </div>

    <label class="input-field">{{ tr('반복 시작일') }}<input v-model="draft.startDate" type="date" /></label>
    <RepeatSettings :model-value="draft.recurrence" required :start-date="draft.startDate" @update:model-value="value => { draft.recurrence = value; draft.days = value.frequency === 'weekly' ? [...value.weekdays] : [0,1,2,3,4,5,6] }" />

    <div class="form-row" style="margin-top: 14px">
      <label class="input-field">{{ tr('목표 수량') }}<input type="number" min="1" v-model.number="draft.goalCount" /></label>
      <label class="input-field">{{ tr('단위') }}<input v-model="draft.goalUnit" :placeholder="tr('예: 잔, 개, 분')" /></label>
    </div>

    <label class="check-field">
      <input type="checkbox" v-model="draft.notify" />
      <span><b>{{ tr('알림 받기') }}</b><small>{{ tr('알림 설정을 저장해요 (실제 발송은 서버 연동 필요)') }}</small></span>
    </label>

    <label v-if="draft.notify" class="input-field">{{ tr('시작 전 알림 (분)') }}<select v-model.number="draft.reminderMinutes"><option :value="0">{{ tr('시작 시간') }}</option><option :value="5">{{ tr('5분 전') }}</option><option :value="10">{{ tr('10분 전') }}</option><option :value="30">{{ tr('30분 전') }}</option></select></label>
    <label class="input-field">{{ tr('내용 · 태그 · 멘션') }}<TagMentionInput v-model="draft.body" /></label>
    <p v-if="!canSave" class="form-note">{{ validationError }}</p>
    <p v-if="saving.state.fieldMessage" class="input-field-help" data-state="error" role="alert">{{ tr(saving.state.fieldMessage) }}</p>
    <ConflictCompare v-if="conflict" :rows="compareRows" :busy="saving.state.status === 'saving'" @keep-mine="keepMine" @use-latest="useLatest" />
    <SaveStatus :state="saving.state" :mode="routineMode" @retry="saveRoutine" />

    <template #footer>
      <TbButton variant="secondary" :disabled="locked" @click="closeRoutine">{{ tr('취소') }}</TbButton>
      <TbButton variant="primary" :disabled="!canSave || !!conflict" :loading="locked" @click="saveRoutine">{{ locked ? tr('저장하는 중') : editingId ? tr('변경 저장') : tr('루틴 만들기') }}</TbButton>
    </template>
  </TbModal>

  <TbModal v-if="restTarget" size="sm" :title="tr('쉬는 날 · {name}', { name: restTarget.title })" :dirty="!restSaving && restRange() !== restPristine" @close="closeRest">
    <p class="form-note" style="margin: 0">{{ tr('쉬는 날은 달성률과 연속 기록 계산에서 빠져요. 하루 쉬어도 연속 기록이 이어지고, 그날은 오늘 목록에 나오지 않아요.') }}</p>
    <div class="form-row rest-range">
      <label class="input-field">{{ tr('시작일') }}<input v-model="restFrom" type="date" :min="restTarget.startDate || undefined" aria-describedby="rest-retro-help" /></label>
      <label class="input-field">{{ tr('종료일') }}<input v-model="restTo" type="date" :min="restFrom || restTarget.startDate || undefined" /></label>
    </div>
    <p class="form-note" role="status">{{ restError || tr('예정된 회차 {n}일을 쉬는 날로 정해요.', { n: restDates.length }) }}</p>
    <p id="rest-retro-help" class="form-note">{{ tr('쉬는 날은 미리 정하는 게 기본이에요. 지난 날짜는 루틴마다 한 해에 {max}번까지 추가할 수 있어요. 올해 {used}/{max}번 썼어요.', { max: RETRO_SKIPS_PER_YEAR, used: retroThisYear }) }}</p>

    <h4 class="rest-heading">{{ tr('예정된 쉬는 날') }}</h4>
    <ul v-if="restUpcoming.length" class="rest-list">
      <li v-for="date in restUpcoming" :key="date">
        <span class="figure">{{ restLabel(date) }}</span>
        <button type="button" class="review rest-release" style="margin: 0" :aria-label="tr('{date} 쉬는 날 해제', { date: restLabel(date) })" @click="removeRest(date)">{{ tr('해제') }}</button>
      </li>
    </ul>
    <p v-else class="empty-state">{{ tr('예정된 쉬는 날이 없어요. 위에서 기간을 고르고 \'쉬는 날 추가\'를 눌러 보세요.') }}</p>
    <p v-if="restPastCount" class="form-note">{{ tr('지난 쉬는 날 {n}일은 기록 계산에 그대로 반영돼요.', { n: restPastCount }) }}</p>
    <p v-if="restMessage" class="input-field-help" data-state="error" role="status">{{ tr(restMessage) }}</p>

    <template #footer>
      <TbButton variant="secondary" :disabled="restSaving" @click="closeRest">{{ tr('닫기') }}</TbButton>
      <TbButton variant="primary" :disabled="!!restError" :loading="restSaving" @click="addRest">{{ restSaving ? tr('저장하는 중') : tr('쉬는 날 추가') }}</TbButton>
    </template>
  </TbModal>
</template>

<style scoped>
.rest-range { flex-wrap: wrap; }
.rest-range label { min-width: 130px; }
.rest-heading { margin: var(--space-xxl) 0 var(--space-md); font-size: 0.875rem; font-weight: 600; }
.rest-list { list-style: none; margin: 0; padding: 0; }
.rest-list li { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-md); padding: var(--space-md) 0; border-bottom: 1px solid var(--color-hairline); font-size: 0.875rem; }
</style>
