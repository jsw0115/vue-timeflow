<script setup>
import { tr } from '../../store/locale'
import { ref, computed, nextTick, onMounted, watch } from 'vue'
import { useRouter } from 'vue-router'
import TbModal from '../../design-system/components/TbModal.vue'
import TbButton from '../../design-system/components/TbButton.vue'
import PageActions from '../../components/PageActions.vue'
import ConflictCompare from '../../components/ConflictCompare.vue'
import { saveResult } from '../../features/records/resend.mjs'
import { refillEditor, useKeptDraft } from '../../features/records/useKeptDraft.mjs'
import KeptNotice from '../../components/KeptNotice.vue'
import SaveStatus from '../../components/SaveStatus.vue'
import { listFocus } from '../../composables/useOverlayFocus.js'
import { session } from '../../features/auth/session.js'
import { apiRequest } from '../../features/auth/apiRequest.js'
import { saveFailureMessage } from '../../features/records/saveState.mjs'
import { dayBoundary } from '../../features/records/dayBoundary.mjs'
import { refreshToday } from '../../store/plannerDate'
import { plannerTemplateStore } from '../../store/plannerTemplates'
import { tbConfirm } from '../../design-system/components/tbConfirm.js'
import { deleteScopeText } from '../../features/records/deleteNotice.mjs'
import { loadPublicContent, parseTemplateText, publicTemplates } from '../../features/content/publicContent.mjs'

/** 플래너 템플릿 — 자주 쓰는 하루 구성을 저장했다가 오늘에 적용한다. */
const router = useRouter()
const COLORS = ['mint', 'purple', 'blue', 'amber']

// 로그아웃 상태의 예시 템플릿. 저장하지 않고 실제 플래너에도 넣지 않는다
const demoTemplates = ref([
  {
    id: 1, title: '출근 루틴 세트', color: 'purple', uses: 28,
    blocks: [
      { time: '07:00', title: '아침 스트레칭' },
      { time: '09:00', title: '팀 스탠드업' },
      { time: '10:00', title: '집중 개발' },
      { time: '12:00', title: '점심 휴식' },
    ],
  },
  {
    id: 2, title: '주말 자기계발', color: 'blue', uses: 15,
    blocks: [
      { time: '09:30', title: '독서 1시간' },
      { time: '11:00', title: '사이드 프로젝트' },
      { time: '14:00', title: '온라인 강의' },
      { time: '16:00', title: '산책' },
      { time: '20:00', title: '주간 회고' },
      { time: '21:00', title: '다음 주 계획' },
    ],
  },
  {
    id: 3, title: '운동 집중 데이', color: 'mint', uses: 9,
    blocks: [{ time: '06:30', title: '러닝 5km' }, { time: '18:00', title: '웨이트' }, { time: '21:30', title: '스트레칭' }],
  },
  {
    id: 4, title: '마감 스프린트', color: 'amber', uses: 4,
    blocks: [
      { time: '09:00', title: '우선순위 정리' }, { time: '09:30', title: '집중 블록 1' },
      { time: '13:00', title: '집중 블록 2' }, { time: '16:00', title: '리뷰 반영' }, { time: '18:00', title: '배포 점검' },
    ],
  },
])
// 로그인하면 계정 템플릿(서버)을 쓰고, 관리자가 공개한 공용 템플릿을 가져올 수 있다(Q-29)
const onServer = computed(() => Boolean(session.userId))
const templates = computed(() => (onServer.value ? plannerTemplateStore.list.value : demoTemplates.value))
const activeId = ref(1)
const active = computed(() => templates.value.find((t) => t.id === activeId.value) ?? templates.value[0])
const applied = ref('')
const failure = ref('')
const shared = ref([])
const sharedStatus = ref('idle')
async function loadShared() {
  if (!onServer.value) { shared.value = []; sharedStatus.value = 'idle'; return }
  sharedStatus.value = 'loading'
  try { shared.value = publicTemplates(await loadPublicContent(apiRequest)); sharedStatus.value = 'ready' } catch { sharedStatus.value = 'error' }
}
onMounted(loadShared)
watch(() => session.userId, loadShared)
async function importShared(t) {
  failure.value = ''
  try {
    const row = await plannerTemplateStore.create({ title: t.title, color: 'mint', blocks: t.blocks })
    activeId.value = row?.id ?? activeId.value
    applied.value = tr('‘{title}’를 내 템플릿으로 가져왔어요.', { title: t.title })
  } catch (error) { failure.value = saveFailureMessage(error) }
}

