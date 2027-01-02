<script setup>
// 업무일지 가져오기 화면(/work/log?mode=import, 가져오기 설계 8절): 원문, 프로젝트 맞추기, 날짜 확인, 가져오기와 되돌리기. 상태는 importSession이 가진다.
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate } from 'vue-router'
import TbBanner from '../../design-system/components/TbBanner.vue'
import TbButton from '../../design-system/components/TbButton.vue'
import TbSegmented from '../../design-system/components/TbSegmented.vue'
import TbStateView from '../../design-system/components/TbStateView.vue'
import { confirmState, tbConfirm } from '../../design-system/components/tbConfirm.js'
import { createImportSession, DROP_TEXT, marked, MESSAGES } from './importSession.mjs'
import { STATUS_TEXT } from './logEditor.mjs'
import { formatDate } from '../../features/i18n/locale.mjs'
import { mdText } from '../../features/work/workSummary.mjs'
import { sessionNotice } from '../../features/auth/session.js'
import { bodyLocale, tr } from '../../store/locale'

const props = defineProps({
  client: { type: Object, required: true },
  owner: { type: Function, required: true },
  today: { type: Function, required: true },
  projects: { type: Array, required: true },
  projectsReady: { type: Boolean, default: true },
  createProject: { type: Function, required: true },
})
const emit = defineEmits(['changed'])
const s = createImportSession({
  client: props.client, owner: props.owner, today: props.today,
  projects: () => props.projects, projectsReady: () => props.projectsReady, createProject: props.createProject,
  confirm: tbConfirm, lost: () => { sessionNotice.lostDraft = true }, changed: () => emit('changed'), tr,
})
const { state, parsed, options, names, rows, writing, reason, locked } = s

const id = useId()
const area = ref(null), picker = ref(null), banner = ref(null), sourceOpen = ref(true), skippedOpen = ref(false), lostOpen = ref(false)
const filter = ref(''), opened = ref(new Set())

// 치는 동안에는 읽지 않고 멈춘 뒤에 한 번 읽는다
let timer
function type(event) {
  s.setText(event.target.value)
  clearTimeout(timer)
  timer = setTimeout(s.commit, 300)
}
async function choose(event) {
  const [file] = event.target.files
  if (file) await s.pickFile(file)
  event.target.value = ''
}
// 좁은 화면에서는 해석이 되면 원문을 접는다. 적고 있을 때는 접지 않는다
watch(() => state.status, (status) => {
  if (status === 'ready' && document.activeElement !== area.value && window.matchMedia?.('(max-width: 839.98px)').matches) sourceOpen.value = false
})
watch(() => state.error, async (error) => {
  if (!error) return
  await nextTick()
  banner.value?.focus()
})

async function goToLine(line) {
  sourceOpen.value = true
  await nextTick()
  const box = area.value, lines = box.value.split('\n')
  const start = lines.slice(0, line - 1).reduce((all, one) => all + one.length + 1, 0)
  // 커서를 먼저 두고 다시 초점을 줘야 글 상자가 그 줄로 스크롤한다
  box.setSelectionRange(start, start)
  box.blur()
  box.focus()
  box.setSelectionRange(start, start + (lines[line - 1]?.length ?? 0))
}

async function map(name, event) {
  const select = event.target
  await s.setMapping(name.key, select.value)
  await nextTick()
  select.value = names.value.find((row) => row.key === name.key)?.value ?? ''
}

