// 선배 팁·질문 화면(/mentors …): 순수 규칙, 클라이언트 요청, 가짜 서버에 붙인 화면 동작을 확인한다.
// 한계: 실제 DOM이 아니라 가짜 렌더러라 포커스 이동·크기·테마·라우터 이탈 확인은 브라우저에서 확인한다.
import test, { before, after, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compile, h } from 'vue'
import { createRouter, createMemoryHistory } from 'vue-router'
import { startSsr, stopSsr, load, drawn } from './helpers/ssr.mjs'
import { EN } from '../src/features/i18n/dictionary.mjs'
import { documentLang } from '../src/features/i18n/translatedRoutes.mjs'
import { authorLabel, looksLikeContact, LEGAL_NOTE, PERSONAL_NOTE, REPORT_REASONS, RULES } from '../src/features/mentor/mentorContent.mjs'
import { createMentorClient } from '../src/features/mentor/mentorClient.mjs'

const flush = async () => { for (let n = 0; n < 12; n++) await new Promise((done) => setImmediate(done)) }
const wait = (ms) => new Promise((done) => setTimeout(done, ms))

test('작성자 표시는 익명·질문자·닫힌 계정·닉네임 네 가지다', () => {
  const tr = (text) => `[${text}]`
  assert.equal(authorLabel({ kind: 'anonymous' }, tr), '[익명]')
  assert.equal(authorLabel({ kind: 'asker' }, tr), '[질문자]')
  assert.equal(authorLabel({ kind: 'closed' }, tr), '[(이용하지 않는 계정)]')
  assert.equal(authorLabel({ kind: 'member', nickname: '홍길동' }, tr), '홍길동')
})

test('휴대폰 번호·이메일·계좌번호 모양만 연락처로 본다', () => {
  for (const text of ['010-1234-5678', '01012345678', '연락 010 1234 5678 주세요', 'a@b.co', '110-123-456789', '계좌 3333-01-1234567']) assert.equal(looksLikeContact(text), true, text)
  for (const text of ['2026-12-26', '연봉 4000-5000', '2026-12-26 ~ 2026-12-30', '1,200,000원', '10~99명', '', undefined]) assert.equal(looksLikeContact(text), false, String(text))
})

test('클라이언트는 서버가 받는 칸만 정해진 경로로 보낸다', async () => {
  const sent = []
  const client = createMentorClient({ request: async (path, options = {}) => { sent.push([options.method ?? 'GET', path, options.body === undefined ? undefined : JSON.parse(options.body)]) } })
  const last = async (run) => { await run; return sent.splice(0)[0] }
  assert.deepEqual(await last(client.list({ kind: 'QUESTION', topic: '', jobGroup: '', q: '  ', sort: 'latest', page: 0 })), ['GET', '/api/mentor/posts?kind=QUESTION&sort=latest', undefined])
  assert.deepEqual(await last(client.list({ kind: 'TIP', topic: '면접', jobGroup: '개발', q: ' a&b ', sort: 'helpful', page: 2 })),
    ['GET', '/api/mentor/posts?kind=TIP&topic=%EB%A9%B4%EC%A0%91&jobGroup=%EA%B0%9C%EB%B0%9C&q=a%26b&sort=helpful&page=2', undefined])
  const draft = { kind: 'QUESTION', title: 't', body: 'b', topic: '면접', jobGroup: '개발', anonymous: true, version: 3, extra: 1 }
  assert.deepEqual(await last(client.write(draft)), ['POST', '/api/mentor/posts', { kind: 'QUESTION', title: 't', body: 'b', topic: '면접', jobGroup: '개발', anonymous: true }])
  assert.equal((await last(client.write({ ...draft, kind: 'TIP' })))[2].anonymous, false, '팁은 익명이 아니다')
  assert.deepEqual(await last(client.edit('p/1', draft)), ['PUT', '/api/mentor/posts/p%2F1', { title: 't', body: 'b', topic: '면접', jobGroup: '개발', version: 3 }])
  assert.deepEqual(await last(client.post('p1')), ['GET', '/api/mentor/posts/p1', undefined])
  assert.deepEqual(await last(client.remove('p1')), ['DELETE', '/api/mentor/posts/p1', undefined])
  assert.deepEqual(await last(client.reply('p1', { kind: 'ANSWER', body: 'x', more: 1 })), ['POST', '/api/mentor/posts/p1/replies', { kind: 'ANSWER', body: 'x' }])
  assert.deepEqual(await last(client.editReply('r1', { id: 'r1', body: 'y', version: 2 })), ['PUT', '/api/mentor/replies/r1', { body: 'y', version: 2 }])
  assert.deepEqual(await last(client.removeReply('r1')), ['DELETE', '/api/mentor/replies/r1', undefined])
  assert.deepEqual(await last(client.accept('p1', 'r1')), ['PUT', '/api/mentor/posts/p1/accepted', { replyId: 'r1' }])
  assert.deepEqual(await last(client.accept('p1')), ['PUT', '/api/mentor/posts/p1/accepted', { replyId: null }])
  assert.deepEqual(await last(client.helpful('ANSWER', 'r1', true)), ['PUT', '/api/mentor/helpful/ANSWER/r1', undefined])
  assert.deepEqual(await last(client.helpful('TIP', 'p1', false)), ['DELETE', '/api/mentor/helpful/TIP/p1', undefined])
  assert.deepEqual(await last(client.similar('연봉 협상')), ['GET', '/api/mentor/questions/similar?title=%EC%97%B0%EB%B4%89%20%ED%98%91%EC%83%81', undefined])
  assert.deepEqual(await last(client.report({ targetKind: 'REPLY', targetId: 'r1', reason: '욕설' })), ['POST', '/api/mentor/reports', { targetKind: 'REPLY', targetId: 'r1', reason: '욕설' }])
  assert.deepEqual(await last(client.publicProfile('u1')), ['GET', '/api/mentor/users/u1', undefined])
  assert.deepEqual(await last(client.agreeRules()), ['POST', '/api/mentor/rules/agreement', undefined])
})

