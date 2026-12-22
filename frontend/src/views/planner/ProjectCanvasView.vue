<script setup>
import AppIcon from '../../components/icons/AppIcon.vue'
import { bodyLocale, storedDefault, tr } from '../../store/locale'
// 지표 단위 "개"는 한국어에만 붙인다(영어는 숫자만 보인다)
import PageActions from '../../components/PageActions.vue'
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { listFocus } from '../../composables/useOverlayFocus.js'
import TbButton from '../../design-system/components/TbButton.vue'
import TbModal from '../../design-system/components/TbModal.vue'
import TbStateView from '../../design-system/components/TbStateView.vue'
import ConflictCompare from '../../components/ConflictCompare.vue'
import SaveStatus from '../../components/SaveStatus.vue'
import StorageNote from '../../components/StorageNote.vue'
import HelpPopover from '../../components/HelpPopover.vue'
import ListFilterBar from '../../components/ListFilterBar.vue'
import PersonTag from '../../components/PersonTag.vue'
import { radioKeys } from '../../utils/radioKeys.mjs'
import {
  board, PRIORITIES, LABELS, filters, cardsOf, countOf, isWipExceeded, isOverdue,
  assignees, progress, overdueCount, checklistOf,
  addCard, updateCard, removeCard, moveCard, addColumn, renameColumn, setWip, removeColumn,
  resetBoard, boardMode, boardStatus, boardSaving, boardConflict, loadBoard, saveBoard, keepMyBoard, useLatestBoard,
} from '../../store/canvas'
import { session } from '../../features/auth/session.js'
import { confirmState, tbConfirm } from '../../design-system/components/tbConfirm.js'
import { deleteScopeText } from '../../features/records/deleteNotice.mjs'

const router = useRouter()
onMounted(loadBoard) // 다른 기기에서 바꾼 보드를 화면을 열 때마다 다시 읽는다
// 앞 계정의 카드가 열린 창에 남거나, 열린 확인 창이 다른 계정의 보드를 지우지 않게 한다
watch(() => session.userId, () => {
  confirmState.resolve?.(false)
  editing.value = null
  showColumns.value = false
})

/* ---------- 다른 기기에서 먼저 고친 보드 비교 ---------- */
const columnText = (side) => side.columns.map((c) => storedDefault(c.title) + (c.wip ? ` (WIP ${c.wip})` : '')).join(', ')
const cardsText = (side) => side.columns.map((c) => storedDefault(c.title) + ': ' + (side.cards.filter((k) => k.columnId === c.id).sort((a, b) => a.order - b.order).map((k) => k.title).join(', ') || tr('없음'))).join('\n')
const cardText = (card) => (card ? [
  card.title,
  card.assignee && `${tr('담당자')}: ${card.assignee}`,
  card.due && `${tr('마감일')}: ${card.due}`,
  `${tr('우선순위')}: ${tr(priorityLabel(card.priority))}`,
  card.labels?.length && `${tr('라벨')}: ${card.labels.map((l) => tr(l)).join(', ')}`,
  card.plannerBlock && `${tr('플래너 타임블록')}: ${card.plannerBlock}`,
  ...(card.checklist ?? []).map((i) => (i.done ? '✓ ' : '· ') + i.text),
].filter(Boolean).join('\n') : tr('이 보드에 없는 카드예요'))
/** 컬럼·카드 배치는 늘 보이고, 카드 내용은 서로 다른 것만 보인다. */
const compareRows = computed(() => {
  const latest = boardConflict.value.latest
  const ids = [...new Set([...board.cards, ...latest.cards].map((c) => c.id))]
  const pairs = ids.map((id) => [board.cards.find((c) => c.id === id), latest.cards.find((c) => c.id === id)])
  return [
    { label: '컬럼', mine: columnText(board), latest: columnText(latest) },
    { label: '전체 카드', mine: cardsText(board), latest: cardsText(latest) },
    ...pairs.map(([mine, theirs]) => ({ key: 'card:' + (mine ?? theirs).id, label: tr('카드 ‘{title}’', { title: (mine ?? theirs).title }), mine: cardText(mine), latest: cardText(theirs) })).filter((row) => row.mine !== row.latest),
  ]
})
/** 고르면 비교 화면이 사라지므로 포커스를 보드로 보낸다. */
async function choose(pick) {
  void pick()
  await nextTick()
  if (document.activeElement === document.body) document.querySelector('.kanban-card, .kanban-add')?.focus()
}

