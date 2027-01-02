<script setup>
import { tr } from '../../store/locale'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import TbModal from '../../design-system/components/TbModal.vue'
import TbButton from '../../design-system/components/TbButton.vue'
import ListFilterBar from '../../components/ListFilterBar.vue'
import PageActions from '../../components/PageActions.vue'
import ConflictCompare from '../../components/ConflictCompare.vue'
import SaveStatus from '../../components/SaveStatus.vue'
import CategorySelect, { newCategory } from '../../components/CategorySelect.vue'
import { categoryText } from '../../store/categories'
import { tbConfirm } from '../../design-system/components/tbConfirm.js'
import { deleteScopeText } from '../../features/records/deleteNotice.mjs'
import { listFocus } from '../../composables/useOverlayFocus.js'
import { session } from '../../features/auth/session.js'
import { saveFailureMessage } from '../../features/records/saveState.mjs'
import { uuid } from '../../utils/uuid.mjs'
import { dayBoundary } from '../../features/records/dayBoundary.mjs'
import { refreshToday } from '../../store/plannerDate'
import { applyTemplate, eventTemplateStore, unsettledApply } from '../../store/eventTemplates'

/** 일정 템플릿 — 자주 쓰는 일정을 저장했다가 새 일정으로 바로 만든다. */
const router = useRouter()
const COLORS = ['mint', 'purple', 'blue', 'amber']

// 로그아웃 상태의 예시 템플릿. 저장하지 않고 실제 일정에도 넣지 않는다
const demoTemplates = ref([
  { id: 1, title: '주간 팀 회의', color: 'purple', category: '업무', duration: 60 },
  { id: 2, title: '병원 정기 검진', color: 'mint', category: '건강', duration: 30 },
  { id: 3, title: '친구 모임', color: 'amber', category: '개인', duration: 120 },
])
const onServer = computed(() => Boolean(session.userId))
const templates = computed(() => (onServer.value ? eventTemplateStore.list.value : demoTemplates.value))
const loading = computed(() => onServer.value && eventTemplateStore.state.loading && !eventTemplateStore.state.loaded)
const loadFailed = computed(() => onServer.value && Boolean(eventTemplateStore.state.error) && !eventTemplateStore.state.loaded)
const notice = ref('')
const failure = ref('')
// 계정이 바뀔 때마다 는다. 앞 계정의 늦은 응답이 새 계정의 창을 닫거나 잠금을 풀지 않게 한다
let epoch = 0
// 응답을 못 받고 다시 저장해도 템플릿이 하나가 되게, 저장이 확인되지 않은 같은 내용은 같은 멱등 키로 보낸다
let unsent = null

const query = ref('')
const filters = ref({ category: '전체' })
const FILTER_GROUPS = computed(() => [
  {
    id: 'category',
    all: '전체',
    options: [{ value: '전체', label: '분류 전체' }, ...[...new Set(templates.value.map((t) => t.category).filter(Boolean))].map((c) => ({ value: c, label: categoryText(c), translated: true }))],
  },
])
const visible = computed(() => {
  const k = query.value.trim()
  return templates.value.filter((t) => {
    if (filters.value.category !== '전체' && t.category !== filters.value.category) return false
    return !k || t.title.includes(k) || Boolean(t.category?.includes(k))
  })
})

