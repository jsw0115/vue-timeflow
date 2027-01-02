// 보안 화면의 2단계 인증(DEC-270): 상태별 표시, 켜기·앱 바꾸기·복구 코드·끄기의 요청과 오류 자리, 답을 모르거나 늦을 때, 비밀 값이 창 밖에 남지 않는지 검사한다.
// 한계: 가짜 DOM이라 배치·포커스 링·실제 창의 포커스 가두기는 브라우저에서 확인한다. 코드 확인과 횟수 제한은 서버의 UserTwoFactorHttpTest가 맡는다.
import test, { after, afterEach, before, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compile, h, onScopeDispose } from 'vue'
import { drawn, load, startSsr, stopSsr } from './helpers/ssr.mjs'

const SECTION = 'components/account/TwoFactorSection.vue', PAGE = 'views/settings/SettingsSecurityView.vue'
const PASSWORD = 'password-now-1', APP = '123456', NEW_APP = '654321', RECOVERY = 'abcdefghjkmn'
const KEY = 'FAKESETUPKEYFAKESETUPKEY', CODES = Array.from({ length: 10 }, (_, n) => `recovery${n}code`)
const STATUS = 'GET /api/user/2fa', SETUP = 'POST /api/user/2fa/setup', CONFIRM = 'POST /api/user/2fa/confirm', RENEW = 'POST /api/user/2fa/recovery-codes', OFF = 'POST /api/user/2fa/disable', LIST = 'GET /api/user/sessions'
const WRONG_PASSWORD = '비밀번호가 맞지 않아요.', WRONG_CODE = '코드가 맞지 않아요. 앱에 보이는 코드를 다시 입력해 주세요. 계속 맞지 않으면 휴대폰의 시각이 자동으로 맞춰져 있는지 확인해 주세요.'
const WRONG_RECOVERY = '복구 코드가 맞지 않아요. 이미 쓴 코드인지 확인해 주세요.'
const flush = async () => { for (let n = 0; n < 40; n++) await new Promise((done) => setImmediate(done)) }
const reply = (status, data = null, message = null) => ({ ok: status < 400, status, json: async () => ({ success: status < 400, data, message }) })

// ── 가짜 서버: 계정 하나의 2단계 인증과 살아 있는 토큰. answers에 함수를 넣으면 그 요청만 그 결과로 답한다 ──
let me, live, sent, answers, views, auth, T, confirmState, parts, pageParts, count = 0
const issue = () => { live = `access/${++count}`; return { accessToken: live, refreshToken: `refresh/${count}` } }
const proof = ({ code, recoveryCode }) => (recoveryCode ? (recoveryCode === RECOVERY ? null : WRONG_RECOVERY) : code === APP ? null : WRONG_CODE)
globalThis.fetch = async (url, { method = 'GET', body, headers } = {}) => {
  const { pathname } = new URL(String(url), 'http://test'), call = `${method} ${pathname}`, given = body ? JSON.parse(body) : undefined
  if (pathname === '/api/auth/refresh') return reply(401, null, '로그인이 끝났어요.')
  if (!pathname.startsWith('/api/user/2fa') && call !== LIST) return reply(200)
  sent.push(given ? { call, given } : { call })
  if (answers[call]) return answers[call](given)
  if (headers.Authorization !== `Bearer ${live}`) return reply(401)
  if (call === STATUS) return reply(200, { enrolled: me.enrolled, required: me.enrolled, available: me.available, managedByAdmin: me.admin, recoveryLeft: me.left, locked: me.locked })
  if (call === LIST) return reply(200, [{ id: 'now', client: 'CHROME', platform: 'MACOS', signedInAt: null, lastSeenAt: null, current: true }])
  if (call === CONFIRM) {
    if (given.code !== NEW_APP) return reply(400, null, WRONG_CODE)
    Object.assign(me, { enrolled: true, left: 10 })
    return reply(200, { ...issue(), recoveryCodes: CODES })
  }
  if (given.currentPassword !== PASSWORD) return reply(400, null, WRONG_PASSWORD)
  const wrong = me.enrolled && proof(given)
  if (wrong) return reply(400, null, wrong)
  if (call === SETUP) return reply(200, { key: KEY, otpauthUri: `otpauth://totp/test?secret=${KEY}` })
  if (call === RENEW) { me.left = 10; return reply(200, { recoveryCodes: CODES }) }
  Object.assign(me, { enrolled: false, left: 0 })
  return reply(200, issue())
}
/** 그 요청의 답을 붙잡는다. 돌려준 함수를 부르면 서버가 그때 처리하거나 넣은 답을 준다. */
function hold(call) { let open; answers[call] = () => new Promise((done) => { open = done }); return async (response) => { delete answers[call]; open(response); await flush() } }
const calls = (call) => sent.filter((each) => each.call === call)