/* ---------- 검색 · 필터 ---------- */
const query = computed({
  get: () => filters.value.query,
  set: (v) => (filters.value = { ...filters.value, query: v }),
})
const filterModel = computed({
  get: () => ({ assignee: filters.value.assignee, label: filters.value.label, priority: filters.value.priority }),
  set: (v) => (filters.value = { ...filters.value, ...v }),
})
const FILTER_GROUPS = computed(() => [
  { id: 'assignee', all: '전체', options: [{ value: '전체', label: '담당 전체' }, ...assignees.value.map((a) => ({ value: a, label: a }))] },
  { id: 'label', all: '전체', options: [{ value: '전체', label: '라벨 전체' }, ...LABELS.map((l) => ({ value: l, label: l }))] },
  { id: 'priority', all: '전체', options: [{ value: '전체', label: '우선순위 전체' }, ...PRIORITIES.map((p) => ({ value: p.id, label: p.label }))] },
])
const visibleTotal = computed(() => board.columns.reduce((a, c) => a + cardsOf(c.id).length, 0))
function toggleOverdue() {
  filters.value = { ...filters.value, overdue: !filters.value.overdue }
}

/* ---------- 드래그 앤 드롭 ---------- */
const dragCardId = ref(null)
const dragOverColumn = ref(null)
function onDragStart(card) {
  dragCardId.value = card.id
}
function onDragEnd() {
  dragCardId.value = null
  dragOverColumn.value = null
}
function onDropColumn(columnId) {
  if (dragCardId.value) moveCard(dragCardId.value, columnId)
  onDragEnd()
}
function onDropCard(card) {
  if (dragCardId.value && dragCardId.value !== card.id) moveCard(dragCardId.value, card.columnId, card.id)
  onDragEnd()
}
/** 드래그를 못 쓰는 환경을 위한 이동 버튼 */
function shift(card, delta) {
  const idx = board.columns.findIndex((c) => c.id === card.columnId)
  const next = board.columns[idx + delta]
  if (next) moveCard(card.id, next.id)
}

/* ---------- 카드 만들기 · 상세 ---------- */
const editing = ref(null) // 'new' | card
const draft = ref(emptyDraft('todo'))
const checklistInput = ref('')
const pristine = ref('')
let cardFocus = async () => {}

function emptyDraft(columnId) {
  return { columnId, title: '', assignee: '', due: '', priority: 'normal', labels: [], checklist: [], plannerBlock: '' }
}
function openAdd(columnId) {
  editing.value = 'new'
  draft.value = emptyDraft(columnId)
  checklistInput.value = ''
  pristine.value = JSON.stringify([draft.value, checklistInput.value])
}
function openCard(card) {
  editing.value = card
  draft.value = {
    columnId: card.columnId,
    title: card.title,
    assignee: card.assignee,
    due: card.due,
    priority: card.priority,
    labels: [...card.labels],
    checklist: card.checklist.map((i) => ({ ...i })),
    plannerBlock: card.plannerBlock,
  }
  checklistInput.value = ''
  pristine.value = JSON.stringify([draft.value, checklistInput.value])
  cardFocus = listFocus('.kanban-card', '.kanban-add')
}
function toggleDraftLabel(l) {
  const list = draft.value.labels
  const i = list.indexOf(l)
  if (i >= 0) list.splice(i, 1)
  else list.push(l)
}
function addChecklistItem() {
  const text = checklistInput.value.trim()
  if (!text) return
  draft.value.checklist.push({ text, done: false })
  checklistInput.value = ''
}
function removeChecklistItem(i) {
  // 줄이 index로 묶여 있어 마지막 줄을 지울 때만 누른 버튼이 사라진다
  const rescue = listFocus('.checklist-delete', '.checklist-add input')
  draft.value.checklist.splice(i, 1)
  rescue()
}
const canSave = computed(() => Boolean(draft.value.title.trim()))
function save() {
  if (!canSave.value) return
  const card = editing.value
  if (card === 'new') addCard({ ...draft.value })
  else updateCard(card.id, { ...draft.value })
  editing.value = null
  if (card !== 'new') cardFocus(`[data-card="${card.id}"]`) // 컬럼을 옮기면 카드가 다시 그려진다
}
async function onRemove() {
  if (editing.value === 'new') return
  if (!(await tbConfirm({
    tone: 'destructive',
    title: tr('‘{title}’ 카드를 삭제할까요?', { title: editing.value.title }),
    description: deleteScopeText(boardMode.value),
    confirmLabel: tr('카드 삭제'),
  }))) return
  removeCard(editing.value.id)
  await nextTick() // 확인 창이 먼저 닫히며 삭제 버튼에 포커스를 돌려준 뒤에 카드 창을 닫는다
  editing.value = null
  await cardFocus()
}