test('알림 링크와 화면 경로가 열리고, 화면 이름·선택지·고정 문구는 영어 사전에 있다', async () => {
  const { router } = await load('router/index.js')
  const cases = [['/mentors', '선배'], ['/mentors/me', '선배 인증'], ['/mentors/write', '선배 글쓰기'], ['/mentors/questions/1', '선배 질문'], ['/mentors/tips/1', '선배 팁'], ['/mentors/u1', '선배 프로필']]
  for (const [path, name] of cases) {
    assert.equal(router.resolve(path).name, name, path)
    assert.equal(router.resolve(path).meta.ownHeading, true, path)
    assert.ok(name in EN, name)
    assert.equal(documentLang('en', path), 'en', path)
  }
  assert.deepEqual([...REPORT_REASONS, ...RULES, LEGAL_NOTE, PERSONAL_NOTE, '질문은 하루에 10개까지 쓸 수 있어요.', '내 질문에는 댓글만 달 수 있어요.', '이미 신고했어요.',
    '작성자가 지운 질문이에요.', '선배 인증이 유효할 때만 팁과 답변을 쓸 수 있어요.', '글쓰기 규칙에 먼저 동의해 주세요.'].filter((ko) => !(ko in EN)), [])
})

// ── 가짜 서버 ──
let me, post, listed, profile, similar, calls, intercept, apps
const reply = (status, data, message = '') => ({ status, ok: status < 400, json: async () => ({ success: status < 400, data, message }) })
const author = (nickname, userId = nickname) => ({ kind: 'member', userId, nickname, badge: { state: 'verified', jobGroup: '개발', yearsBand: '4~6년' } })
const answer = (id, more = {}) => ({ id, kind: 'ANSWER', body: `답변 ${id}`, author: author(`선배${id}`), createdAt: '2026-12-20T03:00:00Z', edited: false, mine: false, accepted: false, helpfulCount: 0, helped: false, version: 1, ...more })
const question = (more = {}) => ({ id: 'p1', kind: 'QUESTION', deleted: false, title: '면접 질문', body: '어떻게 준비하나요', topic: '면접', jobGroup: '개발', author: { kind: 'anonymous' }, createdAt: '2026-12-20T03:00:00Z', edited: false, mine: false, answerCount: 1, helpfulCount: 0, solved: false, version: 1, helped: false, replies: [answer('r1')], ...more })

// 자식 컴포넌트도 drawn()처럼 템플릿을 컴파일해 넣어야 그려진다
async function real(path) {
  const sfc = (await load(path)).default, source = readFileSync(new URL('../src/' + path, import.meta.url), 'utf8')
  const setup = (props, context) => { const { __isScriptSetup, ...state } = Object.getOwnPropertyDescriptors(sfc.setup(props, context)); return Object.defineProperties({}, state) }
  return { ...sfc, ssrRender: undefined, setup, render: compile(source.slice(source.indexOf('<template>') + 10, source.lastIndexOf('</template>'))), components: STUBS }
}

