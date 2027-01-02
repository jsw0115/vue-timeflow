<script setup>
import { bodyLocale, tr } from '../../store/locale'
import { formatDate } from '../../features/i18n/locale.mjs'
import { ref, computed, onBeforeUnmount, watch } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRoute, useRouter } from 'vue-router'
import { events, eventStore, openPostComposer } from '../../store/appState'
import { createSaveState } from '../../features/records/saveState.mjs'
import { opening, reportFailedDelete, reportFailedSave, takeFailedSave } from '../../features/records/failedSaves.mjs'
import { session } from '../../features/auth/session.js'
import { reveal } from '../../composables/reveal.js'
import { saveResult } from '../../features/records/resend.mjs'
import { FIELDS, scheduleBody } from '../../features/records/scheduleStore.mjs'
import { mergePicks, useKeptDraft } from '../../features/records/useKeptDraft.mjs'
import KeptNotice from '../../components/KeptNotice.vue'
import SaveStatus from '../../components/SaveStatus.vue'
import ConflictCompare from '../../components/ConflictCompare.vue'
import StorageNote from '../../components/StorageNote.vue'
import { localDate, rangeError } from '../../utils/postValidation.mjs'
import EventDateFields from '../../components/EventDateFields.vue'
import RepeatSettings from '../../components/RepeatSettings.vue'
import {
  OVERRIDE_FIELDS, makeRecurrence, recurrenceError, overridesError, overrideFor, setOverride, changedFields, addSkipDates, skipDates, removeException, splitRecurrence, eventOccurrences,
} from '../../utils/recurrence.mjs'
import TagMentionInput from '../../components/TagMentionInput.vue'
import RichText from '../../components/RichText.vue'
import TbModal from '../../design-system/components/TbModal.vue'
import TbButton from '../../design-system/components/TbButton.vue'
import { listFocus } from '../../composables/useOverlayFocus.js'
import ListFilterBar from '../../components/ListFilterBar.vue'
import { contacts, isBlocked, contactById } from '../../store/contacts'
import { openProfile } from '../../store/people'
import PersonTag from '../../components/PersonTag.vue'
import LinkedRecords from '../../components/LinkedRecords.vue'
import { startRecordingFrom } from '../../features/recording/useRecording.js'
import PageActions from '../../components/PageActions.vue'
import CategorySelect from '../../components/CategorySelect.vue'
import { categoryText } from '../../store/categories'
import { confirmState, tbConfirm } from '../../design-system/components/tbConfirm.js'
import { deleteScopeText } from '../../features/records/deleteNotice.mjs'

const route = useRoute()
const router = useRouter()
// 이 일정에서 실제 기록 시작(UF-91). 반복 일정은 반복 전체(원본 일정 ID)에 연결한다
const recordStart = createSaveState()
const recordRunning = ref(false)
async function startRecord() {
  if (!active.value || recordStart.state.status === 'saving') return
  // 시작하면 플래너로 옮겨 적던 입력이 사라지므로 보내기 전에 묻는다
  if (!(await mayLeave())) return
  const agreed = inputKey()
  recordRunning.value = false
  const result = await recordStart.run(() => startRecordingFrom(active.value.title, { kind: 'schedule', id: String(active.value.id) }))
  if (!result.ok) return
  if (!result.value.started) { recordRunning.value = true; return }
  approved = agreed
  await router.push('/planner/daily')
  approved = ''
}
const query = ref('')
const filters = ref({ category: '전체', state: '전체' })
const FILTER_GROUPS = computed(() => [
  {
    id: 'category',
    all: '전체',
    options: [
      { value: '전체', label: '전체' },
      ...[...new Set(events.value.map((e) => e.category).filter(Boolean))].map((c) => ({ value: c, label: categoryText(c), translated: true })),
    ],
  },
  {
    id: 'state',
    all: '전체',
    options: [
      { value: '전체', label: '모든 상태' },
      { value: '예정', label: '예정' },
      { value: '공유받음', label: '공유받음' },
    ],
  },
])
const visibleEvents = computed(() => {
  const k = query.value.trim()
  return events.value.filter((e) => {
    if (filters.value.category !== '전체' && e.category !== filters.value.category) return false
    if (filters.value.state !== '전체' && e.state !== filters.value.state) return false
    if (k && !e.title.includes(k) && !e.date.includes(k) && !e.category.includes(k)) return false
    return true
  })
})

// 사용자가 고르는 색은 분류색 6종이다(DEC-129). 이미 저장된 hex는 바꾸지 않는다
const COLOR_PRESETS = [
  { name: '파랑', base: 'var(--c-cat-slate)' },
  { name: '초록', base: 'var(--c-cat-sage)' },
  { name: '노랑', base: 'var(--c-cat-ochre)' },
  { name: '핑크', base: 'var(--c-cat-rose)' },
  { name: '보라', base: 'var(--c-cat-violet)' },
  { name: '청록', base: 'var(--c-cat-teal)' },
]


// 주소록에서 참석자를 고른다 (차단한 사용자는 후보에서 제외)
const attendeeKeyword = ref('')
const attendeeCandidates = computed(() => {
  const k = attendeeKeyword.value.trim()
  return contacts.value.filter((c) => !isBlocked(c.id) && (!k || c.name.includes(k) || c.relation.includes(k)))
})
function toggleAttendee(list, id) {
  const i = list.indexOf(id)
  if (i >= 0) list.splice(i, 1)
  else list.push(id)
}
function attendeeNames(ids) {
  return (ids ?? []).map((id) => contactById(id)?.name).filter(Boolean)
}