async function whole(file, components = {}) {
  const sfc = (await load(file)).default, source = readFileSync(new URL('../src/' + file, import.meta.url), 'utf8')
  const setup = (own, context) => Object.defineProperties({}, (({ __isScriptSetup, ...state }) => state)(Object.getOwnPropertyDescriptors(sfc.setup(own, context))))
  return { ...sfc, ssrRender: undefined, setup, render: compile(source.slice(source.indexOf('<template>') + 10, source.lastIndexOf('</template>'))), components }
}
/** 진짜 창처럼 닫힐 때 연 단추로 포커스를 돌려준다. 사라진 단추는 포커스를 받지 못한다. */
function returnFocus() {
  const opener = document.activeElement
  onScopeDispose(() => { let top = opener; while (top?.up) top = top.up; if (top?.tag === 'root') opener.focus() })
}
const TbModal = { props: ['title', 'size'], emits: ['close'], setup: (props, { slots, emit }) => (returnFocus(), () => h('dialog', { title: props.title, onClose: () => emit('close') }, slots.default?.())) }
before(async () => {
  await startSsr()
  auth = await load('features/auth/session.js'); T = await load('features/account/accountTwoFactor.mjs')
  confirmState = (await load('design-system/components/tbConfirm.js')).confirmState
  const none = () => null, base = { AppIcon: none, TbIconButton: none, RouterLink: none, TbModal }
  for (const name of ['TbButton', 'TbField', 'TbBadge', 'TbBanner', 'TbStateView']) base[name] = await whole(`design-system/components/${name}.vue`, { ...base })
  for (const file of ['features/auth/TwoFactorField', 'features/auth/TwoFactorQr', 'features/auth/TwoFactorSetup', 'components/account/TwoFactorDialog']) base[file.split('/').at(-1)] = await whole(`${file}.vue`, { ...base })
  parts = base
  const blank = { render: () => null }
  pageParts = { ...base, TwoFactorSection: await whole(SECTION, { ...base }), LoginSessionList: blank, SignOutSection: blank, WithdrawalSection: blank }
})
after(stopSsr)
const original = globalThis.document
function signIn(userId = 'a') { auth.clearSession(); Object.assign(auth.session, { ...issue(), email: `${userId}@example.com` }); auth.session.userId = userId }
beforeEach(() => {
  me = { enrolled: false, available: true, admin: false, left: 0, locked: false }; sent = []; answers = {}; views = []
  const body = {}
  globalThis.document = { body, activeElement: body }
  signIn()
})
afterEach(() => { for (const view of views) view.app.unmount(); confirmState.resolve?.(false); auth.clearSession(); globalThis.document = original })

const all = (el) => [el, ...el.kids.flatMap(all)]
const words = (el) => all(el).map((each) => each.text).join('')
async function open(state = {}) { Object.assign(me, state); const view = await drawn(SECTION, {}, parts); views.push(view); await flush(); return view }
const dialog = (view) => view.find('dialog')[0]
const scope = (view) => dialog(view) ?? view.root
const button = (view, label) => all(scope(view)).find((el) => el.tag === 'button' && words(el).includes(label))
async function press(view, label) {
  const el = button(view, label)
  assert.ok(el, `단추가 없다: ${label}`)
  const event = { defaultPrevented: false, preventDefault() { this.defaultPrevented = true } }
  el.focus(); el.on.click?.(event)
  if (el.type === 'submit' && !event.defaultPrevented) { let form = el; while (form.tag !== 'form') form = form.up; form.on.submit(event) }
  await flush()
}
const inputs = (view) => all(scope(view)).filter((el) => el.tag === 'input')
async function type(el, value) { el.value = value; el.on.input({ target: el }); await flush() }
/** 칸 아래의 오류. 오류가 없으면 빈 글자다. */
const errorOf = (view, at) => { let field = inputs(view)[at]; while (field.class !== 'tb-field') field = field.up; return all(field).filter((el) => el.class === 'tb-field-error').map(words).join('') }
async function check(view) { const el = inputs(view).find((each) => each.type === 'checkbox'); el.checked = true; el.on.change({ target: el }); await flush() }
/** 창을 열고 비밀번호와 코드를 넣어 보낸다. */
async function confirmStep(view, opener, submit, code, password = PASSWORD) {
  await press(view, opener)
  await type(inputs(view)[0], password)
  if (code) await type(inputs(view)[1], code)
  await press(view, submit)
}