/* ---------- 템플릿 추가 / 수정 ---------- */
const editing = ref(null) // 'new' | id
const draft = ref(empty())
const pristine = ref('')
const saving = ref(false)
const editorFailure = ref('') // 페이지의 failure에는 다른 템플릿의 늦은 실패가 들어온다
const editorError = ref(null)
const editorState = computed(() => ({ status: saving.value ? 'saving' : editorFailure.value ? 'failed' : 'idle', message: editorFailure.value, error: editorError.value }))
// 수정 창을 연 때의 템플릿. 저장은 이 version으로 보내 다른 곳의 변경을 모르고 덮어쓰지 않는다(UF-84)
const editingBase = ref(null)
const conflict = ref(null)
const titleInput = ref(null)
const durationInput = ref(null)
let rowFocus = async () => {}
function empty() {
  return { title: '', color: 'mint', category: newCategory('업무'), duration: 60 }
}
// 새 템플릿 창을 연 뒤 목록이 오면 손대지 않은 분류만 맞춘다
watch(() => newCategory('업무'), (name) => {
  if (editing.value !== 'new') return
  const base = JSON.parse(pristine.value)
  if (draft.value.category !== base.category) return
  draft.value.category = name
  pristine.value = JSON.stringify({ ...base, category: name })
})
function openAdd() {
  rowFocus = async () => {} // 앞서 연 수정 창의 복귀 자리를 쓰지 않는다
  editing.value = 'new'
  conflict.value = null
  editorFailure.value = ''
  draft.value = empty()
  pristine.value = JSON.stringify(draft.value)
}
function openEdit(t) {
  // 최신 내용 쓰기로 다시 부를 때는 처음 연 버튼의 자리를 지킨다
  if (!editing.value) rowFocus = listFocus('.tpl-edit', '.list-filter .filter button')
  editing.value = t.id
  editingBase.value = { ...t }
  conflict.value = null
  editorFailure.value = ''
  draft.value = { title: t.title, color: t.color, category: t.category, duration: t.duration }
  pristine.value = JSON.stringify(draft.value)
}
function closeEditor() {
  if (saving.value) return
  editing.value = null
  conflict.value = null
  rowFocus()
}
const canSave = computed(() => Boolean(draft.value.title.trim()) && Number.isInteger(draft.value.duration) && draft.value.duration >= 1 && draft.value.duration <= 1440)
async function save() {
  if (!canSave.value || saving.value || conflict.value) return
  const values = { ...draft.value, title: draft.value.title.trim() }
  if (onServer.value) {
    const mine = epoch
    editorFailure.value = ''
    saving.value = true
    try {
      if (editing.value === 'new') {
        const content = JSON.stringify(values)
        if (unsent?.content !== content) unsent = { content, key: uuid() }
        await eventTemplateStore.create(values, { idempotencyKey: unsent.key })
        unsent = null
      } else await eventTemplateStore.update(editingBase.value, values)
      if (epoch !== mine) return
      editing.value = null
      rowFocus() // 분류를 바꿔 거르기에서 빠지면 다음 항목으로 간다
    } catch (error) {
      if (epoch !== mine) return
      if (error.kind === 'conflict' && error.latest) conflict.value = { latest: error.latest }
      else { editorFailure.value = saveFailureMessage(error); editorError.value = error }
    } finally { if (epoch === mine) saving.value = false }
    return
  }
  if (editing.value === 'new') {
    demoTemplates.value.push({ id: Math.max(0, ...demoTemplates.value.map((t) => t.id)) + 1, ...values })
  } else {
    const target = templates.value.find((t) => t.id === editing.value)
    // 로그인 상태에서 연 창이다. 예시 목록에 없으므로 저장한 것처럼 닫지 않는다
    if (!target) { editorError.value = { kind: 'stale' }; editorFailure.value = saveFailureMessage(editorError.value); return }
    Object.assign(target, values)
  }
  editing.value = null
  rowFocus()
}
// 색 버튼과 비교 화면이 같은 이름을 쓴다. 목록에 없는 색은 저장된 값 그대로 보인다
const colorName = (color) => (COLORS.includes(color) ? tr('{n}번 색', { n: COLORS.indexOf(color) + 1 }) : color ?? '')
const compareRows = computed(() => {
  if (!conflict.value) return []
  const mine = draft.value, latest = conflict.value.latest
  return [
    { label: '템플릿 이름', mine: mine.title.trim(), latest: latest.title },
    { label: '분류', mine: categoryText(mine.category ?? ''), latest: categoryText(latest.category ?? '') },
    { label: '소요 시간(분)', mine: String(mine.duration), latest: String(latest.duration) },
    { label: '색상', mine: colorName(mine.color), latest: colorName(latest.color) },
  ]
})
// 고른 버튼이 비교 화면과 함께 사라지므로 이름 칸으로 포커스를 옮긴다
const focusTitle = () => nextTick(() => titleInput.value?.focus())
// 내 내용으로 다시 저장: 최신 version으로 내 입력을 보낸다. 서버 내용 쓰기: 입력과 작성 중 기준을 최신 값으로 바꾼다
function keepMine() {
  // 보낼 수 없으면 비교 화면을 남기고 고칠 칸으로 간다
  if (!canSave.value) return (draft.value.title.trim() ? durationInput : titleInput).value?.focus()
  editingBase.value = { ...conflict.value.latest }
  conflict.value = null
  focusTitle()
  return save()
}
function useLatest() {
  openEdit(conflict.value.latest)
  focusTitle()
}
async function remove(t) {
  if (!(await tbConfirm({
    tone: onServer.value ? 'destructive' : 'default',
    title: tr('‘{title}’ 템플릿을 삭제할까요?', { title: t.title }),
    description: deleteScopeText(onServer.value ? 'server' : 'demo'),
    confirmLabel: tr('템플릿 삭제'),
  }))) return
  if (onServer.value) {
    failure.value = ''
    try { await eventTemplateStore.remove(t) } catch (error) { failure.value = saveFailureMessage(error) }
  } else demoTemplates.value = demoTemplates.value.filter((x) => x.id !== t.id)
}

