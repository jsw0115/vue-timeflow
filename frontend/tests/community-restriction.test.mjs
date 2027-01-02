// 커뮤니티 이용이 제한된 사람의 커뮤니티·선배 화면: 배너 문구, 막힌 단추와 켜 둔 단추, 보내기 막기, 상태를 모를 때와 비로그인, 서버 안내 보이기를 확인한다(§5-4).
// 한계: 실제 DOM이 아니라 가짜 렌더러라 배너를 가리키는 설명의 낭독과 여백은 브라우저에서 확인한다.
import test, { before, after, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compile, h } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { startSsr, stopSsr, load, drawn } from './helpers/ssr.mjs'
import { EN } from '../src/features/i18n/dictionary.mjs'
import { communityErrorText } from '../src/features/community/communityClient.mjs'
import { challengeErrorText } from '../src/features/community/challengeClient.mjs'
import { mentorErrorText } from '../src/features/mentor/mentorClient.mjs'

const SUSPENDED = { kind: 'SUSPEND', endsAt: '2027-01-05T14:00:00Z', reason: '광고 글 반복' }
const ID = 'community-restriction'
const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const flush = async () => { for (let n = 0; n < 15; n++) await new Promise((done) => setImmediate(done)) }
const reply = (status, data, message) => ({ status, ok: status < 400, json: async () => ({ success: status < 400, data, message }) })
const list = (items) => reply(200, { items, page: 0, size: 100, total: items.length, hasNext: false })
const fill = (text, values = {}) => text.replace(/\{(\w+)\}/g, (_, key) => values[key])

