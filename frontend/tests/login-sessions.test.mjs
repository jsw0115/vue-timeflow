// 보안 화면의 로그인 목록(DEC-273·DEC-274): 이름과 시각, 하나씩 끊기, 실패와 이미 끝난 로그인, 포커스, 계정이 바뀐 뒤의 늦은 답을 검사한다.
// 한계: 가짜 DOM이라 줄바꿈·눌림 영역·포커스 링은 브라우저에서 확인한다. 끊은 로그인의 다음 요청이 401인 것은 서버의 LoginSessionHttpTest가 맡는다.
import test, { after, afterEach, before, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compile } from 'vue'
import { drawn, load, mount, startSsr, stopSsr } from './helpers/ssr.mjs'
import { translate } from '../src/features/i18n/translate.mjs'

const SECTION = 'components/account/LoginSessionList.vue', VIEW = 'views/settings/SettingsSecurityView.vue', LIST = 'GET /api/user/sessions'
const flush = async () => { for (let n = 0; n < 30; n++) await new Promise((done) => setImmediate(done)) }
const ago = (minutes) => new Date(Date.now() - minutes * 60000).toISOString()
const reply = (status, data = null, message = null) => ({ ok: status < 400, status, json: async () => ({ success: status < 400, data, message }) })
const NOW = { id: 'now', client: 'CHROME', platform: 'MACOS', signedInAt: ago(60), lastSeenAt: ago(0), current: true }
const APP = { id: 'app', client: 'APP', platform: 'IOS', signedInAt: '2026-06-10T15:30:00Z', lastSeenAt: ago(180), current: false }
const OLD = { id: 'old', client: 'OTHER', platform: 'OTHER', signedInAt: null, lastSeenAt: null, current: false }

let rows, sent, answers, views, auth, confirmState, S, parts
globalThis.fetch = async (url, { method = 'GET' } = {}) => {
  const { pathname } = new URL(String(url), 'http://test'), call = `${method} ${pathname}`
  if (pathname.startsWith('/api/user/sessions')) sent.push(call)
  if (answers[call]) return answers[call]()
  if (call === LIST) return reply(200, structuredClone(rows))
  const id = /^DELETE \/api\/user\/sessions\/(.+)$/.exec(call)?.[1]
  if (!id) return reply(200)
  if (!rows.some((row) => row.id === id)) return reply(404, null, '찾을 수 없어요.')
  rows = rows.filter((row) => row.id !== id)
  return { ok: true, status: 204, json: async () => { throw new Error('본문이 없다') } }
}
async function whole(file, components = {}) {
  const sfc = (await load(file)).default, source = readFileSync(new URL('../src/' + file, import.meta.url), 'utf8')
  const setup = (own, context) => Object.defineProperties({}, (({ __isScriptSetup, ...state }) => state)(Object.getOwnPropertyDescriptors(sfc.setup(own, context))))
  return { ...sfc, ssrRender: undefined, setup, render: compile(source.slice(source.indexOf('<template>') + 10, source.lastIndexOf('</template>'))), components }
}
before(async () => {
  await startSsr()
  auth = await load('features/auth/session.js'); S = await load('features/account/loginSessions.mjs')
  confirmState = (await load('design-system/components/tbConfirm.js')).confirmState
  const none = () => null, TbButton = await whole('design-system/components/TbButton.vue', { RouterLink: none, AppIcon: none })
  parts = { TbButton, TbBadge: await whole('design-system/components/TbBadge.vue', { AppIcon: none }), TbStateView: await whole('design-system/components/TbStateView.vue', { AppIcon: none, TbButton }) }
  await load(SECTION)
})
after(stopSsr)
const original = globalThis.document
function signIn(userId) { Object.assign(auth.session, { accessToken: userId, email: `${userId}@example.com` }); auth.session.userId = userId }
beforeEach(() => {
  rows = [NOW, APP, OLD].map((row) => ({ ...row })); sent = []; answers = {}; views = []
  const body = {}
  globalThis.document = { body, activeElement: body }
  signIn('a')
})
afterEach(() => { for (const view of views) view.app.unmount(); confirmState.resolve?.(false); auth.clearSession(); globalThis.document = original })

