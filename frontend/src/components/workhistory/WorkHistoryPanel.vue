<script setup>
// 업무일지에서 누적한 프로젝트별 MD와, 계정에 저장한 인수인계 문서의 목록·내보내기·삭제(DEC-258·DEC-260).
import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue'
import HandoverDialog from './HandoverDialog.vue'
import { HISTORY_PERIODS, useHistoryPeriod } from './useHistoryPeriod.mjs'
import HelpPopover from '../HelpPopover.vue'
import ListLoadState from '../ListLoadState.vue'
import PageActions from '../PageActions.vue'
import PeriodPicker from '../workreport/PeriodPicker.vue'
import ReportTable from '../workreport/ReportTable.vue'
import TbButton from '../../design-system/components/TbButton.vue'
import TbStateView from '../../design-system/components/TbStateView.vue'
import { tbConfirm } from '../../design-system/components/tbConfirm.js'
import { savedText } from '../../features/attachments/saveBlob.mjs'
import { apiRequest } from '../../features/auth/apiRequest.js'
import { kept, keptEntries } from '../../features/auth/keptDrafts.mjs'
import { inApp, session } from '../../features/auth/session.js'
import { dayBoundary } from '../../features/records/dayBoundary.mjs'
import { deleteScopeText } from '../../features/records/deleteNotice.mjs'
import { handoverSections, projectName, secretCount } from '../../features/work/handover.mjs'
import { cents, mdText } from '../../features/work/workSummary.mjs'
import { createWorkDaysClient } from '../../features/work/workDaysClient.mjs'
import { exportPdf, exportWord, sectionsToHtml } from '../../store/docExport'
import { tr } from '../../store/locale'
import { wbsNodes, wbsStore } from '../../store/wbs'
import { logAccess, workPrivacy } from '../../store/workPrivacy'

// 화면은 계정마다 새로 만들어진다. 그 사이 끝난 확인 창이나 저장이 다른 계정으로 나가지 않게 한 번 더 막는다
const owner = session.userId
const client = createWorkDaysClient((path, options) => (session.userId === owner ? apiRequest(path, options) : Promise.reject(new Error('stale account'))))

/* ---------- 누적 MD ---------- */
const TITLES_SHOWN = 5
const period = useHistoryPeriod(client, owner)
void period.load()
const projects = computed(() => period.summary?.projects ?? [])
const totalMd = computed(() => projects.value.reduce((sum, project) => sum + cents(project.md), 0) / 100)
const titles = computed(() => new Map(wbsNodes.value.map((node) => [String(node.id), node.title])))
const columns = computed(() => [{ key: 'name', label: tr('프로젝트') }, { key: 'tasks', label: tr('주요 작업') }, { key: 'md', label: 'MD', num: true }])
const rows = computed(() => projects.value.map((project) => ({ key: project.projectId, name: projectName(project, titles.value, tr('이름 없는 프로젝트')), tasks: project.titles.slice(0, TITLES_SHOWN).join(', '), md: mdText(project.md) })))

/* ---------- 저장한 문서 ---------- */
const PAGE = 20, MAX_DOCS = 100
const docs = reactive({ status: 'loading', items: [], total: 0 })
const docsTitle = ref(null)
let size = PAGE, run = 0
async function loadDocs() {
  const at = ++run
  try {
    const page = await client.handovers(size)
    if (at === run) Object.assign(docs, { status: 'ready', items: page.items, total: page.total })
  } catch {
    if (at === run) docs.status = 'error'
  }
}
void loadDocs()
onBeforeUnmount(() => { run++ })
function retryDocs() { docs.status = 'loading'; return loadDocs() }
const hasMore = computed(() => docs.items.length < docs.total && docs.items.length < MAX_DOCS)
async function more() {
  size = Math.min(size + PAGE, MAX_DOCS)
  await loadDocs()
  await nextTick()
  // 더 읽을 것이 없으면 누른 단추가 사라진다
  if (!hasMore.value) docsTitle.value?.focus()
}

const notice = ref(''), sent = ref('')
const creating = ref(false)
function openCreate() { notice.value = sent.value = ''; creating.value = true }
// 로그인 전에 적던 문서가 있으면 창을 다시 연다. 채우는 일은 창이 한다(DEC-341)
watch(() => {
  if (creating.value || kept.moving || period.state.status !== 'ready') return false
  const rows = keptEntries().filter((entry) => entry.key.startsWith('handover:'))
  return rows.length === 1 || rows.some((entry) => entry.key === kept.opening)
}, (waiting) => { if (waiting) openCreate() }, { immediate: true })
async function onSaved() {
  // 접근 기록은 이 브라우저에 남는다. 문서의 제목·인수자·내용을 적지 않는다
  logAccess('인수인계 문서 생성')
  creating.value = false
  sent.value = tr('인수인계 문서를 저장했어요.')
  await loadDocs()
}
async function removeDoc(doc) {
  if (!(await tbConfirm({
    tone: 'destructive',
    title: tr('인수인계 문서를 지울까요?'),
    description: tr('‘{title}’ 문서를 지워요.', { title: doc.title }) + '\n' + deleteScopeText('server'),
    confirmLabel: tr('삭제'),
  }))) return
  notice.value = sent.value = ''
  try {
    await client.removeHandover(doc.id, doc.version)
    sent.value = tr('인수인계 문서를 지웠어요.')
  } catch (error) {
    // 다른 곳에서 이미 지운 문서는 목록만 다시 읽는다
    if (error?.status !== 404) { notice.value = tr('문서를 지우지 못했어요. 잠시 뒤 다시 시도해 주세요.'); return }
  }
  await loadDocs()
  await nextTick()
  docsTitle.value?.focus()
}