test('상태: 꺼짐·켜짐·남은 복구 코드·관리자 계정·키 없는 서버·잠김을 각각 알린다', async () => {
  const shown = async (state) => { const view = await open(state), text = view.text(), able = view.find('button').map((el) => [words(el), !el['aria-disabled']]); view.app.unmount(); views = []; signIn(); return { text, able: Object.fromEntries(able) } }
  const off = await shown({})
  assert.match(off.text, /꺼짐/); assert.match(off.text, /로그인할 때 인증 앱의 코드를 한 번 더 확인해요\./)
  assert.deepEqual(off.able, { 켜기: true })
  const on = await shown({ enrolled: true, left: 7 })
  assert.match(on.text, /켜짐/); assert.match(on.text, /남은 복구 코드 7개/); assert.doesNotMatch(on.text, /새로 받아 두세요/)
  assert.deepEqual(on.able, { '인증 앱 바꾸기': true, '복구 코드 다시 받기': true, '2단계 인증 끄기': true })
  assert.match((await shown({ left: 3 })).text, /복구 코드가 3개 남았어요\. 새로 받아 두세요\./)
  const locked = await shown({ locked: true })
  assert.match(locked.text, /코드를 여러 번 틀려 15분 동안 막았어요\. 복구 코드는 쓸 수 있어요/)
  const keyless = await shown({ locked: false, available: false })
  assert.deepEqual(keyless.able, { '인증 앱 바꾸기': false, '복구 코드 다시 받기': false, '2단계 인증 끄기': true }, '복구 코드로 끌 수는 있다')
  const none = await shown({ enrolled: false })
  assert.deepEqual(none.able, { 켜기: false }); assert.match(none.text, /이 서버에서는 인증 앱을 등록할 수 없어요\./)
  const admin = await shown({ available: true, admin: true })
  assert.match(admin.text, /관리자 계정은 관리자 화면에서 관리해요/); assert.deepEqual(admin.able, {})
})

test('읽는 중이거나 읽지 못했으면 꺼짐이라고 하지 않고, 다시 시도할 수 있다', async () => {
  for (const broken of [reply(500), reply(200, null), reply(200, {})]) {
    const release = hold(STATUS), view = await open({ enrolled: true, left: 7 })
    assert.doesNotMatch(view.text(), /꺼짐|켜짐/)
    await release(broken)
    assert.doesNotMatch(view.text(), /꺼짐|켜짐/); assert.match(view.text(), /2단계 인증 상태를 불러오지 못했어요/)
    await press(view, '다시 시도')
    assert.match(view.text(), /켜짐/)
    view.app.unmount(); views = []; signIn()
  }
})

test('겹쳐 부른 읽기는 하나만 보낸다', async () => {
  await Promise.all([T.loadAccountTwoFactor(), T.loadAccountTwoFactor()])
  assert.deepEqual([calls(STATUS).length, T.accountTwoFactor.status], [1, 'ready'])
})

