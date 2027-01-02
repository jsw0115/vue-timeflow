// 사용자 관리의 임시 비밀번호 발급: 단추가 보이는 조건, 본인 확인 자료, 발급을 막는 때, 오류 자리, 닫은 뒤 값이 남지 않는지, 포커스를 검사한다(DEC-344·345·347).
import test, { after, afterEach, before, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compile, h, onScopeDispose } from 'vue'
import { drawn, load, startSsr, stopSsr } from './helpers/ssr.mjs'
import { EN } from '../src/features/i18n/dictionary.mjs'

const ME = 'admin1', PASSWORD = 'fake-password-1', VALUE = 'FAKE-TEMP-ABCD-2345', LIST = 'GET /api/admin/users?page=0&size=100'
const CHECK = (id) => `GET /api/admin/users/${id}/recovery-check`, ISSUE = (id) => `POST /api/admin/users/${id}/temporary-password`
const ISSUE_LABEL = '임시 비밀번호', UNSUSPEND_LABEL = '정지 해제하고 임시 비밀번호', SEND = '발급하기', SEND_UNSUSPEND = '정지 해제하고 발급하기'
const TITLE = (id) => `‘이름-${id}’에게 임시 비밀번호를 발급할까요?`
const LOST = '발급했는지 확인하지 못했어요. 다시 발급해 주세요. 앞에서 발급된 값이 있으면 쓸 수 없게 돼요.'
const LOCKED = '현재 비밀번호를 여러 번 틀려 임시 비밀번호 발급을 잠시 막았어요. 15분 뒤에 다시 시도해 주세요.'

// ── 저장소에 쓴 것을 모두 적어 둔다 ──
let writes = []
const storage = () => { const map = new Map(); return { getItem: (key) => map.get(key) ?? null, setItem: (key, value) => { writes.push(`${key}=${value}`); map.set(key, String(value)) }, removeItem: (key) => { map.delete(key) } } }
globalThis.sessionStorage = storage()
Object.defineProperty(globalThis, 'localStorage', { value: storage(), configurable: true, writable: true })

// ── 가짜 서버 ──
const row = (id, over) => ({ id, name: `이름-${id}`, email: `${id}@example.test`, role: 'USER', roles: [], status: 'ACTIVE', closed: false, createdAt: '2026-12-01T00:00:00Z', ...over })
const PEOPLE = () => [
  row(ME, { role: 'ADMIN', roles: ['SUPER_ADMIN'] }), row('ops', { role: 'ADMIN', roles: ['ADMIN_OPS'] }), row('old', { role: 'ADMIN' }),
  row('active'), row('mentor', { roles: ['MENTOR'] }), row('stopped', { status: 'SUSPENDED' }), row('closed', { closed: true }), row('gone', { status: 'DELETED' }),
]
const MATERIAL = {
  lastLoginAt: '2026-12-30T01:02:00Z', blockedUntil: null,
  sessions: [{ client: 'CHROME', platform: 'MACOS', signedInAt: '2026-12-20T00:00:00Z', lastSeenAt: '2026-12-30T01:02:00Z' }, { client: null, platform: null, signedInAt: null, lastSeenAt: null }],
}
let people, sent, answers, copied
const reply = (status, data = null, message = null) => new Response(JSON.stringify({ success: status < 400, data, message }), { status })
const calls = (call) => sent.filter((each) => each.call === call)
/** 다음 그 요청의 답을 정한다. 정하지 않으면 성공이다. */
const next = (call, answer) => (answers[call] ??= []).push(answer)
globalThis.fetch = async (url, { method = 'GET', body } = {}) => {
  const call = `${method} ${url}`
  sent.push({ call, given: body ? JSON.parse(body) : undefined })
  const answer = answers[call]?.shift()
  if (answer) return answer()
  if (call === LIST) return reply(200, { items: people, total: people.length })
  if (call.endsWith('/recovery-check')) return reply(200, MATERIAL)
  if (call.endsWith('/temporary-password')) return reply(200, { temporaryPassword: VALUE, expiresAt: '2027-01-03T03:04:00Z' })
  return reply(200, [])
}