const writtenOn = (doc) => dayBoundary.today(new Date(doc.createdAt))
const watermark = () => (workPrivacy.watermarkExports ? `타임바 다이어리 · ${session.nickname} · ${dayBoundary.today()}` : '')
// 내보내는 중인 문서와 형식(`id:형식`). 모든 줄의 단추가 함께 쓴다
const exporting = ref('')
async function exportDoc(doc, kind) {
  if (exporting.value) return
  notice.value = sent.value = ''
  exporting.value = `${doc.id}:${kind}`
  // 웹은 누른 순간에 창을 열어야 막히지 않는다. 이 앞에 await를 두지 않는다
  const result = await (kind === 'pdf' ? exportPdf : exportWord)({ title: doc.title, bodyHtml: sectionsToHtml(handoverSections(doc, writtenOn(doc))), watermark: watermark() }).finally(() => { exporting.value = '' })
  if (!result.ok) { notice.value = tr(result.reason); return }
  if (result.status !== 'cancelled') logAccess('인수인계 문서 내보내기')
  // 저장하지 않았거나 저장했는지 모르면 보냈다고 하지 않는다
  if (['cancelled', 'unknown', 'printed'].includes(result.status)) notice.value = savedText(result, '')
  else sent.value = savedText(result, '')
}
</script>

