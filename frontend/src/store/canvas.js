// 프로젝트 캔버스 보드. 로그인하면 계정(/api/planner/canvas)에, 로그아웃이면 이 브라우저에 저장한다(IMP-045).
import { computed, reactive, ref, shallowRef, watch } from 'vue'
import { ownSignOut, session, sessionNotice } from '../features/auth/session.js'
import { dayBoundary } from '../features/records/dayBoundary.mjs'
import { createSingleDocStore } from '../features/records/resumeStore.mjs'
import { createSaveState } from '../features/records/saveState.mjs'
import { tbConfirm } from '../design-system/components/tbConfirm.js'
import { tr } from './locale'

/**
 * 컬럼(상태) × 카드(작업).
 * 카드는 담당자·마감·우선순위·라벨·체크리스트·플래너 연동을 갖고,
 * 컬럼은 WIP 제한을 둘 수 있다.
 */
const STORAGE_KEY = 'timeflow.canvas.v1'

export const PRIORITIES = [
  { id: 'high', label: '높음', rank: 3 },
  { id: 'normal', label: '보통', rank: 2 },
  { id: 'low', label: '낮음', rank: 1 },
]
export const LABELS = ['기획', '디자인', '개발', 'QA', '문서']

const defaultColumns = () => [
  { id: 'todo', title: '할 일', wip: 0 },
  { id: 'doing', title: '진행중', wip: 3 },
  { id: 'review', title: '검토', wip: 2 },
  { id: 'done', title: '완료', wip: 0 },
]
const demoCards = () => [
  { id: 1, columnId: 'todo', title: '화면 목록서 정리', assignee: '김지수', due: '2026-09-10', priority: 'normal', labels: ['기획'], checklist: [{ text: '도메인별 분류', done: true }, { text: '누락 화면 확인', done: false }], plannerBlock: '', order: 1 },
  { id: 2, columnId: 'todo', title: '아이콘 세트 조사', assignee: '이서연', due: '', priority: 'low', labels: ['디자인'], checklist: [], plannerBlock: '', order: 2 },
  { id: 3, columnId: 'todo', title: '경쟁 앱 벤치마크', assignee: '박민준', due: '2026-09-08', priority: 'normal', labels: ['기획'], checklist: [], plannerBlock: '', order: 3 },
  { id: 4, columnId: 'doing', title: '디자인 시스템 정의', assignee: '김지수', due: '2026-09-06', priority: 'high', labels: ['디자인'], checklist: [{ text: '토큰 정의', done: true }, { text: '컴포넌트 상태', done: true }, { text: '문서화', done: false }], plannerBlock: '09:00~11:00', order: 1 },
  { id: 5, columnId: 'doing', title: '타임바 컴포넌트 구현', assignee: '박민준', due: '2026-08-28', priority: 'high', labels: ['개발'], checklist: [], plannerBlock: '', order: 2 },
  { id: 6, columnId: 'review', title: '홈 대시보드 QA', assignee: '최지우', due: '2026-09-12', priority: 'normal', labels: ['QA'], checklist: [], plannerBlock: '', order: 1 },
  { id: 7, columnId: 'done', title: '라우팅 셋업', assignee: '박민준', due: '2026-08-10', priority: 'normal', labels: ['개발'], checklist: [], plannerBlock: '', order: 1 },
  { id: 8, columnId: 'done', title: 'API 명세 초안', assignee: '김지수', due: '2026-08-14', priority: 'normal', labels: ['문서'], checklist: [], plannerBlock: '', order: 2 },
]
const seed = () => ({ columns: defaultColumns(), cards: demoCards() })

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : null
    if (!parsed?.columns?.length || !Array.isArray(parsed.cards)) return null
    return parsed
  } catch {
    return null
  }
}

const onServer = () => Boolean(session.userId)
export const boardMode = computed(() => (onServer() ? 'server' : 'local'))
const localBoard = reactive(load() ?? seed())
const accountBoard = reactive({ columns: [], cards: [] })
const current = () => (onServer() ? accountBoard : localBoard)
/** 지금 저장 방식의 보드. 계정 보드와 이 브라우저의 보드는 따로 두고 섞지 않는다. */
export const board = {
  get columns() { return current().columns }, set columns(value) { current().columns = value },
  get cards() { return current().cards }, set cards(value) { current().cards = value },
}