test('켜기: 비밀번호, 등록, 복구 코드를 거쳐 켜지고 이 창의 로그인이 이어진다', async () => {
  const view = await open()
  await press(view, '켜기')
  assert.equal(inputs(view).length, 1, '켜기에는 코드 칸이 없다')
  assert.match(words(dialog(view)), /a@example\.com/); assert.match(words(dialog(view)), /초기화 요청은 이 주소에서 온 것만 받아요/)
  await press(view, '다음')
  assert.deepEqual([errorOf(view, 0), calls(SETUP).length, document.activeElement], ['현재 비밀번호를 입력해주세요.', 0, inputs(view)[0]])
  await type(inputs(view)[0], 'wrong'); await press(view, '다음')
  assert.equal(errorOf(view, 0), WRONG_PASSWORD)
  await type(inputs(view)[0], PASSWORD); await press(view, '다음')
  assert.deepEqual(calls(SETUP).at(-1).given, { currentPassword: PASSWORD })
  assert.match(words(dialog(view)), /FAKE SETU/); assert.match(words(dialog(view)), /이 계정은 최신 버전의 앱에서만 로그인할 수 있어요\./)
  await type(inputs(view)[0], '000000'); await press(view, '인증 앱 등록하기')
  assert.equal(errorOf(view, 0), WRONG_CODE)
  await type(inputs(view)[0], NEW_APP); await press(view, '인증 앱 등록하기')
  for (const code of CODES) assert.ok(words(dialog(view)).replace(/ /g, '').includes(code))
  assert.equal(auth.session.accessToken, live)
  assert.match(words(view.root), /켜짐/, '뒤의 화면은 이미 바뀌었다')
  await check(view); await press(view, '완료')
  assert.equal(dialog(view), undefined)
  assert.match(view.text(), /2단계 인증을 켰어요\. 다른 곳의 로그인은 모두 끊었어요\./)
  assert.ok(calls(LIST).length, '로그인 목록도 다시 읽는다')
  assert.equal(words(document.activeElement), '2단계 인증', '연 단추가 사라졌으면 구역 제목')
})

test('앱 바꾸기와 끄기는 코드도 받고, 복구 코드로도 된다. 복구 코드 다시 받기는 앱 코드만 받는다', async () => {
  const view = await open({ enrolled: true, left: 7 })
  await press(view, '인증 앱 바꾸기'); await type(inputs(view)[0], PASSWORD); await press(view, '다음')
  assert.deepEqual([errorOf(view, 1), calls(SETUP).length], ['인증 앱 코드를 입력해 주세요.', 0])
  await press(view, '복구 코드 쓰기'); await type(inputs(view)[1], ' abcd efgh jkmn '); await press(view, '다음')
  assert.deepEqual(calls(SETUP).at(-1).given, { currentPassword: PASSWORD, recoveryCode: RECOVERY })
  await type(inputs(view)[0], NEW_APP); await press(view, '인증 앱 등록하기'); await check(view); await press(view, '완료')
  assert.match(view.text(), /인증 앱을 바꿨어요\. 다른 곳의 로그인은 모두 끊었어요\./)
  assert.equal(document.activeElement, button(view, '인증 앱 바꾸기'), '연 단추로 돌아간다')

  await press(view, '복구 코드 다시 받기')
  assert.equal(button(view, '복구 코드 쓰기'), undefined)
  await type(inputs(view)[0], PASSWORD); await type(inputs(view)[1], APP); await press(view, '새로 받기')
  assert.deepEqual(calls(RENEW).at(-1).given, { currentPassword: PASSWORD, code: APP })
  await check(view); await press(view, '완료')
  assert.match(view.text(), /복구 코드를 새로 받았어요\. 예전 코드는 쓸 수 없어요\./)

  assert.equal(button(view, '2단계 인증 끄기')['data-variant'], 'ghost')
  await press(view, '2단계 인증 끄기')
  assert.match(words(dialog(view)), /끄면 다른 곳의 로그인은 모두 끊겨요\./)
  assert.equal(button(view, '끄기')['data-variant'], 'destructive')
  await type(inputs(view)[0], PASSWORD); await type(inputs(view)[1], APP); await press(view, '끄기')
  assert.deepEqual([calls(OFF).at(-1).given, dialog(view), auth.session.accessToken], [{ currentPassword: PASSWORD, code: APP }, undefined, live])
  assert.match(view.text(), /2단계 인증을 껐어요\. 다른 곳의 로그인은 모두 끊었어요\./)
  assert.match(view.text(), /꺼짐/)
})

