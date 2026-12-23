// 캘린더 그룹의 팀 결과물(PR-26 ③): 권한별 행동, 편집 창 값, 확인 문구, 화면의 요청·재조회·오류 처리를 검사한다.
// 한계: 가짜 DOM이 없어 포커스 이동·가로 배치·창 닫기는 브라우저 확인으로 본다. 동작은 아무것도 그리지 않는 렌더러로 붙여 setupState를 부른다(tasks-list-detail 방식).
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { h, createSSRApp, createRenderer, nextTick, ssrContextKey } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { createRouter, createMemoryHistory } from 'vue-router'
import { startSsr, stopSsr, load } from './helpers/ssr.mjs'
import { teamResultActions, teamResultDeleteText, teamResultDraft, teamResultValues } from '../src/features/share/teamResults.mjs'
import { PORTFOLIO_KINDS } from '../src/features/career/portfolioItems.mjs'

const VIEW = 'components/share/TeamResults.vue'
const row = (extra = {}) => ({ id: 'r1', version: 2, title: '예약 시스템', kind: '문서', links: [], approved: false, copied: false, ...extra })

test('행동: 수정은 승인 전 멤버·승인 뒤 방장, 삭제·승인·취소는 방장, 가져오기는 안 가져온 사람', () => {
  const table = [
    ['owner', false, false, { edit: true, remove: true, approve: true, revoke: false, copy: true }],
    ['owner', true, false, { edit: true, remove: true, approve: false, revoke: true, copy: true }],
    ['editor', false, false, { edit: true, remove: false, approve: false, revoke: false, copy: true }],
    ['editor', true, false, { edit: false, remove: false, approve: false, revoke: false, copy: true }],
    ['viewer', false, true, { edit: true, remove: false, approve: false, revoke: false, copy: false }],
    ['viewer', true, true, { edit: false, remove: false, approve: false, revoke: false, copy: false }],
    ['owner', true, true, { edit: true, remove: true, approve: false, revoke: true, copy: false }],
  ]
  for (const [role, approved, copied, expected] of table) assert.deepEqual(teamResultActions(row({ approved, copied }), role), expected, `${role} approved=${approved} copied=${copied}`)
})

test('편집 창 값: 새로 만들면 첫 종류와 빈 칸, 링크 여러 줄은 배열, 서버가 받는 8개 필드만 보낸다', () => {
  assert.deepEqual(teamResultDraft(), { title: '', kind: PORTFOLIO_KINDS[0], linksText: '', body: '', problem: '', stack: '', process: '', outcome: '' })
  const draft = teamResultDraft(row({ body: '소개', links: ['https://a.test', 'https://b.test'], role: '서버에 없는 칸' }))
  assert.equal(draft.linksText, 'https://a.test\nhttps://b.test')
  draft.title = '  고친 제목  '
  draft.linksText = 'https://a.test\n\n https://c.test \nhttps://a.test'
  assert.deepEqual(teamResultValues(draft), { title: '고친 제목', kind: '문서', links: ['https://a.test', 'https://c.test'], body: '소개', problem: '', stack: '', process: '', outcome: '' })
})

test('삭제 확인 문구는 승인 여부로 다르다', () => {
  assert.equal(teamResultDeleteText(row({ approved: true })), '가져간 항목은 계속 공개돼요. 내리려면 먼저 승인을 취소해 주세요.')
  assert.equal(teamResultDeleteText(row()), '가져간 항목은 앞으로 공개할 수 없어요. 비공개 항목은 남아요.')
})

// ── 화면 ──
before(startSsr)
after(stopSsr)

const routes = () => createRouter({ history: createMemoryHistory(), routes: [{ path: '/share/groups/:id', component: { render: () => null } }, { path: '/:p(.*)*', component: { render: () => null } }] })
const settle = () => new Promise((resolve) => setImmediate(resolve))
const METHODS = ['createTeamResult', 'updateTeamResult', 'deleteTeamResult', 'approveTeamResult', 'revokeTeamResult', 'copyTeamResult']
const failure = (status, message) => Object.assign(new Error(message), { status })