before(async () => {
  await startSsr()
  for (const name of ['MentorAuthor', 'MentorReport', 'MentorRules']) STUBS[name] = await real(`components/mentor/${name}.vue`)
  globalThis.fetch = async (url, { method = 'GET', body } = {}) => {
    const { pathname, searchParams } = new URL(String(url), 'http://test')
    if (pathname === '/api/user/profile') return reply(200, { nickname: '홍길동', timeZone: 'Asia/Seoul', extra: {} })
    if (!pathname.startsWith('/api/mentor/')) return reply(200, null)
    const call = `${method} ${pathname.slice('/api/mentor/'.length)}`
    calls.push([call, body === undefined ? undefined : JSON.parse(body), Object.fromEntries(searchParams)])
    const answered = intercept?.(call, searchParams)
    if (answered) return answered
    if (call === 'GET me') return reply(200, me)
    if (call === 'GET posts') return reply(200, listed)
    if (call === 'GET posts/p1') return reply(200, post)
    if (call === 'GET questions/similar') return reply(200, similar)
    if (call === 'GET users/u1') return profile ? reply(200, profile) : reply(404, null, '요청한 리소스를 찾을 수 없습니다.')
    if (call === 'POST posts') return reply(201, question({ id: 'new' }))
    if (call === 'POST rules/agreement') { me = { ...me, rulesAgreed: true }; return { status: 204, ok: true } }
    if (call === 'PUT posts/p1/accepted') return reply(200, post)
    return reply(201, {})
  }
})
after(stopSsr)
beforeEach(() => {
  me = { state: 'none', rulesAgreed: true }; post = question(); listed = { items: [], page: 0, hasNext: false }; profile = null; similar = []; calls = []; intercept = null; apps = []
  globalThis.document = { body: {}, activeElement: null }
  globalThis.Document = globalThis.ShadowRoot = class {}
})
afterEach(async () => {
  for (const app of apps.splice(0)) app.unmount()
  await signIn(undefined)
})

async function signIn(userId) {
  const { session } = await load('features/auth/session.js')
  Object.assign(session, { accessToken: userId, email: userId && `${userId}@example.com` })
  session.userId = userId
}
const box = (tag, props, draw) => ({ props, setup: (p, { slots }) => () => h(tag, draw(p, slots)) })
const STUBS = {
  TbPageHeader: { props: ['title', 'description'], setup: (p, { slots }) => () => h('header', [h('h1', p.title), slots.primary?.()]) },
  TbStateView: { props: ['state', 'title', 'action'], setup: (p) => () => h('div', { 'data-state': p.state }, [h('p', p.title), p.action?.onClick && h('button', { onClick: p.action.onClick }, p.action.label)]) },
  TbBadge: box('span', ['label', 'variant', 'tone'], (p) => p.label),
  TbField: box('div', ['label', 'help', 'error', 'required'], (p, slots) => [h('label', p.label), p.help ? h('p', p.help) : null, p.error ? h('p', p.error) : null, slots.default?.({ id: p.label })]),
  TbButton: { props: ['type', 'variant', 'loading', 'disabled', 'disabledReason', 'to', 'size', 'icon'], setup: (p, { slots }) => () => h('button', { type: p.type ?? 'button', variant: p.variant, to: p.to, disabled: !!p.disabled }, slots.default?.()) },
  TbTabs: { props: ['tabs', 'modelValue', 'label'], setup: (p, { slots }) => () => h('div', slots[`panel-${p.modelValue}`]?.()) },
  TbListRow: box('li', ['title', 'meta', 'to'], (p) => [h('a', p.title), h('span', p.meta)]),
  TbModal: box('dialog', ['title', 'size', 'dirty', 'locked'], (p, slots) => [slots.default?.(), slots.footer?.()]),
}
async function open(view, url, userId = 'a') {
  if (userId) await signIn(userId)
  const router = createRouter({ history: createMemoryHistory(), routes: ['/mentors/questions/:id', '/mentors/tips/:id', '/mentors/:userId', '/:pathMatch(.*)*'].map((path) => ({ path, component: { render: () => null } })) })
  await router.push(url)
  await router.isReady()
  const screen = await drawn(`views/mentor/${view}.vue`, {}, STUBS, [router])
  apps.push(screen.app)
  await flush()
  const label = (el) => [el, ...el.kids.flatMap((kid) => [kid, ...kid.kids])].map((kid) => kid.text).join('').trim()
  return {
    ...screen,
    router,
    vm: screen.app._instance.setupState,
    button: (name) => screen.find('button').find((el) => label(el) === name),
    buttons: (name) => screen.find('button').filter((el) => label(el) === name),
  }
}
const sent = (call) => calls.filter(([name]) => name === call)
async function confirm(answerWith) {
  const { confirmState } = await load('design-system/components/tbConfirm.js')
  await flush()
  assert.equal(confirmState.open, true, '확인 창이 떠야 한다')
  if (confirmState.opts.confirmLabel === '그대로 올리기') assert.equal(confirmState.opts.tone, 'destructive', '첫 포커스는 고치기여야 한다')
  confirmState.resolve(answerWith)
  await flush()
}