/* ---------- 템플릿 추가 / 수정 ---------- */
const editing = ref(null) // 'new' | id
const draft = ref({ title: '', color: 'mint', blockText: '' })
const pristine = ref('')
const saving = ref(false)
const editorFailure = ref('') // 페이지의 failure에는 다른 템플릿의 늦은 실패가 들어온다
const editorError = ref(null)
const editorState = computed(() => ({ status: saving.value ? 'saving' : editorFailure.value ? 'failed' : 'idle', message: editorFailure.value, error: editorError.value }))
// 수정 창을 연 때의 템플릿. 저장은 이 version으로 보내 다른 곳의 변경을 모르고 덮어쓰지 않는다(UF-84)
const editingBase = ref(null)
const conflict = ref(null)
const titleInput = ref(null)
const blocksInput = ref(null)
const linesOf = (blocks) => blocks.map((b) => b.time + ' ' + b.title).join('\n')
let rowFocus = () => {}

function openAdd() {
  rowFocus = () => {} // 앞서 연 수정 창의 복귀 자리를 쓰지 않는다
  editing.value = 'new'
  draft.value = { title: '', color: 'mint', blockText: tr('07:00 아침 스트레칭\n09:00 집중 블록') }
  pristine.value = JSON.stringify(draft.value)
  editorFailure.value = ''
}
function openEdit(t) {
  // 최신 내용 쓰기로 다시 부를 때는 처음 연 버튼의 자리를 지킨다
  if (!editing.value) rowFocus = listFocus('.tpl-edit', '.tpl-add')
  editing.value = t.id
  editingBase.value = { ...t }
  conflict.value = null
  draft.value = {
    title: t.title,
    color: t.color,
    blockText: linesOf(t.blocks),
  }
  pristine.value = JSON.stringify(draft.value)
  editorFailure.value = ''
}
function closeEditor() {
  if (saving.value) return
  editing.value = null
  conflict.value = null
  rowFocus()
}
/** "07:00 아침 스트레칭" 형태의 각 줄을 타임블록으로 바꾼다. 서버는 시각이 있는 줄만 받는다 */
const draftBlocks = computed(() => parseTemplateText(draft.value.blockText))
const hasInvalid = computed(() => draftBlocks.value.some((b) => !b.valid))
const canSave = computed(() => draft.value.title.trim() && draftBlocks.value.length > 0 && !(onServer.value && hasInvalid.value))
const blocksOf = () => draftBlocks.value.map(({ time, title }) => ({ time, title }))

