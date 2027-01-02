// Modal.vue → TbModal 묶음 3(짧은 폼·결정 17곳): 호출 수, 발 버튼, 작성 중 닫기, 저장 중 닫기·중복 제출, 늦은 응답, 연 버튼이 사라진 뒤 포커스를 검사한다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import * as overlay from '../src/composables/useOverlayFocus.js'

const src = fileURLToPath(new URL('../src/', import.meta.url))
const read = (file) => readFileSync(src + file, 'utf8')
const vueFiles = readdirSync(src, { recursive: true }).filter((f) => f.endsWith('.vue'))
const uses = (tag) => vueFiles.flatMap((f) => (read(f).match(new RegExp(`<${tag}\\b`, 'g')) ?? []).map(() => f))

const SETTINGS = 'views/settings/SettingsCategoryView.vue'
const CANVAS = 'views/planner/ProjectCanvasView.vue'
const PLANNER = 'views/planner/PlannerTemplatesView.vue'
const EVENTS = 'views/events/EventTemplatesView.vue'
const LABOR = 'components/labor/LaborSheet.vue'
const BILLING = 'views/admin/AdminBillingView.vue'
const USERS = 'views/admin/AdminUsersView.vue'
const CS = 'views/admin/AdminCsView.vue'
const MEMO = 'views/memo/MemoInboxView.vue'
const ROUTINE = 'views/routines/RoutineListView.vue'
const CHALLENGE = 'views/community/ChallengeView.vue'
const APPROVALS = 'views/community/JoinApprovalsView.vue'
const FILES = 'views/share/SharedFilesView.vue'
const GROUPS = 'views/share/ShareGroupsView.vue'

// 파일, 창을 여는 조건, 크기, 그 파일에 남는 Modal 수, 작성 중 닫기를 묻는지
const BATCH = [
  [SETTINGS, 'editing', 'sm', 0, true],
  [CANVAS, 'editing', 'md', 0, true],
  [PLANNER, 'editing', 'md', 0, true],
  [EVENTS, 'editing', 'md', 0, true],
  [LABOR, 'showAdd', 'md', 0, true],
  [BILLING, 'rejecting', 'sm', 0, true],
  [USERS, 'editingRoles', 'sm', 0, true],
  [CS, 'replying', 'md', 0, true],
  [MEMO, 'showConvert', 'md', 0, true],
  [ROUTINE, 'restTarget', 'sm', 0, true],
  [CHALLENGE, 'creating', 'md', 0, true],
  [CHALLENGE, 'consentFor', 'sm', 0, false], // 동의 상자 하나뿐이라 버릴 입력이 없다
  [CHALLENGE, 'checking', 'md', 0, true],
  [APPROVALS, 'rejecting', 'sm', 0, true],
  [FILES, 'uploading', 'sm', 0, true],
  [FILES, 'editing', 'sm', 0, true],
  [GROUPS, 'showModal', 'sm', 0, true],
]
const block = (file, open) => (read(file).match(/<TbModal[\s\S]*?<\/TbModal>/g) ?? []).find((b) => b.split('\n')[0].includes(`v-if="${open}"`)) ?? ''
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
const deferred = () => { let ok, no; const promise = new Promise((a, b) => { ok = a; no = b }); return { promise, ok, no } }

test('호출 수: TbModal 79곳(제재와 제재 해제, 일일 보고, 같이 하기 관리, 임시 비밀번호 발급, 재설정 코드 창 추가, 시연 방 만들기 창 삭제), 남은 Modal 0곳', () => {
  assert.equal(uses('TbModal').length, 79)
  assert.equal(uses('Modal').length, 0)
})

