<script setup>
import { tr } from '../../store/locale'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRoute, useRouter } from 'vue-router'
import { tasks, taskStore, eventStore } from '../../store/appState'
import { createSaveState } from '../../features/records/saveState.mjs'
import { mergeChecklist, sameChecklist } from '../../features/records/taskStore.mjs'
import { mayDiscard, opening, reportFailedDelete, reportFailedSave, takeFailedSave } from '../../features/records/failedSaves.mjs'
import { ownSignOut, session } from '../../features/auth/session.js'
import { taskFieldsChanged } from '../../features/records/taskRecords.mjs'
import { reveal } from '../../composables/reveal.js'
import { createLinkClient } from '../../features/records/recordLinks.mjs'
import { startRecordingFrom } from '../../features/recording/useRecording.js'
import { dayBoundary, followToday } from '../../features/records/dayBoundary.mjs'
import { uuid } from '../../utils/uuid.mjs'
import { isOfflineId } from '../../features/offline/outbox.mjs'

import ChecklistEditor from '../../components/ChecklistEditor.vue'
import ConflictCompare from '../../components/ConflictCompare.vue'
import EditPresence from '../../components/EditPresence.vue'
import LinkedRecords from '../../components/LinkedRecords.vue'
import { saveResult } from '../../features/records/resend.mjs'
import { useKeptDraft } from '../../features/records/useKeptDraft.mjs'
import KeptNotice from '../../components/KeptNotice.vue'
import SaveStatus from '../../components/SaveStatus.vue'
import StorageNote from '../../components/StorageNote.vue'
import TagMentionInput from '../../components/TagMentionInput.vue'
import TbButton from '../../design-system/components/TbButton.vue'
import TbPageHeader from '../../design-system/components/TbPageHeader.vue'
import TbStateView from '../../design-system/components/TbStateView.vue'
import { tbConfirm } from '../../design-system/components/tbConfirm.js'
import CategorySelect from '../../components/CategorySelect.vue'
import { categoryText } from '../../store/categories'

// id: 목록·상세 2열에서는 목록 화면이 경로 id를 넘긴다(T7). embedded면 머리(h1)·되돌아가기는 목록 화면이 그린다
const props = defineProps({ id: { type: String, default: undefined }, embedded: { type: Boolean, default: false } })
const route = useRoute()
const router = useRouter()
const taskMode = taskStore.mode
const currentId = computed(() => String(props.id ?? route.params.id))
const task = computed(() => tasks.value.find((t) => String(t.id) === currentId.value))
// 떠난 뒤 끝난 요청이 다른 화면을 옮기지 않게 한다
let alive = true
onBeforeUnmount(() => { alive = false })

const toDraft = (value, items) => ({ title: value.title, category: value.category, body: value.body ?? '', date: value.date ?? '', dueTime: value.dueTime ?? '', priority: value.priority ?? '보통', subtasks: items.map(item => ({ ...item })) })
const draft = ref({ title: '', category: '업무', body: '', date: '', dueTime: '', priority: '보통', subtasks: [] })
// 편집을 시작한 할 일과 그때의 서버 체크리스트. 저장은 이 version으로 보내 다른 곳의 변경을 모르고 덮어쓰지 않는다(UF-84)
const base = ref(null)
const baseline = ref([])
const checklist = ref({ status: 'idle', error: null })
const conflict = ref(null)
const saveNote = ref(null), removeNote = ref(null)
const saving = createSaveState({ fields: { title: ['제목'], date: ['마감'] } })
const removing = createSaveState()
const recordStart = createSaveState()
const recordRunning = ref(false)

// 앞 할 일 요청이 아직 진행 중이면 그 '저장하는 중'은 남겨 겹쳐 보내지 않게 하고, 끝나면 그 요청 쪽에서 지운다
const settle = (state) => { if (state.state.status !== 'saving') state.reset() }
// 요청이 끝났을 때 화면이 아직 그 할 일인지. 아니면 결과를 버리고 상태 문구도 지운다
const stillOn = (id, state) => {
  if (alive && currentId.value === id) return true
  if (state) state.reset()
  return false
}

