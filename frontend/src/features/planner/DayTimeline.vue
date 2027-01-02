<script setup>
// 하루 타임라인: 계획(점선)과 실제(채움)를 같은 눈금에 두 줄로 그리고, 보조기술에는 시작 시각 순 목록으로 준다(COMPONENT_SPECIFICATION 10-1, DESIGN.md 4장 Plan and Actual).
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { dayBoundary } from '../records/dayBoundary.mjs'
import { wallClock } from '../quickInput/parseQuickInput.mjs'
import { recordingSeconds } from '../recording/recordingClient.mjs'
import { formatMinutes, gapText } from '../stats/statsClient.mjs'
import { categoryColor, categoryText } from '../../store/categories.js'
import { tr } from '../../store/locale'
import { events as allEvents, eventStore, openPostComposer } from '../../store/appState'
import { occurrenceLink } from '../../utils/recurrence.mjs'
import { session } from '../auth/session.js'
import { apiRequest } from '../auth/apiRequest.js'
import TbButton from '../../design-system/components/TbButton.vue'
import TbIconButton from '../../design-system/components/TbIconButton.vue'
import TbToast from '../../design-system/components/TbToast.vue'
import { tbConfirm } from '../../design-system/components/tbConfirm.js'
import PlanSheet from './PlanSheet.vue'
import { createTimelineSaver } from './timelineSave.mjs'
import { useTimelineGestures } from './timelineGestures.mjs'
import { cellSeed, dragHandles, fromMinutes, isRecurring, newPlanSeed, toMinutes } from './timelineEdit.mjs'

const props = defineProps({
  date: { type: String, required: true },
  blocks: { type: Array, default: () => [] },
  events: { type: Array, default: () => [] },
  records: { type: Array, default: () => [] },
  // 진행 중 기록과 그 블록의 끝(밀리초). 화면이 dayData의 recordingOn으로 구해 넘긴다
  recording: { type: Object, default: null },
  nowMs: { type: Number, default: 0 },
  // 그 날짜 0시부터의 분. 지금이 그 날짜가 아니면 null(지금선 없음)
  nowMinutes: { type: Number, default: null },
  filter: { type: String, default: 'all', validator: (v) => ['all', 'plan', 'actual'].includes(v) },
  fullDay: { type: Boolean, default: false },
  // 실제 기록을 아직 못 읽었으면 비어 있다고 말하지 않는다(서버 사실만 보인다)
  loading: { type: Boolean, default: false },
  // 일정과 거기서 시작한 기록의 차이(dayData의 planGaps). 모르는 것이 있으면 화면이 비워 넘긴다
  gaps: { type: Array, default: () => [] },
  // 계획 블록을 저장한 뒤의 다시 읽기(성패를 돌려준다)와 저장 응답 행 반영(dayData)
  reloadBlocks: { type: Function, default: async () => true },
  applyBlock: { type: Function, default: () => {} },
  // 셸의 기록 되돌리기 토스트가 같은 자리에 떠 있는 동안 이 토스트를 숨긴다
  toastBlocked: { type: Boolean, default: false },
})
// 이 화면에서 누른 기록 블록. 주소가 그대로여도(같은 블록을 다시 누름) 플래너 일간이 상세로 옮긴다
const emit = defineEmits(['open-record'])

const startHour = computed(() => dayBoundary.state.startHour)
// 자리는 계정 시간대의 벽시계로 잡는다(값은 UTC 필드로 읽는다). 서머타임이 없는 눈금이라 시각 글자와 어긋나지 않는다
const wall = (date, time) => Date.parse(date + 'T' + time + ':00Z')
// 24시간 보기(UF-94)는 그 하루 전체를, 기본 보기는 08~23시를 그린다
const range = computed(() => {
  const midnight = wall(props.date, '00:00')
  const [from, to] = props.fullDay ? [startHour.value, startHour.value + 24] : [8, 23]
  return { start: midnight + from * 3600000, end: midnight + to * 3600000 }
})
const hourLabels = computed(() => (props.fullDay
  ? Array.from({ length: 24 }, (_, i) => String((startHour.value + i) % 24).padStart(2, '0'))
  : Array.from({ length: 15 }, (_, i) => String(8 + i).padStart(2, '0'))))
const hhmm = (ms) => new Date(ms).toISOString().slice(11, 16)
const showPlan = computed(() => props.filter !== 'actual')
const showActual = computed(() => props.filter !== 'plan')

