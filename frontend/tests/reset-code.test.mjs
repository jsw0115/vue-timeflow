// 비밀번호 재설정 코드 받기: 설정의 구역과 창, 가입 직후, 홈 안내 띠, 보안 알림. 읽지 못한 상태를 '받지 않음'이라고 하지 않는지, 코드가 창 밖에 남지 않는지 검사한다(DEC-346).
// 한계: 가짜 DOM이라 배치·포커스 링·창의 포커스 가두기는 브라우저에서 확인한다.
import test, { after, afterEach, before, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compile, h, nextTick, onScopeDispose } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { drawn, load, startSsr, stopSsr } from './helpers/ssr.mjs'
import { EN } from '../src/features/i18n/dictionary.mjs'

const PATH = '/api/user/password-reset-code', READ = `GET ${PATH}`, ISSUE = `POST ${PATH}`, TWO = 'GET /api/user/2fa', SIGNUP = 'POST /api/auth/signup', LOGIN = 'POST /api/auth/login'
const PASSWORD = 'fake-password-1', VALUE = 'FAKE-CODE-ABCD-2345', APP = '123456', HINT = 'timeflow.resetCode.hint'
const WRONG_APP = '이미 쓴 코드예요. 앱의 숫자가 바뀌면 새 코드를 입력해 주세요.', LOCKED = '현재 비밀번호를 여러 번 틀려 재설정 코드 발급을 잠시 막았어요. 15분 뒤에 다시 시도해 주세요.'
const LOST = '코드를 받았는지 확인하지 못했어요. 예전 코드는 이미 쓸 수 없을 수 있으니 다시 받아 주세요.'
const UNSURE = '재설정 코드를 받았는지 확인하지 못했어요. 환경설정의 보안 · 계정에서 다시 받을 수 있어요.'
const BAND = '비밀번호를 잊을 때를 대비해 재설정 코드를 받아 두세요.'

let writes = [], disk, sent, answers, mine
const storage = (map) => ({ getItem: (key) => map().get(key) ?? null, setItem: (key, value) => { writes.push(`${key}=${value}`); map().set(key, String(value)) }, removeItem: (key) => { map().delete(key) } })
const reply = (status, data = null, message = null) => new Response(JSON.stringify({ success: status < 400, data, message }), { status })
const person = (userId, role = 'USER') => ({ userId, email: `${userId}@example.test`, nickname: '홍길동', role, accessToken: `access-${userId}`, refreshToken: `refresh-${userId}` })
globalThis.fetch = async (url, { method = 'GET', body } = {}) => {
  const call = `${method} ${url}`, given = body ? JSON.parse(body) : undefined
  sent.push({ call, given })
  const answer = answers[call]?.shift()
  if (answer) return answer()
  if (call === READ) return reply(200, { issued: mine.issued, changedAt: mine.changedAt })
  if (call === TWO) return reply(200, { enrolled: mine.app, required: mine.app, available: true, managedByAdmin: false, recoveryLeft: 9, locked: false })
  if (call === ISSUE) { if (given.currentPassword !== PASSWORD) return reply(400, null, '비밀번호가 맞지 않아요.'); Object.assign(mine, { issued: true, changedAt: '2026-12-29T03:00:00Z' }); return reply(200, { resetCode: VALUE }) }
  if (call === LOGIN) return reply(200, person('u1'))
  return reply(200, [])
}
const next = (call, ...list) => { answers[call] = list }
const calls = (call) => sent.filter((each) => each.call === call)

async function whole(file, components = {}) {
  const sfc = (await load(file)).default, source = readFileSync(new URL('../src/' + file, import.meta.url), 'utf8')
  const setup = (own, context) => { const { __isScriptSetup, ...state } = Object.getOwnPropertyDescriptors(sfc.setup(own, context)); return Object.defineProperties({}, state) }
  return { ...sfc, ssrRender: undefined, setup, render: compile(source.slice(source.indexOf('<template>') + 10, source.lastIndexOf('</template>'))), components }
}
/** 진짜 창처럼 닫힐 때 연 단추로 포커스를 돌려준다. */
function returnFocus() {
  const opener = document.activeElement
  onScopeDispose(() => { let top = opener; while (top?.up) top = top.up; if (top?.tag === 'root') opener.focus() })
}
const TbModal = { props: ['title', 'size'], emits: ['close'], setup: (props, { slots, emit }) => (returnFocus(), () => h('dialog', { title: props.title, onClose: () => emit('close') }, slots.default?.())) }
const TbIconButton = { props: ['label'], emits: ['click'], setup: (props, { emit }) => () => h('button', { onClick: () => emit('click') }, props.label) }
const inside = (el) => [el, ...el.kids.flatMap(inside)]
const textOf = (el) => inside(el).map((each) => each.text).join('')
const flush = async () => { for (let n = 0; n < 30; n++) await new Promise(setImmediate) }