// 할 일을 열 때마다 는다. 저장하는 중에 갔다 돌아오면 같은 할 일이어도 입력을 새로 채웠다
let visit = 0
// 저장이 다듬는 값(제목 앞뒤 빈칸, 마감일 없는 시각)은 고친 것으로 치지 않는다
const typed = () => taskFieldsChanged({ ...toDraft(base.value, []), title: base.value.title.trim() }, { ...draft.value, dueTime: draft.value.date ? draft.value.dueTime : '' }) || !sameChecklist(baseline.value, draft.value.subtasks)
/* 저장하지 않은 내용이 있으면 떠나기 전에 묻는다(IMP-076 (2)) */
let draftOwner = session.userId, signedOut = false, pressed = '', removed = false
// 삭제 요청과, 그 결과를 기다리며 붙잡아 둔 이동이 있는지. 붙잡은 이동이 있으면 지운 뒤 목록으로 보내 밀어내지 않는다
// shortcut: 붙잡은 이동을 같은 주소 누르기로 거두면 '찾을 수 없어요'가 남는다. 거기서 목록으로 갈 수 있어 따로 지켜보지 않는다
let removal = null, held = false
// 이 창의 로그아웃 단추로 바뀐 것인지는 계정이 바뀌는 순간에만 알 수 있다
watch(() => session.userId, () => { signedOut = ownSignOut.active }, { flush: 'sync' })
// 다른 계정이 됐으면 앞 계정의 입력이라 묻지 않는다. 로그인이 만료됐으면 입력이 아직 이 화면에 남아 있어 묻는다
const unsaved = () => !!base.value && !removed && !signedOut && (session.userId ? session.userId === draftOwner && !!task.value : true) && typed()
const sentAs = () => JSON.stringify([currentId.value, draft.value])
/** 적던 것을 버릴지 묻는다. 버리면 보관한 것도 지운다. */
async function drop(failed) {
  if (!(await mayDiscard(failed))) return false
  keptDraft.discard()
  return true
}
// 누른 그대로 저장하는 중이면 묻지 않는다. 실패하면 위쪽 알림이 입력을 들고 있다(DEC-177)
const mayLeave = async () => {
  if (!unsaved()) return true
  // 삭제하는 중이면 결과를 보고 정한다. 지워졌으면 묻지 않고 가려던 곳으로 보내고, 실패했으면 까닭을 붙여 묻는다
  let failed = ''
  if (removing.state.status === 'saving') {
    held = true
    await removal
    if (!unsaved()) return true
    failed = removeMessage.value
  }
  return (saving.state.status === 'saving' && sentAs() === pressed) || drop(failed)
}
onBeforeRouteLeave(mayLeave)
// 같은 화면에서 다른 할 일로 바뀐다
onBeforeRouteUpdate((to, from) => to.params.id === from.params.id || mayLeave())
const guardUnload = (event) => { if (unsaved()) { event.preventDefault(); event.returnValue = '' } }
onMounted(() => globalThis.window?.addEventListener('beforeunload', guardUnload))
onBeforeUnmount(() => globalThis.window?.removeEventListener('beforeunload', guardUnload))
const stamps = (items) => items.map(item => item.id + ' ' + item.version).sort().join()
async function begin(id) {
  const mine = ++visit
  conflict.value = null
  // 같은 화면에서 다른 할 일로 바뀌면 앞 할 일의 저장·삭제·기록 결과 문구를 남기지 않는다
  settle(saving)
  settle(removing)
  settle(recordStart)
  recordRunning.value = false
  if (id == null) return
  if (base.value?.id !== id) { base.value = { ...task.value }; baseline.value = []; draft.value = toDraft(task.value, []); draftOwner = session.userId; removed = false }
  checklist.value = { status: 'loading', error: null }
  const entry = taskMode.value === 'server' ? await taskStore.loadChecklist(task.value) : taskStore.checklist(task.value)
  // 읽는 사이 옮겼거나 다시 열었으면 늦은 답이 새로 채운 입력을 덮지 않게 한다
  const here = () => alive && visit === mine && task.value?.id === id
  if (!here()) return
  checklist.value = { status: entry.status, error: entry.error }
  if (entry.status !== 'ready') {
    // 알림을 다시 누르면 다시 열리게 한다. 남겨 둔 입력은 알림에 그대로 있다
    if (opening.value === 'task:' + id) opening.value = ''
    return
  }
  baseline.value = entry.items.map(item => ({ ...item }))
  draft.value.subtasks = entry.items.map(item => ({ ...item }))
  if (opening.value !== 'task:' + id) return
  // 읽는 사이 새로 적은 것이 있으면 먼저 묻는다
  if (typed() && !(await drop())) return
  if (here()) resume(takeFailedSave('task:' + id), entry.items)
}
/** 보관할 입력. 체크리스트를 읽기 전이면(ready가 거짓) 빈 목록을 내 입력으로 담지 않는다. */
function toKeep(input, ready = true) {
  const pick = (items) => (ready ? { subtasks: items.map(({ id, version, title, done, assigneeId = null }) => ({ id, version, title, done, assigneeId })) } : {})
  return { data: { ...input.draft, subtasks: undefined, ...pick(input.draft.subtasks) }, base: { ...input.base, subtasks: undefined, ...pick(input.baseline) } }
}
// 로그인이 만료되면 적던 내용을 보관했다가 같은 계정으로 다시 로그인하면 채운다(DEC-341~343)
const keptDraft = useKeptDraft('task', {
  id: () => currentId.value,
  path: () => '/tasks/' + encodeURIComponent(currentId.value),
  label: () => draft.value.title.trim() || tr('제목 없음'),
  read() {
    if (!base.value || !typed()) return null
    return toKeep({ base: base.value, draft: draft.value, baseline: baseline.value }, checklist.value.status === 'ready')
  },
  ready: () => taskStore.state.loaded && (!task.value || (base.value?.id === task.value.id && checklist.value.status === 'ready')),
  fill({ data, base: old }) {
    if (!task.value) return 'gone'
    const items = taskStore.checklist(task.value).items
    resume({ base: { ...task.value, ...old }, baseline: old.subtasks ?? items, draft: { ...data, subtasks: data.subtasks ?? items.map((item) => ({ ...item })) } }, items)
    return typed() || 'saved'
  },
  clear() {
    visit++
    base.value = conflict.value = null
    baseline.value = []
    draft.value = toDraft({ title: '', category: '' }, [])
  },
})
// 목록을 다시 불러와도 같은 할 일이면 입력 중인 내용을 지우지 않는다
watch(() => task.value?.id, begin, { immediate: true })
// 이미 이 할 일을 보고 있을 때 알림에서 열면 최신 체크리스트부터 다시 읽는다
watch(opening, async (key) => {
  if (!task.value || key !== 'task:' + task.value.id) return
  if (typed()) {
    // 체크리스트를 읽는 중이면 다 읽은 begin()이 묻는다. 여기서도 물으면 두 창이 겹쳐 '버리기'가 듣지 않는다
    if (checklist.value.status === 'loading' || !(await drop())) return
    draft.value = toDraft(base.value, baseline.value)
  }
  begin(task.value?.id)
})