/** 서버 클라이언트와 포트폴리오 저장소를 기록용으로 바꾼다. 시험이 끝나면 되돌린다. */
async function stub(t, { rows = [row()], overrides = {} } = {}) {
  const { shareClient } = await load('features/share/share.js')
  const { portfolioStore } = await load('store/career.js')
  const { confirmState } = await load('design-system/components/tbConfirm.js')
  const calls = []
  const originals = { client: { ...shareClient }, reload: portfolioStore.reload }
  t.after(() => { Object.assign(shareClient, originals.client); portfolioStore.reload = originals.reload; confirmState.resolve?.(false) })
  const record = (name, result) => async (...args) => { calls.push([name, ...args]); return typeof result === 'function' ? result(...args) : result }
  shareClient.teamResults = record('list', rows)
  for (const name of METHODS) shareClient[name] = record(name, overrides[name] ?? null)
  if (overrides.teamResults) shareClient.teamResults = record('list', overrides.teamResults)
  portfolioStore.reload = async () => { calls.push(['portfolio']) }
  return { calls, confirmState, shareClient, names: () => calls.map((c) => c[0]) }
}

/** 화면을 붙이고 첫 불러오기까지 기다린 뒤 setupState를 돌려준다. */
async function mounted(t, options = {}) {
  const stubs = await stub(t, options)
  const component = (await load(VIEW)).default
  const router = routes()
  await router.push('/share/groups/g1'); await router.isReady()
  const node = () => ({})
  const { createApp } = createRenderer({ insert() {}, remove() {}, createElement: node, createText: node, createComment: node, setText() {}, setElementText() {}, parentNode: () => null, nextSibling: () => null, patchProp() {}, querySelector: () => null })
  let vm
  const app = createApp({ render: () => h(component, { groupId: 'g1', role: options.role ?? 'owner' }) }).use(router)
  app.mixin({ created() { if (this.$.type === component) vm = this.$.setupState } })
  app.config.warnHandler = () => {} // SSR로 불러온 SFC에는 클라이언트 render가 없다는 경고뿐이다
  app.provide(ssrContextKey, {})
  app.mount({})
  t.after(() => app.unmount())
  await settle()
  stubs.calls.length = 0
  return { ...stubs, vm, router }
}

/** 한 상태를 만들어 문자열로 그린다. created에서 setupState를 바꾸면 그 값으로 그려진다. */
async function html(path, props, patch) {
  const component = (await load(path)).default
  const router = routes()
  await router.push('/share/groups/g1'); await router.isReady()
  const app = createSSRApp({ render: () => h(component, props) }).use(router)
  app.mixin({ created() { if (this.$.type === component) patch(this.$.setupState) } })
  const context = {}
  const out = await renderToString(app, context)
  return (out + (context.teleports?.body ?? '')).replace(/<!--[\s\S]*?-->/g, '')
}
const buttons = (out) => [...out.matchAll(/<button[^>]*>([\s\S]*?)<\/button>/g)].map((m) => m[1].replace(/<[^>]+>/g, '').trim()).filter(Boolean)

test('목록: 제목, 상태 글자(승인됨은 아이콘+글자), 종류·링크 수를 보이고 권한 없는 버튼은 없다', async (t) => {
  await stub(t)
  const rows = [row({ approved: true, links: ['https://a.test', 'https://b.test'] }), row({ id: 'r2', title: '해커톤', copied: true })]
  const member = await html(VIEW, { groupId: 'g1', role: 'editor' }, (vm) => { vm.rows = rows; vm.status = 'ready' })
  assert.match(member, /예약 시스템/)
  assert.match(member, /<svg[^>]*>[\s\S]*?<\/svg>\s*공개 승인됨/)
  assert.match(member, /승인 전/)
  assert.match(member, /링크 2개/)
  assert.deepEqual(buttons(member), ['팀 결과물 추가', '내 포트폴리오로 가져오기', '가져왔어요 · 내 포트폴리오에서 보기', '수정'])
  const owner = await html(VIEW, { groupId: 'g1', role: 'owner' }, (vm) => { vm.rows = rows; vm.status = 'ready' })
  assert.deepEqual(buttons(owner), ['팀 결과물 추가', '내 포트폴리오로 가져오기', '수정', '삭제', '승인 취소', '가져왔어요 · 내 포트폴리오에서 보기', '수정', '삭제', '공개 승인'])
  assert.match(owner, /class="button-secondary[^"]*team-result-add/)
  assert.doesNotMatch(owner, /class="[^"]*primary/)
})

