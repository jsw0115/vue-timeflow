// IMP-058 (3)(4)(5)(8): 새 대화·자세히 쓰기 뒤 포커스, 화면이 바뀐 뒤의 내보내기, 사람 찾기 단추 정렬을 검사한다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ref } from 'vue'

const read = (file) => readFileSync(new URL('../src/' + file, import.meta.url), 'utf8')
const CHAT = 'features/chat/views/ChatWorkspace.vue'
const CAPTURE = 'components/QuickCapture.vue'
const MEMBERS = 'views/community/MemberManageView.vue'
const FINDER = 'components/share/PersonFinder.vue'

/** 화면의 함수 하나를 꺼내 가짜 상태로 만든다(tb-modal-batch6 방식). */
function extract(file, name, state) {
  // 한 줄 함수는 그 줄만, 여러 줄 함수는 닫는 중괄호까지
  const found = read(file).match(new RegExp(`(async )?function ${name}\\([^)]*\\) \\{(?:[^\\n]*\\}(?=\\n)|[\\s\\S]*?\\n\\})`))
  assert.ok(found, `${file} ${name} 함수`)
  const names = Object.keys(state)
  return new Function(...names, `${found[0]}\nreturn ${name}`)(...names.map((n) => state[n]))
}

test('(3) 새 대화를 만든 뒤 연 단추가 사라지거나 숨으면 대화 제목으로 포커스를 보낸다', async () => {
  const element = (visible) => ({ getClientRects: () => (visible ? [1] : []) })
  const body = element(true)
  // after는 대화가 열린 뒤의 document.activeElement다
  for (const [name, after, moved] of [['단추가 사라짐', body, 1], ['좁은 화면에서 머리가 숨음', element(false), 1], ['머리 단추가 남음', element(true), 0]]) {
    let focused = 0
    const document = { body, activeElement: element(true) }
    const created = extract(CHAT, 'created', {
      showNew: ref(true), loadRooms: async () => {}, pick: async () => { document.activeElement = after },
      nextTick: async () => {}, document, roomTitle: ref({ focus: () => { focused++ } }),
    })
    await created({ id: 'r1' })
    assert.equal(focused, moved, name)
  }
  assert.match(read(CHAT), /<h2 ref="roomTitle" tabindex="-1">\{\{ activeRoom\.name \}\}<\/h2>/)
})

test('(4) 자세히 쓰기는 창을 열기 전에 입력 칸으로 포커스를 옮겨, 닫을 때 돌아올 자리를 남긴다', () => {
  // useOverlayFocus는 창이 열릴 때의 activeElement로 돌려주는데, 그때는 비운 입력 때문에 단추가 이미 없다
  const document = { activeElement: '자세히 쓰기' }
  let atOpen
  const openDetail = extract(CAPTURE, 'openDetail', {
    draft: ref(null), result: ref({ raw: ' 치과 ' }), kind: ref('메모'), text: ref('치과'), kindTouched: ref(true), full: ref(null), keptDraft: { discard() {} },
    openPostComposer: () => { atOpen = document.activeElement }, inputEl: ref({ focus: () => { document.activeElement = '입력 칸' } }),
  })
  openDetail()
  assert.equal(atOpen, '입력 칸')
  assert.match(read(CAPTURE), /<input id="quick-capture-input" ref="inputEl"/)
})

test('(5) 커뮤니티가 바뀐 뒤 늦게 온 앞 커뮤니티의 조회는 성공이든 실패든 버린다', async () => {
  const found = read('features/community/useCommunity.js').match(/let asks[^\n]*\n(?:[^\n]*\n)*?  async function load\(\) \{[\s\S]*?\n  \}|  async function load\(\) \{[\s\S]*?\n  \}/)
  assert.ok(found, 'load 함수')
  for (const settle of ['resolve', 'reject']) {
    const id = ref('A'), community = ref(null), status = ref('idle'), error = ref(''), held = {}
    const load = new Function('session', 'id', 'community', 'status', 'error', 'communityClient', 'communityErrorText', `${found[0]}\nreturn load`)(
      { userId: 'u' }, id, community, status, error,
      { get: (at) => new Promise((resolve, reject) => { held[at] = { resolve, reject } }) }, () => '오류')
    const first = load()
    id.value = 'B'
    const second = load()
    held.B.resolve({ id: 'B' }); await second
    held.A[settle](settle === 'resolve' ? { id: 'A' } : Object.assign(new Error('x'), { status: 404 })); await first
    assert.deepEqual([community.value?.id, status.value, error.value], ['B', 'ready', ''], settle)
  }
})

