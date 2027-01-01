<script setup>
import { tr } from '../../store/locale'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { isAutomationOn } from '../../store/automations'
import { listFocus } from '../../composables/useOverlayFocus.js'
import TbModal from '../../design-system/components/TbModal.vue'
import TbButton from '../../design-system/components/TbButton.vue'
import RichText from '../../components/RichText.vue'
import ListFilterBar from '../../components/ListFilterBar.vue'
import { newCategory } from '../../components/CategorySelect.vue'
import { memos, memoStore } from '../../store/writing'
import ListLoadState from '../../components/ListLoadState.vue'
import { listPending } from '../../features/records/listLoadState.mjs'
import { taskStore, openPostComposer } from '../../store/appState'
import { OFFLINE_LABEL } from '../../features/records/syncedCollection.mjs'
import PageActions from '../../components/PageActions.vue'
import { tbConfirm } from '../../design-system/components/tbConfirm.js'
import { deleteScopeText } from '../../features/records/deleteNotice.mjs'
import RecordsNav from '../records/RecordsNav.vue'
import TagMentionInput from '../../components/TagMentionInput.vue'
import { saveResult } from '../../features/records/resend.mjs'
import { useKeptDraft } from '../../features/records/useKeptDraft.mjs'
import KeptNotice from '../../components/KeptNotice.vue'
import SaveStatus from '../../components/SaveStatus.vue'
import ConflictCompare from '../../components/ConflictCompare.vue'
import { createSaveState } from '../../features/records/saveState.mjs'
import { opening, reportFailedDelete, reportFailedSave, takeFailedSave } from '../../features/records/failedSaves.mjs'
import { session } from '../../features/auth/session.js'
import { reveal } from '../../composables/reveal.js'

const route = useRoute()
const router = useRouter()
const query = ref('')
const filters = ref({ kind: '전체' })
const FILTER_GROUPS = [
  {
    id: 'kind',
    all: '전체',
    options: [
      { value: '전체', label: '전체' },
      { value: '아이디어', label: '아이디어' },
      { value: '할일 후보', label: '할일 후보' },
    ],
  },
]

const visibleMemos = computed(() => {
  const keyword = query.value.trim().toLowerCase()
  return memos.value.filter((m) => {
    if (filters.value.kind === '할일 후보' && !m.actionable) return false
    if (filters.value.kind === '아이디어' && m.actionable) return false
    if (!keyword) return true
    return `${m.title} ${m.body}`.toLowerCase().includes(keyword)
  })
})

/* ---------- 메모 작성 모달 ---------- */
function openEditor() { openPostComposer('메모') }
watch(() => route.query.new, (v) => { if (v) openEditor() }, { immediate: true })