test('로그인하지 않으면 네 화면 모두 요청 없이 로그인 안내를 보인다', async () => {
  for (const [view, url] of [['MentorListView', '/mentors'], ['MentorPostView', '/mentors/questions/p1'], ['MentorWriteView', '/mentors/write'], ['MentorProfileView', '/mentors/u1']]) {
    const screen = await open(view, url, null)
    assert.match(screen.text(), /로그인/, view)
  }
  assert.equal(calls.length, 0)
})

test('목록: 지운 질문·해결(답변 0)·답변 대기를 모순 없이 보이고, 처음과 거른 결과의 빈 상태가 다르다', async () => {
  const item = (more) => ({ id: more.id, kind: 'QUESTION', deleted: false, title: '제목', topic: '면접', jobGroup: '개발', author: { kind: 'anonymous' }, createdAt: '2026-12-20T03:00:00Z', mine: false, answerCount: 0, helpfulCount: 0, solved: false, ...more })
  listed = { items: [item({ id: '1', solved: true }), item({ id: '2' }), item({ id: '3', deleted: true, title: undefined, answerCount: 2 })], page: 0, hasNext: true }
  const screen = await open('MentorListView', '/mentors')
  const rows = screen.find('li').map((row) => screen.find('span').filter((el) => el.parentElement === row).map((el) => el.text).join(''))
  assert.match(rows[0], /해결/)
  assert.doesNotMatch(rows[0], /답변 0|답변 대기/)
  assert.match(rows[1], /답변 대기/)
  assert.match(rows[2], /답변 2/)
  assert.match(screen.text(), /작성자가 지운 질문/)
  assert.ok(screen.button('더 보기'))
  assert.equal(screen.button('팁 쓰기'), undefined)

  // 다음 쪽이 실패해도 읽은 줄은 남는다
  intercept = (call) => call === 'GET posts' && reply(500, null, '')
  screen.button('더 보기').on.click(); await flush()
  assert.equal(screen.find('li').length, 3)
  // 겹쳐 온 줄은 한 번만
  intercept = null
  listed = { items: [item({ id: '2' }), item({ id: '4' })], page: 1, hasNext: false }
  screen.button('더 보기').on.click(); await flush()
  assert.equal(screen.find('li').length, 4)

  listed = { items: [], page: 0, hasNext: false }
  const empty = await open('MentorListView', '/mentors')
  assert.match(empty.text(), /아직 올라온 질문이 없어요/)
  empty.vm.filters.topic = '면접'; await flush()
  assert.match(empty.text(), /조건에 맞는 글이 없어요/)
  assert.equal(sent('GET posts').at(-1)[2].topic, '면접')
  // 누른 단추가 사라지므로 포커스는 검색어 칸으로 간다
  empty.button('필터 지우기').on.click(); await flush()
  assert.equal(document.activeElement.id, '검색어')
})

test('상세: 채택 답변 아래 고정 문구, 법률·세무는 전문가 상담 문구를 덧붙인다', async () => {
  post = question({ topic: '법률·세무', solved: true, replies: [answer('r1', { accepted: true }), answer('r2')] })
  const screen = await open('MentorPostView', '/mentors/questions/p1')
  assert.equal(screen.text().split(PERSONAL_NOTE).length - 1, 2)
  assert.equal(screen.text().split(LEGAL_NOTE).length - 1, 2)
  assert.match(screen.text(), /채택/)
  post = question()
  const plain = await open('MentorPostView', '/mentors/questions/p1')
  assert.doesNotMatch(plain.text(), new RegExp(LEGAL_NOTE))
  assert.equal(plain.button('채택하기'), undefined, '남의 질문은 채택할 수 없다')
})