// 알림에서 열었거나 로그인 전에 보관한 것이 있으면 그 입력으로 잇는다. 그사이 바뀌었으면 비교하고, 내 입력이 이미 들어 있으면 저장된 것이다
function resume(kept, items) {
  const latest = task.value
  base.value = kept.base
  baseline.value = kept.baseline
  draft.value = kept.draft
  // 대기열에 든 수정은 version이 아직 그대로다
  if (!latest.offline && latest.version === kept.base.version && stamps(items) === stamps(kept.baseline)) return void (kept.error && saving.run(() => Promise.reject(kept.error)).then(() => reveal(saveNote)))
  conflict.value = { latest: { ...latest }, checklist: items.map(item => ({ ...item })) }
  // 담당자는 비교 표에 없어 따로 본다
  const assignees = (list) => list.map(item => item.assigneeId ?? '').join()
  if (compareRows.value.every(row => row.label === '체크리스트' ? summary(draft.value.subtasks) === row.latest : row.mine === row.latest) && assignees(kept.draft.subtasks) === assignees(items)) useLatest()
}

// 지우지 못했다는 알림에서 열면 최신 내용을 다시 읽어 보인다. 지우려면 여기서 다시 확인한다
watch([opening, () => task.value?.id], async ([key, id]) => {
  if (!id || key !== 'remove:task:' + id || (typed() && !(await drop()))) return
  takeFailedSave(key)
  base.value = null
  begin(id)
}, { immediate: true })

