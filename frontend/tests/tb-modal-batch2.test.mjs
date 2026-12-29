// Modal.vue → TbModal 묶음 2(보기·선택·관리 12곳): 발 버튼, 빠지기 쉬운 입력 모양, 방 바뀜, 이어 열기를 검사한다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const src = fileURLToPath(new URL('../src/', import.meta.url))
const read = (file) => readFileSync(src + file, 'utf8')
const vueFiles = readdirSync(src, { recursive: true }).filter((f) => f.endsWith('.vue'))
const uses = (tag) => vueFiles.flatMap((f) => (read(f).match(new RegExp(`<${tag}\\b`, 'g')) ?? []).map(() => f))

// 파일, 제목(tr 키), 크기, 그 파일에 남는 Modal 수
const BATCH = [
  ['components/DocumentVersionCompare.vue', '버전 비교', 'lg', 0],
  ['components/DocumentVersionViewer.vue', '문서 버전', 'lg', 0],
  ['components/GlobalSearchModal.vue', '통합 검색', 'md', 0],
  ['components/HelpPopover.vue', null, 'md', 0],
  ['components/ShareConsentModal.vue', '화면 공유·녹화 동의', 'md', 0],
  ['features/chat/views/ChatWorkspace.vue', '통합 검색', 'md', 0],
  ['features/chat/views/ChatWorkspace.vue', '대화 참여자', 'md', 0],
  ['views/address/AddressBookView.vue', '참석자 선택', 'md', 0],
  ['views/planner/ProjectCanvasView.vue', '컬럼 관리', 'md', 0],
  ['views/share/SharedFilesView.vue', 'preview.name', 'lg', 0],
  ['views/stats/StatsBoardView.vue', '포틀릿 구성', 'md', 0],
  ['components/workhistory/HandoverDialog.vue', '인수인계 문서 생성', 'md', 0],
]
const blocks = (file) => read(file).match(/<TbModal[\s\S]*?<\/TbModal>/g) ?? []
const block = (file, title) => blocks(file).find((b) => !title || b.slice(0, b.indexOf('>') + 200).split('\n')[0].includes(title)) ?? ''
const fn = (file, name) => read(file).match(new RegExp(`(async )?function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n\\}`))[0]

test('묶음 2의 12곳: TbModal, 크기, 발 버튼은 TbButton, Modal import 정리', () => {
  for (const [file, title, size, left] of BATCH) {
    const b = block(file, title)
    assert.ok(b, `${file} ${title}`)
    const open = b.split('\n')[0]
    assert.equal(open.match(/ size="(\w+)"/)?.[1] ?? 'md', size, `${file} ${title} 크기`)
    assert.doesNotMatch(open, / wide[ >]/, file)
    const footer = b.slice(b.indexOf('<template #footer>'))
    assert.ok(footer.startsWith('<template #footer>'), `${file} ${title} 발`)
    assert.match(footer, /<TbButton/, file)
    assert.doesNotMatch(footer, /<button\b|class="form-row"/, `${file} ${title} 발 버튼`)
    assert.equal(uses('Modal').filter((f) => f === file).length, left, file)
    assert.equal(/\/Modal\.vue'/.test(read(file)), left > 0, `${file} import`)
  }
})

test('.modal-card에 기대던 입력 모양: TbModal이 맨 입력·체크박스·누를 곳을 맡고, 필드는 .input-field를 쓴다', () => {
  const m = read('design-system/components/TbModal.vue')
  assert.match(m, /\.tb-modal-body :where\(input:not\(\[type=checkbox\]\):not\(\[type=radio\]\):not\(\[type=file\]\), select\) \{[^}]*min-width: 0[^}]*min-height: var\(--hit-min\)[^}]*border: 1px solid/)
  // .task input의 둥근 사용자 정의 체크를 따르지 않는다
  assert.match(m, /\.tb-modal-body input\[type=checkbox\] \{[^}]*appearance: auto/)
  // .filter > button·button.review(0,1,1)의 36·40px 규칙보다 우선해야 한다
  assert.match(m, /^\.tb-modal \.tb-modal-body button:not\(\.toggle\) \{[^}]*min-width: var\(--hit-min\); min-height: var\(--hit-min\)/m)
  assert.match(m, /\.tb-modal-body :is\(\.task, \.picker-row, \.portlet-toggle\) \{ min-height: var\(--hit-min\); \}/)
  assert.match(read('components/SearchPanel.vue'), /class="unified-search-input input-field"/)
  assert.match(block('features/chat/views/ChatWorkspace.vue', '대화 참여자'), /<label class="input-field">\{\{ tr\('방장 넘기기'\) \}\}<select/)
  // 제목·인수자·진행중·담당자·주의사항 5개와, 기간 고르기가 그리는 시작·끝 2개
  assert.equal((block('components/workhistory/HandoverDialog.vue').match(/class="input-field"/g) ?? []).length, 5)
  assert.match(block('components/workhistory/HandoverDialog.vue'), /<PeriodPicker /)
  assert.equal((read('components/workreport/PeriodPicker.vue').match(/class="input-field"/g) ?? []).length, 2)
})