/* ---------------- 저장 ---------------- */
const doc = createSingleDocStore({ path: '/api/planner/canvas', fields: ['columns', 'cards'], empty: () => ({ columns: [], cards: [] }) })
/** 계정 보드를 쓸 수 있는가. 불러오기 전이나 실패했을 때 빈 보드로 보이지 않게 한다. */
export const boardStatus = computed(() => {
  if (!onServer()) return 'ready'
  if (doc.state.error) return 'failed'
  return doc.state.loaded && !doc.state.loading ? 'ready' : 'loading'
})
// 계정이 바뀌면 새로 만든다. 앞 계정의 늦은 결과는 버려진 상태에만 적힌다
export const boardSaving = shallowRef(createSaveState())
export const boardConflict = computed(() => (boardSaving.value.state.status === 'conflict' ? boardSaving.value.state.error : null))

/** 계정에 아직 저장되지 않은 변경이 있는가. 로그아웃하면 보드를 비우므로 먼저 묻는다. */
const savingUnfinished = () => ['saving', 'failed', 'conflict'].includes(boardSaving.value.state.status)
export const boardUnsaved = computed(() => onServer() && savingUnfinished())
// 탭을 닫거나 새로 고칠 때 저장하지 못한 변경이 있을 때만 브라우저가 묻게 한다(IMP-046)
function askBeforeLeaving(event) {
  event.preventDefault()
  event.returnValue = true // Chrome 118까지는 이 값이 있어야 묻는다
}
if (typeof window !== 'undefined') watch(boardUnsaved, (unsaved) => window[unsaved ? 'addEventListener' : 'removeEventListener']('beforeunload', askBeforeLeaving), { flush: 'sync' })
export const confirmBoardSignOut = async () => !boardUnsaved.value || tbConfirm({
  tone: 'destructive',
  title: tr('저장하지 못한 캔버스 변경이 있어요. 로그아웃할까요?'),
  description: tr('로그아웃하면 아직 계정에 저장되지 않은 프로젝트 캔버스의 변경이 사라지고 되돌릴 수 없어요.'),
  confirmLabel: tr('로그아웃'),
})

const wipValue = (value) => Math.min(500, Math.max(0, Math.round(Number(value) || 0)))
/** 서버 형식(문자열 ID, 정수 WIP, 정해진 필드)으로 맞춘다. 서버에서 온 카드에 빠진 선택 값도 채운다. */
const accountShape = ({ columns, cards }) => ({
  columns: columns.map((c) => ({ id: String(c.id), title: c.title, wip: wipValue(c.wip) })),
  cards: cards.map((c) => ({
    id: String(c.id), columnId: String(c.columnId), title: c.title, assignee: c.assignee ?? '', due: c.due ?? '', priority: c.priority ?? 'normal',
    labels: [...(c.labels ?? [])], checklist: (c.checklist ?? []).map((i) => ({ text: i.text, done: Boolean(i.done) })), plannerBlock: c.plannerBlock ?? '', order: c.order,
  })),
})
// 한 번도 저장하지 않은 계정 보드는 기본 컬럼만 보인다. 시연 카드는 계정에 올리지 않는다
const showAccount = ({ columns, cards }) => Object.assign(accountBoard, accountShape({ columns: columns.length ? columns : defaultColumns(), cards }))

/** 계정 보드를 불러온다. 저장하지 못한 변경이 있으면 덮어쓰지 않는다. */
export async function loadBoard() {
  if (!onServer() || doc.state.loading || boardUnsaved.value) return
  const user = session.userId
  await doc.load()
  if (session.userId === user && boardStatus.value === 'ready') showAccount(doc.state.value)
}
// 요청은 한 번에 하나만 보낸다. 보내는 동안 바뀌면 끝난 뒤 마지막 상태를 한 번 더 보낸다(같은 version을 두 번 보내 스스로 충돌하지 않게)
let again = false
export async function saveBoard() {
  const saving = boardSaving.value
  if (saving.state.status === 'saving') { again = true; return }
  let result
  do {
    again = false
    result = await saving.run(() => doc.save(accountShape(accountBoard)))
  } while (again && result.ok && saving === boardSaving.value)
}
/** 충돌에서 고른다. 고르기 전에는 바꾼 내용을 보내지 않는다(persist). */
export function keepMyBoard() {
  const { latest, latestVersion } = boardConflict.value
  doc.adopt(latest, latestVersion)
  return saveBoard()
}
export function useLatestBoard() {
  const { latest, latestVersion } = boardConflict.value
  doc.adopt(latest, latestVersion)
  showAccount(latest)
  boardSaving.value.reset()
}

