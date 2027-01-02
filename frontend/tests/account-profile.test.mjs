// 프로필 화면(DEC-174·DEC-175): 실제 이메일·닉네임, 닉네임 저장, 비밀번호 변경의 결과마다 보이는 것, 화면을 떠났다 돌아온 때와 계정이 바뀐 때를 검사한다.
// 한계: 가짜 DOM이라 색·크기·포커스 링·비밀번호 관리자는 브라우저에서 확인한다. 늦은 답과 겹친 갱신은 password-change.test.mjs, 바꾼 값만 보내는 저장과 충돌은 day-boundary.test.mjs가 맡는다.
import test, { after, afterEach, before, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compile } from 'vue'
import { drawn, load, mount, render, startSsr, stopSsr } from './helpers/ssr.mjs'
import { patched } from './helpers/patchProfile.mjs'
import { translate } from '../src/features/i18n/translate.mjs'
import { EN } from '../src/features/i18n/dictionary.mjs'

const VIEW = 'views/settings/SettingsProfileView.vue', PANEL = 'components/account/AccountProfile.vue'
const READ = 'GET /api/user/profile', TWO_FACTOR = 'GET /api/user/2fa', WRITE = 'PATCH /api/user/profile', CHANGE = 'PUT /api/user/password'
const NOW = 'fake-now-1', NEXT = 'fake-next-2'
const KEPT = '비밀번호를 바꿨어요. 이 기기는 로그인된 채로 있어요.', NEW_CODE = '재설정 코드는 새로 받아 주세요.', CHANGED = `${KEPT} ${NEW_CODE}`
const UNKNOWN = '결과를 알 수 없어요. 새 비밀번호로 먼저 로그인해 보고, 안 되면 이전 비밀번호를 써 주세요.'
const NOT_CHANGED = '비밀번호를 바꾸지 못했어요. 잠시 후 다시 시도해 주세요.'
const LOCKED = '현재 비밀번호를 여러 번 틀려 비밀번호 변경을 잠시 막았어요. 15분 뒤에 다시 시도해 주세요.'
const RULE = '8~72자, 공백 없이, 영문·숫자·특수문자 중 2가지 이상'
const flush = async () => { for (let n = 0; n < 30; n++) await new Promise((done) => setImmediate(done)) }

// ── 가짜 서버: 계정마다 프로필과 비밀번호를 갖는다. answers에 함수를 넣으면 그 요청을 그 결과로 답한다 ──
let rows, passwords, sent, answers, count = 0
const reply = (status, data = null, message = null) => ({ ok: status < 400, status, json: async () => ({ success: status < 400, data, message }) })
const issue = (who) => ({ accessToken: `${who}/access/${++count}`, refreshToken: `${who}/refresh/${count}` })
globalThis.fetch = async (url, { method = 'GET', body, headers } = {}) => {
  const { pathname } = new URL(String(url), 'http://test'), call = `${method} ${pathname}`, given = body ? JSON.parse(body) : undefined
  if (pathname === '/api/auth/login') return reply(200, { userId: given.email, email: `${given.email}@example.com`, nickname: rows[given.email].nickname, role: 'USER', ...issue(given.email) })
  if (![READ, WRITE, CHANGE].includes(call)) return (await answers[call]?.()) ?? reply(200)
  const who = headers.Authorization.slice(7).split('/')[0]
  sent.push(given ? { call, who, ...given } : { call, who })
  const answered = await answers[call]?.()
  if (answered) return answered
  if (call === WRITE) { try { rows[who] = patched(rows[who], given) } catch (error) { return reply(error.status, null, error.message) } }
  if (call !== CHANGE) return reply(200, structuredClone(rows[who]))
  if (given.currentPassword !== passwords[who]) return reply(400, null, '비밀번호가 맞지 않아요.')
  passwords[who] = given.newPassword
  return reply(200, issue(who))
}
const calls = (call) => sent.filter((each) => each.call === call)
/** 그 요청의 답을 붙잡는다. 돌려준 함수에 넣은 답이 오고, 비우면 서버가 그때 처리한다. */
function hold(call) { let open; answers[call] = () => new Promise((done) => { open = done }); return async (response) => { delete answers[call]; open(response); await flush() } }