test('채택한 답변이 가려져도 질문자는 풀거나 다른 답변을 고를 수 있다', async () => {
  post = question({ mine: true, solved: true, answerCount: 0, replies: [] })
  let screen = await open('MentorPostView', '/mentors/questions/p1')
  assert.match(screen.text(), /채택한 답변이 지금은 보이지 않아요/)
  screen.button('채택 풀기').on.click(); await flush()
  assert.deepEqual(sent('PUT posts/p1/accepted')[0][1], { replyId: null })
  post = question({ mine: true, solved: true, replies: [answer('r2')] })
  screen = await open('MentorPostView', '/mentors/questions/p1')
  screen.button('채택하기').on.click(); await flush()
  assert.deepEqual(sent('PUT posts/p1/accepted').at(-1)[1], { replyId: 'r2' })
})

test('확인하는 동안 가린 글과 답변에는 쓴 사람에게 안내를 보인다', async () => {
  const notice = '운영자가 확인하는 동안 다른 사람에게 보이지 않아요.'
  const shown = async () => (await open('MentorPostView', '/mentors/questions/p1')).text().split(notice).length - 1
  post = question({ mine: true, hiddenAt: '2026-12-21T00:00:00Z' })
  assert.equal(await shown(), 1)
  post = question({ replies: [answer('r1', { mine: true, hiddenAt: '2026-12-21T00:00:00Z' }), answer('r2')] })
  assert.equal(await shown(), 1)
  post = question()
  assert.equal(await shown(), 0)
  assert.ok(notice in EN)
})

test('지운 질문은 제목 대신 안내를 보이고 쓰기·채택·글 신고가 없다. 만료 배지와 닫힌 계정도 보인다', async () => {
  me = { state: 'verified', rulesAgreed: true }
  post = question({ deleted: true, title: undefined, body: undefined, mine: true, replies: [answer('r1', { author: { kind: 'closed' } }), answer('r2', { author: { ...author('옛선배'), badge: { state: 'expired', jobGroup: '개발', yearsBand: '4~6년' } } })] })
  const screen = await open('MentorPostView', '/mentors/questions/p1')
  assert.match(screen.text(), /작성자가 지운 질문/)
  assert.match(screen.text(), /\(이용하지 않는 계정\)/)
  assert.match(screen.text(), /인증 만료/)
  assert.equal(screen.find('textarea').length, 0)
  for (const name of ['채택하기', '수정', '삭제', '답변 올리기', '댓글 올리기']) assert.equal(screen.button(name), undefined, name)
  assert.equal(screen.buttons('신고').length, 2, '답글만 신고한다')
})

test('동의 전에는 쓰기 폼이 없고, 동의하면 생긴다', async () => {
  me = { state: 'verified', rulesAgreed: false }
  for (const [view, url] of [['MentorPostView', '/mentors/questions/p1'], ['MentorWriteView', '/mentors/write']]) {
    me = { state: 'verified', rulesAgreed: false }
    const screen = await open(view, url)
    assert.equal(screen.find('textarea').length, 0, view)
    for (const rule of RULES) assert.match(screen.text(), new RegExp(rule), view)
    screen.button('동의하고 글쓰기').on.click(); await flush()
    assert.ok(screen.find('textarea').length, view)
  }
  assert.equal(sent('POST rules/agreement').length, 2)
})

test('연락처 모양이면 확인한 뒤에만 보낸다(글·답글)', async () => {
  const screen = await open('MentorWriteView', '/mentors/write')
  Object.assign(screen.vm.draft, { title: '제목', body: '010-1234-5678로 연락 주세요', topic: '면접', jobGroup: '개발' })
  screen.vm.submit(); await confirm(false)
  assert.equal(sent('POST posts').length, 0)
  screen.vm.submit(); await confirm(true)
  assert.equal(sent('POST posts').length, 1)

  const detail = await open('MentorPostView', '/mentors/questions/p1')
  detail.vm.draft.body = 'a@b.co 로 보내 주세요'
  detail.vm.send(); await confirm(false)
  assert.equal(sent('POST posts/p1/replies').length, 0)
  assert.equal(detail.vm.draft.body, 'a@b.co 로 보내 주세요', '입력은 남는다')
  detail.vm.send(); await confirm(true)
  assert.deepEqual(sent('POST posts/p1/replies')[0][1], { kind: 'COMMENT', body: 'a@b.co 로 보내 주세요' })
})

test('답변은 인증 선배가 남의 질문에만 고르고, 내 질문·팁에는 댓글만 단다', async () => {
  me = { state: 'verified', rulesAgreed: true }
  const radios = (screen) => screen.inputs().filter((el) => el.type === 'radio')
  let screen = await open('MentorPostView', '/mentors/questions/p1')
  assert.equal(radios(screen).length, 2)
  assert.ok(screen.button('답변 올리기'))
  for (const more of [{ mine: true }, { kind: 'TIP' }]) {
    post = question({ ...more, replies: [] })
    screen = await open('MentorPostView', '/mentors/questions/p1')
    assert.equal(radios(screen).length, 0)
    assert.ok(screen.button('댓글 올리기'))
  }
})

