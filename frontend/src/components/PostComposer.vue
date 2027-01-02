<script setup>
import { TRIP_STATES, TRIP_STATE_TEXT, WORK_TYPES, isTrip } from '../features/records/featureKinds.mjs'
import { computed, nextTick, reactive, ref, useId, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import TbButton from '../design-system/components/TbButton.vue'
import TbModal from '../design-system/components/TbModal.vue'
import EventDateFields from './EventDateFields.vue'
import RepeatSettings from './RepeatSettings.vue'
import ChecklistEditor from './ChecklistEditor.vue'
import TagMentionInput from './TagMentionInput.vue'
import CategorySelect, { newCategory } from './CategorySelect.vue'
import SaveStatus from './SaveStatus.vue'
import ConflictCompare from './ConflictCompare.vue'
import StorageNote from './StorageNote.vue'
import KeptNotice from './KeptNotice.vue'
import { useKeptDraft } from '../features/records/useKeptDraft.mjs'
import AccountDayNotice from './AccountDayNotice.vue'
import { composer, composerKind, composerSeed, composerContext, ROUTINE_DAYS } from '../store/appState'
import { postKinds as kinds, makePostDraft, syncPristine, postDraftError, savePostDraft, postStorageMode, pendingPost, postResult, restorePost } from '../store/postComposer'
import { dayBoundary } from '../features/records/dayBoundary.mjs'
import { createSaveState } from '../features/records/saveState.mjs'
import { session } from '../features/auth/session.js'
import { MOODS } from '../utils/mood.mjs'
import { NOTIFY_OPTIONS } from '../store/ddays'
import { contacts, isBlocked } from '../store/contacts'
import { currentVersion } from '../store/formProfile'
import { WIKI_SPACES, wiki } from '../store/wiki'
import { tr } from '../store/locale'

const kind = ref(kinds.includes(composerKind.value) ? composerKind.value : '일정')
const router = useRouter()
const tabsId = useId(), formId = tabsId + '-form'
const formRoot = ref(null)
const startNoticeId = formId + '-start-notice'
const startNotice = ref(null)
const drafts = reactive(Object.fromEntries(kinds.map(k => [k, makePostDraft(k)])))
// 프로필보다 먼저 열린 창(/routines?new=1)도 계정 정보가 정해지면 루틴 시작일을 계정 오늘로 맞춘다(손댄 값은 유지)
const routineStart = drafts['루틴'].startDate
// 열면서 받은 날짜(달력·회고)는 계정 오늘로 옮기지 않는다
const kept = { [kind.value]: Object.keys(composerContext.value) }
// sent는 빠른 기록에서 답을 잃은 저장이다. 이 창이 처음 키를 이어받는다. stay는 저장 뒤 지금 화면에 남으라는 표시라 초안에 넣지 않는다
const { sent: handed, stay, ...context } = composerContext.value
Object.assign(drafts[kind.value], context, { title: composerSeed.value })
// 화면이 바뀌면(뒤로 가기 포함) 쓴 내용이 없을 때만 창을 닫는다. 쓰던 내용이 있으면 잃지 않게 열어 둔다(IMP-025)
let pristine = JSON.stringify(drafts)
void dayBoundary.settled().then(() => { pristine = syncPristine(drafts, pristine, routineStart, kept) })
// 계정 정보를 못 불러온 채 열렸다가 다시 불러오기가 성공하면 손대지 않은 시작일을 계정 오늘로 맞춘다(DEC-96)
watch(() => dayBoundary.state.status, status => { if (status === 'ready') pristine = syncPristine(drafts, pristine, routineStart, kept) })
// 기본 분류를 지운 계정은 첫 분류를 쓴다. 손대지 않은 분류만 바꾸고 기준도 함께 맞춰 작성 중으로 보지 않는다
const preferredCategory = makePostDraft('일정').category
watch(() => newCategory(preferredCategory), name => {
  const base = JSON.parse(pristine)
  for (const key of ['일정', '할 일', '루틴', 'D-Day']) {
    if (kept[key]?.includes('category')) continue
    if (drafts[key].category === base[key].category) drafts[key].category = name
    base[key].category = name
  }
  pristine = JSON.stringify(base)
}, { immediate: true })
const route = useRoute()
watch(() => route.path, () => { if (JSON.stringify(drafts) === pristine) composer.value = false })
// 닫기 전에 버릴 것이 있는지 본다. 껐다 켜 순서만 바뀐 참석자·알림 시점은 고친 것이 아니고, 빠른 기록에서 넘겨 온 글은 이 창에만 남아 있어 늘 묻는다
const comparable = (json) => JSON.stringify(JSON.parse(json), (key, value) => (key === 'attendeeIds' || key === 'notifyDays' ? [...value].sort() : value))
function unsaved() {
  return !!composerSeed.value || comparable(JSON.stringify(drafts)) !== comparable(pristine)
}
const draft = computed(() => drafts[kind.value])
const error = computed(() => postDraftError(kind.value, draft.value))
const attendeeQuery = ref('')
const attendees = computed(() => contacts.value.filter(contact => !isBlocked(contact.id) && contact.name.includes(attendeeQuery.value.trim())))
// 머니로그 분류는 내 카테고리와 다른 목록이다
const moneyCategories = ['식비', '여가', '건강', '교통', '주거', '수입', '기타']
// 고르는 색은 분류색 6종이다(DEC-129). 초안에 남은 예전 색은 견본을 누르기 전까지 그대로 저장한다
const swatches = Object.entries({ slate: '파랑', sage: '초록', ochre: '노랑', rose: '핑크', violet: '보라', teal: '청록' }).map(([cat, name]) => ({ cat, name, base: `var(--c-cat-${cat})` }))
// 서버가 받는 업무 기록 종류(PR-10 4단계)
const workTypes = WORK_TYPES
watch(composerKind, value => { if (kinds.includes(value)) kind.value = value })
watch(kind, async () => { saving.reset(); await nextTick(); formRoot.value?.closest('.tb-modal-body')?.scrollTo({ top: 0 }) })
// 작성 창을 연 순간의 글양식으로 필드를 고정한다. 그 사이 설정에서 글양식을 바꿔도 열린 초안은 그대로다.
// 종류·분류·상태 같은 값은 한국어로 저장하고 글자만 옮긴다(option의 value를 한국어로 고정)
const composeFields = JSON.parse(JSON.stringify(currentVersion().fields))
function on(section, field) { return (composeFields[section] ?? []).includes(field) }
function toggleValue(list, value) { const index = list.indexOf(value); if (index < 0) list.push(value); else list.splice(index, 1) }
function setHalf() {
  if (draft.value.type !== '반차') return
  Object.assign(draft.value, { endDate: draft.value.startDate, startTime: draft.value.half === '오전' ? '09:00' : '14:00', endTime: draft.value.half === '오전' ? '13:00' : '18:00', leaveDays: 0.5 })
}
// 서버 저장은 성공 응답 뒤에만 창을 닫는다. 실패하면 입력을 그대로 두고, 할 일을 만든 뒤 체크리스트만 실패했으면 이어서 저장한다(PR-07)
const saving = createSaveState({ fields: { title: ['제목'], date: ['마감', '날짜'] } })
const locked = computed(() => saving.state.status === 'saving')
function close() {
  if (locked.value) return
  keptDraft.discard()
  composer.value = false
}
const storageMode = computed(() => postStorageMode(kind.value))
const progress = {}
// 회고는 날짜마다 하나라, 다른 기기에서 먼저 고쳤거나 그 날짜에 이미 있으면 비교해 고른다(IMP-045)
const reviewConflict = computed(() => (kind.value === '회고' && saving.state.status === 'conflict' ? saving.state.error.latest : null))
function keepMyReview() {
  draft.value.base = reviewConflict.value
  void save()
}
function useLatestReview() {
  const latest = reviewConflict.value
  Object.assign(draft.value, { date: latest.id, body: latest.body, base: latest })
  // 서버 내용을 그대로 받은 회고만 버릴 것이 없다. 다른 종류에 쓴 글은 작성 중으로 남긴다
  pristine = JSON.stringify({ ...JSON.parse(pristine), 회고: draft.value })
  saving.reset()
  if (!unsaved()) keptDraft.discard()
}
// 계정이 바뀌거나 로그아웃하면 앞 계정의 회고를 창에 남기지 않는다
watch(() => session.userId, (_, before) => {
  if (!before) return
  drafts['회고'] = makePostDraft('회고')
  if (kind.value !== '회고') return
  composerContext.value = {}
  composer.value = false
})
// 로그인이 만료되면 적던 내용을 보관했다가 같은 계정으로 다시 로그인하면 채운다(DEC-341~343). 창은 앱 셸(App.vue)이 연다
const pick = (key) => {
  const { base, projects } = drafts[key], own = Object.fromEntries(Object.keys(makePostDraft(key)).map((name) => [name, drafts[key][name]]))
  return { ...own, attendeeIds: own.attendeeIds.filter((id) => typeof id === 'string'), ...(projects && { projects: projects.map(({ id, title }) => ({ id, title })) }), ...(key === '회고' && base && { base: { id: base.id, version: base.version, body: base.body } }) }
}
const keptDraft = useKeptDraft('composer', {
  id: () => null,
  path: () => route.fullPath,
  label: () => draft.value.title.trim() || draft.value.body.trim().slice(0, 40) || tr('제목 없음'),
  read(slot) {
    if (!unsaved()) return null
    const before = JSON.parse(pristine), sent = pendingPost(slot, kind.value, draft.value)
    const typed = kinds.filter((key) => key === kind.value || comparable(JSON.stringify(drafts[key])) !== comparable(JSON.stringify(before[key])))
    // 보고 있지 않은 종류의 결과를 모르면 확인하라고만 알린다
    const unsure = typed.some((key) => key !== kind.value && pendingPost(slot, key, drafts[key]))
    return { data: { kind: kind.value, drafts: Object.fromEntries(typed.map((key) => [key, pick(key)])) }, sent, ...(unsure ? { maybeSaved: true } : kind.value === '회고' && { maybeSaved: false }) }
  },
  fill({ data, sent }, slot) {
    for (const [key, values] of Object.entries(data.drafts)) {
      Object.assign(drafts[key], values)
      kept[key] = Object.keys(values)
    }
    kind.value = data.kind
    if (sent) restorePost(slot, data.kind, sent)
    return true
  },
  clear() {
    composerSeed.value = ''
    composerContext.value = {}
    composer.value = false
  },
  guard: 'unload',
})
if (handed) restorePost(keptDraft.slot.value, kind.value, handed)
async function save() {
  const which = kind.value, slot = keptDraft.slot.value
  const finish = keptDraft.begin(pendingPost(slot, which, draft.value))
  const result = await saving.run(() => savePostDraft(which, draft.value, progress[which], { slot }))
  finish(postResult(result, slot, which, drafts[which]))
  if (!result.ok) {
    const partial = result.error?.progress
    if (partial) { progress[kind.value] = partial; draft.value.subtasks = partial.subtasks }
    return
  }
  if (!result.value) { saving.reset(); return }
  delete progress[kind.value]
  composer.value = false
  if (stay) return
  const paths = { '일정': '/events', '할 일': '/tasks', '루틴': '/routines', '다이어리': '/diary', '메모': '/memos', 'D-Day': '/dday', '머니로그': '/money', '회고': '/planner/daily', '업무 기록': '/work/wbs', '업무 위키': '/work/wiki' }
  const query = kind.value === '다이어리' || kind.value === '머니로그' ? { month: draft.value.date.slice(0, 7) } : kind.value === '회고' ? { date: draft.value.date } : {}
  void router.push({ path: paths[kind.value], query })
}
</script>
<template>
  <TbModal :title="tr('새 글 작성')" :dirty="!locked && unsaved()" :locked="locked" @close="close">
    <KeptNotice :draft="keptDraft" />
    <label class="composer-kind-select" :for="tabsId + '-kind'">{{ tr('작성 종류') }}<select :id="tabsId + '-kind'" v-model="kind"><option v-for="option in kinds" :key="option" :value="option">{{ tr(option) }}</option></select></label>
    <form ref="formRoot" :id="formId" :aria-label="tr('{kind} 작성', { kind: tr(kind) })" @submit.prevent="save">
      <p class="form-note">{{ tr('종류를 바꿔도 작성 중인 내용이 유지돼요.') }}</p>
      <label class="input-field" v-if="kind !== '회고'">{{ tr('제목') }}<input v-model="draft.title" required maxlength="200" :placeholder="tr('무엇을 남기고 싶으세요?')" :aria-invalid="saving.state.field === 'title' ? 'true' : undefined" :aria-describedby="saving.state.field === 'title' ? formId + '-title-error' : undefined" /><span v-if="saving.state.field === 'title'" :id="formId + '-title-error'" class="input-field-help" data-state="error">{{ tr(saving.state.fieldMessage) }}</span></label>
      <EventDateFields v-if="kind === '일정'" :draft="draft" />
      <RepeatSettings v-if="kind === '일정'" v-model="draft.recurrence" :start-date="draft.startDate" />
      <ChecklistEditor v-if="kind === '할 일'" v-model="draft.subtasks" :account-only="storageMode === 'server'" />
      <div v-if="['할 일', '다이어리', 'D-Day', '머니로그', '회고'].includes(kind)" class="form-row">
        <label class="input-field">{{ kind === '할 일' ? tr('마감일 (선택)') : tr('기록 날짜') }}<input v-model="draft.date" type="date" :required="kind !== '할 일'" /></label>
        <label class="input-field" v-if="kind === '할 일'">{{ tr('마감 시각 (선택)') }}<input v-model="draft.dueTime" type="time" :disabled="!draft.date" aria-describedby="composer-due-time-help" /></label>
        <span v-if="kind === '할 일'" id="composer-due-time-help" class="input-field-help">{{ tr('마감일을 고르면 시각도 정할 수 있어요. 비워 두면 그날 안이 마감이에요.') }}</span>
        <label class="input-field" v-if="kind === '할 일'">{{ tr('우선순위') }}<select v-model="draft.priority"><option value="높음">{{ tr('높음') }}</option><option value="보통">{{ tr('보통') }}</option><option value="낮음">{{ tr('낮음') }}</option></select></label>
        <label class="input-field" v-if="kind === '다이어리'">{{ tr('기분') }}<select v-model="draft.mood"><option v-for="mood in MOODS" :key="mood.code" :value="mood.code">{{ tr(mood.label) }}</option></select></label>
      </div>
      <label class="input-field" v-if="['할 일', 'D-Day', '머니로그'].includes(kind) || kind === '일정' && on('event', 'category') || kind === '루틴' && on('routine', 'category')">{{ tr('분류') }}<select v-if="kind === '머니로그'" v-model="draft.category" :disabled="draft.type === 'in'"><option v-for="category in moneyCategories" :key="category" :value="category">{{ tr(category) }}</option></select><CategorySelect v-else v-model="draft.category" /></label>
      <template v-if="kind === '일정'">
        <div class="input-field" role="group" :aria-label="tr('일정 색상')">
          {{ tr('일정 색상') }}
          <div class="composer-swatches"><button v-for="s in swatches" :key="s.cat" type="button" class="composer-swatch" :data-cat="s.cat" :title="tr(s.name)" :aria-label="tr(s.name)" :aria-pressed="draft.color === s.base ? 'true' : 'false'" @click="draft.color = s.base"></button></div>
          <span v-if="!swatches.some(s => s.base === draft.color)" class="input-field-help">{{ tr('견본에 없는 색이라 지금 색을 그대로 저장해요. 견본을 누르면 바뀌어요.') }}</span>
        </div>
        <p v-if="storageMode === 'server'" class="input-field-help">{{ tr('로그인 상태에서는 아직 주소록 연락처를 참석자로 고를 수 없어요.') }}</p>
        <fieldset v-else class="composer-attendees"><legend>{{ tr('참석자 ({n}명)', { n: draft.attendeeIds.length }) }}</legend><input v-model="attendeeQuery" type="search" :placeholder="tr('주소록에서 이름 검색')" /><label v-for="person in attendees" :key="person.id" class="check-field"><input type="checkbox" :checked="draft.attendeeIds.includes(person.id)" @change="toggleValue(draft.attendeeIds, person.id)" />{{ person.name }}</label></fieldset>
      </template>
      <template v-if="kind === '루틴'">
        <div class="form-row"><label class="input-field">{{ tr('시작 시간') }}<input v-model="draft.time" type="time" /></label><label class="input-field">{{ tr('진행 시간 (분)') }}<input v-model.number="draft.duration" type="number" min="1" max="1440" /></label></div>
        <label class="input-field">{{ tr('반복 시작일') }}<input v-model="draft.startDate" type="date" :aria-describedby="startNotice?.shown ? startNoticeId : undefined" /></label>
        <AccountDayNotice :id="startNoticeId" ref="startNotice" message="계정 기준 오늘을 확인하지 못해 이 기기의 날짜를 넣었어요. 시작일이 맞는지 확인해 주세요." />
        <RepeatSettings :model-value="draft.recurrence" required :start-date="draft.startDate" @update:model-value="value => { draft.recurrence = value; draft.days = value.frequency === 'weekly' ? [...value.weekdays] : [0,1,2,3,4,5,6] }" />
        <div class="form-row"><label class="input-field">{{ tr('목표 수량') }}<input v-model.number="draft.goalCount" type="number" min="1" max="9999" /></label><label class="input-field">{{ tr('단위') }}<input v-model="draft.goalUnit" :placeholder="tr('회, 개, 분')" /></label></div>
        <label class="check-field"><input v-model="draft.notify" type="checkbox" />{{ tr('알림 받기') }}</label>
        <label class="input-field" v-if="draft.notify">{{ tr('시작 전 알림') }}<select v-model.number="draft.reminderMinutes"><option :value="0">{{ tr('시작 시간') }}</option><option :value="5">{{ tr('5분 전') }}</option><option :value="10">{{ tr('10분 전') }}</option><option :value="30">{{ tr('30분 전') }}</option></select></label>
      </template>
      <fieldset v-if="kind === 'D-Day'" class="composer-fieldset"><legend>{{ tr('알림 시점') }}</legend><div class="day-picker"><button v-for="option in NOTIFY_OPTIONS" :key="option.days" type="button" :aria-pressed="draft.notifyDays.includes(option.days)" :class="{ selected: draft.notifyDays.includes(option.days) }" @click="toggleValue(draft.notifyDays, option.days)">{{ tr(option.label) }}</button></div></fieldset>
      <div v-if="kind === '머니로그'" class="form-row"><label class="input-field">{{ tr('유형') }}<select v-model="draft.type"><option value="out">{{ tr('지출') }}</option><option value="in">{{ tr('수입') }}</option></select></label><label class="input-field">{{ tr('금액 (원)') }}<input v-model.number="draft.amount" type="number" min="1" required /></label></div>
      <template v-if="kind === '업무 기록'">
        <div class="form-row"><label class="input-field">{{ tr('유형') }}<select v-model="draft.type" @change="setHalf"><option v-for="type in workTypes" :key="type" :value="type">{{ tr(type) }}</option></select></label><label class="input-field">{{ tr('상태') }}<select v-model="draft.status"><option value="예정">{{ tr('예정') }}</option><option value="신청">{{ tr('신청') }}</option><option value="승인">{{ tr('승인') }}</option><option value="진행중">{{ tr('진행중') }}</option><option value="완료">{{ tr('완료') }}</option><option value="취소">{{ tr('취소') }}</option></select></label></div>
        <label class="input-field">{{ tr('담당자') }}<input v-model="draft.owner" required /></label>
        <label class="input-field" v-if="draft.projects?.length">{{ tr('연결 작업') }}<select v-model="draft.projectId"><option value="">{{ tr('연결 안 함') }}</option><option v-for="project in draft.projects" :key="project.id" :value="project.id">{{ project.title }}</option></select></label>
        <label class="input-field" v-if="draft.type === '반차'">{{ tr('반차 구분') }}<select v-model="draft.half" @change="setHalf"><option value="오전">{{ tr('오전') }}</option><option value="오후">{{ tr('오후') }}</option></select></label>
        <EventDateFields :draft="draft" />
        <label class="input-field" v-if="draft.type === '연차'">{{ tr('사용 연차') }}<input v-model.number="draft.leaveDays" type="number" min="0.5" max="365" step="0.5" /></label>
        <div v-if="isTrip(draft.type)" class="form-row"><label class="input-field">{{ tr('방문 장소') }}<input v-model="draft.location" /></label><label class="input-field">{{ tr('방문처 · 담당자') }}<input v-model="draft.partner" /></label></div>
        <div v-if="isTrip(draft.type)" class="form-row"><label class="input-field">{{ tr('교통 · 숙박') }}<input v-model="draft.transport" /></label><label class="input-field">{{ tr('예상 경비 (원)') }}<input v-model.number="draft.expense" type="number" min="0" max="100000000" /></label></div>
        <div v-if="isTrip(draft.type)" class="form-row"><label v-for="[key, label] in TRIP_STATES" :key="key" class="input-field">{{ tr(label) }}<select v-model="draft[key]"><option v-for="(text, value) in TRIP_STATE_TEXT" :key="value" :value="value">{{ tr(text) }}</option></select></label></div>
        <template v-if="draft.type === '이직'"><div class="form-row"><label class="input-field">{{ tr('이전 회사') }}<input v-model="draft.fromCompany" /></label><label class="input-field">{{ tr('이직 회사') }}<input v-model="draft.toCompany" /></label></div><label class="input-field">{{ tr('직무 · 직급') }}<input v-model="draft.role" /></label><label class="input-field">{{ tr('인수인계 · 준비 사항') }}<TagMentionInput v-model="draft.handover" /></label></template>
      </template>
      <div v-if="kind === '업무 위키'" class="form-row"><label class="input-field">{{ tr('공간') }}<select v-model="draft.space"><option v-for="space in WIKI_SPACES" :key="space" :value="space">{{ tr(space) }}</option></select></label><label class="input-field">{{ tr('상위 문서') }}<select v-model="draft.parentId"><option :value="null">{{ tr('최상위 문서') }}</option><option v-for="doc in wiki.docs" :key="doc.id" :value="doc.id">{{ doc.title }}</option></select></label></div>
      <label class="input-field">{{ tr('내용 · 태그 · 멘션') }}<TagMentionInput v-model="draft.body" :rows="kind === '다이어리' || kind === '회고' ? 8 : 4" /></label>
      <p v-if="error" class="form-note" role="status">{{ tr(error) }}</p>
      <StorageNote v-if="storageMode" :mode="storageMode" />
      <ConflictCompare v-if="reviewConflict" :title="draft.base?.id === reviewConflict.id ? undefined : '이 날짜에 이미 저장한 회고가 있어요'" :rows="[{ label: '내용', mine: draft.body.trim(), latest: reviewConflict.body }]" @keep-mine="keepMyReview" @use-latest="useLatestReview" />
      <SaveStatus :state="saving.state" :mode="storageMode ?? 'local'" @retry="save" />
    </form>
    <template #footer>
      <TbButton variant="secondary" :disabled="locked" @click="close">{{ tr('취소') }}</TbButton>
      <TbButton variant="primary" type="submit" :form="formId" :disabled="!!error" :loading="locked">{{ locked ? tr('저장하는 중') : tr('{kind} 저장', { kind: tr(kind) }) }}</TbButton>
    </template>
  </TbModal>
</template>
<style>
.composer-kind-select { display: flex; align-items: center; gap: 12px; margin: 0 0 var(--sp-16); font-size: .8125rem; font-weight: 600; }
.composer-kind-select select { flex: 1; min-width: 0; margin: 0; }
.composer-fieldset, .composer-attendees { padding: 12px; margin: 16px 0; border: 1px solid var(--color-hairline); border-radius: var(--radius-md); font-size: 13px; }
.composer-attendees { max-height: 200px; overflow-y: auto; }
.composer-attendees .check-field { margin: 6px 0; }
/* 색 견본: 누르는 자리는 44px이고 가운데 동그라미만 칠한다. 고른 견본은 고리로도 보인다 */
.composer-swatches { display: flex; flex-wrap: wrap; }
.composer-swatch { width: var(--hit-min); height: var(--hit-min); padding: var(--sp-8); border: 0; border-radius: var(--r-full); background: transparent; cursor: pointer; }
.composer-swatch::before { content: ''; display: block; width: 100%; height: 100%; border-radius: var(--r-full); }
.composer-swatch[aria-pressed='true'] { box-shadow: inset 0 0 0 2px var(--c-ink); }
.composer-swatch:focus-visible { outline: 2px solid var(--c-ink); outline-offset: 2px; }
.composer-swatch[data-cat='slate']::before { background: var(--c-cat-slate); }
.composer-swatch[data-cat='sage']::before { background: var(--c-cat-sage); }
.composer-swatch[data-cat='ochre']::before { background: var(--c-cat-ochre); }
.composer-swatch[data-cat='rose']::before { background: var(--c-cat-rose); }
.composer-swatch[data-cat='violet']::before { background: var(--c-cat-violet); }
.composer-swatch[data-cat='teal']::before { background: var(--c-cat-teal); }
/* 검색 칸·알림 시점 버튼은 창 본문의 기본 입력 모양을 따르지 않는다 */
.composer-attendees input[type=search] { width: 100%; }
/* 맨 select·input은 창 본문에서 둘러싼 글자를 물려받는다. 본문 글자 크기를 지킨다 */
.composer-kind-select select, .composer-attendees input[type=search] { font-size: var(--t-body-size); font-weight: var(--type-body-weight); }
.composer-fieldset .day-picker { flex-wrap: wrap; gap: var(--sp-8); }
.composer-fieldset .day-picker button { flex: 1; }
</style>