const canSave = computed(() => checklist.value.status === 'ready' && !!draft.value.title.trim() && (draft.value.subtasks ?? []).every(item => item.title.trim()))
// 저장한 뒤 다시 고치면 "저장했어요"를 내린다. 저장 결과로 체크리스트 ID를 바꾸는 것은 고친 것으로 보지 않는다
let quiet = false
watch(draft, () => { if (quiet) { quiet = false; return } if (saving.state.status === 'saved') saving.reset() }, { deep: true })

async function save() {
  if (!task.value || !canSave.value || saving.state.status === 'saving') return
  const id = currentId.value, opened = visit, owner = session.userId
  const kept = { base: base.value, draft: draft.value, baseline: baseline.value }
  const send = () => taskStore.saveDetail(kept.base, kept.draft, kept.baseline).catch((error) => {
    // 일부만 저장됐으면 저장된 결과를 기준으로 삼아, 다시 시도할 때 남은 변경만 보낸다
    if (error.progress) {
      kept.base = { ...error.progress.task }
      kept.baseline = error.progress.baseline.map(item => ({ ...item }))
      kept.draft.subtasks = error.progress.subtasks.map(item => ({ ...item }))
    }
    throw error
  })
  // 체크리스트 추가에는 version이 없어 두 번 보내도 서버가 막지 않는다. 고친 체크리스트의 기준이 달라졌으면 다시 보내지 않고 비교하게 한다
  const untouched = () => sameChecklist(kept.baseline, kept.draft.subtasks)
  const moved = () => !untouched() && stamps(taskStore.checklist(kept.base).items) !== stamps(kept.baseline)
  const retry = async () => {
    if (untouched()) return send()
    const entry = await taskStore.loadChecklist(kept.base)
    // 보내기 전에 멈췄으므로 저장됐는지 모르는 실패(504)로 알리지 않게 종류만 넘긴다
    if (entry.status !== 'ready') throw { kind: entry.error?.kind ?? 'server' }
    if (moved()) throw { kind: 'changed' }
    return send()
  }
  pressed = sentAs()
  const finish = keptDraft.begin()
  const result = await saving.run(send)
  finish(result.ok ? 'saved' : saveResult(result.error))
  // 그사이 다른 할 일로 옮겼으면 앞 할 일의 결과를 새 할 일의 기준(version)·입력에 넣지 않는다(다음 저장이 앞 할 일을 덮지 않게)
  // 돌아와 저장 전 내용으로 다시 채운 입력도 같다. 새 기준을 붙이면 다음 저장이 방금 저장한 내용을 모르고 덮는다. 실패는 위쪽 알림이 맡는다
  if (!stillOn(id, saving) || visit !== opened) {
    saving.reset()
    if (!result.ok) reportFailedSave({ key: 'task:' + id, name: kept.base.title, owner, error: result.error, input: kept, store: taskStore, retry, moved, path: '/tasks/' + encodeURIComponent(id), keep: () => toKeep(kept), open: () => router.push('/tasks/' + id) })
    return
  }
  if (result.ok) {
    base.value = { ...result.value.task }
    baseline.value = result.value.baseline.map(item => ({ ...item }))
    quiet = true
    draft.value.subtasks = result.value.subtasks.map(item => ({ ...item }))
    return
  }
  const error = result.error
  if (error.progress) {
    base.value = kept.base
    baseline.value = kept.baseline
  }
  if (error.kind === 'conflict') {
    // 체크리스트만 충돌했으면 할 일은 목록에 있는 값이 최신이다
    const latest = error.latest ?? task.value ?? base.value
    conflict.value = { latest: { ...latest }, checklist: error.latestChecklist.map(item => ({ ...item })) }
  } else void reveal(saveNote)
}
const summary = (items) => (items ?? []).map(item => (item.done ? '완료 · ' : '') + item.title.trim()).join('\n')
const compareRows = computed(() => {
  if (!conflict.value) return []
  const latest = conflict.value.latest, mine = draft.value
  return [
    { label: '제목', mine: mine.title.trim(), latest: latest.title },
    { label: '카테고리', mine: mine.category, latest: latest.category },
    { label: '마감일', mine: mine.date, latest: latest.date },
    { label: '마감 시각', mine: mine.dueTime ?? '', latest: latest.dueTime ?? '' },
    { label: '우선순위', mine: mine.priority, latest: latest.priority },
    { label: '내용', mine: mine.body, latest: latest.body },
    { label: '체크리스트', mine: summary(merged()), latest: summary(conflict.value.checklist) },
  ]
})
// 내 내용으로 다시 저장: 최신 version과 최신 체크리스트를 기준으로 내 입력을 다시 보낸다(UT-126)
// 그사이 바뀐 체크리스트에 내가 고친 것만 얹는다. "내 내용"에 보이는 것과 다시 보내는 것이 같다
const merged = () => mergeChecklist(baseline.value, draft.value.subtasks ?? [], conflict.value.checklist)
function keepMine() {
  draft.value = { ...draft.value, subtasks: merged() }
  base.value = { ...conflict.value.latest }
  baseline.value = conflict.value.checklist
  conflict.value = null
  settle(removing)
  save()
}
function useLatest() {
  keptDraft.discard()
  const { latest, checklist: items } = conflict.value
  base.value = { ...latest }
  baseline.value = items.map(item => ({ ...item }))
  draft.value = toDraft(latest, items)
  conflict.value = null
  saving.reset()
  settle(removing)
}