// 보이는 범위 안 항목만, 시작 시각 순. 위치는 범위에 대한 비율(사용자 정의 속성)로만 준다.
// 범위 밖이라 그리지 않은 항목 수(outside)도 센다. 빈 문구가 "없어요"라고 거짓말하지 않게 한다(최종 리뷰 C I1)
const view = computed(() => {
  const { start: begin, end } = range.value
  const rows = []
  let outside = 0
  const recordLink = (id) => ({ path: '/planner/daily', query: { date: props.date, recording: id } })
  const gapOf = new Map(props.gaps.map((gap) => ['r:' + gap.lastRecordId, gapText(gap.minutes, tr)]))
  const add = (key, kind, from, to, title, label, { extra = '', demo = false, link, record, category = '', busy = false } = {}) => {
    const s = Math.max(begin, from), f = Math.min(end, to)
    // 0분 기록(시작 = 끝)은 범위 안이면 최소 높이로 그린다. 하루 시작에 꼭 맞춰 끝난 앞날 기록은 0분이 아니므로 빠진다
    if (!(f > s || (to === from && from >= begin && from < end))) { outside += 1; return }
    let said = gapOf.has(key) ? label + ', ' + gapOf.get(key) : label
    const cat = category ? categoryText(category) : ''
    if (cat) said = tr('{label}, 분류 {category}', { label: said, category: cat })
    if (busy) said += ', ' + tr('저장 중')
    // 계획의 높이는 실제 비율이고, 실제·기록 중은 짧아도 보이게 최소 2%를 둔다
    const planned = kind === 'plan' || kind === 'block', ratio = ((f - s) / (end - begin)) * 100
    const style = { '--tl-start': ((s - begin) / (end - begin)) * 100 + '%', '--tl-span': (planned ? ratio : Math.max(2, ratio)) + '%' }
    if (cat) style['--tl-cat'] = categoryColor(category)
    rows.push({ key, kind, from, length: to - from, title, label: tr('{label}, 열기', { label: said }), extra, demo, link, record, cat, busy, style })
  }
  if (showPlan.value) {
    // 로그아웃 시연 기본 일정(origin 'demo')은 "예시"로 표시한다(P7)
    for (const row of props.events) { const key = 'e:' + row.occurrenceKey, e = pendingOn(key, row), from = wall(e.startDate, e.startTime), to = wall(e.endDate, e.endTime), demo = e.origin === 'demo'; add(key, 'plan', from, to, e.title, tr(demo ? '계획(예시): {from}–{to} {title}' : '계획: {from}–{to} {title}', { from: e.startTime, to: e.endTime, title: e.title }), { demo, category: e.category, busy: e.busy }) }
    for (const row of props.blocks) {
      const key = 'b:' + row.id, b = pendingOn(key, row)
      add(key, 'block', wall(b.date, b.startTime), wall(b.date, b.endTime), b.title, tr('계획 블록: {from}–{to} {title}', { from: b.startTime, to: b.endTime, title: b.title }), { category: b.category, busy: b.busy })
    }
  }
  if (showActual.value) {
    for (const r of props.records) {
      const zone = dayBoundary.state.timeZone
      const from = wallClock(Date.parse(r.startedAt), zone), to = wallClock(Date.parse(r.endedAt), zone), length = formatMinutes(Math.floor(recordingSeconds(r) / 60), tr)
      // 시계를 되돌리는 시간의 기록은 벽시계 끝이 시작보다 이를 수 있어 자리는 시작에서 멈춘다
      add('r:' + r.id, 'actual', from, Math.max(from, to), r.title, tr('실제: {from}–{to} {title}, {length}', { from: hhmm(from), to: hhmm(to), title: r.title, length }), { extra: length, link: recordLink(r.id), record: r.id })
    }
    const live = props.recording
    // 끝낸 기록과 키가 같아 종료하면 같은 항목이 실제 블록으로 바뀐다. 목록이 먼저 끝낸 기록을 받았으면 그쪽만 그린다
    if (live && !props.records.some((r) => r.id === live.id)) {
      const zone = dayBoundary.state.timeZone, from = wallClock(Date.parse(live.startedAt), zone)
      const time = formatMinutes(Math.floor(recordingSeconds(live, props.nowMs) / 60), tr)
      add('r:' + live.id, 'recording', from, Math.max(from, wallClock(props.nowMs, zone)), live.title, tr(live.state === 'PAUSED' ? '일시정지: {title}, {time} 경과' : '기록 중: {title}, {time} 경과', { title: live.title, time }), { link: recordLink(live.id), record: live.id })
    }
  }
  rows.sort((a, b) => a.from - b.from)
  // 겹치는 계획은 짧은 것이 위다. 목록(<ol>) 순서는 그대로 두고 쌓는 순위만 준다(1~99, 지금선 아래)
  rows.filter((row) => row.kind === 'plan' || row.kind === 'block').sort((a, b) => b.length - a.length)
    .forEach((row, index) => { row.style['--tl-z'] = Math.min(99, index + 1) })
  return { items: rows, outside }
})
const items = computed(() => view.value.items)
// 차이는 블록 높이와 상관없이 읽히게 상자 아래에 한 줄씩 둔다. 같은 말을 읽어 줄 블록이 그려져 있을 때만 화면 읽기에서 숨긴다
const gapLines = computed(() => (showActual.value ? props.gaps : []).map((gap) => ({ key: gap.key, text: gap.title + ': ' + gapText(gap.minutes, tr), read: items.value.some((item) => item.record === gap.lastRecordId) })))
/** 새 탭·새 창으로 여는 누름은 이 화면의 일이 아니다 */
function openRecord(event, id) {
  if (id && !event.button && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) emit('open-record', id)
}
// 그린 항목이 없을 때의 문구. 범위 밖에 있으면 그 수를, 필터가 한 종류만 보이면 그 종류만 없다고 말한다
const emptyText = computed(() => {
  if (view.value.outside) return tr('보이는 시간 밖에 {n}개가 있어요', { n: view.value.outside })
  if (props.filter === 'plan') return tr('이 날짜에 계획한 일이 없어요')
  if (props.filter === 'actual') return tr('이 날짜에 실제 기록이 없어요')
  return tr('이 날짜에 계획한 일과 실제 기록이 없어요')
})
// 계획 시트와 저장(DEC-376·377·379). 저장 중인 것은 원본(일정 ID·블록 ID)마다 하나이고 새 자리에 잠가 둔다
const root = ref(null)
const saving = reactive(new Map())
const openKey = ref(''), held = ref(null), sheetError = ref(null), notice = ref(null), toast = ref(null)
function pendingOn(rowKey, row) {
  const entry = [...saving.values()].find((value) => value.key === rowKey)
  // 계획 블록의 날짜 칸은 date다
  return entry ? { ...row, ...entry.next, date: entry.next.startDate ?? row.date, busy: true } : row
}
const editable = (p) => !!dragHandles({ demo: p.demo, startDate: p.startDate, endDate: p.endDate, start: toMinutes(p.startDate, p.startDate, p.startTime), end: toMinutes(p.startDate, p.endDate, p.endTime) }, { from: 0, to: 1440 })
const plans = computed(() => {
  const list = [
    ...props.events.map((e) => {
      const id = e.sourceId ?? e.id, recurring = isRecurring(e), key = 'e:' + e.occurrenceKey
      return { key, kind: 'event', lock: 'e:' + id, id: recurring ? key : 'e:' + id, target: { kind: 'event', id, date: e.startDate }, title: e.title, category: e.category, demo: e.origin === 'demo', recurring, startDate: e.startDate, endDate: e.endDate, startTime: e.startTime, endTime: e.endTime, link: occurrenceLink(e) }
    }),
    ...props.blocks.map((b) => ({ key: 'b:' + b.id, kind: 'block', lock: 'b:' + b.id, id: 'b:' + b.id, target: { kind: 'block', id: b.id, date: b.date }, title: b.title, category: b.category, demo: false, recurring: false, startDate: b.date, endDate: b.date, startTime: b.startTime, endTime: b.endTime })),
  ]
  return new Map(list.map((p) => [p.key, { ...p, editable: editable(p), from: wall(p.startDate, p.startTime), to: wall(p.endDate, p.endTime) }]))
})
// 다른 곳에서 날짜가 바뀌거나 지워져도 시트는 열 때의 내용을 잃지 않는다
const plan = computed(() => plans.value.get(openKey.value) ?? [...plans.value.values()].find((p) => p.id === held.value?.id) ?? held.value)
watch(plan, (value) => { if (value) held.value = value })
const overlapping = computed(() => (plan.value ? [...plans.value.values()].filter((p) => p.id !== plan.value.id && p.from < plan.value.to && p.to > plan.value.from).map((p) => ({ key: p.key, text: p.startTime + '–' + p.endTime + ' ' + p.title })) : []))
const locked = computed(() => !!plan.value && (saving.has(plan.value.lock) || (plan.value.kind === 'event' && eventStore.isPending({ id: plan.value.target.id }))))
function openPlan(key) {
  const next = plans.value.get(key)
  if (!next || saving.has(next.lock)) return
  held.value = next; openKey.value = key; sheetError.value = null
}
const closeSheet = () => { openKey.value = ''; sheetError.value = null }
const findEvent = (id) => allEvents.value.find((event) => String(event.id) === String(id))
const saver = createTimelineSaver({
  userId: () => session.userId,
  findEvent,
  updateEvent: (record, patch) => eventStore.update(record, patch),
  reloadEvents: async () => { await eventStore.reload(); return !eventStore.state.error },
  findBlock: (id) => props.blocks.find((block) => block.id === id)?.item,
  putBlock: (body) => apiRequest('/api/planner/items/' + encodeURIComponent(body.id), { method: 'PUT', body: JSON.stringify(body) }),
  applyBlock: (row) => props.applyBlock(row),
  reloadBlocks: async () => { const ok = await props.reloadBlocks(); await nextTick(); return ok },
  confirm: () => tbConfirm({ title: tr('참석자가 있는 일정이에요. 시간을 바꿀까요?'), confirmLabel: tr('바꾸기') }),
  nowWall: () => new Date(wallClock(Date.now(), dayBoundary.state.timeZone)).toISOString().slice(0, 16),
})
const FAILURE = { conflict: '다른 곳에서 먼저 바뀌었어요. 최신 내용을 보여요.', unread: '최신 내용을 불러오지 못했어요', gone: '이미 지워졌어요', missing: '이 날짜에 없어요', unconfirmed: '저장됐는지 확인하지 못했어요' }
const keyOf = (id) => [...plans.value.values()].find((p) => p.id === id)?.key
/** 저장(또는 되돌리기) 한 번. 결과를 토스트·시트·타임라인 위 안내 가운데 한 곳에 보인다. */
async function keep(target, next, job) {
  const { lock, key, title, startTime, endTime } = target, owner = session.userId, date = props.date
  if (saving.has(lock)) return
  saving.set(lock, { key, next }); sheetError.value = null; notice.value = null
  // 같은 항목의 앞 되돌리기는 이 저장이 끝나기 전에 쓸 수 없다
  if (toast.value?.lock === lock) toast.value = null
  let result
  try { result = await job() } finally { saving.delete(lock) }
  if (session.userId !== owner) return
  if (result.status === 'saved') {
    const closedSheet = openKey.value === key
    if (closedSheet) closeSheet()
    const day = next.startDate ?? target.startDate
    const message = owner ? tr('{title}: {date} {from}–{to}로 바꿨어요', { title, date: day, from: next.startTime, to: next.endTime }) : tr('이 브라우저에 저장했어요')
    // 날짜를 옮긴 저장(끌기)은 되돌릴 때 날짜도 돌린다
    const back = { ...(next.startDate && { startDate: target.startDate, endDate: target.endDate }), startTime, endTime }
    const moved = { ...target, startDate: day, endDate: next.endDate ?? target.endDate, startTime: next.startTime, endTime: next.endTime }
    // 일정의 키에는 날짜가 있어, 되돌릴 때의 키는 그때 찾는다
    toast.value = { lock, message, undo: result.undo && (() => keep({ ...moved, key: keyOf(target.id) ?? key }, back, result.undo)) }
    // 날짜를 옮겨 보고 있으면 포커스를 건드리지 않는다
    if (props.date !== date || openKey.value) return
    await nextTick()
    // 그사이 다른 곳에 치고 있으면 포커스를 가져오지 않는다. 이 저장이 시트를 닫았거나 body·타임라인 안일 때만 옮긴다
    const at = document.activeElement
    if (!closedSheet && at && at !== document.body && !(root.value?.contains(at) && !at.closest?.('.tb-toast'))) return
    // 날짜가 바뀌면 일정의 키도 바뀌므로 원본 ID로 지금 키를 찾는다
    const shown = keyOf(target.id) ?? key
    ;(root.value?.querySelector(`[data-key="${shown}"]`) ?? scroller.value)?.focus()
    return
  }
  const said = result.status === 'invalid' ? result.message : FAILURE[result.status]
  if (!said) return
  let text = tr(said)
  if (result.current) text += ' ' + tr('지금 저장된 시각은 {from}–{to}예요', result.current)
  // 계획 블록을 다시 읽는 버튼은 화면의 오류 상자가 맡는다
  const shown = { text, reload: target.kind === 'event' && (result.status === 'unread' || result.reloaded === false) }
  if (openKey.value === key && props.date === date) sheetError.value = shown
  else notice.value = { ...shown, text: title + ' (' + target.startDate + '): ' + text }
}
function savePlan(next) {
  const target = plan.value
  // 다른 날짜로 옮겨진 일정은 이 날짜에서 보고 정한 시각으로 덮지 않는다. 지워진 것과 계획 블록은 저장 함수가 가른다
  if (target.kind === 'event' && !keyOf(target.id) && findEvent(target.target.id)) { sheetError.value = { text: tr(FAILURE.missing) }; return }
  return keep(target, next, () => saver.save(target.target, next))
}
// 끌기(DEC-376). 좌표는 화면 날짜 0시부터의 분이다
const viewRange = () => ({ from: viewStartMin.value, to: viewStartMin.value + viewSpanMin.value })
const minutes = (date, time) => toMinutes(props.date, date, time)
function dragInfo(key) {
  const p = plans.value.get(key)
  if (!p) return null
  const start = minutes(p.startDate, p.startTime), end = minutes(p.endDate, p.endTime)
  const pending = saving.has(p.lock) || (p.kind === 'event' && eventStore.isPending({ id: p.target.id }))
  const handles = dragHandles({ demo: p.demo, startDate: p.startDate, endDate: p.endDate, start, end, pending, loading: props.loading }, viewRange())
  // 반복 일정의 회차는 자기 날짜를 벗어나지 않는다
  return { plan: p, start, end, handles, onlyDay: p.recurring ? Math.floor(start / 1440) : undefined }
}
function drop(held, span) {
  const info = dragInfo(held.key)
  // 끄는 동안 다른 곳의 변경을 읽어 왔으면 그 값을 두고 저장하지 않는다
  if (!info?.handles || info.plan.startDate !== held.startDate || info.plan.startTime !== held.startTime || info.plan.endTime !== held.endTime) return
  const from = fromMinutes(props.date, span.start), to = fromMinutes(props.date, span.end)
  const next = info.plan.recurring ? { startTime: from.time, endTime: to.time } : { startDate: from.date, startTime: from.time, endDate: to.date, endTime: to.time }
  return keep(info.plan, next, () => saver.save(info.plan.target, next))
}
const body = ref(null)
const scroller = ref(null)
const { preview, grab, hold, contextmenu, abandon, ignores } = useTimelineGestures({ scroller, body, range: viewRange, find: dragInfo, drop, zoomBy })
watch(() => [props.date, props.loading, props.fullDay, session.userId], abandon)
/** 블록마다 끌 수 있는 것. 손잡이는 보이는 높이가 24px 이상일 때만 둔다 */
const handles = computed(() => new Map(items.value.flatMap((item) => {
  const info = dragInfo(item.key)
  if (!info?.handles) return []
  const { from, to } = viewRange(), tall = ((Math.min(info.end, to) - Math.max(info.start, from)) / 60) * zoom.value >= 24
  return [[item.key, { move: info.handles.move, start: tall && info.handles.start, end: tall && info.handles.end }]]
})))
/** 끄는 블록은 새 자리에 그린다. 목록 순서는 그대로라 끄는 요소가 옮겨지지 않는다 */
function styleOf(item) {
  const at = preview.value
  if (at?.key !== item.key) return item.style
  const { from, to } = viewRange(), start = Math.max(at.start, from)
  return { ...item.style, '--tl-start': ((start - from) / (to - from)) * 100 + '%', '--tl-span': ((Math.min(at.end, to) - start) / (to - from)) * 100 + '%', '--tl-z': 100 }
}
const previewText = computed(() => preview.value && fromMinutes(props.date, preview.value.start).time + '–' + fromMinutes(props.date, preview.value.end).time)
function press(event, item) {
  if (ignores()) return
  if (item.link) openRecord(event, item.record)
  else openPlan(item.key)
}
function undo() {
  const run = toast.value?.undo
  toast.value = null
  return run?.()
}
async function reloadPlans() {
  await eventStore.reload()
  if (eventStore.state.error) return
  notice.value = sheetError.value = null
  await nextTick()
  // 타임라인 위 안내의 누른 버튼이 사라졌으면 타임라인으로 옮긴다. 시트의 포커스는 시트가 맡는다
  if (!openKey.value && (!document.activeElement || document.activeElement === document.body)) scroller.value?.focus()
}
// 날짜를 옮기면 앞 날짜의 시트·안내를 닫는다
watch(() => props.date, () => { closeSheet(); notice.value = null })
// 계정이 바뀌면 앞 계정의 시트·안내·되돌리기 값을 버린다
watch(() => session.userId, () => { openKey.value = ''; held.value = sheetError.value = notice.value = toast.value = null; saving.clear() })

