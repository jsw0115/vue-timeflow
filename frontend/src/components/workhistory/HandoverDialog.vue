<script setup>
// 인수인계 문서를 만들어 계정에 저장하는 창(DEC-260). 저장만 하고 내보내기는 저장한 문서의 줄에서 한다. 고치는 기능은 없다.
import { computed, ref, watch } from 'vue'
import KeptNotice from '../KeptNotice.vue'
import PeriodPicker from '../workreport/PeriodPicker.vue'
import { useHistoryPeriod } from './useHistoryPeriod.mjs'
import TbButton from '../../design-system/components/TbButton.vue'
import TbModal from '../../design-system/components/TbModal.vue'
import { tbConfirm } from '../../design-system/components/tbConfirm.js'
import { session } from '../../features/auth/session.js'
import { dayBoundary } from '../../features/records/dayBoundary.mjs'
import { useKeptDraft } from '../../features/records/useKeptDraft.mjs'
import { handoverItems, handoverSections, projectName, secretCount } from '../../features/work/handover.mjs'
import { hasHidden, hideSecrets, isSecretLine, showSecrets } from '../../features/work/secrets.mjs'
import { mdText } from '../../features/work/workSummary.mjs'
import { tr } from '../../store/locale'
import { uuid } from '../../utils/uuid.mjs'

const props = defineProps({
  client: { type: Object, required: true },
  from: { type: String, required: true },
  to: { type: String, required: true },
  summary: { type: Object, required: true },
  // WBS 프로젝트 ID → 제목
  titles: { type: Map, required: true },
})
const emit = defineEmits(['saved', 'close'])
const MAX_PROJECTS = 100

const period = useHistoryPeriod(props.client, '', { from: props.from, to: props.to, summary: props.summary })
const projects = computed(() => period.summary?.projects ?? [])
const picked = () => ({ from: period.state.from, to: period.state.to, includeIds: projects.value.map((project) => project.projectId) })
const draft = ref({ title: '', receiver: '', ...picked(), pending: '', contacts: '', cautions: '' })
// 연 직후의 값. 달라졌으면 닫기 전에 묻는다
const pristine = JSON.stringify(draft.value)
// 기간이 바뀌면 그 기간의 프로젝트를 모두 고른다
let wanted = null // 다시 채울 기간과 그때 고른 프로젝트. 그 기간을 다 읽으면 비운다
watch(() => [period.state.from, period.state.to, period.summary], () => {
  Object.assign(draft.value, picked())
  if (!wanted || !period.summary || wanted.from !== period.state.from || wanted.to !== period.state.to) return
  draft.value.includeIds = draft.value.includeIds.filter((id) => wanted.includeIds.includes(id))
  wanted = null
})

const reason = computed(() => {
  if (!draft.value.title.trim() || !draft.value.receiver.trim()) return tr('문서 제목과 인수자를 적어 주세요.')
  if (period.state.status !== 'ready') return tr('대상 기간의 업무일지를 읽은 뒤에 저장할 수 있어요.')
  if (!draft.value.includeIds.length) return tr('포함할 프로젝트를 하나 이상 골라 주세요.')
  return draft.value.includeIds.length > MAX_PROJECTS ? tr('프로젝트는 100개까지 담을 수 있어요.') : ''
})
const body = computed(() => {
  const { title, receiver, from, to, includeIds } = draft.value
  const texts = ['pending', 'contacts', 'cautions'].map((key) => [key, draft.value[key].trim()]).filter(([, text]) => text)
  return {
    title: title.trim(), receiver: receiver.trim(), ...(session.nickname ? { author: session.nickname } : {}), from, to,
    items: handoverItems(projects.value.filter((project) => includeIds.includes(project.projectId)), props.titles), ...Object.fromEntries(texts),
  }
})
const preview = computed(() => (reason.value ? [] : handoverSections(body.value, dayBoundary.today())))

const saving = ref(false), failure = ref('')
// 같은 내용을 다시 보내면 같은 키라 문서가 둘이 되지 않는다. 내용을 바꾸면 새 키다
let key = uuid(), sent = ''
// 로그인이 만료되면 적던 내용을 보관했다가 같은 계정으로 다시 로그인하면 채운다(DEC-341~343). 창은 히스토리 화면이 연다.
// 연락처와 비밀번호로 보이는 줄은 담지 않는다. 그것을 넣어 보낸 본문도 담지 않아, 그 저장은 같은 키로 이어 보낼 수 없다
const keptDraft = useKeptDraft('handover', {
  id: () => null,
  path: () => '/work/history',
  label: () => (!isSecretLine(draft.value.title) && draft.value.title.trim()) || tr('제목 없음'),
  read() {
    if (JSON.stringify(draft.value) === pristine) return null
    const { contacts, ...rest } = draft.value, data = hideSecrets({ ...rest, ...wanted }), missed = Boolean(contacts.trim()) || hasHidden(data)
    return { data, missed, sent: sent && !missed && !hasHidden(hideSecrets(body.value)) && sent === JSON.stringify(body.value) ? { key, body: body.value } : null }
  },
  fill({ data, sent: first }) {
    const { from, to, includeIds, ...texts } = showSecrets(data)
    Object.assign(draft.value, texts)
    if (from === period.state.from && to === period.state.to) draft.value.includeIds = includeIds
    else {
      wanted = { from, to, includeIds }
      void period.setRange(from, to)
    }
    if (first) { key = first.key; sent = JSON.stringify(first.body) }
    return true
  },
  guard: true,
})
async function save() {
  if (saving.value || reason.value) return
  const owner = session.userId, doc = body.value, n = secretCount(doc)
  failure.value = ''
  if (n && !(await tbConfirm({ title: tr('이대로 저장할까요?'), description: tr('비밀번호로 보이는 줄이 {n}개 있어요. 저장하지만 내보낸 문서에서는 빠져요.', { n }), confirmLabel: tr('저장') }))) return
  if (session.userId !== owner || saving.value) return
  if (sent && sent !== JSON.stringify(doc)) key = uuid()
  sent = JSON.stringify(doc)
  saving.value = true
  try {
    emit('saved', await keptDraft.send(() => props.client.createHandover(doc, key)))
  } catch (error) {
    // 앞서 저장된 문서가 그 사이 지워졌다. 같은 키로는 다시 저장되지 않는다
    if (error?.status === 404) key = uuid()
    // 400·409와 시간 초과는 서버·요청 도구가 까닭을 준다(100건 한도 등)
    failure.value = [400, 409].includes(error?.status) || error?.timeout ? tr(error.message) : tr('문서를 저장하지 못했어요. 적은 내용은 그대로 있어요. 잠시 뒤 다시 저장해 주세요.')
  } finally { saving.value = false }
}
function close() {
  if (saving.value) return
  keptDraft.discard()
  emit('close')
}
</script>