// ── 화면: 진짜 template을 흉내 낸 DOM에 그리고, 입력하고 누른다(admin-two-factor.test.mjs와 같은 방식) ──
const none = { render: () => null }
async function whole(file, components = {}) {
  const sfc = (await load(file)).default, source = readFileSync(new URL('../src/' + file, import.meta.url), 'utf8')
  const setup = (own, context) => { const { __isScriptSetup, ...state } = Object.getOwnPropertyDescriptors(sfc.setup(own, context)); return Object.defineProperties({}, state) }
  return { ...sfc, ssrRender: undefined, setup, render: compile(source.slice(source.indexOf('<template>') + 10, source.lastIndexOf('</template>'))), components }
}
/** 진짜 창처럼 닫힐 때 연 단추로 포커스를 돌려준다. 사라진 단추는 포커스를 받지 못한다. */
function returnFocus() {
  const opener = document.activeElement
  onScopeDispose(() => { let top = opener; while (top?.up) top = top.up; if (top?.tag === 'root' && !opener.disabled) opener.focus() })
}
const TbModal = { props: ['title', 'size', 'dirty'], emits: ['close'], setup: (props, { slots, emit }) => (returnFocus(), () => h('dialog', { title: props.title, onClose: () => emit('close') }, [h('h2', props.title), slots.default?.(), slots.footer?.()])) }
const inside = (el) => [el, ...el.kids.flatMap(inside)]
const textOf = (el) => inside(el).map((each) => each.text).join('')
const flush = async () => { for (let n = 0; n < 30; n++) await new Promise(setImmediate) }
// 창은 발급한 값이 보인 직후의 닫기를 잠깐 받지 않는다. 그 시간이 지난 것으로 한다
let skipped = 0
const clock = performance.now.bind(performance)
performance.now = () => clock() + skipped
const later = () => { skipped += 1000 }

let S, A, L, parts, view
/** 이름이 label인 단추. 막힌 까닭을 읽어 주는 숨은 글은 이름이 아니다. */
const nameOf = (el) => (el.hidden === '' || el.hidden === true ? '' : el.text + el.kids.map(nameOf).join(''))
const exact = (label, root = view.root) => inside(root).filter((el) => el.tag === 'button' && nameOf(el).trim() === label)
const box = () => view.find('dialog')[0]
const within = (tag) => inside(box()).filter((el) => el.tag === tag)
const field = () => within('input').find((el) => el.type === 'password')
const discard = () => within('input').find((el) => el.type === 'checkbox')
const alerts = () => inside(box()).filter((el) => el.role === 'alert').map(textOf).join(' ')
const describes = (el) => (el['aria-describedby'] ?? '').split(' ').map((id) => inside(box()).find((each) => each.id === id)).map((each) => textOf(each)).join(' ')
async function press(label) { const el = exact(label, box())[0]; assert.ok(el, `단추가 없다: ${label}`); el.on.click({ preventDefault() {} }); await flush() }
async function type(value) { const el = field(); el.value = value; el.on.input({ target: el }); await flush() }
async function enter() { within('form')[0].on.submit({ preventDefault() {} }); await flush() }
async function tick(on) { const el = discard(); el.checked = on; el.on.change({ target: el }); await flush() }
/** id의 발급 단추를 누른다. 화면의 줄 순서는 PEOPLE 그대로다. */
async function open(id) {
  const button = view.find('button').find((el) => String(el.class).includes('user-temporary') && el.up.kids.some((each) => each['data-user'] === id))
  button.focus(); button.on.click(); await flush()
  return button
}

