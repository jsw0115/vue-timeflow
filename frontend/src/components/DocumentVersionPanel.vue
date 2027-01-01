<script setup>
// 이력서·경력기술서·포트폴리오의 버전 기록(PR-25). 지금 서버에 저장된 내용을 그대로 고정해 두고, 지원 기록에 제출본으로 이을 수 있다.
import { computed, onMounted, ref } from 'vue'
import DocumentVersionViewer from './DocumentVersionViewer.vue'
import DocumentVersionCompare from './DocumentVersionCompare.vue'
import KeptNotice from './KeptNotice.vue'
import { apiRequest } from '../features/auth/apiRequest.js'
import { saveResult } from '../features/records/resend.mjs'
import { useKeptDraft } from '../features/records/useKeptDraft.mjs'
import { LANGUAGES, MAX_VERSIONS, createDocumentVersionClient, languageLabel, documentLabel, savedAt, versionErrorText, versionName as plainName } from '../features/career/documentVersions.mjs'
import { tr } from '../store/locale'
import { tbConfirm } from '../design-system/components/tbConfirm.js'
import { deleteScopeText } from '../features/records/deleteNotice.mjs'

const props = defineProps({ document: { type: String, required: true } })
const client = createDocumentVersionClient(apiRequest)
const versions = ref([])
const status = ref('loading')
const label = ref('')
const note = ref('')
const language = ref('ko')
const busy = ref(false)
const message = ref('')
const announce = ref('')
const viewing = ref(null)
// 비교(PR-25): 기본은 바로 앞 버전 → 최신 버전이다
const compareBase = ref('')
const compareTarget = ref('')
const comparing = ref(null)
function resetCompare() { compareTarget.value = versions.value[0]?.id ?? ''; compareBase.value = versions.value[1]?.id ?? '' }
const name = computed(() => tr(documentLabel(props.document)))
const versionName = (version) => plainName(version, tr)

async function load() {
  try { versions.value = (await client.list(props.document)) ?? []; status.value = 'ready'; resetCompare() } catch (error) { status.value = 'error'; message.value = versionErrorText(error) }
}
onMounted(load)
function clearForm() { label.value = ''; note.value = ''; language.value = 'ko' }
// 로그인이 만료되면 적던 칸을 보관했다가 같은 계정으로 다시 로그인하면 그 문서의 칸에 채운다(DEC-341~343)
const TAB = { 'cover-letter': 'cover' }
const keptDraft = useKeptDraft('docversion', {
  id: () => null,
  path: () => '/work/career?tab=' + (TAB[props.document] ?? props.document),
  label: () => label.value.trim() || tr('{name} 버전', { name: name.value }),
  read: () => (label.value || note.value || language.value !== 'ko' ? { data: { document: props.document, label: label.value, note: note.value, language: language.value } } : null),
  fill({ data }) {
    if (data.document !== props.document) return
    label.value = data.label; note.value = data.note; language.value = data.language
    return true
  },
  clear: clearForm,
  guard: true,
})
async function save() {
  busy.value = true; message.value = ''; announce.value = ''
  const finish = keptDraft.begin()
  try {
    const created = await client.create(props.document, { label: label.value, note: note.value, language: language.value })
    finish('saved')
    // 언어도 기본값(한국어)으로 되돌려, 다음 버전이 모르는 사이 영어로 남지 않게 한다
    clearForm()
    announce.value = tr('‘{name}’ 버전을 저장했어요.', { name: versionName(created) })
    await load()
  } catch (error) { finish(saveResult(error)); message.value = versionErrorText(error) } finally { busy.value = false }
}
async function remove(version) {
  if (!(await tbConfirm({
    tone: 'destructive',
    title: tr('‘{name}’ 버전을 지울까요?', { name: versionName(version) }),
    description: tr('원본 문서는 그대로예요.') + ' ' + deleteScopeText('server'),
    confirmLabel: tr('버전 삭제'),
  }))) return
  busy.value = true; message.value = ''; announce.value = ''
  try { await client.remove(version.id); announce.value = tr('‘{name}’ 버전을 지웠어요.', { name: versionName(version) }); await load() } catch (error) { message.value = versionErrorText(error) } finally { busy.value = false }
}
</script>