let S, R, L, parts, views, router, confirmState
const SECTION = 'components/account/ResetCodeSection.vue', BANNER = 'components/account/ResetCodeBanner.vue', SIGNUP_VIEW = 'features/auth/views/SignupView.vue', ONBOARDING = 'views/auth/OnboardingView.vue'
async function open(file, url = '/') {
  router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:pathMatch(.*)*', component: { render: () => null } }] })
  await router.push(url)
  const view = await drawn(file, {}, parts, [router])
  views.push(view); await flush()
  return view
}
const box = (view) => view.find('dialog')[0]
const scope = (view) => box(view) ?? view.root
const nameOf = (el) => (el.hidden === '' || el.hidden === true ? '' : el.text + el.kids.map(nameOf).join(''))
const button = (view, label) => inside(scope(view)).find((el) => ['button', 'a'].includes(el.tag) && nameOf(el).trim() === label)
async function press(view, label) {
  const el = button(view, label); assert.ok(el, `단추가 없다: ${label}`)
  const event = { defaultPrevented: false, preventDefault() { this.defaultPrevented = true } }
  el.focus(); el.on.click?.(event)
  if (el.type === 'submit' && !event.defaultPrevented) { let form = el; while (form.tag !== 'form') form = form.up; form.on.submit(event) }
  await flush()
}
const inputs = (view) => inside(scope(view)).filter((el) => el.tag === 'input')
const byType = (view, type) => inputs(view).find((el) => el.type === type)
async function type(el, value) { el.value = value; el.on.input({ target: el }); await flush() }
async function tick(view) { const el = byType(view, 'checkbox'); el.checked = true; el.on.change({ target: el }); await flush() }
const alerts = (view) => inside(scope(view)).filter((el) => el.role === 'alert').map(textOf).join(' ')
const describes = (view, el) => (el['aria-describedby'] ?? '').split(' ').map((id) => inside(scope(view)).find((each) => each.id === id)).filter(Boolean).map(textOf).join(' ')
function signIn(userId = 'u1', role) { const { userId: id, ...rest } = person(userId, role); Object.assign(S.session, rest); S.session.userId = id }

before(async () => {
  globalThis.sessionStorage = storage(() => new Map())
  Object.defineProperty(globalThis, 'localStorage', { value: storage(() => disk), configurable: true, writable: true })
  disk = new Map()
  await startSsr()
  S = await load('features/auth/session.js'); R = await load('features/account/resetCode.mjs'); L = await load('store/locale.js')
  confirmState = (await load('design-system/components/tbConfirm.js')).confirmState
  const none = { render: () => null }, base = { AppIcon: none, BrandMark: none, LegalDocument: none, PersonaPicker: none, LocalPickNote: none, TbIconButton, TbModal }
  for (const name of ['TbButton', 'TbField', 'TbBadge', 'TbBanner', 'TbStateView']) base[name] = await whole(`design-system/components/${name}.vue`, { ...base })
  for (const file of ['features/auth/TwoFactorField', 'components/account/ResetCodeValue', 'components/account/ResetCodeDialog']) base[file.split('/').at(-1)] = await whole(`${file}.vue`, { ...base })
  parts = base
})
after(stopSsr)
beforeEach(() => {
  sent = []; answers = {}; writes = []; views = []; disk = new Map(); mine = { issued: false, changedAt: null, app: false }
  const body = {}
  globalThis.document = { body, activeElement: body, getElementById: () => null }
  globalThis.Document = class {}; globalThis.ShadowRoot = class {}
  Object.defineProperty(globalThis, 'navigator', { value: { clipboard: { writeText: async () => {} } }, configurable: true })
  signIn(); writes = []
})
afterEach(() => { for (const view of views) view.app.unmount(); confirmState.resolve?.(false); L.setBodyLocale('ko'); S.clearSession(); delete globalThis.document })
/** 코드가 저장소·주소·다른 요청에 없다. */
function nothingLeft() { assert.ok(![...writes, router.currentRoute.value.fullPath, ...sent.map((each) => JSON.stringify(each))].some((text) => text.includes(VALUE))) }