test('익명 선택은 새 질문에만 있고, 제목을 적으면 비슷한 질문을 다섯 개까지 보인다', async () => {
  me = { state: 'verified', rulesAgreed: true }
  const anonymous = (screen) => screen.inputs().filter((el) => el.type === 'checkbox')
  similar = Array.from({ length: 6 }, (_, n) => ({ id: `s${n}`, title: `비슷한 ${n}`, answerCount: n }))
  const screen = await open('MentorWriteView', '/mentors/write')
  assert.equal(anonymous(screen).length, 1)
  screen.vm.draft.title = '연봉 협상'
  await wait(400); await flush()
  assert.equal(sent('GET questions/similar').length, 1)
  assert.equal(screen.text().match(/비슷한 \d/g).length, 5)
  const tip = await open('MentorWriteView', '/mentors/write?kind=tip')
  assert.equal(anonymous(tip).length, 0)
  tip.vm.draft.title = '연봉 협상'
  await wait(400); await flush()
  assert.equal(sent('GET questions/similar').length, 1, '팁은 비슷한 질문을 찾지 않는다')

  me = { state: 'none', rulesAgreed: true }
  const refused = await open('MentorWriteView', '/mentors/write?kind=tip')
  assert.match(refused.text(), /팁은 인증 선배만 쓸 수 있어요/)
  assert.equal(refused.find('textarea').length, 0)
})

test('프로필: 공개하지 않은 프로필은 안내를, 공개 프로필은 답변을 원 글로 잇는다', async () => {
  let screen = await open('MentorProfileView', '/mentors/u1')
  assert.match(screen.text(), /공개한 프로필이 없어요/)
  assert.equal(screen.button('다시 시도'), undefined)
  profile = { userId: 'u1', nickname: '김선배', badge: { state: 'expired', jobGroup: '개발', yearsBand: '4~6년' }, intro: '소개글', jobSub: null, industry: null, companySize: null, topics: ['면접'], tips: [], answers: [{ id: 'r9', postId: 'p9', title: '원 질문', topic: '면접', jobGroup: '개발', createdAt: '2026-12-20T03:00:00Z', helpfulCount: 1, accepted: true }] }
  screen = await open('MentorProfileView', '/mentors/u1')
  assert.match(screen.text(), /인증 만료/)
  assert.match(screen.text(), /원 질문/)
  assert.equal(screen.vm.answerLink(profile.answers[0]), '/mentors/questions/p9')
  assert.ok(screen.button('신고'))
})

test('답글은 한 번에 하나만 고친다(다른 답글의 쓰던 고침을 버리지 않는다)', async () => {
  post = question({ replies: [answer('r1', { kind: 'COMMENT', mine: true }), answer('r2', { kind: 'COMMENT', mine: true })] })
  const screen = await open('MentorPostView', '/mentors/questions/p1')
  assert.equal(screen.buttons('수정').length, 2)
  screen.buttons('수정')[0].on.click(); await flush()
  assert.equal(screen.buttons('수정').length, 0)
  screen.button('그만두기').on.click(); await flush()
  assert.equal(screen.buttons('수정').length, 2)
})

test('영어에서 채택 상태·행동, 답변·올리기가 다른 화면의 뜻으로 옮겨지지 않는다', () => {
  assert.deepEqual(['채택', '채택하기', '답변 쓰기', '댓글 쓰기', '답변 본문', '글 올리기'].map((ko) => EN[ko]), ['Accepted', 'Accept', 'Answer', 'Comment', 'Answer text', 'Post'])
})

// ── 검토 뒤 고친 것: 입력 보존, 포커스, 서버 문구, 늦은 응답 ──
const areas = (screen) => screen.find('textarea')
const kept = (screen, text) => areas(screen).find((el) => el.value === text && el.readonly !== undefined && el.readonly !== false)
const STALE = '요청이 현재 상태와 충돌합니다.'
const mineTwo = () => question({ replies: [answer('r1', { kind: 'COMMENT', mine: true }), answer('r2', { kind: 'COMMENT', mine: true })] })