// 완료 토글은 화면에 보이는 행의 version으로 보낸다. 409 뒤에는 그 행이 최신이라 다시 누르면 된다.
// 저장 기준은 그 version이 기준과 같았을 때만 따라 올린다. 못 본 변경이 있으면 옛 기준을 남겨 저장 때 비교하게 한다(UF-84)
async function toggleDone() {
  if (!task.value) return
  const id = currentId.value, sent = task.value.version
  const saved = await taskStore.toggle(task.value)
  if (saved && base.value && stillOn(id) && base.value.version === sent) base.value = { ...base.value, version: saved.version, status: saved.status, done: saved.done }
}
const removeMessage = computed(() => {
  const kind = removing.state.status === 'failed' || removing.state.status === 'conflict' ? removing.state.error?.kind : ''
  if (!kind) return ''
  if (removing.state.error.timeout) return removing.state.error.message
  if (kind === 'conflict') return '다른 곳에서 먼저 고쳐서 삭제하지 않았어요. 최신 내용을 확인한 뒤 다시 삭제해 주세요.'
  if (kind === 'unread') return '다른 곳에서 먼저 고쳐서 삭제하지 않았어요. 최신 내용을 불러오지 못했으니 다시 시도해 주세요.'
  if (kind === 'network') return '삭제하지 못했어요. 연결을 확인하고 다시 시도해 주세요.'
  return '삭제하지 못했어요. 잠시 뒤 다시 시도해 주세요.'
})
// 일정에 배치(UF-90)와 이 할 일에서 실제 기록 시작(UF-91). 로그인 상태에서만 쓴다
const links = createLinkClient()
const linkVersion = ref(0)
const slot = ref({ date: dayBoundary.today(), startTime: '09:00', endTime: '10:00' })
watch(() => task.value?.id, () => { slot.value = { date: task.value?.date || dayBoundary.today(), startTime: '09:00', endTime: '10:00' } }, { immediate: true })
followToday(() => (task.value?.date ? null : slot.value.date), (day) => { slot.value.date = day })
const slotError = computed(() => {
  const { date, startTime, endTime } = slot.value
  if (!date || !startTime || !endTime) return '날짜와 시작·종료 시간을 입력해 주세요.'
  return endTime <= startTime ? '종료 시간은 시작 시간보다 늦어야 해요.' : ''
})
const placing = createSaveState()
// 같은 배치를 다시 시도하면 같은 키를 보내 일정이 두 번 생기지 않게 한다. 날짜·시간을 바꾸면 새 배치다
let placeKey = null
watch(slot, () => { placeKey = null; if (placing.state.status !== 'saving') placing.reset() }, { deep: true })
async function place() {
  if (!task.value || slotError.value) return
  placeKey ??= uuid()
  const result = await placing.run(() => links.placeTask(task.value.id, slot.value, placeKey))
  if (!result.ok) return
  placeKey = null
  linkVersion.value++
  eventStore.reload()
}
async function startRecord() {
  if (!task.value) return
  recordRunning.value = false
  const id = currentId.value
  const result = await recordStart.run(() => startRecordingFrom(task.value.title, { kind: 'task', id: String(task.value.id) }))
  if (result.busy || !stillOn(id, recordStart) || !result.ok) return
  if (result.value.started) router.push('/planner/daily')
  else recordRunning.value = true
}