test('구역: 받지 않음과 받은 날을 보이고, 읽는 중이거나 읽지 못했으면 받지 않음이라고 하지 않는다', async () => {
  const none = await open(SECTION)
  assert.match(none.text(), /받지 않음/); assert.ok(button(none, '코드 받기'))
  none.app.unmount(); Object.assign(mine, { issued: true, changedAt: '2026-12-29T03:00:00Z' })
  const has = await open(SECTION)
  assert.match(has.text(), /받음 · 2026년 12월 29일/); assert.ok(button(has, '다시 받기'))
  has.app.unmount()
  let release; const held = new Promise((done) => { release = done })
  signIn('u2'); next(READ, async () => { await held; return reply(500) })
  const view = await open(SECTION)
  assert.doesNotMatch(view.text(), /받지 않음|받음/)
  release(); await flush()
  assert.doesNotMatch(view.text(), /받지 않음|받음/); assert.match(view.text(), /재설정 코드 상태를 불러오지 못했어요/)
  await press(view, '다시 시도')
  assert.match(view.text(), /받음/)
})

test('관리자 계정과 로그인하지 않은 사람에게는 구역과 띠가 없고 묻지도 않는다', async () => {
  for (const start of [() => signIn('boss', 'ADMIN'), () => S.clearSession()]) {
    S.clearSession(); start(); sent = []
    assert.equal((await open(SECTION)).text().trim(), ''); assert.equal((await open(BANNER)).text().trim(), '')
    assert.deepEqual(calls(READ), [])
  }
})

test('창에서 현재 비밀번호를 넣으면 코드를 한 번 보이고, 저장했다고 표시해야 완료할 수 있다. 닫으면 어디에도 남지 않는다', async () => {
  const view = await open(SECTION)
  await press(view, '코드 받기')
  const opener = button({ find: () => [], root: view.root }, '코드 받기')
  assert.deepEqual([box(view).title, byType(view, 'text'), byType(view, 'password').autocomplete], ['비밀번호 재설정 코드', undefined, 'current-password'])
  await type(byType(view, 'password'), ` ${PASSWORD} `); answers[ISSUE] = [() => reply(200, { resetCode: VALUE })]; mine.issued = true
  await press(view, '코드 받기')
  assert.deepEqual(calls(ISSUE).map((each) => each.given), [{ currentPassword: ` ${PASSWORD} ` }], '비밀번호의 공백을 자르지 않는다')
  const shown = textOf(box(view))
  for (const part of [VALUE, '이 코드는 다시 볼 수 없어요. 안전한 곳에 보관해 주세요.', '코드를 저장했어요']) assert.ok(shown.includes(part), part)
  assert.ok(inside(box(view)).includes(document.activeElement), '누른 단추가 사라지면 창 안의 안내가 포커스를 받는다')
  await press(view, '완료')
  assert.ok(box(view), '표시하기 전에는 완료할 수 없다')
  await press(view, '복사'); assert.match(textOf(box(view)), /복사했어요/)
  await tick(view); await press(view, '완료')
  assert.deepEqual([box(view), view.text().includes(VALUE), document.activeElement === opener], [undefined, false, true])
  assert.match(view.text(), /받음/)
  nothingLeft()
})

test('저장했다고 표시하지 않고 닫으면 묻고, 그대로 두면 코드가 남는다', async () => {
  const view = await open(SECTION)
  await press(view, '코드 받기'); await type(byType(view, 'password'), PASSWORD); await press(view, '코드 받기')
  for (const agreed of [false, true]) {
    box(view).on.close(); await flush()
    assert.equal(confirmState.opts?.title, '코드를 저장하지 않고 닫을까요?')
    confirmState.resolve(agreed); await flush()
    assert.equal(Boolean(box(view)), !agreed)
  }
})