/* ---------- 메모 수정·삭제 모달(IMP-019) ---------- */
// 연 때의 메모를 기준(version)으로 저장해 다른 곳의 변경을 모르고 덮어쓰지 않는다(UF-84). 지우기는 서버 DELETE를 쓴다
const memoMode = memoStore.mode
const editing = ref(null)
const editDraft = ref({ title: '', body: '' })
const saving = createSaveState({ fields: { title: ['title', '제목'] } })
const removing = createSaveState()
const conflict = ref(null)
const locked = computed(() => saving.state.status === 'saving' || removing.state.status === 'saving')
const saveNote = ref(null), removeNote = ref(null)
// 저장하는 동안 창은 잠기지만 뒤로 가기로 화면을 떠날 수 있다. 창이 다른 메모로 바뀌었을 때도 결과를 지금 창에 넣지 않는다
let alive = true
onBeforeUnmount(() => { alive = false })
const pristine = ref('')
const snapshot = () => JSON.stringify(editDraft.value)
let editFocus = () => {}
function openEdit(memo) {
  editFocus = listFocus('.memo-open', '.memo-add')
  editing.value = { ...memo }
  editDraft.value = { title: memo.title, body: memo.body ?? '' }
  pristine.value = snapshot()
  conflict.value = null
  saving.reset()
  removing.reset()
}
function closeEdit() {
  if (locked.value) return
  editing.value = null
  editFocus()
}
// 카드 안의 링크·버튼(태그, 할 일로 변환)을 누른 것은 수정 창을 열지 않는다
function onCardClick(event, memo) {
  if (event.target.closest('a, button, input, label')) return
  openEdit(memo)
}
async function saveEdit() {
  if (locked.value) return
  if (!editing.value || !editDraft.value.title.trim()) return
  conflict.value = null
  const opened = editing.value, input = editDraft.value, owner = session.userId
  const send = () => memoStore.update(opened, { title: input.title.trim(), body: input.body })
  const finish = keptDraft.begin()
  const result = await saving.run(send)
  finish(result.ok ? 'saved' : saveResult(result.error))
  if (!alive || editing.value !== opened) {
    saving.reset()
    if (!result.ok) reportFailedSave({ key: 'memo:' + opened.id, name: opened.title, owner, error: result.error, input: { base: opened, draft: input }, store: memoStore, retry: send, open: () => router.push('/memos') })
    return
  }
  if (result.ok) { editing.value = null; editFocus(); return }
  if (result.error.kind === 'conflict') conflict.value = { latest: { ...result.error.latest } }
  else void reveal(saveNote)
}
const compareRows = computed(() => {
  if (!conflict.value) return []
  const latest = conflict.value.latest, mine = editDraft.value
  return [
    { label: '제목', mine: mine.title.trim(), latest: latest.title },
    { label: '내용', mine: mine.body, latest: latest.body ?? '' },
  ]
})
function keepMine() {
  editing.value = { ...editing.value, ...conflict.value.latest }
  conflict.value = null
  removing.reset()
  saveEdit()
}
function useLatest() {
  keptDraft.discard()
  const latest = conflict.value.latest
  editing.value = { ...editing.value, ...latest }
  conflict.value = null
  saving.reset()
  removing.reset()
  editDraft.value = { title: latest.title, body: latest.body ?? '' }
  pristine.value = snapshot()
}
// 로그인이 만료되면 적던 내용을 보관했다가 같은 계정으로 다시 로그인하면 창을 열어 채운다(DEC-341~343)
const keptDraft = useKeptDraft('memo', {
  id: () => editing.value?.id,
  path: () => '/memos',
  label: () => editDraft.value.title.trim() || tr('제목 없음'),
  read: () => (snapshot() === pristine.value ? null : { data: editDraft.value, base: editing.value }),
  ready: () => memoStore.state.loaded,
  fill({ data, base }) {
    const latest = memos.value.find((memo) => memo.id === base.id)
    if (!latest) return 'gone'
    openEdit({ ...latest, ...base })
    editDraft.value = { ...data }
    if (latest.version === base.version) return true
    conflict.value = { latest: { ...latest } }
    if (compareRows.value.some((row) => row.mine !== row.latest)) return true
    editing.value = null
    return 'saved'
  },
  clear() {
    editing.value = null
    editDraft.value = { title: '', body: '' }
  },
  guard: true,
})
// 알림에서 열었으면 남겨 둔 입력으로 창을 연다. 그사이 바뀌었으면 비교하고, 내 입력이 이미 들어 있으면 저장된 것이다
watch([opening, memos], ([key]) => {
  const latest = memos.value.find((memo) => key === 'memo:' + memo.id || key === 'remove:memo:' + memo.id)
  if (!latest) return
  const kept = takeFailedSave(key)
  // 지우지 못했다는 알림에서 열면 최신 내용만 보인다. 지우려면 여기서 다시 확인한다
  if (key.startsWith('remove:')) return openEdit(latest)
  openEdit(kept.base)
  editDraft.value = kept.draft
  if (latest.version === kept.base.version) return void saving.run(() => Promise.reject(kept.error)).then(() => reveal(saveNote))
  conflict.value = { latest: { ...latest } }
  if (compareRows.value.every((row) => row.mine === row.latest)) useLatest()
}, { immediate: true })
const removeMessage = computed(() => (removing.state.status === 'failed' || removing.state.status === 'conflict') ? (removing.state.error?.kind === 'conflict' ? '다른 곳에서 먼저 고쳐서 삭제하지 않았어요. 최신 내용을 확인한 뒤 다시 삭제해 주세요.' : removing.state.message.replace('저장하지', '삭제하지')) : '')
async function removeMemo() {
  if (locked.value) return
  const owner = session.userId
  if (!editing.value || !(await tbConfirm({
    tone: 'destructive',
    title: tr('‘{title}’ 메모를 삭제할까요?', { title: editing.value.title }),
    description: deleteScopeText(memoMode.value),
    confirmLabel: tr('메모 삭제'),
  }))) return
  // 비교 화면에 보인 최신 내용이 있으면 그 version으로 지운다. 저장 기준(editing)은 거기서 고를 때만 올린다(UF-84)
  if (session.userId !== owner) return // 확인 창이 떠 있는 동안 계정이 바뀌었다
  const target = conflict.value ? conflict.value.latest : editing.value
  const result = await removing.run(() => memoStore.remove(target))
  // 화면을 떠났으면 실패는 위쪽 알림이 맡는다
  if (!alive || editing.value?.id !== target.id) {
    removing.reset()
    if (result.error) reportFailedDelete({ key: 'memo:' + target.id, name: target.title, owner, error: result.error, base: target, store: memoStore, open: () => router.push('/memos') })
    return
  }
  if (result.error?.kind === 'conflict') conflict.value = { latest: { ...result.error.latest } }
  // 시간 초과는 지워졌을 수 있어 다시 읽어 확인하게 한다
  if (result.error?.timeout) void memoStore.reload()
  if (result.ok || result.error?.kind === 'notFound') { editing.value = null; editFocus() }
  else if (result.error?.kind !== 'conflict') void reveal(removeNote)
}