before(async () => {
  await startSsr()
  S = await load('features/auth/session.js'); A = await load('features/admin/admin.js'); L = await load('store/locale.js')
  const base = { AppIcon: none, TbIconButton: none, RouterLink: none, ListFilterBar: none, TbModal }
  for (const name of ['TbButton', 'TbField', 'TbBanner', 'TbStateView']) base[name] = await whole(`design-system/components/${name}.vue`, { ...base })
  base.TemporaryPassword = await whole('features/admin/TemporaryPassword.vue', { ...base })
  parts = base
  await load('views/admin/AdminUsersView.vue')
})
after(stopSsr)
beforeEach(async () => {
  people = PEOPLE(); sent = []; answers = {}; copied = []
  const body = {}
  globalThis.document = { body, activeElement: body, documentElement: {}, title: '', getElementById: () => null, querySelector: () => null,
    // `.class`와 `.class[data-user="id"]`만 안다
    querySelectorAll: (selector) => { const [, name, id] = selector.match(/^\.([\w-]+)(?:\[data-user="(.+)"\])?$/) ?? []; return view.find('button').filter((el) => name && String(el.class).split(' ').includes(name) && (!id || el['data-user'] === id)) } }
  Object.defineProperty(globalThis, 'navigator', { value: { clipboard: { writeText: async (text) => { copied.push(text) } } }, configurable: true })
  globalThis.Document = class {}; globalThis.ShadowRoot = class {}
  Object.assign(S.session, { accessToken: 'token', refreshToken: 'refresh', userId: ME })
  A.adminAccess.roles = ['SUPER_ADMIN']; A.twoFactorStatus.enabled = true
  view = await drawn('views/admin/AdminUsersView.vue', {}, parts)
  await flush()
  sent = []; writes = []
})
afterEach(() => { view.app.unmount(); A.adminVerify.open = false; A.adminVerify.done = false; L.setBodyLocale('ko'); S.clearSession(); delete globalThis.document })

test('최고 관리자에게만, 관리자가 아닌 활성·정지 계정에만 단추가 있다', async () => {
  const owners = (label) => exact(label).map((el) => el.up.kids.find((each) => each['data-user'])?.['data-user'])
  assert.deepEqual([owners(ISSUE_LABEL), owners(UNSUSPEND_LABEL)], [['active', 'mentor'], ['stopped']], '자기·관리자·닫힌·삭제한 계정에는 없다')
  A.adminAccess.roles = ['ADMIN_OPS']; await flush()
  assert.deepEqual([owners(ISSUE_LABEL), owners(UNSUSPEND_LABEL)], [[], []])
})

test('창을 열면 확인 자료를 한 번 읽어 보이고, 안내와 현재 비밀번호 칸을 둔다', async () => {
  await open('active')
  assert.deepEqual([box().title, calls(CHECK('active')).length], [TITLE('active'), 1])
  const text = textOf(box())
  for (const part of ['가입한 이메일로 온 요청인지 먼저 확인해 주세요. 모든 기기에서 로그아웃돼요.', '마지막 로그인', 'Chrome · macOS', '알 수 없는 로그인', '로그인 시각을 확인할 수 없어요', '2026년']) assert.ok(text.includes(part), part)
  assert.ok(!text.includes('이용 규칙 위반으로 정지한 계정이면'))
  assert.deepEqual([field().autocomplete, field().value, Boolean(discard().checked), Boolean(discard().disabled)], ['current-password', '', false, false])
  assert.ok(inside(box()).some((el) => 'data-initial-focus' in el), '처음 포커스를 받을 곳이 있다')
})

test('맞춰 볼 자료가 없으면 없다고 보인다', async () => {
  next(CHECK('active'), () => reply(200, { lastLoginAt: null, sessions: [], blockedUntil: null }))
  await open('active')
  assert.match(textOf(box()), /로그인한 기록이 없어요/)
  assert.match(textOf(box()), /남아 있는 로그인 기록이 없어요\./)
})

