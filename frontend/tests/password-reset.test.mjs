// 비밀번호 재설정 화면과 로그인의 새 비밀번호 단계: 보내는 내용, 거절·제한·모르는 결과의 안내, 2단계 코드 칸이 나타나는 때, 로그인하지 않는지, 비밀 값이 화면 밖에 남지 않는지 검사한다(DEC-344·346·347).
// 한계: 가짜 DOM이라 배치와 포커스 링은 브라우저에서 확인한다. 확인과 횟수 제한은 서버의 PasswordResetHttpTest·TemporaryPasswordHttpTest가 맡는다.
import test, { after, afterEach, before, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compile } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { drawn, load, startSsr, stopSsr } from './helpers/ssr.mjs'
import { EN } from '../src/features/i18n/dictionary.mjs'

const EMAIL = 'me@example.test', CODE = 'FAKE-CODE-ABCD-2345', TEMP = 'FAKE-TEMP-ABCD-2345', NEXT = 'fake-next-2', APP = '123456', CHALLENGE = 'fake-challenge-1'
const RESET = '/api/auth/password-reset', TEMPORARY = '/api/auth/password-reset/temporary', LOGIN = '/api/auth/login'
const REFUSED = '이메일 또는 재설정 코드가 맞지 않아요.', SAME = '임시 비밀번호와 다른 비밀번호를 정해 주세요.', ENDED = '로그인을 이어갈 수 없어요. 비밀번호부터 다시 입력해 주세요.'
const UNKNOWN = '결과를 알 수 없어요. 새 비밀번호로 먼저 로그인해 보고, 안 되면 이전 비밀번호를 써 주세요.'
const WRONG_APP = '이미 쓴 코드예요. 앱의 숫자가 바뀌면 새 코드를 입력해 주세요.', LIMITED = '재설정 요청이 너무 많았어요. 10분 뒤에 다시 해 주세요.'
const SEND = '비밀번호 바꾸기', NEW_TITLE = '새 비밀번호를 정해 주세요.'

// ── 저장소에 쓴 것을 모두 적어 둔다 ──
let writes = [], sent, answers
const storage = () => { const map = new Map(); return { getItem: (key) => map.get(key) ?? null, setItem: (key, value) => { writes.push(`${key}=${value}`); map.set(key, String(value)) }, removeItem: (key) => { map.delete(key) } } }
const reply = (status, data = null, message = null) => new Response(JSON.stringify({ success: status < 400, data, message }), { status })
const done = () => new Response(null, { status: 204 })
globalThis.fetch = async (url, { body, headers } = {}) => {
  sent.push({ url, given: body ? JSON.parse(body) : undefined, signed: Boolean(headers?.Authorization) })
  const answer = answers[url]?.shift()
  if (answer) return answer()
  return url === LOGIN ? reply(200, { twoFactor: 'newPassword', challenge: CHALLENGE }) : done()
}
const next = (url, ...list) => { answers[url] = list }
const calls = (url) => sent.filter((each) => each.url === url).map((each) => each.given)

async function whole(file, components = {}) {
  const sfc = (await load(file)).default, source = readFileSync(new URL('../src/' + file, import.meta.url), 'utf8')
  const setup = (own, context) => { const { __isScriptSetup, ...state } = Object.getOwnPropertyDescriptors(sfc.setup(own, context)); return Object.defineProperties({}, state) }
  return { ...sfc, ssrRender: undefined, setup, render: compile(source.slice(source.indexOf('<template>') + 10, source.lastIndexOf('</template>'))), components }
}
const inside = (el) => [el, ...el.kids.flatMap(inside)]
const textOf = (el) => inside(el).map((each) => each.text).join('')
const flush = async () => { for (let n = 0; n < 30; n++) await new Promise(setImmediate) }

