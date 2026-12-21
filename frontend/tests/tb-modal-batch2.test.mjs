// Modal.vue → TbModal 묶음 2(보기·선택·관리 12곳): 호출 수, 발 버튼, 빠지기 쉬운 입력 모양, 방 바뀜, 이어 열기를 검사한다.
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
  ['views/planner/ProjectCanvasView.vue', '컬럼 관리', 'md', 1],
  ['views/share/SharedFilesView.vue', 'preview.name', 'lg', 2],
  ['views/stats/StatsBoardView.vue', '포틀릿 구성', 'md', 0],
  ['views/work/WorkHistoryView.vue', '인수인계 문서 생성', 'md', 0],
]
const blocks = (file) => read(file).match(/<TbModal[\s\S]*?<\/TbModal>/g) ?? []
const block = (file, title) => blocks(file).find((b) => !title || b.slice(0, b.indexOf('>') + 200).split('\n')[0].includes(title)) ?? ''
const fn = (file, name) => read(file).match(new RegExp(`(async )?function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n\\}`))[0]

test('호출 수: TbModal 19곳, 남은 Modal 43곳', () => {
  assert.equal(uses('TbModal').length, 19)
  assert.equal(uses('Modal').length, 43)
})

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
  assert.match(m, /\.tb-modal-body :where\(input:not\(\[type=checkbox\]\):not\(\[type=file\]\), select\) \{[^}]*min-width: 0[^}]*min-height: var\(--hit-min\)[^}]*border: 1px solid/)
  // .task input의 둥근 사용자 정의 체크를 따르지 않는다
  assert.match(m, /\.tb-modal-body input\[type=checkbox\] \{[^}]*appearance: auto/)
  // .filter > button·button.review(0,1,1)의 36·40px 규칙보다 우선해야 한다
  assert.match(m, /^\.tb-modal \.tb-modal-body button \{[^}]*min-width: var\(--hit-min\); min-height: var\(--hit-min\)/m)
  assert.match(m, /\.tb-modal-body :is\(\.task, \.picker-row, \.portlet-toggle\) \{ min-height: var\(--hit-min\); \}/)
  assert.match(read('components/SearchPanel.vue'), /class="unified-search-input input-field"/)
  assert.match(block('features/chat/views/ChatWorkspace.vue', '대화 참여자'), /<label class="input-field">\{\{ tr\('방장 넘기기'\) \}\}<select/)
  assert.equal((block('views/work/WorkHistoryView.vue').match(/class="input-field"/g) ?? []).length, 6)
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
  assert.match(block('views/work/WorkHistoryView.vue'), /:dirty="JSON\.stringify\(draft\) !== pristine"/)
  assert.match(fn('views/work/WorkHistoryView.vue', 'openCreate'), /pristine\.value = JSON\.stringify\(draft\.value\)/)
  assert.equal(BATCH.filter(([f, t]) => block(f, t).includes(':dirty=')).length, 1)
})
