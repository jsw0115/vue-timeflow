// Modal.vue → TbModal 묶음 4(저장 상태·충돌 폼): 창 모양, 편집 중 표시, 저장 중 잠금, 작성 중 닫기 기준, 창 전용 저장 상태, 연 버튼이 사라진 뒤 포커스를 검사한다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { lockFields } from '../src/design-system/components/lockFields.js'

const src = fileURLToPath(new URL('../src/', import.meta.url))
const read = (file) => readFileSync(src + file, 'utf8')
const vueFiles = readdirSync(src, { recursive: true }).filter((f) => f.endsWith('.vue'))
const uses = (tag) => vueFiles.flatMap((f) => (read(f).match(new RegExp(`<${tag}\\b`, 'g')) ?? []).map(() => f))

const RECORDS = 'components/WorkRecords.vue'
const EVENTS = 'views/events/EventListView.vue'
const ROUTINE = 'views/routines/RoutineListView.vue'
const WBS = 'views/work/WbsView.vue'
const WIKI = 'views/work/WorkWikiView.vue'

// open은 창을 여는 v-if 조건(''이면 파일의 하나뿐인 TbModal), resource는 편집 중 표시 키 식, close는 닫기 함수
const DIALOGS = [
  { file: RECORDS, open: 'show', resource: "editing ? 'work-record:' + editing : ''", close: 'closeRecord', target: 'show', closed: false, focus: 'recordFocus' },
  { file: EVENTS, open: 'showDetailModal', resource: "'event:' + activeId", close: 'closeDetail', target: 'showDetailModal', closed: false, focus: 'detailFocus', extra: () => ({ occurrenceDate: ref(''), route: { query: {} }, router: {} }) },
  { file: ROUTINE, open: 'showModal', resource: "editingId ? 'routine:' + editingId : ''", close: 'closeRoutine', target: 'showModal', closed: false, focus: 'editFocus' },
  { file: WBS, open: 'adding', resource: "editingId ? 'wbs:' + editingId : ''", close: 'closeTask', target: 'adding', closed: null, focus: 'taskFocus' },
  { file: WIKI, open: 'editing', resource: "editing !== 'new' ? 'wiki:' + editing : ''", close: 'closeDoc', target: 'editing', closed: null, focus: 'docFocus' },
]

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

test('호출 수: TbModal 41곳, 남은 Modal 21곳', () => {
  assert.equal(uses('TbModal').length, 41)
  assert.equal(uses('Modal').length, 21)
})

test('창 모양: TbModal md, 발 버튼은 TbButton, Modal import 정리, 맨 label 없음', () => {
  for (const { file, open } of DIALOGS) {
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

test('저장 중에는 본문을 잠그고 작성 중 확인을 띄우지 않는다', () => {
  for (const { file, open } of DIALOGS) {
    const tag = tagOf(block(file, open))
    assert.match(tag, / :locked="locked"/, file)
    assert.match(tag, / :dirty="!locked && snapshot\(\) !== pristine"/, file)
  }
})

test('저장 중에는 Esc·×·바깥·취소 어느 것도 닫지 않고, 끝나면 닫고 포커스를 챙긴다', () => {
  for (const { file, open, close, target, closed, focus, extra } of DIALOGS) {
    let rescued = 0
    const locked = ref(true)
    const state = { ...extra?.(), locked, [target]: ref('열림'), [focus]: () => { rescued++ } }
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
    assert.match(footerOf(b), new RegExp(`:disabled="locked"[^>]*@click="${close}"`), `${file} 취소`)
  }
})

test('저장 중에 다시 눌러도 다시 보내지 않고 오류도 나지 않는다', async () => {
  for (const [file, name, state] of [
    [EVENTS, 'run', {}], [ROUTINE, 'saveRoutine', { canSave: ref(true) }],
    [WBS, 'addNode', { draftError: ref('') }], [WIKI, 'save', { canSave: ref(true) }], [RECORDS, 'save', { error: ref('') }],
  ]) {
    await assert.doesNotReject(async () => extract(file, name, { locked: ref(true), ...state })(), `${file} ${name}`)
  }
})

test('WBS: 창의 저장 상태는 진척·접기·삭제와 따로이고, 하위 추가 뒤 부모 펼치기 전에 창을 닫는다', async () => {
  const code = read(WBS)
  assert.match(code, /const formSaving = createSaveState\(/)
  assert.match(code, /const locked = computed\(\(\) => formSaving\.state\.status === 'saving'\)/)
  const b = block(WBS, 'adding')
  assert.match(b, /v-if="formSaving\.state\.message"/)
  assert.doesNotMatch(b, /(?<!form)\bsaving\.state/)
  assert.match(footerOf(b), /:loading="locked"/)
  // 화면의 다른 동작은 페이지 저장 상태를 그대로 쓴다
  for (const name of ['setMd', 'toggleOpen', 'removeNode']) assert.doesNotMatch(fn(WBS, name), /formSaving/, name)

  const seen = []
  const adding = ref({ id: 'p' })
  const state = {
    locked: ref(false), draftError: ref(''), editingId: ref(null), adding, taskFocus: () => {}, formSaving: 'form',
    draft: ref({ title: '하위', md: 1, progress: 0, owner: '', body: '', startDate: '', endDate: '' }),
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
  assert.doesNotMatch(fn(EVENTS, 'keepMine'), /pristine/)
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
  // 색 선택 6개(44px)는 320px에서 줄을 바꾼다
  assert.match(block(EVENTS, 'showDetailModal'), /class="swatch-row"/)
})