test('불러오는 중·빈·오류 상태', async (t) => {
  await stub(t)
  const at = (patch) => html(VIEW, { groupId: 'g1', role: 'editor' }, patch)
  assert.match(await at((vm) => { vm.status = 'loading' }), /role="status"[^>]*>팀 결과물을 불러오는 중이에요/)
  assert.match(await at((vm) => { vm.rows = []; vm.status = 'ready' }), /class="empty-state"[^>]*>아직 팀 결과물이 없어요/)
  const failed = await at((vm) => { vm.status = 'error' })
  assert.match(failed, /팀 결과물을 불러오지 못했어요/)
  assert.ok(buttons(failed).includes('다시 시도'))
})

test('목록 403·404는 연결 안내 대신 권한·없음 안내이고, 500·연결 실패는 기존 안내와 다시 시도다', async (t) => {
  let error
  const { vm } = await mounted(t, { overrides: { teamResults: () => { throw error } } })
  for (const [thrown, expected] of [[failure(403, '권한 없음'), 'denied'], [failure(404, '없음'), 'denied'], [failure(500, '서버 오류'), 'error'], [new TypeError('Failed to fetch'), 'error']]) {
    error = thrown
    await vm.load()
    assert.equal(vm.status, expected, thrown.message)
  }
  const out = await html(VIEW, { groupId: 'g1', role: 'editor' }, (state) => { state.rows = [row()]; state.status = 'denied' })
  assert.match(out, /role="status"[^>]*><p[^>]*>팀 결과물을 볼 수 없어요\. 그룹에서 빠졌거나 그룹이 삭제됐을 수 있어요\./)
  assert.doesNotMatch(out, /연결을 확인|예약 시스템|다시 시도/)
  // 행이 사라진 뒤 포커스가 갈 자리라 추가 버튼은 남긴다
  assert.deepEqual(buttons(out), ['팀 결과물 추가'])
})

test('권한·없음 안내일 때 추가 버튼은 꺼진 것으로 알리고 눌러도 창을 열지 않는다. 포커스는 받을 수 있다(IMP-058 9)', async (t) => {
  const { vm } = await mounted(t, { role: 'editor' })
  const add = async (status) => (await html(VIEW, { groupId: 'g1', role: 'editor' }, (state) => { state.status = status })).match(/<button[^>]*team-result-add[^>]*>/)[0]
  const off = await add('denied')
  assert.match(off, /aria-disabled="true"/)
  assert.doesNotMatch(off, / disabled/) // 진짜 disabled는 포커스를 받지 못해 body로 떨어진다
  const out = await html(VIEW, { groupId: 'g1', role: 'editor' }, (state) => { state.status = 'denied' })
  assert.match(out, new RegExp(`<p id="${off.match(/aria-describedby="([^"]+)"/)[1]}"[^>]*>팀 결과물을 볼 수 없어요`))
  assert.doesNotMatch(await add('ready'), /aria-disabled|aria-describedby/)
  vm.status = 'denied'
  vm.openEditor()
  assert.equal(vm.editor, null)
  vm.status = 'ready'
  vm.openEditor()
  assert.ok(vm.editor)
})

test('제목 없이 저장하면 창 맨 아래 안내를 화면 안으로 데려온다. 다시 눌러도 같다', async (t) => {
  const { vm } = await mounted(t)
  const scrolled = []
  const doc = { body: {}, activeElement: null, querySelectorAll: () => [], querySelector: () => null, getElementById: (id) => ({ scrollIntoView: (options) => scrolled.push([id, options, vm.formError]) }) }
  globalThis.document = doc
  t.after(() => { delete globalThis.document })
  vm.openEditor()
  await vm.save()
  await vm.save()
  assert.equal(scrolled.length, 2)
  assert.deepEqual(scrolled[0].slice(1), [{ block: 'nearest' }, '제목을 입력해 주세요.'])
  assert.equal(scrolled[0][0], vm.errorId)
})