let calls, answer, community, communities, challenges, members, me, post, profile, apps
const STUBS = {
  SubPageHeader: { props: ['title', 'parent', 'meta', 'fallback', 'tabs'], setup: (p, { slots }) => () => h('header', [h('h2', p.title), slots.actions?.()]) },
  PageActions: { setup: (_, { slots }) => () => h('div', slots.default?.()) },
  TbBanner: { props: ['tone', 'title'], setup: (p, { slots }) => () => h('section', { tone: p.tone }, [h('p', p.title), h('p', slots.default?.()), slots.action?.()]) },
  TbPageHeader: { props: ['title', 'description'], setup: (p, { slots }) => () => h('header', [h('h1', p.title), slots.primary?.()]) },
  TbField: { props: ['label', 'help', 'error', 'required'], setup: (p, { slots }) => () => h('div', [h('label', p.label), slots.default?.({ id: p.label })]) },
  TbModal: { props: ['title', 'size', 'dirty', 'locked'], setup: (p, { slots }) => () => h('dialog', [h('h2', p.title), slots.default?.(), slots.footer?.()]) },
  TbTabs: { props: ['tabs', 'modelValue', 'label'], setup: (p, { slots }) => () => h('div', slots[`panel-${p.modelValue}`]?.()) },
  TbStateView: { props: ['state', 'title', 'action'], setup: (p) => () => h('p', p.title) },
  PersonFinder: { setup: (_, { slots }) => () => h('div', slots.default?.({ person: { id: 'u2', nickname: '박' } })) },
  ...Object.fromEntries(['RichText', 'ShareSignIn', 'KeptNotice', 'ReportModal', 'TagMentionInput', 'CommunityPicker', 'TbBadge', 'TbListRow', 'MentorAuthor', 'MentorReport', 'MentorRules', 'AppIcon'].map((name) => [name, { render: () => null }])),
}
/** drawn()처럼 SFC의 template을 엮은 실제 하위 컴포넌트. */
async function real(path) {
  const sfc = (await load(path)).default, source = read('src/' + path)
  const setup = (props, context) => { const { __isScriptSetup, ...state } = Object.getOwnPropertyDescriptors(sfc.setup?.(props, context) ?? {}); return Object.defineProperties({}, state) }
  return { ...sfc, ssrRender: undefined, setup, render: compile(source.slice(source.indexOf('<template>') + 10, source.lastIndexOf('</template>'))), components: STUBS }
}
before(async () => {
  await startSsr()
  STUBS.TbButton = await real('design-system/components/TbButton.vue')
  STUBS.RestrictionBanner = await real('components/community/RestrictionBanner.vue')
  globalThis.fetch = async (url, { method = 'GET', body } = {}) => {
    const { pathname } = new URL(String(url), 'http://test')
    if (pathname === '/api/user/profile') return reply(200, { nickname: '홍길동', timeZone: 'Asia/Seoul', extra: {} })
    // 셸 저장소가 로그인하면 스스로 부르는 주소는 세지 않는다
    if (!/^\/api\/(communities|mentor|user\/community-restriction)/.test(pathname)) return reply(200, null)
    calls.push({ method, path: pathname, body: typeof body === 'string' ? JSON.parse(body) : body })
    if (pathname === '/api/user/community-restriction') return answer()
    if (method !== 'GET') return pathname === '/api/mentor/profile' ? reply(200, { ...profile, ...JSON.parse(body), version: 2 }) : reply(200, { membership: 'ACTIVE' })
    if (pathname === '/api/communities') return list(communities)
    if (pathname === '/api/communities/c1') return reply(200, community)
    if (pathname === '/api/communities/c1/posts') return list([{ id: 'p1', authorId: 'u2', name: '박', body: '글', likes: 0, comments: 0, createdAt: '2027-01-01T00:00:00Z' }])
    if (pathname === '/api/communities/c1/challenges') return reply(200, challenges)
    if (/\/(members|join-requests)$/.test(pathname)) return reply(200, members)
    if (pathname.endsWith('/comments')) return reply(200, [])
    if (pathname === '/api/mentor/me') return reply(200, me)
    if (pathname === '/api/mentor/posts/q1') return reply(200, post)
    if (pathname === '/api/mentor/profile') return reply(200, profile)
    if (pathname === '/api/mentor/users/u2') return reply(200, { ...profile, userId: 'u2', nickname: '박', badge: null, tips: [], answers: [] })
    return list([])
  }
})
after(stopSsr)
beforeEach(() => {
  calls = []; apps = []; challenges = []; members = []
  answer = () => reply(200, SUSPENDED)
  community = { id: 'c1', title: '모임', membership: 'ACTIVE', role: 'owner', joinPolicy: 'approval', visibility: 'public', members: 2, capacity: 50 }
  communities = []
  me = { state: 'verified', rulesAgreed: true, approval: { company: '회사', jobGroup: '개발', yearsBand: '4~6년', expiresAt: '2027-12-01T00:00:00Z' } }
  post = { id: 'q1', kind: 'QUESTION', deleted: false, title: '질문', body: '본문', topic: '면접', jobGroup: '개발', author: { kind: 'anonymous' }, createdAt: '2027-01-01T00:00:00Z', mine: true, version: 1, replies: [{ id: 'r1', kind: 'COMMENT', body: '댓글', author: {}, createdAt: '2027-01-01T00:00:00Z', mine: true, version: 1 }] }
  profile = { employment: null, jobSub: null, industry: null, companySize: null, intro: '소개', topics: ['면접'], showCompany: false, showEmployment: false, status: 'PUBLIC', version: 1 }
  globalThis.document = { body: {}, activeElement: null, querySelectorAll: () => [], querySelector: () => null, getElementById: () => null }
  globalThis.Document = globalThis.ShadowRoot = class {}
})
afterEach(async () => {
  for (const app of apps.splice(0)) app.unmount()
  await signIn(undefined)
})
async function signIn(userId) {
  const { session } = await load('features/auth/session.js')
  Object.assign(session, { accessToken: userId, email: userId && `${userId}@example.com`, userId })
}
async function open(file, url, userId = 'u1', props = {}) {
  await signIn(userId)
  const router = createRouter({ history: createMemoryHistory(), routes: ['/mentors/questions/:id', '/mentors/:userId', '/:pathMatch(.*)*'].map((path) => ({ path, component: { render: () => null } })) })
  await router.push(url)
  const screen = await drawn(file, props, STUBS, [router])
  apps.push(screen.app)
  await flush()
  const words = (el) => el.tag === '#comment' || el.hidden === '' ? '' : el.text + el.kids.map(words).join('')
  const button = (name) => [...screen.find('button'), ...screen.find('a')].find((el) => words(el).trim() === name)
  return {
    ...screen, router, button,
    async press(name) { const el = button(name); assert.ok(el, `단추 없음: ${name}`); el.on.click?.({ preventDefault() {}, stopPropagation() {} }); await flush() },
    async submit(at = 0) { screen.find('form')[at].on.submit({ preventDefault() {}, stopPropagation() {}, target: {} }); await flush() },
    async type(tag, value, at = 0) { const el = screen.find(tag)[at]; el.value = value; (el.on.input ?? el['onUpdate:modelValue'])({ target: el }); await flush() },
  }
}
const sent = () => calls.filter((call) => call.method !== 'GET').map((call) => `${call.method} ${call.path}`)
function isBlocked(screen, name) {
  const el = screen.button(name)
  assert.ok(el, `단추 없음: ${name}`)
  assert.deepEqual([el['aria-disabled'], el['aria-describedby'], el.disabled ?? false], ['true', ID, false], `${name}: 포커스를 받고 배너를 가리킨다`)
}
const isOpen = (screen, name) => assert.ok(screen.button(name) && !screen.button(name)['aria-disabled'] && !screen.button(name).disabled, `켜 둔 단추: ${name}`)