/* ---------- 할 일 변환 모달 ---------- */
const showConvert = ref(false)
const convertSource = ref(null)
const candidates = ref([])
const convertedCount = ref(0)
const convertPristine = ref('')
function closeConvert() {
  if (!converting.value) showConvert.value = false
}
function openConvert(memo) {
  convertSource.value = memo
  convertError.value = ''
  // 문장 단위로 쪼개 실행 가능한 후보를 만든다
  candidates.value = memo.body
    .split(/[.!?\n]/)
    .map((s) => s.trim())
    .filter((s) => s.length > 3)
    .map((title, index) => ({ id: index, title, checked: true }))
  if (!candidates.value.length) candidates.value = [{ id: 0, title: memo.title, checked: true }]
  convertPristine.value = candidates.value.map((c) => c.checked).join()
  showConvert.value = true
}
// 로그인 상태에서는 고른 문장마다 서버에 할 일을 만든다. 일부가 실패하면 저장한 것은 빼고 남은 문장으로 다시 시도할 수 있게 둔다(PR-07)
const converting = ref(false)
const convertError = ref('')
async function convertToTasks() {
  const picked = candidates.value.filter((c) => c.checked)
  if (!picked.length || converting.value) return
  converting.value = true
  convertError.value = ''
  let saved = 0, timedOut = 0, unknown = ''
  for (const c of picked) {
    try {
      await taskStore.createWithChecklist({ title: c.title, body: '', date: '', category: newCategory('업무'), priority: '보통' }, [])
      candidates.value = candidates.value.filter((entry) => entry !== c)
      saved++
    } catch (error) {
      // 저장하지 못한 문장은 후보에 남긴다. 시간 초과는 저장됐을 수 있어 선택을 푼다(다시 눌러도 두 번 만들지 않게)
      if (error?.timeout) { c.checked = false; timedOut++; unknown = error.message }
    }
  }
  converting.value = false
  convertedCount.value = saved
  if (saved < picked.length) {
    // 시간 초과는 저장됐을 수 있어 실패 건수에서 빼고 따로 알린다
    const failed = picked.length - saved - timedOut
    convertError.value = [saved && tr('{saved}건은 할 일로 옮겼어요.', { saved }), failed && tr('{failed}건을 저장하지 못했어요. 연결을 확인하고 다시 시도해 주세요.', { failed }), unknown && tr(unknown)].filter(Boolean).join(' ')
    // 할 일 목록을 다시 읽어 확인할 수 있게 한다
    if (unknown) void taskStore.reload()
    return
  }
  showConvert.value = false
  router.push('/tasks')
}
</script>

<template>
  <RecordsNav />
  <PageActions><button class="primary memo-add" @click="openEditor">{{ tr('+ 메모 작성') }}</button></PageActions>

  <ListFilterBar
    v-model:query="query"
    v-model:filters="filters"
    :groups="FILTER_GROUPS"
    :placeholder="tr('메모 제목·내용 검색')"
    :result-count="visibleMemos.length"
    :total-count="memos.length"
  />
  <div class="form-note" v-if="isAutomationOn('memo-to-task')">
    {{ tr('자동화 켜짐 · 실행 가능한 메모는 자동으로 표시돼요 ·') }}
    <RouterLink to="/settings/automation" class="inline-link">{{ tr('설정') }}</RouterLink>
  </div>
  <div class="memo-grid">
    <section class="card memo-card" :class="m.color" style="break-inside: avoid; margin-bottom: 12px; cursor: pointer" v-for="m in visibleMemos" :key="m.id" @click="onCardClick($event, m)">
      <div style="display: flex; justify-content: space-between; align-items: start; gap: 8px">
        <button type="button" class="memo-open" :aria-label="tr('‘{title}’ 메모 수정', { title: m.title })" @click="openEdit(m)"><b>{{ m.title }}</b></button>
        <button type="button" class="button-text memo-convert" @click.stop="openConvert(m)">{{ tr('할 일로 변환') }}</button>
      </div>
      <p v-if="m.body"><RichText :text="m.body" /></p>
      <p v-else class="form-note" style="margin: 6px 0 0">{{ tr('내용 없음') }}</p>
      <small>{{ m.time }}</small>
      <span v-if="m.offline" class="tag" :class="{ warn: m.offline === 'review' }" style="margin-left: var(--space-sm)">{{ tr(OFFLINE_LABEL[m.offline]) }}</span>
    </section>
    <ListLoadState :store="memoStore" loading="메모를 불러오는 중이에요." failed="메모를 불러오지 못했어요. 연결을 확인하고 다시 시도해 주세요." />
    <p v-if="visibleMemos.length === 0 && !listPending(memoStore)">{{ tr('조건에 맞는 메모가 없어요.') }}</p>
  </div>