test('편집 창: md 크기 TbModal에 서버가 받는 칸만 있고, 잘못된 링크면 저장을 막는다', async (t) => {
  await stub(t)
  const out = await html(VIEW, { groupId: 'g1', role: 'editor' }, (vm) => { vm.openEditor(); vm.editor.draft.linksText = 'ftp://x' })
  assert.match(out, /class="tb-modal" data-size="md" role="dialog"/)
  for (const label of ['제목', '종류', '프로젝트 소개', '문제', '기술', '과정', '성과', '결과물 링크']) assert.match(out, new RegExp(`<label class="input-field"[^>]*>${label}`), label)
  assert.doesNotMatch(out, />내 역할|>개인 기여/)
  assert.match(out, /http 또는 https 주소만 넣을 수 있어요: ftp:\/\/x/)
  assert.match(out, /<button[^>]*type="submit"[^>]*aria-disabled="true"|<button[^>]*aria-disabled="true"[^>]*type="submit"/)
})

test('승인·승인 취소·삭제는 확인을 거치고, 취소하면 아무 요청도 하지 않는다', async (t) => {
  const { vm, calls, confirmState } = await mounted(t)
  const cases = [
    ['approve', row(), 'default', '가져간 항목의 내용은 확인하지 않아요. 이미 나간 사람이 가져간 항목도 공개할 수 있게 돼요.'],
    ['revoke', row({ approved: true }), 'default', '가져간 항목이 공개 링크에서 바로 빠져요. 각자의 비공개 항목은 남아요.'],
    ['remove', row({ approved: true }), 'destructive', '가져간 항목은 계속 공개돼요. 내리려면 먼저 승인을 취소해 주세요.'],
    ['remove', row(), 'destructive', '가져간 항목은 앞으로 공개할 수 없어요. 비공개 항목은 남아요.'],
  ]
  for (const [action, target, tone, description] of cases) {
    const running = vm[action](target); await nextTick()
    assert.equal(confirmState.open, true, action)
    assert.equal(confirmState.opts.tone ?? 'default', tone, action)
    assert.equal(confirmState.opts.description, description, action)
    assert.match(confirmState.opts.title, /까요\?$/, action)
    confirmState.resolve(false); await running
  }
  assert.deepEqual(calls, [])
})

test('승인·승인 취소·삭제·가져오기: 누른 행을 보내고 포트폴리오와 목록을 다시 불러온다', async (t) => {
  const { vm, calls, names, confirmState } = await mounted(t)
  for (const [action, method, confirms] of [['approve', 'approveTeamResult', true], ['revoke', 'revokeTeamResult', true], ['remove', 'deleteTeamResult', true], ['copy', 'copyTeamResult', false]]) {
    calls.length = 0
    const target = row({ version: 7 })
    const running = vm[action](target); await nextTick()
    if (confirms) confirmState.resolve(true)
    await running
    assert.deepEqual(names(), [method, 'portfolio', 'list'], action)
    assert.deepEqual(calls[0].slice(1), ['g1', target], action)
    assert.ok(vm.notice, action)
    assert.equal(vm.busy, '', action)
  }
})

test('행동 실패: 서버가 답한 409는 그 문구를 보이고 목록을 다시 불러온다. 연결 실패는 다시 부르지 않는다', async (t) => {
  let error = failure(409, '이미 내 포트폴리오에 있어요')
  const { vm, names, calls } = await mounted(t, { overrides: { copyTeamResult: () => { throw error } } })
  await vm.copy(row())
  assert.equal(vm.error, '이미 내 포트폴리오에 있어요')
  assert.equal(vm.notice, '')
  assert.deepEqual(names(), ['copyTeamResult', 'list'])
  calls.length = 0
  error = new TypeError('Failed to fetch')
  await vm.copy(row())
  assert.match(vm.error, /연결/)
  assert.deepEqual(names(), ['copyTeamResult'])
  assert.equal(vm.busy, '')
})