test('답글을 올리다 글이 숨겨지거나(404) 지워지면(409) 쓰던 글과 서버 안내가 남는다', async () => {
  for (const [status, message, after] of [[404, '요청한 리소스를 찾을 수 없습니다.', () => reply(404, null, '')], [409, '작성자가 지운 질문이에요.', () => reply(200, question({ deleted: true, title: undefined, body: undefined }))]]) {
    let failed = false
    intercept = (call) => (call === 'POST posts/p1/replies' ? (failed = true, reply(status, null, message)) : call === 'GET posts/p1' && failed ? after() : null)
    const screen = await open('MentorPostView', '/mentors/questions/p1')
    screen.vm.draft.body = '쓰던 댓글'
    screen.vm.send(); await flush()
    assert.ok(kept(screen, '쓰던 댓글'), `${status}: 입력이 읽기 전용 칸에 남는다`)
    assert.ok(screen.text().includes(message), `${status}: 서버 안내`)
  }
})

test('고치던 답글이 사라지면 입력은 남기고 다른 답글은 다시 고칠 수 있다', async () => {
  post = mineTwo()
  const screen = await open('MentorPostView', '/mentors/questions/p1')
  screen.buttons('수정')[0].on.click(); await flush()
  screen.vm.editing.body = '고치던 글'
  intercept = (call) => (call === 'PUT replies/r1' ? reply(404, null, '요청한 리소스를 찾을 수 없습니다.') : null)
  post = question({ replies: [answer('r2', { kind: 'COMMENT', mine: true })] })
  screen.vm.saveEdit(); await flush()
  assert.ok(kept(screen, '고치던 글'))
  assert.equal(screen.buttons('수정').length, 1)
})

test('수정·그만두기·저장·규칙 동의 뒤에 포커스를 잃지 않는다', async () => {
  post = mineTwo()
  const screen = await open('MentorPostView', '/mentors/questions/p1')
  screen.buttons('수정')[0].on.click(); await flush()
  assert.equal(document.activeElement.tag, 'textarea')
  assert.equal(document.activeElement.value, '답변 r1')
  screen.button('그만두기').on.click(); await flush()
  assert.equal(document.activeElement.tag, 'li')
  screen.buttons('수정')[0].on.click(); await flush()
  screen.vm.saveEdit(); await flush()
  assert.equal(document.activeElement.tag, 'li')

  for (const [view, url, tag] of [['MentorPostView', '/mentors/questions/p1', 'textarea'], ['MentorWriteView', '/mentors/write', 'input']]) {
    me = { state: 'none', rulesAgreed: false }
    const gated = await open(view, url)
    gated.button('동의하고 글쓰기').on.click(); await flush()
    assert.equal(document.activeElement.tag, tag, view)
  }
})

test('409는 버전 충돌의 기본 문구만 바꾸고, 서버가 이유를 말하면 그대로 보인다', async () => {
  for (const [message, shown] of [[STALE, '다른 곳에서 먼저 바꿨어요'], ['작성자가 지운 질문이에요.', '작성자가 지운 질문이에요.']]) {
    post = mineTwo()
    intercept = (call) => (call === 'PUT replies/r1' ? reply(409, null, message) : null)
    const screen = await open('MentorPostView', '/mentors/questions/p1')
    screen.buttons('수정')[0].on.click(); await flush()
    screen.vm.saveEdit(); await flush()
    assert.ok(screen.text().includes(shown), message)

    post = question({ mine: true })
    intercept = (call) => (call === 'PUT posts/p1' ? reply(409, null, message) : null)
    const write = await open('MentorWriteView', '/mentors/write?id=p1')
    write.vm.submit(); await flush()
    assert.equal(!!write.button('최신 내용 불러오기'), message === STALE)
    if (message !== STALE) assert.ok(write.text().includes(message))
  }
})

test('보내는 동안은 입력을 잠그고, 떠난 뒤의 늦은 응답은 화면을 옮기지 않는다', async () => {
  let release
  const later = (value) => new Promise((done) => { release = () => done(value) })
  intercept = (call) => (call === 'POST posts' ? later(reply(201, { id: 'new' })) : null)
  const screen = await open('MentorWriteView', '/mentors/write')
  Object.assign(screen.vm.draft, { title: '제목', body: '본문', topic: '면접', jobGroup: '개발' })
  screen.vm.submit(); await flush()
  for (const el of [...screen.find('input').filter((input) => input.type === 'text'), ...areas(screen)]) assert.equal(el.readonly, true, el.tag)
  for (const el of screen.find('select')) assert.equal(el.disabled, true)
  apps.splice(apps.indexOf(screen.app), 1); screen.app.unmount()
  release(); await flush()
  assert.equal(screen.router.options.history.location, '/mentors/write')

  post = question({ mine: true, replies: [] })
  intercept = (call) => (call === 'DELETE posts/p1' ? later({ status: 204, ok: true }) : null)
  const detail = await open('MentorPostView', '/mentors/questions/p1')
  detail.button('삭제').on.click(); await confirm(true)
  apps.splice(apps.indexOf(detail.app), 1); detail.app.unmount()
  release(); await flush()
  assert.equal(detail.router.options.history.location, '/mentors/questions/p1')
})