<TbModal v-if="editing" :title="tr('메모 수정')" :locked="locked" :dirty="!locked && snapshot() !== pristine" @close="closeEdit">
    <KeptNotice :draft="keptDraft" />
    <label class="input-field">{{ tr('제목') }}<input v-model="editDraft.title" maxlength="200" /></label>
    <label class="input-field">{{ tr('내용 · 태그 · 멘션') }}<TagMentionInput v-model="editDraft.body" :rows="6" /></label>
    <p v-if="saving.state.fieldMessage" class="input-field-help" data-state="error" role="alert">{{ tr(saving.state.fieldMessage) }}</p>
    <ConflictCompare v-if="conflict" :rows="compareRows" :busy="saving.state.status === 'saving'" @keep-mine="keepMine" @use-latest="useLatest" />
    <SaveStatus ref="saveNote" :state="saving.state" :mode="memoMode" @retry="saveEdit" />
    <p v-if="removeMessage" ref="removeNote" class="input-field-help" data-state="error" role="status">{{ tr(removeMessage) }}</p>

  <template #footer>
    <TbButton variant="destructive" class="memo-remove" :disabled="locked" :loading="removing.state.status === 'saving'" @click="removeMemo">{{ removing.state.status === 'saving' ? tr('삭제하는 중') : tr('삭제하기') }}</TbButton>
    <TbButton variant="secondary" :disabled="locked" @click="closeEdit">{{ tr('취소') }}</TbButton>
    <TbButton variant="primary" :disabled="!editDraft.title.trim() || !!conflict || locked" :loading="saving.state.status === 'saving'" @click="saveEdit">{{ saving.state.status === 'saving' ? tr('저장하는 중') : tr('메모 저장') }}</TbButton>
  </template>
</TbModal>

<TbModal v-if="showConvert" :title="tr('할 일로 변환')" :dirty="!converting && candidates.map((c) => c.checked).join() !== convertPristine" @close="closeConvert">
    <p class="form-note" style="margin: 0 0 10px">{{ tr('메모에서 실행 가능한 문장을 뽑았어요. 필요한 항목만 골라 할 일로 옮기세요.') }}</p>
    <section class="card" style="box-shadow: none; margin-bottom: 12px">
      <span class="pill">{{ tr('원본 메모') }}</span>
      <p style="margin-top: 8px">{{ convertSource?.body }}</p>
    </section>
    <label class="task" v-for="c in candidates" :key="c.id">
      <input type="checkbox" v-model="c.checked" />
      <span style="flex: 1"><b>{{ c.title }}</b></span>
    </label>
    <p v-if="candidates.length === 0">{{ tr('변환할 만한 문장을 찾지 못했어요.') }}</p>
    <p v-if="convertError" class="input-field-help" data-state="error" role="status">{{ convertError }}</p>

    <template #footer>
      <TbButton variant="secondary" :disabled="converting" @click="closeConvert">{{ tr('취소') }}</TbButton>
      <TbButton variant="primary" :disabled="!candidates.some((c) => c.checked)" :loading="converting" @click="convertToTasks">{{ converting ? tr('할 일로 옮기는 중') : tr('선택한 {n}건 할 일로 변환', { n: candidates.filter((c) => c.checked).length }) }}</TbButton>
    </template>
  </TbModal>
</template>

<style scoped>
/* 메모 제목은 글자 그대로 보이는 버튼이다. 누르면 수정 창이 열린다(IMP-019) */
.memo-open { padding: 0; border: 0; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.memo-remove { margin-right: auto; }
</style>