test('거절은 칸마다 알린다: 비밀번호 틀림과 잠김은 비밀번호 칸, 코드는 코드 칸, 그 밖은 아래', async () => {
  mine.app = true
  const view = await open(SECTION)
  await press(view, '코드 받기'); await press(view, '코드 받기')
  assert.deepEqual([calls(ISSUE).length, byType(view, 'password')['aria-invalid'], byType(view, 'text')['aria-invalid'], document.activeElement === byType(view, 'password')], [0, 'true', 'true', true], '2단계 인증을 쓰면 코드도 있어야 보낸다')
  for (const [status, message] of [[400, '비밀번호가 맞지 않아요.'], [403, LOCKED]]) {
    next(ISSUE, () => reply(status, null, message)); await type(byType(view, 'password'), PASSWORD); await type(byType(view, 'text'), APP); await press(view, '코드 받기')
    assert.deepEqual([describes(view, byType(view, 'password')).includes(message), byType(view, 'text').value], [true, ''], message)
  }
  assert.deepEqual(calls(ISSUE)[0].given, { currentPassword: PASSWORD, code: APP })
  next(ISSUE, () => reply(400, null, WRONG_APP)); await type(byType(view, 'text'), APP); await press(view, '코드 받기')
  assert.deepEqual([describes(view, byType(view, 'text')).includes(WRONG_APP), document.activeElement === byType(view, 'text')], [true, true])
  next(ISSUE, () => reply(409, null, '관리자 계정은 재설정 코드를 쓰지 않아요.')); await type(byType(view, 'text'), APP); await press(view, '코드 받기')
  assert.match(alerts(view), /관리자 계정은 재설정 코드를 쓰지 않아요\./)
})

test('2단계 인증 상태를 읽지 못했어도 서버가 코드를 물으면 칸을 연다', async () => {
  next(TWO, () => reply(500)); next(ISSUE, () => reply(400, null, '인증 앱 코드를 입력해 주세요.'))
  const view = await open(SECTION)
  await press(view, '코드 받기'); await type(byType(view, 'password'), PASSWORD)
  assert.equal(byType(view, 'text'), undefined)
  await press(view, '코드 받기')
  assert.equal(document.activeElement, byType(view, 'text'))
})

test('답을 모르면 다시 받으라고 알리고, 보내는 동안에는 닫히지도 두 번 보내지도 않는다', async () => {
  for (const lost of [() => { throw new TypeError('Failed to fetch') }, () => reply(500)]) {
    const view = await open(SECTION)
    next(ISSUE, lost); await press(view, '코드 받기'); await type(byType(view, 'password'), PASSWORD); await press(view, '코드 받기')
    assert.ok(alerts(view).includes(LOST))
    view.app.unmount(); S.clearSession(); signIn()
  }
  const view = await open(SECTION); sent = []
  let release; const held = new Promise((done) => { release = done })
  next(ISSUE, async () => { await held; return reply(200, { resetCode: VALUE }) })
  await press(view, '코드 받기'); await type(byType(view, 'password'), PASSWORD); await press(view, '코드 받기'); await press(view, '확인하는 중')
  box(view).on.close(); await flush()
  assert.deepEqual([calls(ISSUE).length, Boolean(box(view))], [1, true])
  release(); await flush()
  assert.ok(textOf(box(view)).includes(VALUE))
})

test('답을 모르면 상태를 다시 읽어, 서버가 발급했으면 창을 닫은 뒤 받음으로 보인다', async () => {
  const issued = () => Object.assign(mine, { issued: true, changedAt: '2026-12-29T03:00:00Z' })
  for (const lost of [() => { issued(); throw new TypeError('Failed to fetch') }, () => { issued(); return reply(500) }, () => { issued(); return new Response('{"succ', { status: 200 }) }]) {
    const view = await open(SECTION)
    assert.match(view.text(), /받지 않음/)
    next(ISSUE, lost); await press(view, '코드 받기'); await type(byType(view, 'password'), PASSWORD); await press(view, '코드 받기')
    assert.ok(alerts(view).includes(LOST))
    box(view).on.close(); await flush()
    assert.match(view.text(), /받음 · 2026년 12월 29일/); assert.doesNotMatch(view.text(), /받지 않음/)
    view.app.unmount(); S.clearSession(); signIn(); mine.issued = false
  }
  const view = await open(SECTION); sent = []
  for (const status of [400, 503]) { next(ISSUE, () => reply(status, null, '거절')); await assert.rejects(R.issueResetCode({ currentPassword: PASSWORD })) }
  await flush()
  assert.deepEqual([calls(READ).length, /받지 않음/.test(view.text())], [0, true], '발급하지 않은 것이 확실하면 다시 읽지 않는다')
})