<template>
  <section class="card document-versions" :aria-labelledby="'versions-' + document">
    <h3 :id="'versions-' + document">{{ tr('{name} 버전', { name }) }} <span class="figure">{{ versions.length }}/{{ MAX_VERSIONS }}</span></h3>
    <p class="input-field-help">{{ tr('지금 저장된 {name} 내용을 그대로 고정해 둬요. 나중에 고쳐도 저장한 버전은 바뀌지 않고, 지원 기록에 제출본으로 연결할 수 있어요. 저장하지 않은 수정은 버전에 들어가지 않아요.', { name }) }}</p>
    <p class="input-field-help">{{ tr('영어본은 지금 문서를 영어로 고쳐 저장한 뒤 언어를 \'영어\'로 골라 버전으로 남겨요. 한국어 원문은 그 전에 한국어 버전으로 남겨 두면 덮어써도 버전에 그대로 있어요.') }}</p>
    <KeptNotice :draft="keptDraft" />
    <div class="version-form">
      <label>{{ tr('버전 이름(선택)') }}<input v-model="label" maxlength="100" :placeholder="tr('예: 가나다 제출용')" /></label>
      <label>{{ tr('바뀐 점(선택)') }}<input v-model="note" maxlength="500" :placeholder="tr('예: 성과 문장 수정')" /></label>
      <label>{{ tr('버전 언어') }}<select v-model="language"><option v-for="l in LANGUAGES" :key="l.id" :value="l.id">{{ tr(l.label) }}</option></select></label>
      <button type="button" class="button-secondary" :disabled="busy || versions.length >= MAX_VERSIONS" :aria-busy="busy ? 'true' : undefined" @click="save">{{ tr('지금 내용으로 버전 저장') }}</button>
    </div>
    <p v-if="status === 'loading'" class="input-field-help" role="status">{{ tr('버전을 불러오는 중이에요.') }}</p>
    <ul v-else-if="versions.length" class="version-list">
      <li v-for="v in versions" :key="v.id">
        <span class="version-name"><b>{{ versionName(v) }} <span class="tag">{{ tr(languageLabel(v.language)) }}</span></b><small>{{ tr('저장 시각') }} <span class="figure">{{ savedAt(v.createdAt) }}</span><template v-if="v.note"> · {{ v.note }}</template></small><small v-if="v.applicationCount">{{ tr('지원 {n}건에 제출본으로 연결돼 지울 수 없어요', { n: v.applicationCount }) }}</small></span>
        <span class="version-actions">
          <button type="button" class="button-text" :aria-label="tr('{name} 열기', { name: versionName(v) })" @click="viewing = v.id">{{ tr('열기') }}</button>
          <button type="button" class="button-text" :disabled="busy || v.applicationCount > 0" :aria-label="tr('{name} 지우기', { name: versionName(v) })" @click="remove(v)">{{ tr('지우기') }}</button>
        </span>
      </li>
    </ul>
    <p v-else-if="status === 'ready'" class="input-field-help">{{ tr('아직 저장한 버전이 없어요.') }}</p>
    <div v-if="versions.length >= 2" class="version-compare">
      <label>{{ tr('기준 버전') }}<select v-model="compareBase"><option v-for="v in versions" :key="v.id" :value="v.id">{{ versionName(v) }}</option></select></label>
      <label>{{ tr('비교할 버전') }}<select v-model="compareTarget"><option v-for="v in versions" :key="v.id" :value="v.id">{{ versionName(v) }}</option></select></label>
      <button type="button" class="button-secondary" :disabled="!compareBase || !compareTarget || compareBase === compareTarget" @click="comparing = { baseId: compareBase, targetId: compareTarget }">{{ tr('비교하기') }}</button>
    </div>
    <p class="sr-only" role="status">{{ announce }}</p>
    <p v-if="message" class="input-field-help" data-state="error" role="alert">{{ tr(message) }}</p>
    <DocumentVersionViewer v-if="viewing" :version-id="viewing" @close="viewing = null" />
    <DocumentVersionCompare v-if="comparing" :base-id="comparing.baseId" :target-id="comparing.targetId" @close="comparing = null" />
  </section>
</template>

<style scoped>
.document-versions { display: grid; gap: var(--space-sm); margin-top: var(--space-lg); }
.document-versions h3, .document-versions p { margin: 0; }
.version-form { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); align-items: end; gap: var(--space-sm); }
.version-form label { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--space-xs); margin: 0; }
.version-compare { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); align-items: end; gap: var(--space-sm); }
.version-compare label { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--space-xs); margin: 0; }
.version-list { display: grid; gap: var(--space-xs); margin: 0; padding: 0; list-style: none; }
.version-list li { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-xs) var(--space-md); padding: var(--space-sm) 0; border-top: 1px solid var(--color-hairline); }
.version-name { display: grid; gap: 2px; min-width: 0; overflow-wrap: anywhere; }
.version-name small { color: var(--color-muted); font-size: var(--type-caption-size); }
.version-actions { display: flex; gap: var(--space-sm); }
.figure { font-variant-numeric: tabular-nums; }
</style>
