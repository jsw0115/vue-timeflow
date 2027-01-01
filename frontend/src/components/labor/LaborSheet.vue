<script setup>
// 한 달의 공수 항목을 계정에 저장하고 확정·해제한다(DEC-259). 산정 MD는 인원·기간·투입률로 계산하고 실제 MD와 견준다.
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'
import HelpPopover from '../HelpPopover.vue'
import KeptNotice from '../KeptNotice.vue'
import ListLoadState from '../ListLoadState.vue'
import TermHint from '../TermHint.vue'
import RecordSave from '../workreport/RecordSave.vue'
import ReportTable from '../workreport/ReportTable.vue'
import { workRecord } from '../workreport/workRecord.mjs'
import TbBadge from '../../design-system/components/TbBadge.vue'
import TbButton from '../../design-system/components/TbButton.vue'
import TbIconButton from '../../design-system/components/TbIconButton.vue'
import TbModal from '../../design-system/components/TbModal.vue'
import TbStateView from '../../design-system/components/TbStateView.vue'
import { tbConfirm } from '../../design-system/components/tbConfirm.js'
import { apiRequest } from '../../features/auth/apiRequest.js'
import { keptEntries } from '../../features/auth/keptDrafts.mjs'
import { session, sessionNotice } from '../../features/auth/session.js'
import { formatDate, formatWon } from '../../features/i18n/locale.mjs'
import { dayBoundary } from '../../features/records/dayBoundary.mjs'
import { mayLeave, useKeptDraft } from '../../features/records/useKeptDraft.mjs'
import { MAX_ROWS, byProject, costOf, diffMd, logEffort, offPlan, plannedMd, rowProblems, sameItems, toBody, toDraft, totals, withRate } from '../../features/work/labor.mjs'
import { addDays, mdText, summarize } from '../../features/work/workSummary.mjs'
import { createWorkDaysClient } from '../../features/work/workDaysClient.mjs'
import { bodyLocale, tr } from '../../store/locale'
import { wbsNodes, wbsStore } from '../../store/wbs'
import { uuid } from '../../utils/uuid.mjs'

const MD_PER_MM = 20 // 1 MM = 20 MD (월 평균 근무일)

// 화면은 계정마다 새로 만들어진다. 그 사이 끝난 확인 창이나 저장이 다른 계정으로 나가지 않게 한 번 더 막는다
const owner = session.userId
const client = createWorkDaysClient((path, options) => (session.userId === owner ? apiRequest(path, options) : Promise.reject(new Error('stale account'))))

const record = workRecord({ read: (month) => client.labor(month), write: (month, body) => keptDraft.send(() => client.saveLabor(month, body)), toDraft, toBody })
const state = record.state
const rows = computed(() => state.draft?.items ?? [])
const locked = computed(() => !!state.record?.confirmedAt)
// 다른 곳에서 확정해 저장이 409가 된 상태. 이때는 저장 단추 대신 안내를 그린다
const confirmedElsewhere = computed(() => !!state.latest?.record?.confirmedAt)

/* ---------- 달 ---------- */
let alive = true
async function start() {
  await dayBoundary.settled()
  // 로그인 전에 적던 달이 있으면 그 달을 연다
  const waiting = keptEntries().find((entry) => entry.key.startsWith('labor:'))
  if (alive) void record.load(waiting?.key.slice('labor:'.length) ?? dayBoundary.today().slice(0, 7))
}
void start()
const shifted = (month, n) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)) - 1 + n, 1)).toISOString().slice(0, 7)
const monthLabel = computed(() => (state.key ? formatDate(new Date(state.key + '-01T12:00:00'), bodyLocale.value, { year: 'numeric', month: 'long' }) : ''))
const monthTitle = ref(null), notice = ref(''), failure = ref(''), busy = ref(false)
async function moveMonth(n) {
  if (state.saving || busy.value || !state.key || !(await mayDrop())) return
  notice.value = failure.value = ''
  void record.load(shifted(state.key, n))
}
/** 누른 단추가 사라져 포커스가 풀렸으면 달 제목으로 보낸다. */
async function refocus() {
  await nextTick()
  if (document.activeElement === document.body) monthTitle.value?.focus()
}

