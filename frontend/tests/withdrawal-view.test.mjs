// 회원 탈퇴 화면과 안내 줄(탈퇴 설계 4·5절): 비밀번호와 확인을 거쳐야 신청되고, 유예 중 취소, 시간 초과 뒤 다시 읽기, 계정이 바뀐 뒤의 늦은 응답을 검사한다.
// 한계: 가짜 DOM이 없어 포커스 이동·입력 크기·눌림 영역은 브라우저에서 확인한다. 처리기는 SSR로 붙인 뒤 setupState로 직접 부른다.
import test, { before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startSsr, stopSsr, load, render, mount } from './helpers/ssr.mjs'

const SECTION = 'components/account/WithdrawalSection.vue', BANNER = 'components/account/WithdrawalBanner.vue', PATH = '/api/user/withdrawal'
const NONE = { requestedAt: null, closesAt: null }
// 뉴욕은 21일, 협정 세계시와 서울은 22일이다. 기기 시간대가 어디든 계정 시간대로 그렸는지 구분된다
const PENDING = { requestedAt: '2026-12-23T02:30:00Z', closesAt: '2027-01-22T02:30:00Z' }
const read = (file) => readFileSync(new URL('../src/' + file, import.meta.url), 'utf8')
const text = (html) => html.replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
const flush = async () => { for (let n = 0; n < 12; n++) await new Promise((done) => setImmediate(done)) }

// ── 가짜 서버: 계정마다 신청 상태를 갖고, before로 답을 붙잡거나 오류를 낸다 ──
let rows, calls, intercept, twoFactor
const reply = (status, data, message = '') => ({ status, ok: status < 400, json: async () => ({ success: status < 400, data, message }) })
globalThis.fetch = async (url, { method = 'GET', body, headers } = {}) => {
  const { pathname } = new URL(String(url), 'http://test')
  if (pathname === '/api/user/profile') return reply(200, { nickname: '홍길동', timeZone: 'America/New_York', extra: {} })
  if (pathname === '/api/user/2fa' && twoFactor !== undefined) return reply(200, { enrolled: twoFactor, required: twoFactor, available: true, managedByAdmin: false, recoveryLeft: 7, locked: false })
  if (pathname !== PATH) return reply(200, null)
  const who = headers.Authorization.slice(7)
  calls.push({ who, method, body: body ? JSON.parse(body) : undefined })
  const answered = await intercept?.({ who, method })
  if (answered) return answered
  if (method === 'POST') {
    if (JSON.parse(body).password !== 'right-pw') return reply(400, null, '비밀번호가 맞지 않아요.')
    rows[who] ??= PENDING
  }
  if (method === 'DELETE') delete rows[who]
  return reply(200, rows[who] ?? NONE)
}
const sent = (method) => calls.filter((call) => call.method === method)
const timeout = () => { throw Object.assign(new Error('30초 동안 응답이 없어 서버에 반영됐는지 알 수 없어요.'), { status: 504, timeout: true }) }
/** 고른 요청의 답을 열 때까지 붙잡는다. 서버는 요청을 받은 때의 값으로 답한다. */
function hold(match) {
  let open
  const wait = new Promise((done) => { open = done })
  intercept = async (call) => { if (!match(call)) return; const row = rows[call.who] ?? NONE; await wait; return call.method === 'GET' ? reply(200, row) : undefined }
  return async () => { open(); await flush() }
}

async function signIn(userId) {
  const { session } = await load('features/auth/session.js')
  Object.assign(session, { accessToken: userId, email: `${userId}@example.com` })
  session.userId = userId
}
const state = async () => (await load('features/account/withdrawal.mjs')).withdrawal
const banner = () => render(BANNER)
/** 읽기 실패 화면. 섹션은 열릴 때 다시 읽으므로, 보내는 중으로 두어 다시 읽지 않은 상태를 그린다. */
async function failedSection() {
  const w = await state()
  assert.equal(w.status, 'error')
  w.busy = true
  try { return await render(SECTION) } finally { w.busy = false }
}
/** 섹션을 붙이고 비밀번호를 넣어 신청을 누른다. 확인 창이 열린 채로 돌려준다. */
async function press(password = 'right-pw', code) {
  const { vm } = await mount(SECTION)
  await flush()
  vm.password = password
  if (code) vm.entry = code
  const done = vm.request()
  const { confirmState } = await load('design-system/components/tbConfirm.js')
  return { vm, done, confirm: confirmState }
}