test('성공한 뒤 목록을 못 불러와도 성공 안내는 남고 다시 시도할 수 있다', async (t) => {
  let fail = false
  const { vm } = await mounted(t, { overrides: { teamResults: () => { if (fail) throw failure(500, '서버 오류'); return [row()] } } })
  fail = true
  await vm.copy(row())
  assert.ok(vm.notice)
  assert.equal(vm.error, '')
  assert.equal(vm.status, 'error')
})

test('추가: 제목이 비면 보내지 않고, 두 번 눌러도 한 번만 보낸 뒤 창을 닫고 다시 불러온다', async (t) => {
  const { vm, names, calls } = await mounted(t)
  vm.openEditor()
  await vm.save()
  assert.equal(vm.formError, '제목을 입력해 주세요.')
  assert.deepEqual(calls, [])
  vm.editor.draft.title = '새 결과'
  vm.editor.draft.linksText = 'ftp://x'
  await vm.save()
  assert.deepEqual(calls, [])
  vm.editor.draft.linksText = 'https://a.test'
  await Promise.all([vm.save(), vm.save()])
  assert.deepEqual(names(), ['createTeamResult', 'list'])
  assert.deepEqual(calls[0].slice(1), ['g1', { title: '새 결과', kind: PORTFOLIO_KINDS[0], links: ['https://a.test'], body: '', problem: '', stack: '', process: '', outcome: '' }])
  assert.equal(vm.editor, null)
  assert.ok(vm.notice)
})

test('수정 409: 창과 입력을 남기고 서버 문구를 보인 뒤 목록을 다시 불러온다. 옛 version으로 덮어쓰지 않는다', async (t) => {
  const { vm, names, calls } = await mounted(t, { overrides: { updateTeamResult: () => { throw failure(409, '다른 요청에서 변경되었습니다. 다시 조회해주세요.') }, teamResults: () => [row({ version: 9, title: '남이 고침' })] } })
  vm.openEditor(row())
  vm.editor.draft.title = '내가 고침'
  await vm.save()
  assert.deepEqual(names(), ['updateTeamResult', 'list'])
  assert.equal(calls[0][2].version, 2)
  assert.equal(vm.editor.draft.title, '내가 고침')
  assert.equal(vm.editor.base.version, 2)
  assert.equal(vm.formError, '다른 요청에서 변경되었습니다. 다시 조회해주세요.')
  assert.equal(vm.editor.stale, true)
  assert.equal(vm.editor.reopen, true)
  calls.length = 0
  await vm.save()
  assert.deepEqual(calls, [])
  vm.closeEditor()
  assert.equal(vm.editor, null)
})

test('수정 중 상태가 바뀜: 승인되면 방장만 고친다고, 지워지면 지워졌다고 알리고 저장을 막는다', async (t) => {
  let latest = [row()]
  let status = 403
  const { vm, names, calls } = await mounted(t, { role: 'editor', overrides: { teamResults: () => latest, updateTeamResult: () => { throw failure(status, '서버 문구') } } })
  const submit = async () => {
    vm.openEditor(row())
    vm.editor.draft.title = '내가 고침'
    calls.length = 0
    await vm.save()
    assert.deepEqual(names(), ['updateTeamResult', 'list'])
    assert.equal(vm.editor.stale, true)
    // 다시 열어도 고칠 수 없으므로 '다시 열면'이 아니라 복사해 두라고만 한다
    assert.equal(vm.editor.reopen, false)
    assert.equal(vm.editor.draft.title, '내가 고침')
  }
  latest = [row({ approved: true })]
  await submit()
  assert.equal(vm.formError, '그 사이 공개 승인이 돼서 방장만 고칠 수 있어요.')
  vm.closeEditor()
  latest = []
  status = 404
  await submit()
  assert.equal(vm.formError, '그 사이 지워진 팀 결과물이에요.')
})