test('올린 뒤 다시 읽기만 실패하면 반영됐다고 알리고 다시 불러올 수 있다', async () => {
  const screen = await open('MentorPostView', '/mentors/questions/p1')
  intercept = (call) => (call === 'GET posts/p1' ? reply(500, null, '') : null)
  screen.vm.draft.body = '댓글'
  screen.vm.send(); await flush()
  assert.match(screen.text(), /반영했어요/)
  intercept = null
  screen.button('다시 불러오기').on.click(); await flush()
  assert.doesNotMatch(screen.text(), /반영했어요/)
})

test('국가번호·괄호·띄어 쓴 연락처와 계좌번호도 알아보고, 날짜·금액은 아니다', () => {
  for (const text of ['+82 10-1234-5678', '+82-10-1234-5678', '+821012345678', '(010) 1234-5678', '010)1234-5678', '010 - 1234 - 5678', '010–1234–5678', '110 - 123 - 456789', '110–123–456789', '110 123 456789'])
    assert.equal(looksLikeContact(text), true, text)
  for (const text of ['2026 - 12 - 26', '2026-12-26 - 2026-12-30', '2026.12.26 – 2026.12.30', '연봉 4000 - 5000', '2024 2025 2026', '10 20 30 40 50']) assert.equal(looksLikeContact(text), false, text)
})

test('검사에 걸리면 처음 잘못된 칸으로 가고, 비슷한 질문은 새 탭에서 연다', async () => {
  similar = [{ id: 's1', title: '비슷한', answerCount: 0 }]
  const screen = await open('MentorWriteView', '/mentors/write')
  screen.vm.submit(); await flush()
  assert.equal(document.activeElement.type, 'text')
  screen.vm.draft.title = '연봉 협상'
  screen.vm.submit(); await flush()
  assert.equal(document.activeElement.tag, 'select')
  await wait(400); await flush()
  const link = screen.find('a').find((el) => el.href === '/mentors/questions/s1')
  assert.equal(link.target, '_blank')
  assert.equal(link.rel, 'opener', '로그인 토큰(sessionStorage) 사본이 있어야 새 탭에서 읽힌다')
})

const panel = (screen) => screen.find('div').find((el) => el.role === 'alert')
const inside = (el, root) => { for (let node = el; node; node = node.parentElement) if (node === root) return true; return false }
const alerts = (screen) => screen.find('p').filter((el) => el.role === 'alert' || el.class === 'mnt-error')

test('옮겨 둔 입력의 안내는 그대로이고, 그 뒤의 실패는 폼 쪽에 보인다', async () => {
  post = mineTwo()
  const screen = await open('MentorPostView', '/mentors/questions/p1')
  screen.buttons('수정')[0].on.click(); await flush()
  screen.vm.editing.body = '고치던 글'
  intercept = (call) => (call === 'PUT replies/r1' ? reply(404, null, '첫 번째 사유') : null)
  post = question({ replies: [answer('r2', { kind: 'COMMENT', mine: true })] })
  screen.vm.saveEdit(); await flush()
  intercept = (call) => (call === 'POST posts/p1/replies' ? reply(500, null, '두 번째 실패') : null)
  screen.vm.draft.body = '새 댓글'
  screen.vm.send(); await flush()
  const said = (text) => alerts(screen).find((el) => el.text === text)
  assert.ok(inside(said('첫 번째 사유'), panel(screen)))
  assert.equal(inside(said('두 번째 실패'), panel(screen)), false)
  screen.button('지우기').on.click(); await flush()
  assert.equal(panel(screen), undefined)
  assert.equal(document.activeElement.tag, 'h2')
})

test('사라진 답글에서 실패하면 서버 안내가 보인다', async () => {
  const screen = await open('MentorPostView', '/mentors/questions/p1')
  intercept = (call) => (call === 'PUT helpful/ANSWER/r1' ? reply(404, null, '답글이 없어요') : null)
  post = question({ replies: [] })
  screen.buttons('도움됐어요 0')[0].on.click(); await flush()
  assert.ok(alerts(screen).some((el) => el.text === '답글이 없어요'))
})