/* ---------- 컬럼 관리 ---------- */
const showColumns = ref(false)
const newColumn = ref('')
const columnList = ref(null)
const newColumnInput = ref(null)
function createColumn() {
  if (!addColumn(newColumn.value)) return
  newColumn.value = ''
}
async function onRemoveColumn(col) {
  if (!(await tbConfirm({
    tone: 'destructive',
    title: tr('‘{title}’ 컬럼을 삭제할까요?', { title: storedDefault(col.title) }),
    description: tr('컬럼과 그 안의 카드 {n}개가 모두 지워져요.', { n: countOf(col.id) }) + ' ' + deleteScopeText(boardMode.value),
    confirmLabel: tr('컬럼 삭제'),
  }))) return
  const index = board.columns.findIndex((c) => c.id === col.id)
  removeColumn(col.id)
  // 눌렀던 삭제 버튼이 함께 사라지므로 같은 자리의 다음 삭제 버튼으로 옮긴다(DESIGN.md Overlays)
  await nextTick()
  const buttons = columnList.value?.querySelectorAll('button') ?? []
  const next = buttons[Math.min(index, buttons.length - 1)]
  ;(next && !next.disabled ? next : newColumnInput.value)?.focus()
}
async function onReset() {
  if (!(await tbConfirm({
    tone: 'destructive',
    title: tr('보드를 처음 상태로 되돌릴까요?'),
    description: (boardMode.value === 'server' ? tr('지금까지 만든 카드와 컬럼이 모두 사라지고 기본 컬럼만 남아요.') : tr('지금까지 만든 카드와 컬럼이 모두 사라지고 예시 보드로 바뀌어요.')) + ' ' + deleteScopeText(boardMode.value),
    confirmLabel: tr('처음 상태로'),
  }))) return
  resetBoard()
}
function priorityLabel(id) {
  return PRIORITIES.find((p) => p.id === id)?.label ?? id
}
</script>