const activeId = ref(events.value[0]?.id ?? 1)
const showDetailModal = ref(false)
// 상세를 연 때의 일정. 저장은 이 version으로 보내 다른 곳의 변경을 모르고 덮어쓰지 않는다(UF-84)
const base = ref(null)
// 창이 열린 동안 그 일정이 목록에서 사라져도 닫을 때까지 연 때의 일정을 가리킨다. 삭제 확인·기록 시작이 다른 일정에 붙지 않게 한다
const active = computed(() => events.value.find((e) => e.id === activeId.value) ?? (showDetailModal.value ? base.value : undefined))
// 로그인해 서버 목록으로 바뀌거나 지워진 일정의 창을 닫으면 고른 일정이 없을 수 있어 첫 일정을 고른다
watch(() => !active.value && events.value.length > 0, (lost) => { if (lost) activeId.value = events.value[0].id })
const eventMode = eventStore.mode
const saving = createSaveState({ fields: { title: ['제목'], end: ['종료'], recurrence: ['반복', '회차', '예외'] } })
const removing = createSaveState()
const conflict = ref(null)
const splitNotice = ref('')
const splitNote = ref(null)
// 결과를 모르는 나누기를 잊고 창을 열었다는 안내. 수정 범위를 바꿔도 남는다(IMP-138)
const maybeSplit = ref('')
// 결과 문구는 누른 결과일 때만 보이게 옮긴다(창을 열 때와 비교 화면이 뜰 때는 아니다)
const saveNote = ref(null), removeNote = ref(null)
const locked = computed(() => saving.state.status === 'saving' || removing.state.status === 'saving')
// 저장·삭제하는 중에 주소가 바뀌면(뒤로 가기) 다른 일정이 열린다. 진행 중인 표시는 남겨 겹쳐 보내지 않게 하고, 끝나면 그 요청 쪽에서 지운다
const settle = (state) => { if (state.state.status !== 'saving') state.reset() }
let alive = true
onBeforeUnmount(() => { alive = false })
// 요청을 보낸 창이 그대로 열려 있는지. 아니면 상태 문구를 지운다. 떠난 화면이 지금 화면의 주소를 바꾸지 않게 한다
const stillOpen = (opened, state) => {
  if (alive && showDetailModal.value && base.value === opened) return true
  settle(state)
  return false
}
// 저장·건너뛰기·되돌리기는 저장 상태를 함께 쓰므로 누른 버튼을 기억해 그 버튼에만 진행 표시를 둔다
const action = ref('')
const pressed = computed(() => (saving.state.status === 'saving' ? action.value : ''))
// 작성 중 닫기의 기준. 참석자는 켠 순서가 달라도 같은 값이고, 이름 검색어는 입력이 아니다
const pristine = ref('')
// 수정 범위를 바꿀 때 적던 입력을 범위별로 둔다. 돌아오면 그때의 기준(base)째로 되돌려, 저장이 그 뒤의 변경을 모르고 덮지 않게 한다(IMP-076 (1))
const stash = ref({})
const snapshot = () => JSON.stringify([{ ...detailDraft.value, attendeeIds: [...(detailDraft.value.attendeeIds ?? [])].sort() }, occurrenceDraft.value])
// 저장하지 않은 입력. 다른 수정 범위에 남은 것도 센다
const typed = () => snapshot() !== pristine.value || Object.keys(stash.value).length > 0
const inputKey = () => snapshot() + JSON.stringify(stash.value)
let detailFocus = () => {}

function openModal() { openPostComposer('일정') }
// 기존 query.new 링크는 상세 일정 작성 모달로 연결합니다.
watch(() => route.query.new, (v) => { if (v) openModal() }, { immediate: true })
const ruleError = d => recurrenceError(d.recurrence, d.startDate) || overridesError(d)
const eventError = d => !d.title.trim() ? '제목을 입력해주세요.' : rangeError(d.startDate, d.startTime, d.endDate, d.endTime) || ruleError(d)
const detailDraft = ref({ title: '', category: '', color: '', attendeeIds: [] })

/* 회차 편집(PR-22 2단계). 캘린더에서 반복 일정의 회차를 고르면 그 회차 날짜로 연다.
   이 회차만: 제목·시간만 바꾸는 회차 변경(override) / 이 회차부터: 반복을 둘로 나눔 / 전체 반복: 기존 수정 */
const SCOPES = [{ id: 'this', label: '이 회차만' }, { id: 'following', label: '이 회차부터' }, { id: 'all', label: '전체 반복' }]
const WEEKDAY = ['일', '월', '화', '수', '목', '금', '토']
// 회차 요일은 본문 언어로 보인다
const weekdayName = (date) => (bodyLocale.value === 'ko' ? WEEKDAY[date.getDay()] : formatDate(date, bodyLocale.value, { weekday: 'short' }))
const weekdayOf = (date) => weekdayName(new Date(date + 'T00:00:00'))
const occurrenceDate = ref('')
const scope = ref('all')
const occurrenceDraft = ref({ title: '', startTime: '', endTime: '' })
const isRepeating = (e) => !!e?.recurrence && e.recurrence.frequency !== 'none'
// 회차의 날짜는 반복이 정한 시작일이다. 시각을 바꿔도 그대로이고, 자정을 넘긴 전날 회차는 세지 않는다
const hasOccurrence = (event, date) => eventOccurrences([event], date, date).some((o) => o.startDate === date)
// "이 회차만"인데 아는 가장 최신 일정에 그 회차가 없으면 그 이유. 저장하면 다른 기기가 없앤 회차가 되살아난다(DEC-176)
const lost = computed(() => {
  const latest = conflict.value ? conflict.value.latest : base.value, date = occurrenceDate.value
  if (!showDetailModal.value || scope.value !== 'this' || (isRepeating(latest) && hasOccurrence(latest, date))) return ''
  return skipDates(latest.recurrence).has(date) ? tr('다른 기기에서 {date} 회차를 건너뛰었어요. 입력한 내용은 저장하지 않았어요.', { date }) : tr('다른 기기에서 반복이 바뀌어 {date} 회차가 없어요. 입력한 내용은 저장하지 않았어요.', { date })
})
// 비교 화면의 단추가 사라지면 키보드 포커스가 풀리므로 결과 문구로 돌려준다
watch([() => lost.value || splitNotice.value, conflict], ([text]) => { if (text && document.activeElement === document.body) splitNote.value?.focus() }, { flush: 'post' })
const splitOf = (event) => (scope.value === 'following' && event ? splitRecurrence(event, occurrenceDate.value) : null)
const followingSplit = computed(() => splitOf(base.value ?? active.value))
// 지금 입력이 나눈 뒷부분인가. 뒷부분을 원래 일정에 저장하면 앞 회차가 사라진다
const tailDraft = ref(false)
// 기준 일정에 이 회차가 더는 없거나 뒷부분 입력인데 나눌 수 없으면 "이 회차부터"로 저장하지 않는다. 처음부터 첫 회차였으면 전체를 바꾼다
const cannotSplit = computed(() => scope.value === 'following' && !!base.value && ((tailDraft.value && !followingSplit.value) || !hasOccurrence(base.value, occurrenceDate.value)))
const cannotSplitText = () => tr('원래 반복이 바뀌어 이 회차부터 나눌 수 없어 저장하지 않았으니, 목록에서 원래 일정을 확인해 주세요.')
const occurrenceEnd = computed(() => eventOccurrences(active.value ? [active.value] : [], occurrenceDate.value, occurrenceDate.value).find((o) => o.startDate === occurrenceDate.value)?.endDate ?? '')
const currentOverride = computed(() => (active.value ? overrideFor(active.value.recurrence, occurrenceDate.value) : null))
const occurrenceError = computed(() => {
  const e = active.value, d = occurrenceDraft.value
  if (!e) return ''
  if (!d.title.trim()) return '제목을 입력해주세요.'
  const next = { ...e, recurrence: setOverride(e.recurrence, occurrenceDate.value, changedFields(e, d)) }
  return recurrenceError(next.recurrence, next.startDate) || overridesError(next)
})
const scopeNote = computed(() => {
  if (scope.value === 'this') return tr('이 회차의 제목과 시간만 바꿔요. 다른 회차와 반복 설정은 그대로예요. 건너뛴 회차는 일정 상세의 회차 예외에서 되돌릴 수 있어요.')
  if (cannotSplit.value) return ''
  if (scope.value === 'following') return followingSplit.value ? tr('{date} 회차부터 바꿔요. 이전 회차는 그대로 남고, 반복이 둘로 나뉘어요.', { date: occurrenceDate.value }) : tr('첫 회차라 반복 전체를 바꿔요.')
  return tr('모든 회차에 적용돼요. 따로 바꾼 회차는 바꾼 항목만 그대로 유지돼요.')
})
const draftExceptions = computed(() => [...(detailDraft.value.recurrence?.exceptions ?? [])].sort((a, b) => a.date.localeCompare(b.date)))
function describeChange(x, event) {
  const parts = []
  if (x.title) parts.push(tr('제목 "{title}"', { title: x.title }))
  if (x.startTime || x.endTime) parts.push(tr('시간 {from}~{to}', { from: x.startTime ?? event.startTime, to: x.endTime ?? event.endTime }))
  return parts.join(', ')
}
const describeException = (x) => (x.action === 'skip' ? tr('건너뜀') : tr('이 회차만 변경 · {parts}', { parts: describeChange(x, detailDraft.value) }))
// 회차 예외 되돌리기는 다른 입력처럼 저장할 때 반영한다
function restoreException(date) { detailDraft.value.recurrence = removeException(detailDraft.value.recurrence, date) }