let auth, dayBoundary, parts
/** 실제 부품을 그대로 그린다. 아이콘과 링크만 비운다. */
async function whole(file, components = {}) {
  const sfc = (await load(file)).default, source = readFileSync(new URL('../src/' + file, import.meta.url), 'utf8')
  const setup = (own, context) => Object.defineProperties({}, (({ __isScriptSetup, ...state }) => state)(Object.getOwnPropertyDescriptors(sfc.setup(own, context))))
  return { ...sfc, ssrRender: undefined, setup, render: compile(source.slice(source.indexOf('<template>') + 10, source.lastIndexOf('</template>'))), components }
}
before(async () => {
  await startSsr()
  const none = () => null, AppIcon = none
  auth = await load('features/auth/session.js')
  ;({ dayBoundary } = await load('features/records/dayBoundary.mjs'))
  const TbButton = await whole('design-system/components/TbButton.vue', { RouterLink: none, AppIcon })
  const shared = { TbButton, AppIcon, TbField: await whole('design-system/components/TbField.vue', { AppIcon }), TbStateView: await whole('design-system/components/TbStateView.vue', { AppIcon, TbButton }), SaveStatus: await whole('components/SaveStatus.vue') }
  shared.TwoFactorField = await whole('features/auth/TwoFactorField.vue', shared)
  parts = { TbButton, TbModal: none, AccountProfile: await whole(PANEL, shared) }
})
after(stopSsr)
const original = globalThis.document
let views = []
beforeEach(async () => {
  rows = { a: { id: 'a', email: 'a@example.com', nickname: '지수', timeZone: 'Asia/Seoul', extra: { intro: '안녕하세요', dayStartHour: 2 } }, b: { id: 'b', email: 'b@example.com', nickname: '민준', timeZone: 'UTC', extra: {} } }
  passwords = { a: NOW, b: NOW }; sent = []; answers = {}
  const body = {}
  Object.assign(globalThis, { document: { body, activeElement: body }, Document: class {}, ShadowRoot: class {} })
  await signIn('a')
})
afterEach(() => { for (const view of views) view.app.unmount(); views = []; auth.clearSession(); globalThis.document = original })
async function signIn(who) { auth.clearSession(); await flush(); await auth.login(who, 'password-1'); await flush(); sent = [] }

const all = (el) => [el, ...el.kids.flatMap(all)]
const words = (el) => all(el).map((each) => each.text).join('')
async function open() {
  const view = await drawn(VIEW, {}, parts) // 가짜 요소는 서로를 가리켜, assert.equal로 견주면 실패할 때 출력이 끝나지 않는다. 참·거짓으로 견준다
  await flush()
  views.push(view)
  const button = (label) => view.find('button').find((el) => words(el).includes(label))
  const input = (name) => { const label = view.find('label').find((each) => words(each) === name); return label?.for && view.inputs().find((el) => el.id === label.for) }
  /** 그 칸의 aria-describedby가 가리키는 글. */
  const about = (el) => (el['aria-describedby'] ?? '').split(' ').map((id) => all(view.root).find((each) => each.id === id)).map((each) => each ? words(each) : '').join(' ')
  const form = (el) => { while (el.tag !== 'form') el = el.up; return el }
  // 브라우저의 v-model은 input 이벤트로 값을 받고, 이벤트는 form까지 올라간다
  const type = async (name, value) => { const el = input(name); el.value = value; el._assign?.(value); el.on.input?.({ target: el }); form(el).on.input?.({ target: el }); await flush() }
  const submit = async (name) => { form(input(name)).on.submit({ preventDefault() {} }); await flush() }
  const status = () => all(view.root).filter((el) => el.role === 'status' || el.role === 'alert').map(words).join('|').replace(/^\|+|\|+$/g, '')
  return { ...view, button, input, about, type, submit, status, close() { views = views.filter((each) => each !== view); view.app.unmount() } }
}
const FIELDS = ['현재 비밀번호', '새 비밀번호', '새 비밀번호 확인']
async function fill(view, ...values) { for (const [at, name] of FIELDS.entries()) await view.type(name, values[at]) }
const typed = (view) => FIELDS.map((name) => view.input(name).value)
const wrong = (view) => FIELDS.map((name) => view.input(name)['aria-invalid'] === 'true')
const busy = (view) => view.button('비밀번호 변경하기') ? false : view.button('바꾸는 중')['aria-busy'] === 'true'
const stored = () => JSON.parse(sessionStorage.getItem('timeflow.session.v1'))