const dateText = (date) => formatDate(new Date(date + 'T12:00:00'), bodyLocale.value, { year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short' })
const KIND = { new: '새 날', same: '같음', added: '늘어남', different: '다름' }
function flags({ day, built, empty, merged, choice }) {
  return [
    day.leave && !day.items.length && '연차·휴일',
    empty && !(day.leave && !day.items.length) && '내용 없음',
    day.duplicate && '중복 날짜',
    day.weekdayMismatch && '요일 불일치',
    day.future && '미래 날짜',
    day.backwards && '날짜 역행',
    (built.mismatch || built.conflict) && '공수 불일치',
    (built.over || (merged.over.merge && choice !== 'replace') || (merged.over.replace && choice === 'replace')) && '한도 초과',
  ].filter(Boolean)
}
const needsLook = (row) => row.merged.kind === 'different' || row.merged.needsSplit || row.built.dropped.length > 0 || flags(row).length > 0
const FILTERS = { check: needsLook, new: (row) => row.merged.kind === 'new', overlap: (row) => !!row.existing, all: () => true }
const filterValue = computed(() => filter.value || (rows.value.some(needsLook) ? 'check' : 'all'))
const filterOptions = computed(() => [['check', '확인 필요'], ['new', '새 날'], ['overlap', '겹침'], ['all', '전체']].map(([value, label]) => ({ value, label: tr(label) })))
const shown = computed(() => rows.value.filter(FILTERS[filterValue.value]))
const counts = computed(() => tr('새 날 {a} · 늘어남 {b} · 다름 {c} · 같음 {d}', Object.fromEntries(['new', 'added', 'different', 'same'].map((kind, at) => ['abcd'[at], rows.value.filter((row) => row.merged.kind === kind).length]))))
const backwards = computed(() => rows.value.some((row) => row.day.backwards && !row.blocked))
const overlaps = computed(() => rows.value.some((row) => row.on && row.choice === null && !row.merged.over.merge))
const secretCount = computed(() => rows.value.reduce((all, row) => all + row.built.secretCount, 0))
// '바꾸기'를 고른 날에 기존에서 사라지는 줄
const lostLines = computed(() => writing.value.filter((row) => row.existing && row.choice === 'replace').flatMap((row) => [
  ...row.merged.lost.items.flatMap((item) => [item.title, ...(item.details ?? [])].map((line) => ({ date: row.date, line }))),
  ...row.merged.lost.details.map(({ line }) => ({ date: row.date, line })),
]))

function toggle(date) {
  const next = new Set(opened.value)
  if (!next.delete(date)) next.add(date)
  opened.value = next
}
const nameOf = (projectId) => options.value.find((option) => option.id === projectId)?.title ?? projectId.replace(/^new:/, '')
const sharesText = (log) => (log.shares ?? []).map((share) => `${nameOf(share.projectId)} ${mdText(share.md)}`).join(', ')
const sides = (row) => {
  const mine = row.existing?.items ?? [], theirs = row.built.log.items
  return [
    ...(row.existing ? [{ label: '기존', items: marked(mine, theirs), shares: sharesText(row.existing) }] : []),
    { label: '가져온 것', items: marked(theirs, mine), shares: sharesText(row.built.log) },
  ]
}
const CHOICES = [['merge', '합치기'], ['replace', '가져온 것으로 바꾸기'], ['keep', '기존 것 두기']]

const lastText = computed(() => state.last && tr('최근 가져오기: {at} · {n}일', { at: formatDate(state.last.createdAt, bodyLocale.value, { dateStyle: 'medium', timeStyle: 'short' }), n: state.last.count }))

const unsaved = () => !!state.text.trim() || state.uncertain || state.busy === 'import'
async function leave(to) {
  if (to?.query?.mode === 'import' && to.path === '/work/log') return true
  if (!unsaved()) return true
  const description = state.uncertain || state.busy === 'import' ? tr('이미 저장됐을 수 있어요.') : undefined
  return tbConfirm({ title: tr('가져오던 글을 버리고 나갈까요?'), description, confirmLabel: tr('나가기'), tone: 'destructive' })
}
onBeforeRouteLeave(leave)
onBeforeRouteUpdate(leave)
function guardUnload(event) {
  if (!unsaved()) return
  event.preventDefault()
  event.returnValue = true
}
onMounted(() => window.addEventListener('beforeunload', guardUnload))
onBeforeUnmount(() => {
  clearTimeout(timer)
  window.removeEventListener('beforeunload', guardUnload)
  confirmState.resolve?.(false)
})
</script>

<template>
  <section class="import" :aria-labelledby="`${id}-title`">
    <div class="import-head">
      <h2 :id="`${id}-title`">{{ tr('기록 가져오기') }}</h2>
      <TbButton variant="ghost" to="/work/log">{{ tr('업무일지로 돌아가기') }}</TbButton>
    </div>

    <div v-if="lastText" class="import-line">
      <p>{{ lastText }}</p>
      <TbButton variant="secondary" :loading="state.busy === 'undo'" :disabled="locked" @click="s.undo">{{ tr('되돌리기') }}</TbButton>
    </div>
    <div v-if="state.done" class="import-line" role="status">
      <p>{{ tr('{n}일을 가져왔어요.', { n: state.done.count }) }}</p>
      <TbButton variant="secondary" to="/work/log">{{ tr('업무일지로 가기') }}</TbButton>
    </div>
    <div v-if="state.undone" role="status">
      <p>{{ tr('{n}일을 되돌렸어요.', { n: state.undone.restored + state.undone.removed }) }}</p>
      <p v-if="state.undone.kept.length">{{ tr('그 뒤에 고친 {n}일은 그대로 뒀어요.', { n: state.undone.kept.length }) }} {{ state.undone.kept.map(dateText).join(', ') }}</p>
    </div>
    <div v-if="state.error" ref="banner" tabindex="-1" class="import-error">
      <TbBanner tone="danger" :title="tr(state.error)">
        <template v-if="state.uncertain" #action>
          <TbButton variant="secondary" :loading="state.busy === 'import'" @click="s.run">{{ tr('다시 시도') }}</TbButton>
          <TbButton variant="secondary" :disabled="!!state.busy" @click="s.compareAgain">{{ tr('다시 비교') }}</TbButton>
        </template>
      </TbBanner>
    </div>

    <div class="import-grid">
      <fieldset class="card import-box" :disabled="locked">
        <legend class="sr-only">{{ tr('원문') }}</legend>
        <h3>1 {{ tr('원문') }}</h3>
        <div class="import-fields">
          <div class="import-file">
            <input ref="picker" type="file" accept=".txt,.md,.log,.csv,text/*" hidden @change="choose" />
            <TbButton variant="secondary" @click="picker.click()">{{ tr('파일 고르기') }}</TbButton>
            <span role="status">{{ state.fileName }}</span>
          </div>
          <label v-if="state.hasFile" class="input-field">{{ tr('인코딩') }}
            <select :value="state.encoding" @change="s.setEncoding($event.target.value)">
              <option value="utf-8">UTF-8</option><option value="euc-kr">CP949</option><option value="utf-16le">UTF-16 LE</option><option value="utf-16be">UTF-16 BE</option>
            </select>
          </label>
          <label class="input-field">{{ tr('기본 연도') }}<input v-model.number.lazy="state.year" type="number" min="1900" max="2999" step="1" /></label>
        </div>
        <details :open="sourceOpen" @toggle="sourceOpen = $event.target.open">
          <summary>{{ tr('원문 보기·고치기') }}</summary>
          <label class="input-field"><span class="sr-only">{{ tr('원문') }}</span>
            <textarea ref="area" class="import-source" rows="14" spellcheck="false" :value="state.text" :placeholder="'2027-03-17 (수) A 0.75\n[A]\n- ...\n . ...'" @input="type" @change="s.commit"></textarea>
          </label>
        </details>
        <label v-if="secretCount" class="import-check"><input v-model="state.includeSecrets" type="checkbox" />{{ tr('비밀번호로 보이는 줄도 넣기 ({n}줄)', { n: secretCount }) }}</label>
        <div v-if="parsed.skipped.length">
          <TbButton variant="ghost" :aria-expanded="skippedOpen ? 'true' : 'false'" @click="skippedOpen = !skippedOpen">{{ tr('넣지 않은 줄 {n}', { n: parsed.skipped.length }) }}</TbButton>
          <ul v-if="skippedOpen" class="import-list">
            <li v-for="row in parsed.skipped" :key="row.line">
              <TbButton variant="ghost" size="dense" :aria-label="tr('원문 {n}번째 줄로 가기', { n: row.line })" @click="goToLine(row.line)">{{ row.line }}</TbButton>
              <span>{{ row.text }}</span>
            </li>
          </ul>
        </div>
        <div v-if="parsed.weekly.length">
          <p>{{ tr('넣지 않은 주간보고 구간') }}</p>
          <ul class="import-list">
            <li v-for="block in parsed.weekly" :key="block.line">
              <TbButton variant="ghost" size="dense" :aria-label="tr('원문 {n}번째 줄로 가기', { n: block.line })" @click="goToLine(block.line)">{{ block.line }}</TbButton>
              <span>{{ dateText(block.date) }}</span>
            </li>
          </ul>
        </div>
      </fieldset>

      <div class="import-right">
        <TbStateView v-if="!parsed.days.length" state="empty" :title="tr(parsed.error || (state.source.trim() ? MESSAGES.noDays : MESSAGES.empty))" :body="tr('날짜 줄(2027-03-17) 아래에 [프로젝트]와 - 작업, . 세부를 적은 글을 읽어요.')" />
        <TbStateView v-else-if="state.status === 'error'" state="error" :title="tr(MESSAGES.readFailed)" :action="{ label: tr('다시 시도'), onClick: s.reload }" />
        <TbStateView v-else-if="state.status !== 'ready'" state="loading" :title="tr(MESSAGES.reading)" />
        <template v-else>
          <fieldset class="card import-box" :disabled="locked">
            <legend class="sr-only">{{ tr('프로젝트 맞추기') }}</legend>
            <h3>2 {{ tr('프로젝트 맞추기') }}</h3>
            <div v-for="name in names" :key="name.key" class="import-map">
              <label class="input-field">{{ name.name || tr('프로젝트 없음') }} ({{ tr('{n}건', { n: name.count }) }})
                <select :value="name.value" @change="map(name, $event)">
                  <option value="">{{ tr('고르기') }}</option>
                  <option v-for="option in options" :key="option.id" :value="option.id">{{ option.title }}{{ option.gone ? ` (${tr('지운 프로젝트')})` : '' }}</option>
                  <option v-if="name.creatable" value="new">{{ tr('새로 만들기') }}</option>
                </select>
              </label>
              <p v-if="name.name && !name.creatable" class="input-field-help">{{ tr('비밀번호로 보이는 이름은 새로 만들 수 없어요.') }}</p>
            </div>
          </fieldset>

          <fieldset class="card import-box" :disabled="locked">
            <legend class="sr-only">{{ tr('날짜 확인') }}</legend>
            <h3>3 {{ tr('날짜 확인') }}</h3>
            <p role="status">{{ counts }}</p>
            <TbSegmented class="import-filter" :label="tr('날짜 거르기')" :options="filterOptions" :model-value="filterValue" @update:model-value="filter = $event" />
            <div class="import-line">
              <TbButton v-if="backwards" variant="secondary" @click="s.selectBackwards">{{ tr('날짜 역행 모두 선택') }}</TbButton>
            </div>
            <ul class="import-days">
              <li v-for="row in shown" :key="row.date">
                <div class="import-day">
                  <label class="import-check"><input type="checkbox" :checked="row.on" :disabled="row.blocked" @change="s.setSelected(row.date, $event.target.checked)" />{{ dateText(row.date) }} · {{ tr(KIND[row.merged.kind]) }}</label>
                  <TbButton variant="ghost" :aria-expanded="opened.has(row.date) ? 'true' : 'false'" :aria-label="tr('{date} 비교 펼치기', { date: dateText(row.date) })" @click="toggle(row.date)">{{ opened.has(row.date) ? tr('접기') : tr('펼치기') }}</TbButton>
                </div>
                <p v-if="flags(row).length || row.on && row.choice === null" class="import-flags">{{ [...flags(row), row.on && row.choice === null && '골라 주세요'].filter(Boolean).map((text) => tr(text)).join(' · ') }}</p>
                <p v-if="row.day.leave && !row.day.items.length" class="input-field-help">{{ tr('업무 기록은 만들지 않아요.') }} <RouterLink :to="`/work/log?date=${row.date}`">{{ tr('업무일지로 가기') }}</RouterLink></p>
                <p v-if="row.built.over" class="input-field-help" data-state="error">{{ tr('저장 한도를 넘어 넣을 수 없어요.') }} <TbButton variant="ghost" size="dense" @click="goToLine(row.built.overLine)">{{ tr('원문 {n}번째 줄로 가기', { n: row.built.overLine }) }}</TbButton></p>
                <p v-if="row.merged.needsSplit && row.choice === 'merge'" class="input-field-help">{{ tr('합치면 프로젝트가 늘어 공수를 나눠야 해요.') }}</p>
                <ul v-if="row.built.dropped.length" class="input-field-help">
                  <li v-for="(drop, at) in row.built.dropped" :key="at">{{ tr('넣지 않은 공수') }}: {{ drop.name }} {{ drop.md }} — {{ tr(DROP_TEXT[drop.why]) }}</li>
                </ul>
                <div v-if="opened.has(row.date)" class="import-detail">
                  <p v-if="row.built.conflict" class="input-field-help">{{ tr('머리 줄과 공수 줄의 값이 달라 공수 줄의 값을 써요.') }}</p>
                  <div class="import-sides">
                    <div v-for="side in sides(row)" :key="side.label">
                      <h4>{{ tr(side.label) }}</h4>
                      <p v-if="side.shares">{{ tr('공수') }}: {{ side.shares }}</p>
                      <ul>
                        <li v-for="(item, at) in side.items" :key="at">
                          <p><span v-if="row.existing && item.fresh"><span aria-hidden="true">+ </span><span class="sr-only">{{ tr('새 줄') }} </span></span>{{ [item.projectName, item.sub, item.title].filter(Boolean).join(' · ') }} ({{ tr(STATUS_TEXT[item.status]) }})</p>
                          <p v-for="(line, index) in item.details" :key="index" class="import-sub"><span v-if="row.existing && line.fresh"><span aria-hidden="true">+ </span><span class="sr-only">{{ tr('새 줄') }} </span></span>{{ line.text }}</p>
                        </li>
                      </ul>
                    </div>
                  </div>
                  <div v-if="row.existing && row.choice === 'replace'" class="input-field-help">
                    <p>{{ tr('바꾸면 사라지는 것') }}</p>
                    <ul>
                      <li v-for="item in row.merged.lost.items" :key="item.id">{{ tr('항목') }}: {{ item.title }}<template v-if="item.excluded"> ({{ tr('보고에서 빼기') }})</template></li>
                      <li v-for="(line, at) in row.merged.lost.details" :key="'d' + at">{{ line.title }}: {{ line.line }}</li>
                      <li v-for="(change, at) in row.merged.lost.status" :key="'s' + at">{{ change.title }}: {{ tr(STATUS_TEXT[change.from]) }} → {{ tr(STATUS_TEXT[change.to]) }}</li>
                      <li v-for="(feature, at) in row.merged.lost.features" :key="'f' + at">{{ tr('기능별 공수') }}: {{ nameOf(feature.projectId) }} {{ feature.sub }} {{ mdText(feature.md) }}</li>
                      <li v-if="row.merged.lost.shares.length">{{ tr('공수') }}: {{ sharesText({ shares: row.merged.lost.shares }) }}</li>
                    </ul>
                  </div>
                </div>
                <fieldset v-if="row.existing && !row.empty" class="import-choice">
                  <legend>{{ dateText(row.date) }}</legend>
                  <label v-for="[value, label] in CHOICES" :key="value" class="import-check">
                    <input type="radio" :name="`${id}-${row.date}`" :value="value" :checked="row.choice === value" :disabled="value !== 'keep' && row.merged.over[value]" @change="s.setChoice(row.date, value)" />{{ tr(label) }}
                  </label>
                  <p v-if="row.merged.over.merge" class="input-field-help">{{ tr('합치면 저장 한도를 넘어 합칠 수 없어요.') }}</p>
                </fieldset>
              </li>
            </ul>
            <p v-if="!shown.length">{{ tr('이 거르기에 해당하는 날이 없어요.') }}</p>
            <div v-if="lostLines.length">
              <TbButton variant="ghost" :aria-expanded="lostOpen ? 'true' : 'false'" @click="lostOpen = !lostOpen">{{ tr('기존에서 사라지는 줄 {n}', { n: lostLines.length }) }}</TbButton>
              <ul v-if="lostOpen" class="import-list"><li v-for="(row, at) in lostLines" :key="at"><span>{{ dateText(row.date) }}</span><span>{{ row.line }}</span></li></ul>
            </div>
          </fieldset>
        </template>
      </div>
    </div>

    <div class="import-actions">
      <TbButton v-if="overlaps" variant="secondary" :disabled="locked" @click="s.mergeAll">{{ tr('겹친 날 모두 합치기') }}</TbButton>
      <TbButton variant="primary" :loading="state.busy === 'import'" :disabled="!!reason || locked" :disabled-reason="tr(state.uncertain ? MESSAGES.unsure : reason)" @click="s.run">{{ state.busy === 'import' ? tr('가져오는 중…') : tr('{n}일 가져오기', { n: writing.length }) }}</TbButton>
    </div>
    <p v-if="reason && parsed.days.length" class="import-reason">{{ tr(reason) }}</p>
  </section>
</template>

<style scoped>
.import { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--sp-16); overflow-wrap: anywhere; }
.import h2 { margin: 0; font-size: var(--t-title-3-size); line-height: var(--t-title-3-line); font-weight: var(--t-title-3-weight); }
.import h3, .import h4 { margin: 0; font-size: var(--t-body-strong-size); line-height: var(--t-body-strong-line); font-weight: var(--t-body-strong-weight); }
.import p, .import ul { margin: 0; }
.import ul { padding: 0; list-style: none; }
.import-head, .import-line, .import-day, .import-actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-8) var(--sp-12); }
.import-head > h2, .import-day > .import-check { flex: 1 1 200px; min-width: 0; }
.import-actions { justify-content: flex-end; }
.import-reason { text-align: end; color: var(--c-muted); font-size: var(--t-label-size); }
.import-grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--sp-16); align-items: start; }
.import-right { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--sp-16); min-width: 0; }
.import-box { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--sp-12); min-width: 0; margin: 0; padding: var(--sp-16); }
.import-box .input-field { min-width: 0; }
.import-box :is(select, textarea) { max-width: 100%; min-width: 0; }
.import-fields { display: flex; flex-wrap: wrap; gap: var(--sp-8); }
.import-fields > * { flex: 1 1 140px; }
.import-file { display: flex; flex-wrap: wrap; align-items: center; align-self: flex-end; gap: var(--sp-8); min-width: 0; }
.import-file > span { min-width: 0; }
.import-source { width: 100%; resize: vertical; }
.import summary { min-height: var(--hit-min); display: flex; align-items: center; cursor: pointer; }
.import-check { display: flex; align-items: center; gap: var(--sp-8); min-height: var(--hit-min); }
.import-list { display: grid; gap: var(--sp-4); max-height: 240px; overflow: auto; }
.import-list > li { display: flex; align-items: center; gap: var(--sp-8); }
.import-list > li > span { min-width: 0; }
.import-filter { flex-wrap: wrap; }
.import-days { display: grid; gap: var(--sp-8); }
.import-days > li { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--sp-8); padding-top: var(--sp-8); border-top: 1px solid var(--c-line); content-visibility: auto; contain-intrinsic-size: auto 96px; }
.import-flags { font-size: var(--t-label-size); font-weight: var(--t-body-strong-weight); }
.import-detail { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--sp-8); padding: var(--sp-12); border-radius: var(--r-6); background: var(--c-surface-sunken); }
.import-sides { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr)); gap: var(--sp-12); }
.import-sides > div { display: grid; align-content: start; gap: var(--sp-4); min-width: 0; }
.import-sub { padding-inline-start: var(--sp-16); }
.import-choice { display: flex; flex-wrap: wrap; gap: 0 var(--sp-16); min-width: 0; margin: 0; padding: 0; border: 0; }
.import-choice > legend { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
.import-choice > p { flex-basis: 100%; }
@media (min-width: 840px) { .import-grid { grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr); } }
</style>