// 저장·완료 표시를 보내는 동안에는 지우지 않는다. 확인 창 뒤에서 version이 바뀌고, 내 변경을 다른 곳의 변경으로 알리게 된다
const sending = computed(() => saving.state.status === 'saving' || taskStore.isPending(task.value))
async function remove() {
  if (!task.value || sending.value || removing.state.status === 'saving') return
  // 확인 창을 연 때 화면에 보인 version만 지운다. 비교 화면이 있으면 거기 보인 것이고, 저장 기준(base)은 고를 때까지 올리지 않는다(UF-84)
  const id = currentId.value, seen = conflict.value?.latest.version ?? base.value?.version ?? task.value.version
  const ok = await tbConfirm({ tone: 'destructive', title: tr('‘{title}’ 할 일을 삭제할까요?', { title: task.value.title }), description: tr('하위 항목도 함께 사라져요.'), confirmLabel: tr('삭제') })
  if (!ok || !task.value || currentId.value !== id) return
  held = false
  const owner = session.userId, target = { ...task.value, version: seen }
  removal = removing.run(() => taskStore.remove(target))
  const result = await removal
  if (result.busy) return
  // 그사이 옮겼으면 이동·화면 문구 없이 두고 실패는 위쪽 알림이 맡는다. 아니면 지운 상세로 뒤로 가기가 돌아오지 않게 기록을 바꾼다
  if (!stillOn(id, removing)) {
    if (!result.ok) reportFailedDelete({ key: 'task:' + id, name: target.title, owner, error: result.error, base: target, store: taskStore, warning: tr('하위 항목도 함께 사라져요.'), open: () => router.push('/tasks/' + id) })
    return
  }
  if (result.ok || result.error?.kind === 'notFound') { removed = true; keptDraft.discard(); if (!held) router.replace('/tasks') }
  else if (result.error?.kind === 'conflict') conflict.value = { latest: { ...result.error.latest }, checklist: result.error.latestChecklist.map(item => ({ ...item })) }
  else void reveal(removeNote)
}
</script>