/* ---------- 적용: 날짜와 시작 시각을 묻고 일정을 만든다 ---------- */
const applyTarget = ref(null)
const when = ref({ date: '', start: '09:00' })
const applying = ref(false)
const applyFailure = ref('')
const unsure = computed(() => Boolean(applyTarget.value && !applying.value && unsettledApply(applyTarget.value.id)))
const clock = (minutes) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
const endMinutes = computed(() => {
  const [hour, minute] = when.value.start.split(':').map(Number)
  return hour * 60 + minute + (applyTarget.value?.duration ?? 0)
})
const startChosen = computed(() => /^\d\d:\d\d/.test(when.value.start))
// 서버의 일정 템플릿 적용과 같은 기준: 같은 날 안(23:59까지)에 끝나야 한다
const blocked = computed(() => (startChosen.value && endMinutes.value >= 1440 ? tr('자정을 넘겨서 만들 수 없어요. 시작 시각을 앞당기거나 템플릿의 소요 시간을 줄여 주세요.') : ''))
const endTime = computed(() => (startChosen.value && !blocked.value ? clock(endMinutes.value) : ''))
const canApply = computed(() => Boolean(when.value.date && endTime.value))
const preparing = ref('') // 계정 정보를 읽는 중인 템플릿 id
const profileMissing = computed(() => dayBoundary.state.status !== 'ready')
async function openApply(t) {
  if (preparing.value) return
  notice.value = ''; failure.value = ''
  if (!onServer.value) { notice.value = tr('예시 템플릿이라 실제 일정에는 넣지 않았어요. 로그인하면 템플릿을 저장하고 일정을 만들 수 있어요.'); return }
  const mine = epoch
  preparing.value = t.id
  // 하루 시작 시각을 모르면 새벽에 다음 날이 기본값이 된다. 못 읽었으면 날짜를 비워 직접 고르게 한다
  await dayBoundary.settled()
  if (dayBoundary.state.status !== 'ready') await dayBoundary.load()
  if (epoch !== mine) return
  preparing.value = ''
  const held = unsettledApply(t.id)
  applyFailure.value = ''
  when.value = { date: held?.startDate ?? (profileMissing.value ? '' : refreshToday()), start: held?.startTime ?? '09:00' }
  applyTarget.value = { ...t }
}
function closeApply() {
  if (!applying.value) applyTarget.value = null
}
let alive = true
onBeforeUnmount(() => { alive = false })
async function confirmApply() {
  const t = applyTarget.value, mine = epoch
  if (!t || applying.value || !canApply.value) return
  const { date, start } = when.value
  applying.value = true
  applyFailure.value = ''
  try {
    // 템플릿 색 이름은 일정이 받는 색 값이 아니라서 보내지 않는다
    const event = await applyTemplate(t.id, { title: t.title, category: t.category ?? '', startDate: date, endDate: date, startTime: start, endTime: endTime.value })
    if (!alive || epoch !== mine) return
    applyTarget.value = null
    await router.push({ path: '/events', query: { id: event.id } })
  } catch (error) {
    // 결과를 모르면 저장하지 못했다고 하지 않고 창의 안내(unsure)로 알린다
    if (epoch === mine && !unsettledApply(t.id)) applyFailure.value = saveFailureMessage(error)
  } finally { if (epoch === mine) applying.value = false }
}