let S, O, L, parts, view, router
const inputs = () => view.inputs().filter((el) => !('hidden' in el && el.hidden !== false))
/** 이름표로 칸을 찾는다. */
const field = (label) => { const id = view.find('label').find((el) => textOf(el) === label)?.for; return inputs().find((el) => el.id === id) }
const described = (el) => (el['aria-describedby'] ?? '').split(' ').map((id) => inside(view.root).find((each) => each.id === id)).filter(Boolean).map(textOf).join(' ')
const alerts = () => inside(view.root).filter((el) => el.role === 'alert').map(textOf).join(' ')
async function type(label, value) { const el = field(label); assert.ok(el, `칸이 없다: ${label}`); el.value = value; el.on.input({ target: el }); await flush() }
async function submit() { view.find('form')[0].on.submit({ preventDefault() {} }); await flush() }
const button = (label) => view.find('button').find((el) => textOf(el).trim() === label)
async function open(file, url) {
  router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:pathMatch(.*)*', component: { render: () => null } }] })
  await router.push(url)
  view = await drawn(file, {}, parts, [router])
  await flush()
}
async function fill({ email = EMAIL, code = CODE, password = NEXT, confirm = password } = {}) {
  await type('이메일', email); await type('재설정 코드', code); await type('새 비밀번호', password); await type('새 비밀번호 확인', confirm)
}
const APP_LABEL = '인증 앱 코드를 입력해 주세요'

before(async () => {
  globalThis.sessionStorage = storage()
  Object.defineProperty(globalThis, 'localStorage', { value: storage(), configurable: true, writable: true })
  await startSsr()
  S = await load('features/auth/session.js'); O = await load('features/legal/operator.mjs'); L = await load('store/locale.js')
  const none = { render: () => null }, base = { AppIcon: none, BrandMark: none, TbIconButton: none }
  for (const name of ['TbButton', 'TbField', 'TbBanner']) base[name] = await whole(`design-system/components/${name}.vue`, { ...base })
  for (const file of ['components/OperatorContact', 'features/auth/TwoFactorField', 'features/auth/TwoFactorCode', 'features/auth/TwoFactorSetup', 'features/auth/NewPasswordFields']) base[file.split('/').at(-1)] = await whole(`${file}.vue`, { ...base })
  parts = base
})
after(stopSsr)
const contact = {}
beforeEach(() => {
  sent = []; answers = {}; writes = []
  const body = {}
  globalThis.document = { body, activeElement: body, getElementById: () => null }
  globalThis.Document = class {}; globalThis.ShadowRoot = class {}
  Object.assign(contact, O.operator)
})
afterEach(() => { view?.app.unmount(); view = null; Object.assign(O.operator, contact); L.setBodyLocale('ko'); S.clearSession(); delete globalThis.document })

/** 비밀 값이 저장소와 주소에 없고, 로그인하지도 않았다. */
function nothingLeft() {
  const left = [...writes, router.currentRoute.value.fullPath, ...sent.map((each) => each.url)].join('\n')
  for (const secret of [CODE, TEMP, NEXT, APP, CHALLENGE]) assert.ok(!left.includes(secret), secret)
  assert.equal(S.session.userId, undefined)
}

test('이메일과 재설정 코드로 새 비밀번호를 정하면 로그인 화면으로 가서 완료를 알리고, 로그인하지 않는다', async () => {
  await open('views/auth/PasswordResetView.vue', '/auth/reset-password')
  const code = field('재설정 코드')
  assert.deepEqual([code.type, code.autocapitalize, code.spellcheck, code.maxlength], ['text', 'characters', 'false', undefined])
  assert.deepEqual([field('새 비밀번호').autocomplete, field('새 비밀번호 확인').autocomplete, field(APP_LABEL)], ['new-password', 'new-password', undefined], '2단계 코드 칸은 서버가 물을 때만 나타난다')
  await fill({ email: ` ${EMAIL} `, code: ' fake-code abcd-2345 ' }); await submit()
  assert.deepEqual(sent, [{ url: RESET, given: { email: EMAIL, resetCode: ' fake-code abcd-2345 ', newPassword: NEXT }, signed: false }])
  assert.equal(router.currentRoute.value.fullPath, '/auth/login?reset=1')
  nothingLeft()
  view.app.unmount(); await open('views/auth/LoginView.vue', '/auth/login?reset=1')
  assert.ok(view.text().includes('비밀번호를 바꿨어요. 새 비밀번호로 로그인해 주세요.'))
})