<template>
  <!-- 따로 열 때만 자기 머리와 목록 링크를 그린다. 목록 화면 안(embedded)에서는 목록 화면이 h1·저장 위치·알림·목록 링크를 맡는다 -->
  <template v-if="!embedded">
    <TbButton variant="ghost" icon="chevronLeft" to="/tasks">{{ tr('목록') }}</TbButton>
    <TbPageHeader :title="tr('할 일')" />
  </template>
  <section v-if="task" class="card" style="max-width: 520px; margin: 0 auto">
    <EditPresence :resource="'task:' + task.id" />
    <div class="head">
      <div>
        <span v-if="task.category" class="tag">{{ categoryText(task.category) }}</span>
        <!-- 좁은 화면에서 행을 열면 목록 화면이 이 제목으로 포커스를 옮긴다 -->
        <h2 id="task-detail-title" class="task-detail-title" tabindex="-1">{{ task.title }}</h2>
        <p>{{ task.done ? tr('완료됨') : tr('진행중') }}</p>
      </div>
      <label class="task-detail-done">
        <input type="checkbox" :checked="task.done" :aria-busy="taskStore.isPending(task) ? 'true' : undefined" @click.prevent="toggleDone" />{{ tr('완료') }}
      </label>
    </div>
    <template v-if="!embedded">
      <p v-if="taskStore.notice.message" class="input-field-help" data-state="error" role="alert">{{ tr(taskStore.notice.message) }}</p>
      <StorageNote :mode="taskMode" />
    </template>

    <KeptNotice :draft="keptDraft" />
    <div class="task-detail-form">
      <label class="input-field">{{ tr('제목') }}<input v-model="draft.title" :aria-invalid="saving.state.field === 'title' ? 'true' : undefined" :aria-describedby="saving.state.field === 'title' ? 'task-title-error' : undefined" /><span v-if="saving.state.field === 'title'" id="task-title-error" class="input-field-help" data-state="error">{{ tr(saving.state.fieldMessage) }}</span></label>
      <label class="input-field">{{ tr('카테고리') }}<CategorySelect v-model="draft.category" :saved="base?.category ?? ''" /></label>
      <label class="input-field">{{ tr('마감일') }}<input type="date" v-model="draft.date" :aria-invalid="saving.state.field === 'date' ? 'true' : undefined" :aria-describedby="saving.state.field === 'date' ? 'task-date-error' : undefined" /><span v-if="saving.state.field === 'date'" id="task-date-error" class="input-field-help" data-state="error">{{ tr(saving.state.fieldMessage) }}</span></label>
      <label class="input-field">{{ tr('마감 시각 (선택)') }}<input type="time" v-model="draft.dueTime" :disabled="!draft.date" /></label>
      <label class="input-field">{{ tr('우선순위') }}<select v-model="draft.priority"><option value="높음">{{ tr('높음') }}</option><option value="보통">{{ tr('보통') }}</option><option value="낮음">{{ tr('낮음') }}</option></select></label>
      <label class="input-field">{{ tr('내용 · 태그 · 멘션') }}<TagMentionInput v-model="draft.body" /></label>
      <p v-if="checklist.status === 'loading'" class="input-field-help" role="status">{{ tr('체크리스트를 불러오는 중이에요.') }}</p>
      <div v-else-if="checklist.status === 'error'" role="status">
        <p class="input-field-help" data-state="error">{{ tr('체크리스트를 불러오지 못했어요. 불러온 뒤에 저장할 수 있어요.') }}</p>
        <button type="button" class="button-secondary" @click="begin(task.id)">{{ tr('다시 불러오기') }}</button>
      </div>
      <ChecklistEditor v-else v-model="draft.subtasks" :account-only="taskMode === 'server'" />
      <ConflictCompare v-if="conflict" :rows="compareRows" :busy="saving.state.status === 'saving'" @keep-mine="keepMine" @use-latest="useLatest" />
      <p v-if="!canSave && checklist.status === 'ready'" class="form-note" role="status">{{ tr('제목과 체크리스트 항목 이름을 입력해주세요.') }}</p>
      <SaveStatus ref="saveNote" :state="saving.state" :mode="taskMode" :saved-text="base?.offline ? '연결이 없어 이 기기에 보관했어요. 연결되면 자동으로 보내요.' : ''" @retry="save" />
      <button class="primary task-detail-save" :disabled="!canSave || !!conflict" :aria-busy="saving.state.status === 'saving' ? 'true' : undefined" @click="save">{{ saving.state.status === 'saving' ? tr('저장하는 중') : tr('저장하기') }}</button>
    </div>


    <p v-if="taskMode === 'server' && isOfflineId(String(task.id))" class="form-note">{{ tr('아직 보내지 않은 할 일이에요. 보낸 뒤에 일정 배치와 실제 기록 연결을 쓸 수 있어요.') }}</p>
    <section v-else-if="taskMode === 'server'" class="task-links" aria-labelledby="task-links-title">
      <h3 id="task-links-title">{{ tr('일정과 실제 기록') }}</h3>
      <fieldset class="form-fieldset">
        <legend>{{ tr('일정에 배치') }}</legend>
        <label class="input-field">{{ tr('날짜') }}<input v-model="slot.date" type="date" /></label>
        <div class="form-row">
          <label class="input-field">{{ tr('시작 시간') }}<input v-model="slot.startTime" type="time" /></label>
          <label class="input-field">{{ tr('종료 시간') }}<input v-model="slot.endTime" type="time" /></label>
        </div>
      </fieldset>
      <p v-if="slotError" class="form-note" role="status">{{ tr(slotError) }}</p>
      <SaveStatus :state="placing.state" saved-text="일정에 넣었어요. 아래 연결된 기록에서 열 수 있어요." @retry="place" />
      <div class="task-link-actions">
        <button type="button" class="button-secondary" :disabled="!!slotError" :aria-busy="placing.state.status === 'saving' ? 'true' : undefined" @click="place">{{ placing.state.status === 'saving' ? tr('일정에 넣는 중') : tr('일정에 배치') }}</button>
        <button type="button" class="button-secondary" :aria-busy="recordStart.state.status === 'saving' ? 'true' : undefined" @click="startRecord">{{ recordStart.state.status === 'saving' ? tr('기록을 시작하는 중') : tr('이 할 일 기록 시작') }}</button>
      </div>
      <p v-if="recordRunning" role="status">{{ tr('진행 중인 기록이 있어 새로 시작하지 않았어요.') }} <RouterLink class="inline-link" to="/planner/daily">{{ tr('플래너에서 먼저 끝내기') }}</RouterLink></p>
      <p v-if="recordStart.state.status === 'failed'" class="input-field-help" data-state="error" role="status">{{ tr(recordStart.state.error?.message ?? '') }}</p>
      <LinkedRecords kind="task" :id="String(task.id)" :refresh-key="linkVersion" />
    </section>
    <p v-else class="form-note">{{ tr('로그인하면 이 할 일을 일정에 배치하고 실제 기록과 연결할 수 있어요.') }}</p>

    <!-- 목록·상세의 삭제는 ghost + 휴지통이고, 실행은 파괴 확인 대화상자 안에서 한다(DESIGN.md Buttons) -->
    <TbButton class="task-detail-remove" variant="ghost" icon="trash" block :loading="removing.state.status === 'saving'" :disabled="sending && removing.state.status !== 'saving'" :disabled-reason="tr('저장이 끝나면 지울 수 있어요.')" @click="remove">{{ removing.state.status === 'saving' ? tr('삭제하는 중') : tr('삭제하기') }}</TbButton>
    <p v-if="removeMessage" ref="removeNote" class="input-field-help" data-state="error" role="alert">{{ tr(removeMessage) }}</p>
  </section>
  <!-- 목록 화면은 다 읽은 뒤에만 상세를 그린다. 아래 두 상태는 따로 열었을 때 쓴다. 기본 오류 본문(쓴 내용 보존)은 이 화면에서 사실이 아니라 넘기지 않는다 -->
  <TbStateView v-else-if="taskMode === 'server' && !taskStore.state.loaded && !taskStore.state.error" state="loading" />
  <TbStateView v-else-if="taskMode === 'server' && taskStore.state.error" state="error" :title="tr('할 일을 불러오지 못했어요')" :body="tr('연결을 확인한 뒤 다시 시도해 주세요')" :action="{ label: tr('다시 시도'), onClick: () => taskStore.reload() }" />
  <!-- 목록에 없는 id: 지워졌는지 이 계정 것이 아닌지 화면에서는 가릴 수 없어 둘 다 말한다(서버에 따로 묻지 않는다) -->
  <TbStateView v-else state="empty" :title="tr('할 일을 찾을 수 없어요')" :body="tr('삭제됐거나 이 계정에서 볼 수 없는 할 일이에요.')" />
</template>

<style scoped>
.task-detail-title { margin: var(--sp-8) 0 var(--sp-4); }
.task-detail-done { display: flex; align-items: center; gap: var(--sp-8); min-height: var(--hit-min); font-size: var(--t-label-size); line-height: var(--t-label-line); font-weight: var(--t-body-strong-weight); }
.task-detail-remove { margin-top: var(--sp-20); }
.task-detail-form { display: grid; gap: var(--sp-12); margin-top: var(--sp-16); padding-top: var(--sp-20); border-top: 1px solid var(--c-line); }
.task-detail-save { width: 100%; }
.task-links { margin-top: var(--space-xxl); padding-top: var(--space-xxl); border-top: 1px solid var(--color-hairline); }
.task-link-actions { display: flex; flex-wrap: wrap; gap: var(--space-md); margin-top: var(--space-lg); }
</style>