/* ---------- 떠나기 ---------- */
const showAdd = ref(false)
const emptyDraft = () => ({ title: '', role: '', projectId: '', people: 1, days: 5, ratio: 100, rate: '', actualMd: 0 })
const draft = ref(emptyDraft())
const pristine = ref('')
const unsaved = () => state.dirty || addingTyped()
const addingTyped = () => showAdd.value && JSON.stringify(draft.value) !== pristine.value
// 로그인이 만료되면 고친 항목과 추가하던 항목을 보관했다가 같은 계정으로 다시 로그인하면 채운다(DEC-341~343)
const keptDraft = useKeptDraft('labor', {
  id: () => state.key || undefined,
  path: () => '/work/labor',
  label: () => `${monthLabel.value} ${tr('공수')}`,
  read: () => (unsaved() ? {
    data: { items: state.dirty ? state.draft.items : undefined, adding: addingTyped() ? draft.value : undefined },
    base: { version: state.record?.version, items: state.draft ? JSON.parse(state.base).items : [] },
  } : null),
  // 확정한 달에는 항목을 더할 수 없다. 추가하던 항목만 있으면 해제한 뒤에 채운다
  ready: () => state.status === 'ready' && (!locked.value || Boolean(keptEntries().find((entry) => entry.key === 'labor:' + state.key)?.data.items)),
  fill({ data, base }) {
    if (data.items) record.refill({ draft: { items: data.items }, version: base.version })
    if (state.latest) {
      // 비교할 때까지 처음 본 항목과 확정하기 전 상태를 기준으로 둔다
      state.base = JSON.stringify({ items: base.items })
      if (state.record) state.record.confirmedAt = null
    }
    if (data.adding) {
      if (locked.value) return false
      openAdd()
      Object.assign(draft.value, data.adding)
    }
    return unsaved() || 'saved'
  },
})
// 로그아웃하거나 계정이 바뀌었으면 남길 것이 없으므로 묻지 않는다
const mayDrop = async (to) => {
  if (session.userId !== owner || !unsaved()) return true
  if (!(await mayLeave(to))) return false
  keptDraft.discard()
  return true
}
onBeforeRouteLeave(mayDrop)
function guardUnload(event) {
  if (!unsaved()) return
  event.preventDefault()
  event.returnValue = true
}
onMounted(() => window.addEventListener('beforeunload', guardUnload))
onBeforeUnmount(() => {
  window.removeEventListener('beforeunload', guardUnload)
  alive = false
  // 계정이 바뀌면 이 화면은 묻지 못하고 사라진다. 사라진 사실만 알린다
  if (session.userId !== owner && unsaved() && !keptDraft.wasKept()) sessionNotice.lostDraft = true
  record.dispose()
})

/* ---------- 금액 ---------- */
const rates = reactive({ status: 'loading', record: null })
async function loadRates() {
  rates.status = 'loading'
  try { Object.assign(rates, { record: (await client.rates()) ?? null, status: 'ready' }) } catch { rates.status = 'error' }
}
void loadRates()
const priced = computed(() => rates.status === 'ready' && rates.record?.enabled === true)
// 비용은 원화다. 한국어는 "12,000원", 다른 언어는 통화 기호로 보인다
const won = (n) => (bodyLocale.value === 'ko' ? n.toLocaleString('ko-KR') + '원' : formatWon(n, bodyLocale.value))

/* ---------- 프로젝트 ---------- */
const titles = computed(() => new Map(wbsNodes.value.map((node) => [String(node.id), node.title])))
const projects = computed(() => wbsNodes.value.filter((node) => !node.parentId).map((node) => ({ id: String(node.id), title: node.title })))
const nameOf = (id) => titles.value.get(id) ?? tr('이름 없는 프로젝트')
// 지운 프로젝트가 걸린 행은 값을 남긴다
const optionsFor = (id) => (!id || projects.value.some((project) => project.id === id) ? projects.value : [...projects.value, { id, title: nameOf(id) }])
function pickProject(row, id) {
  row.projectId = id
  // 단가가 비어 있을 때만 프로젝트 단가를 한 번 채운다
  if (id && priced.value) row.rate = withRate(row, rates.record.rates).rate
}
function pickDraftProject(id) {
  pickProject(draft.value, id)
  if (id && !draft.value.title.trim()) draft.value.title = nameOf(id)
}

/* ---------- 항목 ---------- */
const problems = computed(() => new Map(rows.value.map((row) => [row.id, rowProblems(row)])))
const invalid = (row, key) => (problems.value.get(row.id)?.has(key) ? 'true' : undefined)
const INVALID = '표시한 칸을 확인해 주세요. 인원 1~100, 기간 1~31일, 투입률 1~100%, 실제 MD 0~3100(소수 둘째 자리), 일단가 1억 원까지예요.'
const problem = computed(() => ([...problems.value.values()].some((keys) => keys.size) ? tr(INVALID) : ''))
const full = computed(() => rows.value.length >= MAX_ROWS)