// 화면의 onRemoveColumn을 꺼내 돌린다. 눌렀던 삭제 버튼은 컬럼과 함께 사라진다(DESIGN.md Overlays: 다음 항목으로)
async function removeColumnAt(ids, id, answer = true) {
  const focused = []
  const board = { columns: ids.map((c) => ({ id: c, title: c })) }
  const state = {
    board, tbConfirm: async () => answer, nextTick: async () => {}, tr: (t) => t, storedDefault: (t) => t, countOf: () => 0, deleteScopeText: () => '', boardMode: { value: 'server' },
    removeColumn: (target) => { board.columns = board.columns.filter((c) => c.id !== target) },
    columnList: { value: { querySelectorAll: () => board.columns.map((c) => ({ disabled: board.columns.length <= 1, focus: () => focused.push(c.id) })) } },
    newColumnInput: { value: { focus: () => focused.push('새 컬럼') } },
  }
  const names = Object.keys(state)
  const run = new Function(...names, `${fn('views/planner/ProjectCanvasView.vue', 'onRemoveColumn')}\nreturn onRemoveColumn`)(...names.map((n) => state[n]))
  await run(board.columns.find((c) => c.id === id))
  return focused
}

test('컬럼 삭제 뒤 포커스: 같은 자리의 다음 삭제 버튼, 없으면 마지막, 하나만 남으면 새 컬럼 입력, 취소면 옮기지 않는다', async () => {
  assert.deepEqual(await removeColumnAt(['a', 'b', 'c'], 'b'), ['c'])
  assert.deepEqual(await removeColumnAt(['a', 'b', 'c'], 'c'), ['b'])
  assert.deepEqual(await removeColumnAt(['a', 'b'], 'a'), ['새 컬럼'])
  assert.deepEqual(await removeColumnAt(['a', 'b'], 'a', false), [])
  const b = block('views/planner/ProjectCanvasView.vue', '컬럼 관리')
  assert.match(b, /<div ref="columnList">/)
  assert.match(b, /<input ref="newColumnInput"/)
})