function writeLocal() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ columns: localBoard.columns, cards: localBoard.cards }))
  } catch {
    // 저장할 수 없는 환경 — 세션 내 상태만 유지
  }
}
function persist() {
  if (!onServer()) writeLocal()
  else if (!boardConflict.value) void saveBoard()
}

/* ---------------- 이 브라우저의 보드를 계정으로 옮기기 ---------------- */
const demo = new Map(demoCards().map((card) => [card.id, card]))
// 순서는 다른 카드를 옮겨도 바뀌므로 고친 것으로 보지 않는다
const isDemoCard = (card) => Object.entries(demo.get(card.id) ?? { id: null }).every(([key, value]) => key === 'order' || JSON.stringify(value) === JSON.stringify(card[key]))
const shapeOfColumns = (columns) => JSON.stringify(accountShape({ columns, cards: [] }).columns)
const myColumns = computed(() => shapeOfColumns(localBoard.columns) !== shapeOfColumns(defaultColumns()))
const myCards = computed(() => localBoard.cards.filter((card) => !isDemoCard(card)))
const movingBoard = () => accountShape({ columns: localBoard.columns, cards: myCards.value })
const sameBoard = (saved) => JSON.stringify(accountShape(saved)) === JSON.stringify(movingBoard())
// 같은 보드가 이미 있으면 앞서 옮긴 응답만 잃은 것이다
const boardTaken = () => doc.state.version > 0 && !sameBoard(doc.state.value)
/** 보드는 계정에 하나라 한 번에 옮긴다. 건수는 카드 수이고, 카드 없이 컬럼만 고쳤으면 컬럼 구성 1건으로 센다(DEC-107). */
export const canvasMigration = {
  kind: 'canvas', seeds: [], fields: [],
  get label() { return myCards.value.length ? '프로젝트 캔버스 카드' : '프로젝트 캔버스 컬럼 구성' },
  local: computed(() => (myCards.value.length || myColumns.value ? [{ id: 'default' }] : [])),
  count: () => myCards.value.length || Number(myColumns.value),
  pending: () => boardStatus.value === 'loading',
  overlaps: boardTaken,
  get keptText() {
    return myCards.value.length ? '계정에 이미 보드가 있어서 프로젝트 캔버스 카드 {n}건은 옮기지 않고 이 브라우저에 그대로 둬요.'
      : '계정에 이미 보드가 있어서 프로젝트 캔버스 컬럼 구성은 옮기지 않고 이 브라우저에 그대로 둬요.'
  },
  async adopt() {
    // 창이 떠 있는 동안 계정 보드에 만든 카드를 덮어쓰지 않는다
    if (boardTaken()) throw Object.assign(new Error('계정에 이미 보드가 있어요.'), { kind: 'kept' })
    if (boardUnsaved.value) throw Object.assign(new Error('저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.'), { kind: 'busy' })
    try {
      if (!doc.state.version) await doc.save(movingBoard())
    } catch (error) {
      if (error.kind !== 'conflict') throw error
      doc.adopt(error.latest, error.latestVersion)
      showAccount(error.latest)
      if (!sameBoard(error.latest)) throw Object.assign(error, { kind: 'kept' })
    }
    showAccount(doc.state.value)
    // 고치지 않은 시연 카드는 모두 기본 컬럼에 있다
    Object.assign(localBoard, { columns: defaultColumns(), cards: localBoard.cards.filter(isDemoCard) })
    writeLocal()
  },
}

/* ---------------- 조회 ---------------- */
const noFilters = () => ({ query: '', assignee: '전체', label: '전체', priority: '전체', overdue: false })
export const filters = ref(noFilters())
// 앞 계정의 보드·거르기 값을 바로 비우고 새 계정의 보드를 불러온다
watch(() => session.userId, () => {
  // 세션 만료·다른 창 로그아웃·로그아웃 없는 계정 전환은 물을 수 없다. 내용은 남기지 않고 사라진 사실만 알린다(DEC-103)
  sessionNotice.lostBoard = savingUnfinished() && !ownSignOut.active
  Object.assign(accountBoard, { columns: [], cards: [] })
  boardSaving.value = createSaveState()
  filters.value = noFilters()
  void loadBoard()
}, { flush: 'sync', immediate: true })