// 입력의 반복을 이 일정의 것으로 채운다. 나누는 입력이면 뒷부분의 반복이다. 채운 값은 내가 반복을 바꿨는지 가르는 데 쓴다
let filledRule = '', filledStart = ''
function fillRule(event) {
  detailDraft.value.recurrence = makeRecurrence((followingSplit.value?.tail ?? event).recurrence)
  filledRule = JSON.stringify(detailDraft.value.recurrence)
  filledStart = event.startDate
}
function resetDrafts(e = active.value) {
  const split = followingSplit.value
  tailDraft.value = !!split
  detailDraft.value = { ...e, body: e.body ?? '', attendeeIds: [...(e.attendeeIds ?? [])], ...(split ? { startDate: split.tail.startDate, endDate: split.tail.endDate } : {}) }
  fillRule(e)
  const changed = overrideFor(e.recurrence, occurrenceDate.value) ?? {}
  occurrenceDraft.value = { title: changed.title ?? e.title, startTime: changed.startTime ?? e.startTime, endTime: changed.endTime ?? e.endTime }
  pristine.value = snapshot()
}
const shown = () => ({ base: base.value, detail: detailDraft.value, occurrence: occurrenceDraft.value, tailDraft: tailDraft.value, filledRule, filledStart, pristine: pristine.value })
function selectScope(id) {
  if (snapshot() !== pristine.value) stash.value[scope.value] = shown()
  scope.value = id
  const mine = stash.value[id]
  delete stash.value[id]
  // 입력이 바뀌면 앞에서 막힌 동작은 비교 화면의 "다시 저장"에도 없다. 저장된 줄 알지 않게 먼저 알린다. 막힌 저장의 글이 다시 보이면 알리지 않는다
  splitNotice.value = conflict.value && !(mine && id === conflictScope) ? droppedText() : ''
  // 앞의 회차 동작을 되풀이하면 없는 회차가 되살아난다. 이제부터는 지금 보이는 입력을 저장한다
  retryAction = saveShown
  // 입력이 바뀌므로 앞에서 실패한 저장의 "다시 시도"를 남기지 않는다. 하지 않은 일을 저장한 것처럼 창이 닫힌다
  settle(saving)
  if (!mine) return resetDrafts()
  base.value = mine.base
  detailDraft.value = mine.detail
  occurrenceDraft.value = mine.occurrence
  tailDraft.value = mine.tailDraft
  filledRule = mine.filledRule
  filledStart = mine.filledStart
  pristine.value = mine.pristine
}
// 저장이 409로 막힌 범위. 건너뛰기·되돌리기·삭제는 범위를 되돌려도 다시 보이는 입력이 없어 적지 않는다
let conflictScope = ''
const droppedText = () => tr('수정 범위를 바꾸기 전의 변경은 저장하지 않았어요. 필요하면 원래 범위를 골라 다시 해 주세요.')
/** kept는 알림에서 돌려받은 입력이다. 그때의 일정을 기준으로 삼아, 저장이 최신 일정을 모르고 덮지 않게 한다. */
function openDetail(date = '', kept) {
  if (!active.value) return
  if (!showDetailModal.value) detailFocus = listFocus('.event-row, .event-open', '.list-filter .filter button')
  const event = kept?.base ?? active.value
  base.value = { ...event }
  maybeSplit.value = eventStore.forgetSplit(event.id) ? tr('이미 저장됐을 수 있어요. 목록을 확인한 뒤 저장해 주세요.') : ''
  conflict.value = null
  conflictScope = ''
  splitNotice.value = ''
  stash.value = {}
  settle(saving)
  settle(removing)
  occurrenceDate.value = isRepeating(event) && date ? date : ''
  scope.value = kept?.scope ?? (occurrenceDate.value ? 'this' : 'all')
  resetDrafts(event)
  if (kept?.detail) { detailDraft.value = kept.detail; occurrenceDraft.value = kept.occurrence }
  attendeeKeyword.value = ''
  showDetailModal.value = true
}
function closeDetail() {
  if (locked.value) return
  showDetailModal.value = false
  occurrenceDate.value = ''
  detailFocus()
  // 캘린더에서 연 주소(id·occurrence)를 지워, 같은 회차를 다시 눌러도 열리게 한다
  if (!held && (route.query.id != null || route.query.occurrence != null)) {
    const { id, occurrence, ...rest } = route.query
    void router.replace({ query: rest })
  }
}
// 저장은 서버 성공 응답 뒤에만 창을 닫는다. 실패하면 입력을 남기고, 충돌이면 비교 화면을 보인다(UF-82~UF-84)
let retryAction = null
const saveShown = () => (scope.value === 'this' ? saveOccurrence() : saveDetail())
// 다른 범위에 저장 안 한 입력은 저장 뒤 창이 닫히면 사라지므로 보내기 전에 묻는다(IMP-080 ①)
// 시간 초과·5xx는 서버가 받았을 수 있지만 알 수 없어 묻는다
const stashedScopes = () => SCOPES.filter((s) => stash.value[s.id])
/** 버리고 보내도 되면 true. 묻는 사이 창·일정·계정이 바뀌었거나 저장·삭제가 시작됐으면 false다. */
async function confirmDrop() {
  const opened = base.value, owner = session.userId, names = stashedScopes().map((s) => `‘${tr(s.label)}’`).join(', ')
  const ok = await tbConfirm({
    tone: 'destructive',
    title: tr('다른 범위에 적은 내용을 버릴까요?'),
    description: tr('{scopes}에 적은 내용은 저장되지 않아요.', { scopes: names }),
    confirmLabel: tr('버리고 계속'),
  })
  return ok && alive && showDetailModal.value && base.value === opened && session.userId === owner && !locked.value && !lost.value
}
// 이 창이 열린 동안의 확인은 창·일정·계정이 바뀌거나 저장·삭제가 시작되면 실행하지 않은 것으로 닫는다. 남겨 두면 늦게 누른 "확인"이 삭제나 기록 시작을 보낸다
watch([showDetailModal, base, () => session.userId, locked], (_, [wasOpen]) => { if (wasOpen) confirmState.resolve?.(false) }, { flush: 'sync' })
// 기록 시작 때 버려도 된다고 답한 입력. 시작한 뒤의 이동에서 같은 것을 다시 묻지 않는다
let approved = ''
// 삭제 요청과, 답을 기다리며 붙잡아 둔 이동이 있는지. 붙잡은 동안 창이 닫혀도 주소를 바꾸지 않는다(이동을 밀어내고 앞 화면의 기록을 덮는다)
let removal = null, sending = null, held = false
/** 적던 일정 창을 두고 다른 화면으로 가도 되면 true. 저장하는 중이면 실패해도 알림에 입력이 남아 묻지 않는다. */
async function mayLeave(reason = '') {
  if (!showDetailModal.value || saving.state.status === 'saving' || !typed() || inputKey() === approved) return true
  return await tbConfirm({
    tone: 'destructive',
    title: tr('작성 중인 내용을 버릴까요?'),
    description: (reason ? tr(reason) + ' ' : '') + tr('지금까지 입력한 내용은 저장되지 않아요.'),
    confirmLabel: tr('버리기'),
  })
}
onBeforeRouteLeave(async () => {
  held = true
  try {
    // 삭제하는 중이면 결과를 보고 정한다(할 일·D-Day와 같다)
    const deleting = typed() && removing.state.status === 'saving'
    if (deleting) await removal
    // 묻는 사이 창이 닫혔거나 다른 이동이 먼저 끝났으면 거절하지 않는다. 거절하면 라우터가 지난 뒤로 가기를 되돌리려다 다음 것을 삼킨다
    return (await mayLeave(deleting ? removeMessage.value : '')) || !alive || !showDetailModal.value
  } finally { held = false }
})
// 창을 둔 채 주소가 다른 일정을 가리키면 적던 것을 버릴지 묻는다(IMP-083 ③). 저장·삭제하는 중이면 결과를 보고 정한다
onBeforeRouteUpdate(async (to) => {
  const id = String(to.query.id ?? '')
  if (!showDetailModal.value || id === String(activeId.value) || !events.value.some((e) => String(e.id) === id)) return true
  held = true
  try {
    const deleting = removing.state.status === 'saving'
    if (deleting) await removal
    else if (saving.state.status === 'saving') await sending
    if (!alive || !showDetailModal.value) return true
    // 묻는 사이 창이 닫혔으면 잃을 입력이 없어 거절하지 않는다
    if (!(await mayLeave(deleting ? removeMessage.value : ''))) return !alive || !showDetailModal.value
    keptDraft.discard()
    return true
  } finally { held = false }
})
// 위에서 떠나도 된다고 했을 때만 온다. 저장하는 중이면 결과를 보고 지운다
onBeforeRouteLeave(() => { if (saving.state.status !== 'saving') keptDraft.discard() })
// keepMine은 비교 화면을 지우기 전에 묻는다. 이어지는 run이 같은 것을 다시 묻지 않게 한다
let asked = false
async function run(task, retry, key) {
  // 회차가 없어진 창에서는 어떤 저장도 보내지 않는다
  if (locked.value || lost.value) return
  // 물을 것이 없으면 기다리지 않아, 누른 즉시 잠긴다
  if (!asked && stashedScopes().length && !(await confirmDrop())) return
  action.value = key
  retryAction = retry
  conflict.value = null
  splitNotice.value = ''
  maybeSplit.value = ''
  const opened = base.value, owner = session.userId, again = !!followingSplit.value
  const input = { base: opened, draft: scope.value === 'this' ? occurrenceDraft.value : detailDraft.value, scope: scope.value, date: occurrenceDate.value, detail: detailDraft.value, occurrence: occurrenceDraft.value, act: key }
  // 나누기의 처음 요청은 보낸 뒤에 생기므로 보관할 때 다시 읽는다
  const own = keptDraft.typed(), tail = again && { version: opened.version, date: occurrenceDate.value, tail: valuesOf(detailDraft.value) }
  const keep = () => own && { ...own, sent: tail && eventStore.pendingSplit(opened.id, tail) }
  const finish = keptDraft.begin(again ? pendingTail() : null)
  const result = await (sending = saving.run(task))
  finish(result.ok ? 'saved' : saveResult(result.error, { keyed: again }))
  if (!stillOpen(opened, saving)) {
    if (!result.ok) reportFailedSave({ key: 'event:' + opened.id, name: opened.title, owner, error: result.error, input, store: eventStore, retry: task, path: '/events', keep, open: () => router.push('/events'), again })
    return
  }
  if (result.ok) {
    if (result.value?.created) activeId.value = result.value.created.id
    closeDetail()
    return
  }
  const error = result.error
  if (error.kind === 'conflict') {
    conflict.value = { latest: { ...error.latest } }
    conflictScope = key === 'save' ? input.scope : ''
    if (lost.value) void reveal(splitNote)
  } else void reveal(saveNote)
}
const valuesOf = (d) => ({ ...d, title: d.title.trim(), date: d.startDate + ' ' + d.startTime, time: d.startTime, tag: d.category, attendeeIds: [...d.attendeeIds], recurrence: makeRecurrence(d.recurrence) })
/** 보내는 중이거나 결과를 모르는 나누기. 다른 범위를 보고 있어도 "이 회차부터"의 입력과 견준다. */
function pendingTail() {
  const d = scope.value === 'following' ? detailDraft.value : stash.value.following?.detail
  return d ? eventStore.pendingSplit(base.value.id, { version: base.value.version, date: occurrenceDate.value, tail: valuesOf(d) }) : null
}
function saveDetail() {
  if (!active.value || eventError(detailDraft.value)) return
  if (cannotSplit.value) {
    splitNotice.value = cannotSplitText()
    void reveal(splitNote)
    return
  }
  const values = valuesOf(detailDraft.value)
  const split = followingSplit.value, from = base.value, date = occurrenceDate.value
  // 원래 반복은 회차 전날 끝내고, 이 회차부터는 새 일정으로 잇는다
  run(async () => (split ? { created: (await eventStore.split(from, split.head, values, date)).tail } : eventStore.update(from, values)), saveDetail, 'save')
}
// 옮긴 뒤에도 같은 것을 다시 보낼 수 있게, 누를 때의 일정과 반복을 잡아 둔다
function saveRule(recurrence, retry, key) {
  const from = base.value
  run(() => eventStore.update(from, { recurrence }), retry, key)
}
function saveOccurrence() {
  if (!active.value || occurrenceError.value) return
  saveRule(setOverride(base.value.recurrence, occurrenceDate.value, changedFields(base.value, occurrenceDraft.value)), saveOccurrence, 'save')
}
function skipOccurrence() {
  if (!active.value) return
  saveRule(addSkipDates(base.value.recurrence, [occurrenceDate.value]), skipOccurrence, 'skip')
}
function revertOccurrence() {
  if (!active.value) return
  saveRule(removeException(base.value.recurrence, occurrenceDate.value), revertOccurrence, 'revert')
}
// 반복을 반복 설정(RepeatSettings)과 같은 말로 읽는다. 끝이 없으면 끝을 적지 않는다
const EVERY = { daily: ['매일', '{n}일마다'], weekly: ['매주', '{n}주마다'], monthly: ['매월', '{n}개월마다'], yearly: ['매년', '{n}년마다'] }
function ruleText(value) {
  const rule = makeRecurrence(value), every = EVERY[rule.frequency]
  if (!every) return tr('반복 안 함')
  const days = rule.frequency === 'weekly' ? ' ' + [...new Set(rule.weekdays)].sort().map((day) => weekdayName(new Date(2024, 0, 7 + day))).join('·') : ''
  const end = { until: ' · ' + tr('{date}까지', { date: rule.until }), count: ' · ' + tr('{n}회', { n: rule.count }) }[rule.endMode] ?? ''
  return (rule.interval === 1 ? tr(every[0]) : tr(every[1], { n: rule.interval })) + days + end
}
const skipText = (rule) => [...skipDates(rule)].sort().join(', ')
// "내 내용으로 다시 저장"이 최신 반복을 쓰는가. 내가 반복을 바꾸지 않았으면 비교 화면의 남의 변경(건너뛴 회차 등)을 되돌리지 않는다
// 나나 남이 시작일을 옮겼으면 내 시작일과 남의 반복을 섞지 않는다(회차가 사라질 수 있다). 나누기는 최신 반복을 회차 날짜로 잇는다
const keepsTheirRule = (latest) => scope.value === 'this' || ((!!splitOf(latest) || (latest.startDate === filledStart && detailDraft.value.startDate === filledStart)) && JSON.stringify(detailDraft.value.recurrence) === filledRule)
/** other와 다르게 바꾼 회차만 날짜순으로 적는다. "이 회차만"이 고치는 회차는 제 줄이 따로 있어 뺀다. */
function changeText(event, other) {
  const differs = (x) => { const theirs = overrideFor(other.recurrence, x.date); return OVERRIDE_FIELDS.some((key) => (x[key] ?? '') !== (theirs?.[key] ?? '')) }
  return (event.recurrence?.exceptions ?? [])
    .filter((x) => x.action === 'override' && !(scope.value === 'this' && x.date === occurrenceDate.value) && differs(x))
    .sort((a, b) => a.date.localeCompare(b.date)).map((x) => x.date + ' ' + describeChange(x, event)).join('\n')
}
/** 반복·건너뛴 날짜·바꾼 회차의 비교 줄. 읽는 말이 같으면 내지 않는다. 다시 저장해도 최신 것이 남으면 내 것이 저장된다고 읽히지 않게 적는다. */
function ruleRows(latest) {
  const mine = scope.value === 'this' ? base.value : detailDraft.value, theirs = { ...latest, ...splitOf(latest)?.tail }
  const kept = keepsTheirRule(latest) ? '\n' + tr('다시 저장해도 최신 내용은 그대로 남아요.') : ''
  return [
    { label: '반복', mine: ruleText(mine.recurrence), latest: ruleText(theirs.recurrence) },
    { label: '건너뛴 날짜', mine: skipText(mine.recurrence), latest: skipText(theirs.recurrence) },
    { label: '바꾼 회차', mine: changeText(mine, theirs), latest: changeText(theirs, mine) },
  ].filter((row) => row.mine !== row.latest).map((row) => ({ ...row, mine: (row.mine || tr('비어 있음')) + kept }))
}
const colorText = (color) => { const preset = COLOR_PRESETS.find((c) => c.base === color); return preset ? tr(preset.name) : color && tr('직접 고른 색 ({color})', { color }) }
const shownOccurrence = (event) => ({ ...event, ...(overrideFor(event.recurrence, occurrenceDate.value) ?? {}) })
const compareRows = computed(() => {
  if (!conflict.value) return []
  const latest = conflict.value.latest
  if (scope.value === 'this') {
    const mine = occurrenceDraft.value, theirs = shownOccurrence(latest)
    return [
      { label: '이 회차 제목', mine: mine.title.trim(), latest: theirs.title },
      { label: '이 회차 시간', mine: mine.startTime + '~' + mine.endTime, latest: theirs.startTime + '~' + theirs.endTime },
      ...ruleRows(latest),
    ]
  }
  const mine = detailDraft.value
  return [
    { label: '제목', mine: mine.title.trim(), latest: latest.title },
    { label: '시작', mine: mine.startDate + ' ' + mine.startTime, latest: latest.startDate + ' ' + latest.startTime },
    { label: '종료', mine: mine.endDate + ' ' + mine.endTime, latest: latest.endDate + ' ' + latest.endTime },
    ...ruleRows(latest),
    { label: '카테고리', mine: mine.category, latest: latest.category },
    ...(mine.color === latest.color ? [] : [{ label: '색상', mine: colorText(mine.color), latest: colorText(latest.color) }]),
    { label: '내용', mine: mine.body, latest: latest.body },
  ]
})
// 비교 화면에서 고른 내용으로 저장할 수 없으면 이유를 알린다. 누른 단추가 사라져 포커스도 이 안내로 간다(splitNotice 감시)
function explainMisfit(theirRule) {
  if (lost.value) return
  const draft = detailDraft.value, error = scope.value === 'this' ? occurrenceError.value : eventError(draft)
  if (cannotSplit.value) splitNotice.value = cannotSplitText()
  else splitNotice.value = theirRule && scope.value !== 'this' && error && error === ruleError(draft) ? tr('최신 반복이 이 창의 날짜·시간과 맞지 않아 저장하지 않았어요. {reason}', { reason: tr(error) }) : tr(error)
}
// 내 내용으로 다시 저장: 최신 일정을 기준으로 같은 동작을 다시 계산해 보낸다(UT-126)
async function keepMine() {
  if (lost.value) return
  // 범위를 바꾼 뒤 적은 것이 없으면 다시 저장할 내 내용이 없다. 보내고 닫으면 앞에서 막힌 동작이 저장된 것으로 보인다
  const untouched = splitNotice.value === droppedText() && snapshot() === pristine.value
  // 취소하면 비교 화면까지 그대로여야 한다
  if (!untouched && stashedScopes().length && !(await confirmDrop())) return
  const theirRule = keepsTheirRule(conflict.value.latest)
  // 참석자는 비교 표에 없다
  detailDraft.value.attendeeIds = mergePicks(base.value.attendeeIds, detailDraft.value.attendeeIds, conflict.value.latest.attendeeIds)
  base.value = { ...conflict.value.latest }
  conflict.value = null
  if (theirRule && scope.value !== 'this' && !cannotSplit.value) fillRule(base.value)
  settle(removing)
  explainMisfit(theirRule)
  if (untouched) splitNotice.value ||= droppedText()
  else {
    asked = true
    retryAction?.()
    asked = false
  }
}
function useLatest() {
  base.value = { ...conflict.value.latest }
  conflict.value = null
  saving.reset()
  settle(removing)
  resetDrafts()
  if (!typed()) keptDraft.discard()
  explainMisfit(true)
}
const removeMessage = computed(() => {
  const kind = ['failed', 'conflict'].includes(removing.state.status) ? removing.state.error?.kind : ''
  if (!kind) return ''
  // 시간 초과는 지워졌을 수 있어 못 했다고 하지 않는다
  if (removing.state.error.timeout) return removing.state.error.message
  if (kind === 'conflict') return '다른 곳에서 먼저 고쳐서 삭제하지 않았어요. 최신 내용을 확인한 뒤 다시 삭제해 주세요.'
  if (kind === 'unread') return '다른 곳에서 먼저 고쳐서 삭제하지 않았어요. 최신 내용을 불러오지 못했으니 다시 시도해 주세요.'
  if (kind === 'network') return '삭제하지 못했어요. 연결을 확인하고 다시 시도해 주세요.'
  return '삭제하지 못했어요. 잠시 뒤 다시 시도해 주세요.'
})
async function removeActive() {
  if (locked.value) return
  const opened = base.value
  if (!active.value) return
  if (!(await tbConfirm({
    tone: 'destructive',
    title: tr('‘{title}’ 일정을 삭제할까요?', { title: active.value.title }),
    description: (isRepeating(active.value) ? tr('반복 일정이라 모든 회차가 함께 지워져요.') + ' ' : '') + deleteScopeText(eventMode.value),
    confirmLabel: tr('일정 삭제'),
  }))) return
  // 화면이 사라지면 위의 감시도 멈춘다
  if (!alive) return
  // 비교 화면에 보인 최신 내용이 있으면 그 version으로 지운다. 저장 기준(base)은 거기서 고를 때만 올린다(UF-84)
  const target = conflict.value ? conflict.value.latest : opened ?? active.value
  await (removal = sendRemove(target))
}
async function sendRemove(target) {
  const owner = session.userId
  const result = await removing.run(() => eventStore.remove(target))
  // 갔다 돌아와도 같은 일정이면 이 삭제의 결과다. 입력을 새로 채운 창을 가르는 저장(stillOpen)과 달리 id로 본다
  // 화면을 떠난 뒤에도 창 상태는 남아 있어 alive를 본다. 아니면 떠난 화면이 지금 주소를 바꾼다
  const here = () => alive && showDetailModal.value && base.value?.id === target.id
  if (!here()) {
    settle(removing)
    const warning = isRepeating(target) ? tr('반복 일정이라 모든 회차가 함께 지워져요.') : ''
    if (result.error) reportFailedDelete({ key: 'event:' + target.id, name: target.title, owner, error: result.error, base: target, store: eventStore, warning, open: () => router.push('/events') })
    return
  }
  if (!result.ok && result.error?.kind !== 'conflict') void reveal(removeNote)
  if (result.error?.timeout) {
    await eventStore.reload()
    // 다시 읽어 없어졌으면 지워진 것이다. 읽는 동안 저장을 시작했거나 창이 바뀌었으면 건드리지 않는다
    if (locked.value || !here() || eventStore.state.error || events.value.some((e) => e.id === target.id)) return
  } else if (!result.ok && result.error?.kind !== 'notFound') {
    if (result.error?.kind !== 'conflict') return
    conflict.value = { latest: { ...result.error.latest } }
    conflictScope = ''
    // "내 내용으로 다시 저장"이 앞서 실패한 건너뛰기 등을 다시 하지 않고, 그때 고른 범위의 입력을 저장하게 한다
    retryAction = saveShown
    return
  }
  closeDetail()
  activeId.value = events.value[0]?.id
}
/** 범위마다 보이는 입력(이 회차만은 회차 칸, 그 밖은 상세 칸)이 최신 일정을 막 연 것과 같은가. 창이 열려 있지 않을 때의 입력 칸을 써서 견준다. */
function alreadySaved(row, date, inputs) {
  const text = (value) => JSON.stringify(Object.entries(value).map(([key, one]) => [key, key === 'title' ? one.trim() : key === 'attendeeIds' ? [...one].sort() : one]))
  return Object.entries(inputs).every(([id, input]) => {
    if (id !== 'all' && !hasOccurrence(row, date)) return false
    scope.value = id
    occurrenceDate.value = date
    base.value = { ...row }
    resetDrafts(base.value)
    const changed = overrideFor(row.recurrence, date) ?? {}
    const [mine, latest] = id === 'this'
      ? [input.occurrence, { title: changed.title ?? row.title, startTime: changed.startTime ?? row.startTime, endTime: changed.endTime ?? row.endTime }]
      : [input.detail, pick(detailDraft.value)]
    return text(mine) === text(Object.fromEntries(Object.keys(mine).map((key) => [key, latest[key]])))
  })
}
// 로그인이 만료되면 적던 내용을 범위마다 보관했다가 같은 계정으로 다시 로그인하면 창을 열어 채운다(DEC-341~343). 참석자는 계정 ID만 담는다
const pick = (row) => Object.fromEntries(FIELDS.filter((key) => row[key] !== undefined).map((key) => [key, key === 'attendeeIds' ? scheduleBody(row).attendeeIds : row[key]]))
const keptDraft = useKeptDraft('event', {
  id: () => (showDetailModal.value ? base.value.id : undefined),
  path: () => '/events',
  label: () => (scope.value === 'this' ? occurrenceDraft.value : detailDraft.value).title.trim() || base.value.title,
  read() {
    if (!typed()) return null
    const inputs = Object.entries({ ...stash.value, [scope.value]: shown() }).map(([key, { base: from, detail, occurrence, tailDraft: tail }]) => [key, { base: { id: from.id, version: from.version, ...pick(from) }, detail: pick(detail), occurrence, tail }])
    return { data: { scope: scope.value, occurrence: occurrenceDate.value, inputs: Object.fromEntries(inputs) }, base: base.value, sent: pendingTail() }
  },
  ready: () => eventStore.state.loaded,
  fill({ data, sent }) {
    const { scope: own, occurrence, inputs } = data, row = events.value.find((e) => e.id === inputs[own].base.id)
    if (!row) return 'gone'
    // 보낸 나누기 없이 모든 범위의 입력이 최신 일정에 이미 있으면 저장된 것이다(IMP-137)
    if (!sent && row.version !== inputs[own].base.version && alreadySaved(row, occurrence, inputs)) {
      // 주소의 id로 이미 열린 창도 닫고 주소를 지운다
      closeDetail()
      return 'saved'
    }
    activeId.value = row.id
    openDetail(occurrence, { base: { ...row, ...inputs[own].base }, scope: own })
    // 보던 범위를 마지막에 채운다. 나머지는 범위를 바꿀 때처럼 들고 있는다
    for (const id of [...Object.keys(inputs).filter((key) => key !== own), own]) {
      scope.value = id
      base.value = { ...row, ...inputs[id].base }
      resetDrafts(base.value)
      Object.assign(detailDraft.value, inputs[id].detail)
      Object.assign(occurrenceDraft.value, inputs[id].occurrence)
      tailDraft.value = inputs[id].tail
      if (id !== own) stash.value[id] = shown()
    }
    // 앞 요청을 되살리므로 저장됐을 수 있다고 알리지 않는다
    if (sent) {
      eventStore.restoreSplit(row.id, sent)
      maybeSplit.value = ''
    }
    return true
  },
  clear() {
    showDetailModal.value = false
    base.value = conflict.value = null
    stash.value = {}
    occurrenceDate.value = ''
    detailDraft.value = { title: '', category: '', color: '', attendeeIds: [] }
    occurrenceDraft.value = { title: '', startTime: '', endTime: '' }
  },
  guard: 'unload',
})
// 캘린더에서 /events?id=…&occurrence=YYYY-MM-DD로 오면 그 일정(반복이면 그 회차)을 연다. 실제 회차가 아닌 날짜는 반복 전체로 연다
// 로그인 상태에서는 목록을 불러온 뒤에 열 수 있어 목록 길이도 본다. 이미 연 일정이면 다시 열지 않는다
// 주소는 그대로이고 목록만 바뀌었으면 적던 창을 그대로 둔다. 주소가 바뀔 때는 위의 onBeforeRouteUpdate가 묻는다
watch(() => [route.query.id, route.query.occurrence, events.value.length], ([id, occurrence], [oldId, oldOccurrence] = []) => {
  if (id == null) return
  const target = events.value.find((e) => String(e.id) === String(id))
  if (!target || (showDetailModal.value && activeId.value === target.id)) return
  if (showDetailModal.value && id === oldId && occurrence === oldOccurrence && typed()) return
  activeId.value = target.id
  const real = typeof occurrence === 'string' && hasOccurrence(target, occurrence)
  openDetail(real ? occurrence : '')
}, { immediate: true })
// 남겨 둔 동작이 최신 일정에 이미 되어 있는가. 회차가 없어졌으면 아니다(창이 이유를 보인다)
const DONE = {
  skip: (rule, date) => skipDates(rule).has(date),
  revert: (rule, date) => !lost.value && !overrideFor(rule, date),
  save: () => !lost.value && compareRows.value.every((row) => row.mine === row.latest),
}
// 알림에서 열었으면 남겨 둔 입력으로 창을 연다. 그사이 바뀌었으면 비교하고, 내 입력이 이미 들어 있으면 저장된 것이다
watch([opening, events], ([key]) => {
  const latest = events.value.find((e) => key === 'event:' + e.id || key === 'remove:event:' + e.id)
  if (!latest) return
  const kept = takeFailedSave(key)
  activeId.value = latest.id
  // 지우지 못했다는 알림에서 열면 최신 내용만 보인다. 지우려면 여기서 다시 확인한다
  if (key.startsWith('remove:')) return openDetail()
  openDetail(kept.date, kept)
  retryAction = { skip: skipOccurrence, revert: revertOccurrence }[kept.act] ?? saveShown
  if (latest.version === kept.base.version) return void saving.run(() => Promise.reject(kept.error)).then(() => reveal(saveNote))
  conflict.value = { latest: { ...latest } }
  conflictScope = kept.act === 'save' ? kept.scope : ''
  if (DONE[kept.act](latest.recurrence, kept.date)) openDetail(kept.scope === 'this' && kept.act !== 'skip' ? kept.date : '')
}, { immediate: true })
</script>