const tried = ref(false)
const draftProblems = computed(() => rowProblems(draft.value))
const draftInvalid = (key) => (tried.value && draftProblems.value.has(key) ? 'true' : undefined)
function openAdd() {
  draft.value = emptyDraft()
  pristine.value = JSON.stringify(draft.value)
  tried.value = false
  showAdd.value = true
}
function addRow() {
  if (locked.value || busy.value) return
  tried.value = true
  if (draftProblems.value.size || full.value) return
  // 칸 순서를 저장한 항목과 맞춘다
  state.draft.items.push(...toDraft({ items: [{ ...draft.value, id: uuid(), title: draft.value.title.trim(), role: draft.value.role.trim() }] }).items)
  showAdd.value = false
}
async function removeRow(id) {
  const row = rows.value.find((r) => r.id === id)
  if (row && !(await tbConfirm({
    title: tr('‘{name}’ 공수 항목을 삭제할까요?', { name: [row.title, row.role].filter(Boolean).join(' · ') }),
    description: tr('저장해야 계정에 반영돼요.'),
    confirmLabel: tr('항목 삭제'),
  }))) return
  // 묻는 사이 확정했거나 확정을 보내는 중이면 그만둔다
  if (!state.draft || locked.value || busy.value) return
  state.draft.items = rows.value.filter((r) => r.id !== id)
  void refocus()
}

/* ---------- 업무일지 공수 불러오기 ---------- */
const loading = ref('')
async function loadEffort(row) {
  if (loading.value) return
  const month = state.key, { id } = row
  notice.value = ''
  loading.value = id
  let summary
  try {
    const from = month + '-01', to = addDays(shifted(month, 1) + '-01', -1)
    summary = summarize({ ...(await client.days(from, to)), from, to, today: dayBoundary.today() })
  } catch {
    if (alive && state.key === month) notice.value = tr('업무일지를 불러오지 못했어요. 잠시 뒤 다시 눌러 주세요.')
    return
  } finally { loading.value = '' }
  // 기다리거나 묻는 사이 달을 옮겼거나 확정했거나 지운 행이면 그만둔다
  const here = () => alive && state.key === month && !locked.value && !busy.value && rows.value.find((r) => r.id === id)
  row = here()
  if (!row) return
  const found = logEffort(summary, row, rows.value), md = mdText(found.md)
  const left = found.left ? ' ' + tr('나누지 않았거나 비어 있는 날 {n}일은 빠졌어요.', { n: found.left }) : ''
  if (found.kind === 'none') { notice.value = tr('이 달 업무일지에 이 프로젝트 공수가 없어요.') + left; return }
  if (found.kind === 'same') { notice.value = tr('업무일지 공수와 이미 같아요.') + left; return }
  if ((found.kind === 'replace' || found.overlap) && !(await tbConfirm({
    title: found.kind === 'replace' ? tr('{old} MD를 {md} MD로 바꿀까요?', { old: mdText(row.actualMd), md }) : tr('{md} MD를 넣을까요?', { md }),
    description: (found.overlap ? tr('내 업무일지 공수 전체라 겹쳐 셀 수 있어요.') + ' ' : '') + tr('저장해야 계정에 반영돼요.'),
    confirmLabel: tr('불러오기'),
  }))) return
  row = here()
  if (!row) return
  row.actualMd = found.md
  notice.value = tr('{name} 실제 MD에 {md} MD를 넣었어요.', { name: row.title, md }) + left
}

