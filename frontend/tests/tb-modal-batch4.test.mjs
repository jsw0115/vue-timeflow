// Modal.vue → TbModal 묶음 4(저장 상태·충돌 폼): 창 모양, 편집 중 표시, 저장 중 잠금, 작성 중 닫기 기준, 창 전용 저장 상태, 연 버튼이 사라진 뒤 포커스를 검사한다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { lockFields } from '../src/design-system/components/lockFields.js'
import { createBundleEditor } from '../src/features/career/portfolioBundles.mjs'
import { createSyncedCollection } from '../src/features/records/syncedCollection.mjs'
import { createRecordClient } from '../src/features/records/recordClient.mjs'
import { saveFailureMessage } from '../src/features/records/saveState.mjs'
import { listFocus } from '../src/composables/useOverlayFocus.js'

const src = fileURLToPath(new URL('../src/', import.meta.url))
const read = (file) => readFileSync(src + file, 'utf8')
const vueFiles = readdirSync(src, { recursive: true }).filter((f) => f.endsWith('.vue'))
const uses = (tag) => vueFiles.flatMap((f) => (read(f).match(new RegExp(`<${tag}\\b`, 'g')) ?? []).map(() => f))

const RECORDS = 'components/WorkRecords.vue'
const EVENTS = 'views/events/EventListView.vue'
const ROUTINE = 'views/routines/RoutineListView.vue'
const WBS = 'views/work/WbsView.vue'
const WIKI = 'views/work/WorkWikiView.vue'
const BUNDLE = 'components/PortfolioBundlePanel.vue'
const ADDRESS = 'components/AccountAddressBook.vue'
const RESCHEDULE = 'components/RescheduleDialog.vue'
const ACTIVITY = 'views/career/CareerActivitiesView.vue'
const APPLY = 'views/career/JobApplicationsView.vue'
const CAREER = 'views/work/CareerDocsView.vue'
const CONTENT = 'views/admin/AdminContentView.vue'
const NOTICES = 'views/admin/AdminNoticesView.vue'
const MEMO = 'views/memo/MemoInboxView.vue'

// open은 창을 여는 v-if 조건(''이면 파일의 하나뿐인 TbModal), resource는 편집 중 표시 키 식, close는 닫기 함수
const DIALOGS = [
  { file: RECORDS, open: 'show', resource: "editing ? 'work-record:' + editing : ''", close: 'closeRecord', target: 'show', closed: false, focus: 'recordFocus' },
  { file: EVENTS, open: 'showDetailModal', resource: "'event:' + activeId", close: 'closeDetail', target: 'showDetailModal', closed: false, focus: 'detailFocus', dirty: 'typed()', extra: () => ({ occurrenceDate: ref(''), route: { query: {} }, router: {}, held: false }) },
  { file: ROUTINE, open: 'showModal', resource: "editingId ? 'routine:' + editingId : ''", close: 'closeRoutine', target: 'showModal', closed: false, focus: 'editFocus' },
  { file: WBS, open: 'adding', resource: "editingId ? 'wbs:' + editingId : ''", close: 'closeTask', target: 'adding', closed: null, focus: 'taskFocus' },
  { file: WIKI, open: 'editing', resource: "editing !== 'new' ? 'wiki:' + editing : ''", close: 'closeDoc', target: 'editing', closed: null, focus: 'docFocus' },
  { file: ADDRESS, open: 'editing', close: 'closeContact', target: 'editing', closed: null, focus: 'contactFocus', lock: 'saving' },
  { file: ACTIVITY, open: 'editor', close: 'closeEditor', target: 'editor', closed: null, focus: 'editorFocus' },
  { file: APPLY, open: 'editor', close: 'closeEditor', target: 'editor', closed: null, focus: 'editorFocus' },
  { file: CAREER, open: 'projectEditor', close: 'closeProject', target: 'projectEditor', closed: null, focus: 'projectFocus', lock: 'projectLocked', dirty: 'projectSnapshot() !== projectPristine' },
  { file: CAREER, open: 'portfolioEditor', close: 'closePortfolio', target: 'portfolioEditor', closed: null, focus: 'portfolioFocus', lock: 'portfolioLocked', dirty: 'portfolioSnapshot() !== portfolioPristine' },
  { file: CONTENT, open: 'editing', close: 'closeEditor', target: 'editing', closed: null, focus: 'editorFocus' },
  { file: NOTICES, open: 'editing', close: 'closeEditor', target: 'editing', closed: null, focus: 'editorFocus' },
  { file: MEMO, open: 'editing', close: 'closeEdit', target: 'editing', closed: null, focus: 'editFocus' },
]
// 저장 중에도 닫을 수 있게 만든 창(묶음)과 입력을 스스로 잠그는 창(재배치)은 아래에서 따로 본다
const SPECIAL = [{ file: BUNDLE, open: 'editor' }, { file: RESCHEDULE, open: '' }]
const ALL = [...DIALOGS, ...SPECIAL]

