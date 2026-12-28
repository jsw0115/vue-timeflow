<script setup>
// 공지·팝업 관리. 서버 공지를 불러 등록·수정·노출 전환·삭제한다. 감사 로그는 서버가 남긴다(PR-10 UF-117 7-2).
import { tr } from '../../store/locale'
import { computed, onMounted, ref } from 'vue'
import TbModal from '../../design-system/components/TbModal.vue'
import TbButton from '../../design-system/components/TbButton.vue'
import { listFocus } from '../../composables/useOverlayFocus.js'
import { tbConfirm } from '../../design-system/components/tbConfirm.js'
import { adminRequest } from '../../features/admin/admin.js'
import { BLOCKED_TOGGLE, adminErrorText, afterBlockedWrite } from '../../features/admin/adminClient.mjs'
import { createNoticeAdminClient } from '../../features/admin/noticeAdmin.mjs'
import { NOTICE_FILTERS, noticeError, noticeState } from '../../features/notices/notices.mjs'
import { localDate } from '../../utils/postValidation.mjs'

const client = createNoticeAdminClient({ request: adminRequest })
// 서버의 사용자 공지 조건은 서울 날짜 기준이다. 관리자 화면도 같은 날짜로 상태를 보인다
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date()) || localDate()
const notices = ref([])
const status = ref('loading')
const loadError = ref('')
const listMessage = ref('')
async function load() {
  status.value = 'loading'
  loadError.value = ''
  try { notices.value = await client.all(); status.value = 'ready' } catch (error) { loadError.value = adminErrorText(error); status.value = 'error' }
}
onMounted(load)

const filter = ref('all')
const sorted = computed(() => [...notices.value].sort((a, b) => String(b.updatedAt ?? '').localeCompare(String(a.updatedAt ?? ''))))
const visible = computed(() => (filter.value === 'all' ? sorted.value : sorted.value.filter((n) => noticeState(n, today).id === filter.value)))
const liveCount = computed(() => notices.value.filter((n) => noticeState(n, today).id === 'live').length)

const editing = ref(null)
const saving = ref({ state: 'idle', message: '' })
const locked = computed(() => saving.value.state === 'saving')
const pristine = ref('')
const snapshot = () => JSON.stringify(editing.value.draft)
let editorFocus = () => {}
function open(notice = null) {
  editorFocus = listFocus('.notice-open', '.notice-add')
  saving.value = { state: 'idle', message: '' }
  editing.value = { base: notice, draft: { title: notice?.title ?? '', body: notice?.body ?? '', from: notice?.from ?? '', to: notice?.to ?? '', popup: notice?.popup === true, published: notice?.published === true } }
  pristine.value = snapshot()
}
function closeEditor() {
  if (locked.value) return
  editing.value = null
  editorFocus()
}
async function reloadFromEditor() {
  editing.value = null
  await load()
  await editorFocus()
}
const error = computed(() => (editing.value ? noticeError(editing.value.draft) : ''))
function failText(error) {
  return error?.status === 409 ? tr('다른 관리자가 먼저 이 공지를 고쳤어요. 목록을 새로 불러온 뒤 다시 시도해 주세요.') : tr(adminErrorText(error))
}
function replaceRow(row) {
  notices.value = notices.value.some((n) => n.id === row.id) ? notices.value.map((n) => (n.id === row.id ? row : n)) : [row, ...notices.value]
}
async function save() {
  if (error.value || locked.value) return
  saving.value = { state: 'saving', message: '' }
  const { base, draft } = editing.value
  try {
    replaceRow(await (base ? client.update(base, draft) : client.create(draft)))
    editing.value = null
    saving.value = { state: 'idle', message: '' }
    editorFocus()
  } catch (e) { saving.value = { state: 'failed', message: failText(e) } }
}
async function togglePublished(notice) {
  listMessage.value = ''
  try { replaceRow(await client.update(notice, { ...notice, published: !notice.published })) } catch (e) { await blocked(e, notice, '.notice-toggle', BLOCKED_TOGGLE) }
}
async function remove(notice) {
  if (!(await tbConfirm({
    tone: 'destructive',
    title: tr('‘{name}’ 공지를 삭제할까요?', { name: notice.title }),
    description: tr('공지가 목록과 사용자 화면에서 사라지고 되돌릴 수 없어요. 숨기기만 하려면 게시를 꺼 두세요.'),
    confirmLabel: tr('공지 삭제'),
  }))) return
  listMessage.value = ''
  try { await client.remove(notice); notices.value = notices.value.filter((n) => n.id !== notice.id) } catch (e) { await blocked(e, notice, '.notice-delete') }
}
// 삭제·노출 전환이 막히면 그 행만 최신으로 바꾸거나 뺀다. button은 누른 단추의 선택자다
// load()는 읽는 동안 목록과 안내를 접고, 실패하면 화면 전체가 오류가 돼 쓰지 않는다
async function blocked(error, notice, button, texts) {
  const { latest, message } = await afterBlockedWrite(error, client.all, notice.id, texts)
  listMessage.value = message ?? failText(error)
  if (latest === undefined) return
  // 최신 행이 자리를 옮기거나 없어지면 포커스가 풀려, 같은 행(없으면 다음 행)의 같은 단추로 되돌린다
  const refocus = listFocus(button, '.notice-add')
  notices.value = notices.value.flatMap((n) => (n.id === notice.id ? latest ?? [] : n))
  if (latest && !visible.value.some((n) => n.id === notice.id)) filter.value = 'all'
  await refocus(`${button}[data-id="${notice.id}"]`)
}
const period = (n) => (n.from || n.to ? `${n.from || tr('시작 제한 없음')} ~ ${n.to || tr('끝 제한 없음')}` : tr('기간 제한 없음'))
</script>