/* ---------- 확정 ---------- */
const lockReason = computed(() => {
  if (loading.value) return tr('업무일지 공수를 다 불러온 뒤에 확정할 수 있어요.')
  if (state.dirty) return tr('저장한 뒤에 확정할 수 있어요.')
  return state.record?.items?.length ? '' : tr('저장한 공수 항목이 있어야 확정할 수 있어요.')
})
const confirmedText = computed(() => formatDate(new Date(state.record.confirmedAt), bodyLocale.value, { month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', ...(dayBoundary.state.timeZone ? { timeZone: dayBoundary.state.timeZone } : {}) }))
// 고친 것이 없을 때만 누를 수 있다. 응답으로 다시 열기 때문에 기다리는 동안(busy)에는 항목을 고치지 못하게 한다
async function setConfirmed(on) {
  if (busy.value) return
  notice.value = failure.value = ''
  busy.value = true
  const send = (version) => (on ? client.confirmLabor : client.unlockLabor)(state.key, version)
  const done = await record.submit(send, state.draft)
  busy.value = false
  if (done) record.open(state.record)
  else if (state.latest) {
    record.open(state.latest.record)
    notice.value = tr('다른 곳에서 바뀌어 최신 내용을 불러왔어요. 확인하고 다시 눌러 주세요.')
  } else if (on && state.failure === 'failed') {
    // 저장 단추의 '저장하지 못했어요'로 보이지 않게 따로 알린다
    failure.value = state.detail ? tr(state.detail) : tr('확정하지 못했어요. 저장한 내용은 그대로 있어요. 잠시 뒤 다시 시도해 주세요.')
    state.failure = ''
  }
  void refocus()
}
watch(() => state.saving, (on) => { if (on) failure.value = '' })
async function unlock() {
  if (!(await tbConfirm({
    title: tr('{month} 확정을 해제할까요?', { month: monthLabel.value }),
    description: tr('해제하면 이 달의 공수를 다시 고칠 수 있어요.'),
    confirmLabel: tr('확정 해제'),
  }))) return
  await setConfirmed(false)
}
/** 다른 곳에서 확정한 달을 풀고 내 입력을 저장한다. 그 사이 항목이 달라졌으면 저장하지 않고 비교하게 한다. */
async function unlockAndSave() {
  if (busy.value || problem.value) return
  const month = state.key
  const put = (latest) => { state.latest = { record: latest, draft: toDraft(latest) } }
  const here = () => alive && state.key === month && confirmedElsewhere.value
  busy.value = true
  failure.value = ''
  try {
    const open = await client.unlockLabor(month, state.latest.record.version)
    if (!here()) return
    put(open)
    if (sameItems(JSON.parse(state.base), state.latest.draft)) await record.keepMine()
  } catch (error) {
    if (!here()) return
    failure.value = tr('확정을 해제하지 못했어요. 적던 내용은 그대로 있어요. 잠시 뒤 다시 시도해 주세요.')
    // 그 사이 다른 곳에서 또 바뀌었다. 최신 문서로 다시 고르게 한다
    if (error?.status === 409) {
      const latest = await client.labor(month).catch(() => null)
      if (latest && here()) { put(latest); if (!latest.confirmedAt) failure.value = '' }
    }
  } finally { busy.value = false }
  void refocus()
}
async function showLatest() {
  if (busy.value || !(await mayDrop()) || !confirmedElsewhere.value) return
  failure.value = ''
  record.useLatest()
  void refocus()
}
const elsewhere = ref(null)
// 눌렀던 저장 단추가 안내로 바뀐다. 포커스를 안내로 옮긴다
watch(confirmedElsewhere, async (on) => { if (on) { await nextTick(); elsewhere.value?.focus() } })

/* ---------- 합계와 비교 ---------- */
const sum = computed(() => totals(rows.value))
const signed = (n) => (n > 0 ? '+' : '') + mdText(n)
const mmText = (md) => (md / MD_PER_MM).toFixed(2) + ' MM'
function stateOf(row) {
  const diff = diffMd(row)
  if (diff === null) return null
  if (!offPlan(row)) return { tone: 'success', label: tr('일치') }
  return { tone: 'warning', label: diff > 0 ? tr('초과 {n} MD', { n: mdText(diff) }) : tr('여유 {n} MD', { n: mdText(-diff) }) }
}
const plannedText = (row) => { const md = plannedMd(row); return md === null ? '—' : mdText(md) }
const groupColumns = computed(() => [
  { key: 'name', label: tr('프로젝트') }, { key: 'planned', label: tr('산정 MD'), num: true }, { key: 'actual', label: tr('실제 MD'), num: true },
  ...(priced.value ? [{ key: 'cost', label: tr('비용'), num: true }] : []), { key: 'ratio', label: tr('산정 대비'), num: true },
])
const groups = computed(() => byProject(rows.value).map((group) => ({
  key: group.key, name: group.projectId ? nameOf(group.projectId) : group.title, planned: mdText(group.planned), actual: mdText(group.actual), cost: won(group.cost), ratio: group.ratio === null ? '—' : `${group.ratio}%`,
})))
const describe = (row) => (row ? [
  row.projectId ? nameOf(row.projectId) : '', tr('{people}명 · {days}일 · {ratio}%', { people: row.people, days: row.days, ratio: row.ratio }), tr('실제 {md} MD', { md: row.actualMd }), priced.value && row.rate !== '' ? tr('일단가 {won}', { won: won(row.rate) }) : '',
].filter(Boolean).join(' · ') : '')
/** 충돌 비교에 쓸 행. 다른 항목만 보인다(모두 같아 보이면 전부). */
function conflictRows(mine, latest) {
  const all = [...new Set([...mine.items, ...latest.items].map((item) => item.id))].map((id) => {
    const a = mine.items.find((item) => item.id === id), b = latest.items.find((item) => item.id === id), row = a ?? b
    return { key: id, label: [row.title, row.role].filter(Boolean).join(' · '), mine: describe(a), latest: describe(b) }
  })
  const changed = all.filter((entry) => entry.mine !== entry.latest)
  return changed.length ? changed : all
}
</script>

<template>
  <div class="labor-sheet">
    <KeptNotice :draft="keptDraft" />
    <div class="labor-head">
      <TbIconButton icon="chevronLeft" :label="tr('이전 달')" @click="moveMonth(-1)" />
      <h2 ref="monthTitle" tabindex="-1">{{ monthLabel || tr('공수') }}</h2>
      <TbIconButton icon="chevronRight" :label="tr('다음 달')" @click="moveMonth(1)" />
      <HelpPopover
        :title="tr('공수 계산 사용법')"
        :summary="tr('투입 인원과 기간으로 필요한 공수를 산정하고, 실제 투입과 비교해 편차와 비용을 확인하는 화면이에요.')"
        :formula="tr('산정 MD = 인원 × 기간(일) × 투입률 ÷ 100    |    MM = MD ÷ 20    |    비용 = 실제 MD × 일단가')"
        :steps="[
          tr('‘+ 공수 항목’으로 프로젝트와 역할을 추가해요.'),
          tr('인원·기간·투입률을 입력하면 산정 MD가 자동으로 계산돼요.'),
          tr('실제 MD를 적거나 내 업무일지 공수를 불러오고 저장해요.'),
          tr('검토가 끝나면 ‘이번 달 확정하기’로 잠가요. 확정은 해제할 수 있어요.'),
        ]"
        :terms="[
          { term: tr('MD (Man-Day)'), desc: tr('한 사람이 하루 온전히 투입했을 때의 작업량이에요.') },
          { term: tr('MM (Man-Month)'), desc: tr('한 사람이 한 달 투입한 작업량. 이 서비스는 월 평균 근무일 20일 기준으로 MD ÷ 20으로 계산해요.') },
          { term: tr('투입률'), desc: tr('그 기간 중 이 업무에 실제로 쓴 비율이에요. 하루 4시간만 썼다면 50%예요.') },
          { term: tr('일단가'), desc: tr('1 MD당 비용이에요. 역할·등급별로 다르게 넣을 수 있어요.') },
        ]"
        :tips="[
          tr('산정 MD와 실제 MD 차이가 0.5 MD 미만이면 ‘일치’로 표시돼요.'),
          tr('겸업으로 두 프로젝트를 함께 했다면 투입률을 나눠 각각 등록하세요.'),
        ]"
      />
      <span class="labor-terms"><TermHint term="공수" /> <TermHint term="MD" /> {{ tr('= 인원 × 기간(일) × 투입률 · 1') }} <TermHint term="MM" /> = {{ MD_PER_MM }} MD</span>
    </div>

    <TbStateView v-if="state.status === 'error'" state="error" :title="tr('공수를 불러오지 못했어요')" :body="tr('연결을 확인하고 다시 시도해 주세요.')" :action="{ label: tr('다시 시도'), onClick: () => record.load(state.key) }" />
    <TbStateView v-else-if="state.status !== 'ready'" state="loading" :title="tr('공수를 불러오는 중이에요')" />
    <template v-else>
      <div v-if="locked" class="labor-lock">
        <TbBadge variant="status" tone="success" :label="tr('확정됨')" />
        <span class="num">{{ confirmedText }}</span>
        <TbButton :loading="state.saving" @click="unlock">{{ tr('확정 해제') }}</TbButton>
        <p v-if="state.failure" class="input-field-help" data-state="error" role="alert">{{ state.detail ? tr(state.detail) : tr('확정을 해제하지 못했어요. 잠시 뒤 다시 시도해 주세요.') }}</p>
      </div>
      <div v-else class="labor-actions">
        <TbButton :disabled="full || busy" :disabled-reason="full ? tr('100개까지 적을 수 있어요.') : undefined" @click="openAdd">{{ tr('+ 공수 항목') }}</TbButton>
        <div v-if="confirmedElsewhere" ref="elsewhere" class="labor-elsewhere" tabindex="-1">
          <p role="alert"><b>{{ tr('다른 곳에서 이 달을 확정했어요.') }}</b> {{ tr('적던 내용은 그대로 있어요. 확정을 해제하면 바로 저장하고, 그 사이 항목이 달라졌으면 비교해서 골라요.') }}</p>
          <TbButton variant="primary" :loading="busy" :disabled="Boolean(problem)" :disabled-reason="problem" @click="unlockAndSave">{{ tr('확정 해제') }}</TbButton>
          <TbButton :disabled="busy" @click="showLatest">{{ tr('최신 내용 보기') }}</TbButton>
          <p v-if="problem || failure" class="input-field-help" data-state="error" role="alert">{{ problem || failure }}</p>
        </div>
        <template v-else>
          <RecordSave :record="record" :label="tr('저장')" :problem="problem" :rows="conflictRows" />
          <TbButton v-if="!state.latest" :loading="state.saving" :disabled="Boolean(lockReason)" :disabled-reason="lockReason" @click="setConfirmed(true)">{{ tr('이번 달 확정하기') }}</TbButton>
          <p v-if="failure" class="input-field-help" data-state="error" role="alert">{{ failure }}</p>
        </template>
      </div>
      <p class="input-field-help labor-notice" role="status">{{ notice }}</p>
      <ListLoadState :store="wbsStore" loading="프로젝트를 불러오는 중이에요." failed="프로젝트를 불러오지 못했어요. 연결을 확인하고 다시 시도해 주세요." />

      <TbStateView v-if="!rows.length" state="empty" :title="tr('이 달에 적은 공수가 없어요')" :body="tr('프로젝트와 역할마다 인원·기간·투입률을 적으면 산정 MD가 계산돼요.')" :secondary-action="{ label: tr('+ 공수 항목'), onClick: openAdd }" />
      <template v-else>
        <div class="metrics labor-metrics" :class="{ priced }">
          <article><span>{{ tr('산정 공수') }}</span><b class="figure">{{ mdText(sum.planned) }}<small>MD</small></b><small>{{ mmText(sum.planned) }}</small></article>
          <article><span>{{ tr('실제 공수') }}</span><b class="figure">{{ mdText(sum.actual) }}<small>MD</small></b><small>{{ mmText(sum.actual) }}</small></article>
          <article><span>{{ tr('편차') }}</span><b class="figure">{{ signed(sum.diff) }}<small>MD</small></b><small>{{ tr('0.5 MD 이상 차이 {n}건', { n: sum.pending }) }}</small></article>
          <article v-if="priced"><span>{{ tr('비용') }}</span><b class="figure">{{ won(sum.cost) }}</b><small>{{ tr('실제 공수 × 일단가') }}</small></article>
        </div>
        <p v-if="!priced && rates.status !== 'loading'" class="labor-money">
          <template v-if="rates.status === 'error'">{{ tr('단가를 불러오지 못해 금액을 숨겼어요. 저장한 단가는 그대로예요.') }} <TbButton variant="ghost" @click="loadRates">{{ tr('다시 시도') }}</TbButton></template>
          <template v-else>{{ tr('금액 표시는 업무 리포트의 공수 탭에서 켜요.') }} <RouterLink class="inline-link" to="/work">{{ tr('업무 리포트') }}</RouterLink></template>
        </p>

        <section class="card list labor-list" :inert="busy" :aria-label="tr('공수 항목')">
          <div class="list-head labor-columns" :class="{ priced }" aria-hidden="true"><span>{{ tr('프로젝트 · 역할') }}</span><span>{{ tr('인원') }}</span><span>{{ tr('기간(일)') }}</span><span>{{ tr('투입률') }}</span><span>{{ tr('산정 MD') }}</span><span>{{ tr('실제 MD') }}</span><span v-if="priced">{{ tr('일단가') }} · {{ tr('비용') }}</span><span>{{ tr('상태') }}</span></div>
          <ul>
            <li v-for="row in rows" :key="row.id" class="row labor-columns" :class="{ priced }">
              <div class="labor-name">
                <b>{{ row.title }}</b>
                <small v-if="row.role">{{ row.role }}</small>
                <small v-if="locked && row.projectId">{{ nameOf(row.projectId) }}</small>
                <select v-if="!locked" :value="row.projectId" :aria-label="tr('{name} 프로젝트', { name: row.title })" @change="pickProject(row, $event.target.value)">
                  <option value="">{{ tr('프로젝트 없음') }}</option>
                  <option v-for="project in optionsFor(row.projectId)" :key="project.id" :value="project.id">{{ project.title }}</option>
                </select>
              </div>
              <div class="labor-cell"><span class="labor-cell-name">{{ tr('인원') }}</span><span v-if="locked" class="num">{{ row.people }}</span><input v-else class="labor-input" type="number" inputmode="numeric" min="1" max="100" step="1" v-model.number="row.people" :aria-label="tr('{name} 인원', { name: row.title })" :aria-invalid="invalid(row, 'people')" /></div>
              <div class="labor-cell"><span class="labor-cell-name">{{ tr('기간(일)') }}</span><span v-if="locked" class="num">{{ row.days }}</span><input v-else class="labor-input" type="number" inputmode="numeric" min="1" max="31" step="1" v-model.number="row.days" :aria-label="tr('{name} 기간(일)', { name: row.title })" :aria-invalid="invalid(row, 'days')" /></div>
              <div class="labor-cell"><span class="labor-cell-name">{{ tr('투입률(%)') }}</span><span v-if="locked" class="num">{{ row.ratio }}%</span><input v-else class="labor-input" type="number" inputmode="numeric" min="1" max="100" step="1" v-model.number="row.ratio" :aria-label="tr('{name} 투입률', { name: row.title })" :aria-invalid="invalid(row, 'ratio')" /></div>
              <div class="labor-cell"><span class="labor-cell-name">{{ tr('산정 MD') }}</span><span class="num">{{ plannedText(row) }}</span></div>
              <div class="labor-cell"><span class="labor-cell-name">{{ tr('실제 MD') }}</span><span v-if="locked" class="num">{{ mdText(row.actualMd) }}</span><input v-else class="labor-input" type="number" inputmode="decimal" min="0" max="3100" step="0.01" v-model.number="row.actualMd" :aria-label="tr('{name} 실제 MD', { name: row.title })" :aria-invalid="invalid(row, 'actualMd')" /></div>
              <div v-if="priced" class="labor-cell labor-cost"><span class="labor-cell-name">{{ tr('일단가') }} · {{ tr('비용') }}</span><span v-if="locked" class="num">{{ row.rate === '' ? '—' : won(row.rate) }}</span><input v-else class="labor-input" type="number" inputmode="numeric" min="0" max="100000000" step="1" v-model.number="row.rate" :aria-label="tr('{name} 일단가', { name: row.title })" :aria-invalid="invalid(row, 'rate')" /><span class="num">{{ won(costOf(row)) }}</span></div>
              <div class="labor-state"><TbBadge v-if="stateOf(row)" variant="status" v-bind="stateOf(row)" /><span v-else>—</span></div>
              <div v-if="!locked" class="labor-row-actions">
                <TbButton :aria-label="`${row.title} ${tr('내 업무일지 공수 불러오기')}`" :loading="loading === row.id" :disabled="!row.projectId || (Boolean(loading) && loading !== row.id)" :disabled-reason="row.projectId ? undefined : tr('프로젝트를 고르면 불러올 수 있어요.')" @click="loadEffort(row)">{{ tr('내 업무일지 공수 불러오기') }}</TbButton>
                <TbButton variant="ghost" :aria-label="`${row.title} ${tr('삭제')}`" @click="removeRow(row.id)">{{ tr('삭제') }}</TbButton>
              </div>
            </li>
          </ul>
        </section>

        <ReportTable class="labor-groups" :caption="tr('프로젝트별 집계')" :columns="groupColumns" :rows="groups" />
        <p class="form-note labor-foot">{{ tr('투입률은 해당 기간 중 이 업무에 쓴 비율이에요. 하루 4시간만 투입했다면 50%로 입력하세요.') }}</p>
      </template>
    </template>

    <TbModal v-if="showAdd" :title="tr('공수 항목 추가')" :dirty="JSON.stringify(draft) !== pristine" @close="showAdd = false">
      <label class="input-field">{{ tr('프로젝트') }}
        <select :value="draft.projectId" @change="pickDraftProject($event.target.value)">
          <option value="">{{ tr('프로젝트 없음') }}</option>
          <option v-for="project in projects" :key="project.id" :value="project.id">{{ project.title }}</option>
        </select>
      </label>
      <label class="input-field">{{ tr('제목') }}<input v-model="draft.title" maxlength="200" :placeholder="tr('예: 타임바 리뉴얼')" :aria-invalid="draftInvalid('title')" autofocus /></label>
      <label class="input-field">{{ tr('역할') }}<input v-model="draft.role" maxlength="100" :placeholder="tr('예: 프론트엔드')" /></label>
      <div class="labor-fields">
        <label class="input-field">{{ tr('인원') }}<input type="number" inputmode="numeric" min="1" max="100" v-model.number="draft.people" :aria-invalid="draftInvalid('people')" /></label>
        <label class="input-field">{{ tr('기간(일)') }}<input type="number" inputmode="numeric" min="1" max="31" v-model.number="draft.days" :aria-invalid="draftInvalid('days')" /></label>
        <label class="input-field">{{ tr('투입률(%)') }}<input type="number" inputmode="numeric" min="1" max="100" v-model.number="draft.ratio" :aria-invalid="draftInvalid('ratio')" /></label>
        <label class="input-field">{{ tr('실제 MD') }}<input type="number" inputmode="decimal" min="0" max="3100" step="0.01" v-model.number="draft.actualMd" :aria-invalid="draftInvalid('actualMd')" /></label>
        <label v-if="priced" class="input-field">{{ tr('일단가(원)') }}<input type="number" inputmode="numeric" min="0" max="100000000" v-model.number="draft.rate" :aria-invalid="draftInvalid('rate')" /></label>
      </div>
      <p class="form-note">{{ tr('산정 공수 {md} MD', { md: plannedText(draft) }) }}</p>
      <p v-if="tried && draftProblems.size" class="input-field-help" data-state="error" role="alert">{{ tr(INVALID) }}</p>

      <template #footer>
        <TbButton variant="secondary" @click="showAdd = false">{{ tr('취소') }}</TbButton>
        <TbButton variant="primary" @click="addRow">{{ tr('추가하기') }}</TbButton>
      </template>
    </TbModal>
  </div>