before(startSsr)
after(stopSsr)
beforeEach(async () => {
  rows = {}; calls = []; intercept = null; twoFactor = undefined
  await load('features/account/withdrawal.mjs')
  await signIn(undefined); await signIn('a'); await flush()
})

test('로그인하지 않으면 요청하지 않고 아무것도 보이지 않는다', async () => {
  await signIn(undefined); calls = []
  assert.doesNotMatch(await render(SECTION), /회원 탈퇴/)
  assert.doesNotMatch(await banner(), /tb-banner/)
  await flush()
  assert.deepEqual(calls, [])
})

test('로그인하면 상태를 한 번 읽는다. 신청 전이면 줄이 없고, 섹션은 무엇이 일어나는지 먼저 알린다', async () => {
  assert.deepEqual(calls, [{ who: 'a', method: 'GET', body: undefined }])
  assert.doesNotMatch(await banner(), /tb-banner/)
  const html = await render(SECTION), shown = text(html)
  for (const fact of [/30일 동안.*취소할 수 있어요/, /30일이 지나면.*로그인할 수 없고.*공개 링크/, /그중 한 명이 새 방장이 돼요/, /지우기 전에는 같은 이메일로 다시 가입할 수 없어요/, /5일 안에.*지운 자료는 되살릴 수 없어요/]) assert.match(shown, fact)
  assert.ok(html.indexOf('다시 가입할 수 없어요') < html.indexOf('type="password"'), '입력보다 안내가 먼저다')
  assert.match(html, /<label[^>]*>현재 비밀번호<input[^>]*type="password"[^>]*autocomplete="current-password"/)
  assert.doesNotMatch(html, /탈퇴 취소/)
})

test('비밀번호와 destructive 확인을 거쳐야 신청이 나가고, 칸을 비우며, 줄이 새로 읽지 않고 나타난다', async () => {
  const { vm, done, confirm } = await press()
  assert.equal(confirm.open, true)
  assert.equal(confirm.opts.tone, 'destructive')
  assert.deepEqual(sent('POST'), [], '확인하기 전에는 보내지 않는다')
  const reads = sent('GET').length
  confirm.resolve(true); await done
  assert.deepEqual(sent('POST'), [{ who: 'a', method: 'POST', body: { password: 'right-pw' } }])
  assert.equal(vm.password, '')
  assert.equal(vm.failure, null)
  assert.match(text(await banner()), /탈퇴를 신청했어요\. 2027년 1월 21일에 계정이 닫혀요\./)
  assert.equal(sent('GET').length, reads)
})

test('확인을 취소하거나 비밀번호가 비었으면 요청하지 않는다', async () => {
  const { vm, done, confirm } = await press()
  confirm.resolve(false); await done
  assert.equal(vm.password, '')
  vm.password = ''
  await vm.request()
  assert.equal(confirm.open, false, '빈 칸이면 묻지도 않는다')
  assert.match(vm.failure.message, /현재 비밀번호를 입력/)
  assert.deepEqual(sent('POST'), [])
})

test('거절되면 서버 문구를 보이고 칸을 비운다. 비밀번호가 틀렸을 때만 칸을 잘못된 값으로 표시한다', async () => {
  const wrong = await press('wrong-pw')
  wrong.confirm.resolve(true); await wrong.done
  assert.deepEqual([wrong.vm.failure.status, wrong.vm.failure.message, wrong.vm.password], [400, '비밀번호가 맞지 않아요.', ''])
  assert.equal((await state()).busy, false)
  for (const [status, message] of [[403, '15분 뒤에 다시 시도해 주세요.'], [409, '다른 최고 관리자가 있어야 해요.']]) {
    intercept = ({ method }) => (method === 'POST' ? reply(status, null, message) : undefined)
    const next = await press()
    next.confirm.resolve(true); await next.done
    assert.equal(next.vm.failure.message, message)
  }
  assert.equal((await state()).closesAt, null)
  const source = read(SECTION)
  assert.match(source, /:aria-invalid="failure\?\.status === 400 \? 'true' : undefined"/)
  assert.match(source, /:aria-describedby="failure \? 'withdrawal-error' : undefined"/)
  assert.match(source, /id="withdrawal-error"[^>]*role="alert">\{\{ tr\(failure\.message\) \}\}/)
})