<template>
  <div class="admin-page-head">
    <div><h2>{{ tr('공지 · 팝업') }}</h2><p>{{ tr('로그인한 사용자 화면 위쪽(띠 공지)이나 한 번 뜨는 창(팝업)으로 보일 안내를 관리해요') }}</p></div>
    <button type="button" class="primary notice-add notice-open" @click="open()">{{ tr('+ 새 공지') }}</button>
  </div>

  <p v-if="status === 'loading'" class="input-field-help" role="status">{{ tr('공지를 불러오는 중이에요.') }}</p>
  <div v-else-if="status === 'error'" class="empty-state" role="status"><p>{{ tr(loadError) }}</p><button type="button" class="button-secondary" @click="load">{{ tr('다시 시도') }}</button></div>
  <template v-else>
    <div class="page-tools">
      <div class="filter" role="group" :aria-label="tr('공지 상태 거르기')">
        <button v-for="f in NOTICE_FILTERS" :key="f.id" type="button" :class="{ selected: filter === f.id }" :aria-pressed="filter === f.id" @click="filter = f.id">{{ tr(f.label) }}</button>
      </div>
      <span class="badge ok">{{ tr('노출 중 {n}건 · 전체 {total}건', { n: liveCount, total: notices.length }) }}</span>
    </div>
    <p class="input-field-help notice-rule">{{ tr('노출 중은 "노출"을 켰고 오늘({today}, 서울 날짜)이 기간 안인 공지예요. 사용자 화면도 같은 조건으로 보여요.', { today }) }}</p>
    <p v-if="listMessage" class="input-field-help" data-state="error" role="alert">{{ tr(listMessage) }}</p>

    <section class="card list">
      <div class="list-head notice-row"><span>{{ tr('제목') }}</span><span>{{ tr('형태') }}</span><span>{{ tr('노출 기간') }}</span><span>{{ tr('상태') }}</span><span>{{ tr('관리') }}</span></div>
      <div v-for="n in visible" :key="n.id" class="row notice-row">
        <label class="notice-title">{{ n.title }}</label>
        <span class="tag">{{ n.popup ? tr('팝업') : tr('띠 공지') }}</span>
        <span class="figure">{{ period(n) }}</span>
        <span class="badge" :class="noticeState(n, today).id === 'live' ? 'ok' : ''">{{ tr(noticeState(n, today).label) }}</span>
        <span class="notice-actions">
          <button type="button" class="review notice-toggle" :data-id="n.id" style="margin: 0" :aria-label="n.published ? tr('{name} 내리기', { name: n.title }) : tr('{name} 노출하기', { name: n.title })" @click="togglePublished(n)">{{ n.published ? tr('내리기') : tr('노출') }}</button>
          <button type="button" class="review notice-open" style="margin: 0" :aria-label="tr('{name} 수정', { name: n.title })" @click="open(n)">{{ tr('수정') }}</button>
          <button type="button" class="review notice-delete" style="margin: 0" :data-id="n.id" :aria-label="tr('{name} 삭제', { name: n.title })" @click="remove(n)">{{ tr('삭제') }}</button>
        </span>
      </div>
      <p v-if="!visible.length" class="empty-state" role="status">{{ notices.length ? tr('이 상태의 공지가 없어요. 다른 상태를 골라 보세요.') : tr('아직 등록한 공지가 없어요. + 새 공지로 첫 공지를 등록해 보세요.') }}</p>
    </section>
  </template>

  <TbModal v-if="editing" :title="editing.base ? tr('공지 수정') : tr('새 공지')" :locked="locked" :dirty="!locked && snapshot() !== pristine" @close="closeEditor">
    <label class="input-field">{{ tr('제목') }}<input v-model="editing.draft.title" maxlength="200" required /></label>
    <label class="input-field">{{ tr('내용') }}<textarea v-model="editing.draft.body" rows="4" maxlength="20000" required></textarea></label>
    <label class="input-field">{{ tr('형태') }}<select v-model="editing.draft.popup"><option :value="false">{{ tr('띠 공지(화면 위쪽)') }}</option><option :value="true">{{ tr('팝업(한 번 뜨는 창)') }}</option></select></label>
    <div class="form-row">
      <label class="input-field" style="flex: 1">{{ tr('시작하는 날(선택)') }}<input v-model="editing.draft.from" type="date" /></label>
      <label class="input-field" style="flex: 1">{{ tr('끝나는 날(선택)') }}<input v-model="editing.draft.to" type="date" :min="editing.draft.from || undefined" /></label>
    </div>
    <label class="notice-publish"><input v-model="editing.draft.published" type="checkbox" />{{ tr('노출하기(끄면 저장만 하고 사용자에게 보이지 않아요)') }}</label>
    <p v-if="error" class="input-field-help" data-state="error" role="alert">{{ tr(error) }}</p>
    <p v-if="saving.state === 'failed'" class="input-field-help" data-state="error" role="alert">{{ tr(saving.message) }}</p>
    <template #footer>
      <TbButton v-if="saving.state === 'failed'" variant="secondary" @click="reloadFromEditor">{{ tr('목록 새로 불러오기') }}</TbButton>
      <TbButton variant="secondary" :disabled="locked" @click="closeEditor">{{ tr('취소') }}</TbButton>
      <TbButton variant="primary" :disabled="Boolean(error)" :loading="locked" @click="save">{{ locked ? tr('저장하는 중') : editing.base ? tr('변경 저장') : tr('등록하기') }}</TbButton>
    </template>
  </TbModal>
</template>

<style scoped>
.notice-row { grid-template-columns: minmax(0, 2.2fr) minmax(0, .8fr) minmax(0, 1.8fr) minmax(0, .9fr) minmax(0, 1.5fr); }
.notice-title { overflow-wrap: anywhere; }
.notice-actions { display: flex; flex-wrap: wrap; gap: var(--space-xs); }
.notice-rule { display: block; margin: 0 0 var(--space-md); }
.notice-publish { margin-top: var(--space-sm); display: flex; align-items: center; gap: var(--space-xs); min-height: var(--hit-min); }
</style>
