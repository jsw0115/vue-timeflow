<!-- 그룹 상세의 팀 결과물(PR-26 ③): 목록, 추가·수정, 공개 승인·취소, 삭제, 내 포트폴리오로 가져오기. -->
<script setup>
import { tr } from '../../store/locale'
import { computed, nextTick, ref, useId } from 'vue'
import { useRouter } from 'vue-router'
import TbModal from '../../design-system/components/TbModal.vue'
import TbButton from '../../design-system/components/TbButton.vue'
import { tbConfirm } from '../../design-system/components/tbConfirm.js'
import AppIcon from '../icons/AppIcon.vue'
import KeptNotice from '../KeptNotice.vue'
import { listFocus } from '../../composables/useOverlayFocus.js'
import { refillEditor, useKeptDraft } from '../../features/records/useKeptDraft.mjs'
import { shareClient } from '../../features/share/share.js'
import { shareErrorText } from '../../features/share/shareClient.mjs'
import { TEAM_RESULT_SECTIONS, teamResultActions, teamResultDeleteText, teamResultDraft, teamResultValues } from '../../features/share/teamResults.mjs'
import { MAX_LINKS, PORTFOLIO_KINDS, filledSections, linksFromText, safeLinks } from '../../features/career/portfolioItems.mjs'
import { portfolioStore } from '../../store/career'

const props = defineProps({ groupId: { type: String, required: true }, role: { type: String, default: '' } })
const router = useRouter()
const formId = useId()
const errorId = useId()
const deniedId = useId()
const rows = ref([])
const status = ref('loading')
const notice = ref('')
const error = ref('')
const busy = ref('')
const editor = ref(null)
const formError = ref('')

const saving = computed(() => busy.value === 'save')
const links = computed(() => linksFromText(editor.value?.draft.linksText))
const linkError = computed(() => {
  if (links.value.invalid.length) return tr('http 또는 https 주소만 넣을 수 있어요: {links}', { links: links.value.invalid.join(', ') })
  return links.value.links.length > MAX_LINKS ? tr('결과물 링크는 {n}개까지예요.', { n: MAX_LINKS }) : ''
})
const titleMissing = computed(() => !!formError.value && !editor.value?.draft.title.trim())
const titleId = (row) => `${formId}-${row.id}`

// 다시 불러오는 동안에는 있던 목록을 그대로 보인다
async function load() {
  if (status.value !== 'ready') status.value = 'loading'
  try { rows.value = await shareClient.teamResults(props.groupId); status.value = 'ready' } catch (e) {
    // 403은 그룹에서 빠짐, 404는 그룹 삭제다. 다시 시도해도 같아 연결 안내와 나눈다
    status.value = e?.status === 403 || e?.status === 404 ? 'denied' : 'error'
  }
}
load()

// 누른 버튼이 사라지면 같은 줄의 첫 버튼, 줄도 사라졌으면 다음 항목으로 보낸다. 확인 창을 열기 전에 부른다
function rowFocus(row) {
  const restore = listFocus('.team-result-action', '.team-result-add')
  return () => restore(`[data-result="${row.id}"] .team-result-action`)
}

/** 행 하나의 서버 변경. 서버가 답했으면(성공·403·404·409) 목록이 달라졌을 수 있어 다시 불러온다. */
async function act(key, run, done) {
  if (busy.value) return
  busy.value = key
  notice.value = ''
  error.value = ''
  let answered = true
  try {
    await run()
    notice.value = done
    // 가져오기·승인·취소·삭제는 포트폴리오 항목이나 그 상태를 바꾼다
    void portfolioStore.reload()
  } catch (e) {
    error.value = shareErrorText(e)
    answered = !!e?.status
  }
  if (answered) await load()
  busy.value = ''
}