test('추가·수정 저장 뒤 포커스: 버튼이 다시 켜진 다음에 연 버튼으로 돌아간다', async (t) => {
  const { vm } = await mounted(t)
  const focused = []
  // 비활성 버튼은 포커스를 받지 않는다(busy 동안 화면의 버튼이 꺼진다)
  const button = (name) => ({ focus: () => { if (!vm.busy) focused.push(name) } })
  const found = { '.team-result-add': button('add'), '.team-result-edit': button('edit'), '[data-result="r1"] .team-result-edit': button('edit r1') }
  const doc = { body: {}, activeElement: null, querySelectorAll: (selector) => (found[selector] ? [found[selector]] : []), querySelector: (selector) => found[selector] }
  globalThis.document = doc
  t.after(() => { delete globalThis.document })
  for (const [target, opener, expected] of [[null, '.team-result-add', 'add'], [row(), '.team-result-edit', 'edit r1']]) {
    focused.length = 0
    doc.activeElement = found[opener]
    vm.openEditor(target)
    vm.editor.draft.title = '저장할 제목'
    doc.activeElement = doc.body
    await vm.save()
    assert.deepEqual(focused, [expected])
  }
})

test('내 포트폴리오에서 보기는 포트폴리오 탭 주소로 간다', async (t) => {
  const { vm, router } = await mounted(t)
  await vm.openPortfolio()
  assert.equal(router.currentRoute.value.fullPath, '/work/career?tab=portfolio')
})

test('그룹 상세: 이번 주 그룹 일정 뒤에 팀 결과물이 있고, 그룹 삭제 확인에 함께 지워지는 것을 덧붙인다', async (t) => {
  const { confirmState, shareClient } = await stub(t)
  const { session } = await load('features/auth/session.js')
  const never = () => new Promise(() => {})
  Object.assign(shareClient, { group: never, members: never })
  const fetch = globalThis.fetch
  globalThis.fetch = async () => new Response(JSON.stringify({ success: true, data: [] }))
  t.after(() => { delete session.userId; globalThis.fetch = fetch })
  session.userId = 'u1'
  const ready = (vm) => { vm.group = { id: 'g1', title: '갓생 크루', role: 'owner', shareLevel: 'none', version: 1 }; vm.status = 'ready' }
  const out = await html('views/share/GroupDetailView.vue', {}, ready)
  const at = (text) => out.indexOf(text)
  assert.ok(at('이번 주 그룹 일정') < at('>팀 결과물</h3>') && at('>팀 결과물</h3>') < at('수락을 기다리는 초대'), '순서')
  let vm
  await html('views/share/GroupDetailView.vue', {}, (state) => { ready(state); vm = state })
  const running = vm.removeGroup(); await nextTick()
  assert.match(confirmState.opts.description, /올린 사람에게만 남아요\. 팀 결과물도 함께 지워져요\. 승인된 결과물에서 가져간 항목은 계속 공개되고, 승인 전 항목은 앞으로 공개할 수 없어요\. 내리려면 삭제하기 전에 승인을 취소해 주세요\.$/)
  confirmState.resolve(false); await running
})

test('내용 보기: 가져오지 않아도 멤버가 읽고 방장은 승인 전에 확인한다. 링크는 http·https만 건다', async (t) => {
  await stub(t)
  const rows = [row({ body: '소개 글', problem: '문제 글', links: ['https://a.test', 'javascript:alert(1)'] }), row({ id: 'r2', title: '빈 것' })]
  const out = await html(VIEW, { groupId: 'g1', role: 'viewer' }, (vm) => { vm.rows = rows; vm.status = 'ready' })
  assert.equal((out.match(/<details/g) ?? []).length, 1) // 적은 내용이 없는 결과물에는 없다
  assert.match(out, /<summary[^>]*>내용 보기<\/summary>/)
  assert.match(out, /프로젝트 소개[\s\S]*소개 글[\s\S]*문제[\s\S]*문제 글/)
  assert.match(out, /href="https:\/\/a\.test"/)
  assert.doesNotMatch(out, /href="javascript:/)
})