<template>
  <div class="work-history">
    <div class="page-tools">
      <HelpPopover
        :title="tr('업무 히스토리 · 인수인계')"
        :summary="tr('업무일지의 프로젝트별 공수를 모아 보고, 자리를 옮기거나 휴가를 갈 때 인수인계 문서로 남기는 화면이에요.')"
        :steps="[
          tr('기간을 고르고 프로젝트별 누적 MD를 확인해요.'),
          tr('‘인수인계 문서 생성’을 눌러 제목과 인수자를 적어요.'),
          tr('포함할 프로젝트를 고르고, 진행중 업무·담당자·주의사항을 적어 저장해요.'),
          tr('저장한 문서의 줄에서 PDF 또는 Word로 내보내요.'),
        ]"
        :terms="[{ term: tr('누적 MD'), desc: tr('고른 기간의 업무일지에서 그 프로젝트에 쓴 공수의 합계예요. 1 MD는 하루예요.') }]"
        :tips="[tr('보안 설정에서 워터마크를 켜두면 내보낸 문서에 작성자와 날짜가 남아요.')]"
      />
      <span></span>
      <PageActions><TbButton :variant="projects.length ? 'primary' : 'secondary'" :disabled="!projects.length" :disabled-reason="tr('이 기간에 업무 기록이 있어야 만들 수 있어요.')" @click="openCreate">{{ tr('인수인계 문서 생성') }}</TbButton></PageActions>
    </div>

    <ListLoadState :store="wbsStore" loading="프로젝트를 불러오는 중이에요." failed="프로젝트를 불러오지 못했어요. 연결을 확인하고 다시 시도해 주세요." />
    <PeriodPicker :period="period" :options="HISTORY_PERIODS">
      <div class="metrics history-metrics">
        <article><span>{{ tr('고른 기간 합계') }}</span><b class="figure">{{ mdText(totalMd) }} MD</b></article>
        <article><span>{{ tr('프로젝트') }}</span><b class="figure">{{ projects.length }}</b></article>
        <article><span>{{ tr('인수인계 문서') }}</span><b :class="docs.status === 'ready' ? 'figure' : 'figure-empty'">{{ docs.status === 'ready' ? tr('{n}건', { n: docs.total }) : '–' }}</b></article>
      </div>
      <p v-if="period.summary.needsSplit || period.summary.unknown" class="history-note">
        <span v-if="period.summary.needsSplit">{{ tr('나누지 않은 날 {n}일은 합계에 없어요.', { n: period.summary.needsSplit }) }}</span>
        <span v-if="period.summary.unknown">{{ tr('미확인 {n}일: 근무일인데 기록이 없어요.', { n: period.summary.unknown }) }}</span>
        <RouterLink class="inline-link" to="/work">{{ tr('업무 리포트에서 점검') }}</RouterLink>
      </p>
      <ReportTable v-if="projects.length" :caption="tr('프로젝트별 누적 MD')" :columns="columns" :rows="rows">
        <template #tasks="{ row }"><span class="history-tasks">{{ row.tasks }}</span></template>
      </ReportTable>
      <TbStateView v-else state="empty" :title="tr('이 기간에는 업무 기록이 없어요')" :body="tr('업무일지를 쓰면 프로젝트별 공수가 여기에 쌓여요.')" :action="{ label: tr('업무일지 쓰기'), to: '/work/log' }" />
    </PeriodPicker>

    <section class="card history-docs">
      <h3 ref="docsTitle" tabindex="-1">{{ tr('저장한 인수인계 문서') }}</h3>
      <p v-if="notice || sent" class="input-field-help" role="status">{{ notice || sent }}</p>
      <TbStateView v-if="docs.status === 'loading'" state="loading" :title="tr('인수인계 문서를 불러오는 중이에요')" />
      <TbStateView v-else-if="docs.status === 'error'" state="error" :title="tr('인수인계 문서를 불러오지 못했어요')" :body="tr('연결을 확인하고 다시 시도해 주세요.')" :action="{ label: tr('다시 시도'), onClick: retryDocs }" />
      <p v-else-if="!docs.items.length" class="history-note">{{ tr('아직 저장한 문서가 없어요.') }}</p>
      <template v-else>
        <ul class="history-doc-list">
          <li v-for="doc in docs.items" :key="doc.id">
            <div class="history-doc">
              <b>{{ doc.title }}</b>
              <small>{{ tr('인수자 {name}', { name: doc.receiver }) }} · <span class="num">{{ doc.from }} ~ {{ doc.to }}</span> · {{ tr('작성일 {date}', { date: writtenOn(doc) }) }}</small>
              <small v-if="secretCount(doc)">{{ tr('비밀번호로 보이는 {n}줄은 내보낼 때 빠져요.', { n: secretCount(doc) }) }}</small>
            </div>
            <div class="history-doc-actions">
              <TbButton v-for="kind in ['pdf', 'word']" :key="kind" variant="secondary" :aria-label="`${doc.title} ${kind === 'pdf' ? tr('PDF로 내보내기') : tr('Word로 내보내기')}`" :loading="exporting === `${doc.id}:${kind}`" :disabled="Boolean(exporting) && exporting !== `${doc.id}:${kind}`" @click="exportDoc(doc, kind)">{{ kind === 'pdf' ? 'PDF' : 'Word' }}</TbButton>
              <TbButton variant="ghost" :aria-label="`${doc.title} ${tr('삭제')}`" @click="removeDoc(doc)">{{ tr('삭제') }}</TbButton>
            </div>
          </li>
        </ul>
        <TbButton v-if="hasMore" variant="secondary" @click="more">{{ tr('더 보기') }}</TbButton>
        <p class="form-note">{{ inApp ? tr('PDF와 Word는 기기의 공유 창이나 인쇄 화면에서 저장할 곳을 골라요.') : tr('PDF는 인쇄 창에서 ‘PDF로 저장’을 선택하면 돼요. Word는 .doc 파일로 내려받아요.') }}</p>
      </template>
    </section>

    <HandoverDialog v-if="creating" :client="client" :from="period.state.from" :to="period.state.to" :summary="period.summary" :titles="titles" @saved="onSaved" @close="creating = false" />
  </div>
</template>

<style scoped>
.work-history { display: grid; gap: var(--sp-16); min-width: 0; }
.work-history .page-tools { margin: 0; }
/* 공통 .metrics는 좁은 화면에서 두 칸이 된다. 이 화면은 세 지표를 한 줄에 두고, 좁으면 한 줄에 하나씩 둔다 */
.history-metrics { grid-template-columns: repeat(3, minmax(0, 1fr)); margin: 0; }
.history-metrics article { min-height: 0; }
.history-note { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-4) var(--sp-12); margin: 0; color: var(--c-muted); font-size: var(--t-caption-size); line-height: var(--t-caption-line); }
.history-note a { display: inline-flex; align-items: center; min-height: var(--hit-min); }
.history-docs { min-width: 0; padding: var(--sp-16); }
.history-docs h3 { margin: 0 0 var(--sp-8); }
.history-doc-list { margin: 0 0 var(--sp-12); padding: 0; list-style: none; }
.history-doc-list li { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--sp-8) var(--sp-16); padding: var(--sp-12) 0; border-bottom: 1px solid var(--c-line); }
.history-doc { display: grid; flex: 1 1 16rem; gap: var(--sp-4); min-width: 0; overflow-wrap: anywhere; }
.history-doc small { color: var(--c-muted); }
.history-doc-actions { display: flex; flex-wrap: wrap; gap: var(--sp-8); }
@media (max-width: 599.98px) {
  .history-metrics { grid-template-columns: minmax(0, 1fr); }
  .history-tasks { display: -webkit-box; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; text-align: right; }
}
</style>
