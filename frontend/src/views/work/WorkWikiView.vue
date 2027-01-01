<script setup>
import AppIcon from '../../components/icons/AppIcon.vue'
import { bodyLocale, tr } from '../../store/locale'
// 지표 단위(개·종)는 한국어에만 붙인다(영어는 숫자만 보인다)
import PageActions from '../../components/PageActions.vue'
import { computed, nextTick, ref, watch } from 'vue'
import ConflictCompare from '../../components/ConflictCompare.vue'
import { saveResult } from '../../features/records/resend.mjs'
import { refillEditor, useKeptDraft } from '../../features/records/useKeptDraft.mjs'
import KeptNotice from '../../components/KeptNotice.vue'
import SaveStatus from '../../components/SaveStatus.vue'
import StorageNote from '../../components/StorageNote.vue'
import { createSaveState } from '../../features/records/saveState.mjs'
import { openPostComposer } from '../../store/appState'
import TbModal from '../../design-system/components/TbModal.vue'
import TbButton from '../../design-system/components/TbButton.vue'
import { listFocus } from '../../composables/useOverlayFocus.js'
import HelpPopover from '../../components/HelpPopover.vue'
import ListFilterBar from '../../components/ListFilterBar.vue'
import RichText from '../../components/RichText.vue'
import TagMentionInput from '../../components/TagMentionInput.vue'
import PersonTag from '../../components/PersonTag.vue'
import { tbConfirm } from '../../design-system/components/tbConfirm.js'
import { deleteScopeText } from '../../features/records/deleteNotice.mjs'
import {
  wiki, wikiStore, WIKI_SPACES, findDoc, childrenOf, pinnedDocs, wikiTags,
  updateDoc, togglePin, removeDoc, searchDocs, resetWiki, wikiHistory,
} from '../../store/wiki'

/** 업무 위키 — 반복해서 찾는 지식을 문서로 쌓고 검색한다. 업무 데이터라 비공개다. */
const query = ref('')
const filters = ref({ space: '전체' })
const activeTag = ref('')
const FILTER_GROUPS = computed(() => [
  {
    id: 'space',
    all: '전체',
    options: [{ value: '전체', label: '전체 공간' }, ...WIKI_SPACES.map((s) => ({ value: s, label: s }))],
  },
])

const results = computed(() => searchDocs({ keyword: query.value, space: filters.value.space, tag: activeTag.value }))
const activeId = ref(wiki.docs[0]?.id ?? null)
const active = computed(() => findDoc(activeId.value))
// 로그인 상태는 목록이 나중에 오므로, 고른 문서가 없으면 첫 문서를 연다
watch(() => wiki.docs.map((d) => d.id).join(), () => { if (!active.value) activeId.value = wiki.docs[0]?.id ?? null })
const saving = createSaveState({ fields: { title: ['title', '제목'], space: ['space', '공간'], parent: ['부모', '단계'] } })
// 이전 버전. 로그인 상태는 서버가 남긴 이전 내용, 로그아웃 상태는 이 브라우저의 변경 메모다
const history = ref([])
const historyStatus = ref('idle')
const openedVersion = ref(null)
async function loadHistory() {
  openedVersion.value = null
  const doc = active.value
  if (!doc) { history.value = []; historyStatus.value = 'idle'; return }
  historyStatus.value = 'loading'
  try { const rows = await wikiHistory(doc); if (active.value === doc || active.value?.id === doc.id) { history.value = rows; historyStatus.value = 'ready' } } catch { historyStatus.value = 'error' }
}
watch(() => [active.value?.id, active.value?.version], loadHistory, { immediate: true })
const activeChildren = computed(() => (active.value ? childrenOf(active.value.id) : []))
const breadcrumb = computed(() => {
  const out = []
  let cur = active.value
  while (cur) {
    out.unshift(cur)
    cur = cur.parentId ? findDoc(cur.parentId) : null
  }
  return out
})