test('배너는 끝나는 날과 이유를 말하고, 서버 안내와 같은 말로 시작하며 영어가 있다', async () => {
  const { restrictionText } = await load('features/community/restriction.mjs')
  assert.equal(restrictionText(SUSPENDED, fill, 'ko'), '커뮤니티 이용이 제한됐어요. 1월 5일까지 글과 댓글을 쓸 수 없어요.')
  assert.equal(restrictionText({ ...SUSPENDED, endsAt: '2027-01-05T15:00:00Z' }, fill, 'ko'), '커뮤니티 이용이 제한됐어요. 1월 6일까지 글과 댓글을 쓸 수 없어요.')
  assert.equal(restrictionText({ kind: 'BAN', endsAt: null }, fill, 'ko'), '커뮤니티 이용이 제한됐어요. 글과 댓글을 쓸 수 없어요.')
  assert.equal(restrictionText(SUSPENDED, (text, values) => fill(EN[text], values), 'en'), "Community use is restricted. You can't post or comment until January 5.")
  assert.equal(EN['커뮤니티 이용이 제한됐어요. 글과 댓글을 쓸 수 없어요.'], "Community use is restricted. You can't post or comment.")
  const server = read('../backend/src/main/java/kr/timebar/diary/operations/SanctionGate.java')
  assert.ok(server.includes('"커뮤니티 이용이 제한됐어요. "') && server.includes('글과 댓글을 쓸 수 없어요.'))
})

test('이용 제한 안내는 그대로 보이고, 다른 403은 화면의 안내를 쓴다', () => {
  const error = { status: 403, message: '커뮤니티 이용이 제한됐어요. 1월 5일까지 글과 댓글을 쓸 수 없어요.' }
  for (const text of [communityErrorText, challengeErrorText, mentorErrorText]) assert.equal(text(error), error.message)
  assert.match(communityErrorText({ status: 403, message: '접근 권한이 없습니다.' }), /회원만/)
  assert.match(challengeErrorText({ status: 403 }), /회원만/)
})

test('커뮤니티·선배 화면 위에 배너 하나와 문의하기를 보인다', async () => {
  for (const [file, url] of [['CommunityFeedView', '/community'], ['CommunityHomeView', '/community/home?id=c1'], ['CommunityBoardView', '/community/board?id=c1'], ['JoinRequestView', '/community/join?id=c1'], ['MemberManageView', '/community/members?id=c1'], ['ChallengeView', '/community/challenge?id=c1'], ['JoinApprovalsView', '/community/approvals?id=c1']].map(([name, url]) => ['community/' + name, url])
    .concat([['mentor/MentorListView', '/mentors'], ['mentor/MentorMeView', '/mentors/me'], ['mentor/MentorPostView', '/mentors/questions/q1'], ['mentor/MentorProfileView', '/mentors/u2'], ['mentor/MentorWriteView', '/mentors/write']])) {
    const screen = await open(`views/${file}.vue`, url)
    const banners = screen.find('section').filter((el) => el.id === ID)
    assert.equal(banners.length, 1, file)
    assert.equal(banners[0].tone, 'warning')
    assert.match(screen.text(), /커뮤니티 이용이 제한됐어요\. 1월 5일까지 글과 댓글을 쓸 수 없어요\..*이유: 광고 글 반복.*문의하기/, file)
    assert.equal(screen.button('문의하기').href, '/settings/support')
  }
})

test('상태를 읽지 못하면 배너 없이 단추를 켜 두고, 로그인하지 않으면 묻지 않는다', async () => {
  for (const unknown of [() => reply(500, null, '오류'), () => reply(200, null)]) {
    answer = unknown
    const screen = await open('views/community/CommunityFeedView.vue', '/community')
    assert.doesNotMatch(screen.text(), /제한됐어요/)
    isOpen(screen, '+ 커뮤니티 만들기')
  }
  calls = []
  await open('views/community/CommunityFeedView.vue', '/community', null)
  await open('views/mentor/MentorListView.vue', '/mentors', null)
  await open('components/CommunityCreateModal.vue', '/', null)
  assert.deepEqual(calls, [])
})