test('2단계 인증을 쓰면 코드 칸이 보이고, 비밀번호와 코드를 함께 보낸다. 확인을 취소해도 둘 다 비운다', async () => {
  twoFactor = false
  const plain = await press()
  plain.confirm.resolve(false); await plain.done
  assert.doesNotMatch(await render(SECTION), /one-time-code/)
  await signIn(undefined); await signIn('a'); twoFactor = true
  const empty = await mount(SECTION); await flush()
  empty.vm.password = 'right-pw'
  await empty.vm.request()
  assert.deepEqual([empty.vm.codeError, empty.vm.failure, sent('POST')], ['인증 앱 코드를 입력해 주세요.', null, []])
  assert.match(await render(SECTION), /type="password"[\s\S]*one-time-code[\s\S]*복구 코드 쓰기/)
  const left = await press('right-pw', { recovery: false, text: '123456' })
  left.confirm.resolve(false); await left.done
  assert.deepEqual([left.vm.password, left.vm.entry.text, sent('POST')], ['', '', []])
  const done = await press('right-pw', { recovery: true, text: 'abcd efgh jkmn' })
  done.confirm.resolve(true); await done.done
  assert.deepEqual([sent('POST').map((call) => call.body), done.vm.password, done.vm.entry.text], [[{ password: 'right-pw', recoveryCode: 'abcdefghjkmn' }], '', ''])
})

test('코드가 거절되면 이유가 코드 칸에만 붙고, 상태를 읽지 못했어도 서버가 코드를 물으면 칸을 연다', async () => {
  for (const [status, message] of [[400, '인증 앱 코드를 입력해 주세요'], [400, '복구 코드가 맞지 않아요. 이미 쓴 코드인지 확인해 주세요.'], [503, '인증 앱 코드를 확인할 수 없는 상태예요. 복구 코드로 들어와 인증 앱을 다시 등록해 주세요.']]) {
    intercept = ({ method }) => (method === 'POST' ? reply(status, null, message) : undefined)
    const { vm, done, confirm } = await press()
    assert.equal(vm.needsCode, false)
    confirm.resolve(true); await done
    assert.deepEqual([vm.needsCode, vm.codeError, vm.failure], [true, message, null])
  }
})

test('신청하는 동안 다시 눌러도 요청은 한 번이다', async () => {
  const open = hold(({ method }) => method === 'POST')
  const first = await press()
  first.confirm.resolve(true); await flush()
  first.vm.password = 'right-pw'
  const again = first.vm.request()
  first.confirm.resolve?.(true); await again
  assert.match(await render(SECTION), /aria-busy="true"/)
  await open(); await first.done
  assert.equal(sent('POST').length, 1)
})

test('유예 중이면 닫히는 날짜·시각을 계정 시간대로 보이고, 확인 없이 취소하면 줄도 사라진다', async () => {
  rows.a = PENDING
  await signIn(undefined); await signIn('a'); await flush()
  const { vm, html } = await mount(SECTION)
  assert.match(text(html), /2027년 1월 21일 21:30에 계정이 닫혀요/)
  assert.match(html, /탈퇴 취소/)
  assert.doesNotMatch(html, /type="password"/)
  assert.match(await banner(), /href="\/settings\/security"/)
  const { confirmState } = await load('design-system/components/tbConfirm.js')
  const done = vm.cancel()
  assert.equal(confirmState.open, false)
  await done
  assert.deepEqual(sent('DELETE'), [{ who: 'a', method: 'DELETE', body: undefined }])
  assert.match(vm.note, /취소했어요/)
  assert.doesNotMatch(await banner(), /tb-banner/)
})