/* ---------- 작성 · 편집 ---------- */
const editing = ref(null) // 'new' | id
const draft = ref(empty())
function empty(parentId = null) {
  return { space: filters.value.space === '전체' ? WIKI_SPACES[0] : filters.value.space, title: '', body: '', parentId }
}
function openAdd(parentId = null) {
  openPostComposer('업무 위키', '', empty(parentId))
}
// 창의 저장 상태는 화면의 고정·삭제와 따로 둔다. 함께 쓰면 그 동작이 창의 저장을 잠그고 실패 문구가 섞인다
const formSaving = createSaveState({ fields: { title: ['title', '제목'], space: ['space', '공간'], parent: ['부모', '단계'] } })
const locked = computed(() => formSaving.state.status === 'saving')
const pristine = ref('')
const snapshot = () => JSON.stringify(draft.value)
// 수정 창을 연 때의 문서. 저장은 이 version으로 보내 다른 곳의 변경을 모르고 덮어쓰지 않는다(UF-84)
const editingBase = ref(null)
const conflict = ref(null)
const titleInput = ref(null)
const valuesOf = (doc) => ({ space: doc.space, title: doc.title, body: doc.body ?? '', parentId: doc.parentId ?? null })
let docFocus = () => {}
function openEdit(doc) {
  formSaving.reset()
  if (saving.state.status !== 'saving') saving.reset()
  // 최신 내용 쓰기로 다시 부를 때는 처음 연 버튼의 자리를 지킨다
  if (!editing.value) docFocus = listFocus('.wiki-edit', '.wiki-add')
  editing.value = doc.id
  editingBase.value = { ...doc }
  conflict.value = null
  draft.value = valuesOf(doc)
  pristine.value = snapshot()
}
// 창 밖의 내 고정은 남의 변경이 아니다. 창을 연 version에서 이어진 것이면 기준을 따라 올린다
function follow(sent, result) {
  const old = editingBase.value
  if (!result.ok || !editing.value || old?.id !== sent.id || old.version !== sent.version) return
  editingBase.value = { ...result.value }
}
function closeDoc() {
  if (locked.value) return
  editing.value = null
  docFocus()
}
// 고른 상위 문서가 목록에서 사라졌다(다른 곳에서 삭제). 그 ID로 보내면 서버가 404를 줘 이 문서가 삭제된 것처럼 보인다
const parentSelect = ref(null)
const parentMissing = computed(() => wikiStore.onServer() && draft.value.parentId != null && !findDoc(draft.value.parentId))
const canSave = computed(() => Boolean(draft.value.title.trim()) && !parentMissing.value)
async function save() {
  if (!canSave.value || locked.value || conflict.value) return
  const finish = keptDraft.begin()
  const result = await formSaving.run(() => updateDoc(editingBase.value, { ...draft.value, title: draft.value.title.trim() }))
  finish(result.ok ? 'saved' : saveResult(result.error))
  if (result.ok) { editing.value = null; docFocus(); return }
  // 비교 화면은 목록을 다시 읽기 전에 붙인다. 읽는 동안 다른 창을 열면 늦은 충돌이 그 창에 붙는다
  if (result.error.kind === 'conflict' && result.error.latest) conflict.value = { latest: result.error.latest }
  if (['conflict', 'unread', 'notFound'].includes(result.error.kind) && wikiStore.onServer()) await wikiStore.reload()
}
const parentName = (id) => (id == null ? tr('없음 (최상위)') : findDoc(id)?.title ?? tr('목록에 없는 문서'))
const compareRows = computed(() => {
  if (!conflict.value) return []
  const mine = draft.value, latest = valuesOf(conflict.value.latest)
  return [
    { label: '제목', mine: mine.title.trim(), latest: latest.title.trim() },
    { label: '공간', mine: tr(mine.space), latest: tr(latest.space) },
    { label: '상위 문서', mine: parentName(mine.parentId), latest: parentName(latest.parentId) },
    { label: '본문', mine: mine.body, latest: latest.body },
  ]
})
// 고른 버튼이 비교 화면과 함께 사라지므로 첫 칸으로 포커스를 옮긴다
const focusTitle = () => nextTick(() => titleInput.value?.focus())
// 내 내용으로 다시 저장: 최신 version으로 내 입력을 보낸다. 서버 내용 쓰기: 입력과 작성 중 기준을 최신 값으로 바꾼다
function keepMine() {
  // 보낼 수 없으면 비교 화면을 남기고 고칠 칸으로 간다
  if (!canSave.value) return (draft.value.title.trim() ? parentSelect : titleInput).value?.focus()
  editingBase.value = { ...conflict.value.latest }
  conflict.value = null
  focusTitle()
  return save()
}
function useLatest() {
  openEdit(conflict.value.latest)
  focusTitle()
}
// 로그인이 만료되면 적던 내용을 보관했다가 같은 계정으로 다시 로그인하면 창을 열어 채운다(DEC-341~343)
const keptDraft = useKeptDraft('wiki', {
  id: () => editing.value ?? undefined,
  path: () => '/work/wiki',
  label: () => draft.value.title.trim() || tr('제목 없음'),
  read: () => (snapshot() === pristine.value ? null : { data: draft.value, base: editingBase.value }),
  ready: () => wikiStore.state.loaded,
  fill: (entry) => refillEditor(entry, { rows: wiki.docs, open: openEdit, draft, conflict, close: () => { editing.value = null } }),
  clear() {
    editing.value = null
    draft.value = empty()
  },
  guard: true,
})
async function onRemove(doc) {
  if (!(await tbConfirm({
    tone: 'destructive',
    title: tr('‘{title}’ 문서를 삭제할까요?', { title: doc.title }),
    description: tr('하위 문서는 상위 문서로 옮겨져요.') + ' ' + deleteScopeText(wikiStore.mode.value),
    confirmLabel: tr('문서 삭제'),
  }))) return
  const result = await saving.run(() => removeDoc(doc))
  if (result.ok && activeId.value === doc.id) activeId.value = wiki.docs[0]?.id ?? null
}
async function onPin(doc) {
  follow(doc, await saving.run(() => togglePin(doc)))
}
async function onReset() {
  if (!(await tbConfirm({
    tone: 'destructive',
    title: tr('위키를 초기 상태로 되돌릴까요?'),
    description: tr('작성한 문서가 모두 사라지고 예시 문서로 바뀌어요.') + ' ' + deleteScopeText('local'),
    confirmLabel: tr('위키 초기화'),
  }))) return
  resetWiki()
  activeId.value = wiki.docs[0]?.id ?? null
}
function pickTag(tag) {
  activeTag.value = activeTag.value === tag ? '' : tag
}
</script>