test('다른 계정으로 바뀌면 앞 계정의 제한을 바로 버린다', async () => {
  const screen = await open('views/community/CommunityFeedView.vue', '/community')
  isBlocked(screen, '+ 커뮤니티 만들기')
  answer = () => reply(200, null)
  await signIn('u9')
  await flush()
  isOpen(screen, '+ 커뮤니티 만들기')
  assert.doesNotMatch(screen.text(), /제한됐어요/)
})

test('겹쳐 읽으면 나중에 물은 답만 쓴다', async () => {
  const waiting = []
  answer = () => new Promise((done) => waiting.push(done))
  await open('views/community/CommunityFeedView.vue', '/community')
  const screen = await open('views/community/CommunityFeedView.vue', '/community')
  assert.equal(waiting.length, 2)
  waiting[1](reply(200, null)); await flush()
  waiting[0](reply(200, SUSPENDED)); await flush()
  isOpen(screen, '+ 커뮤니티 만들기')
})

test('목록과 홈: 만들기와 승인이 필요한 신청을 막고, 바로 가입·초대 수락·나가기는 켜 둔다', async () => {
  const row = (id, more) => ({ id, title: id, membership: 'NONE', joinPolicy: 'open', visibility: 'public', members: 1, capacity: 50, ...more })
  communities = [row('a', { joinPolicy: 'approval' }), row('b'), row('c', { joinPolicy: 'approval', membership: 'INVITED' }), row('d', { membership: 'ACTIVE', role: 'member' })]
  const feed = await open('views/community/CommunityFeedView.vue', '/community')
  isBlocked(feed, '+ 커뮤니티 만들기')
  isBlocked(feed, '가입 신청')
  for (const name of ['가입하기', '초대 수락', '나가기', '둘러보기']) isOpen(feed, name)
  await feed.press('+ 커뮤니티 만들기')
  assert.equal((await load('store/communities.js')).communityComposer.value, false)
  await feed.press('가입 신청')
  assert.equal(feed.router.currentRoute.value.path, '/community')
  await feed.press('가입하기')
  assert.deepEqual(sent(), ['POST /api/communities/b/join'])

  community = row('c1', { joinPolicy: 'approval' })
  const home = await open('views/community/CommunityHomeView.vue', '/community/home?id=c1')
  isBlocked(home, '가입 신청')
  await home.press('가입 신청')
  assert.equal(home.router.currentRoute.value.path, '/community/home')
})

test('만들기 창: 이유를 알리고 보내지 않는다', async () => {
  const modal = await open('components/CommunityCreateModal.vue', '/')
  await modal.type('input', '새 모임')
  assert.match(modal.text(), /커뮤니티 이용이 제한됐어요\. 1월 5일까지/)
  const button = modal.button('커뮤니티 만들기')
  const described = modal.find('p').find((el) => el.id === button['aria-describedby'])
  assert.ok(described && button['aria-disabled'] === 'true')
  await modal.submit()
  assert.deepEqual(sent(), [])
})

test('게시판: 글과 댓글을 막고 좋아요·신고·차단은 켜 둔다. Enter로도 보내지 않는다', async () => {
  const board = await open('views/community/CommunityBoardView.vue', '/community/board?id=c1')
  isBlocked(board, '인증 남기기')
  await board.type('textarea', '오늘의 인증')
  await board.submit()
  await board.press('댓글 0')
  isBlocked(board, '댓글 남기기')
  await board.type('input', '응원')
  await board.submit(1)
  assert.deepEqual(sent(), [])
  for (const name of ['좋아요 0', '신고', '차단', '삭제']) isOpen(board, name)
})

test('가입 신청: 승인이 필요하면 막고, 바로 들어가는 가입은 남길 말 없이 보낸다', async () => {
  community = { ...community, membership: 'NONE', role: null }
  const approval = await open('views/community/JoinRequestView.vue', '/community/join?id=c1')
  isBlocked(approval, '신청 보내기')
  await approval.submit()
  assert.deepEqual(sent(), [])
  community = { ...community, joinPolicy: 'open' }
  const direct = await open('views/community/JoinRequestView.vue', '/community/join?id=c1')
  isOpen(direct, '가입하기')
  assert.equal(direct.find('textarea').length, 0)
  // 보관했던 글이 되살아나 있어도 보내지 않는다
  direct.app._instance.setupState.message = '되살아난 인사말'
  await direct.submit()
  const joined = calls.find((call) => call.method === 'POST')
  assert.deepEqual([joined.path, joined.body?.message ?? ''], ['/api/communities/c1/join', ''])
})