test('서버의 거절은 맞는 칸이나 폼 아래에 놓이고, 503이라도 까닭이 있으면 거절이다', async () => {
  const LOCKED = '코드를 여러 번 틀려 15분 동안 막았어요. 복구 코드는 쓸 수 있어요', NO_KEY = '인증 앱 코드를 확인할 수 없는 상태예요. 복구 코드로 들어와 인증 앱을 다시 등록해 주세요.'
  const view = await open({ enrolled: true, left: 7 })
  await press(view, '2단계 인증 끄기')
  await type(inputs(view)[0], PASSWORD); await type(inputs(view)[1], APP)
  for (const [status, message, at] of [[400, WRONG_PASSWORD, 0], [400, WRONG_CODE, 1], [400, '이미 쓴 코드예요. 앱의 숫자가 바뀌면 새 코드를 입력해 주세요.', 1], [503, NO_KEY, 1], [403, LOCKED, null], [403, '현재 비밀번호를 여러 번 틀려 2단계 인증 끄는 일을 잠시 막았어요. 15분 뒤에 다시 시도해 주세요.', null]]) {
    answers[OFF] = () => reply(status, null, message)
    await press(view, '끄기')
    assert.deepEqual([errorOf(view, 0), errorOf(view, 1)], [at === 0 ? message : '', at === 1 ? message : ''], message)
    assert.ok(words(dialog(view)).includes(message))
  }
  assert.match(readFileSync(new URL('../../backend/src/main/java/kr/timebar/diary/operations/TwoFactorCodes.java', import.meta.url), 'utf8'), new RegExp(NO_KEY.slice(0, 20)))
})

test('코드 문구 목록은 서버의 글자와 같다. 비밀번호 변경과 탈퇴의 마침표 없는 문구도 안다', async () => {
  const { CODE_REFUSALS } = await load('features/auth/twoFactor.mjs')
  const java = ['TwoFactorCodes', 'SettingsService'].map((name) => readFileSync(new URL(`../../backend/src/main/java/kr/timebar/diary/operations/${name}.java`, import.meta.url), 'utf8')).join('\n')
  for (const message of CODE_REFUSALS) assert.ok(java.includes(`"${message}"`), message)
  for (const message of ['인증 앱 코드를 입력해 주세요', '인증 앱 코드를 입력해 주세요.', WRONG_CODE, WRONG_RECOVERY]) assert.ok(CODE_REFUSALS.includes(message), message)
})

test('409면 상태를 다시 읽고 창을 닫으며 이유를 구역에 남긴다', async () => {
  const view = await open()
  me.enrolled = true; answers[SETUP] = () => reply(409, null, '다른 곳에서 바뀌었어요.')
  await confirmStep(view, '켜기', '다음')
  assert.deepEqual([dialog(view), calls(STATUS).length], [undefined, 2])
  assert.match(view.text(), /다른 곳에서 바뀌었어요\./); assert.match(view.text(), /켜짐/)
})

test('답을 모르면 켜졌다고도 꺼졌다고도 하지 않고, 겹쳐 보내지 않으며, 60초 안에 온 답을 반영한다', async (t) => {
  const view = await open()
  await confirmStep(view, '켜기', '다음'); await type(inputs(view)[0], NEW_APP)
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const release = hold(CONFIRM)
  await press(view, '인증 앱 등록하기'); await press(view, '확인하는 중')
  assert.equal(calls(CONFIRM).length, 1)
  t.mock.timers.tick(60000); await flush()
  assert.match(words(dialog(view)), /켜졌는지 알 수 없어요\. 로그아웃되면 인증 앱 코드로 로그인한 뒤 복구 코드를 새로 받아 주세요\./)
  assert.equal(T.accountTwoFactor.busy, false)
  await release(reply(500)); await press(view, '확인했어요')
  await confirmStep(view, '켜기', '다음'); await type(inputs(view)[0], NEW_APP)
  const again = hold(CONFIRM)
  await press(view, '인증 앱 등록하기'); t.mock.timers.tick(59000); await flush()
  assert.deepEqual([T.accountTwoFactor.busy, /알 수 없어요/.test(words(dialog(view)))], [true, false])
  Object.assign(me, { enrolled: true, left: 10 })
  await again(reply(200, { ...issue(), recoveryCodes: CODES }))
  assert.ok(words(dialog(view)).replace(/ /g, '').includes(CODES[9]), '늦게 온 복구 코드를 보인다')
  assert.deepEqual([auth.session.accessToken, T.accountTwoFactor.busy], [live, false])
  t.mock.timers.reset()
})