test('시간 초과면 상태를 다시 읽는다. 반영됐으면 성공이고, 아니면 서버에 반영됐는지 모른다고 알린다', async () => {
  intercept = ({ who, method }) => { if (method === 'POST') { rows[who] = PENDING; timeout() } }
  const applied = await press()
  let reads = sent('GET').length
  applied.confirm.resolve(true); await applied.done
  assert.equal(sent('GET').length, reads + 1)
  assert.equal(applied.vm.failure, null)
  assert.match(await banner(), /tb-banner/)

  intercept = ({ method }) => { if (method === 'DELETE') timeout() }
  await applied.vm.cancel()
  assert.match(applied.vm.failure.message, /알 수 없어요/)
  assert.match(await banner(), /tb-banner/, '취소되지 않았으면 줄이 남는다')

  intercept = ({ who, method }) => { if (method === 'DELETE') { delete rows[who]; timeout() } }
  await applied.vm.cancel()
  assert.equal(applied.vm.failure, null)
  assert.doesNotMatch(await banner(), /tb-banner/)
})

test('연결이 끊기면 영문 오류를 보이지 않고, 다시 읽지도 못하면 신청 전이라고 하지 않는다', async () => {
  intercept = ({ method }) => { if (method === 'POST') throw new TypeError('Failed to fetch') }
  const cut = await press()
  cut.confirm.resolve(true); await cut.done
  assert.match(cut.vm.failure.message, /서버에 연결하지 못했습니다/)

  const lost = await press()
  intercept = () => { throw new TypeError('Failed to fetch') }
  lost.confirm.resolve(true); await lost.done
  const html = await failedSection()
  assert.match(html, /data-state="error"[\s\S]*다시 시도/)
  assert.doesNotMatch(html, /type="password"|탈퇴 취소/)
})

test('읽는 중과 읽기 실패를 구분하고, 실패하면 줄은 보이지 않으며 다시 시도할 수 있다', async () => {
  rows.a = PENDING
  const open = hold(() => true)
  await signIn(undefined); await signIn('a')
  assert.match(await render(SECTION), /data-state="loading"/)
  await open()
  intercept = () => reply(500, null)
  await signIn(undefined); await signIn('a'); await flush()
  assert.match(await failedSection(), /불러오지 못했어요[\s\S]*다시 시도/)
  assert.doesNotMatch(await banner(), /tb-banner/)
  intercept = null
  await (await load('features/account/withdrawal.mjs')).loadWithdrawal()
  assert.match(await banner(), /tb-banner/)
})

test('이미 아는 유예 상태는 화면을 열 때의 다시 읽기가 실패해도 지우지 않는다', async () => {
  rows.a = PENDING
  await signIn(undefined); await signIn('a'); await flush()
  const reads = sent('GET').length
  intercept = () => { throw new TypeError('Failed to fetch') }
  await render(SECTION); await flush()
  assert.equal(sent('GET').length, reads + 1)
  assert.match(await banner(), /tb-banner/)
  assert.equal((await state()).status, 'ready')
})

test('계정이 바뀌거나 로그아웃한 뒤의 늦은 응답은 버리고, 앞 계정의 비밀번호를 다음 계정으로 보내지 않는다', async () => {
  const w = await state()
  // 읽기: a의 유예 상태가 b에게 보이지 않는다. 다시 a로 돌아와도 옛 답은 쓰지 않는다
  rows.a = PENDING
  let open = hold(({ who }) => who === 'a')
  await signIn(undefined); await signIn('a'); await signIn('b'); await open()
  assert.deepEqual([w.status, w.closesAt], ['ready', null])
  // 신청: 보내는 사이 b로 바뀐다
  for (const next of ['b', undefined]) {
    delete rows.a; intercept = null
    await signIn(undefined); await signIn('a'); await flush()
    const { vm, done, confirm } = await press()
    open = hold(({ method }) => method === 'POST')
    confirm.resolve(true); await flush()
    assert.equal(w.busy, true)
    await signIn(next); await flush()
    assert.equal(w.busy, false, '새 계정이 앞 계정의 요청을 기다리지 않는다')
    await open(); await done
    assert.equal(w.closesAt, null)
    assert.equal(vm.failure, null)
    assert.doesNotMatch(await banner(), /tb-banner/)
  }
  // 확인 창이 떠 있는 사이 바뀐다
  await signIn('a'); await flush()
  const { done, confirm } = await press()
  const posts = sent('POST').length
  await signIn('b')
  confirm.resolve(true); await done
  assert.equal(sent('POST').length, posts)
  assert.match(read('views/settings/SettingsSecurityView.vue'), /<WithdrawalSection :key="session\.userId" \/>/, '계정이 바뀌면 쓰던 비밀번호와 오류도 버린다')
})