test('묶음 3의 17곳: TbModal, 크기, 발 버튼은 TbButton, Modal import 정리', () => {
  for (const [file, open, size, left] of BATCH) {
    const b = block(file, open)
    assert.ok(b, `${file} ${open}`)
    const tag = b.split('\n')[0]
    assert.equal(tag.match(/ size="(\w+)"/)?.[1] ?? 'md', size, `${file} ${open} 크기`)
    assert.doesNotMatch(tag, / wide[ >]| edit-resource/, `${file} ${open}`)
    const footer = footerOf(b)
    assert.ok(footer.startsWith('<template #footer>'), `${file} ${open} 발`)
    assert.match(footer, /<TbButton/, `${file} ${open}`)
    assert.doesNotMatch(footer, /<button\b|class="form-row"/, `${file} ${open} 발 버튼`)
    assert.equal(uses('Modal').filter((f) => f === file).length, left, file)
    assert.equal(/\/Modal\.vue'/.test(read(file)), left > 0, `${file} import`)
    assert.match(read(file), /import TbButton from/, `${file} TbButton import`)
    // .modal-card label 전역 모양을 잃으므로 맨 label을 남기지 않는다
    assert.doesNotMatch(b.slice(0, b.indexOf('<template #footer>')), /<label>|<label style=/, `${file} ${open} 맨 label`)
  }
})

test('입력이 있는 16곳은 작성 중 닫기를 묻는다', () => {
  for (const [file, open, , , asks] of BATCH) assert.equal(/ :dirty="/.test(block(file, open).split('\n')[0]), asks, `${file} ${open}`)
})

// 파일, 창, 닫기 함수, 닫히면 바뀌는 상태, 닫힌 값, 저장 중 상태, 평소 상태
const ASYNC = [
  [PLANNER, 'editing', 'closeEditor', 'editing', null, { saving: true }, { saving: false }],
  [CS, 'replying', 'closeReply', 'replying', null, { saving: { state: 'saving' } }, { saving: { state: 'failed' } }],
  [USERS, 'editingRoles', 'closeRoles', 'editingRoles', null, { busy: 'roles:1' }, { busy: '' }],
  [MEMO, 'showConvert', 'closeConvert', 'showConvert', false, { converting: true }, { converting: false }],
  [ROUTINE, 'restTarget', 'closeRest', 'restTargetId', null, { restSaving: true }, { restSaving: false }],
  [CHALLENGE, 'creating', 'closeCreate', 'creating', false, { busy: 'create' }, { busy: '' }],
  [CHALLENGE, 'consentFor', 'closeConsent', 'consentFor', null, { busy: 'join:1' }, { busy: '' }],
  [CHALLENGE, 'checking', 'closeCheckin', 'checking', null, { busy: 'checkin:direct' }, { busy: '' }],
  [APPROVALS, 'rejecting', 'closeReject', 'rejecting', null, { busy: 'u1' }, { busy: '' }],
  [FILES, 'uploading', 'closeUpload', 'uploading', false, { sending: true }, { sending: false }],
  [FILES, 'editing', 'closeRetention', 'editing', null, { busy: 'retention' }, { busy: '' }],
  [GROUPS, 'showModal', 'closeCreate', 'showModal', false, { busy: 'create' }, { busy: '' }],
]

test('저장 중에는 Esc·×·바깥·취소 어느 것도 닫지 않고, 끝나면 닫는다', () => {
  for (const [file, open, name, target, closed, during, idle] of ASYNC) {
    const state = { restFocus: () => {}, rowFocus: () => {}, closeShot: () => {}, conflict: ref(null), password: ref(''), [target]: ref('열림') }
    for (const [key, value] of Object.entries(during)) state[key] = ref(value)
    const close = extract(file, name, state)
    close()
    assert.equal(state[target].value, '열림', `${file} ${name} 저장 중`)
    for (const [key, value] of Object.entries(idle)) state[key].value = value
    close()
    assert.equal(state[target].value, closed, `${file} ${name} 평소`)
    const b = block(file, open)
    assert.ok(b.split('\n')[0].includes(`@close="${name}"`), `${file} ${open} @close`)
    assert.match(footerOf(b), new RegExp(`:disabled="[^"]+"[^>]*@click="${name}"`), `${file} ${open} 취소`)
  }
})

test('플래너 템플릿 저장: 두 번 눌러도 한 번만 보내고, 실패는 창 안에서 알린다', async () => {
  const wait = deferred()
  let sent = 0
  const state = {
    keptDraft: { begin: () => () => {} }, saveResult: () => 'unknown', canSave: ref(true), saving: ref(false), onServer: ref(true), editorFailure: ref(''), editorError: ref(null), conflict: ref(null), rowFocus: () => {}, editing: ref('new'), activeId: ref(null),
    draft: ref({ title: '하루', color: 'mint', blockText: '' }), blocksOf: () => [], templates: ref([]), demoTemplates: ref([]),
    plannerTemplateStore: { create: () => { sent++; return wait.promise }, update: () => wait.promise }, saveFailureMessage: () => '저장 실패',
  }
  const save = extract(PLANNER, 'save', state)
  const first = save(), second = save()
  wait.ok({ id: 't1' })
  await Promise.all([first, second])
  assert.equal(sent, 1)
  assert.equal(state.editing.value, null)
  assert.equal(state.saving.value, false)
  assert.match(block(PLANNER, 'editing'), /<SaveStatus :state="editorState" @retry="save" \/>/)
  for (const name of ['openAdd', 'openEdit']) assert.match(fn(PLANNER, name), /editorFailure\.value = ''/, name)
})

test('플래너 템플릿: 다른 템플릿 적용의 늦은 실패는 편집 창이 아니라 페이지에서 알린다', async () => {
  assert.doesNotMatch(block(PLANNER, 'editing'), /(v-if="|tr\()failure\b/)
  assert.match(read(PLANNER), /<p v-if="failure" class="input-field-help"/)
  const state = {
    keptDraft: { begin: () => () => {} }, saveResult: () => 'unknown', canSave: ref(true), saving: ref(false), onServer: ref(true), editorFailure: ref(''), editorError: ref(null), conflict: ref(null), rowFocus: () => {}, failure: ref('적용 실패'), editing: ref('new'), activeId: ref(null),
    draft: ref({ title: '하루', color: 'mint' }), blocksOf: () => [], templates: ref([]), demoTemplates: ref([]),
    plannerTemplateStore: { create: async () => { throw new Error('x') } }, saveFailureMessage: () => '저장 실패',
  }
  await extract(PLANNER, 'save', state)()
  assert.equal(state.editorFailure.value, '저장 실패')
  assert.equal(state.failure.value, '적용 실패')
})

test('파일 올리기: 올린 뒤 목록을 읽는 사이 창을 다시 열어도 올린 파일의 이름으로 알린다', async () => {
  const flashes = []
  const state = {
    canUpload: ref(true), sending: ref(false), uploadError: ref(''), uploading: ref(true), picked: ref({ name: '보고서.pdf' }), uploadDays: ref(30), uploadGroup: ref(''),
    attachmentClient: { upload: async () => {} }, load: async () => { state.picked.value = null }, flash: (t) => flashes.push(t),
    tr: (t, p) => p?.name ?? t, attachmentErrorText: () => '오류',
  }
  await extract(FILES, 'upload', state)()
  assert.deepEqual(flashes, ['보고서.pdf'])
  assert.equal(state.uploadError.value, '')
})

test('파일 올리기: 다른 동작이 끝나도 잠금이 풀리지 않고, 올린 뒤에는 바로 풀린다', async () => {
  const sendingWait = deferred(), listing = deferred()
  let sent = 0
  const state = {
    busy: ref('download:1'), sending: ref(false), uploading: ref(true), canUpload: { get value() { return !state.sending.value } },
    picked: ref({ name: 'a.pdf' }), uploadError: ref(''), uploadDays: ref(30), uploadGroup: ref(''),
    attachmentClient: { upload: () => { sent++; return sendingWait.promise } }, load: () => listing.promise, flash: () => {}, tr: (t) => t, attachmentErrorText: () => '오류',
  }
  const upload = extract(FILES, 'upload', state), close = extract(FILES, 'closeUpload', state)
  const first = upload()
  state.busy.value = '' // 먼저 시작한 내려받기가 끝난다
  const second = upload()
  close()
  assert.equal(sent, 1)
  assert.equal(state.uploading.value, true)
  sendingWait.ok()
  await new Promise(setImmediate) // 목록을 읽는 중
  assert.equal(state.sending.value, false, '다시 연 창이 잠기지 않는다')
  listing.ok()
  await Promise.all([first, second])
  assert.match(footerOf(block(FILES, 'uploading')), /:loading="sending"/)
})

test('만들기 창: 다른 요청이 도는 동안에는 열 수 없다(열리면 그 요청이 끝날 때까지 닫지 못한다)', () => {
  for (const file of [CHALLENGE, GROUPS]) assert.match(read(file), /<button type="button" class="primary"(?: v-bind="blocked")? :disabled="!!busy" @click="(?:openCreate|restricted \|\| openCreate\(\))">/, file)
})

test('루틴 쉬는 날 창: 닫은 뒤 연 줄이 사라졌으면 다음 줄로 포커스를 옮긴다', () => {
  let rescued = 0
  const state = { restTargetId: ref('r1'), restSaving: ref(true), restFocus: () => { rescued++ } }
  const close = extract(ROUTINE, 'closeRest', state)
  close()
  assert.equal(rescued, 0)
  state.restSaving.value = false
  close()
  assert.equal(state.restTargetId.value, null)
  assert.equal(rescued, 1)
  assert.match(fn(ROUTINE, 'openRest'), /restFocus = listFocus\(/)
})

test('쉬는 날: 저장 중에 바꾼 날짜는 저장한 것으로 치지 않는다', async () => {
  let range = '1~1'
  const state = { restError: ref(''), restNextRule: ref({}), restPristine: ref('1~1'), restRange: () => range, saveRest: async () => { range = '2~2'; return true } }
  await extract(ROUTINE, 'addRest', state)()
  assert.equal(state.restPristine.value, '1~1')
})

test('챌린지: 요청 중 다른 커뮤니티로 옮기면 결과·오류를 새 화면에 적용하지 않고, 열린 창은 닫는다', async () => {
  const state = { busy: ref(''), notice: ref(''), error: ref(''), id: ref('A'), challengeErrorText: () => '오류' }
  const run = extract(CHALLENGE, 'run', state)
  assert.equal(await run('create', async () => { state.id.value = 'B' }, '만들었어요'), false)
  assert.equal(state.notice.value, '')
  assert.equal(await run('create', async () => { state.id.value = 'C'; throw new Error('x') }), false)
  assert.equal(state.error.value, '')
  assert.equal(await run('create', async () => {}, '만들었어요'), true)
  assert.equal(state.notice.value, '만들었어요')
  const watcher = read(CHALLENGE).match(/watch\(id, \(\) => \{[\s\S]*?\n\}\)/)?.[0] ?? ''
  for (const line of ['creating.value = false', 'consentFor.value = null', 'checking.value = null']) assert.ok(watcher.includes(line), line)
})

test('가입 거절: 다른 커뮤니티로 옮기면 새 화면의 목록·문구를 건드리지 않는다', async () => {
  let reloaded = 0
  const state = {
    busy: ref(''), notice: ref(''), error: ref(''), id: ref('A'), rejecting: ref({ userId: 'u1' }), tr: (t) => t,
    communityClient: { decide: async () => { state.id.value = 'B' } }, communityErrorText: () => '오류',
    loadRequests: async () => { reloaded++ }, load: async () => { reloaded++ }, rejectFocus: async () => {},
  }
  await extract(APPROVALS, 'decide', state)({ userId: 'u1' }, false, '')
  assert.equal(state.notice.value, '')
  assert.equal(state.busy.value, '')
  assert.equal(reloaded, 0)
  assert.match(read(APPROVALS), /watch\(id, \(\) => \{[^}]*rejecting\.value = null/)
})

test('목록 읽기: 다른 커뮤니티로 옮긴 뒤 늦게 온 응답·실패는 새 화면에 넣지 않는다', async () => {
  for (const [file, name, listName, client, extra] of [
    [CHALLENGE, 'loadList', 'list', 'challengeClient', (load) => ({ isMember: ref(true), today: ref(''), calendarToday: () => '', challengeClient: { list: load }, challengeErrorText: () => '오류' })],
    [APPROVALS, 'loadRequests', 'requests', 'communityClient', (load) => ({ isOwner: ref(true), communityClient: { requests: load }, communityErrorText: () => '오류' })],
  ]) {
    for (const lateFails of [false, true]) {
      const waits = []
      const state = { id: ref('A'), status: ref('ready'), listStatus: ref('idle'), error: ref(''), [listName]: ref([]) }
      Object.assign(state, extra(() => { const d = deferred(); waits.push(d); return d.promise }))
      const load = extract(file, name, state)
      const a = load()
      state.id.value = 'B'
      const b = load()
      waits[1].ok(['B의 것']); await b
      if (lateFails) waits[0].no(new Error('늦은 실패')); else waits[0].ok(['A의 것'])
      await a
      assert.deepEqual(state[listName].value, ['B의 것'], `${name} ${lateFails}`)
      assert.equal(state.listStatus.value, 'ready', `${name} ${lateFails}`)
      assert.equal(state.error.value, '', `${name} ${lateFails}`)
    }
  }
})

test('인증 창: 누른 버튼에만 진행 표시가 뜬다', async () => {
  for (const [withRecord, key] of [[false, 'checkin:direct'], [true, 'checkin:record']]) {
    const keys = []
    const state = { checkinLocked: () => false, picked: ref('s1'), checking: ref({ id: 'c' }), id: ref('A'), checkDate: ref(''), tr: (t) => t, loadList: async () => {}, run: async (k) => { keys.push(k); return false }, challengeClient: {} }
    await extract(CHALLENGE, 'submitCheckin', state)(withRecord)
    assert.deepEqual(keys, [key])
  }
  const footer = footerOf(block(CHALLENGE, 'checking'))
  for (const [key, click] of [['checkin:direct', 'submitCheckin(false)'], ['checkin:record', 'submitCheckin(true)']]) {
    assert.ok(footer.split('\n').some((line) => line.includes(`:loading="busy === '${key}'"`) && line.includes(`@click="${click}"`)), click)
  }
})

test('인증 창: 먼저 연 창의 늦은 응답이 나중에 연 창을 덮지 않는다', async () => {
  const waits = []
  const state = {
    checkinLocked: () => false, checking: ref(null), checkDate: ref(''), lastDate: ref('2026-01-01'), picked: ref(''), error: ref(''), sessionStatus: ref('idle'), sessions: ref([]),
    challengeClient: { recordings: () => { const d = deferred(); waits.push(d); return d.promise } },
  }
  const open = extract(CHALLENGE, 'openCheckin', state)
  const a = open({ id: 'a' }), b = open({ id: 'b' })
  waits[1].ok(['b의 기록']); await b
  waits[0].no(new Error('늦은 실패')); await a
  assert.deepEqual(state.sessions.value, ['b의 기록'])
  assert.equal(state.sessionStatus.value, 'ready')
})

test('Enter 제출: 입력 창 3곳은 form으로 보내고, 한글 조합 중 Enter는 넘긴다', () => {
  for (const [file, open, id] of [[SETTINGS, 'editing', 'category-form'], [CHALLENGE, 'creating', 'challenge-create'], [GROUPS, 'showModal', 'group-create']]) {
    const b = block(file, open)
    assert.match(b, new RegExp(`<form id="${id}"[^>]*@submit\\.prevent="`), file)
    assert.match(footerOf(b), new RegExp(`<TbButton[^>]*type="submit" form="${id}"`), file)
  }
  // keyup은 창을 연 Enter나 버리기 확인을 닫은 Enter까지 받아 바로 저장한다
  assert.doesNotMatch(read(SETTINGS), /@keyup\.enter/)
  assert.match(block(CANVAS, 'editing'), /@keydown\.enter="\$event\.isComposing \|\| addChecklistItem\(\)"/)
})

test('.modal-card에 기대던 모양: radio는 글자 칸 모양을 받지 않고, 파일 칸은 44px이다', () => {
  const m = read('design-system/components/TbModal.vue')
  assert.match(m, /:where\(input:not\(\[type=checkbox\]\):not\(\[type=radio\]\):not\(\[type=file\]\), select\)/)
  assert.match(m, /^\.tb-modal \.tb-modal-body input\[type=radio\],\n\.tb-modal \.tb-modal-body input\[type=checkbox\] \{[^}]*appearance: auto/m)
  assert.match(m, /^\.tb-modal \.tb-modal-body input\[type=radio\]:checked,\n\.tb-modal \.tb-modal-body input\[type=checkbox\]:checked \{ box-shadow: none; \}/m)
  assert.match(m, /\.tb-modal-body input\[type=file\] \{ max-width: 100%; min-height: var\(--hit-min\); \}/)
  // iOS 14는 appearance: auto를 몰라 -webkit-appearance: checkbox가 남으면 radio가 체크 상자로 그려진다
  assert.match(m, /^\.tb-modal \.tb-modal-body input\[type=radio\] \{ -webkit-appearance: radio; appearance: auto; \}/m)
})

test('챌린지의 선택 라벨은 한 줄이어도 44px이다', () => {
  assert.match(read(CHALLENGE), /\.challenge-option \{[^}]*min-height: var\(--hit-min\)/)
  assert.match(block(CHALLENGE, 'consentFor'), /class="challenge-option agree"/)
})

test('320px에서 색 견본은 줄을 바꾸고, 파일 칸은 고르기 버튼에 안쪽 여백을 둔다', () => {
  assert.match(read('styles.css'), /\.swatch-row\{display:flex;flex-wrap:wrap;/)
  assert.match(read('design-system/components/TbModal.vue'), /\.tb-modal-body \.input-field input\[type=file\] \{ padding: var\(--sp-8\); \}/)
  assert.match(read(CS), /\.cs-template-label \{[^}]*margin-top: var\(--space-lg\)/)
})

test('공수 항목: 열 때마다 빈 칸에서 시작한다(버리기로 버린 값이 돌아오지 않는다)', () => {
  assert.match(fn(LABOR, 'openAdd'), /draft\.value = emptyDraft\(\)/)
  assert.doesNotMatch(read(LABOR), /@click="showAdd = true"/)
})

test('역할 창: 상자를 껐다 켜 순서만 바뀐 것은 고친 것이 아니다', () => {
  assert.match(read(USERS), /const rolesKey = \(\) => \[\.\.\.draftRoles\.value\]\.sort\(\)\.join\(\)/)
})

// 가짜 문서. 항목은 focus하면 activeElement가 되고, 사라진 항목에 있던 포커스는 body로 간다
function page(names, focused, extra = {}) {
  const doc = { body: {} }
  const item = (name) => ({ name, focus() { doc.activeElement = this } })
  let items = names.map(item)
  const others = Object.fromEntries(Object.entries(extra).map(([selector, name]) => [selector, item(name)]))
  doc.activeElement = items.find((i) => i.name === focused) ?? doc.body
  // 실제 DOM처럼 따로 둔 선택자는 그 항목만 돌려준다
  doc.querySelectorAll = (selector) => (selector in others ? [others[selector]] : items)
  doc.querySelector = (selector) => others[selector] ?? null
  const remove = (name) => { const gone = items.find((i) => i.name === name); items = items.filter((i) => i !== gone); if (doc.activeElement === gone) doc.activeElement = doc.body }
  return { doc, remove, at: () => doc.activeElement?.name ?? 'body' }
}

test('연 버튼이 사라지면: 같은 자리의 다음 항목, 없으면 마지막, 다 없으면 대신할 곳', async () => {
  for (const [names, gone, expected] of [[['a', 'b', 'c'], 'b', 'c'], [['a', 'b', 'c'], 'c', 'b'], [['a'], 'a', '거르기']]) {
    const p = page(names, gone, { '.fallback': '거르기' })
    const rescue = overlay.listFocus('.item', '.fallback', p.doc)
    p.remove(gone)
    await rescue()
    assert.equal(p.at(), expected, `${names} - ${gone}`)
  }
})

test('연 버튼이 살아 있거나 목록 밖에서 열었으면 옮기지 않고, 자리만 옮긴 항목은 그것을 잡는다', async () => {
  const alive = page(['a', 'b'], 'a')
  await overlay.listFocus('.item', '.fallback', alive.doc)()
  assert.equal(alive.at(), 'a')
  const outside = page(['a', 'b'], '바깥')
  await overlay.listFocus('.item', '.fallback', outside.doc)()
  assert.equal(outside.at(), 'body')
  const moved = page(['a', 'b'], 'a', { '.moved': '옮긴 a' })
  const rescue = overlay.listFocus('.item', '.fallback', moved.doc)
  moved.remove('a')
  await rescue('.moved')
  assert.equal(moved.at(), '옮긴 a')
})

test('연 버튼이 사라질 수 있는 곳은 listFocus로 다음 항목을 잡는다', () => {
  const wired = [
    [BILLING, ".billing-reject', '.filter button.selected", /class="review billing-reject"/],
    [APPROVALS, ".approvals-reject', '.subpage-tabs button.selected", /class="button-secondary approvals-reject"/],
    [CANVAS, ".kanban-card', '.kanban-add", /:data-card="c\.id"[\s\S]*?tabindex="0"[\s\S]*?@keydown\.enter\.self="openCard\(c\)"/],
    [CANVAS, ".checklist-delete', '.checklist-add input", /class="person-info checklist-delete"/],
    [CS, ".cs-reply', '.filter button.selected", /class="review cs-reply"/],
    [USERS, ".user-roles-edit', '.list-filter .filter button.selected", /class="review user-roles-edit"/],
    // 분류 거르기 버튼은 목록에서 만들어져, 마지막 항목의 분류를 바꾸면 선택된 버튼도 사라진다. 늘 남는 첫 버튼으로 보낸다
    [EVENTS, ".tpl-edit', '.list-filter .filter button", /class="review tpl-edit"/],
    [CHALLENGE, ".challenge-actions button:first-child', '.challenge-tools button", /class="challenge-actions"/],
    [ROUTINE, ".rest-release', '.rest-range input", /class="review rest-release"/],
    [ROUTINE, ".rest-open', '.list-filter .filter button.selected", /class="review rest-open"/],
    [FILES, ".file-retention, .file-thumb', '.tabs button.selected", /class="review file-retention"/],
  ]
  for (const [file, selectors, opener] of wired) {
    assert.ok(read(file).includes(`listFocus('${selectors}')`), `${file} listFocus('${selectors}')`)
    assert.match(read(file), opener, file)
  }
})