test('앱 바꾸기의 답을 모르면 켜졌는지가 아니라 어느 앱이 통하는지 모른다고 한다', async (t) => {
  const view = await open({ enrolled: true, left: 7 })
  await confirmStep(view, '인증 앱 바꾸기', '다음', APP); await type(inputs(view)[0], NEW_APP)
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const release = hold(CONFIRM)
  await press(view, '인증 앱 등록하기'); t.mock.timers.tick(60000); await flush()
  assert.match(words(dialog(view)), /앱을 바꿨는지 확인하지 못했어요\./); assert.doesNotMatch(words(dialog(view)), /켜졌는지/)
  await release(reply(500)); t.mock.timers.reset()
})

test('끄기의 답을 모를 때도 알리고, 상태를 새로 읽는다', async (t) => {
  const view = await open({ enrolled: true, left: 7 })
  await press(view, '2단계 인증 끄기'); await type(inputs(view)[0], PASSWORD); await type(inputs(view)[1], APP)
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const release = hold(OFF)
  await press(view, '끄기')
  Object.assign(me, { enrolled: false, left: 0 })
  t.mock.timers.tick(60000); await flush()
  assert.match(words(dialog(view)), /꺼졌는지 알 수 없어요\. 로그아웃되면 다시 로그인해 확인해 주세요\./)
  await press(view, '확인했어요')
  assert.equal(dialog(view), undefined)
  assert.match(view.text(), /꺼짐/)
  await release(reply(500))
  t.mock.timers.reset()
})

test('복구 코드를 저장했다고 표시하기 전에 닫으면 묻고, 닫히면 코드가 남지 않는다', async () => {
  const view = await open()
  await confirmStep(view, '켜기', '다음'); await type(inputs(view)[0], NEW_APP); await press(view, '인증 앱 등록하기')
  const close = async (answer) => { dialog(view).on.close(); await flush(); const { opts } = confirmState; confirmState.resolve?.(answer); await flush(); return opts }
  const asked = await close(false)
  assert.deepEqual([asked.title, asked.description, asked.confirmLabel], ['복구 코드를 저장하지 않고 닫을까요?', '2단계 인증은 켜져 있어요. 이 코드는 다시 볼 수 없고, 필요하면 새로 받을 수 있어요.', '닫기'])
  assert.ok(dialog(view))
  await close(true)
  assert.equal(dialog(view), undefined)
  assert.ok(!JSON.stringify(T.accountTwoFactor).includes(CODES[0]))
  await press(view, '복구 코드 다시 받기')
  assert.ok(!words(dialog(view)).replace(/ /g, '').includes(CODES[0]))
  assert.equal(inputs(view)[0].value, '')
})

test('키와 코드는 브라우저 저장소에 쓰지 않고, 계정이 바뀌면 앞 계정의 답을 버린다', async () => {
  const writes = [], stores = [localStorage, sessionStorage], real = stores.map((store) => store.setItem)
  stores.forEach((store, n) => { store.setItem = (key, value) => { writes.push(value); real[n](key, value) } })
  try {
    const view = await open()
    await confirmStep(view, '켜기', '다음'); await type(inputs(view)[0], NEW_APP)
    const release = hold(CONFIRM)
    await press(view, '인증 앱 등록하기')
    signIn('b')
    const mine = { ...auth.session }
    await release(reply(200, { accessToken: 'stale', refreshToken: 'stale', recoveryCodes: CODES }))
    assert.deepEqual({ ...auth.session }, mine)
    assert.ok(!view.text().replace(/ /g, '').includes(CODES[0]))
    assert.ok(![KEY, NEW_APP, PASSWORD, ...CODES].some((secret) => writes.join('\n').includes(secret)))
  } finally { stores.forEach((store, n) => { store.setItem = real[n] }) }
})

test('로그인하지 않았으면 그리지도 읽지도 않고, 보안 화면의 맨 위에 있다', async () => {
  auth.clearSession(); sent = []
  const view = await open()
  assert.deepEqual([view.text(), sent], ['', []])
  assert.match(readFileSync(new URL('../src/views/settings/SettingsSecurityView.vue', import.meta.url), 'utf8'), /<TwoFactorSection :key="session\.userId \|\| unsettled" @hold="unsettled = \$event" \/>\s*<LoginSessionList /)
})