const KIND_CLASS = { plan: 'tl-item tl-plan', block: 'tl-item tl-plan tl-plan-block', actual: 'tl-item tl-actual', recording: 'tl-item tl-recording' }

// 방금 시작한 기록만 한 번 자라고, 지금선은 시작 직후와 화면에 돌아왔을 때만 두 번 뛴다(DESIGN.md 시그니처 모션, WCAG 2.2.2)
const growing = ref(false)
const pulse = ref(0)
let seen = null
watch(() => [props.recording?.id, props.recording?.state], ([id, state]) => {
  const fresh = !!id && id !== seen
  if (fresh) seen = id
  growing.value = fresh && Math.abs(Date.now() - Date.parse(props.recording.startedAt)) <= 2000 && items.value.some((item) => item.kind === 'recording')
  if (state !== 'RUNNING') pulse.value = 0
  else if (fresh) pulse.value += 1
}, { immediate: true })
const pulseOnReturn = () => { if (document.visibilityState === 'visible' && props.recording?.state === 'RUNNING') pulse.value += 1 }
onMounted(() => document.addEventListener('visibilitychange', pulseOnReturn))
onBeforeUnmount(() => document.removeEventListener('visibilitychange', pulseOnReturn))

// 지금선: 보이는 범위 안일 때만. 시각 글자는 화면 머리의 지금 시각과 같다(지금선은 aria-hidden)
const viewStartMin = computed(() => (props.fullDay ? startHour.value * 60 : 8 * 60))
const viewSpanMin = computed(() => (props.fullDay ? 24 * 60 : 15 * 60))
const now = computed(() => {
  if (props.nowMinutes === null) return null
  const at = (props.nowMinutes - viewStartMin.value) / viewSpanMin.value
  if (at < 0 || at > 1) return null
  const m = props.nowMinutes % 1440
  return { style: { '--tl-now': at * 100 + '%' }, text: String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'), at }
})

// 확대(DEC-378): 한 시간의 높이. 개인 내용이 없어 이 기기에만 남긴다
const ZOOMS = [48, 64, 96], ZOOM_KEY = 'timebar.planner.timelineZoom.v1'
const zoom = ref((() => { try { const saved = Number(localStorage.getItem(ZOOM_KEY)); return ZOOMS.includes(saved) ? saved : 64 } catch { return 64 } })())
/** clientY(없으면 상자 가운데)의 시각이 같은 자리에 남게 한 단계 바꾼다 */
async function zoomBy(step, clientY) {
  const next = ZOOMS[ZOOMS.indexOf(zoom.value) + step], el = scroller.value
  if (!next || !el) return
  const y = clientY === undefined ? el.clientHeight / 2 : clientY - el.getBoundingClientRect().top
  const top = (el.scrollTop + y) * next / zoom.value - y
  zoom.value = next
  try { localStorage.setItem(ZOOM_KEY, String(next)) } catch { /* 저장하지 못해도 이번 화면에는 적용된다 */ }
  await nextTick()
  el.scrollTop = top
}

// 타임라인에서 만드는 일정(DEC-378). stay는 저장 뒤 이 화면에 남으라는 표시다
const addAt = (seed) => openPostComposer('일정', '', { ...seed, stay: true })
/** 계획 줄의 빈 곳만 반응한다. 모두 보기의 오른쪽 절반은 실제 줄이다 */
function emptyPress(event) {
  if (ignores() || props.loading || !showPlan.value || event.target.closest?.('.tl-item')) return
  const rect = body.value.getBoundingClientRect()
  if (props.filter === 'all' && event.clientX - rect.left >= rect.width / 2) return
  const minute = viewStartMin.value + ((event.clientY - rect.top) / rect.height) * viewSpanMin.value
  addAt(cellSeed(props.date, Math.min(Math.max(minute, viewStartMin.value), viewStartMin.value + viewSpanMin.value - 15)))
}

// 처음 열 때와 날짜를 바꿀 때 지금선이 보이는 높이의 1/3 지점에 오게 안쪽을 스크롤한다(매분 옮기지 않는다)
async function scrollToNow() {
  await nextTick()
  const el = scroller.value
  if (!el || !now.value || el.scrollHeight <= el.clientHeight) return
  el.scrollTop = Math.max(0, now.value.at * el.scrollHeight - el.clientHeight / 3)
}
onMounted(scrollToNow)
watch(() => [props.date, props.fullDay], scrollToNow)
</script>

<template>
  <div ref="root" class="tl" :data-filter="filter" :data-full="fullDay ? 'true' : undefined" :data-zoom="zoom">
    <div class="tl-tools">
      <TbIconButton icon="minus" :label="tr('타임라인 축소')" :aria-disabled="zoom === ZOOMS[0] ? 'true' : undefined" @click="zoomBy(-1)" />
      <TbIconButton icon="plus" :label="tr('타임라인 확대')" :aria-disabled="zoom === ZOOMS[ZOOMS.length - 1] ? 'true' : undefined" @click="zoomBy(1)" />
      <TbButton variant="secondary" @click="addAt(newPlanSeed(date, nowMinutes))">{{ tr('계획 추가') }}</TbButton>
    </div>
    <!-- 레인 머리: 색이 아니라 글자로 두 줄을 가른다. 목록 항목마다 "계획:"·"실제:"로 읽히므로 화면 읽기에서는 숨긴다 -->
    <div class="tl-heads" aria-hidden="true">
      <span v-if="showPlan" class="tl-head"><i class="tl-key tl-key-plan"></i>{{ tr('계획') }}</span>
      <span v-if="showActual" class="tl-head"><i class="tl-key tl-key-actual"></i>{{ tr('실제') }}</span>
    </div>
    <div v-if="notice" class="tl-notice" role="alert"><span>{{ notice.text }}</span><TbButton v-if="notice.reload" variant="ghost" size="dense" @click="reloadPlans">{{ tr('다시 불러오기') }}</TbButton></div>
    <div ref="scroller" class="tl-scroll" role="region" tabindex="0" :aria-label="tr('타임라인')">
      <div class="tl-inner">
        <div class="tl-hours" aria-hidden="true"><small v-for="h in hourLabels" :key="h" class="tl-hour">{{ h }}:00</small></div>
        <div ref="body" class="tl-body" @click="emptyPress">
          <ol class="tl-items" :aria-label="tr('시작 시각 순 계획과 실제 기록')">
            <li v-for="item in items" :key="item.key" :class="KIND_CLASS[item.kind]" :style="styleOf(item)" :data-dragging="preview?.key === item.key ? '' : undefined" :data-grow="item.kind === 'recording' && growing ? '' : undefined" :data-cat="item.cat ? '' : undefined" @animationend="growing = false">
              <component :is="item.link ? 'RouterLink' : 'button'" class="tl-box tl-link" :class="{ 'tl-open': !item.link }" :type="item.link ? undefined : 'button'" :to="item.link" :aria-current="undefined" :data-key="item.link ? undefined : item.key" :aria-disabled="item.busy ? 'true' : undefined" :data-drag="handles.get(item.key)?.move ? '' : undefined" @click="press($event, item)" @pointerdown="grab($event, item.key, 'move')" @touchstart="hold($event, item.key)" @contextmenu="contextmenu">
                <span class="sr-only">{{ item.label }}</span>
                <span class="tl-text" aria-hidden="true"><small v-if="item.kind === 'block'" class="tl-tag">{{ tr('블록') }}</small><b v-if="preview?.key === item.key" class="tl-preview">{{ previewText }}</b><small v-if="item.kind === 'recording'" class="tl-tag">{{ recording.state === 'PAUSED' ? tr('일시정지') : tr('기록 중') }}</small><small v-if="item.demo" class="tl-tag">{{ tr('예시') }}</small><small v-if="item.busy" class="tl-tag">{{ tr('저장 중') }}</small><b>{{ item.title }}</b><small v-if="item.cat" class="tl-tag">{{ item.cat }}</small><small v-if="item.extra" class="tl-length">{{ item.extra }}</small></span>
                <!-- 손잡이는 포인터만의 길이다. 키보드·터치는 시트의 시각 입력을 쓴다 -->
                <span v-if="handles.get(item.key)?.start" class="tl-handle tl-handle-start" aria-hidden="true" @pointerdown="grab($event, item.key, 'start')"></span>
                <span v-if="handles.get(item.key)?.end" class="tl-handle tl-handle-end" aria-hidden="true" @pointerdown="grab($event, item.key, 'end')"></span>
              </component>
            </li>
          </ol>
          <p v-if="!items.length && !loading" class="tl-empty">{{ emptyText }}</p>
        </div>
        <!-- 키가 바뀌면 새 요소라 맥동이 처음부터 돈다 -->
        <div v-if="now" :key="pulse" class="tl-now" :data-pulse="pulse > 0 ? '' : undefined" aria-hidden="true" :style="now.style"><span class="tl-now-time">{{ now.text }}</span></div>
      </div>
    </div>
    <TbToast :open="!!toast && !toastBlocked && !openKey" :message="toast?.message ?? ''" :action="toast?.undo ? { label: tr('되돌리기') } : null" @action="undo" @close="toast = null" @lost-focus="scroller?.focus()" />
    <PlanSheet :open="!!openKey" :plan="plan" :others="overlapping" :locked="locked" :error="sheetError" :now-minutes="nowMinutes" @close="closeSheet" @save="savePlan" @open="openPlan" @reload="reloadPlans" />
    <ul v-if="gapLines.length" class="tl-gaps"><li v-for="line in gapLines" :key="line.key" :aria-hidden="line.read ? 'true' : undefined">{{ line.text }}</li></ul>
  </div>
</template>

<style>
/* 전역 .timeline·.grid·.plan·.block 규칙(styles.css)이 번지지 않게 tl- 이름만 쓴다. 한 시간 높이는 --tl-hour(48·64·96px) */
.tl { --tl-hour: calc(var(--sp-32) * 2); display: grid; gap: var(--sp-8); min-width: 0; }
.tl[data-zoom="48"] { --tl-hour: var(--sp-48); }
.tl[data-zoom="96"] { --tl-hour: calc(var(--sp-32) * 3); }
.tl-tools { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-8); min-width: 0; }
/* 끝 단계는 포커스를 잃지 않게 disabled 대신 aria-disabled다 */
.tl-tools [aria-disabled="true"] { color: var(--c-disabled-fg); cursor: not-allowed; }
.tl-heads { display: flex; gap: var(--sp-8); padding-left: var(--sp-48); color: var(--c-ink); font-size: var(--t-label-size); line-height: var(--t-label-line); font-weight: var(--t-body-strong-weight); }
.tl-head { display: inline-flex; flex: 1 1 0; align-items: center; gap: var(--sp-8); min-width: 0; }
.tl-key { flex: none; width: var(--sp-20); height: var(--sp-12); border-radius: var(--r-4); }
.tl-key-plan { border-width: 1.5px; border-style: dashed; border-color: var(--c-plan); background: var(--c-plan-fill); }
.tl-key-actual { background: var(--c-ink); }
/* 눈금이 상자보다 크면 안쪽 스크롤(DESIGN.md 8장 compact: 제한된 내부 스크롤). 상자 높이는 확대와 상관없이 같다 */
.tl-scroll { max-height: calc(var(--sp-32) * 15); overflow-y: auto; touch-action: pan-x pan-y; border-top: 1px solid var(--c-line); border-bottom: 1px solid var(--c-line); }
.tl-scroll:focus { outline: 2px solid var(--c-ink); outline-offset: var(--sp-2); }
.tl-scroll:focus:not(:focus-visible) { outline: none; }
[data-pointer="mouse"] .tl-scroll:focus { outline: none; }
[data-theme="contrast"] .tl-scroll:focus-visible { outline-width: calc(var(--sp-2) + 1px); }
/* 안쪽 z-index(계획 순위 1~99, 지금선 101, 기록 중 글자 102, 포커스 103)가 밖으로 번지지 않게 가둔다 */
.tl-inner { position: relative; display: flex; height: calc(var(--tl-hour) * 15); isolation: isolate; }
.tl[data-full="true"] .tl-inner { height: calc(var(--tl-hour) * 24); }
.tl-hours { flex: none; display: grid; grid-auto-rows: var(--tl-hour); width: var(--sp-48); padding-right: var(--sp-8); color: var(--c-muted); font-size: var(--t-caption-size); line-height: var(--t-caption-line); font-variant-numeric: tabular-nums; text-align: right; }
.tl-body {
  position: relative; flex: 1 1 auto; min-width: 0;
  border-left: 1px solid var(--c-line);
  background-image: repeating-linear-gradient(to bottom, var(--c-line) 0, var(--c-line) 1px, transparent 1px, transparent var(--tl-hour));
}
.tl-items { margin: 0; padding: 0; list-style: none; }
.tl-item {
  position: absolute; top: var(--tl-start); height: var(--tl-span); left: var(--sp-4); right: var(--sp-4);
  display: flex; min-height: var(--sp-4);
  border-radius: var(--r-4); overflow: hidden;
  font-size: var(--t-label-size); line-height: var(--t-label-line);
  transition: background-color var(--dur-state) var(--ease-standard), border-color var(--dur-state) var(--ease-standard), color var(--dur-state) var(--ease-standard);
}
/* 링크·버튼이 블록을 가득 채운다. 포커스 선은 잘리지 않게 안쪽에, 잉크 채움 위에서도 보이게 글자색으로 그린다 */
.tl-box { flex: 1 1 auto; min-width: 0; padding: var(--sp-2) var(--sp-8); color: inherit; text-decoration: none; }
.tl-item:focus-within { z-index: 103; }
.tl-open { position: relative; display: flex; flex-direction: column; align-items: flex-start; width: 100%; line-height: inherit; text-align: left; }
.tl-open[data-drag] { cursor: grab; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
.tl-item[data-dragging] .tl-open { cursor: grabbing; }
.tl-handle { position: absolute; left: 0; right: 0; height: var(--sp-8); cursor: ns-resize; }
.tl-handle-start { top: 0; }
.tl-handle-end { bottom: 0; }
.tl-preview { font-variant-numeric: tabular-nums; }
.tl-link:focus { outline: 2px solid currentColor; outline-offset: calc(var(--sp-2) * -1); border-radius: var(--r-4); }
.tl-link:focus:not(:focus-visible) { outline: none; }
[data-pointer="mouse"] .tl-link:focus { outline: none; }
[data-theme="contrast"] .tl-link:focus-visible { outline-width: calc(var(--sp-2) + 1px); outline-offset: calc(var(--sp-2) * -1 - 1px); }
@media (hover: hover) { .tl-link:hover b { text-decoration: underline; } }
/* 모두 보기: 계획은 왼쪽 줄, 실제는 오른쪽 줄. 하나만 보면 전체 폭 */
.tl[data-filter="all"] .tl-plan { right: calc(50% + var(--sp-2)); }
.tl[data-filter="all"] .tl-actual, .tl[data-filter="all"] .tl-recording { left: calc(50% + var(--sp-2)); }
/* 계획 = 점선 윤곽(DESIGN.md 2장 값 1.5px) + 옅은 채움, 글자 ink. 고대비는 2px */
.tl-plan { z-index: var(--tl-z); border-width: 1.5px; border-style: dashed; border-color: var(--c-plan); background: var(--c-plan-fill); color: var(--c-ink); }
[data-theme="contrast"] .tl-plan, [data-theme="contrast"] .tl-key-plan { border-width: var(--sp-2); }
/* 분류 막대(DEC-379). 이름은 블록 글자와 접근 이름에도 있다 */
.tl-plan[data-cat] { border-left: var(--sp-4) solid var(--tl-cat); }
/* 실제 = 실선 ink 채움 */
.tl-actual { border: 0; background: var(--c-ink); color: var(--c-on-ink); }
/* 기록 중 = 옅은 신호색 + 왼쪽 2px 선. 시작 직후에도 글자 한 줄이 보이고 아래 끝을 넘지 않는다. 멈추면 실제 블록 색으로 정착한다 */
.tl-recording {
  top: min(var(--tl-start), calc(100% - var(--t-label-line) - var(--sp-2) * 2)); min-height: calc(var(--t-label-line) + var(--sp-2) * 2);
  border-left: 2px solid var(--c-signal); background: var(--c-signal-tint); color: var(--c-ink);
}
/* 최소 높이 블록은 지금선 아래까지 내려간다. 글자만 선 위에 둬서 선이 글자를 긋지 않게 한다 */
.tl-recording .tl-text { position: relative; z-index: 102; background: var(--c-signal-tint); }
/* 좁은 폭의 최소 높이 블록은 한 줄만 보인다. 제목을 먼저 두고 "기록 중"을 다음 줄로 보낸다(막대가 상태를 알린다) */
@media (max-width: 599.98px) { .tl-recording .tl-text b { order: -1; } }
.tl-item[data-grow] { animation: tl-grow var(--dur-enter) var(--ease-standard); }
@keyframes tl-grow { from { clip-path: inset(0 0 100% 0); } to { clip-path: inset(0); } }
.tl-text { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 var(--sp-8); min-width: 0; overflow-wrap: anywhere; }
.tl-text b { font-weight: var(--t-body-strong-weight); }
.tl-tag, .tl-length { font-size: var(--t-caption-size); line-height: var(--t-caption-line); font-variant-numeric: tabular-nums; }
.tl-tag { color: var(--c-muted); }
/* 차이는 탓하지 않는 중립 글자다(DESIGN.md 1장 P6) */
.tl-gaps { display: grid; gap: var(--sp-4); margin: 0; padding: 0; list-style: none; color: var(--c-muted); font-size: var(--t-label-size); line-height: var(--t-label-line); overflow-wrap: anywhere; }
/* 저장 실패는 토스트가 아니라 타임라인 위에 남긴다 */
.tl-notice { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-4) var(--sp-8); color: var(--c-danger); font-size: var(--t-label-size); line-height: var(--t-label-line); overflow-wrap: anywhere; }
.tl-empty { position: absolute; top: var(--sp-8); left: var(--sp-12); right: var(--sp-12); margin: 0; color: var(--c-muted); font-size: var(--t-label-size); line-height: var(--t-label-line); }
/* 지금선 = 2px 신호색 + 원형 머리 + 시각. 실제 채움을 지날 때 구분되게 위아래 1px canvas 띠(모든 모드) */
.tl-now {
  position: absolute; top: var(--tl-now); left: var(--sp-48); right: 0; z-index: 101; height: var(--sp-2); margin-top: -1px;
  background: var(--c-signal); box-shadow: 0 -1px 0 var(--c-canvas), 0 1px 0 var(--c-canvas); pointer-events: none;
}
.tl-now::before { content: ""; position: absolute; left: calc(var(--sp-4) * -1); top: 50%; width: var(--sp-8); height: var(--sp-8); margin-top: calc(var(--sp-4) * -1); border-radius: var(--r-full); background: var(--c-signal); }
.tl-now[data-pulse]::before { animation: tl-pulse 2s var(--ease-standard) 2; }
@keyframes tl-pulse { 50% { opacity: .4; } }
.tl-now-time {
  position: absolute; right: calc(100% + var(--sp-4)); top: 50%; transform: translateY(-50%);
  padding: 0 var(--sp-2); background: var(--c-surface); color: var(--c-signal); white-space: nowrap;
  font-size: var(--t-caption-size); line-height: var(--t-caption-line); font-weight: var(--t-body-strong-weight); font-variant-numeric: tabular-nums;
}
[data-theme="contrast"] .tl-now-time { color: var(--c-ink); }
@media (min-width: 600px) {
  .tl-heads { padding-left: calc(var(--sp-48) + var(--sp-8)); }
  .tl-hours { width: calc(var(--sp-48) + var(--sp-8)); }
  .tl-now { left: calc(var(--sp-48) + var(--sp-8)); }
}
</style>
