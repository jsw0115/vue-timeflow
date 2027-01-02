<script setup>
import { bodyLocale, tr } from '../store/locale'
import { formatWon } from '../features/i18n/locale.mjs'
import { useId as modalUseId } from 'vue'
const modalFormId1 = modalUseId()

import { computed, nextTick, ref } from 'vue'
import TbModal from '../design-system/components/TbModal.vue'
import TbButton from '../design-system/components/TbButton.vue'
import { listFocus } from '../composables/useOverlayFocus.js'
import EventDateFields from './EventDateFields.vue'
import TagMentionInput from './TagMentionInput.vue'
import RichText from './RichText.vue'
import { workRecords as records, workRecordStore } from '../store/workRecords'
import { TRIP_STATES, TRIP_STATE_TEXT, WORK_TYPES, isTrip } from '../features/records/featureKinds.mjs'
import { createSaveState } from '../features/records/saveState.mjs'
import { saveResult } from '../features/records/resend.mjs'
import { refillEditor, useKeptDraft } from '../features/records/useKeptDraft.mjs'
import KeptNotice from './KeptNotice.vue'
import StorageNote from './StorageNote.vue'
import ConflictCompare from './ConflictCompare.vue'
import SaveStatus from './SaveStatus.vue'
import { openPostComposer } from '../store/appState'
import { workRecordError } from '../utils/postValidation.mjs'
import { dayBoundary } from '../features/records/dayBoundary.mjs'
import { tbConfirm } from '../design-system/components/tbConfirm.js'
import { deleteScopeText } from '../features/records/deleteNotice.mjs'
const props = defineProps({ projects: { type: Array, default: () => [] } })
// 서버가 받는 여섯 가지 종류다(PR-10 4단계). 예전 로컬의 '기타' 기록은 목록에는 보인다
const types = WORK_TYPES
const filter = ref('전체')
// 경비는 원화다. 한국어는 예전처럼 "12,000원", 다른 언어는 통화 기호로 보인다
const won = (n) => (bodyLocale.value === 'ko' ? Number(n || 0).toLocaleString() + '원' : formatWon(Number(n || 0), bodyLocale.value))
// 예약·결재·청구 중 처리 전이 남은 외근·출장만 본다(업무일지 설계 11-5)
const todoOnly = ref(false)
const visible = computed(() => records.value.filter(r => (filter.value === '전체' || r.type === filter.value) && (!todoOnly.value || (isTrip(r.type) && TRIP_STATES.some(([key]) => r[key] === 'todo')))))
const tripText = (record) => TRIP_STATES.filter(([key]) => record[key]).map(([key, label]) => tr(label) + ': ' + tr(TRIP_STATE_TEXT[record[key]])).join(' · ')
const show = ref(false)
const editing = ref(null)
const fresh = () => ({ type: '연차', title: '', owner: '나', projectId: '', startDate: dayBoundary.today(), endDate: dayBoundary.today(), startTime: '09:00', endTime: '18:00', half: '오전', leaveDays: 1, status: '예정', location: '', partner: '', transport: '', expense: 0, booking: '', approval: '', claim: '', fromCompany: '', toCompany: '', role: '', handover: '', body: '' })
const draft = ref(fresh())
const error = computed(() => workRecordError(draft.value))
const saving = createSaveState({ fields: { title: ['title', '제목'], owner: ['owner', '담당'], dates: ['종료', '날짜'] } })
const locked = computed(() => saving.state.status === 'saving')
const pristine = ref('')
const snapshot = () => JSON.stringify(draft.value)
let recordFocus = () => {}
// 수정 창을 연 때의 기록. 저장은 이 version으로 보내 다른 곳의 변경을 모르고 덮어쓰지 않는다(UF-84)
const editingBase = ref(null)
const conflict = ref(null)
const titleInput = ref(null)
const valuesOf = (record) => ({ ...fresh(), ...record })
function open(record) {
  if (!record) { openPostComposer('업무 기록', '', { projects: props.projects.map(project => ({ id: project.id, title: project.title })) }); return }
  // 최신 내용 쓰기로 다시 부를 때는 처음 연 버튼의 자리를 지킨다
  if (!show.value) recordFocus = listFocus('.record-edit', '.work-records .compose-tabs button.selected')
  editing.value = record.id
  editingBase.value = { ...record }
  conflict.value = null
  draft.value = valuesOf(record)
  saving.reset()
  pristine.value = snapshot()
  show.value = true
}
function closeRecord() {
  if (locked.value) return
  show.value = false
  recordFocus()
}
function setHalf() {
  if (draft.value.type !== '반차') return
  Object.assign(draft.value, { endDate: draft.value.startDate, startTime: draft.value.half === '오전' ? '09:00' : '14:00', endTime: draft.value.half === '오전' ? '13:00' : '18:00', leaveDays: 0.5 })
}
async function save() {
  if (error.value || locked.value || conflict.value) return
  const data = { ...draft.value, title: draft.value.title.trim(), leaveDays: draft.value.type === '반차' ? 0.5 : draft.value.leaveDays }
  // 유형 변경 시 이전 유형의 민감한 상세값이 남지 않도록 정리합니다.
  if (!isTrip(data.type)) Object.assign(data, { location: '', partner: '', expense: 0, transport: '', booking: '', approval: '', claim: '' })
  if (data.type !== '이직') Object.assign(data, { fromCompany: '', toCompany: '', role: '', handover: '' })
  if (!['연차','반차'].includes(data.type)) data.leaveDays = 0
  // 로그인 상태는 서버 성공 응답 뒤에 목록에 들어가고, 실패하면 입력을 그대로 둔다(UF-82·UF-83)
  const finish = keptDraft.begin()
  const result = await saving.run(() => workRecordStore.update(editingBase.value, data))
  finish(result.ok ? 'saved' : saveResult(result.error))
  if (result.ok) { show.value = false; recordFocus(); return }
  if (result.error.kind === 'conflict' && result.error.latest) conflict.value = { latest: result.error.latest }
}
const projectName = (id) => (id ? props.projects.find((project) => String(project.id) === String(id))?.title ?? tr('목록에 없는 작업') : tr('연결 안 함'))
// 비교할 칸: 이름, 보이는 값, 그 칸이 있는 유형(없으면 모든 유형). 창에 보이는 순서다
const FIELDS = [
  ['유형', (d) => tr(d.type)],
  ['상태', (d) => tr(d.status)],
  ['제목', (d) => d.title.trim()],
  ['담당자', (d) => tr(d.owner)],
  ['연결 작업', (d) => projectName(d.projectId)],
  ['반차 구분', (d) => tr(d.half), '반차'],
  ['시작 날짜', (d) => d.startDate],
  ['시작 시간', (d) => d.startTime],
  ['종료 날짜', (d) => d.endDate],
  ['종료 시간', (d) => d.endTime],
  ['사용 연차 (휴무일 제외 직접 입력)', (d) => (d.type === '반차' ? 0.5 : d.leaveDays), '연차', '반차'],
  ['방문 장소', (d) => d.location, '외근', '출장'],
  ['방문처 · 담당자', (d) => d.partner, '외근', '출장'],
  ['교통 · 숙박', (d) => d.transport, '외근', '출장'],
  ['예상 경비 (원)', (d) => d.expense || 0, '외근', '출장'],
  ...TRIP_STATES.map(([key, label]) => [label, (d) => tr(TRIP_STATE_TEXT[d[key] ?? '']), '외근', '출장']),
  ['이전 회사', (d) => d.fromCompany, '이직'],
  ['이직 회사', (d) => d.toCompany, '이직'],
  ['직무 · 직급', (d) => d.role, '이직'],
  ['인수인계 · 준비 사항', (d) => d.handover, '이직'],
  ['사유 · 상세 내용 · 태그 · 멘션', (d) => d.body],
]
// 유형 전용 칸은 내 유형이나 최신 유형에 있을 때만 견준다. 그 유형에 없는 쪽은 저장되지 않는 값이라 비워 보인다
const compareRows = computed(() => {
  if (!conflict.value) return []
  const mine = draft.value, latest = valuesOf(conflict.value.latest)
  const has = (d, types) => !types.length || types.includes(d.type)
  const rows = FIELDS.filter(([, , ...types]) => has(mine, types) || has(latest, types)).map(([label, show, ...types]) => {
    const text = (d) => (has(d, types) ? String(show(d) ?? '') : '')
    return { label, mine: text(mine), latest: text(latest) }
  })
  // 이름이 같은 다른 작업이면 차이가 가려져 모르고 덮어쓴다
  const project = rows.find((row) => row.label === '연결 작업')
  if (project.mine === project.latest && String(mine.projectId || '') !== String(latest.projectId || '')) project.latest = tr('{name} (다른 작업)', { name: project.latest })
  return rows
})
// 고른 버튼이 비교 화면과 함께 사라지므로 제목 칸으로 포커스를 옮긴다
const focusTitle = () => nextTick(() => titleInput.value?.focus())
// 내 내용으로 다시 저장: 최신 version으로 내 입력을 보낸다. 서버 내용 쓰기: 입력과 작성 중 기준을 최신 값으로 바꾼다
function keepMine() {
  if (error.value) return
  editingBase.value = { ...conflict.value.latest }
  conflict.value = null
  focusTitle()
  return save()
}
function useLatest() {
  open(conflict.value.latest)
  focusTitle()
}
// 로그인이 만료되면 적던 내용을 보관했다가 같은 계정으로 다시 로그인하면 창을 열어 채운다(DEC-341~343)
const keptDraft = useKeptDraft('workrecord', {
  id: () => (show.value ? editing.value : undefined),
  path: () => '/work/wbs',
  label: () => draft.value.title.trim() || tr('제목 없음'),
  read: () => (snapshot() === pristine.value ? null : { data: draft.value, base: editingBase.value }),
  ready: () => workRecordStore.state.loaded,
  fill: (entry) => refillEditor(entry, { rows: records.value, open, draft, conflict, close: () => { show.value = false } }),
  clear() {
    show.value = false
    draft.value = fresh()
  },
  guard: true,
})
const removeError = ref('')
async function remove(record) {
  if (!(await tbConfirm({
    tone: 'destructive',
    title: tr('‘{title}’ 업무 기록을 삭제할까요?', { title: record.title }),
    description: deleteScopeText(workRecordStore.mode.value),
    confirmLabel: tr('업무 기록 삭제'),
  }))) return
  removeError.value = ''
  try { await workRecordStore.remove(record) } catch (cause) {
    // 시간 초과는 지워졌을 수 있어 못 했다고 하지 않고, 다시 읽어 확인하게 한다
    removeError.value = cause?.timeout ? cause.message : tr('삭제하지 못했어요. 연결을 확인하고 다시 시도해 주세요.')
    if (cause?.timeout || cause?.status === 409 || cause?.status === 404) await workRecordStore.reload()
  }
}
</script>
<template>
  <section class="card work-records">
    <div class="head"><div><p class="eyebrow">WORK & CAREER</p><h3>{{ tr('근무 · 휴가 · 커리어 기록') }}</h3><p>{{ tr('작업 공수와 분리해서 관리하는 업무 일정') }}</p></div><button class="primary" @click="open()">{{ tr('기록 추가') }}</button></div>
    <div class="compose-tabs" role="group" :aria-label="tr('업무 기록 필터')"><button v-for="type in ['전체', ...types]" :key="type" :aria-pressed="filter === type" :class="{ selected: filter === type }" @click="filter = type">{{ tr(type) }}</button></div>
    <label class="check-field"><input v-model="todoOnly" type="checkbox" />{{ tr('처리할 것만 (교통 예약·비용 결재·청구)') }}</label>
    <article v-for="record in visible" :key="record.id" class="work-record">
      <div><span class="tag">{{ tr(record.type) }}</span> <span class="tag">{{ tr(record.status) }}</span><h3>{{ record.title }}</h3>
        <p>{{ tr(record.owner) }} · {{ record.startDate }} {{ record.startTime }} ~ {{ record.endDate }} {{ record.endTime }}</p>
        <p v-if="record.type === '연차' || record.type === '반차'">{{ tr('사용 {n}일', { n: record.leaveDays }) }} <span v-if="record.type === '반차'">· {{ tr(record.half) }}</span></p>
        <p v-if="record.location">{{ record.location }} · {{ record.partner }}</p>
        <p v-if="record.type === '출장' || (record.type === '외근' && (record.transport || record.expense))"><template v-if="record.transport">{{ record.transport }} · </template>{{ tr('예상 경비 {amount}', { amount: won(record.expense) }) }}</p>
        <p v-if="isTrip(record.type) && tripText(record)">{{ tripText(record) }}</p>
        <p v-if="record.type === '이직'">{{ record.fromCompany || tr('미입력') }} → {{ record.toCompany }} · {{ record.role }}</p>
        <p><RichText :text="record.body" /></p>
      </div>
      <div class="record-actions"><button class="review record-edit" @click="open(record)">{{ tr('상세 · 수정') }}</button><button class="review" @click="remove(record)">{{ tr('삭제') }}</button></div>
    </article>
    <p v-if="removeError" class="input-field-help" data-state="error" role="alert">{{ tr(removeError) }}</p>
    <p v-if="!visible.length && todoOnly" class="empty-state">{{ tr('처리할 외근·출장이 없어요.') }}</p>
    <p v-else-if="!visible.length" class="empty-state">{{ tr('등록된 업무 기록이 없어요. 연차부터 이직 준비까지 \'기록 추가\'로 한곳에 정리해 보세요.') }}</p>
  </section>
  <TbModal v-if="show" :title="editing ? tr('업무 기록 수정') : tr('업무 기록 작성')" :edit-resource="editing ? 'work-record:' + editing : ''" :locked="locked" :dirty="!locked && snapshot() !== pristine" @close="closeRecord">
    <KeptNotice :draft="keptDraft" />
    <form @submit.prevent="save" :id="modalFormId1">
      <div class="form-row"><label class="input-field">{{ tr('유형') }}<select v-model="draft.type" @change="setHalf"><option v-for="type in types" :key="type" :value="type">{{ tr(type) }}</option></select></label>
        <label class="input-field">{{ tr('상태') }}<select v-model="draft.status"><option value="예정">{{ tr('예정') }}</option><option value="신청">{{ tr('신청') }}</option><option value="승인">{{ tr('승인') }}</option><option value="진행중">{{ tr('진행중') }}</option><option value="완료">{{ tr('완료') }}</option><option value="취소">{{ tr('취소') }}</option></select></label></div>
      <label class="input-field">{{ tr('제목') }}<input ref="titleInput" v-model="draft.title" required maxlength="200" :placeholder="tr('예: 하반기 연차 / 고객사 방문')" /></label>
      <div class="form-row"><label class="input-field">{{ tr('담당자') }}<input v-model="draft.owner" required /></label>
        <label class="input-field">{{ tr('연결 작업') }}<select v-model="draft.projectId"><option value="">{{ tr('연결 안 함') }}</option><option v-for="project in projects" :key="project.id" :value="project.id">{{ project.title }}</option></select></label></div>
      <label class="input-field" v-if="draft.type === '반차'">{{ tr('반차 구분') }}<select v-model="draft.half" @change="setHalf"><option value="오전">{{ tr('오전') }}</option><option value="오후">{{ tr('오후') }}</option></select></label>
      <EventDateFields :draft="draft" />
      <label class="input-field" v-if="draft.type === '연차'">{{ tr('사용 연차 (휴무일 제외 직접 입력)') }}<input type="number" min="0.5" max="365" step="0.5" v-model.number="draft.leaveDays" /></label>
      <div v-if="isTrip(draft.type)" class="form-row"><label class="input-field">{{ tr('방문 장소') }}<input v-model="draft.location" /></label><label class="input-field">{{ tr('방문처 · 담당자') }}<input v-model="draft.partner" /></label></div>
      <div v-if="isTrip(draft.type)" class="form-row"><label class="input-field">{{ tr('교통 · 숙박') }}<input v-model="draft.transport" /></label><label class="input-field">{{ tr('예상 경비 (원)') }}<input type="number" min="0" max="100000000" v-model.number="draft.expense" /></label></div>
      <div v-if="isTrip(draft.type)" class="form-row"><label v-for="[key, label] in TRIP_STATES" :key="key" class="input-field">{{ tr(label) }}<select v-model="draft[key]"><option v-for="(text, value) in TRIP_STATE_TEXT" :key="value" :value="value">{{ tr(text) }}</option></select></label></div>
      <template v-if="draft.type === '이직'">
        <div class="form-row"><label class="input-field">{{ tr('이전 회사') }}<input v-model="draft.fromCompany" /></label><label class="input-field">{{ tr('이직 회사') }}<input v-model="draft.toCompany" /></label></div>
        <label class="input-field">{{ tr('직무 · 직급') }}<input v-model="draft.role" /></label>
        <label class="input-field">{{ tr('인수인계 · 준비 사항') }}<TagMentionInput v-model="draft.handover" /></label>
      </template>
      <label class="input-field">{{ tr('사유 · 상세 내용 · 태그 · 멘션') }}<TagMentionInput v-model="draft.body" /></label>
      <p class="form-note">{{ tr('나만 보는 개인 기록이에요. 승인 상태는 메모용이며 실제 결재나 연차 차감은 하지 않아요. 민감한 인사정보는 입력하지 마세요.') }}</p>
      <StorageNote :mode="workRecordStore.mode.value" />
      <p v-if="error" class="form-note" role="status">{{ tr(error) }}</p>
      <p v-if="saving.state.fieldMessage" class="input-field-help" data-state="error" role="alert">{{ tr(saving.state.fieldMessage) }}</p>
      <SaveStatus :state="saving.state" :mode="workRecordStore.mode.value" @retry="save" />
      <ConflictCompare v-if="conflict" :rows="compareRows" :busy="locked" @keep-mine="keepMine" @use-latest="useLatest" />
    </form>

    <template #footer>
      <TbButton variant="secondary" :disabled="locked" @click="closeRecord">{{ tr('취소') }}</TbButton>
      <TbButton variant="primary" type="submit" :form="modalFormId1" :disabled="!!error || !!conflict" :loading="locked">{{ locked ? tr('저장하는 중') : tr('저장하기') }}</TbButton>
    </template>
  </TbModal>
</template>