// ── 답이 끊기면 로그인까지 끝난다. 안내는 남고, 다른 계정에는 보이지 않는다 ──
async function openPage(state = {}) {
  Object.assign(me, state)
  const main = { focus() { document.activeElement = this } }
  document.getElementById = (id) => (id === 'main-content' ? main : null)
  const view = await drawn(PAGE, {}, pageParts); views.push(view); await flush()
  return { view, main }
}
/** 서버는 반영하고 앞 토큰을 끊었는데 답이 오다 끊긴다. 갱신도 거절된다. */
const cut = (call) => { answers[call] = () => { issue(); return Promise.reject(new TypeError('Failed to fetch')) } }
/** 갱신을 거절받기 전에 다른 창의 답을 실제 시간으로 기다린다(session.js의 ask). */
const ended = async () => { for (let n = 0; n < 60 && auth.session.userId; n++) await new Promise((done) => setTimeout(done, 50)); await flush() }
const STEPS = {
  켜기: [{}, CONFIRM, /켜졌는지 알 수 없어요/, async (view) => { await confirmStep(view, '켜기', '다음'); await type(inputs(view)[0], NEW_APP); await press(view, '인증 앱 등록하기') }],
  '앱 바꾸기': [{ enrolled: true, left: 7 }, CONFIRM, /새 앱의 코드로 다시 로그인한 뒤/, async (view) => { await confirmStep(view, '인증 앱 바꾸기', '다음', APP); await type(inputs(view)[0], NEW_APP); await press(view, '인증 앱 등록하기') }],
  끄기: [{ enrolled: true, left: 7 }, OFF, /꺼졌는지 알 수 없어요/, async (view) => { await confirmStep(view, '2단계 인증 끄기', '끄기', APP) }],
}
for (const [name, [state, call, guide, run]] of Object.entries(STEPS)) {
  test(`${name}의 답이 끊겨 로그인이 끝나도 다음에 할 일이 남고, 닫으면 본문으로 포커스가 간다`, async () => {
    const { view, main } = await openPage(state)
    cut(call); await run(view); await ended()
    assert.ok(!auth.session.userId, '로그인은 끝났다')
    assert.match(words(dialog(view)), guide)
    assert.equal(inputs(view).length, 0, '비밀번호·코드 칸은 남지 않는다')
    assert.ok(!view.text().includes(KEY.slice(0, 4)))
    await press(view, '확인했어요')
    assert.equal(dialog(view), undefined)
    assert.match(view.text(), /로그인하면 계정의 보안을 관리할 수 있어요/)
    assert.equal(document.activeElement, main)
  })
}

test('남은 안내는 다른 계정이 들어오면 사라지고, 같은 계정이 다시 들어오면 상태를 새로 읽는다', async () => {
  const [state, call, guide, run] = STEPS.끄기
  for (const next of ['b', 'a']) {
    const { view } = await openPage({ ...state })
    cut(call); await run(view); await ended()
    assert.match(words(dialog(view)), guide)
    delete answers[call]
    signIn(next); await flush()
    if (next === 'b') assert.equal(dialog(view), undefined)
    else await press(view, '확인했어요')
    assert.match(view.text(), /켜짐/, '불러오는 중에 머물지 않는다')
    view.app.unmount(); views = []; signIn()
  }
})

test('답을 기다리는 사이 로그인이 끝나도 안내가 남고, 보내기 전에 끝나면 창이 닫힌다', async () => {
  const { view } = await openPage()
  await press(view, '켜기'); await type(inputs(view)[0], PASSWORD)
  auth.clearSession(); await flush()
  assert.equal(dialog(view), undefined, '보낸 것이 없다')
  signIn(); await flush()
  await confirmStep(view, '켜기', '다음'); await type(inputs(view)[0], NEW_APP)
  const release = hold(CONFIRM)
  await press(view, '인증 앱 등록하기')
  auth.clearSession(); await flush()
  assert.match(words(dialog(view)), /켜졌는지 알 수 없어요/)
  await release(reply(500))
  assert.match(words(dialog(view)), /켜졌는지 알 수 없어요/)
})

test('로그인이 이미 끝나 거절된 요청은 알 수 없다고 하지 않고 창을 닫는다', async () => {
  const { view } = await openPage({ enrolled: true, left: 7 })
  await press(view, '2단계 인증 끄기'); await type(inputs(view)[0], PASSWORD); await type(inputs(view)[1], APP)
  live = 'revoked'
  await press(view, '끄기'); await ended()
  assert.ok(!auth.session.userId)
  assert.equal(dialog(view), undefined)
})