test('빠지거나 맞지 않는 칸은 보내지 않고, 칸마다 까닭을 보이며 첫 칸으로 간다', async () => {
  await open('views/auth/PasswordResetView.vue', '/auth/reset-password')
  await submit()
  for (const [label, problem] of [['이메일', '이메일 형식을 확인해주세요.'], ['재설정 코드', '재설정 코드를 입력해 주세요.'], ['새 비밀번호', '비밀번호는 8~72자여야 해요.']]) assert.deepEqual([field(label)['aria-invalid'], described(field(label)).includes(problem)], ['true', true], label)
  assert.equal(document.activeElement, field('이메일'))
  await fill({ confirm: 'other-pass-1' }); await submit()
  assert.ok(described(field('새 비밀번호 확인')).includes('새 비밀번호가 서로 달라요.'))
  assert.deepEqual([document.activeElement === field('새 비밀번호 확인'), sent], [true, []])
})

test('이메일이나 코드가 맞지 않으면 폼 위에 알리고 넣은 것은 그대로 둔다. 횟수 제한도 그 자리에 보인다', async () => {
  await open('views/auth/PasswordResetView.vue', '/auth/reset-password')
  await fill()
  for (const [status, message] of [[400, REFUSED], [429, LIMITED], [403, '코드를 여러 번 틀려 15분 동안 막았어요. 복구 코드는 쓸 수 있어요']]) {
    next(RESET, () => reply(status, null, message)); await submit()
    assert.ok(alerts().includes(message), message)
  }
  next(RESET, () => reply(400, null, REFUSED)); await submit()
  for (const label of ['이메일', '재설정 코드']) assert.deepEqual([field(label)['aria-invalid'], described(field(label)).includes(REFUSED)], ['true', true], label)
  assert.deepEqual([field('이메일').value, field('재설정 코드').value, field('새 비밀번호').value], [EMAIL, CODE, NEXT])
  assert.equal(field(APP_LABEL), undefined)
  await submit()
  assert.equal(router.currentRoute.value.path, '/auth/login')
})

test('답을 받지 못하거나 서버 오류면 결과를 모른다고 알리고, 다시 보내 거절돼도 그 안내를 남긴다', async () => {
  for (const lost of [() => { throw new TypeError('Failed to fetch') }, () => reply(500, null, '서버 오류예요.'), () => new Response('bad gateway', { status: 502 })]) {
    await open('views/auth/PasswordResetView.vue', '/auth/reset-password')
    await fill(); next(RESET, lost, () => reply(400, null, REFUSED)); await submit()
    assert.ok(alerts().includes(UNKNOWN))
    assert.equal(button(SEND)['aria-disabled'], undefined, '다시 보낼 수 있다')
    await submit()
    assert.ok(alerts().includes(REFUSED) && alerts().includes(UNKNOWN), '이미 바뀌어 코드가 통하지 않는 것일 수 있다')
    assert.equal(router.currentRoute.value.path, '/auth/reset-password')
    view.app.unmount()
  }
  view = null
})

test('보내는 동안에는 두 번 보내지 않고 칸을 잠근다', async () => {
  await open('views/auth/PasswordResetView.vue', '/auth/reset-password')
  await fill()
  let release; const held = new Promise((open) => { release = open })
  next(RESET, async () => { await held; return done() })
  await submit(); await submit()
  assert.deepEqual([calls(RESET).length, inputs().every((el) => el.readonly === true || el.readonly === ''), button('바꾸는 중')?.['aria-busy']], [1, true, 'true'])
  release(); await flush()
  assert.equal(router.currentRoute.value.path, '/auth/login')
})