<template>
  <PageActions><button class="primary" @click="openModal">{{ tr('+ 새 일정') }}</button></PageActions>

  <StorageNote :mode="eventMode" />
  <ListFilterBar
    v-model:query="query"
    v-model:filters="filters"
    :groups="FILTER_GROUPS"
    :placeholder="tr('일정 제목·날짜·분류 검색')"
    :result-count="visibleEvents.length"
    :total-count="events.length"
  />

  <div class="manage">
    <section class="card list">
      <div class="list-head"><span>{{ tr('일정') }}</span><span>{{ tr('날짜') }}</span><span>{{ tr('카테고리') }}</span><span>{{ tr('상태') }}</span></div>
      <div class="row event-row" :class="{ picked: activeId === e.id }" v-for="e in visibleEvents" :key="e.id" role="button" tabindex="0" @click="activeId = e.id; openDetail()" @keydown.enter.prevent="activeId = e.id; openDetail()" @keydown.space.prevent="activeId = e.id; openDetail()">
        <label><i :style="{ background: e.color, width: '4px', height: '18px', borderRadius: '3px', display: 'inline-block', marginRight: '8px', verticalAlign: 'middle' }"></i>{{ e.title }}</label>
        <span>{{ e.startDate }} {{ e.startTime }}<small class="date-end">~ {{ e.endDate }} {{ e.endTime }}</small></span>
        <span><span v-if="e.category" class="tag">{{ categoryText(e.category) }}</span></span>
        <span class="badge" :class="{ ok: e.state === '예정', info: e.state === '공유받음' }">{{ tr(e.state) }}</span>
      </div>
      <p v-if="eventMode === 'server' && eventStore.state.loading && !eventStore.state.loaded" class="input-field-help" role="status">{{ tr('일정을 불러오는 중이에요.') }}</p>
      <div v-else-if="eventMode === 'server' && eventStore.state.error && !eventStore.state.loaded" class="empty-state" role="status"><p>{{ tr('일정을 불러오지 못했어요. 연결을 확인하고 다시 시도해 주세요.') }}</p><button type="button" class="button-secondary" @click="eventStore.reload()">{{ tr('다시 시도') }}</button></div>
      <p v-else-if="!visibleEvents.length" class="empty-state" role="status">{{ tr('조건에 맞는 일정이 없어요. 검색어나 필터를 바꾸거나 \'+ 새 일정\'으로 추가해 보세요.') }}</p>
    </section>
    <aside class="card detail" v-if="active">
      <h3>{{ active?.title }}</h3>
      <p>{{ active?.startDate }} {{ active?.startTime }}<br />~ {{ active?.endDate }} {{ active?.endTime }}</p><RichText :text="active?.body ?? ''" />
      <label>{{ tr('카테고리') }}</label>
      <p><span class="tag">{{ active?.category ? categoryText(active.category) : tr('분류 없음') }}</span></p>
      <template v-if="eventMode === 'local'">
      <label>{{ tr('참석자 ({n}명)', { n: attendeeNames(active?.attendeeIds).length }) }}</label>
      <p v-if="attendeeNames(active?.attendeeIds).length" class="attendee-chips">
        <PersonTag v-for="n in attendeeNames(active?.attendeeIds)" :key="n" :name="n" />
      </p>
      <p v-else class="empty-state">{{ tr('아직 참석자가 없어요. \'상세 보기\'에서 주소록의 사람을 추가해 보세요.') }}</p>
      </template>
      <button class="button-secondary event-open" @click="openDetail()">{{ tr('상세 보기') }}</button>
    </aside>
  </div>