test('발급하면 값과 만료 시각을 한 번 보이고, 닫으면 어디에도 남지 않으며 연 단추로 돌아간다', async () => {
  const opener = await open('active')
  await tick(true); await type(` ${PASSWORD} `); await press(SEND)
  assert.deepEqual(calls(ISSUE('active')).map((each) => each.given), [{ currentPassword: ` ${PASSWORD} `, discardPassword: true }], '비밀번호의 공백을 자르지 않는다')
  const shown = textOf(box())
  for (const part of [VALUE, '24시간 안에 한 번 쓸 수 있어요.', '2027년', '이 창을 닫으면 다시 볼 수 없어요. 가입한 이메일 주소로만 보내 주세요.']) assert.ok(shown.includes(part), part)
  assert.deepEqual([within('input').length, inside(box()).includes(document.activeElement)], [0, true], '누른 단추가 사라지면 창 안의 안내가 포커스를 받는다')
  await press('복사')
  assert.deepEqual([copied, textOf(box()).includes('복사했어요')], [[VALUE], true])
  later(); box().on.close(); await flush()
  assert.deepEqual([box(), view.text().includes(VALUE), document.activeElement === opener], [undefined, false, true])
  await open('active')
  assert.deepEqual([textOf(box()).includes(VALUE), field().value, Boolean(discard().checked)], [false, '', false], '다시 열면 처음부터다')
  const { accessToken, refreshToken, userId } = S.session
  assert.ok(![...writes, JSON.stringify({ accessToken, refreshToken, userId }), ...sent.map((each) => JSON.stringify(each))].some((text) => text.includes(VALUE)), '저장소·주소·요청에 값이 없다')
})

test('복사하지 못하면 직접 고르라고 알린다', async () => {
  navigator.clipboard.writeText = async () => { throw new Error('denied') }
  await open('active'); await type(PASSWORD); await press(SEND); await press('복사')
  assert.match(textOf(box()), /복사하지 못했어요\. 글을 직접 골라 복사해 주세요\./)
})

test('정지 계정은 폐기를 켠 채 고정하고 정지 해제와 함께 보낸다. 끝나면 목록의 상태가 바뀐다', async () => {
  await open('stopped')
  assert.deepEqual([Boolean(discard().checked), Boolean(discard().disabled)], [true, true])
  assert.match(textOf(box()), /이용 규칙 위반으로 정지한 계정이면 발급하지 마세요\./)
  people = people.map((each) => (each.id === 'stopped' ? { ...each, status: 'ACTIVE' } : each))
  await type(PASSWORD); await press(SEND_UNSUSPEND)
  assert.deepEqual(calls(ISSUE('stopped')).map((each) => each.given), [{ currentPassword: PASSWORD, discardPassword: true, unsuspend: true }])
  assert.ok(textOf(box()).includes(VALUE), '목록을 다시 불러와도 값은 그대로 보인다')
  assert.deepEqual([exact(UNSUSPEND_LABEL).length, calls(LIST).length], [0, 1])
  later(); await press('닫기')
  assert.equal(textOf(document.activeElement).trim(), ISSUE_LABEL, '이름이 바뀐 같은 단추로 돌아간다')
})

test('목록에서 줄이 사라지면 남은 단추로, 줄이 남고 단추가 사라지면 같은 줄로 포커스가 간다', async () => {
  await open('active')
  people = people.map((each) => (each.id === 'active' ? { ...each, role: 'ADMIN', roles: ['ADMIN_OPS'] } : each))
  await type(PASSWORD); await press(SEND); later(); await press('닫기')
  assert.equal(document.activeElement['data-user'], 'active')
  await open('mentor')
  people = people.filter((each) => each.id !== 'mentor')
  await type(PASSWORD); await press(SEND)
  assert.ok(textOf(box()).includes(VALUE))
  later(); await press('닫기')
  assert.equal(textOf(document.activeElement).trim(), UNSUSPEND_LABEL)
})

test('72시간이 지나지 않았으면 할 수 있는 시각을 한국어와 영어로 보이고, 단추와 Enter로 보내지 않는다', async () => {
  const until = '2027-01-04T05:06:07Z'
  next(CHECK('active'), () => reply(200, { ...MATERIAL, blockedUntil: until }))
  await open('active')
  const time = (locale) => new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeStyle: 'short' }).format(new Date('2027-01-04T05:07:00Z')) // 적힌 시각에는 할 수 있게 분을 올린다
  assert.ok(textOf(box()).includes(`2단계 인증 초기화나 임시 비밀번호 발급 뒤 72시간이 지나야 해요. ${time('ko-KR')}부터 할 수 있어요.`))
  assert.equal(exact(SEND, box())[0]?.['aria-disabled'], 'true')
  await type(PASSWORD); await press(SEND); await enter()
  assert.deepEqual(calls(ISSUE('active')), [])
  L.setBodyLocale('en'); await flush()
  assert.ok(textOf(box()).includes(`Wait 72 hours after a two-step reset or temporary password. Available from ${time('en-US')}.`))
})