<template>
  <TbModal :title="tr('인수인계 문서 생성')" :dirty="JSON.stringify(draft) !== pristine" :locked="saving" @close="close">
    <KeptNotice :draft="keptDraft" />
    <label class="input-field">{{ tr('문서 제목') }}<input v-model="draft.title" maxlength="200" :placeholder="tr('예: 타임바 리뉴얼 인수인계')" autofocus /></label>
    <label class="input-field">{{ tr('인수자') }}<input v-model="draft.receiver" maxlength="100" :placeholder="tr('예: 서연')" /></label>

    <div class="section-label">{{ tr('대상 기간') }}</div>
    <PeriodPicker :period="period" :options="[]">
      <fieldset class="handover-projects">
        <legend class="section-label">{{ tr('포함할 프로젝트 ({n}/{all})', { n: draft.includeIds.length, all: projects.length }) }}</legend>
        <label v-for="project in projects" :key="project.projectId" class="task">
          <input v-model="draft.includeIds" type="checkbox" :value="project.projectId" />
          <span><b>{{ projectName(project, titles, tr('이름 없는 프로젝트')) }}</b><small class="num">{{ mdText(project.md) }} MD</small></span>
        </label>
        <p v-if="!projects.length" class="input-field-help">{{ tr('이 기간에는 업무 기록이 없어요.') }}</p>
      </fieldset>
    </PeriodPicker>

    <label class="input-field">{{ tr('진행중 · 미완료 업무') }}<textarea v-model="draft.pending" rows="3" maxlength="5000" :placeholder="tr('한 줄에 하나씩 적어주세요')"></textarea></label>
    <label class="input-field">{{ tr('관련 담당자 · 연락처') }}<textarea v-model="draft.contacts" rows="2" maxlength="5000" aria-describedby="handover-contacts-help" :placeholder="tr('예: API 문의 - 민준 (minjun@timebar.kr)')"></textarea><span id="handover-contacts-help" class="input-field-help">{{ tr('다른 사람의 연락처는 필요한 것만 적어 주세요.') }}</span></label>
    <label class="input-field">{{ tr('주의사항') }}<textarea v-model="draft.cautions" rows="2" maxlength="5000" :placeholder="tr('예: 배포는 화요일 오전에만 진행')"></textarea></label>

    <div v-if="preview.length" class="doc-preview">
      <span class="pill">{{ tr('미리보기') }}</span>
      <!-- 문서 본문은 표시 언어와 관계없이 한국어다 -->
      <div class="handover-preview" lang="ko">
        <template v-for="(section, index) in preview" :key="index">
          <ul v-if="section.type === 'list'"><li v-for="(line, i) in section.items" :key="i">{{ line }}</li></ul>
          <ul v-else-if="section.type === 'table'"><li v-for="(cells, i) in section.rows" :key="i">{{ cells[0] }} · {{ cells[1] }} MD<template v-if="cells[2]"> · {{ cells[2] }}</template></li></ul>
          <p v-else :data-type="section.type">{{ section.text }}</p>
        </template>
      </div>
    </div>
    <p v-if="reason" class="input-field-help">{{ reason }}</p>
    <p v-if="failure" class="input-field-help" data-state="error" role="alert">{{ failure }}</p>

    <template #footer>
      <TbButton variant="secondary" @click="close">{{ tr('취소') }}</TbButton>
      <TbButton variant="primary" :loading="saving" :disabled="Boolean(reason)" :disabled-reason="reason" @click="save">{{ tr('저장') }}</TbButton>
    </template>
  </TbModal>
</template>

<style scoped>
.handover-projects { min-width: 0; margin: 0; padding: 0; border: 0; }
.handover-projects .task { border-bottom: 1px solid var(--c-line); }
.handover-projects .task span { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.handover-preview { margin-top: var(--sp-8); overflow-wrap: anywhere; }
.handover-preview p { margin: var(--sp-8) 0 0; }
.handover-preview p:is([data-type='title'], [data-type='h2']) { font-weight: 600; }
.handover-preview ul { margin: var(--sp-4) 0 0; padding-left: var(--sp-20); }
</style>