const all = (el) => [el, ...el.kids.flatMap(all)]
const words = (el) => all(el).map((each) => each.text).join('')
async function open() { const view = await drawn(SECTION, {}, parts); views.push(view); await flush(); return view }
const lines = (view) => view.find('li').map(words)
const button = (view, name) => view.find('button').find((el) => el['aria-label']?.startsWith(name))
/** 끊기 단추를 누르고 확인 창에 답한다. */
async function end(view, name, agreed = true) {
  const el = button(view, name)
  assert.ok(el, `단추가 없다: ${name}`)
  el.focus(); el.on.click({ preventDefault() {} }); await flush()
  const { opts } = confirmState
  confirmState.resolve(agreed); await flush()
  return opts
}

test('이름: 아는 것만 이어 붙이고, 앱과 데스크톱 앱과 모르는 로그인을 따로 부른다', () => {
  const ko = (client, platform) => S.sessionName({ client, platform }, (text) => text)
  const BROWSERS = { CHROME: 'Chrome', SAFARI: 'Safari', EDGE: 'Edge', FIREFOX: 'Firefox', SAMSUNG: 'Samsung Internet', OPERA: 'Opera', APP: '앱', DESKTOP: '데스크톱 앱' }
  const SYSTEMS = { MACOS: 'macOS', WINDOWS: 'Windows', LINUX: 'Linux', ANDROID: 'Android', IOS: 'iOS', IPADOS: 'iPadOS', CHROMEOS: 'ChromeOS' }
  for (const [client, name] of Object.entries(BROWSERS)) {
    for (const [platform, system] of Object.entries(SYSTEMS)) assert.equal(ko(client, platform), `${name} · ${system}`)
    assert.equal(ko(client, 'OTHER'), name)
  }
  assert.deepEqual([ko('OTHER', 'WINDOWS'), ko('OTHER', 'OTHER'), ko('NEW_VALUE', undefined)], ['Windows', '알 수 없는 로그인', '알 수 없는 로그인'])
  assert.equal(S.sessionName({ client: 'DESKTOP', platform: 'MACOS' }, (text) => translate(text, 'en')), 'Desktop app · macOS')
})

test('서버가 준 순서대로 한 줄씩 보이고, 지금 로그인에는 단추가 없으며, 모르는 시각은 모른다고 한다', async () => {
  const { dayBoundary } = await load('features/records/dayBoundary.mjs')
  dayBoundary.state.timeZone = 'Asia/Seoul'
  const view = await open(), [now, app, old] = lines(view)
  assert.match(now, /^Chrome · macOS지금 로그인/)
  assert.match(now, /마지막 이용 방금/)
  assert.match(app, /^앱 · iOS로그인 (2026년 )?6월 11일 · 마지막 이용 3시간 전로그아웃$/, '계정 시간대의 날짜')
  assert.match(old, /^알 수 없는 로그인로그인 시각을 확인할 수 없어요로그아웃$/)
  assert.deepEqual(view.find('button').map((el) => el['aria-label']), ['앱 · iOS 로그아웃', '알 수 없는 로그인 로그아웃'])
  dayBoundary.state.timeZone = ''
})

test('배포 전부터 있던 로그인은 로그인 시각만 비고 마지막 이용은 보인다', async () => {
  rows = [NOW, { ...OLD, client: 'SAFARI', platform: 'IOS', lastSeenAt: ago(5) }]
  assert.match(lines(await open())[1], /로그인 시각을 확인할 수 없어요 · 마지막 이용 5분 전/)
})

test('확인 창을 취소하면 보내지 않고, 확인하면 그 줄만 빠지며 다음 줄의 단추로 포커스가 간다', async () => {
  const view = await open()
  const asked = await end(view, '앱', false)
  assert.deepEqual([asked.tone, asked.title, asked.description, asked.confirmLabel], ['destructive', '이 로그인을 끊을까요?', '다시 쓰려면 그곳에서 로그인해야 해요.', '로그아웃'])
  assert.deepEqual([sent, lines(view).length], [[LIST], 3])
  await end(view, '앱')
  assert.deepEqual([sent.at(-1), lines(view).length], ['DELETE /api/user/sessions/app', 2])
  assert.match(view.text(), /앱 · iOS 로그인을 끊었어요\./)
  assert.equal(document.activeElement, button(view, '알 수 없는'))
  await end(view, '알 수 없는')
  assert.equal(words(document.activeElement), '로그인 목록', '남은 단추가 없으면 구역 제목')
})