test('signed out keeps the sample: 로그인 전에는 시연 화면 그대로이고 요청하지 않는다', async () => {
  auth.clearSession(); await flush(); sent = []
  const { html } = await mount(VIEW)
  assert.match(html, /이 화면은 시연용이에요/)
  assert.match(html, /value="지수"/)
  assert.match(html, /value="jisu@timebar\.app" disabled/)
  const view = await open()
  assert.ok(!view.input('현재 비밀번호'))
  assert.deepEqual(sent, [])
})

test('signed in shows the account: 실제 이메일은 글로만, 닉네임은 칸으로 보이고 시연 문구가 없다', async () => {
  const view = await open(), text = view.text()
  assert.match(text, /a@example\.com/)
  assert.match(text, /이메일은 아직 바꿀 수 없어요\./)
  assert.equal(view.input('닉네임').value, '지수')
  // 비밀번호 관리자가 어느 계정의 비밀번호인지 알게 하는 칸 하나뿐이다. 보이지도 고쳐지지도 않는다
  assert.deepEqual(view.inputs().filter((el) => el.value === 'a@example.com').map((el) => [el.type, el.autocomplete, el.hidden, el.readonly].map(String)), [['text', 'username', '', '']], '이메일은 고칠 수 없다')
  assert.match((await render(VIEW)).match(/<form[^>]*account-password-title[\s\S]*?<\/form>/)[0], /<input[^>]*autocomplete="username"[\s\S]*autocomplete="current-password"/)
  assert.doesNotMatch(text, /시연|jisu@/)
  const html = await render(VIEW)
  assert.match(html, /보안 · 계정에서 탈퇴 신청하기/)
  assert.doesNotMatch(html, /style="/)
})

test('불러오는 중에는 예시 값을 보이지 않고, 실패하면 이유와 다시 불러오기가 있다. 비밀번호는 그동안에도 바꿀 수 있다', async () => {
  auth.clearSession(); await flush()
  const release = hold(READ)
  await auth.login('a', 'password-1'); await flush()
  const view = await open()
  assert.ok(!view.input('닉네임'))
  assert.doesNotMatch(view.text(), /지수|undefined/)
  await release(reply(500))
  assert.match(view.status(), /계정 설정을 불러오지 못했어요\./)
  assert.ok(view.input('현재 비밀번호'))
  view.button('다시 불러오기').on.click({ preventDefault() {} }); await flush()
  assert.equal(view.input('닉네임').value, '지수')
})

test('닉네임만 보내 다른 기기가 바꾼 시간대·하루 시작·소개가 남는다', async () => {
  const view = await open()
  rows.a = { ...rows.a, timeZone: 'Pacific/Auckland', extra: { intro: '새 소개', dayStartHour: 5 } }
  await view.type('닉네임', '  지수2 '); await view.submit('닉네임')
  assert.deepEqual(sent, [{ call: WRITE, who: 'a', changes: { nickname: '지수2' }, base: { nickname: '지수' } }])
  assert.deepEqual([rows.a.timeZone, rows.a.extra], ['Pacific/Auckland', { intro: '새 소개', dayStartHour: 5 }])
  assert.match(view.status(), /닉네임을 저장했어요\./)
  assert.equal(view.input('닉네임').value, '지수2')
})

test('nickname save updates the header: 이 창의 이름이 바뀌고 새로 고쳐도 유지된다. 토큰은 그대로다', async () => {
  const view = await open(), before = stored()
  await view.type('닉네임', '지수2'); await view.submit('닉네임')
  assert.equal(auth.session.nickname, '지수2')
  assert.deepEqual(stored(), { ...before, nickname: '지수2' })
  assert.match(await render('shell/AppNav.vue', {}, '/settings/profile'), /<b>지수2<\/b>/)
})

test('다른 기기가 닉네임을 바꿨으면 지금 값을 알리고 입력을 남긴다. 다시 저장하면 내 값이 된다', async () => {
  const view = await open()
  rows.a.nickname = '다른 이름'
  await view.type('닉네임', '지수2'); await view.submit('닉네임')
  const notice = all(view.root).find((el) => el.role === 'alert')
  assert.equal(words(notice), '다른 기기에서 닉네임이 바뀌었어요(지금: 다른 이름). 내 값으로 바꾸려면 다시 저장해 주세요.')
  assert.deepEqual([view.input('닉네임').value, auth.session.nickname], ['지수2', '다른 이름'])
  await view.submit('닉네임')
  assert.deepEqual([calls(WRITE).at(-1).base, rows.a.nickname], [{ nickname: '다른 이름' }, '지수2'])
  assert.match(view.status(), /닉네임을 저장했어요\./)
})

test('저장하지 못하면 이름을 바꾸지 않고 이유를 알리며, 입력이 남아 다시 시도할 수 있다', async () => {
  const view = await open()
  answers[WRITE] = () => reply(500)
  await view.type('닉네임', '지수2'); await view.submit('닉네임')
  assert.match(view.status(), /저장하지 못했어요\. 잠시 뒤 다시 시도해 주세요\./)
  assert.deepEqual([auth.session.nickname, view.input('닉네임').value], ['지수', '지수2'])
  delete answers[WRITE]
  view.button('다시 시도').on.click({ preventDefault() {} }); await flush()
  assert.equal(auth.session.nickname, '지수2')
})

test('닉네임은 비었거나 80자를 넘으면 그 칸 아래에 이유가 보이고 보내지 않는다. 80자는 된다', async () => {
  const view = await open()
  for (const [value, reason] of [['  ', '닉네임을 입력해주세요.'], ['가'.repeat(81), '닉네임은 80자까지 쓸 수 있어요.']]) {
    await view.type('닉네임', value); await view.submit('닉네임')
    assert.ok(view.about(view.input('닉네임')).includes(reason), reason)
    assert.equal(view.input('닉네임')['aria-invalid'], 'true')
  }
  assert.deepEqual(sent, [])
  await view.type('닉네임', '가'.repeat(80)); await view.submit('닉네임')
  assert.equal(calls(WRITE)[0].changes.nickname.length, 80)
})

test('바꾼 것이 없으면 보내지 않고, 저장하는 동안 다시 눌러도 요청은 하나다', async () => {
  const view = await open()
  await view.submit('닉네임')
  assert.deepEqual(sent, [])
  assert.equal(view.button('저장하기')['aria-disabled'], 'true')
  const release = hold(WRITE)
  await view.type('닉네임', '지수2')
  await view.submit('닉네임'); await view.submit('닉네임')
  assert.equal(calls(WRITE).length, 1)
  await release()
  assert.equal(calls(WRITE).length, 1)
})

test('photo is coming soon: 사진 단추는 막혀 있고 준비 중이 보인다', async () => {
  const view = await open(), photo = view.button('사진 변경')
  assert.equal(photo['aria-disabled'], 'true')
  assert.match(view.about(photo), /준비 중/)
})

test('password form follows the server rules: 규칙에 안 맞거나 두 칸이 다르면 보내지 않고 그 칸 아래에 이유가 보인다', async () => {
  const view = await open()
  assert.ok(view.about(view.input('새 비밀번호')).includes(RULE))
  assert.match(view.text(), /바꾸면 이 기기를 뺀 모든 기기에서 로그아웃돼요\./)
  assert.deepEqual(FIELDS.map((name) => [view.input(name).type, view.input(name).autocomplete]), [['password', 'current-password'], ['password', 'new-password'], ['password', 'new-password']])
  assert.deepEqual(wrong(view), [false, false, false], '보내기 전에는 나무라지 않는다')
  const cases = [
    [['', NEXT, NEXT], 0, '현재 비밀번호를 입력해주세요.'],
    [[NOW, 'abc123', 'abc123'], 1, '비밀번호는 8~72자여야 해요.'],
    [[NOW, 'abcd 1234', 'abcd 1234'], 1, '비밀번호에 공백을 넣을 수 없어요.'],
    [[NOW, 'abcdefgh', 'abcdefgh'], 1, '영문·숫자·특수문자 중 2가지 이상을 섞어 주세요.'],
    [[NOW, NEXT, NEXT + 'x'], 2, '새 비밀번호가 서로 달라요.'],
  ]
  for (const [values, at, reason] of cases) {
    await fill(view, ...values); await view.submit('새 비밀번호')
    assert.deepEqual(wrong(view), [0, 1, 2].map((n) => n === at), reason)
    assert.ok(view.about(view.input(FIELDS[at])).includes(reason), reason)
    assert.ok(document.activeElement === view.input(FIELDS[at]), '고칠 칸으로 포커스를 옮긴다')
  }
  assert.deepEqual(sent, [])
})

test('success clears the three fields: 입력한 그대로 보내고, 바뀌면 세 칸을 비운다', async () => {
  passwords.a = ' spaced now 1 '
  const view = await open()
  await fill(view, ' spaced now 1 ', NEXT, NEXT); await view.submit('새 비밀번호')
  assert.deepEqual(sent, [{ call: CHANGE, who: 'a', currentPassword: ' spaced now 1 ', newPassword: NEXT }])
  assert.deepEqual([view.status(), typed(view), wrong(view), busy(view)], [CHANGED, ['', '', ''], [false, false, false], false])
  assert.equal(auth.session.userId, 'a')
})

test('wrong current password stays in the form: 이유가 현재 비밀번호 칸 아래에 보이고 입력은 남는다. 고치면 사라진다', async () => {
  const view = await open()
  await fill(view, 'fake-wrong-9', NEXT, NEXT); await view.submit('새 비밀번호')
  assert.deepEqual([wrong(view), typed(view)], [[true, false, false], ['fake-wrong-9', NEXT, NEXT]])
  assert.match(view.about(view.input('현재 비밀번호')), /비밀번호가 맞지 않아요\./)
  await view.type('현재 비밀번호', NOW)
  assert.deepEqual(wrong(view), [false, false, false], '앞의 답은 고친 값의 답이 아니다')
  await view.submit('현재 비밀번호')
  assert.equal(view.status(), CHANGED)
})

test('관리자 계정은 재설정 코드를 쓰지 않으므로 새로 받으라고 하지 않는다', async () => {
  auth.session.role = 'ADMIN'
  const view = await open()
  await fill(view, NOW, NEXT, NEXT); await view.submit('새 비밀번호')
  assert.equal(view.status(), KEPT)
})

test('서버가 새 비밀번호를 거절하면 새 비밀번호 칸 아래에, 잠기면(403) 이유가 그대로 보인다', async () => {
  const view = await open()
  await fill(view, NOW, NEXT, NEXT)
  answers[CHANGE] = () => reply(400, null, '비밀번호에 공백을 포함할 수 없습니다.')
  await view.submit('새 비밀번호')
  assert.deepEqual(wrong(view), [false, true, false])
  assert.match(view.about(view.input('새 비밀번호')), /비밀번호에 공백을 포함할 수 없습니다\./)
  answers[CHANGE] = () => reply(403, null, LOCKED)
  await view.submit('새 비밀번호')
  assert.deepEqual([wrong(view), typed(view)], [[false, false, false], [NOW, NEXT, NEXT]])
  assert.equal(view.status(), LOCKED)
})

test('다른 요청과 겹쳐 막히면(409) 서버 문장 대신 바꾸지 못했다고 알리고 입력은 남는다', async () => {
  const view = await open()
  await fill(view, NOW, NEXT, NEXT)
  answers[CHANGE] = () => reply(409, null, '요청이 현재 상태와 충돌합니다.')
  await view.submit('새 비밀번호')
  assert.deepEqual([view.status(), wrong(view), typed(view)], [NOT_CHANGED, [false, false, false], [NOW, NEXT, NEXT]])
})

test('59초에 온 답도 화면에 반영한다. 바뀌었으면 세 칸을 비우고, 거절이면 그 칸에 이유를 보이며, 5xx면 모른다고 둔다', async (t) => {
  for (const [answer, status, values, invalid] of [
    [undefined, CHANGED, ['', '', ''], [false, false, false]],
    [reply(400, null, '비밀번호가 맞지 않아요.'), '', [NOW, NEXT, NEXT], [true, false, false]],
    [reply(500), UNKNOWN, [NOW, NEXT, NEXT], [false, false, false]],
  ]) {
    passwords.a = NOW
    const view = await open(), release = hold(CHANGE)
    await fill(view, NOW, NEXT, NEXT)
    t.mock.timers.enable({ apis: ['setTimeout'] })
    await view.submit('새 비밀번호')
    t.mock.timers.tick(59000); await flush()
    assert.deepEqual([view.status(), busy(view), typed(view)], ['', true, [NOW, NEXT, NEXT]])
    await release(answer)
    assert.deepEqual([view.status(), busy(view), typed(view), wrong(view)], [status, false, values, invalid])
    if (invalid[0]) assert.ok(document.activeElement === view.input('현재 비밀번호'), '바로 온 거절처럼 고칠 칸으로 옮긴다')
    t.mock.timers.reset()
    view.close()
  }
})

test('보내기 전에 로그인을 잇지 못하면(연결 끊김·503·504) 바꾸지 않은 까닭을 보이고, 바뀌었는지 모른다고 하지 않는다', async (t) => {
  const REFRESH = 'POST /api/auth/refresh'
  for (const [name, answer, shown] of [
    ['연결 끊김', () => { throw new TypeError('Failed to fetch') }, '서버에 연결하지 못했습니다. 잠시 후 다시 시도해주세요.'],
    ['503', () => reply(409, null, '요청이 현재 상태와 충돌합니다.'), '서버에 연결하지 못했습니다. 잠시 후 다시 시도해주세요.'],
    ['504', () => new Promise(() => {}), '30초 동안 응답이 없어 요청을 끝냈어요. 잠시 뒤 다시 시도해 주세요.'],
  ]) {
    sent = []
    Object.assign(answers, { [CHANGE]: () => reply(401, null, '로그인이 필요합니다.'), [REFRESH]: answer })
    const view = await open()
    await fill(view, NOW, NEXT, NEXT)
    t.mock.timers.enable({ apis: ['setTimeout'] })
    await view.submit('새 비밀번호')
    // 갱신은 다른 창에 묻고 200ms 뒤에 보낸다
    t.mock.timers.tick(200); await flush()
    if (name === '504') { assert.equal(busy(view), true); t.mock.timers.tick(30000); await flush() }
    t.mock.timers.reset()
    assert.deepEqual([view.status(), busy(view), typed(view), calls(CHANGE).length], [shown, false, [NOW, NEXT, NEXT], 1], name)
    assert.equal(passwords.a, NOW)
    view.close()
  }
})

const CODE = '인증 앱 코드를 입력해 주세요', RECOVERY = '복구 코드'
const WRONG_CODE = '코드가 맞지 않아요. 앱에 보이는 코드를 다시 입력해 주세요. 계속 맞지 않으면 휴대폰의 시각이 자동으로 맞춰져 있는지 확인해 주세요.'
/** 이 계정의 2단계 인증을 켜거나 끈 것으로 답하고, 켰으면 변경에 코드를 요구한다. */
function twoFactor(required) {
  answers[TWO_FACTOR] = () => reply(200, { enrolled: required, required, available: true, managedByAdmin: false, recoveryLeft: 7, locked: false })
}

test('2단계 인증을 쓰지 않으면 코드 칸이 없고 보내는 것도 전과 같다', async () => {
  twoFactor(false)
  const view = await open()
  assert.ok(!view.input(CODE) && !view.button('복구 코드 쓰기'))
  await fill(view, NOW, NEXT, NEXT); await view.submit('새 비밀번호')
  assert.deepEqual([calls(CHANGE), view.status()], [[{ call: CHANGE, who: 'a', currentPassword: NOW, newPassword: NEXT }], CHANGED])
})

test('2단계 인증을 쓰면 코드 칸이 보이고, 앱 코드나 복구 코드 하나만 보낸 뒤 비운다', async () => {
  twoFactor(true)
  const view = await open()
  await fill(view, NOW, NEXT, NEXT); await view.submit('새 비밀번호')
  assert.ok(view.about(view.input(CODE)).includes('인증 앱 코드를 입력해 주세요.'))
  assert.ok(document.activeElement === view.input(CODE)); assert.deepEqual(calls(CHANGE), [])
  await view.type(CODE, '123 456')
  assert.equal(view.input(CODE)['aria-invalid'], undefined, '고치면 사라진다')
  const release = hold(CHANGE)
  await view.submit('새 비밀번호')
  assert.deepEqual([calls(CHANGE)[0].code, calls(CHANGE)[0].recoveryCode, view.input(CODE).value, view.input(CODE)['aria-invalid']], ['123456', undefined, '', undefined])
  await release(reply(400, null, WRONG_CODE))
  assert.deepEqual([wrong(view), typed(view), view.status()], [[false, false, false], [NOW, NEXT, NEXT], ''])
  assert.ok(view.about(view.input(CODE)).includes(WRONG_CODE)); assert.ok(document.activeElement === view.input(CODE))
  view.button('복구 코드 쓰기').on.click({ preventDefault() {} }); await flush()
  assert.equal(view.input(RECOVERY)['aria-invalid'], undefined)
  await view.type(RECOVERY, 'abcd efgh jkmn'); await view.submit('새 비밀번호')
  assert.deepEqual([calls(CHANGE)[1].code, calls(CHANGE)[1].recoveryCode, view.status()], [undefined, 'abcdefghjkmn', CHANGED])
})

test('2단계 인증을 쓰는지 읽지 못했으면 칸 없이 보내고, 서버가 코드를 물으면 칸을 열어 포커스를 옮긴다', async () => {
  const view = await open()
  assert.ok(!view.input(CODE))
  await fill(view, NOW, NEXT, NEXT)
  answers[CHANGE] = () => reply(400, null, '인증 앱 코드를 입력해 주세요')
  await view.submit('새 비밀번호')
  assert.ok(document.activeElement === view.input(CODE)); assert.equal(view.input(CODE)['aria-invalid'], 'true')
  assert.deepEqual(typed(view), [NOW, NEXT, NEXT])
  delete answers[CHANGE]
  await view.type(CODE, '123456'); await view.submit('새 비밀번호')
  assert.deepEqual([calls(CHANGE).at(-1).code, view.status()], ['123456', CHANGED])
})

test('코드를 확인할 수 없는 서버의 503은 코드 칸에, 코드 잠김(403)은 폼 아래 안내에 보인다', async () => {
  twoFactor(true)
  const view = await open()
  for (const [status, message, inField] of [[503, '인증 앱 코드를 확인할 수 없는 상태예요. 복구 코드로 들어와 인증 앱을 다시 등록해 주세요.', true], [403, '코드를 여러 번 틀려 15분 동안 막았어요. 복구 코드는 쓸 수 있어요', false]]) {
    await fill(view, NOW, NEXT, NEXT); await view.type(CODE, '123456')
    answers[CHANGE] = () => reply(status, null, message)
    await view.submit('새 비밀번호')
    assert.deepEqual([view.about(view.input(CODE)).includes(message), view.status()], [inField, inField ? '' : message])
  }
})

test('코드 칸만 채운 것으로는 떠나기 전에 묻지 않는다', async () => {
  twoFactor(true)
  const { confirmState } = await load('design-system/components/tbConfirm.js'), { vm } = await mount(PANEL)
  await flush()
  vm.entry = { recovery: false, text: '123456' }
  assert.equal(await vm.mayLeave(), true)
  assert.equal(confirmState.open, false)
})

test('unknown never says changed or not changed', async () => {
  const view = await open()
  await fill(view, NOW, NEXT, NEXT)
  for (const answer of [() => reply(500), () => { throw new TypeError('Failed to fetch') }]) {
    answers[CHANGE] = answer
    await view.submit('새 비밀번호')
    assert.equal(view.status(), UNKNOWN)
  }
})

test('enter submits once: 기다리는 동안 다시 눌러도 요청은 하나이고, 칸을 고칠 수 없다', async () => {
  const view = await open(), release = hold(CHANGE)
  await fill(view, NOW, NEXT, NEXT)
  await view.submit('새 비밀번호'); await view.submit('새 비밀번호')
  assert.deepEqual([calls(CHANGE).length, busy(view)], [1, true])
  assert.ok(FIELDS.every((name) => view.input(name).readonly), '포커스를 잃지 않게 disabled가 아니라 readonly다')
  await release()
  assert.deepEqual([calls(CHANGE).length, busy(view), view.status()], [1, false, CHANGED])
})

test('화면을 떠났다 돌아와도 단추가 막혀 있어 두 번 보내지 않고, 앞에서 보낸 답을 지금 칸의 답으로 보이지 않는다', async () => {
  for (const [answer, shown] of [[reply(400, null, '비밀번호가 맞지 않아요.'), '비밀번호를 바꾸지 못했어요. 비밀번호가 맞지 않아요.'], [undefined, CHANGED]]) {
    const first = await open(), release = hold(CHANGE)
    sent = []
    await fill(first, NOW, NEXT, NEXT); await first.submit('새 비밀번호')
    first.close()
    const second = await open()
    assert.deepEqual([busy(second), typed(second), second.status()], [true, ['', '', ''], ''])
    await second.submit('새 비밀번호')
    assert.equal(calls(CHANGE).length, 1)
    await release(answer)
    assert.deepEqual([busy(second), wrong(second), second.status()], [false, [false, false, false], shown])
    second.close()
    const third = await open()
    assert.equal(third.status(), '', '본 결과는 다시 열면 없다')
    third.close()
  }
})

test('떠나 있는 사이 답이 왔으면 돌아왔을 때 한 번 알린다', async () => {
  const first = await open(), release = hold(CHANGE)
  await fill(first, NOW, NEXT, NEXT); await first.submit('새 비밀번호')
  first.close()
  await release()
  assert.equal((await open()).status(), CHANGED)
})

test('기다리는 사이 계정이 바뀌면 앞 계정의 입력·진행·결과가 새 계정에 보이지 않고, 새 계정의 이름을 덮지 않는다', async () => {
  const view = await open(), password = hold(CHANGE), name = hold(WRITE)
  await fill(view, NOW, NEXT, NEXT)
  await view.type('닉네임', '지수2'); await view.submit('닉네임'); await view.submit('새 비밀번호')
  await auth.login('b', 'password-1'); await flush()
  assert.deepEqual([typed(view), busy(view), view.input('닉네임').value, view.status()], [['', '', ''], false, '민준', ''])
  await password(); await name()
  assert.deepEqual([typed(view), busy(view), view.input('닉네임').value, view.status()], [['', '', ''], false, '민준', ''])
  assert.deepEqual([auth.session.userId, auth.session.nickname, stored().nickname, rows.b.nickname], ['b', '민준', '민준', '민준'])
})

test('환경 설정의 하루의 기준은 바꾼 값만 보낸다. 저장하지 못하면 이유가 보이고 고른 값이 남는다', async () => {
  const { vm } = await mount('components/DayBoundarySettings.vue')
  rows.a = { ...rows.a, nickname: '다른 이름', timeZone: 'Pacific/Auckland' }
  vm.draft.dayStartHour = 4
  answers[WRITE] = () => reply(500)
  vm.save(); await flush()
  assert.deepEqual([vm.saving.state.message, vm.draft.dayStartHour], ['저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.', 4])
  delete answers[WRITE]; sent = []
  vm.save(); await flush()
  assert.deepEqual(sent, [{ call: WRITE, who: 'a', changes: { dayStartHour: 4 }, base: { dayStartHour: 2 } }])
  assert.deepEqual([vm.saving.state.status, auth.session.nickname], ['saved', '다른 이름'])
})

test('하루의 기준이 다른 기기에서 바뀌었으면 바뀐 값을 모두 알리고 고른 값을 남긴다', async () => {
  const { vm } = await mount('components/DayBoundarySettings.vue')
  rows.a = { ...rows.a, timeZone: 'UTC', extra: { dayStartHour: 0 } }
  Object.assign(vm.draft, { timeZone: 'Asia/Tokyo', dayStartHour: 4 })
  vm.save(); await flush()
  assert.equal(vm.conflictText, '다른 기기에서 하루의 기준이 바뀌었어요(지금: UTC, 자정(00:00)). 내 값으로 바꾸려면 다시 저장해 주세요.')
  assert.deepEqual({ ...vm.draft }, { timeZone: 'Asia/Tokyo', dayStartHour: 4 })
  vm.save(); await flush()
  assert.deepEqual([vm.conflictText, rows.a.timeZone, rows.a.extra.dayStartHour], ['', 'Asia/Tokyo', 4])
})

test('충돌 안내는 영어로도 나온다', () => {
  for (const what of ['닉네임이', '하루의 기준이']) assert.match(translate(`다른 기기에서 ${what} 바뀌었어요(지금: {value}). 내 값으로 바꾸려면 다시 저장해 주세요.`, 'en', { value: 'X' }), /^Your .* \(now: X\)\. Save again to use yours\.$/)
})

test('로그아웃되면 시연 화면으로 돌아가고, 다시 로그인해도 앞의 결과와 입력이 없다', async () => {
  const view = await open()
  await fill(view, NOW, NEXT, NEXT); await view.submit('새 비밀번호')
  assert.equal(view.status(), CHANGED)
  await signIn('a')
  assert.deepEqual([view.status(), typed(view)], ['', ['', '', '']])
})

test('새 문구는 모두 영어 사전에 있다. 변수로 넘기는 문구는 tr 검사가 보지 못한다', () => {
  for (const key of [KEPT, NEW_CODE, UNKNOWN, NOT_CHANGED, LOCKED, RULE, ...FIELDS, '바꾸면 이 기기를 뺀 모든 기기에서 로그아웃돼요.', '비밀번호를 바꾸지 못했어요.', '비밀번호가 맞지 않아요.', '닉네임을 저장했어요.', '닉네임을 입력해주세요.', '닉네임은 80자까지 쓸 수 있어요.', '계정 설정을 불러오지 못했어요.', '비활성화된 계정입니다.']) assert.ok(EN[key], key)
})