test('2단계 인증을 쓰는 계정이면 그때 코드 칸이 나타나 포커스를 받고, 틀리면 그 칸에 알린다. 복구 코드도 쓸 수 있다', async () => {
  await open('views/auth/PasswordResetView.vue', '/auth/reset-password')
  await fill(); next(RESET, () => reply(428, null, APP_LABEL), () => reply(400, null, WRONG_APP)); await submit()
  assert.ok(field(APP_LABEL))
  assert.deepEqual([document.activeElement === field(APP_LABEL), field(APP_LABEL)['aria-invalid'], alerts()], [true, undefined, ''])
  await submit()
  assert.deepEqual([calls(RESET).length, field(APP_LABEL)['aria-invalid']], [1, 'true'], '빈 코드는 보내지 않는다')
  await type(APP_LABEL, APP); await submit()
  assert.deepEqual([calls(RESET).at(-1), described(field(APP_LABEL)).includes(WRONG_APP), field(APP_LABEL).value], [{ email: EMAIL, resetCode: CODE, newPassword: NEXT, code: APP }, true, ''])
  button('복구 코드 쓰기').on.click({ preventDefault() {} }); await flush()
  await type('복구 코드', 'abcdefghjkmn'); await submit()
  assert.deepEqual(calls(RESET).at(-1), { email: EMAIL, resetCode: CODE, newPassword: NEXT, recoveryCode: 'abcdefghjkmn' })
  nothingLeft()
})

test('코드 칸이 나타난 뒤 이메일을 바꾸면 그 칸을 거둔다', async () => {
  await open('views/auth/PasswordResetView.vue', '/auth/reset-password')
  await fill(); next(RESET, () => reply(428, null, APP_LABEL)); await submit()
  await type('이메일', 'other@example.test')
  assert.equal(field(APP_LABEL), undefined)
  await submit()
  assert.deepEqual(calls(RESET).at(-1), { email: 'other@example.test', resetCode: CODE, newPassword: NEXT })
})

test('코드가 없는 사람에게 운영자 연락처를 보이고, 연락처가 없는 빌드면 그렇다고 알린다', async () => {
  Object.assign(O.operator, { ready: true, name: '운영자', email: 'operator@example.test' })
  await open('views/auth/PasswordResetView.vue', '/auth/reset-password')
  for (const part of ['재설정 코드가 없나요?', '가입한 이메일 주소로 운영자에게 알려 주세요. 본인 확인 뒤 임시 비밀번호를 보내요.', 'operator@example.test']) assert.ok(view.text().includes(part), part)
  const back = view.find('a').find((el) => textOf(el).includes('로그인으로 돌아가기'))
  assert.equal(back.href, '/auth/login')
  view.app.unmount(); Object.assign(O.operator, { ready: false })
  await open('views/auth/PasswordResetView.vue', '/auth/reset-password')
  assert.ok(view.text().includes('운영자 연락처가 설정되지 않았어요. 서비스를 안내한 사람에게 문의해 주세요.'))
  assert.ok(!view.text().includes('운영자에게 알려 주세요'))
})

async function temporary() {
  await open('views/auth/LoginView.vue', '/auth/login')
  await type('이메일', EMAIL); await type('비밀번호', TEMP); await submit()
}
test('임시 비밀번호로 로그인하면 로그인하지 않고 새 비밀번호를 정하는 단계가 된다. 저장하면 비밀번호 단계로 돌아온다', async () => {
  await temporary()
  assert.equal(S.session.userId, undefined)
  assert.deepEqual([view.find('h2').map(textOf), 'data-initial-focus' in field('새 비밀번호')], [[NEW_TITLE], true], '처음 포커스는 새 비밀번호 칸이 받는다')
  await type('새 비밀번호', NEXT); await type('새 비밀번호 확인', NEXT); await submit()
  assert.deepEqual(calls(TEMPORARY), [{ challenge: CHALLENGE, newPassword: NEXT }])
  assert.ok(view.text().includes('새 비밀번호로 로그인해 주세요. 재설정 코드는 새로 받아 주세요.'))
  assert.deepEqual([field('이메일').value, field('비밀번호').value, alerts()], [EMAIL, '', ''])
  nothingLeft()
  next(LOGIN, () => reply(401, null, '이메일 또는 비밀번호가 올바르지 않습니다.'))
  await type('비밀번호', NEXT); await submit()
  assert.ok(!view.text().includes('새 비밀번호로 로그인해 주세요.'), '다시 로그인하면 앞의 안내를 거둔다')
})