test('보내는 동안 그 줄만 기다리고, 다른 줄은 그대로 누를 수 있다', async () => {
  const view = await open()
  let release
  answers['DELETE /api/user/sessions/app'] = () => new Promise((done) => { release = done })
  await end(view, '앱')
  assert.deepEqual(view.find('button').map((el) => el['aria-busy']), ['true', undefined])
  await end(view, '알 수 없는')
  assert.equal(lines(view).length, 2)
  release(reply(200)); await flush()
  assert.equal(lines(view).length, 1)
})

test('이미 끝난 로그인(404)이면 목록을 다시 읽고, 그 밖의 실패는 그 줄 아래에 이유를 남긴다', async () => {
  const view = await open()
  rows = rows.filter((row) => row.id !== 'app')
  await end(view, '앱')
  assert.deepEqual([sent.at(-1), lines(view).length], [LIST, 2])
  assert.match(view.text(), /이미 끝난 로그인이라 목록을 다시 불러왔어요\./)
  for (const [answer, reason] of [[() => reply(500, null, '서버 오류가 났어요.'), /서버 오류가 났어요\./], [() => { throw new TypeError('Failed to fetch') }, /서버에 연결하지 못했습니다\./]]) {
    answers['DELETE /api/user/sessions/old'] = answer
    await end(view, '알 수 없는')
    assert.match(lines(view)[1], reason)
  }
  delete answers['DELETE /api/user/sessions/old']
  await end(view, '알 수 없는')
  assert.equal(lines(view).length, 1)
})

test('읽지 못했거나 목록이 비었으면 오류로 알리고 다시 시도할 수 있다', async () => {
  for (const answer of [() => reply(500), () => reply(200, []), () => reply(200, null)]) {
    answers[LIST] = answer
    const view = await open()
    assert.match(view.text(), /로그인 목록을 불러오지 못했어요/)
    delete answers[LIST]
    view.find('button')[0].on.click({ preventDefault() {} }); await flush()
    assert.equal(lines(view).length, 3)
    view.app.unmount(); views = []
    signIn('b'); signIn('a')
  }
})

test('계정이 바뀌면 앞 계정의 줄을 바로 비우고, 늦게 온 답도 버린다. 확인 창이 떠 있었으면 보내지 않는다', async () => {
  const view = await open()
  button(view, '앱').on.click({ preventDefault() {} }); await flush()
  signIn('b')
  assert.deepEqual(S.loginSessions.rows, [])
  confirmState.resolve(true); await flush()
  assert.ok(!sent.some((call) => call.startsWith('DELETE')))
  let release
  answers[LIST] = () => new Promise((done) => { release = done })
  const reading = S.loadLoginSessions(); await flush()
  signIn('c'); release(reply(200, [NOW, APP])); await reading
  assert.deepEqual(S.loginSessions.rows, [])
})

test('로그인하지 않았으면 그리지도 읽지도 않는다', async () => {
  auth.clearSession(); sent = []
  const view = await open()
  assert.deepEqual([view.text(), sent], ['', []])
})

test('보안 화면: 로그인 목록, 재설정 코드, 로그아웃, 회원 탈퇴 순서이고 시연 구역이 없다', async () => {
  const source = readFileSync(new URL('../src/' + VIEW, import.meta.url), 'utf8')
  assert.match(source, /<LoginSessionList :key="session\.userId" \/>\s*<ResetCodeSection :key="session\.userId" \/>\s*<SignOutSection \/>\s*<WithdrawalSection :key="session\.userId" \/>\s*<\/section>/)
  const { html } = await mount(VIEW)
  for (const gone of ['새 기기 로그인 알림', '자동 로그아웃', '소셜', '시연', '저장하기', '기기 목록']) assert.ok(!html.includes(gone), gone)
})