<TbModal v-if="showDetailModal" :title="occurrenceDate ? tr('일정 회차') : tr('일정 상세')" :edit-resource="'event:' + activeId" :locked="locked" :dirty="!locked && typed()" @close="closeDetail">
    <KeptNotice :draft="keptDraft" />
    <template v-if="occurrenceDate">
      <p>{{ tr('{date} ({day}) 회차예요.', { date: occurrenceDate, day: weekdayOf(occurrenceDate) }) }}</p>
      <div class="segmented-tab" role="group" :aria-label="tr('수정 범위')">
        <button v-for="s in SCOPES" :key="s.id" type="button" :aria-pressed="scope === s.id" @click="selectScope(s.id)">{{ tr(s.label) }}</button>
      </div>
      <p role="status">{{ scopeNote }}</p>
    </template>

    <template v-if="scope === 'this'">
      <label class="input-field">{{ tr('제목') }}<input v-model="occurrenceDraft.title" maxlength="200" /></label>
      <fieldset class="form-fieldset">
        <legend>{{ tr('이 회차 시간') }}</legend>
        <div class="form-row">
          <label class="input-field">{{ tr('시작 시간') }}<input v-model="occurrenceDraft.startTime" type="time" required /></label>
          <label class="input-field">{{ tr('종료 시간') }}<input v-model="occurrenceDraft.endTime" type="time" required /></label>
        </div>
      </fieldset>
      <p v-if="occurrenceEnd && occurrenceEnd !== occurrenceDate">{{ tr('종료일은 {date}이에요.', { date: occurrenceEnd }) }}</p>
      <p role="status">{{ tr(occurrenceError) }}</p>
    </template>

    <template v-else>
    <label class="input-field">{{ tr('제목') }}<input v-model="detailDraft.title" /></label>
    <EventDateFields :draft="detailDraft" />
    <RepeatSettings v-model="detailDraft.recurrence" :start-date="detailDraft.startDate" />
    <p v-if="!occurrenceDate && isRepeating(active)">{{ tr('반복 일정을 수정하면 전체 반복에 적용돼요. 한 회차만 바꾸려면 캘린더에서 그 날짜의 일정을 누르세요.') }}</p>
    <template v-if="draftExceptions.length">
      <div class="section-label">{{ tr('회차 예외') }}</div>
      <p v-for="x in draftExceptions" :key="x.date" style="display: flex; align-items: center; flex-wrap: wrap; gap: var(--space-md); margin: var(--space-sm) 0">
        <small class="figure">{{ x.date }}</small>
        <span style="flex: 1; min-width: 0">{{ describeException(x) }}</span>
        <button type="button" class="button-secondary" :aria-label="x.action === 'skip' ? tr('{date} 건너뛴 회차 되돌리기', { date: x.date }) : tr('{date} 회차 변경 되돌리기', { date: x.date })" @click="restoreException(x.date)">{{ tr('되돌리기') }}</button>
      </p>
      <p>{{ tr('되돌린 회차는 저장하면 원래대로 돌아와요.') }}</p>
    </template>
    <label class="input-field">{{ tr('내용 · 태그 · 멘션') }}<TagMentionInput v-model="detailDraft.body" /></label>
    <label class="input-field">{{ tr('카테고리') }}<CategorySelect v-model="detailDraft.category" :saved="base?.category ?? ''" /></label>
    <div class="section-label">{{ tr('색상') }}</div>
    <div class="swatch-row" role="group" :aria-label="tr('색상')">
      <button
        v-for="c in COLOR_PRESETS"
        :key="c.base"
        type="button"
        :title="tr(c.name)"
        :aria-label="tr(c.name)"
        :aria-pressed="detailDraft.color === c.base"
        :style="{ width: '28px', height: '28px', borderRadius: '50%', background: c.base, border: detailDraft.color === c.base ? '2px solid var(--color-foreground)' : '2px solid transparent', cursor: 'pointer' }"
        @click="detailDraft.color = c.base"
      ></button>
    </div>

    <p v-if="eventMode === 'server'" class="input-field-help">{{ tr('로그인 상태에서는 아직 주소록 연락처를 참석자로 고를 수 없어요.') }}</p>
    <template v-else>
    <div class="section-label">{{ tr('참석자 ({n}명)', { n: detailDraft.attendeeIds.length }) }}</div>
    <div class="input-field"><input v-model="attendeeKeyword" :aria-label="tr('주소록에서 이름 검색')" :placeholder="tr('주소록에서 이름 검색')" /></div>
    <div class="picker-list invite-list" style="margin-top: 10px; max-height: 180px">
      <label class="picker-row" v-for="c in attendeeCandidates" :key="c.id">
        <input type="checkbox" :checked="detailDraft.attendeeIds.includes(c.id)" @change="toggleAttendee(detailDraft.attendeeIds, c.id)" />
        <i>{{ c.name[0] }}</i>
        <span style="flex: 1"><b>{{ c.name }}</b><small>{{ c.relation }}</small></span>
        <button type="button" class="person-info" @click.prevent="openProfile(c.name)">ⓘ</button>
      </label>
    </div>
    </template>
    <p class="form-note" role="status">{{ tr(eventError(detailDraft)) }}</p>
    </template>
    <p v-if="saving.state.field" id="event-field-error" class="input-field-help" data-state="error" role="alert">{{ tr({ title: '제목', end: '종료 시간', recurrence: '반복' }[saving.state.field]) }}: {{ tr(saving.state.fieldMessage) }}</p>
    <ConflictCompare v-if="conflict && !lost" :rows="compareRows" :busy="saving.state.status === 'saving'" @keep-mine="keepMine" @use-latest="useLatest" />
    <p v-if="lost || splitNotice || maybeSplit" ref="splitNote" tabindex="-1" class="input-field-help" data-state="error" role="alert">{{ lost || splitNotice || maybeSplit }}</p>
    <SaveStatus ref="saveNote" :state="saving.state" :mode="eventMode" @retry="retryAction?.()" />
    <template v-if="eventMode === 'server' && active">
      <button type="button" class="button-secondary" style="display: flex; margin-top: var(--space-lg)" :aria-busy="recordStart.state.status === 'saving' ? 'true' : undefined" @click="startRecord">{{ recordStart.state.status === 'saving' ? tr('기록을 시작하는 중') : tr('이 일정 기록 시작') }}</button>
      <p v-if="recordRunning" role="status">{{ tr('진행 중인 기록이 있어 새로 시작하지 않았어요.') }} <RouterLink class="inline-link" to="/planner/daily">{{ tr('플래너에서 먼저 끝내기') }}</RouterLink></p>
      <p v-if="recordStart.state.status === 'failed'" class="input-field-help" data-state="error" role="status">{{ tr(recordStart.state.error?.message ?? '') }}</p>
      <LinkedRecords kind="schedule" :id="String(active.id)" />
    </template>
    <p v-if="removeMessage" ref="removeNote" class="input-field-help" data-state="error" role="status">{{ tr(removeMessage) }}</p>

    <template #footer>
      <template v-if="scope === 'this'">
        <TbButton variant="secondary" :disabled="locked" @click="closeDetail">{{ tr('취소') }}</TbButton>
        <TbButton variant="secondary" :disabled="!!lost || locked" :disabled-reason="lost" :loading="pressed === 'skip'" @click="skipOccurrence">{{ tr('이 회차 건너뛰기') }}</TbButton>
        <TbButton v-if="currentOverride" variant="secondary" :disabled="!!lost || locked" :disabled-reason="lost" :loading="pressed === 'revert'" @click="revertOccurrence">{{ tr('변경 되돌리기') }}</TbButton>
        <TbButton variant="primary" :disabled="!!occurrenceError || !!conflict || !!lost || locked" :disabled-reason="lost" :loading="pressed === 'save'" @click="saveOccurrence">{{ pressed === 'save' ? tr('저장하는 중') : tr('저장하기') }}</TbButton>
      </template>
      <template v-else>
        <TbButton v-if="scope === 'all'" variant="destructive" class="event-remove" style="margin-right: auto" :disabled="locked" :loading="removing.state.status === 'saving'" @click="removeActive">{{ removing.state.status === 'saving' ? tr('삭제하는 중') : isRepeating(active) ? tr('반복 전체 삭제하기') : tr('삭제하기') }}</TbButton>
        <TbButton variant="secondary" :disabled="locked" @click="closeDetail">{{ tr('취소') }}</TbButton>
        <TbButton variant="primary" :disabled="!!eventError(detailDraft) || !!conflict || !!lost || locked" :disabled-reason="lost" :loading="pressed === 'save'" @click="saveDetail">{{ pressed === 'save' ? tr('저장하는 중') : tr('저장하기') }}</TbButton>
      </template>
    </template>
  </TbModal>
</template>