test('새 비밀번호 단계의 거절: 같은 비밀번호와 2단계 코드는 칸에, 확인표가 끝났으면 비밀번호부터 다시', async () => {
  await temporary()
  await type('새 비밀번호', NEXT); await type('새 비밀번호 확인', NEXT)
  next(TEMPORARY, () => reply(400, null, SAME), () => reply(428, null, APP_LABEL), () => reply(401, null, ENDED)); await submit()
  assert.deepEqual([field('새 비밀번호')['aria-invalid'], described(field('새 비밀번호')).includes(SAME), document.activeElement === field('새 비밀번호')], ['true', true, true])
  await type('새 비밀번호', NEXT + 'b'); await type('새 비밀번호 확인', NEXT + 'b')
  assert.equal(field('새 비밀번호')['aria-invalid'], undefined, '고치면 앞의 거절을 거둔다')
  await submit()
  assert.equal(document.activeElement, field(APP_LABEL))
  await type(APP_LABEL, APP); await submit()
  assert.deepEqual(calls(TEMPORARY).at(-1), { challenge: CHALLENGE, newPassword: NEXT + 'b', code: APP })
  assert.ok(field('비밀번호') && alerts().includes(ENDED))
  nothingLeft()
})

test('새 비밀번호 단계에서 답을 잃은 뒤 확인표가 끝나 있으면, 바뀌었을 수 있다고 알린다', async () => {
  await temporary()
  await type('새 비밀번호', NEXT); await type('새 비밀번호 확인', NEXT)
  next(TEMPORARY, () => { throw new TypeError('Failed to fetch') }, () => reply(401, null, ENDED)); await submit()
  assert.ok(alerts().includes(UNKNOWN) && field('새 비밀번호'))
  await submit()
  assert.ok(field('비밀번호') && alerts().includes(UNKNOWN))
})

test('비밀번호 다시 입력을 누르면 새 비밀번호와 확인표를 버린다', async () => {
  await temporary()
  await type('새 비밀번호', NEXT)
  button('비밀번호 다시 입력').on.click({ preventDefault() {} }); await flush()
  assert.equal(field('새 비밀번호'), undefined)
  await type('비밀번호', TEMP); await submit()
  assert.equal(field('새 비밀번호').value, '')
})

test('두 화면의 문구와 공개 재설정 경로의 서버 문구는 모두 사전에 있다', async () => {
  const comment = /^\s*(\/\/|\/?\*|<!--).*$/gm
  for (const file of ['views/auth/PasswordResetView.vue', 'features/auth/NewPasswordFields.vue', 'views/auth/LoginView.vue']) {
    const source = readFileSync(new URL('../src/' + file, import.meta.url), 'utf8').replace(comment, '')
    assert.deepEqual([...source.matchAll(/'([^'\n]*[가-힣][^'\n]*)'/g)].map((m) => m[1]).filter((text) => !EN[text] && !/^(이메일|비밀번호)$/.test(text)), [], file)
  }
  const java = (path) => readFileSync(new URL(`../../backend/src/main/java/kr/timebar/diary/${path}`, import.meta.url), 'utf8').replace(comment, '')
  const said = [...java('operations/PasswordRecoveryService.java').matchAll(/(?:fail\(|ErrorCode\.\w+, )"([^"]*[가-힣][^"]*)"/g), ...java('contract/PasswordRecoveryController.java').matchAll(/SignupLimiter\(20, "([^"]*)"/g)].map((m) => m[1])
  assert.ok([REFUSED, SAME, ENDED, LIMITED].every((text) => said.includes(text)), '시험의 문구는 서버와 같다')
  assert.deepEqual(said.filter((text) => !EN[text]), [])
})