test('확인 자료를 읽는 동안과 읽지 못했을 때는 보내지 않고, 다시 시도할 수 있다', async () => {
  let release; const held = new Promise((done) => { release = done })
  next(CHECK('active'), async () => { await held; return reply(500, null, '서버 오류예요.') })
  await open('active')
  await type(PASSWORD); await press(SEND); await enter()
  release(); await flush()
  assert.ok(alerts().includes('확인 자료를 불러오지 못했어요'))
  await press(SEND); await enter()
  assert.deepEqual([calls(ISSUE('active')), exact(SEND, box())[0]['aria-disabled']], [[], 'true'])
  exact('다시 시도', box())[0].focus(); await press('다시 시도')
  assert.deepEqual([calls(CHECK('active')).length, inside(box()).includes(document.activeElement), alerts()], [2, true, ''], '단추가 사라져도 포커스는 창 안에 있다')
  await type(PASSWORD); await press(SEND)
  assert.ok(textOf(box()).includes(VALUE))
})

test('빈 비밀번호는 보내지 않고, 틀림과 잠김은 칸의 오류로, 그 밖의 거절은 따로 보인다', async () => {
  await open('active')
  for (const empty of ['', '   ']) {
    await type(empty); await press(SEND)
    assert.deepEqual([calls(ISSUE('active')), field()['aria-invalid'], describes(field()).includes('현재 비밀번호를 입력해주세요.')], [[], 'true', true])
  }
  for (const [status, message] of [[400, '비밀번호가 맞지 않아요.'], [403, LOCKED]]) {
    next(ISSUE('active'), () => reply(status, null, message)); await type(PASSWORD); await press(SEND)
    assert.deepEqual([field()['aria-invalid'], describes(field()).includes(message), field().value, alerts()], ['true', true, '', ''], message)
  }
  for (const [status, message, seen = message] of [[409, '관리자 계정에는 임시 비밀번호를 발급할 수 없어요. 관리자 역할을 먼저 빼 주세요.'], [403, '접근 권한이 없습니다.', '이 계정에는 관리자 권한이 없어요.'], [404, '요청한 리소스를 찾을 수 없습니다.']]) {
    next(ISSUE('active'), () => reply(status, null, message)); await type(PASSWORD); await press(SEND)
    assert.deepEqual([alerts().includes(seen), field()['aria-invalid'], field().value], [true, undefined, ''], message)
  }
  assert.equal(calls(CHECK('active')).length, 1, '거절됐다고 확인 자료를 저절로 다시 읽지 않는다')
})

test('값이 보인 직후에 이어진 누름과 Esc로는 닫히지 않고, 잠깐 뒤에는 닫힌다', async () => {
  await open('active'); await type(PASSWORD); await press(SEND)
  await press('닫기'); box().on.close(); await flush()
  assert.ok(box() && textOf(box()).includes(VALUE), '값을 보기 전에 사라지지 않는다')
  later(); await press('닫기')
  assert.equal(box(), undefined)
})

test('보내는 동안에는 두 번 보내지 않고 닫히지 않는다', async () => {
  await open('active')
  let release; const held = new Promise((done) => { release = done })
  next(ISSUE('active'), async () => { await held; return reply(200, { temporaryPassword: VALUE, expiresAt: '2027-01-03T03:04:00Z' }) })
  await type(PASSWORD); await enter(); await enter(); await press('발급하는 중'); await press('취소')
  box().on.close(); await flush()
  assert.deepEqual([calls(ISSUE('active')).length, Boolean(box()), Boolean(field().readonly), Boolean(discard().disabled)], [1, true, true, true])
  release(); await flush()
  assert.ok(textOf(box()).includes(VALUE))
})