test('계정이 바뀌면 앞 계정의 상태를 바로 비우고, 늦게 온 답과 코드를 버린다', async () => {
  Object.assign(mine, { issued: true, changedAt: '2026-12-29T03:00:00Z' })
  await R.loadResetCode()
  assert.equal(R.resetCode.issued, true)
  let release; const held = new Promise((done) => { release = done })
  next(READ, async () => { await held; return reply(200, { issued: true, changedAt: null }) }); next(ISSUE, async () => { await held; return reply(200, { resetCode: VALUE }) })
  const reading = R.loadResetCode(), issuing = R.issueResetCode({ currentPassword: PASSWORD })
  signIn('u2')
  assert.deepEqual({ ...R.resetCode }, { status: 'idle', issued: false, changedAt: null })
  release(); await reading
  assert.deepEqual([await issuing, R.resetCode.status], [null, 'idle'])
})

test('홈 띠: 코드가 없는 사람에게만 보이고, 닫으면 그 계정에만 보이지 않다가 코드가 지워지면 다시 보인다', async () => {
  const view = await open(BANNER)
  assert.ok(view.text().includes(BAND)); assert.equal(button(view, '받으러 가기').href, '/settings/security')
  await press(view, '닫기')
  assert.ok(!view.text().includes(BAND))
  assert.deepEqual(JSON.parse(disk.get(HINT)), { u1: '' })
  const shown = async (userId, state) => { S.clearSession(); await nextTick(); Object.assign(mine, state); signIn(userId); await flush(); return view.text().includes(BAND) }
  assert.equal(await shown('u2', {}), true, '다른 계정에는 보인다')
  assert.equal(await shown('u1', {}), false)
  assert.equal(await shown('u1', { issued: true, changedAt: '2026-12-29T03:00:00Z' }), false)
  assert.equal(await shown('u1', { issued: false, changedAt: '2026-12-30T03:00:00Z' }), true, '코드를 써서 지워졌다')
  await press(view, '닫기')
  assert.deepEqual([JSON.parse(disk.get(HINT)), view.text().includes(BAND)], [{ u1: '2026-12-30T03:00:00Z' }, false])
})

test('읽지 못했으면 띠를 보이지 않고, 저장소가 망가져도 닫을 수 있다', async () => {
  next(READ, () => reply(500))
  assert.ok(!(await open(BANNER)).text().includes(BAND))
  disk = { get: () => '{깨짐', set() { throw new Error('quota') }, delete() {} }
  S.clearSession(); await nextTick(); signIn()
  const view = await open(BANNER)
  assert.ok(view.text().includes(BAND))
  await press(view, '닫기')
  assert.ok(!view.text().includes(BAND))
})

test('띠는 홈에서만, 다른 안내가 없을 때만 보인다', () => {
  const app = readFileSync(new URL('../src/App.vue', import.meta.url), 'utf8')
  const shown = app.match(/<ResetCodeBanner v-if="([^"]*)" \/>/)[1]
  for (const part of ["route.path === '/'", '!themeMigrationNotice', '!withdrawal.closesAt', "withdrawal.status !== 'loading'", '!contrastHintVisible']) assert.ok(shown.includes(part), part)
})