export function isOverdue(card) {
  return Boolean(card.due) && card.due < dayBoundary.today() && card.columnId !== 'done'
}
export function matchesFilter(card) {
  const f = filters.value
  const k = f.query.trim()
  if (k && !card.title.includes(k) && !(card.assignee ?? '').includes(k) && !card.labels.some((l) => l.includes(k))) return false
  if (f.assignee !== '전체' && card.assignee !== f.assignee) return false
  if (f.label !== '전체' && !card.labels.includes(f.label)) return false
  if (f.priority !== '전체' && card.priority !== f.priority) return false
  if (f.overdue && !isOverdue(card)) return false
  return true
}
export function cardsOf(columnId) {
  return board.cards
    .filter((c) => c.columnId === columnId && matchesFilter(c))
    .sort((a, b) => a.order - b.order)
}
export function countOf(columnId) {
  return board.cards.filter((c) => c.columnId === columnId).length
}
export function isWipExceeded(column) {
  return column.wip > 0 && countOf(column.id) > column.wip
}
export const assignees = computed(() => [...new Set(board.cards.map((c) => c.assignee).filter(Boolean))])

export const progress = computed(() => {
  const total = board.cards.length
  const done = board.cards.filter((c) => c.columnId === 'done').length
  return { total, done, pct: total ? Math.round((done / total) * 100) : 0 }
})
export const overdueCount = computed(() => board.cards.filter(isOverdue).length)

export function checklistOf(card) {
  const list = card.checklist ?? []
  return { done: list.filter((i) => i.done).length, total: list.length }
}

/* ---------------- 변경 ---------------- */
function nextOrder(columnId) {
  const list = board.cards.filter((c) => c.columnId === columnId)
  return list.length ? Math.max(...list.map((c) => c.order)) + 1 : 1
}

export function addCard(data) {
  const id = Math.max(0, ...board.cards.map((c) => Number(c.id) || 0)) + 1
  const card = {
    id: onServer() ? String(id) : id,
    columnId: data.columnId,
    title: data.title.trim(),
    assignee: (data.assignee ?? '').trim(),
    due: data.due ?? '',
    priority: data.priority ?? 'normal',
    labels: data.labels ?? [],
    checklist: data.checklist ?? [],
    plannerBlock: data.plannerBlock ?? '',
    order: nextOrder(data.columnId),
  }
  board.cards.push(card)
  persist()
  return card
}
export function updateCard(id, patch) {
  const card = board.cards.find((c) => c.id === id)
  if (!card) return null
  Object.assign(card, patch)
  persist()
  return card
}
export function removeCard(id) {
  board.cards = board.cards.filter((c) => c.id !== id)
  persist()
}
/** 카드를 다른 컬럼(또는 같은 컬럼 내 다른 위치)으로 옮긴다 */
export function moveCard(cardId, toColumnId, beforeCardId = null) {
  const card = board.cards.find((c) => c.id === cardId)
  if (!card) return false
  card.columnId = toColumnId
  const siblings = board.cards
    .filter((c) => c.columnId === toColumnId && c.id !== cardId)
    .sort((a, b) => a.order - b.order)
  const index = beforeCardId ? siblings.findIndex((c) => c.id === beforeCardId) : siblings.length
  const at = index < 0 ? siblings.length : index
  siblings.splice(at, 0, card)
  siblings.forEach((c, i) => (c.order = i + 1))
  persist()
  return true
}
export function addColumn(title) {
  const name = title.trim()
  if (!name) return null
  const id = 'col' + Date.now()
  board.columns.push({ id, title: name, wip: 0 })
  persist()
  return id
}
export function renameColumn(columnId, title) {
  const col = board.columns.find((c) => c.id === columnId)
  if (!col || !title.trim()) return
  col.title = title.trim()
  persist()
}
export function setWip(columnId, wip) {
  const col = board.columns.find((c) => c.id === columnId)
  if (!col) return
  col.wip = wipValue(wip)
  persist()
}
/** 컬럼을 지우면 그 안의 카드도 함께 사라진다 */
export function removeColumn(columnId) {
  board.columns = board.columns.filter((c) => c.id !== columnId)
  board.cards = board.cards.filter((c) => c.columnId !== columnId)
  persist()
}
export function toggleChecklistItem(card, index) {
  const item = card.checklist?.[index]
  if (!item) return
  item.done = !item.done
  persist()
}
export function resetBoard() {
  const fresh = onServer() ? { columns: defaultColumns(), cards: [] } : seed()
  board.columns = fresh.columns
  board.cards = fresh.cards
  persist()
}