test('답을 받지 못하면 다시 발급하라고 알리고, 그사이 풀린 계정은 정지 해제 없이 다시 보낸다', async () => {
  for (const lost of [() => { throw new TypeError('Failed to fetch') }, () => reply(504, null, '30초'), () => reply(500, null, '서버 오류예요.')]) {
    people = PEOPLE(); await open('stopped')
    next(ISSUE('stopped'), () => { people = people.map((each) => (each.id === 'stopped' ? { ...each, status: 'ACTIVE' } : each)); return lost() })
    await type(PASSWORD); await press(SEND_UNSUSPEND)
    assert.deepEqual([alerts().includes(LOST), field().value, exact(SEND, box()).length], [true, '', 1])
    await type(PASSWORD); await press(SEND)
    assert.deepEqual([calls(ISSUE('stopped')).at(-1).given.unsuspend, textOf(box()).includes(VALUE)], [undefined, true])
    later(); await press('닫기')
    people = PEOPLE(); view.app.unmount(); view = await drawn('views/admin/AdminUsersView.vue', {}, parts); await flush()
  }
})

test('답과 목록을 모두 받지 못했어도 다음 거절에서 목록을 읽어, 지금 상태에 맞게 다시 보낸다', async () => {
  await open('stopped')
  next(ISSUE('stopped'), () => { people = people.map((each) => (each.id === 'stopped' ? { ...each, status: 'ACTIVE' } : each)); throw new TypeError('Failed to fetch') })
  next(LIST, () => { throw new TypeError('Failed to fetch') })
  await type(PASSWORD); await press(SEND_UNSUSPEND)
  assert.ok(alerts().includes(LOST))
  const REFUSED = '정지 해제는 정지한 계정에, 기존 비밀번호 폐기와 함께만 할 수 있어요.'
  next(ISSUE('stopped'), () => reply(400, null, REFUSED))
  await type(PASSWORD); await press(SEND_UNSUSPEND)
  assert.deepEqual([alerts().includes(REFUSED), exact(SEND, box()).length], [true, 1])
  assert.deepEqual([Boolean(discard().checked), Boolean(discard().disabled)], [true, false], '폐기는 켜진 채 남고, 직접 끌 수 있다')
  await type(PASSWORD); await press(SEND)
  assert.deepEqual([calls(ISSUE('stopped')).at(-1).given, textOf(box()).includes(VALUE)], [{ currentPassword: PASSWORD, discardPassword: true }, true])
})

test('창을 연 사이 정지된 계정이면 거절을 받은 뒤 정지 해제하고 발급하는 모양으로 바뀐다', async () => {
  await open('active')
  const REFUSED = '정지한 계정이에요. 정지를 풀면서 발급해 주세요.'
  next(ISSUE('active'), () => { people = people.map((each) => (each.id === 'active' ? { ...each, status: 'SUSPENDED' } : each)); return reply(409, null, REFUSED) })
  await type(PASSWORD); await press(SEND)
  assert.deepEqual([alerts().includes(REFUSED), exact(SEND_UNSUSPEND, box()).length, Boolean(discard().checked), Boolean(discard().disabled)], [true, 1, true, true])
})

test('428이면 다시 확인하는 창을 열고 이 창은 그대로 둔다. 확인하면 까닭을 지우고 다시 누를 수 있다', async () => {
  const AGAIN = '코드를 한 번 더 확인해 주세요'
  next(CHECK('active'), () => reply(428, null, AGAIN))
  await open('active')
  assert.deepEqual([A.adminVerify.open, alerts().includes(AGAIN)], [true, true])
  A.adminVerify.done = true; await flush()
  assert.deepEqual([alerts().includes(AGAIN), exact('다시 시도', box()).length, calls(CHECK('active')).length], [false, 1, 1], '저절로 다시 보내지 않는다')
  A.adminVerify.open = A.adminVerify.done = false
  await press('다시 시도')
  next(ISSUE('active'), () => reply(428, null, AGAIN))
  await type(PASSWORD); await press(SEND)
  assert.deepEqual([A.adminVerify.open, alerts().includes(AGAIN), calls(ISSUE('active')).length], [true, true, 1])
  A.adminVerify.done = true; await flush()
  assert.deepEqual([alerts(), Boolean(box())], ['', true])
})