const block = (file, open) => (read(file).match(/<TbModal[\s\S]*?<\/TbModal>/g) ?? []).find((b) => !open || b.split('\n')[0].includes(`v-if="${open}"`)) ?? ''
const tagOf = (b) => b.split('\n')[0]
const bodyOf = (b) => b.slice(0, b.indexOf('<template #footer>'))
const footerOf = (b) => b.slice(b.indexOf('<template #footer>'))
const fn = (file, name) => {
  const found = read(file).match(new RegExp(`(async )?function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n\\}`))
  assert.ok(found, `${file} ${name} 함수`)
  return found[0]
}
const ref = (value) => ({ value })
/** 화면의 함수 하나를 꺼내 가짜 상태로 만든다. */
function extract(file, name, state) {
  const names = Object.keys(state)
  return new Function(...names, `${fn(file, name)}\nreturn ${name}`)(...names.map((n) => state[n]))
}

test('호출 수: TbModal 79곳(제재와 제재 해제, 일일 보고, 같이 하기 관리, 임시 비밀번호 발급, 재설정 코드 창 추가, 시연 방 만들기 창 삭제), 남은 Modal 0곳', () => {
  assert.equal(uses('TbModal').length, 79)
  assert.equal(uses('Modal').length, 0)
})

test('창 모양: TbModal md, 발 버튼은 TbButton, Modal import 정리, 맨 label 없음', () => {
  assert.equal(ALL.length, 15)
  for (const { file, open } of ALL) {
    const b = block(file, open)
    assert.ok(b, `${file} ${open}`)
    assert.doesNotMatch(tagOf(b), / size="| wide[ >]/, `${file} 크기`)
    const footer = footerOf(b)
    assert.ok(footer.startsWith('<template #footer>'), `${file} 발`)
    assert.match(footer, /<TbButton/, file)
    assert.doesNotMatch(footer, /<button\b/, `${file} 발 버튼`)
    assert.doesNotMatch(bodyOf(b), /<label>|<label style=/, `${file} 맨 label`)
    assert.equal(uses('Modal').includes(file), false, file)
    assert.doesNotMatch(read(file), /\/Modal\.vue'/, `${file} import`)
    assert.match(read(file), /import TbButton from/, `${file} TbButton import`)
  }
})

test('편집 중 표시: 창의 키 식은 그대로이고, TbModal은 Modal과 같은 EditPresence를 머리와 본문 사이에 둔다', () => {
  for (const { file, open, resource } of DIALOGS.filter((d) => d.resource)) {
    assert.ok(tagOf(block(file, open)).includes(`:edit-resource="${resource}"`), file)
  }
  const m = read('design-system/components/TbModal.vue')
  assert.match(m, /editResource: \{ type: String, default: '' \}/)
  assert.match(m, /<\/div>\n\s*<EditPresence v-if="editResource" :resource="editResource" \/>\n\s*<div ref="body" class="tb-modal-body">/)
  assert.match(m, /^\.tb-modal > \.edit-presence \{ flex-shrink: 0; \}/m)
})

test('저장 중 잠금: 글 칸은 readOnly, 선택·체크·버튼은 disabled로 두고, 풀 때는 내가 잠근 것만 푼다', () => {
  const field = (kind, props = {}) => ({ kind, readOnly: false, disabled: false, matches: () => kind === 'text', ...props })
  const text = field('text'), select = field('select'), already = field('button', { disabled: true })
  let asked = ''
  const unlock = lockFields({ querySelectorAll: (selector) => { asked = selector; return [text, select, already] } })
  assert.equal(asked, 'input, textarea, select, button')
  assert.deepEqual([text.readOnly, text.disabled, select.disabled, already.disabled], [true, false, true, true])
  unlock()
  assert.deepEqual([text.readOnly, select.disabled, already.disabled], [false, false, true])
  const m = read('design-system/components/TbModal.vue')
  assert.match(m, /locked: \{ type: Boolean, default: false \}/)
  assert.match(m, /watch\(\(\) => props\.locked,/)
})

test('일정 창을 닫으면 캘린더에서 연 주소를 지우되, 떠나는 이동을 붙잡은 동안에는 주소를 바꾸지 않는다', () => {
  for (const held of [false, true]) {
    const replaced = [], showDetailModal = ref(true)
    extract(EVENTS, 'closeDetail', { locked: ref(false), showDetailModal, occurrenceDate: ref(''), detailFocus: () => {}, route: { query: { id: 'e1', tab: 'x' } }, router: { replace: (to) => replaced.push(to) }, held })()
    assert.equal(showDetailModal.value, false)
    assert.deepEqual(replaced, held ? [] : [{ query: { tab: 'x' } }])
  }
})

test('저장 중에는 본문을 잠그고 작성 중 확인을 띄우지 않는다', () => {
  for (const { file, open, lock = 'locked', dirty = 'snapshot() !== pristine' } of DIALOGS) {
    const tag = tagOf(block(file, open))
    assert.ok(tag.includes(` :locked="${lock}"`), `${file} ${open} 잠금`)
    assert.ok(tag.includes(` :dirty="!${lock} && ${dirty}"`), `${file} ${open} 작성 중`)
  }
})

test('저장 중에는 Esc·×·바깥·취소 어느 것도 닫지 않고, 끝나면 닫고 포커스를 챙긴다', () => {
  for (const { file, open, close, target, closed, focus, extra, lock = 'locked' } of DIALOGS) {
    let rescued = 0
    const locked = ref(true)
    const state = { ...extra?.(), [lock]: locked, [target]: ref('열림'), [focus]: () => { rescued++ } }
    const run = extract(file, close, state)
    run()
    assert.equal(state[target].value, '열림', `${file} 저장 중`)
    assert.equal(rescued, 0, file)
    locked.value = false
    run()
    assert.equal(state[target].value, closed, `${file} 평소`)
    assert.equal(rescued, 1, file)
    const b = block(file, open)
    assert.ok(tagOf(b).includes(`@close="${close}"`), `${file} @close`)
    assert.match(footerOf(b), new RegExp(`:disabled="${lock}"[^>]*@click="${close}"`), `${file} 취소`)
  }
})

test('저장 중에 다시 눌러도 다시 보내지 않고 오류도 나지 않는다', async () => {
  for (const [file, name, state] of [
    [EVENTS, 'run', {}], [ROUTINE, 'saveRoutine', { canSave: ref(true) }],
    [WBS, 'addNode', { draftError: ref('') }], [WIKI, 'save', { canSave: ref(true) }], [RECORDS, 'save', { error: ref('') }],
    [ACTIVITY, 'save', { canSave: ref(true) }], [APPLY, 'save', { canSave: ref(true) }], [MEMO, 'saveEdit', {}],
    [CAREER, 'saveProject', { projectEditor: ref({ draft: {} }), projectCanSave: ref(true), projectLocked: ref(true) }],
    [CAREER, 'savePortfolio', { portfolioCanSave: ref(true), portfolioLocked: ref(true) }],
    [CONTENT, 'save', { error: ref('') }], [NOTICES, 'save', { error: ref('') }],
  ]) {
    await assert.doesNotReject(async () => extract(file, name, { locked: ref(true), ...state })(), `${file} ${name}`)
  }
})

test('WBS: 창의 저장 상태는 진척·접기·삭제와 따로이고, 하위 추가 뒤 부모 펼치기 전에 창을 닫는다', async () => {
  const code = read(WBS)
  assert.match(code, /const formSaving = createSaveState\(/)
  assert.match(code, /const locked = computed\(\(\) => formSaving\.state\.status === 'saving'\)/)
  const b = block(WBS, 'adding')
  assert.match(b, /<SaveStatus :state="formSaving\.state"/)
  assert.doesNotMatch(b, /(?<!form)\bsaving\.state/)
  assert.match(footerOf(b), /:loading="locked"/)
  // 화면의 다른 동작은 페이지 저장 상태를 그대로 쓴다
  for (const name of ['setMd', 'toggleOpen', 'removeNode']) assert.doesNotMatch(fn(WBS, name), /formSaving/, name)

  const seen = []
  const adding = ref({ id: 'p' })
  const state = {
    locked: ref(false), draftError: ref(''), editingId: ref(null), adding, taskFocus: () => {}, formSaving: 'form', conflict: ref(null), follow: () => {},
    draft: ref({ title: '하위', md: 1, progress: 0, owner: '', body: '', startDate: '', endDate: '' }),
    keptDraft: { slot: ref('s'), begin: () => () => {} }, sender: { pending: () => null, create: () => {} }, saveResult: () => 'saved', fieldsOf: () => ({ title: '하위' }),
    nodes: ref([{ id: 'p', open: false }]), same: (a, b) => a === b, wbsStore: { create: () => {}, update: () => {} },
    persist: async (task, target) => { seen.push([target ?? 'page', adding.value === null]); return { ok: true } },
  }
  await extract(WBS, 'addNode', state)()
  assert.deepEqual(seen, [['form', false], ['page', true]])
})

test('위키: 창의 저장 상태는 고정·삭제와 따로다', () => {
  const code = read(WIKI)
  assert.match(code, /const formSaving = createSaveState\(/)
  assert.match(code, /const locked = computed\(\(\) => formSaving\.state\.status === 'saving'\)/)
  assert.doesNotMatch(block(WIKI, 'editing'), /(?<!form)\bsaving\.state/)
  for (const name of ['onRemove', 'onPin']) assert.doesNotMatch(fn(WIKI, name), /formSaving/, name)
  assert.match(fn(WIKI, 'save'), /formSaving\.run\(/)
})

test('일정: 누른 버튼에만 진행 표시가 뜨고, 저장과 삭제는 서로 막는다', async () => {
  const code = read(EVENTS)
  assert.match(code, /const locked = computed\(\(\) => saving\.state\.status === 'saving' \|\| removing\.state\.status === 'saving'\)/)
  const footer = footerOf(block(EVENTS, 'showDetailModal'))
  for (const [action, click] of [['save', 'saveDetail'], ['save', 'saveOccurrence'], ['skip', 'skipOccurrence'], ['revert', 'revertOccurrence']]) {
    assert.ok(footer.split('\n').some((line) => line.includes(`:loading="pressed === '${action}'"`) && line.includes(`@click="${click}"`)), click)
  }
  assert.match(footer, /:loading="removing\.state\.status === 'saving'"[^>]*@click="removeActive"/)
  assert.match(code, /const pressed = computed\(\(\) => \(saving\.state\.status === 'saving' \? action\.value : ''\)\)/)
  for (const [name, key] of [['saveDetail', "'save'"], ['saveOccurrence', "'save'"], ['skipOccurrence', "'skip'"], ['revertOccurrence', "'revert'"]]) {
    assert.ok(fn(EVENTS, name).includes(`${name}, ${key})`), name)
  }
  let asked = 0
  await extract(EVENTS, 'removeActive', { locked: ref(true), active: ref({ title: 'x' }), tbConfirm: async () => { asked++; return false } })()
  assert.equal(asked, 0)
})

test('일정: 회차 범위를 바꾸거나 최신 내용을 쓰면 기준을 다시 잡고, 참석자를 껐다 켠 순서는 고친 것이 아니다', () => {
  assert.match(fn(EVENTS, 'resetDrafts'), /pristine\.value = snapshot\(\)\n\}$/)
  assert.doesNotMatch(fn(EVENTS, 'keepMine'), /pristine\.value = /)
  const snap = read(EVENTS).match(/const snapshot = \(\) => (JSON\.stringify\([\s\S]*?\))\n/)?.[1]
  assert.ok(snap, '일정 snapshot')
  const take = (ids, keyword) => new Function('detailDraft', 'occurrenceDraft', 'attendeeKeyword', `return ${snap}`)(ref({ title: 't', attendeeIds: ids }), ref({ title: 'o' }), ref(keyword))
  assert.equal(take(['b', 'a'], ''), take(['a', 'b'], '김'))
  assert.notEqual(take(['a'], ''), take(['a', 'b'], ''))
})

test('루틴: 열 때 기준을 잡고, 최신 내용 쓰기로 다시 열어도 처음 연 버튼의 자리를 지킨다', () => {
  assert.match(fn(ROUTINE, 'openEdit'), /pristine\.value = snapshot\(\)/)
  assert.doesNotMatch(fn(ROUTINE, 'keepMine'), /pristine/)
  let captured = 0
  const state = {
    showModal: ref(false), listFocus: () => { captured++; return () => {} }, editFocus: null, editingId: ref(null), editingBase: ref(null), conflict: ref(null),
    saving: { reset() {} }, draft: ref({}), dayBoundary: { today: () => '2026-01-01' }, makeRecurrence: (r) => r, currentVersion: () => ({ fields: {} }),
    formFields: ref([]), pristine: ref(''), snapshot: () => 'first',
  }
  const open = extract(ROUTINE, 'openEdit', state)
  open({ id: 'r1', title: 'a' })
  open({ id: 'r1', title: 'b' })
  assert.equal(captured, 1)
})

test('저장·삭제로 연 버튼이 사라질 수 있는 창은 listFocus로 다음 항목을 잡는다', () => {
  for (const [file, selectors, opener] of [
    [RECORDS, ".record-edit', '.work-records .compose-tabs button.selected", /class="review record-edit"/],
    [EVENTS, ".event-row, .event-open', '.list-filter .filter button", /class="row event-row"/],
    [ROUTINE, ".routine-edit', '.list-filter .filter button.selected", /class="review routine-edit"/],
    [WBS, ".wbs-open', '.wbs-add-root", /class="review wbs-open"/],
    [WIKI, ".wiki-edit', '.wiki-add", /class="primary wiki-edit"/],
  ]) {
    assert.ok(read(file).includes(`listFocus('${selectors}')`), `${file} listFocus('${selectors}')`)
    assert.match(read(file), opener, file)
  }
})

test('.modal-card에 기대던 모양: 공용 필드의 맨 label과 선택 상자는 TbModal에서도 같은 배치다', () => {
  const m = read('design-system/components/TbModal.vue')
  assert.match(m, /^\.tb-modal-body label:not\(\[class\]\) \{[^}]*flex-direction: column/m)
  assert.match(m, /^\.tb-modal-body label:not\(\[class\]\) :is\(input, select\) \{ width: 100%;/m)
  assert.match(m, /^\.tb-modal-body \.check-field \{[^}]*display: flex/m)
  // 스위치는 44px 버튼 규칙에서 빼 보이는 크기를 지킨다(눌림 영역은 components.css가 넓힌다)
  assert.match(m, /^\.tb-modal \.tb-modal-body button:not\(\.toggle\) \{ min-width: var\(--hit-min\); min-height: var\(--hit-min\); \}/m)
  // 색 선택 6개(44px)는 320px에서 줄을 바꾼다
  assert.match(block(EVENTS, 'showDetailModal'), /class="swatch-row"/)
})

test('연락처: 저장 중에는 본문을 잠근다(저장 중 상태를 그대로 쓴다)', () => {
  assert.doesNotMatch(read(ADDRESS), /const locked/)
  assert.match(footerOf(block(ADDRESS, 'editing')), /type="submit" form="account-contact-form"[^>]*:loading="saving"/)
})

test('메모 수정: 저장과 삭제는 서로 막고, 최신 내용을 쓰면 기준을 다시 잡는다', async () => {
  assert.match(read(MEMO), /const locked = computed\(\(\) => saving\.state\.status === 'saving' \|\| removing\.state\.status === 'saving'\)/)
  let asked = 0
  await extract(MEMO, 'removeMemo', { locked: ref(true), editing: ref({ title: 'x' }), tbConfirm: async () => { asked++; return false } })()
  assert.equal(asked, 0)
  assert.match(fn(MEMO, 'useLatest'), /pristine\.value = snapshot\(\)/)
  assert.doesNotMatch(fn(MEMO, 'keepMine'), /pristine/)
  assert.match(footerOf(block(MEMO, 'editing')), /:loading="removing\.state\.status === 'saving'"[^>]*@click="removeMemo"/)
  assert.match(footerOf(block(MEMO, 'editing')), /:loading="saving\.state\.status === 'saving'"[^>]*@click="saveEdit"/)
})

test('최신 내용 쓰기로 다시 열 때는 처음 연 버튼의 자리를 지키고, 기준은 새로 잡는다', () => {
  const stubs = {
    listFocus: null, saving: { reset() {} }, projectSaving: { reset() {} }, portfolioSaving: { reset() {} }, conflict: ref(null), projectConflict: ref(null), portfolioConflict: ref(null),
    dayBoundary: { today: () => '2026-01-01' }, localDate: () => '2026-01-01', portfolioDraft: (p) => ({ title: p?.title ?? '', activityIds: [] }), projectFields: (p) => ({ title: p?.title ?? '' }), PORTFOLIO_KINDS: ['문서'],
    FIELDS: ['title', 'company', 'status', 'postingUrl'], snapshot: () => 'now', projectSnapshot: () => 'now', portfolioSnapshot: () => 'now',
  }
  for (const [file, name, editor, focus, pristine] of [
    [ACTIVITY, 'open', 'editor', 'editorFocus', 'pristine'], [APPLY, 'open', 'editor', 'editorFocus', 'pristine'],
    [CAREER, 'openProject', 'projectEditor', 'projectFocus', 'projectPristine'], [CAREER, 'openPortfolio', 'portfolioEditor', 'portfolioFocus', 'portfolioPristine'],
  ]) {
    let captured = 0
    const state = { ...stubs, listFocus: () => { captured++; return () => {} }, [editor]: ref(null), [focus]: null, [pristine]: ref('') }
    const open = extract(file, name, state)
    open({ id: 'a', title: 'a' })
    assert.equal(state[pristine].value, 'now', `${file} ${name}`)
    state[pristine].value = ''
    open({ id: 'a', title: 'b' })
    assert.equal(captured, 1, `${file} ${name}`)
    assert.equal(state[pristine].value, 'now', `${file} ${name} 다시 열기`)
  }
  for (const [file, name] of [[ACTIVITY, 'keepMine'], [APPLY, 'keepMine'], [CAREER, 'keepMyProject'], [CAREER, 'keepMyPortfolio']]) {
    assert.doesNotMatch(read(file).match(new RegExp(`function ${name}\\(\\) \\{.*`))?.[0] ?? '', /pristine/i, `${file} ${name}`)
  }
})

test('포트폴리오 항목: 근거를 껐다 켠 순서만 바뀐 것은 고친 것이 아니다', () => {
  const snap = read(CAREER).match(/const portfolioSnapshot = \(\) => (JSON\.stringify\([\s\S]*?\))\n/)?.[1]
  assert.ok(snap, 'portfolioSnapshot')
  const take = (ids) => new Function('portfolioEditor', `return ${snap}`)(ref({ draft: { title: 't', activityIds: ids } }))
  assert.equal(take(['b', 'a']), take(['a', 'b']))
  assert.notEqual(take(['a']), take(['a', 'b']))
})

test('관리자 창의 목록 새로 불러오기: 창을 닫고 다시 읽은 뒤 포커스를 챙긴다', async () => {
  for (const file of [CONTENT, NOTICES]) {
    const seen = []
    const editing = ref({ base: {} })
    const state = { editing, load: async () => { seen.push(['load', editing.value]) }, editorFocus: async () => { seen.push(['focus', editing.value]) } }
    await extract(file, 'reloadFromEditor', state)()
    assert.deepEqual(seen, [['load', null], ['focus', null]], file)
    assert.match(footerOf(block(file, 'editing')), /@click="reloadFromEditor"/, file)
  }
})

test('묶음 창: 저장 중에도 닫을 수 있고, 닫은 뒤 실패한 입력은 다시 열어도 작성 중이다', async () => {
  const wait = (() => { let no; const promise = new Promise((_, reject) => { no = reject }); return { promise, no } })()
  const items = [{ id: 'i1', title: '항목' }]
  const { editor, failed, open, close, save, reopen } = createBundleEditor({
    store: { isPending: () => false, update: () => wait.promise, create: () => wait.promise }, items: () => items, ready: () => true, owner: () => 'u',
  })
  const bundle = { id: 'b', title: '묶음', purpose: '', itemIds: ['i1'] }
  open(bundle)
  assert.equal(JSON.stringify(editor.value.draft), editor.value.pristine)
  editor.value.draft.title = '바꾼 이름'
  assert.notEqual(JSON.stringify(editor.value.draft), editor.value.pristine)
  const saving = save()
  close()
  assert.equal(editor.value, null)
  wait.no(Object.assign(new Error('x'), { kind: 'network' }))
  await saving
  reopen(failed.value[0])
  assert.notEqual(JSON.stringify(editor.value.draft), editor.value.pristine)
  const tag = tagOf(block(BUNDLE, 'editor'))
  assert.ok(tag.includes(' :locked="busy"') && tag.includes(' :dirty="dirty()"') && tag.includes(' @close="leave"'), tag)
  assert.doesNotMatch(read(BUNDLE), /\.app-dialog/)
  assert.match(footerOf(block(BUNDLE, 'editor')), /:loading="busy"[^>]*@click="send\(\)"/)
  assert.match(read(BUNDLE), /async function send\(run = save\)/)
})

test('재배치 창: 옮기거나 되돌리는 중에는 닫지 않고, 안을 보는 중에는 닫는다', () => {
  for (const [busy, closes] of [['apply', false], ['undo', false], ['plan', true], ['', true]]) {
    let emitted = 0
    extract(RESCHEDULE, 'close', { busy: ref(busy), emit: () => { emitted++ } })()
    assert.equal(emitted, closes ? 1 : 0, busy || '평소')
  }
  const b = block(RESCHEDULE, '')
  assert.ok(tagOf(b).includes(' :dirty="dirty"') && tagOf(b).includes(' @close="close"'), tagOf(b))
  const footer = footerOf(b)
  assert.match(footer, /:loading="busy === 'apply'"[^>]*@click="apply"/)
  assert.match(footer, /:loading="busy === 'undo'"[^>]*@click="undo"/)
  assert.match(footer, /:disabled="busy === 'apply' \|\| busy === 'undo'"[^>]*@click="close"/)
  // 옮기는 중에 고른 것을 바꾸면 보낸 것과 달라진다
  assert.match(bodyOf(b), /type="checkbox" :checked="[^"]+" :disabled="!!busy"/)
})

test('재배치 창: 바꾼 것이 있고 아직 옮기기 전일 때만 작성 중이다', () => {
  const expr = read(RESCHEDULE).match(/const dirty = computed\(\(\) => (.*)\)\n/)?.[1]
  assert.ok(expr, 'dirty')
  const dirty = ({ busy = '', result = null, from = '09:00', delay = 30, plan = null, size = 0 }) =>
    new Function('busy', 'result', 'from', 'delay', 'plan', 'chosen', 'initialFrom', `return ${expr}`)(ref(busy), ref(result), ref(from), ref(delay), ref(plan), ref({ size }), '09:00')
  assert.equal(dirty({}), false)
  assert.equal(dirty({ from: '10:00' }), true)
  assert.equal(dirty({ delay: 45 }), true)
  assert.equal(dirty({ plan: { moves: [1, 2] }, size: 2 }), false)
  assert.equal(dirty({ plan: { moves: [1, 2] }, size: 1 }), true)
  assert.equal(dirty({ delay: 45, result: {} }), false)
  assert.equal(dirty({ delay: 45, busy: 'apply' }), false)
})

test('저장·삭제로 연 버튼이 사라질 수 있는 나머지 창도 listFocus로 다음 항목을 잡는다', () => {
  for (const [file, selectors, opener] of [
    [ADDRESS, ".contact-open', '.address-search input", /class="button-text contact-open"/],
    [ACTIVITY, ".activity-add, .activity-edit', '.activity-add", /class="button-text activity-edit" :data-id="item\.id"/],
    [APPLY, ".apply-add, .apply-edit, .apply-event', '.apply-add", /class="button-text apply-edit" :data-id="item\.id"/],
    [CAREER, ".career-project-open', '.career-project-add", /class="review career-project-open"/],
    [CAREER, ".portfolio-open', '.portfolio-add", /class="review portfolio-open"/],
    [CONTENT, ".content-open', '.content-add", /class="review content-open"/],
    [NOTICES, ".notice-open', '.notice-add", /class="review notice-open"/],
    [MEMO, ".memo-open', '.memo-add", /class="primary memo-add"/],
  ]) {
    assert.ok(read(file).includes(`listFocus('${selectors}')`), `${file} listFocus('${selectors}')`)
    assert.match(read(file), opener, file)
  }
  // 날짜·상태를 바꾸면 다른 묶음으로 옮겨 새로 그려진다. 같은 항목을 다시 잡는다
  for (const file of [ACTIVITY, APPLY]) assert.match(fn(file, 'save'), /editorFocus\(base && `\.(activity|apply)-edit\[data-id="\$\{base\.id\}"\]`\)/, file)
})

test('320px에서 칸이 찌그러지거나 같은 줄에서 어긋나지 않는다(브라우저 점검에서 찾음)', () => {
  // 인라인 flex: 1은 basis가 0이라 줄바꿈이 안 돼 시간·분류 칸이 43px가 됐다
  const routine = read(ROUTINE)
  const form = routine.slice(routine.indexOf('<TbModal v-if="showModal"'))
  assert.doesNotMatch(form.slice(0, form.indexOf('</TbModal>')), /<label[^>]*style="flex: 1"/)
  // 격자 안의 칸에는 TbModal의 이어지는 칸 여백을 겹치지 않는다
  assert.match(read(CAREER), /^\.tb-modal-body \.career-detail-grid > label\.input-field \{ margin-top: 0; \}/m)
  // 체크 줄은 위 칸에 붙지 않는다
  assert.match(read('views/admin/AdminContentView.vue'), /\.content-live \{[^}]*margin-top: var\(--space-sm\)/)
  assert.match(read('views/admin/AdminNoticesView.vue'), /\.notice-publish \{[^}]*margin-top: var\(--space-sm\)/)
})

// 아래는 diff 검토(새 리뷰어)에서 나온 지적이다

test('진행 중인 기록에 다른 내용을 저장·삭제하면 요청 없이 성공처럼 돌려주지 않는다', async () => {
  const sent = []
  const request = (path, options) => (options?.method
    ? new Promise((resolve) => sent.push({ method: options.method, resolve }))
    : Promise.resolve({ items: [], total: 0 }))
  const store = createSyncedCollection({ local: { value: [] }, owner: () => 'me', client: createRecordClient({ request, path: '/api/x' }) })
  const record = { id: 'a', version: 1, title: '처음' }
  const first = store.update(record, { title: '하나' })
  // 완료 체크를 두 번 누르는 것처럼 같은 요청은 전처럼 보내지 않고 넘어간다
  assert.equal(await store.update(record, { title: '하나' }), record)
  await assert.rejects(store.update(record, { title: '둘' }), { kind: 'busy' })
  await assert.rejects(store.remove(record), { kind: 'busy' })
  assert.equal(sent.length, 1)
  assert.equal(saveFailureMessage({ kind: 'busy' }), '저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.')
  sent[0].resolve({ id: 'a', version: 2, title: '하나' })
  await first
  // 앞 요청이 끝나면 다시 보낸다
  const next = store.remove(record)
  assert.equal(sent.length, 2)
  assert.equal(await store.remove(record), record)
  sent[1].resolve()
  await next
})

test('저장 중(readOnly)에는 태그·멘션 추천을 골라도 본문을 바꾸지 않는다', () => {
  const sent = []
  const state = (readOnly) => ({
    token: ref({ start: 0, sign: '#' }), dismissed: ref(false), caret: ref(2), props: { modelValue: '#회' },
    emit: (...args) => sent.push(args), nextTick: () => {}, el: ref({ readOnly }),
  })
  extract('components/TagMentionInput.vue', 'pick', state(true))({ label: '회의' })
  assert.equal(sent.length, 0)
  extract('components/TagMentionInput.vue', 'pick', state(false))({ label: '회의' })
  assert.deepEqual(sent, [['update:modelValue', '#회의 ']])
})

test('저장 중 잠금: 날짜·시간 칸은 readOnly를 믿지 않고 disabled로 둔다', () => {
  // iOS WebKit이 날짜 칸의 readOnly를 무시할 수 있다(실기기 미확인). disabled는 어느 브라우저에서나 막는다
  let selector = ''
  lockFields({ querySelectorAll: () => [{ matches: (value) => { selector = value; return false } }] })
  for (const type of ['date', 'time', 'datetime-local', 'month']) assert.ok(selector.includes(`:not([type=${type}])`), type)
})

test('숨은 중복 버튼(표와 목록)은 건너뛰고 보이는 항목에 포커스를 준다', async () => {
  const doc = { body: {} }
  const button = (shown) => ({ getClientRects: () => (shown ? [1] : []), focus() { if (shown) doc.activeElement = this } })
  const [first, second, hidden, hiddenSame, shownSame] = [button(true), button(true), button(false), button(false), button(true)]
  let rows = [first, second, hidden]
  doc.querySelectorAll = (selector) => (selector === '.same' ? [hiddenSame, shownSame] : rows)
  doc.querySelector = (selector) => doc.querySelectorAll(selector)[0]
  // 연 버튼이 옮겨져 사라지면 숨은 사본이 아니라 보이는 앞 항목으로 간다
  doc.activeElement = second
  const back = listFocus('.x', '.y', doc)
  rows = [first, hidden]
  doc.activeElement = doc.body
  await back()
  assert.equal(doc.activeElement, first)
  // 같은 대상을 따라갈 때도 보이는 것을 고른다
  rows = [first, second]
  doc.activeElement = second
  const follow = listFocus('.x', '.y', doc)
  doc.activeElement = doc.body
  await follow('.same')
  assert.equal(doc.activeElement, shownSame)
})

test('반복 요일 버튼은 좁으면 줄을 바꿔 44px을 지키고 겹치지 않는다', () => {
  assert.match(read('components/RepeatSettings.vue'), /\.tb-modal-body \.repeat-weekdays \{ grid-template-columns: repeat\(auto-fit, minmax\(var\(--hit-min\), 1fr\)\); \}/)
})