<template>
  <div class="page-tools">
    <HelpPopover
      :title="tr('업무 위키 사용법')"
      :summary="tr('반복해서 찾는 업무 지식을 문서로 쌓아두는 공간이에요. 공간(폴더)과 해시태그로 정리하고 검색해서 찾습니다.')"
      :steps="[
        tr('왼쪽에서 공간을 고르거나 검색어를 입력해요.'),
        tr('문서를 클릭하면 오른쪽에 본문이 열려요.'),
        tr('‘하위 문서 추가’로 문서 아래에 세부 문서를 만들 수 있어요.'),
        tr('본문에 #태그와 @이름을 쓰면 태그 모아보기·멘션함과 연결돼요.'),
      ]"
      :terms="[
        { term: tr('공간'), desc: tr('온보딩·개발·운영·회의록처럼 문서를 묶는 큰 분류예요.') },
        { term: tr('고정'), desc: tr('자주 보는 문서를 목록 맨 위에 붙여둬요.') },
        { term: tr('변경 이력'), desc: tr('문서를 언제 누가 고쳤는지 남는 기록이에요.') },
      ]"
      :tips="[tr('업무 데이터라 다른 사용자에게 공개되지 않아요.'), tr('문서를 지우면 하위 문서는 상위로 올라가요.')]"
    />
    <span class="badge danger">{{ tr('비공개 · 나만 보기') }}</span>
    <span></span>
    <button v-if="wikiStore.mode.value === 'local'" class="review" style="margin: 0" @click="onReset">{{ tr('초기화') }}</button>
    <PageActions><button class="primary wiki-add" @click="openAdd(null)">{{ tr('+ 새 문서') }}</button></PageActions>
  </div>
  <StorageNote :mode="wikiStore.mode.value" />
  <p v-if="saving.state.message && !editing" class="input-field-help wiki-message" data-state="error" role="alert">{{ saving.state.message }}</p>
  <p v-if="wikiStore.onServer() && wikiStore.state.loading && !wiki.docs.length" class="input-field-help" role="status">{{ tr('문서를 불러오는 중이에요.') }}</p>
  <section v-else-if="wikiStore.onServer() && wikiStore.state.error" class="card">
    <div class="empty-state" role="status"><p>{{ tr('문서를 불러오지 못했어요. 연결을 확인하고 다시 시도해 주세요.') }}</p><button type="button" class="button-secondary" @click="wikiStore.reload()">{{ tr('다시 시도') }}</button></div>
  </section>

  <div class="metrics" style="--metric-cols: 4; margin-bottom: 16px">
    <article><span>{{ tr('전체 문서') }}</span><b class="figure">{{ wiki.docs.length }}<small v-if="bodyLocale === 'ko'">개</small></b></article>
    <article><span>{{ tr('공간') }}</span><b class="figure">{{ WIKI_SPACES.length }}<small v-if="bodyLocale === 'ko'">개</small></b></article>
    <article><span>{{ tr('고정 문서') }}</span><b class="figure">{{ pinnedDocs.length }}<small v-if="bodyLocale === 'ko'">개</small></b></article>
    <article><span>{{ tr('태그') }}</span><b class="figure">{{ wikiTags.length }}<small v-if="bodyLocale === 'ko'">종</small></b></article>
  </div>

  <ListFilterBar
    v-model:query="query"
    v-model:filters="filters"
    :groups="FILTER_GROUPS"
    :placeholder="tr('문서 제목·본문 검색')"
    :result-count="results.length"
    :total-count="wiki.docs.length"
  />

  <section v-if="wikiTags.length" class="card" style="margin-bottom: 16px">
    <div class="tag-cloud">
      <small style="color: var(--color-muted); margin-right: 4px">{{ tr('태그') }}</small>
      <button v-for="t in wikiTags" :key="t.tag" class="tag-chip" :class="{ selected: activeTag === t.tag }" :aria-pressed="activeTag === t.tag" @click="pickTag(t.tag)">
        #{{ t.tag }}<em>{{ t.count }}</em>
      </button>
    </div>
  </section>

  <div class="manage">
    <section class="card wiki-list">
      <div class="section-label">{{ tr('문서 {n}건', { n: results.length }) }}</div>
      <button
        v-for="d in results"
        :key="d.id"
        class="wiki-item"
        :class="{ active: activeId === d.id, child: Boolean(d.parentId) }"
        :aria-current="activeId === d.id ? 'true' : undefined"
        @click="activeId = d.id"
      >
        <span class="wiki-item-main">
          <b class="with-icon"><AppIcon v-if="d.pinned" name="star" :size="14" class="filled" /><span v-if="d.pinned" class="sr-only">{{ tr('고정됨') }}</span>{{ d.title }}</b>
          <small>{{ tr(d.space) }} · {{ d.updatedAt }}</small>
        </span>
      </button>
      <p v-if="!results.length" class="empty-state" role="status">{{ tr('조건에 맞는 문서가 없어요. 검색어나 태그를 바꿔 보세요.') }}</p>
    </section>

    <aside class="card" v-if="active">
      <div class="wiki-crumbs">
        <template v-for="(b, i) in breadcrumb" :key="b.id">
          <button class="wiki-crumb" @click="activeId = b.id">{{ b.title }}</button>
          <span v-if="i < breadcrumb.length - 1">/</span>
        </template>
      </div>

      <div class="head" style="margin-top: 8px">
        <div>
          <h3 style="margin: 0">{{ active.title }}</h3>
          <p style="margin: 4px 0 0">
            <span class="tag">{{ tr(active.space) }}</span>
            <PersonTag :name="active.author" /> · {{ tr('{date} 수정', { date: active.updatedAt }) }}
          </p>
        </div>
        <button class="person-info" :title="active.pinned ? tr('고정 해제') : tr('고정')" :aria-label="active.pinned ? tr('고정 해제') : tr('고정')" :aria-pressed="active.pinned ? 'true' : 'false'" :disabled="saving.state.status === 'saving'" @click="onPin(active)">
          <AppIcon name="star" :size="18" :class="{ filled: active.pinned }" />
        </button>
      </div>

      <div class="wiki-body"><RichText :text="active.body" /></div>

      <div v-if="activeChildren.length" class="section-label" style="margin-top: 18px">{{ tr('하위 문서 {n}개', { n: activeChildren.length }) }}</div>
      <div class="event" v-for="c in activeChildren" :key="c.id" style="cursor: pointer" @click="activeId = c.id">
        <i></i>
        <span style="flex: 1"><b>{{ c.title }}</b><small>{{ tr('{date} 수정', { date: c.updatedAt }) }}</small></span>
      </div>

      <div class="form-row" style="margin-top: 16px">
        <button class="primary wiki-edit" style="flex: 1" @click="openEdit(active)">{{ tr('문서 수정') }}</button>
        <button class="review" style="margin: 0" @click="openAdd(active.id)">{{ tr('하위 문서 추가') }}</button>
        <button class="review" style="margin: 0" @click="onRemove(active)">{{ tr('삭제') }}</button>
      </div>

      <div class="section-label" style="margin-top: 20px">{{ wikiStore.onServer() ? tr('이전 버전') : tr('변경 이력') }}</div>
      <p v-if="historyStatus === 'loading'" class="input-field-help" role="status">{{ tr('이전 버전을 불러오는 중이에요.') }}</p>
      <p v-else-if="historyStatus === 'error'" class="input-field-help" data-state="error" role="alert">{{ tr('이전 버전을 불러오지 못했어요. 문서를 다시 골라 주세요.') }}</p>
      <template v-else>
        <div class="event wiki-version" v-for="(h, i) in history.slice(0, 10)" :key="h.version ?? i">
          <i></i>
          <span class="wiki-version-main"><b>{{ h.version ? tr('{n}판 · ', { n: h.version }) : '' }}{{ h.label }}</b><small>{{ tr(h.by) }}</small></span>
          <small class="figure">{{ h.at }}</small>
          <button v-if="h.version" type="button" class="button-secondary" :aria-expanded="openedVersion === h.version" @click="openedVersion = openedVersion === h.version ? null : h.version">{{ openedVersion === h.version ? tr('접기') : tr('내용 보기') }}</button>
          <div v-if="openedVersion === h.version" class="wiki-body wiki-version-body"><RichText :text="h.body" /></div>
        </div>
        <p v-if="!history.length" class="input-field-help">{{ tr('아직 고친 적이 없어요. 문서를 고치면 이전 내용이 여기에 남아요.') }}</p>
      </template>
    </aside>

    <aside class="card" v-else>
      <p class="form-note" style="margin: 0">{{ tr('왼쪽에서 문서를 선택하거나 새 문서를 만들어보세요.') }}</p>
    </aside>
  </div>

  <TbModal v-if="editing" :title="editing === 'new' ? tr('새 문서') : tr('문서 수정')" :edit-resource="editing !== 'new' ? 'wiki:' + editing : ''" :locked="locked" :dirty="!locked && snapshot() !== pristine" @close="closeDoc">
    <KeptNotice :draft="keptDraft" />
    <label class="input-field">{{ tr('제목') }}<input ref="titleInput" v-model="draft.title" :placeholder="tr('예: 배포 절차')" autofocus /></label>
    <div class="form-row">
      <label class="input-field" style="flex: 1">{{ tr('공간') }}<select v-model="draft.space"><option v-for="s in WIKI_SPACES" :key="s">{{ s }}</option></select></label>
      <label class="input-field" style="flex: 1">{{ tr('상위 문서') }}
        <select ref="parentSelect" v-model="draft.parentId">
          <option :value="null">{{ tr('없음 (최상위)') }}</option>
          <option v-for="d in wiki.docs.filter((x) => String(x.id) !== String(editing))" :key="d.id" :value="d.id">{{ d.title }}</option>
        </select>
      </label>
    </div>
    <p v-if="parentMissing" class="input-field-help" data-state="error" role="alert">{{ tr('상위 문서가 목록에 없어요. 다시 골라 주세요.') }}</p>
    <div class="input-field">{{ tr('본문') }}<TagMentionInput v-model="draft.body" :rows="10" :placeholder="tr('문서 내용을 적어주세요. #태그 와 @이름 을 쓸 수 있어요')" /></div>
    <p v-if="!draft.title.trim()" class="form-note">{{ tr('제목을 입력하면 저장할 수 있어요.') }}</p>
    <p v-if="formSaving.state.fieldMessage && !parentMissing" class="input-field-help" data-state="error" role="alert">{{ tr(formSaving.state.fieldMessage) }}</p>
    <SaveStatus v-if="!parentMissing" :state="formSaving.state" :mode="wikiStore.mode.value" @retry="save" />
    <ConflictCompare v-if="conflict" :rows="compareRows" :busy="locked" @keep-mine="keepMine" @use-latest="useLatest" />

    <template #footer>
      <TbButton variant="secondary" :disabled="locked" @click="closeDoc">{{ tr('취소') }}</TbButton>
      <TbButton variant="primary" :disabled="!canSave || !!conflict" :loading="locked" @click="save">{{ locked ? tr('저장하는 중') : tr('변경 저장') }}</TbButton>
    </template>
  </TbModal>
</template>

<style scoped>
.wiki-message { margin: 0 0 var(--space-lg); }
.wiki-version { flex-wrap: wrap; }
.wiki-version-main { flex: 1 1 160px; min-width: 0; }
.wiki-version-body { flex-basis: 100%; }
</style>