function kickWith({ confirm = async () => true, remove = async () => {} } = {}) {
  const state = { id: ref('A'), busy: ref(''), notice: ref(''), error: ref(''), sent: [], reloads: 0 }
  state.run = () => extract(MEMBERS, 'kick', {
    id: state.id, busy: state.busy, notice: state.notice, error: state.error, tr: (t) => t,
    tbConfirm: () => confirm(state), communityErrorText: () => '오류',
    communityClient: { removeMember: async (at, userId) => { state.sent.push([at, userId]); await remove(state) } },
    loadMembers: async () => { state.reloads++ }, load: async () => { state.reloads++ },
  })({ userId: 'u1', nickname: '민' })
  return state
}

test('(5) 확인 창이 떠 있는 동안 커뮤니티가 바뀌면 새 커뮤니티에 내보내기를 보내지 않는다', async () => {
  const state = kickWith({ confirm: async (s) => { s.id.value = 'B'; return true } })
  await state.run()
  assert.deepEqual(state.sent, [])
})

test('(5) 내보내는 중 커뮤니티가 바뀌면 늦은 결과·오류를 새 화면에 적지 않는다', async () => {
  for (const fails of [false, true]) {
    for (const moved of [true, false]) {
      const state = kickWith({ remove: async (s) => { if (moved) s.id.value = 'B'; if (fails) throw new Error('x') } })
      await state.run()
      assert.deepEqual(state.sent, [['A', 'u1']])
      assert.deepEqual([!!state.notice.value, !!state.error.value, state.busy.value], [!moved && !fails, !moved && fails, ''], `실패 ${fails} 이동 ${moved}`)
      assert.equal(state.reloads, !moved && !fails ? 2 : 0)
    }
  }
})

test('(5) 늦게 온 앞 커뮤니티의 회원 목록·오류는 새 커뮤니티 목록을 덮지 않는다', async () => {
  for (const fails of [false, true]) {
    const id = ref('A'), members = ref(['B의 회원']), listStatus = ref('ready'), error = ref('')
    const loadMembers = extract(MEMBERS, 'loadMembers', {
      id, members, listStatus, error, status: ref('ready'), isMember: ref(true), communityErrorText: () => '오류',
      communityClient: { members: async () => { id.value = 'B'; if (fails) throw new Error('x'); return ['A의 회원'] } },
    })
    await loadMembers()
    assert.deepEqual([members.value, listStatus.value, error.value], [['B의 회원'], 'ready', ''], `실패 ${fails}`)
  }
})

test('(8) 도움말·오류는 label 밖 둘째 줄이라 찾기 단추가 입력 칸에 맞고, 설명 연결은 남는다', () => {
  const src = read(FINDER)
  const label = src.match(/<label class="input-field">[\s\S]*?<\/label>/)[0]
  assert.doesNotMatch(label, /input-field-help/)
  assert.match(label, /:aria-describedby="helpId"/)
  assert.match(src, /<\/button>\s*<span :id="helpId" class="input-field-help" :data-state="error \? 'error' : undefined" role="status">[\s\S]*?<\/span>\s*<\/form>/)
  assert.match(src, /\.person-finder \{ display: flex; flex-wrap: wrap;[^}]*align-items: flex-end; \}/)
  assert.match(src, /\.person-finder \.input-field-help \{ flex-basis: 100%; \}/)
  // 창 본문 규칙(.tb-modal-body > form > * + *)의 위 여백이 남으면 도움말이 입력 칸에서 떨어진다
  assert.match(src, /\.person-finder > \* \{ margin-top: 0; \}/)
})