</template>

<style scoped>
.labor-sheet { display: grid; gap: var(--sp-16); min-width: 0; }
.labor-head { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-8); }
.labor-head h2 { margin: 0; font-size: var(--t-title-3-size); line-height: var(--t-title-3-line); }
.labor-terms { margin-left: auto; color: var(--c-muted); font-size: var(--t-caption-size); }
.labor-lock, .labor-actions, .labor-elsewhere { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-8) var(--sp-12); min-width: 0; }
.labor-lock > p, .labor-elsewhere > p { flex: 1 1 100%; margin: 0; }
.labor-elsewhere { flex: 1 1 100%; padding: var(--sp-16); border: 1px solid var(--c-line-strong); border-radius: var(--r-10); }
.labor-notice { margin: 0; }
.labor-notice:empty { display: none; }
.labor-metrics { grid-template-columns: repeat(3, minmax(0, 1fr)); margin: 0; }
.labor-metrics.priced { grid-template-columns: repeat(4, minmax(0, 1fr)); }
.labor-metrics article { min-height: 0; }
.labor-money { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-4) var(--sp-8); margin: 0; color: var(--c-muted); font-size: var(--t-caption-size); }
.labor-money a { display: inline-flex; align-items: center; min-height: var(--hit-min); }
.labor-list { min-width: 0; overflow-x: auto; }
.labor-list ul { margin: 0; padding: 0; list-style: none; }
.labor-columns { display: grid; grid-template-columns: minmax(9rem, 1fr) repeat(3, 4.5rem) 4rem 4.5rem 7rem; align-items: center; gap: var(--sp-8) var(--sp-12); }
.labor-columns.priced { grid-template-columns: minmax(9rem, 1fr) repeat(3, 4.5rem) 4rem 4.5rem 7.5rem 7rem; }
.labor-list .row.labor-columns { padding: var(--sp-12) 0; border-bottom: 1px solid var(--c-line); }
.labor-name { display: grid; gap: var(--sp-4); min-width: 0; overflow-wrap: anywhere; }
.labor-name small { color: var(--c-muted); }
.labor-name select { width: 100%; min-width: 0; min-height: var(--hit-min); }
.labor-cell { min-width: 0; }
.labor-cell-name { display: none; color: var(--c-muted); font-size: var(--t-caption-size); }
.labor-cost { display: grid; gap: var(--sp-4); }
.labor-cost .labor-input { width: 100%; max-width: none; }
.labor-row-actions { display: flex; flex-wrap: wrap; grid-column: 1 / -1; justify-content: flex-end; gap: var(--sp-8); }
.labor-foot { margin: 0; }
.labor-fields { display: grid; grid-template-columns: repeat(auto-fit, minmax(7rem, 1fr)); gap: 0 var(--sp-12); }
@media (max-width: 839.98px) {
  /* 좁은 화면은 항목을 카드처럼 쌓고, 추가·저장·확정을 항목 아래에 둔다 */
  .labor-actions, .labor-notice { order: 1; }
  .labor-groups, .labor-foot { order: 2; }
  .labor-terms { flex: 1 1 100%; margin-left: 0; }
  /* 390px은 두 칸, 320px은 한 칸이 된다 */
  .labor-metrics, .labor-metrics.priced { grid-template-columns: repeat(auto-fit, minmax(min(100%, 9rem), 1fr)); }
  .labor-list .list-head { display: none; }
  .labor-list .row.labor-columns { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); align-items: start; }
  .labor-name, .labor-cost, .labor-state { grid-column: 1 / -1; }
  .labor-cell { display: grid; gap: var(--sp-4); }
  .labor-cell-name { display: block; }
  .labor-row-actions { justify-content: flex-start; }
}
@media (max-width: 599.98px) {
  .labor-actions > :deep(.tb-button) { flex: 1 1 auto; }
}
</style>