test('방장: 초대를 막고, 내보내기와 승인·거절은 켜 둔다. 거절 사유는 받지 않는다', async () => {
  members = [{ userId: 'u2', nickname: '박', role: 'member' }]
  const manage = await open('views/community/MemberManageView.vue', '/community/members?id=c1')
  isBlocked(manage, '이메일로 초대')
  isOpen(manage, '내보내기')
  await manage.press('이메일로 초대')
  assert.equal(manage.find('dialog').length, 0)
  const approvals = await open('views/community/JoinApprovalsView.vue', '/community/approvals?id=c1')
  isOpen(approvals, '승인')
  await approvals.press('거절')
  assert.equal(approvals.find('textarea').length, 0)
  await approvals.press('거절하기')
  assert.equal(sent().length, 1)
})

test('챌린지: 만들기와 기록 공개 챌린지의 인증을 막고, 참여와 그 밖의 인증은 켜 둔다', async () => {
  const row = (id, more) => ({ id, title: id, startDate: '2020-01-01', days: 100, members: 1, myDays: 0, checkins: [], verify: 'self', ...more })
  const today = new Date().toLocaleDateString('sv-SE')
  challenges = [row('a', { startDate: today, joined: true, openRecords: true, verify: 'record', minMinutes: 10 })]
  const closed = await open('views/community/ChallengeView.vue', '/community/challenge?id=c1')
  isBlocked(closed, '챌린지 만들기')
  isBlocked(closed, '인증하기')
  await closed.press('챌린지 만들기')
  await closed.press('인증하기')
  assert.equal(closed.find('dialog').length, 0)
  challenges = [row('b', { startDate: today, joined: true }), row('c', { startDate: today })]
  const others = await open('views/community/ChallengeView.vue', '/community/challenge?id=c1')
  isOpen(others, '인증하기')
  isOpen(others, '참여하기')
})

test('선배 글: 쓰기와 고치기를 막고, 지우기는 켜 둔다', async () => {
  const mentors = await open('views/mentor/MentorListView.vue', '/mentors')
  isBlocked(mentors, '질문하기')
  assert.equal(mentors.button('질문하기').href, undefined)
  const detail = await open('views/mentor/MentorPostView.vue', '/mentors/questions/q1')
  const edits = detail.find('button').concat(detail.find('a')).filter((el) => el['aria-describedby'] === ID)
  assert.equal(edits.length, 3, '글 수정, 답글 수정, 올리기')
  await detail.type('textarea', '새 댓글')
  await detail.submit()
  await detail.press('댓글 올리기')
  isBlocked(detail, '댓글 올리기')
  isOpen(detail, '삭제')
  const write = await open('views/mentor/MentorWriteView.vue', '/mentors/write')
  isBlocked(write, '글 올리기')
  Object.assign(write.app._instance.setupState.draft, { title: '제목', body: '본문', topic: '면접', jobGroup: '개발' })
  await write.submit()
  assert.deepEqual(sent(), [])
})

test('선배 프로필: 다른 값을 두고 작성 중·쉬는 중으로 바꾸는 저장만 켜 둔다', async () => {
  const screen = await open('views/mentor/MentorMeView.vue', '/mentors/me')
  const draft = screen.app._instance.setupState.draft
  isBlocked(screen, '프로필 저장')
  await screen.submit()
  draft.status = 'RESTING'; draft.intro = '고친 소개'
  await flush()
  isBlocked(screen, '프로필 저장')
  await screen.submit()
  assert.deepEqual(sent(), [])
  draft.intro = '소개'
  await flush()
  isOpen(screen, '프로필 저장')
  await screen.submit()
  assert.deepEqual(sent(), ['PUT /api/mentor/profile'])
  isOpen(screen, '다시 신청')
})

test('사용자 화면의 새 파일은 관리자 모듈을 가져오지 않는다', () => {
  for (const file of ['src/features/community/restriction.mjs', 'src/components/community/RestrictionBanner.vue']) assert.doesNotMatch(read(file), /admin/i)
})