// 앞 계정의 창·입력·안내를 바로 비운다
watch(() => session.userId, () => {
  epoch++
  editing.value = null; conflict.value = null; applyTarget.value = null
  saving.value = false; applying.value = false; preparing.value = ''
  notice.value = ''; failure.value = ''
  query.value = ''; filters.value = { category: '전체' }
}, { flush: 'sync' })
</script>

<template>
  <div class="page-tools">
    <span class="form-note" style="margin: 0">{{ tr('자주 만드는 일정을 저장해두세요') }}</span>
    <span></span>
    <PageActions><button class="primary" @click="openAdd">{{ tr('+ 템플릿 저장') }}</button></PageActions>
  </div>

  <template v-if="!onServer">
    <p class="sample-label">{{ tr('지금 보이는 템플릿은 시연용 예시예요. 바꾼 내용은 저장되지 않아요. 로그인하면 계정에 저장하고 템플릿으로 일정을 만들 수 있어요.') }}</p>
  </template>
  <p v-if="notice" class="input-field-help" role="status">{{ notice }}</p>
  <p v-if="failure" class="input-field-help" data-state="error" role="alert">{{ tr(failure) }}</p>

  <ListFilterBar
    v-model:query="query"
    v-model:filters="filters"
    :groups="FILTER_GROUPS"
    :placeholder="tr('템플릿 이름·분류 검색')"
    :result-count="visible.length"
    :total-count="templates.length"
  />

  <section class="card list">
    <div class="list-head" style="grid-template-columns: 1.8fr .8fr .8fr 1.4fr">
      <span>{{ tr('템플릿') }}</span><span>{{ tr('분류') }}</span><span>{{ tr('소요') }}</span><span>{{ tr('관리') }}</span>
    </div>
    <div class="row" style="grid-template-columns: 1.8fr .8fr .8fr 1.4fr" v-for="t in visible" :key="t.id">
      <label><i :class="['tpl-dot', t.color]"></i>{{ t.title }}</label>
      <span><span v-if="t.category" class="tag">{{ categoryText(t.category) }}</span></span>
      <span class="figure">{{ tr('{n}분', { n: t.duration }) }}</span>
      <span style="display: flex; gap: 6px">
        <button class="review" style="margin: 0" :aria-busy="preparing === t.id ? 'true' : undefined" :aria-disabled="preparing ? 'true' : undefined" @click="openApply(t)">{{ preparing === t.id ? tr('적용하는 중') : tr('적용') }}</button>
        <button class="review tpl-edit" style="margin: 0" @click="openEdit(t)">{{ tr('수정') }}</button>
        <button class="review" style="margin: 0" @click="remove(t)">{{ tr('삭제') }}</button>
      </span>
    </div>
    <p v-if="loading" class="input-field-help" role="status">{{ tr('템플릿을 불러오는 중이에요.') }}</p>
    <div v-else-if="loadFailed" class="empty-state" role="status"><p>{{ tr('템플릿을 불러오지 못했어요. 연결을 확인하고 다시 시도해 주세요.') }}</p><button type="button" class="button-secondary" @click="eventTemplateStore.reload()">{{ tr('다시 시도') }}</button></div>
    <p v-else-if="!templates.length" class="empty-state" role="status">{{ tr('저장된 템플릿이 없어요. \'+ 템플릿 저장\'으로 자주 쓰는 일정을 저장해 보세요.') }}</p>
    <p v-else-if="!visible.length" class="empty-state" role="status">{{ tr('조건에 맞는 템플릿이 없어요. 검색어를 바꾸거나 \'+ 템플릿 저장\'으로 만들어 보세요.') }}</p>
  </section>

  <TbModal v-if="editing" :title="editing === 'new' ? tr('템플릿 저장') : tr('템플릿 수정')" :locked="saving" :dirty="!saving && JSON.stringify(draft) !== pristine" @close="closeEditor">
    <p v-if="!onServer" class="sample-label">{{ tr('지금 보이는 템플릿은 시연용 예시예요. 바꾼 내용은 저장되지 않아요. 로그인하면 계정에 저장하고 템플릿으로 일정을 만들 수 있어요.') }}</p>
    <label class="input-field">{{ tr('템플릿 이름') }}<input ref="titleInput" v-model="draft.title" :placeholder="tr('예: 주간 팀 회의')" autofocus /></label>
    <div class="form-row">
      <label class="input-field">{{ tr('분류') }}<CategorySelect v-model="draft.category" :saved="editing === 'new' ? undefined : editingBase?.category ?? ''" /></label>
      <label class="input-field">{{ tr('소요 시간(분)') }}<input ref="durationInput" type="number" min="1" max="1440" step="1" v-model.number="draft.duration" /></label>
    </div>
    <div class="input-field" role="group" :aria-label="tr('색상')">
      {{ tr('색상') }}
      <div class="swatch-row">
        <button v-for="c in COLORS" :key="c" type="button" class="cat-swatch tpl-dot" :class="[c, { picked: draft.color === c }]" :aria-label="colorName(c)" :aria-pressed="draft.color === c" @click="draft.color = c"></button>
      </div>
    </div>
    <p v-if="!canSave" class="form-note">{{ tr('이름을 입력하고 소요 시간을 1분에서 1440분 사이의 정수로 정해 주세요.') }}</p>
    <SaveStatus :state="editorState" @retry="save" />
    <ConflictCompare v-if="conflict" :rows="compareRows" :busy="saving" @keep-mine="keepMine" @use-latest="useLatest" />

    <template #footer>
      <TbButton variant="secondary" :disabled="saving" @click="closeEditor">{{ tr('취소') }}</TbButton>
      <TbButton variant="primary" :disabled="!canSave || !!conflict" :loading="saving" @click="save">{{ editing === 'new' ? tr('저장하기') : tr('변경 저장') }}</TbButton>
    </template>
  </TbModal>

  <TbModal v-if="applyTarget" size="sm" :title="tr('‘{title}’ 일정 만들기', { title: applyTarget.title })" :locked="applying" @close="closeApply">
    <div class="form-row">
      <label class="input-field">{{ tr('날짜') }}<input v-model="when.date" type="date" autofocus /></label>
      <label class="input-field">{{ tr('시작 시각') }}<input v-model="when.start" type="time" /></label>
    </div>
    <p v-if="blocked" class="input-field-help" data-state="error" role="alert">{{ blocked }}</p>
    <p v-else-if="endTime" class="input-field-help" role="status">{{ tr('끝나는 시각 {time}', { time: endTime }) }}</p>
    <p v-if="!when.date" class="input-field-help">{{ profileMissing ? tr('계정 정보를 불러오지 못해 날짜를 채우지 않았어요. 날짜를 골라 주세요.') : tr('날짜를 골라 주세요.') }}</p>
    <p v-if="unsure" class="input-field-help" data-state="error" role="alert">{{ tr('앞서 보낸 일정이 만들어졌는지 확인하지 못했어요. 다시 누르면 지금 고른 날짜와 시각으로 일정 하나만 남아요.') }}</p>
    <p v-if="applyFailure" class="input-field-help" data-state="error" role="alert">{{ tr(applyFailure) }}</p>
    <template #footer>
      <TbButton variant="secondary" :disabled="applying" @click="closeApply">{{ tr('취소') }}</TbButton>
      <TbButton variant="primary" :disabled="!canApply" :loading="applying" @click="confirmApply">{{ tr('일정 만들기') }}</TbButton>
    </template>
  </TbModal>
</template>