test('신청보다 먼저 시작한 읽기의 늦은 답이 신청 결과를 덮지 않는다', async () => {
  const { vm } = await mount(SECTION)
  await flush()
  const { loadWithdrawal } = await load('features/account/withdrawal.mjs')
  const open = hold(({ method }) => method === 'GET')
  const late = loadWithdrawal()
  vm.password = 'right-pw'
  const done = vm.request()
  const { confirmState } = await load('design-system/components/tbConfirm.js')
  confirmState.resolve(true); await done
  await open(); await late
  assert.equal((await state()).closesAt, PENDING.closesAt)
})

test('약관·자주 묻는 질문·프로필이 실제 동작과 어긋나는 말을 하지 않는다', async () => {
  const legal = read('components/LegalDocument.vue')
  assert.doesNotMatch(legal, /즉시 파기/)
  // 본문을 바꾸면 머리의 판·시행일과 개정 이력도 함께 바꾼다(DEC-153)
  const page = text(await render('views/legal/LegalViewerView.vue'))
  assert.match(page, /개인정보처리방침 v2\.6 · 2027\.01\.01 시행/)
  // 앱의 가입 화면 창도 같은 판을 보이도록 본문 옆 한 곳에만 적는다
  assert.ok(legal.includes("[PRIVACY]: 'v2.6 · 2027.01.01 시행'"))
  assert.doesNotMatch(read('views/legal/LegalViewerView.vue'), /시행/)
  assert.match(page, /10\. 처리방침 변경과 개정 이력 .*2027\.01\.01 v2\.6 — .*회원 탈퇴 절차\(신청 뒤 30일 동안 취소 가능\) 반영 · 2026\.06\.01 v2\.3/)
  // 실제로 저장하는 항목만 적는다(docs/policy/personal-data-inventory.md, IMP-102)
  const body = page.slice(0, page.indexOf('10. 처리방침 변경'))
  assert.doesNotMatch(body, /프로필 사진/)
  for (const item of ['접속 IP', '재직 증빙 파일', '전화번호', '다른 사람의 이름', 'tb_device']) assert.ok(body.includes(item), item)
  assert.ok(body.includes('30일이 지나면 계정을 닫고, 그때부터 5일 안에 계정과 기록을 지웁니다.'))
  // 개인정보 보호법 제30조가 정한 항목
  for (const heading of ['지우는 절차와 방법', '지키는 방법', '이용자의 권리와 행사 방법', '개인정보 보호책임자와 연락처', '쿠키를 막거나', '만 14세 미만']) assert.ok(body.includes(heading), heading)
  const { FAQ } = await import('../src/features/support/faq.mjs')
  const { answer } = FAQ.find((item) => item.id === 'delete-account')
  assert.doesNotMatch(answer, /직접 삭제할 수 없어요|시연/)
  assert.match(answer, /보안 · 계정/)
  assert.match(answer, /5일 안에 계정과 기록을 지워요/)
  assert.doesNotMatch(read('views/settings/SettingsProfileView.vue'), /deleteAccount|계정 삭제/)
})

test('새 파일은 한국어 설명으로 시작하고 인라인 style과 임의 색·px를 쓰지 않는다', () => {
  for (const file of [SECTION, BANNER, 'features/account/withdrawal.mjs']) {
    const source = read(file)
    assert.match(source.replace(/^<script setup>\s*/, ''), /^\/\/ .*[가-힣]/, file)
    assert.doesNotMatch(source, /\s:?style="|#[0-9a-f]{3,8}\b|\b\d+px/i, file)
    assert.doesNotMatch(source, /localStorage|sessionStorage|console\./, file)
  }
})

test('셸은 채팅이 아닌 화면에 탈퇴 안내 줄을 공지보다 먼저 두고, 그동안 고대비 제안은 미룬다', () => {
  const app = read('App.vue')
  assert.match(app, /<WithdrawalBanner v-if="!isChat" \/>\s*<NoticeBanner /)
  assert.match(app, /<ContrastHint v-if="[^"]*!withdrawal\.closesAt"/)
  assert.match(read(BANNER), /to="\/settings\/security"[^>]*>\{\{ tr\('탈퇴 취소하러 가기'\)/)
})