test('창과 서버의 문구는 모두 사전에 있고, 잠김 문구는 서버가 만드는 것과 같다', async () => {
  const source = readFileSync(new URL('../src/features/admin/TemporaryPassword.vue', import.meta.url), 'utf8').replace(/^\s*(\/\/|\/?\*|<!--).*$/gm, '')
  assert.deepEqual([...source.matchAll(/'([^'\n]*[가-힣][^'\n]*)'/g)].map((m) => m[1]).filter((text) => !EN[text]), [])
  const java = readFileSync(new URL('../../backend/src/main/java/kr/timebar/diary/operations/AdminService.java', import.meta.url), 'utf8')
  const part = java.match(/public Map<String,Object> issueTemporaryPassword[\s\S]*?\/\*\* 2단계 인증 초기화와/)[0]
  const refusals = [...part.matchAll(/(?:CONFLICT, |fail\()"([^"]*[가-힣][^"]*)"/g)].map((m) => m[1])
  assert.equal(refusals.length, 5)
  const left = java.match(/"(임시 비밀번호가 남아 있는 계정이에요\.[^"]*)"/)[1]
  assert.ok(java.includes('confirmPassword(actor, body, "임시 비밀번호 발급")'))
  const { PASSWORD_REFUSALS } = await load('features/admin/adminClient.mjs')
  assert.ok(PASSWORD_REFUSALS.includes(LOCKED))
  assert.deepEqual([...refusals, left, ...PASSWORD_REFUSALS].filter((text) => !EN[text]), [])
})

const PUT = (id) => `PUT /api/admin/users/${id}`
const rowButton = (label, id) => exact(label).find((el) => el.up.kids.some((each) => each['data-user'] === id))

test('서버가 받아들이면 목록을 다시 읽기 전에 비밀번호 값을 비운다', async () => {
  let seen
  rowButton('2단계 인증 초기화', 'ops').on.click(); await flush()
  await type(PASSWORD)
  next(LIST, () => { seen = view.app._instance.setupState.password; return reply(200, { items: people, total: people.length }) })
  await press('초기화')
  assert.equal(seen, '')
})

test('목록이 낡아 비밀번호가 필요하다는 답을 받으면 목록을 새로 읽고 비밀번호 창으로 다시 묻는다', async () => {
  const { confirmState } = await load('design-system/components/tbConfirm.js')
  next(PUT('stopped'), () => { people = people.map((each) => (each.id === 'stopped' ? { ...each, role: 'ADMIN', roles: ['ADMIN_OPS'] } : each)); return reply(400, null, 'currentPassword를 입력해주세요.') })
  rowButton('정지 해제', 'stopped').on.click(); await flush()
  confirmState.resolve(true); await flush()
  assert.equal(calls(LIST).length, 1)
  assert.equal(box()?.title, '이름-stopped님을 활성 상태로 바꿀까요?')
  assert.ok(describes(field()).includes('현재 비밀번호를 입력해주세요.'))
  assert.ok(!view.text().includes('currentPassword'))
  await type(PASSWORD); await press('상태 바꾸기')
  assert.deepEqual(calls(PUT('stopped')).map((each) => each.given), [{ status: 'ACTIVE' }, { status: 'ACTIVE', currentPassword: PASSWORD }])
  assert.equal(box(), undefined)
})

test('72시간 거절 문구는 서버가 적은 시각을 그대로 넣어 영어로도 보인다', async () => {
  const REFUSAL = '2단계 인증 초기화나 임시 비밀번호 발급 뒤 72시간이 지나야 해요. 1월 4일 14:07부터 할 수 있어요.'
  for (const [opening, confirm] of [[() => open('active'), SEND], [async () => { rowButton('2단계 인증 초기화', 'ops').on.click(); await flush() }, '초기화']]) {
    L.setBodyLocale('ko')
    await flush()
    next(ISSUE('active'), () => reply(409, null, REFUSAL))
    next('POST /api/admin/users/ops/2fa-reset', () => reply(409, null, REFUSAL))
    await opening(); await type(PASSWORD); await press(confirm)
    assert.ok(alerts().includes(REFUSAL), alerts())
    L.setBodyLocale('en'); await flush()
    assert.ok(alerts().includes('Wait 72 hours after a two-step reset or temporary password. Available from January 4 at 2:07 PM.'), alerts())
    box().on.close(); await flush()
  }
})