test('체크된 상자: 체크 모양 규칙의 안쪽 그림자를 스타일 순서와 상관없이 이긴다', () => {
  // 가장 센 규칙은 components.css의 :is(.routine, .task, .row) input:is(...):checked (0,3,1)이라 (0,4,1)이 필요하다
  assert.match(read('design-system/components.css'), /^:is\(\.routine, \.task, \.row\) input:is\(\[type='checkbox'\], \[type='radio'\]\):checked \{/m)
  assert.match(read('design-system/components/TbModal.vue'), /^\.tb-modal \.tb-modal-body input\[type=checkbox\]:checked \{ box-shadow: none; \}/m)
})

test('긴 파일 이름 제목은 줄을 바꾼다', () => {
  assert.match(read('design-system/components/TbModal.vue'), /\.tb-modal-title \{[^}]*overflow-wrap: anywhere/)
})

test('저장 중 표시는 loading prop이다', () => {
  assert.match(block('views/share/SharedFilesView.vue', 'preview.name'), /:loading="busy === 'download:' \+ preview\.id"/)
  const chat = block('features/chat/views/ChatWorkspace.vue', '대화 참여자')
  assert.match(chat, /:loading="detailBusy === 'transfer'"/)
  assert.match(chat, /:loading="detailBusy === 'leave'"/)
})

// 화면의 transfer·leave를 그대로 꺼내 가짜 상태로 돌린다
function room({ fail = false } = {}) {
  const file = 'features/chat/views/ChatWorkspace.vue'
  const ref = (value) => ({ value })
  const calls = []
  // 막지 않은 이중 호출도 모두 끝낸다(하나만 끝내면 RED에서 시험이 멈춘다)
  const open = []
  const pending = () => new Promise((ok, no) => { open.push(() => (fail ? no(new Error('실패')) : ok())) })
  const state = {
    chat: { selectedId: 'A', rooms: [{ id: 'A' }, { id: 'B' }] },
    chatApi: { transfer: (id, to) => { calls.push(['transfer', id, to]); return pending() }, leave: (id) => { calls.push(['leave', id]); return pending() } },
    reconcile: async () => {}, router: { replace: async (to) => calls.push(['route', to]) }, props: { embedded: false },
    nextOwner: ref('u2'), confirmLeave: ref(true), detailError: ref(''), showDetails: ref(true), detailBusy: ref(''),
  }
  const names = Object.keys(state)
  const run = new Function(...names, `${fn(file, 'transfer')}\n${fn(file, 'leave')}\nreturn { transfer, leave }`)(...names.map((n) => state[n]))
  // 다른 방으로 옮기고 그 방의 창을 연 상태
  const move = () => { state.chat.selectedId = 'B'; state.nextOwner.value = 'u3' }
  return { ...run, state, calls, move, finish: () => open.splice(0).forEach((end) => end()) }
}

test('나가기: 요청 중 방이 바뀌어도 누른 방만 빠지고 지금 방은 그대로다', async () => {
  const r = room()
  const done = r.leave(); r.move(); r.finish(); await done
  assert.deepEqual(r.calls, [['leave', 'A']])
  assert.equal(r.state.chat.selectedId, 'B')
  assert.deepEqual(r.state.chat.rooms, [{ id: 'B' }])
  assert.equal(r.state.showDetails.value, true)
})

test('위임: 성공해도 옮겨 간 방의 선택은 지우지 않는다', async () => {
  const r = room()
  const done = r.transfer(); r.move(); r.finish(); await done
  assert.deepEqual(r.calls, [['transfer', 'A', 'u2']])
  assert.equal(r.state.nextOwner.value, 'u3')
})

test('위임·나가기: 요청 중 방이 바뀌면 실패 문구와 선택이 새 방에 넘어가지 않고, 두 번 눌러도 한 번만 보낸다', async () => {
  for (const name of ['transfer', 'leave']) {
    const r = room({ fail: true })
    const done = r[name](), again = r[name](); r.move(); r.finish(); await Promise.all([done, again])
    assert.equal(r.calls.length, 1, name)
    assert.equal(r.calls[0][1], 'A', name)
    assert.equal(r.state.detailError.value, '', name)
    assert.equal(r.state.nextOwner.value, 'u3', name)
    assert.equal(r.state.detailBusy.value, '', name)
  }
})

test('방이 바뀌면 참여자 창을 닫고 나가기 확인·넘길 사람·오류를 비운다', () => {
  const w = read('features/chat/views/ChatWorkspace.vue').match(/watch\(\(\) => chat\.selectedId, \(\) => \{[\s\S]*?\n\}\)/)[0]
  for (const line of ['showDetails.value = false', 'confirmLeave.value = false', "nextOwner.value = ''", "detailError.value = ''"]) assert.ok(w.includes(line), line)
})

test('미리보기 → 기간 설정: 미리보기를 닫고 연다', () => {
  assert.match(fn('views/share/SharedFilesView.vue', 'openRetention'), /preview\.value = null/)
})

test('인수인계 문서만 작성 중 닫기를 묻는다', () => {
  assert.match(block('components/workhistory/HandoverDialog.vue'), /:dirty="JSON\.stringify\(draft\) !== pristine"/)
  // 창은 열 때마다 새로 만들어져 처음 값이 기준이다. 자동으로 고른 프로젝트는 작성으로 보지 않는다
  assert.match(read('components/workhistory/HandoverDialog.vue'), /^const pristine = JSON\.stringify\(draft\.value\)$/m)
  assert.equal(BATCH.filter(([f, t]) => block(f, t).includes(':dirty=')).length, 1)
})