async function join(view) {
  const [nickname, email, password, confirm] = inputs(view)
  for (const [el, value] of [[nickname, '홍길동'], [email, 'u1@example.test'], [password, PASSWORD], [confirm, PASSWORD]]) await type(el, value)
  for (const el of inputs(view).filter((each) => each.type === 'checkbox')) { el.checked = true; el.on.change({ target: el }); await flush() }
  await press(view, '가입하기')
}
test('가입 직후 방금 넣은 비밀번호로 코드를 받아 보이고, 저장했어요나 나중에를 누르면 온보딩으로 간다', async () => {
  for (const go of ['저장했어요, 계속', '나중에']) {
    S.clearSession(); sent = []
    const view = await open(SIGNUP_VIEW, '/auth/signup')
    assert.ok(view.text().includes('받을 수 있는 이메일로 가입해 주세요. 받을 수 없는 주소면 비밀번호를 잊었을 때 재설정 코드로만 되찾아요.'))
    await join(view)
    assert.deepEqual([calls(SIGNUP).length, calls(ISSUE).map((each) => each.given)], [1, [{ currentPassword: PASSWORD }]])
    assert.ok(view.text().includes(VALUE)); assert.equal(router.currentRoute.value.path, '/auth/signup')
    assert.ok(inside(view.root).includes(document.activeElement))
    await press(view, go)
    assert.equal(router.currentRoute.value.fullPath, '/auth/onboarding')
    nothingLeft(); view.app.unmount(); views = []
  }
})

test('가입 직후 코드를 받지 못해도 온보딩으로 가고, 받았는지 모르면 그 화면에서 다시 받을 곳을 알린다', async () => {
  for (const [failed, told] of [[() => reply(500), true], [() => { throw new TypeError('Failed to fetch') }, true], [() => reply(503), false], [() => reply(400, null, '비밀번호가 맞지 않아요.'), false]]) {
    S.clearSession()
    const view = await open(SIGNUP_VIEW, '/auth/signup')
    next(ISSUE, failed); await join(view)
    const url = router.currentRoute.value.fullPath
    assert.deepEqual([url, S.session.userId], [told ? '/auth/onboarding?resetCode=unknown' : '/auth/onboarding', 'u1'])
    view.app.unmount()
    const landed = await open(ONBOARDING, url)
    assert.equal(landed.text().includes(UNSURE), told)
    nothingLeft(); landed.app.unmount(); views = []
  }
  const later = await open(ONBOARDING, '/auth/onboarding?resetCode=unknown')
  S.clearSession(); await flush()
  assert.ok(!later.text().includes(UNSURE), '로그아웃하면 거둔다')
})

test('알림의 제목은 종류가 보안인 것만 사전을 거친다', async () => {
  const { titleText } = await load('features/notifications/notificationClient.mjs'), title = '비밀번호가 바뀌었어요. 직접 한 일이 아니면 운영자에게 알려 주세요.'
  const t = (text) => EN[text] ?? text
  assert.equal(titleText({ kind: '보안', title }, t), EN[title])
  assert.equal(titleText({ kind: '할 일', title: '보안' }, t), '보안', '사용자가 쓴 제목은 옮기지 않는다')
  for (const file of ['views/home/NotificationsView.vue', 'components/SidePanel.vue']) assert.match(readFileSync(new URL('../src/' + file, import.meta.url), 'utf8'), /<b>\{\{ titleText\(n, tr\) \}\}/, file)
})

test('화면 문구와 서버가 만드는 보안 알림·거절 문구는 모두 사전에 있다', () => {
  const comment = /^\s*(\/\/|\/?\*|<!--).*$/gm
  for (const file of [SECTION, BANNER, 'components/account/ResetCodeDialog.vue', 'components/account/ResetCodeValue.vue', 'components/account/AccountProfile.vue', SIGNUP_VIEW, ONBOARDING]) {
    const source = readFileSync(new URL('../src/' + file, import.meta.url), 'utf8').replace(comment, '')
    assert.deepEqual([...source.matchAll(/'([^'\n]*[가-힣][^'\n]*)'/g)].map((m) => m[1]).filter((text) => !EN[text]), [], file)
  }
  const java = (name) => readFileSync(new URL(`../../backend/src/main/java/kr/timebar/diary/operations/${name}.java`, import.meta.url), 'utf8')
  const notices = [...[...java('PasswordRecoveryService').matchAll(/notice\(account\.getId\(\), "([^"]+)"/g)], ...[...java('AdminService').matchAll(/notify\(\w+, "보안", "([^"]+)"/g)]].map((m) => m[1])
  assert.equal(notices.length, 3)
  assert.ok(java('PasswordRecoveryService').includes('passwordMatches(account, password, "재설정 코드 발급")'))
  assert.deepEqual([...notices, LOCKED, '보안'].filter((text) => !EN[text]), [])
})