async function save() {
  if (!canSave.value || saving.value || conflict.value) return
  const blocks = blocksOf()
  if (onServer.value) {
    editorFailure.value = ''
    const finish = keptDraft.begin()
    saving.value = true
    try {
      const values = { title: draft.value.title.trim(), color: draft.value.color, blocks }
      if (editing.value === 'new') { const row = await plannerTemplateStore.create(values); activeId.value = row?.id ?? activeId.value }
      else await plannerTemplateStore.update(editingBase.value, values)
      finish('saved')
      editing.value = null
      rowFocus()
    } catch (error) {
      finish(saveResult(error))
      if (error.kind === 'conflict' && error.latest) conflict.value = { latest: error.latest }
      else { editorFailure.value = saveFailureMessage(error); editorError.value = error }
    } finally { saving.value = false }
    return
  }
  if (editing.value === 'new') {
    const id = Math.max(0, ...demoTemplates.value.map((t) => t.id)) + 1
    demoTemplates.value.push({ id, title: draft.value.title.trim(), color: draft.value.color, uses: 0, blocks })
    activeId.value = id
  } else {
    const target = templates.value.find((t) => t.id === editing.value)
    // 로그인 상태에서 연 창이다. 예시 목록에 없으므로 저장한 것처럼 닫지 않는다
    if (!target) { editorError.value = { kind: 'stale' }; editorFailure.value = saveFailureMessage(editorError.value); return }
    Object.assign(target, { title: draft.value.title.trim(), color: draft.value.color, blocks })
  }
  editing.value = null
}
// 색 버튼과 비교 화면이 같은 이름을 쓴다. 목록에 없는 색은 저장된 값 그대로 보인다
const colorName = (color) => (COLORS.includes(color) ? tr('{n}번 색', { n: COLORS.indexOf(color) + 1 }) : color ?? '')
const compareRows = computed(() => {
  if (!conflict.value) return []
  const mine = draft.value, latest = conflict.value.latest
  return [
    { label: '템플릿 이름', mine: mine.title.trim(), latest: latest.title },
    { label: '색상', mine: colorName(mine.color), latest: colorName(latest.color) },
    { label: '타임블록', mine: linesOf(draftBlocks.value), latest: linesOf(latest.blocks) },
  ]
})
// 고른 버튼이 비교 화면과 함께 사라지므로 이름 칸으로 포커스를 옮긴다
const focusTitle = () => nextTick(() => titleInput.value?.focus())
// 내 내용으로 다시 저장: 최신 version으로 내 입력을 보낸다. 서버 내용 쓰기: 입력과 작성 중 기준을 최신 값으로 바꾼다
function keepMine() {
  // 보낼 수 없으면 비교 화면을 남기고 고칠 칸으로 간다
  if (!canSave.value) return (draft.value.title.trim() ? blocksInput : titleInput).value?.focus()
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
const keptDraft = useKeptDraft('plannertemplate', {
  id: () => (editing.value === 'new' ? null : editing.value ?? undefined),
  path: () => '/planner/templates',
  label: () => draft.value.title.trim() || tr('제목 없음'),
  read: () => (JSON.stringify(draft.value) === pristine.value ? null : { data: draft.value, base: editing.value === 'new' ? null : editingBase.value }),
  ready: () => plannerTemplateStore.state.loaded,
  fill(entry) {
    if (entry.base) return refillEditor(entry, { rows: templates.value, open: openEdit, draft, conflict, close: closeEditor })
    openAdd()
    draft.value = entry.data
    return true
  },
  clear() {
    editing.value = conflict.value = null
    draft.value = { title: '', color: 'mint', blockText: '' }
  },
  guard: true,
})
async function remove(t) {
  if (!(await tbConfirm({
    tone: onServer.value ? 'destructive' : 'default',
    title: tr('‘{title}’ 템플릿을 삭제할까요?', { title: t.title }),
    description: deleteScopeText(onServer.value ? 'server' : 'demo'),
    confirmLabel: tr('템플릿 삭제'),
  }))) return
  if (onServer.value) {
    failure.value = ''
    try { await plannerTemplateStore.remove(t) } catch (error) { failure.value = saveFailureMessage(error); return }
  } else demoTemplates.value = demoTemplates.value.filter((x) => x.id !== t.id)
  if (activeId.value === t.id) activeId.value = templates.value[0]?.id ?? null
}
/** 로그인 상태는 서버가 오늘 날짜에 플래너 블록을 만든 뒤에만 완료 문구를 보인다. 예시는 넣은 것처럼 보이지 않는다 */
const applying = ref('') // 넣는 중인 템플릿 id. 기다리는 동안 다시 누르면 블록이 두 번 생긴다
async function applyToday(t) {
  if (applying.value) return
  failure.value = ''; applied.value = ''
  if (!onServer.value) { failure.value = tr('예시 템플릿이라 실제 플래너에는 넣지 않았어요. 로그인하면 오늘 플래너에 넣을 수 있어요.'); return }
  applying.value = t.id
  try {
    // 하루 시작 시각을 모른 채 보내면 새벽에 다음 날로 들어간다. 앞서 못 읽었으면 한 번 다시 읽는다
    await dayBoundary.settled()
    if (dayBoundary.state.status !== 'ready') await dayBoundary.load()
    if (dayBoundary.state.status !== 'ready') { failure.value = tr('계정 정보를 불러오지 못해 오늘 플래너에 넣지 않았어요. 연결을 확인하고 다시 눌러 주세요.'); return }
    const items = await apiRequest(`/api/planner/templates/${encodeURIComponent(t.id)}/apply`, { method: 'POST', body: JSON.stringify({ date: refreshToday() }) })
    applied.value = tr('‘{title}’의 타임블록 {n}개를 오늘 플래너에 넣었어요.', { title: t.title, n: items?.length ?? t.blocks.length })
  } catch (error) { failure.value = saveFailureMessage(error) } finally { applying.value = '' }
}
</script>

<template>
  <div class="page-tools">
    <span class="form-note" style="margin: 0">{{ tr('템플릿 {n}개', { n: templates.length }) }}</span>
    <span></span>
    <PageActions><button class="primary tpl-add" @click="openAdd">{{ tr('+ 템플릿 추가') }}</button></PageActions>
  </div>

  <p v-if="!onServer" class="input-field-help">{{ tr('지금 보이는 템플릿은 예시예요. 로그인하면 계정에 저장하고, 공용 템플릿을 가져와 오늘 플래너에 넣을 수 있어요.') }}</p>
  <p v-if="applied" class="badge ok" role="status" style="display: inline-block; margin-bottom: 12px">
    {{ tr(applied) }} <a href="#" style="margin-left: 6px" @click.prevent="router.push('/planner/daily')">{{ tr('플래너에서 보기') }}</a>
  </p>
  <p v-if="failure" class="input-field-help" data-state="error" role="alert">{{ tr(failure) }}</p>

  <section v-if="onServer" class="card shared-templates" aria-labelledby="shared-templates-title">
    <h3 id="shared-templates-title">{{ tr('공용 템플릿') }}</h3>
    <p v-if="sharedStatus === 'loading'" class="input-field-help" role="status">{{ tr('공용 템플릿을 불러오는 중이에요.') }}</p>
    <p v-else-if="sharedStatus === 'error'" class="input-field-help" data-state="error">{{ tr('공용 템플릿을 불러오지 못했어요.') }} <button type="button" class="button-text" @click="loadShared">{{ tr('다시 시도') }}</button></p>
    <ul v-else-if="shared.length" class="shared-template-list">
      <li v-for="t in shared" :key="t.id">
        <span><b>{{ t.title }}</b><small>{{ t.blocks.map((b) => b.time + ' ' + b.title).join(' · ') }}</small></span>
        <button type="button" class="button-secondary" :aria-label="tr('{name} 내 템플릿으로 가져오기', { name: t.title })" @click="importShared(t)">{{ tr('내 템플릿으로 가져오기') }}</button>
      </li>
    </ul>
    <p v-else class="empty-state">{{ tr('아직 공용 템플릿이 없어요. 내 템플릿은 \'+ 템플릿 추가\'로 만들 수 있어요.') }}</p>
  </section>

  <div class="manage">
    <section class="card list">
      <div class="list-head" style="grid-template-columns: 2fr 1fr .8fr 1.4fr"><span>{{ tr('템플릿명') }}</span><span>{{ tr('구성') }}</span><span>{{ onServer ? '' : tr('사용 횟수') }}</span><span>{{ tr('관리') }}</span></div>
      <div class="row" style="grid-template-columns: 2fr 1fr .8fr 1.4fr" :class="{ picked: activeId === t.id }" v-for="t in templates" :key="t.id" @click="activeId = t.id">
        <label><i :class="['tpl-dot', t.color]"></i>{{ t.title }}</label>
        <span>{{ tr('타임블록 {n}개', { n: t.blocks.length }) }}</span>
        <span class="figure">{{ onServer ? '' : tr('{n}회', { n: t.uses }) }}</span>
        <span style="display: flex; gap: 6px">
          <button class="review" style="margin: 0" :aria-busy="applying === t.id ? 'true' : undefined" :aria-disabled="applying ? 'true' : undefined" @click.stop="applyToday(t)">{{ applying === t.id ? tr('적용하는 중') : tr('적용') }}</button>
          <button class="review tpl-edit" style="margin: 0" @click.stop="openEdit(t)">{{ tr('수정') }}</button>
          <button class="review" style="margin: 0" @click.stop="remove(t)">{{ tr('삭제') }}</button>
        </span>
      </div>
      <p v-if="!templates.length" class="empty-state">{{ tr('저장된 템플릿이 없어요. \'+ 템플릿 추가\'로 자주 쓰는 하루를 저장해 보세요.') }}</p>
    </section>

    <aside class="card detail" v-if="active">
      <h3>{{ active.title }}</h3>
      <p>{{ tr('타임블록 {n}개', { n: active.blocks.length }) }}<template v-if="!onServer"> · {{ tr('{n}회 사용', { n: active.uses }) }}</template></p>
      <div class="event" v-for="(b, i) in active.blocks" :key="i" :style="{ borderBottom: i === active.blocks.length - 1 ? 'none' : '' }">
        <i :class="['tpl-bar', active.color]"></i>
        <span><b class="figure">{{ b.time }}</b><small>{{ b.title }}</small></span>
      </div>
      <button class="primary" :aria-busy="applying === active.id ? 'true' : undefined" :aria-disabled="applying ? 'true' : undefined" @click="applyToday(active)">{{ applying === active.id ? tr('적용하는 중') : tr('오늘에 적용하기') }}</button>
    </aside>
  </div>

  <TbModal v-if="editing" :title="editing === 'new' ? tr('템플릿 추가') : tr('템플릿 수정')" :locked="saving" :dirty="!saving && JSON.stringify(draft) !== pristine" @close="closeEditor">
    <KeptNotice :draft="keptDraft" />
    <label class="input-field">{{ tr('템플릿 이름') }}<input ref="titleInput" v-model="draft.title" :placeholder="tr('예: 재택 근무 하루')" autofocus /></label>
    <div class="input-field" role="group" :aria-label="tr('색상')">
      {{ tr('색상') }}
      <div class="swatch-row">
        <button v-for="c in COLORS" :key="c" type="button" class="cat-swatch tpl-dot" :class="[c, { picked: draft.color === c }]" :aria-label="colorName(c)" :aria-pressed="draft.color === c" @click="draft.color = c"></button>
      </div>
    </div>
    <label class="input-field">{{ tr('타임블록') }}<textarea ref="blocksInput" v-model="draft.blockText" rows="7" :placeholder="tr('한 줄에 하나씩 · 예) 09:00 팀 스탠드업')"></textarea></label>
    <p class="form-note">{{ tr('시간 뒤에 한 칸 띄우고 내용을 적어주세요.') }} {{ onServer ? tr('시간이 없는 줄은 저장할 수 없어요.') : tr('시간이 없으면 --:--로 저장돼요.') }}</p>
    <p v-if="onServer && hasInvalid" class="input-field-help" data-state="error" role="alert">{{ tr('시간을 읽지 못한 줄이 있어요. "09:00 팀 스탠드업"처럼 고쳐 주세요.') }}</p>
    <SaveStatus :state="editorState" @retry="save" />
    <ConflictCompare v-if="conflict" :rows="compareRows" :busy="saving" @keep-mine="keepMine" @use-latest="useLatest" />

    <div v-if="draftBlocks.length" class="doc-preview">
      <span class="pill">{{ tr('미리보기 · {n}개', { n: draftBlocks.length }) }}</span>
      <div v-for="(b, i) in draftBlocks" :key="i" class="tpl-preview-row">
        <b class="figure">{{ b.time }}</b><span>{{ b.title }}</span>
      </div>
    </div>

    <template #footer>
      <TbButton variant="secondary" :disabled="saving" @click="closeEditor">{{ tr('취소') }}</TbButton>
      <TbButton variant="primary" :disabled="!canSave || !!conflict" :loading="saving" @click="save">{{ editing === 'new' ? tr('템플릿 저장') : tr('변경 저장') }}</TbButton>
    </template>
  </TbModal>
</template>

<style scoped>
.shared-templates { display: grid; gap: var(--space-md); margin-bottom: var(--space-xl); }
.shared-templates h3, .shared-templates p { margin: 0; }
.shared-template-list { display: grid; gap: var(--space-sm); margin: 0; padding: 0; list-style: none; }
.shared-template-list li { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-sm) var(--space-lg); padding: var(--space-sm) 0; border-bottom: 1px solid var(--color-hairline); }
.shared-template-list span { display: grid; gap: var(--space-xs); min-width: 0; }
.shared-template-list small { color: var(--color-muted); overflow-wrap: anywhere; }
</style>