async function copy(row) {
  const restore = rowFocus(row)
  await act(`copy:${row.id}`, () => shareClient.copyTeamResult(props.groupId, row), tr('‘{name}’ 결과물을 내 포트폴리오로 가져왔어요.', { name: row.title }))
  await restore()
}
async function approve(row) {
  const restore = rowFocus(row)
  if (!(await tbConfirm({
    title: tr('‘{name}’ 결과물의 공개를 승인할까요?', { name: row.title }),
    description: tr('가져간 항목의 내용은 확인하지 않아요. 이미 나간 사람이 가져간 항목도 공개할 수 있게 돼요.'),
    confirmLabel: tr('공개 승인'),
  }))) return
  await act(row.id, () => shareClient.approveTeamResult(props.groupId, row), tr('‘{name}’ 결과물의 공개를 승인했어요.', { name: row.title }))
  await restore()
}
async function revoke(row) {
  const restore = rowFocus(row)
  if (!(await tbConfirm({
    title: tr('‘{name}’ 결과물의 공개 승인을 취소할까요?', { name: row.title }),
    description: tr('가져간 항목이 공개 링크에서 바로 빠져요. 각자의 비공개 항목은 남아요.'),
    confirmLabel: tr('승인 취소'),
  }))) return
  await act(row.id, () => shareClient.revokeTeamResult(props.groupId, row), tr('‘{name}’ 결과물의 공개 승인을 취소했어요.', { name: row.title }))
  await restore()
}
async function remove(row) {
  const restore = rowFocus(row)
  if (!(await tbConfirm({
    tone: 'destructive',
    title: tr('‘{name}’ 결과물을 삭제할까요?', { name: row.title }),
    description: tr(teamResultDeleteText(row)),
    confirmLabel: tr('삭제'),
  }))) return
  await act(row.id, () => shareClient.deleteTeamResult(props.groupId, row), tr('‘{name}’ 결과물을 삭제했어요.', { name: row.title }))
  await restore()
}

// 저장하면 창이 닫히는 순간 연 버튼이 아직 꺼져 있어, 저장이 다 끝난 뒤 연 버튼으로 보낸다
let restoreEditorFocus = async () => {}
function openEditor(row = null) {
  if (status.value === 'denied') return
  const restore = listFocus(row ? '.team-result-edit' : '.team-result-add', '.team-result-add')
  restoreEditorFocus = () => restore(row && `[data-result="${row.id}"] .team-result-edit`)
  notice.value = ''
  error.value = ''
  formError.value = ''
  const draft = teamResultDraft(row)
  editor.value = { base: row, draft, pristine: JSON.stringify(draft), stale: false, reopen: false }
}
function closeEditor() {
  if (!saving.value) editor.value = null
}
// 로그인이 만료되면 적던 내용을 보관했다가 같은 계정으로 다시 로그인하면 창을 열어 채운다(DEC-341~343)
const keptDraft = useKeptDraft('teamresult', {
  id: () => (editor.value ? editor.value.base?.id ?? null : undefined),
  path: () => '/share/groups/' + encodeURIComponent(props.groupId),
  label: () => editor.value.draft.title.trim() || tr('제목 없음'),
  read() {
    const { base, draft, pristine } = editor.value
    return JSON.stringify(draft) === pristine ? null : { data: { ...draft }, base: base && { id: base.id, version: base.version } }
  },
  ready: () => ['ready', 'denied'].includes(status.value),
  fill(entry) {
    if (status.value === 'denied') return 'gone'
    if (entry.base) return refillEditor(entry, { rows: rows.value, open: openEditor, draft: { get value() { return editor.value.draft } }, close: closeEditor,
      // 비교 화면이 없어, 저장이 겹쳤을 때와 같이 옛 version의 저장을 막고 알린다
      conflict: { set value(_) { Object.assign(editor.value, { stale: true, reopen: true }) } } })
    openEditor()
    Object.assign(editor.value.draft, entry.data)
    return true
  },
  clear() { editor.value = null },
  guard: true,
})
async function save() {
  if (busy.value || !editor.value || editor.value.stale || linkError.value) return
  const own = editor.value, { base, draft } = own
  if (!draft.title.trim()) { formError.value = tr('제목을 입력해 주세요.'); return showFormError() }
  busy.value = 'save'
  formError.value = ''
  let answered = true
  try {
    const values = teamResultValues(draft)
    const sent = JSON.stringify(draft)
    await keptDraft.send(() => (base ? shareClient.updateTeamResult(props.groupId, base, values) : shareClient.createTeamResult(props.groupId, values)))
    // 답을 기다리는 사이 다시 채워 더 고친 글은 남긴다
    if (editor.value && JSON.stringify(editor.value.draft) === sent) editor.value = null
    notice.value = base ? tr('팀 결과물을 저장했어요.') : tr('팀 결과물을 추가했어요.')
  } catch (e) {
    formError.value = shareErrorText(e)
    answered = !!e?.status
    // 옛 version을 그대로 둬 남이 고친 내용을 덮어쓰지 않는다. 입력은 창에 남는다.
    // 그 사이 승인(403)·삭제(404)된 행도 다시 보내면 계속 실패한다. 다시 열어 고칠 수 있는 것은 409뿐이다
    if (base && [403, 404, 409].includes(e?.status)) Object.assign(own, { stale: true, reopen: e.status === 409 })
  }
  if (answered) await load()
  // 왜 못 고치는지는 다시 불러온 행으로 알린다
  if (editor.value?.stale && !editor.value.reopen && status.value === 'ready') {
    const latest = rows.value.find((r) => r.id === base.id)
    if (!latest) formError.value = '그 사이 지워진 팀 결과물이에요.'
    else if (latest.approved && props.role !== 'owner') formError.value = '그 사이 공개 승인이 돼서 방장만 고칠 수 있어요.'
  }
  busy.value = ''
  if (!editor.value) return restoreEditorFocus()
  return showFormError()
}
// 긴 창의 맨 아래 안내는 좁은 화면에서 안 보인다. 눌러도 반응이 없어 보이지 않게 데려온다
async function showFormError() {
  await nextTick()
  globalThis.document?.getElementById(errorId)?.scrollIntoView({ block: 'nearest' })
}