<template>
  <div class="page-tools">
    <HelpPopover
      :title="tr('프로젝트 캔버스 사용법')"
      :summary="tr('작업을 카드로 만들어 상태별 컬럼에 놓고, 끌어다 옮기며 진행 상황을 관리하는 보드예요.')"
      :steps="[
        tr('컬럼 아래 ‘+ 카드 추가’로 작업을 만들어요.'),
        tr('카드를 끌어서 다른 컬럼에 놓으면 상태가 바뀌어요. (← → 버튼으로도 옮길 수 있어요)'),
        tr('카드를 클릭하면 담당자·마감·우선순위·체크리스트를 편집할 수 있어요.'),
        tr('‘컬럼 관리’에서 컬럼을 추가하거나 WIP 제한을 걸 수 있어요.'),
      ]"
      :terms="[
        { term: tr('WIP 제한'), desc: tr('한 컬럼에 동시에 둘 수 있는 카드 수예요. 넘으면 컬럼 머리글이 경고로 바뀌어요.') },
        { term: tr('지연'), desc: tr('마감일이 지났는데 완료 컬럼에 없는 카드예요.') },
        { term: tr('플래너 연동'), desc: tr('카드에 시간을 적어두면 그날 플래너 타임블록과 연결해 볼 수 있어요.') },
      ]"
      :tips="[tr('필터를 걸어도 카드 개수(컬럼 머리글)는 전체 기준으로 세요.'), boardMode === 'server' ? tr('보드는 계정에 저장돼서 다른 기기에서도 볼 수 있어요.') : tr('보드 상태는 이 브라우저에 저장돼요.')]"
    />
    <span></span>
    <template v-if="boardStatus === 'ready'">
      <button class="review" style="margin: 0" @click="showColumns = true">{{ tr('컬럼 관리') }}</button>
      <PageActions><button class="primary" @click="openAdd(board.columns[0].id)">{{ tr('+ 카드 추가') }}</button></PageActions>
    </template>
  </div>
  <StorageNote :mode="boardMode" />
  <SaveStatus :state="boardSaving.state" :mode="boardMode" @retry="saveBoard" />
  <ConflictCompare v-if="boardConflict && !editing && !showColumns" :rows="compareRows" @keep-mine="choose(keepMyBoard)" @use-latest="choose(useLatestBoard)" />

  <TbStateView v-if="boardStatus === 'loading'" state="loading" :title="tr('보드를 불러오는 중이에요')" />
  <TbStateView v-else-if="boardStatus === 'failed'" state="error" :title="tr('보드를 불러오지 못했어요')" :body="tr('연결을 확인한 뒤 다시 시도해 주세요')" :action="{ label: tr('다시 시도'), onClick: () => loadBoard() }" />
  <template v-else>
  <div class="metrics" style="--metric-cols: 4; margin-bottom: 16px">
    <article><span>{{ tr('전체 카드') }}</span><b class="figure">{{ progress.total }}<small v-if="bodyLocale === 'ko'">개</small></b></article>
    <article><span>{{ tr('완료') }}</span><b class="figure">{{ progress.done }}<small v-if="bodyLocale === 'ko'">개</small></b><small>{{ progress.pct }}%</small></article>
    <article><span>{{ tr('지연') }}</span><b class="figure">{{ overdueCount }}<small v-if="bodyLocale === 'ko'">개</small></b><small>{{ tr('마감 초과') }}</small></article>
    <article><span>{{ tr('컬럼') }}</span><b class="figure">{{ board.columns.length }}<small v-if="bodyLocale === 'ko'">개</small></b></article>
  </div>

  <ListFilterBar
    v-model:query="query"
    v-model:filters="filterModel"
    :groups="FILTER_GROUPS"
    :placeholder="tr('카드 제목·담당자·라벨 검색')"
    :result-count="visibleTotal"
    :total-count="progress.total"
  >
    <template #actions>
      <button class="review" style="margin: 0" :class="{ 'chip-on': filters.overdue }" :aria-pressed="filters.overdue" @click="toggleOverdue">
        {{ overdueCount ? tr('지연만 보기 ({n})', { n: overdueCount }) : tr('지연만 보기') }}
      </button>
    </template>
  </ListFilterBar>

  <div class="kanban">
    <div
      class="kanban-col"
      v-for="col in board.columns"
      :key="col.id"
      :class="{ 'drag-over': dragOverColumn === col.id }"
      @dragover.prevent="dragOverColumn = col.id"
      @dragleave="dragOverColumn === col.id && (dragOverColumn = null)"
      @drop="onDropColumn(col.id)"
    >
      <div class="kanban-col-head" :class="{ 'wip-over': isWipExceeded(col) }">
        {{ storedDefault(col.title) }}
        <span>{{ countOf(col.id) }}<template v-if="col.wip"> / {{ col.wip }}</template></span>
      </div>

      <article
        class="kanban-card"
        v-for="c in cardsOf(col.id)"
        :key="c.id"
        :class="{ dragging: dragCardId === c.id, overdue: isOverdue(c) }"
        :data-card="c.id"
        tabindex="0"
        @keydown.enter.self="openCard(c)"
        draggable="true"
        @dragstart="onDragStart(c)"
        @dragend="onDragEnd"
        @drop.stop="onDropCard(c)"
        @click="openCard(c)"
      >
        <div class="kanban-card-top">
          <b>{{ c.title }}</b>
          <span class="prio" :class="c.priority">{{ tr(priorityLabel(c.priority)) }}</span>
        </div>
        <div class="kanban-card-labels">
          <span v-for="l in c.labels" :key="l" class="tag">{{ tr(l) }}</span>
          <span v-if="c.plannerBlock" class="tag">▦ {{ c.plannerBlock }}</span>
        </div>
        <div class="kanban-card-meta">
          <PersonTag v-if="c.assignee" :name="c.assignee" />
          <small v-else style="color: var(--color-muted)">{{ tr('담당자 미정') }}</small>
          <small v-if="c.due" class="figure" :class="{ 'sla-over': isOverdue(c) }">{{ c.due.slice(5) }}</small>
          <small v-if="checklistOf(c).total" class="figure with-icon"><AppIcon name="check" :size="14" />{{ checklistOf(c).done }}/{{ checklistOf(c).total }}<span class="sr-only">{{ tr('체크리스트 완료') }}</span></small>
        </div>
        <div class="kanban-card-move">
          <button class="person-info" :title="tr('왼쪽 컬럼으로')" :aria-label="tr('왼쪽 컬럼으로')" @click.stop="shift(c, -1)">←</button>
          <button class="person-info" :title="tr('오른쪽 컬럼으로')" :aria-label="tr('오른쪽 컬럼으로')" @click.stop="shift(c, 1)">→</button>
        </div>
      </article>

      <button class="kanban-add" @click="openAdd(col.id)">{{ tr('+ 카드 추가') }}</button>
    </div>
  </div>

  <section class="card" style="margin-top: 16px; display: flex; align-items: center; gap: 14px">
    <span>▦</span>
    <p style="margin: 0; flex: 1">
      {{ tr('플래너 연동이 설정된 카드는 카드에 ▦ 시간이 표시돼요. 오늘 플래너에서 같은 시간대 블록과 함께 볼 수 있어요.') }}
    </p>
    <button class="review" style="margin: 0" @click="router.push('/planner')">{{ tr('플래너에서 보기 →') }}</button>
  </section>
  </template>

  <!-- 카드 추가 · 상세 -->
  <TbModal v-if="editing" :title="editing === 'new' ? tr('카드 추가') : tr('카드 상세')" :dirty="JSON.stringify([draft, checklistInput]) !== pristine" @close="editing = null">
    <label class="input-field">{{ tr('제목') }}<input v-model="draft.title" maxlength="200" :placeholder="tr('예: 릴리즈 노트 작성')" autofocus /></label>
    <div class="form-row">
      <label class="input-field">{{ tr('담당자') }}<input v-model="draft.assignee" :placeholder="tr('예: 지수')" /></label>
      <label class="input-field">{{ tr('마감일') }}<input type="date" v-model="draft.due" /></label>
      <label class="input-field">{{ tr('컬럼') }}
        <select v-model="draft.columnId"><option v-for="c in board.columns" :key="c.id" :value="c.id">{{ storedDefault(c.title) }}</option></select>
      </label>
    </div>

    <div class="section-label">{{ tr('우선순위') }}</div>
    <div class="filter" role="radiogroup" :aria-label="tr('우선순위')" @keydown="radioKeys" style="width: fit-content; margin: 6px 0 12px">
      <!-- 저장값이 세 가지 밖이면 선택이 없으므로 첫 항목을 Tab으로 닿게 한다 -->
      <button v-for="(p, i) in PRIORITIES" :key="p.id" type="button" role="radio" :class="{ selected: draft.priority === p.id }" :aria-checked="draft.priority === p.id" :tabindex="draft.priority === p.id || (i === 0 && !PRIORITIES.some((x) => x.id === draft.priority)) ? 0 : -1" @click="draft.priority = p.id">{{ tr(p.label) }}</button>
    </div>

    <div class="section-label">{{ tr('라벨') }}</div>
    <div class="filter" role="group" :aria-label="tr('라벨')" style="width: fit-content; margin: 6px 0 12px">
      <button v-for="l in LABELS" :key="l" type="button" :class="{ selected: draft.labels.includes(l) }" :aria-pressed="draft.labels.includes(l)" @click="toggleDraftLabel(l)">{{ tr(l) }}</button>
    </div>

    <label class="input-field">{{ tr('플래너 타임블록') }}<input v-model="draft.plannerBlock" :placeholder="tr('예: 09:00~11:00 (선택)')" /></label>

    <div class="section-label">{{ tr('체크리스트') }}</div>
    <label class="task" v-for="(item, i) in draft.checklist" :key="i" style="border-bottom: 1px solid var(--color-hairline)">
      <input type="checkbox" v-model="item.done" />
      <span style="flex: 1" :class="{ done: item.done }">{{ item.text }}</span>
      <button class="person-info checklist-delete" type="button" :title="tr('삭제')" :aria-label="tr('삭제')" @click.prevent="removeChecklistItem(i)">×</button>
    </label>
    <div class="form-row checklist-add">
      <input v-model="checklistInput" maxlength="200" :placeholder="tr('항목 추가 후 Enter')" style="flex: 1" @keydown.enter="$event.isComposing || addChecklistItem()" />
      <button class="review" style="margin: 0" @click="addChecklistItem">{{ tr('추가') }}</button>
    </div>

    <p v-if="!canSave" class="form-note">{{ tr('제목을 입력하면 저장할 수 있어요.') }}</p>

    <template #footer>
      <TbButton variant="secondary" @click="editing = null">{{ tr('취소') }}</TbButton>
      <TbButton v-if="editing !== 'new'" variant="ghost" @click="onRemove">{{ tr('삭제') }}</TbButton>
      <TbButton variant="primary" :disabled="!canSave" @click="save">{{ editing === 'new' ? tr('카드 추가하기') : tr('변경 저장') }}</TbButton>
    </template>
  </TbModal>

  <!-- 컬럼 관리 -->
  <TbModal v-if="showColumns" :title="tr('컬럼 관리')" @close="showColumns = false">
    <p class="form-note" style="margin-top: 0">{{ tr('WIP 제한을 0으로 두면 제한 없이 쌓을 수 있어요.') }}</p>
    <SaveStatus :state="boardSaving.state" :mode="boardMode" @retry="saveBoard" />
    <div role="status"><p v-if="boardConflict" class="input-field-help" data-state="error">{{ tr('다른 곳에서 먼저 고쳤어요. 이 창을 닫고 어느 내용을 쓸지 골라 주세요.') }}</p></div>
    <div ref="columnList">
      <div class="column-row" v-for="col in board.columns" :key="col.id">
        <input :value="storedDefault(col.title)" @change="renameColumn(col.id, $event.target.value)" maxlength="200" />
        <label class="wip-field">WIP<input type="number" min="0" max="20" :value="col.wip" @change="setWip(col.id, $event.target.value)" /></label>
        <span class="badge" :class="isWipExceeded(col) ? 'danger' : ''">{{ tr('카드 {n}개', { n: countOf(col.id) }) }}</span>
        <button class="review" style="margin: 0" :disabled="board.columns.length <= 1" @click="onRemoveColumn(col)">{{ tr('삭제') }}</button>
      </div>
    </div>
    <div class="form-row" style="margin-top: 12px">
      <input ref="newColumnInput" v-model="newColumn" maxlength="200" :placeholder="tr('새 컬럼 이름')" style="flex: 1" @keyup.enter="createColumn" />
      <button class="review" style="margin: 0" @click="createColumn">{{ tr('컬럼 추가') }}</button>
    </div>

    <template #footer>
      <TbButton variant="ghost" @click="onReset">{{ tr('보드 초기화') }}</TbButton>
      <TbButton variant="primary" @click="showColumns = false">{{ tr('완료') }}</TbButton>
    </template>
  </TbModal>
</template>
