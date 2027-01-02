// 선배 인증 화면(/mentors/me)·API 모듈·탈퇴 안내: 증빙 사전 확인, 보내는 칸, 상태별 화면, 취소, 프로필 저장과 충돌, 계정 전환을 검사한다.
// 한계: 실제 DOM이 아니라 가짜 렌더러라 포커스 이동·크기·테마는 브라우저에서 확인한다.
import test, { before, after, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { h } from 'vue'
import { startSsr, stopSsr, load, drawn, render } from './helpers/ssr.mjs'
import { EN } from '../src/features/i18n/dictionary.mjs'
import { documentLang } from '../src/features/i18n/translatedRoutes.mjs'
import { createMentorClient, evidenceProblem, JOB_GROUPS, YEARS_BANDS, TOPICS, EMPLOYMENTS, PROFILE_STATUSES } from '../src/features/mentor/mentorClient.mjs'

const VIEW = 'views/mentor/MentorMeView.vue', SECTION = 'components/account/WithdrawalSection.vue'
const MiB = 1024 * 1024
const file = (name = 'proof.pdf', size = 10) => Object.defineProperty(new File(['x'], name), 'size', { value: size })
const flush = async () => { for (let n = 0; n < 12; n++) await new Promise((done) => setImmediate(done)) }

test('증빙은 1~3개, 한 개 1바이트~5 MiB, 합계 10 MiB, PDF·PNG·JPG·WEBP만 보낸다', () => {
  assert.match(evidenceProblem([]), /1~3개/)
  assert.match(evidenceProblem(undefined), /1~3개/)
  assert.match(evidenceProblem([file(), file(), file(), file()]), /1~3개/)
  assert.match(evidenceProblem([file('a.pdf', 0)]), /5 MiB/)
  assert.match(evidenceProblem([file('a.pdf', 5 * MiB + 1)]), /5 MiB/)
  assert.match(evidenceProblem([file('a.pdf', 5 * MiB), file('b.png', 5 * MiB), file('c.jpg', 1)]), /합계 10 MiB/)
  for (const name of ['a.gif', 'pdf', 'a.pdf.exe']) assert.match(evidenceProblem([file(name)]), /PDF·PNG·JPG·WEBP/, name)
  assert.equal(evidenceProblem([file('a.PDF', 5 * MiB), file('b.jpeg', 5 * MiB)]), '')
  assert.equal(evidenceProblem([file('a.webp', 1), file('b.png'), file('c.jpg')]), '')
})

test('신청은 files를 파일마다 담은 FormData로 보내고, 파일에 문제가 있으면 요청하지 않는다', async () => {
  const calls = []
  const client = createMentorClient({ request: async (path, options) => { calls.push({ path, options }); return { state: 'pending' } } })
  const input = { company: '타임바', jobGroup: '개발', yearsBand: '4~6년', consent: true, files: [file('a.pdf'), file('b.png')] }
  await assert.rejects(client.apply({ ...input, files: [file('a.gif')] }), (error) => error.status === 400)
  assert.equal(calls.length, 0)
  await client.apply(input)
  assert.equal(calls[0].path, '/api/mentor/applications')
  assert.equal(calls[0].options.method, 'POST')
  const body = calls[0].options.body
  assert.ok(body instanceof FormData)
  assert.deepEqual([...body.keys()], ['files', 'files', 'company', 'jobGroup', 'yearsBand', 'consent'])
  assert.equal(body.get('consent'), 'true')
  assert.equal(body.get('yearsBand'), '4~6년')
})

test('프로필 저장은 서버가 받는 10칸만 보낸다(badge를 되돌려 보내면 400이다)', async () => {
  let sent
  const client = createMentorClient({ request: async (path, options) => { sent = { path, ...options } } })
  await client.saveProfile({ employment: '', jobSub: 'a', industry: '', companySize: '', intro: 'x', topics: [], showCompany: true, showEmployment: false, status: 'DRAFT', version: 0, badge: {} })
  assert.equal(sent.path, '/api/mentor/profile')
  assert.equal(sent.method, 'PUT')
  assert.deepEqual(Object.keys(JSON.parse(sent.body)), ['employment', 'jobSub', 'industry', 'companySize', 'intro', 'topics', 'showCompany', 'showEmployment', 'status', 'version'])
})

test('선택지와 확인 문구는 영어 사전에 있고, 알림 링크 /mentors/me는 화면으로 열린다', async () => {
  const words = [...JOB_GROUPS, ...YEARS_BANDS, ...TOPICS, ...EMPLOYMENTS, ...PROFILE_STATUSES.map((s) => s.label),
    evidenceProblem([]), evidenceProblem([file('a.gif')]), evidenceProblem([file('a.pdf', 0)]), evidenceProblem([file('a.pdf', 5 * MiB), file('b.pdf', 5 * MiB), file('c.pdf', 1)])]
  assert.deepEqual(words.filter((ko) => !(ko in EN)), [])
  assert.equal(documentLang('en', '/mentors/me'), 'en')
  const { router } = await load('router/index.js')
  const route = router.resolve('/mentors/me')
  assert.equal(route.name, '선배 인증')
  assert.ok(route.name in EN)
})

// ── 가짜 서버 ──
let me, profile, calls, intercept, apps, closesAt = null
const reply = (status, data, message = '') => ({ status, ok: status < 400, json: async () => ({ success: status < 400, data, message }) })
const badge = { company: '타임바', jobGroup: '개발', yearsBand: '4~6년', expiresAt: '2027-12-20T03:00:00Z' }
const blank = () => ({ employment: null, jobSub: null, industry: null, companySize: null, intro: null, topics: [], showCompany: false, showEmployment: false, status: 'DRAFT', version: 0, badge })
const view = (state, more = {}) => ({ state, ...(['verified', 'expired'].includes(state) ? { approval: badge } : {}), ...(state === 'pending' ? { pending: { createdAt: '2026-12-20T03:00:00Z' } } : {}), ...more })

before(async () => {
  await startSsr()
  globalThis.fetch = async (url, { method = 'GET', body } = {}) => {
    const { pathname } = new URL(String(url), 'http://test')
    if (pathname === '/api/user/profile') return reply(200, { nickname: '홍길동', timeZone: 'Asia/Seoul', extra: {} })
    if (pathname === '/api/user/withdrawal') return reply(200, { requestedAt: null, closesAt })
    if (!pathname.startsWith('/api/mentor/')) return reply(200, null)
    const call = `${method} ${pathname.slice('/api/mentor/'.length)}`
    calls.push({ call, body })
    const answered = await intercept?.(call)
    if (answered) return answered
    if (call === 'GET me') return reply(200, me)
    if (call === 'POST applications') { me = view('pending'); return reply(201, me) }
    if (call === 'DELETE applications/pending') { me = view('none'); return { status: 204, ok: true } }
    if (call === 'GET profile') return reply(200, profile)
    const sent = JSON.parse(body)
    if (sent.version !== profile.version) return reply(409, null, '다른 곳에서 먼저 바꿨어요.')
    profile = { ...sent, badge, version: sent.version + 1 }
    return reply(200, profile)
  }
})
after(stopSsr)
beforeEach(() => {
  me = view('none'); profile = blank(); calls = []; intercept = null; apps = []
  globalThis.document = { body: {}, activeElement: null }
  // v-model이 다시 그릴 때 보는 브라우저 전역
  globalThis.Document = globalThis.ShadowRoot = class {}
})
afterEach(async () => {
  close()
  await signIn(undefined)
})

async function signIn(userId) {
  const { session } = await load('features/auth/session.js')
  Object.assign(session, { accessToken: userId, email: userId && `${userId}@example.com` })
  session.userId = userId
}
function close() { for (const app of apps.splice(0)) app.unmount() }
const box = (tag, props, draw) => ({ props, setup: (p, { slots }) => () => h(tag, draw(p, slots)) })
const STUBS = {
  TbPageHeader: box('h1', ['title', 'description'], (p) => p.title),
  TbStateView: { props: ['state', 'title', 'action'], setup: (p) => () => h('div', { 'data-state': p.state }, [h('p', p.title), p.action?.onClick && h('button', { onClick: p.action.onClick }, p.action.label)]) },
  TbBadge: box('span', ['label', 'variant', 'tone'], (p) => p.label),
  TbField: box('div', ['label', 'help', 'error', 'required'], (p, slots) => [h('label', p.label), p.help ? h('p', p.help) : null, p.error ? h('p', p.error) : null, slots.default?.({ id: p.label })]),
  TbButton: { props: ['type', 'variant', 'loading', 'disabled', 'disabledReason', 'to', 'size'], setup: (p, { slots }) => () => h('button', { type: p.type ?? 'button', variant: p.variant, disabled: !!p.disabled }, slots.default?.()) },
}
async function open(userId = 'a', path = VIEW) {
  close()
  if (userId) await signIn(userId)
  const screen = await drawn(path, {}, STUBS)
  apps.push(screen.app)
  await flush()
  const buttons = () => screen.find('button')
  return {
    ...screen,
    vm: screen.app._instance.setupState,
    button: (label) => buttons().find((el) => [el, ...el.kids].map((kid) => kid.text).join('').trim() === label),
    fileInput: () => screen.inputs().find((el) => el.type === 'file'),
  }
}
const submit = async (screen, at = 0) => { screen.find('form')[at].on.submit({ preventDefault() {} }); await flush() }
const sent = (call) => calls.filter((c) => c.call === call)

test('로그인하지 않으면 요청 없이 로그인 안내를 보인다', async () => {
  const screen = await open(null)
  assert.match(screen.text(), /로그인하면 선배 인증을 신청할 수 있어요/)
  assert.equal(calls.length, 0)
})

test('일곱 상태의 문구를 보이고, 프로필 폼은 인증·만료일 때만 둔다', async () => {
  const cases = [
    ['none', /아직 선배 인증을 신청하지 않았어요/, true, false],
    ['pending', /신청을 심사하고 있어요/, false, false],
    ['rejected', /신청이 반려됐어요/, true, false],
    ['timedOut', /30일 동안 심사하지 못해 신청이 끝났어요/, true, false],
    ['verified', /2027년 12월 20일까지 유효해요/, false, true],
    ['expired', /인증이 만료됐어요/, false, true],
    ['revoked', /선배 자격이 해제됐어요/, true, false],
  ]
  for (const [state, phrase, form, member] of cases) {
    me = view(state, state === 'rejected' ? { rejectReason: '회사 이름이 증빙과 달라요' } : {})
    calls = []
    const screen = await open(`user-${state}`)
    assert.match(screen.text(), phrase, state)
    assert.equal(!!screen.fileInput(), form, `${state} 신청 폼`)
    assert.equal(sent('GET profile').length, member ? 1 : 0, `${state} 프로필 요청`)
    assert.equal(screen.text().includes('내 선배 프로필'), member, `${state} 프로필 폼`)
    if (state === 'rejected') assert.match(screen.text(), /회사 이름이 증빙과 달라요/)
    if (form) {
      assert.match(screen.text(), /주민등록번호와 급여는 가리고 올리세요/)
      assert.ok(screen.text().includes('증빙은 심사가 끝나면 지워요. 30일 안에 심사하지 못해도 지워요. 서버 백업에는 백업 보관 기간 동안 남을 수 있어요.'))
    }
  }
})

test('인증 상태에서 다시 낸 신청의 반려 사유와 대기 신청을 함께 보인다', async () => {
  me = view('verified', { rejectReason: '증빙이 흐려요' })
  let screen = await open('a')
  assert.match(screen.text(), /증빙이 흐려요/)
  assert.equal(screen.fileInput(), undefined)
  screen.button('다시 신청').on.click(); await flush()
  assert.ok(screen.fileInput())
  assert.equal(screen.button('인증 신청').variant, 'secondary', '주 행동은 프로필 저장 하나다')
  assert.equal(screen.button('프로필 저장').variant, 'primary')

  me = view('verified', { pending: { createdAt: '2026-12-20T03:00:00Z' } })
  screen = await open('b')
  assert.match(screen.text(), /새 신청을 심사하고 있어요/)
  assert.ok(screen.button('신청 취소'))
  assert.equal(screen.button('다시 신청'), undefined)
  assert.equal(screen.fileInput(), undefined)
})

test('동의 전에는 제출이 막히고, 파일에 문제가 있으면 보내지 않으며, 보내면 심사 중이 된다', async () => {
  const screen = await open()
  assert.equal(screen.button('인증 신청').disabled, true)
  Object.assign(screen.vm.form, { company: '타임바', jobGroup: '개발', yearsBand: '4~6년', files: [file()] })
  await submit(screen)
  assert.equal(sent('POST applications').length, 0, '동의 없이는 Enter로도 보내지 않는다')
  Object.assign(screen.vm.form, { consent: true, files: [file('a.gif')] })
  await flush()
  assert.equal(screen.button('인증 신청').disabled, false)
  await submit(screen)
  assert.equal(sent('POST applications').length, 0)
  assert.match(screen.text(), /PDF·PNG·JPG·WEBP 파일만 올릴 수 있어요/)
  screen.vm.form.files = [file()]
  await submit(screen)
  assert.equal(sent('POST applications').length, 1)
  assert.match(screen.text(), /신청을 심사하고 있어요/)
  assert.equal(screen.fileInput(), undefined)
  assert.equal(screen.vm.form.files.length, 0, '접수한 증빙을 화면에 남기지 않는다')
})

test('서버 거절은 문구를 보이고 입력을 남기며, 응답이 끊기면 다시 읽어 접수 여부를 확인한다', async () => {
  const screen = await open()
  const fill = () => Object.assign(screen.vm.form, { company: '타임바', jobGroup: '개발', yearsBand: '4~6년', files: [file()], consent: true })
  fill()
  intercept = (call) => call === 'POST applications' && reply(400, null, '회사 이름에는 보이지 않는 문자를 쓸 수 없어요.')
  await submit(screen)
  assert.match(screen.text(), /보이지 않는 문자/)
  assert.equal(screen.vm.form.company, '타임바')
  intercept = (call) => { if (call === 'POST applications') throw new TypeError('Failed to fetch') }
  await submit(screen)
  assert.match(screen.text(), /서버에 연결하지 못했어요/)
  assert.equal(sent('GET me').length, 2)
  // 서버는 받았는데 응답만 끊긴 경우
  intercept = (call) => { if (call === 'POST applications') { me = view('pending'); throw new TypeError('Failed to fetch') } }
  await submit(screen)
  assert.match(screen.text(), /신청을 심사하고 있어요/)
  assert.doesNotMatch(screen.text(), /서버에 연결하지 못했어요/)
})

test('취소는 확인을 거쳐 지우고 상태를 다시 읽는다', async () => {
  me = view('pending')
  const screen = await open()
  const { confirmState } = await load('design-system/components/tbConfirm.js')
  screen.button('신청 취소').on.click(); await flush()
  assert.equal(confirmState.opts.tone, 'destructive')
  confirmState.resolve(false); await flush()
  assert.equal(sent('DELETE applications/pending').length, 0)
  screen.button('신청 취소').on.click(); await flush()
  confirmState.resolve(true); await flush()
  assert.equal(sent('DELETE applications/pending').length, 1)
  assert.match(screen.text(), /아직 선배 인증을 신청하지 않았어요/)
})

test('취소는 됐는데 상태를 다시 읽지 못해도 심사 중이라고 하지 않는다', async () => {
  const pending = { createdAt: '2026-12-20T03:00:00Z' }
  const { confirmState } = await load('design-system/components/tbConfirm.js')
  for (const [state, phrase] of [['pending', /아직 선배 인증을 신청하지 않았어요/], ['verified', /까지 유효해요/]]) {
    me = view(state, state === 'verified' ? { pending } : {})
    intercept = null
    const screen = await open(`c-${state}`)
    intercept = (call) => call === 'GET me' && reply(500, null)
    screen.button('신청 취소').on.click(); await flush()
    confirmState.resolve(true); await flush()
    assert.doesNotMatch(screen.text(), /심사하고 있어요/, state)
    assert.equal(screen.button('신청 취소'), undefined, state)
    assert.match(screen.text(), phrase, state)
  }
})

test('프로필 저장이 403이면 상태와 프로필을 다시 읽어 배지와 폼을 맞추고 까닭을 보인다', async () => {
  const refuse = (message, change) => (call) => { if (call === 'PUT profile') { change(); return reply(403, null, message) } }
  const save = async (userId) => {
    me = view('verified'); profile = blank(); intercept = null
    const screen = await open(userId)
    screen.vm.draft.intro = '내가 쓰던 글'
    return screen
  }

  let screen = await save('f-hidden')
  intercept = refuse('관리자가 숨긴 프로필은 바꿀 수 없어요.', () => { profile = { ...blank(), status: 'HIDDEN', version: 1 } })
  await submit(screen)
  assert.equal(screen.vm.draft.status, 'HIDDEN')
  assert.equal(screen.button('프로필 저장'), undefined)

  // 만료: 쓰던 글은 남기고 배지만 거둔다
  screen = await save('f-expired')
  Object.assign(screen.vm.draft, { status: 'PUBLIC', topics: ['면접'] })
  intercept = refuse('선배 인증이 유효할 때만 프로필을 공개할 수 있어요.', () => { me = view('expired') })
  await submit(screen)
  assert.match(screen.text(), /유효할 때만 프로필을 공개할 수 있어요/)
  assert.match(screen.text(), /인증이 만료됐어요/)
  assert.doesNotMatch(screen.text(), /인증 선배/)
  assert.equal(screen.vm.draft.intro, '내가 쓰던 글')
  assert.equal(screen.button('프로필 저장').disabled, true)

  // 해제: 프로필 폼이 사라지므로 까닭은 상태 영역에 남는다
  screen = await save('f-revoked')
  intercept = refuse('선배 인증이 유효할 때만 프로필을 공개할 수 있어요.', () => { me = view('revoked') })
  await submit(screen)
  assert.match(screen.text(), /선배 자격이 해제됐어요/)
  assert.match(screen.text(), /유효할 때만 프로필을 공개할 수 있어요/)
  assert.doesNotMatch(screen.text(), /내 선배 프로필/)
  assert.equal(screen.vm.draft, null, '보이지 않는 입력 때문에 이탈 확인을 띄우지 않는다')
})

const textOf = (el) => [el, ...el.kids].map((kid) => (kid === el ? kid.text : textOf(kid))).join('')
const focused = () => textOf(document.activeElement)

test('신청이 거절되면 제출 단추가 있는 폼 안에 까닭을 보이고, 409면 폼을 비우고 상태 영역에 남긴다', async () => {
  const screen = await open()
  const fill = () => Object.assign(screen.vm.form, { company: '타임바', jobGroup: '개발', yearsBand: '4~6년', files: [file()], consent: true })
  fill()
  intercept = (call) => call === 'POST applications' && reply(403, null, '탈퇴를 신청한 계정은 선배 인증을 바꿀 수 없어요.')
  await submit(screen)
  assert.match(textOf(screen.find('form')[0]), /탈퇴를 신청한 계정/)
  assert.equal(screen.text().split('탈퇴를 신청한 계정').length, 2, '한 곳에만 보인다')
  // 다른 기기에서 먼저 신청했다
  intercept = (call) => { if (call === 'POST applications') { me = view('pending'); return reply(409, null, '심사 중인 신청이 있어요. 바꾸려면 먼저 취소해 주세요.') } }
  await submit(screen)
  assert.match(screen.text(), /심사 중인 신청이 있어요/)
  assert.equal(screen.fileInput(), undefined)
  assert.equal(screen.vm.form.files.length, 0, '보이지 않는 입력을 남기지 않는다')
  assert.equal(screen.vm.form.company, '')
})

test('취소 응답이 끊겨도 다시 읽어 취소됐으면 실패라고 하지 않는다', async () => {
  me = view('pending')
  const screen = await open()
  const { confirmState } = await load('design-system/components/tbConfirm.js')
  intercept = (call) => { if (call === 'DELETE applications/pending') throw new TypeError('Failed to fetch') }
  screen.button('신청 취소').on.click(); await flush()
  confirmState.resolve(true); await flush()
  assert.match(screen.text(), /서버에 연결하지 못했어요/, '신청이 남아 있으면 알린다')
  intercept = (call) => { if (call === 'DELETE applications/pending') { me = view('none'); throw new TypeError('Failed to fetch') } }
  screen.button('신청 취소').on.click(); await flush()
  confirmState.resolve(true); await flush()
  assert.match(screen.text(), /아직 선배 인증을 신청하지 않았어요/)
  assert.doesNotMatch(screen.text(), /서버에 연결하지 못했어요/)
})

test('누른 단추가 사라지는 곳은 포커스를 다음 제목이나 상태 문구로 옮긴다', async () => {
  me = view('verified')
  const screen = await open()
  screen.button('다시 신청').on.click(); await flush()
  assert.equal(focused(), '인증 신청')
  screen.button('닫기').on.click(); await flush()
  assert.match(focused(), /까지 유효해요/)
  screen.vm.draft.intro = '내 글'
  profile = { ...profile, version: 4 }
  await submit(screen)
  screen.button('최신 내용 불러오기').on.click(); await flush()
  assert.equal(focused(), '내 선배 프로필')
})

test('불러오기 실패는 오류 상태이고 다시 시도하면 읽는다', async () => {
  intercept = () => reply(500, null)
  const screen = await open()
  assert.match(screen.text(), /선배 인증 상태를 불러오지 못했어요/)
  intercept = null
  screen.button('다시 시도').on.click(); await flush()
  assert.match(screen.text(), /아직 선배 인증을 신청하지 않았어요/)
})

test('프로필은 version과 함께 저장하고, 409면 입력을 남긴 채 알린 뒤 눌러서 다시 불러온다', async () => {
  me = view('verified')
  const screen = await open()
  screen.vm.draft.intro = '첫 줄\n\t둘째 줄'
  await submit(screen)
  assert.equal(JSON.parse(sent('PUT profile')[0].body).version, 0)
  assert.match(screen.text(), /프로필을 저장했어요/)
  assert.equal(screen.vm.draft.version, 1)
  profile = { ...profile, intro: '다른 기기에서 쓴 글', version: 5 }
  screen.vm.draft.intro = '내가 쓰던 글'
  await submit(screen)
  assert.match(screen.text(), /다른 곳에서 프로필이 바뀌어 저장하지 않았어요/)
  assert.equal(screen.vm.draft.intro, '내가 쓰던 글')
  assert.equal(screen.button('프로필 저장').disabled, true)
  screen.button('최신 내용 불러오기').on.click(); await flush()
  assert.equal(screen.vm.draft.intro, '다른 기기에서 쓴 글')
  assert.equal(screen.vm.draft.version, 5)
  assert.doesNotMatch(screen.text(), /저장하지 않았어요/)
})

test('공개로 저장하려면 소개와 답변 주제가 필요하다고 저장 전에 알리고 보내지 않는다', async () => {
  me = view('verified')
  const screen = await open()
  assert.match(screen.text(), /공개하려면 소개와 답변 주제 1개 이상이 필요해요/, '공개를 고르기 전에도 보인다')
  screen.vm.draft.status = 'PUBLIC'
  await flush()
  for (const [fields, missing] of [[{ intro: ' ', topics: [] }, '소개·답변 주제'], [{ intro: '', topics: ['면접'] }, '소개'], [{ intro: '소개', topics: [] }, '답변 주제']]) {
    Object.assign(screen.vm.draft, fields)
    await flush()
    assert.match(screen.text(), new RegExp(`프로필을 공개하려면 ${missing}가 필요해요`))
    assert.equal(screen.button('프로필 저장').disabled, true, missing)
    await submit(screen)
    assert.equal(sent('PUT profile').length, 0, missing)
    assert.ok(EN[`프로필을 공개하려면 ${missing}가 필요해요.`], missing)
  }
  screen.vm.draft.topics = ['면접']
  await submit(screen)
  assert.equal(sent('PUT profile').length, 1)
  // 작성 중·쉬는 중은 비어 있어도 저장한다
  Object.assign(screen.vm.draft, { status: 'RESTING', intro: '', topics: [] })
  await submit(screen)
  assert.equal(sent('PUT profile').length, 2)
})

test('만료된 인증은 공개로 저장할 수 없고, 숨긴 프로필은 저장 단추가 없다', async () => {
  me = view('expired')
  profile = { ...blank(), status: 'PUBLIC', version: 2 }
  let screen = await open('a')
  assert.match(screen.text(), /인증이 만료돼 공개로 저장할 수 없어요/)
  assert.equal(screen.vm.draft.status, 'PUBLIC', '저장값을 몰래 바꾸지 않는다')
  assert.equal(screen.button('프로필 저장').disabled, true)
  await submit(screen)
  assert.equal(sent('PUT profile').length, 0)
  screen.vm.draft.status = 'RESTING'
  await submit(screen)
  assert.equal(sent('PUT profile').length, 1)

  profile = { ...blank(), status: 'HIDDEN', version: 3 }
  screen = await open('b')
  assert.match(screen.text(), /관리자가 숨긴 프로필은 바꿀 수 없어요/)
  assert.doesNotMatch(screen.text(), /공개하려면/)
  assert.equal(screen.button('프로필 저장'), undefined)
})

test('계정이 바뀌면 쓰던 신청 내용을 비우고 앞 계정의 늦은 응답을 버린다', async () => {
  const screen = await open('a')
  Object.assign(screen.vm.form, { company: '앞 계정 회사', files: [file()], consent: true })
  let release
  intercept = (call) => call === 'GET me' && new Promise((done) => { release = () => done(reply(200, view('verified'))) })
  await signIn('b'); await flush()
  assert.equal(screen.vm.form.company, '')
  assert.equal(screen.vm.form.files.length, 0)
  const late = release
  intercept = null
  await signIn('c'); await flush()
  late(); await flush()
  assert.match(screen.text(), /아직 선배 인증을 신청하지 않았어요/)
})

test('탈퇴 화면은 인증 중인 사람에게는 자격이 돌아온다고, 심사 중인 사람에게는 신청이 돌아오지 않는다고 따로 알린다', async () => {
  const verified = '탈퇴를 취소하면 선배 자격도 돌아와요.'
  const pending = '심사 중인 선배 신청은 취소되고 증빙은 지워져요. 탈퇴를 취소해도 신청은 돌아오지 않아요.'
  const waiting = { pending: { createdAt: '2026-12-20T03:00:00Z' } }
  for (const [name, mine, shownVerified, shownPending] of [
    ['verified', view('verified'), true, false], ['pending', view('pending'), false, true],
    ['both', { ...view('verified'), ...waiting }, true, true], ['expired+pending', { ...view('expired'), ...waiting }, false, true],
    ['none', view('none'), false, false], ['expired', view('expired'), false, false], ['revoked', view('revoked'), false, false],
  ]) {
    me = mine
    const screen = await open(`w-${name}`, SECTION)
    assert.equal(screen.text().includes(verified), shownVerified, `${name}: 자격`)
    assert.equal(screen.text().includes(pending), shownPending, `${name}: 신청`)
  }
  assert.ok(verified in EN && pending in EN)
})

test('탈퇴 화면과 계정 삭제 안내는 누구에게나 유예 중과 삭제 때의 선배 글 처리를 알린다', async () => {
  const wait = '선배 메뉴에서는 유예 동안 내 선배 프로필과 팁이 다른 사람에게 바로 안 보이고, 이름을 밝힌 질문·답변·댓글은 이름 대신 (이용하지 않는 계정)으로 보여요. 새 팁과 답변은 쓸 수 없고, 탈퇴를 취소하면 돌아와요.'
  const gone = '자료를 지울 때 선배 프로필과 선배 메뉴에 쓴 글·답변·댓글도 지워요. 다른 사람의 답변이 달린 내 질문은 내용과 작성자를 비운 자리만 남아 답변이 계속 보여요. 내 팁과 답변 없는 질문에 다른 사람이 단 댓글도 함께 지워요.'
  me = view('none')
  const screen = await open('w-facts', SECTION)
  assert.ok(screen.text().includes(wait) && screen.text().includes(gone))
  const page = await render('views/legal/DeleteAccountView.vue', {}, '/legal/delete-account')
  assert.ok(page.includes(wait) && page.includes(gone))
  assert.ok(wait in EN && gone in EN)
})

test('새 파일은 한국어 설명으로 시작하고 임의 색·px·신호색·브라우저 저장을 쓰지 않는다', () => {
  for (const name of [VIEW, 'features/mentor/mentorClient.mjs']) {
    const source = readFileSync(new URL('../src/' + name, import.meta.url), 'utf8')
    assert.match(source.replace(/^<script setup>\s*/, ''), /^\/\/ .*[가-힣]/, name)
    assert.doesNotMatch(source, /\s:?style="|#[0-9a-f]{3,8}\b|c-signal|localStorage|sessionStorage|console\./i, name)
  }
})

test('탈퇴 유예 중에는 다시 신청이 막힌 상태로 보이고, 이유가 단추의 설명으로 이어진다', async (t) => {
  closesAt = '2027-03-01T00:00:00Z'
  t.after(() => { closesAt = null })
  me = view('verified')
  const screen = await open('leaving')
  const button = screen.button('다시 신청')
  assert.equal(button.disabled, true)
  const reason = screen.find('p').find((el) => el.id === button['aria-describedby'])
  assert.equal([reason, ...reason.kids].map((el) => el.text).join('').trim(), '탈퇴를 신청한 계정은 선배 인증을 바꿀 수 없어요.')
  closesAt = null
  const back = await open('staying')
  assert.equal(back.button('다시 신청').disabled, false)
  assert.ok(!back.text().includes('탈퇴를 신청한 계정은'))
})