const openPortfolio = () => router.push({ path: '/work/career', query: { tab: 'portfolio' } })
</script>

<template>
  <div class="team-head">
    <h3>{{ tr('팀 결과물') }}</h3>
    <!-- 권한 안내일 때 disabled로 끄면 행이 사라진 뒤 포커스가 갈 곳이 없다 -->
    <button type="button" class="button-secondary team-result-add" :disabled="!!busy" :aria-disabled="status === 'denied' ? 'true' : undefined" :aria-describedby="status === 'denied' ? deniedId : undefined" @click="openEditor()">{{ tr('팀 결과물 추가') }}</button>
  </div>
  <p v-if="notice" class="input-field-help team-message" data-state="success" role="status">{{ notice }}</p>
  <p v-if="error" class="input-field-help team-message" data-state="error" role="alert">{{ tr(error) }}</p>
  <section class="card">
    <p v-if="status === 'loading'" class="input-field-help" role="status">{{ tr('팀 결과물을 불러오는 중이에요.') }}</p>
    <div v-else-if="status === 'error'" class="empty-state" role="status"><p>{{ tr('팀 결과물을 불러오지 못했어요. 연결을 확인하고 다시 시도해 주세요.') }}</p><button type="button" class="button-secondary" @click="load">{{ tr('다시 시도') }}</button></div>
    <div v-else-if="status === 'denied'" class="empty-state" role="status"><p :id="deniedId">{{ tr('팀 결과물을 볼 수 없어요. 그룹에서 빠졌거나 그룹이 삭제됐을 수 있어요.') }}</p></div>
    <p v-else-if="!rows.length" class="empty-state">{{ tr('아직 팀 결과물이 없어요. \'팀 결과물 추가\'로 함께 만든 결과를 적어 보세요.') }}</p>
    <ul v-else class="team-list">
      <li v-for="row in rows" :key="row.id" class="event" :data-result="row.id">
        <span class="team-name"><b :id="titleId(row)">{{ row.title }}</b><small>{{ tr(row.kind) }}<template v-if="row.links?.length"> · {{ tr('링크 {n}개', { n: row.links.length }) }}</template></small></span>
        <small class="with-icon"><AppIcon v-if="row.approved" name="check" :size="16" />{{ row.approved ? tr('공개 승인됨') : tr('승인 전') }}</small>
        <!-- 가져오지 않아도 읽을 수 있어야 하고, 방장은 승인하기 전에 내용을 확인한다 -->
        <details v-if="filledSections(row).length || safeLinks(row).length" class="team-body">
          <summary :aria-describedby="titleId(row)">{{ tr('내용 보기') }}</summary>
          <dl>
            <template v-for="sec in filledSections(row)" :key="sec.key"><dt>{{ tr(sec.label) }}</dt><dd>{{ sec.value }}</dd></template>
          </dl>
          <a v-for="link in safeLinks(row)" :key="link" :href="link" target="_blank" rel="noopener noreferrer">{{ link }}</a>
        </details>
        <div class="team-actions">
          <button v-if="teamResultActions(row, role).copy" type="button" class="button-secondary team-result-action" :disabled="!!busy" :aria-busy="busy === `copy:${row.id}` ? 'true' : undefined" :aria-describedby="titleId(row)" @click="copy(row)">{{ busy === `copy:${row.id}` ? tr('가져오는 중') : tr('내 포트폴리오로 가져오기') }}</button>
          <button v-else type="button" class="button-text team-result-action" :aria-describedby="titleId(row)" @click="openPortfolio">{{ tr('가져왔어요 · 내 포트폴리오에서 보기') }}</button>
          <button v-if="teamResultActions(row, role).edit" type="button" class="button-secondary team-result-action team-result-edit" :disabled="!!busy" :aria-describedby="titleId(row)" @click="openEditor(row)">{{ tr('수정') }}</button>
          <button v-if="teamResultActions(row, role).remove" type="button" class="button-text with-icon team-result-action" :disabled="!!busy" :aria-describedby="titleId(row)" @click="remove(row)"><AppIcon name="trash" :size="16" />{{ tr('삭제') }}</button>
          <button v-if="teamResultActions(row, role).revoke" type="button" class="button-secondary team-result-action" :disabled="!!busy" :aria-describedby="titleId(row)" @click="revoke(row)">{{ tr('승인 취소') }}</button>
          <button v-if="teamResultActions(row, role).approve" type="button" class="button-secondary team-result-action" :disabled="!!busy" :aria-describedby="titleId(row)" @click="approve(row)">{{ tr('공개 승인') }}</button>
        </div>
      </li>
    </ul>
  </section>

  <TbModal v-if="editor" size="md" :title="editor.base ? tr('팀 결과물 수정') : tr('팀 결과물 추가')" :locked="saving" :dirty="!saving && JSON.stringify(editor.draft) !== editor.pristine" @close="closeEditor">
    <KeptNotice :draft="keptDraft" />
    <form :id="formId" @submit.prevent="save">
      <label class="input-field">{{ tr('제목') }}<input v-model="editor.draft.title" maxlength="200" autofocus :aria-invalid="titleMissing ? 'true' : undefined" :aria-describedby="titleMissing ? errorId : undefined" /></label>
      <label class="input-field">{{ tr('종류') }}<select v-model="editor.draft.kind"><option v-for="kind in PORTFOLIO_KINDS" :key="kind" :value="kind">{{ tr(kind) }}</option></select></label>
      <template v-for="sec in TEAM_RESULT_SECTIONS" :key="sec.key">
        <label v-if="sec.long" class="input-field">{{ tr(sec.label) }}<textarea v-model="editor.draft[sec.key]" rows="3" maxlength="20000"></textarea></label>
        <label v-else class="input-field">{{ tr(sec.label) }}<input v-model="editor.draft[sec.key]" maxlength="200" /></label>
      </template>
      <label class="input-field">{{ tr('결과물 링크(한 줄에 하나, 최대 {n}개)', { n: MAX_LINKS }) }}<textarea v-model="editor.draft.linksText" rows="2" placeholder="https://" :aria-invalid="linkError ? 'true' : undefined" :aria-describedby="`${formId}-links`"></textarea></label>
      <p :id="`${formId}-links`" class="input-field-help" :data-state="linkError ? 'error' : undefined">{{ linkError || tr('시연 주소나 결과물 문서 주소를 넣어요.') }}</p>
      <p v-if="formError" :id="errorId" class="input-field-help" data-state="error" role="alert">{{ tr(formError) }}</p>
      <p v-if="editor.stale" class="input-field-help">{{ editor.reopen ? tr('창을 닫고 다시 열면 최신 내용에서 수정할 수 있어요. 필요한 내용은 닫기 전에 복사해 두세요.') : tr('필요한 내용은 닫기 전에 복사해 두세요.') }}</p>
    </form>
    <template #footer>
      <TbButton variant="secondary" :disabled="saving" @click="closeEditor">{{ tr('취소') }}</TbButton>
      <TbButton variant="primary" type="submit" :form="formId" :disabled="!!linkError || editor.stale" :loading="saving">{{ saving ? tr('저장하는 중') : editor.base ? tr('저장하기') : tr('추가하기') }}</TbButton>
    </template>
  </TbModal>
</template>

<style scoped>
.team-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--sp-8); margin: var(--space-xl) 0 var(--space-lg); }
.team-head h3 { margin: 0; }
.team-message { margin: 0 0 var(--space-lg); }
.team-list { margin: 0; padding: 0; list-style: none; }
.event { flex-wrap: wrap; }
.team-name { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.team-actions { display: flex; flex-basis: 100%; flex-wrap: wrap; gap: var(--sp-8); }
.team-body { flex-basis: 100%; min-width: 0; overflow-wrap: anywhere; }
.team-body summary { min-height: var(--hit-min); padding: var(--space-md) 0; cursor: pointer; }
.team-body dl { margin: 0; }
.team-body dt { font-weight: 600; }
.team-body dd { margin: 0 0 var(--space-md); white-space: pre-wrap; }
.team-body a { display: block; min-height: var(--hit-min); padding: var(--space-md) 0; }
</style>
