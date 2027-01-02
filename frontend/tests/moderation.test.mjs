// 게시글 신고 요청과 관리자 신고 처리의 상태·요청 본문, 화면 연결을 검사한다(PR-10 UF-117 7-7).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createModerationClient, decisionLabel, isChatReport, isPending, isPostReport, isUserReport, reportedUser, wordingChanged } from '../src/features/admin/moderation.mjs'
import { createShareClient } from '../src/features/share/shareClient.mjs'
import { canReport, reportText, REPORT_REASONS } from '../src/features/legal/reportReasons.mjs'
import { readOperator } from '../src/features/legal/operator.mjs'
import { createCommunityClient } from '../src/features/community/communityClient.mjs'
import { mentorErrorText } from '../src/features/mentor/mentorClient.mjs'
import { EN } from '../src/features/i18n/dictionary.mjs'

test('처리 전 신고는 대기이고, 결정 값은 화면 이름으로 보인다', () => {
  assert.equal(isPending({}), true)
  assert.equal(isPending({ decision: 'IGNORE' }), false)
  assert.equal(decisionLabel({ decision: 'REMOVE' }), '글 삭제')
  assert.equal(decisionLabel({}), '처리 대기')
})

test('신고 시점의 글은 지금 글과 다를 때만 따로 보인다', () => {
  const kept = { reportedTitle: '제목', reportedBody: '본문' }
  assert.equal(wordingChanged(kept, '제목', '본문'), false)
  assert.deepEqual([['고친 제목', '본문'], ['제목', '고친 본문'], [null, null]].map(([title, body]) => wordingChanged(kept, title, body)), [true, true, true])
  assert.equal(wordingChanged({ reportedBody: '답글' }, '질문 제목', '답글'), false, '답글 신고에는 제목이 없다')
  const untitled = { postId: 'p1', reportedBody: '본문' }
  assert.equal(wordingChanged(untitled, '붙인 제목', '본문'), true, '제목 없던 커뮤니티 글에 제목을 붙이면 달라진 글이다')
  assert.deepEqual([null, undefined, ''].map((title) => wordingChanged(untitled, title, '본문')), [false, false, false])
  assert.equal(wordingChanged({ ...untitled, commentId: 'm1' }, '글 제목', '본문'), false, '댓글 신고에는 제목이 없다')
  assert.equal(wordingChanged({ reportedTitle: null, reportedBody: null }, '제목', '본문'), false, '처리를 마친 신고에는 없다')
})

test('회원 신고는 다듬은 사유만, 관리자 처리는 신고자·version·결정을 보낸다', async () => {
  const sent = []
  const request = async (path, options = {}) => { sent.push([options.method ?? 'GET', path, options.body && JSON.parse(options.body)]); return {} }
  await createCommunityClient({ request }).report('c/1', 'p1', ' 광고 ')
  await createModerationClient({ request }).decide({ id: 'r1', ownerId: 'u9', version: 1 }, 'REMOVE')
  await createModerationClient({ request }).list('done', 2)
  assert.deepEqual(sent, [
    ['POST', '/api/communities/c%2F1/posts/p1/report', { reason: '광고' }],
    ['PUT', '/api/admin/moderation/r1', { userId: 'u9', version: 1, action: 'REMOVE' }],
    ['GET', '/api/admin/moderation?state=done&page=2', undefined],
  ])
})

test('하루 신고 한도는 서버 문구를 신고 창에 그대로 보이고 영어 문구가 있다', () => {
  const limited = '신고는 하루 20건까지 할 수 있어요. 급하면 문의로 알려 주세요.'
  const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')
  assert.match(read('../../backend/src/main/java/kr/timebar/diary/operations/ReportIntake.java'), new RegExp(`RATE_LIMITED, "${limited}"`))
  assert.equal(mentorErrorText({ status: 429, message: limited }), limited)
  assert.match(read('../src/components/ReportModal.vue'), /error\.value = e\?\.message[\s\S]*role="alert">\{\{ tr\(error\) \}\}/)
  assert.equal(EN[limited], "You can report up to 20 times a day. Contact us if it's urgent.")
})

test('게시판에는 다른 사람 글에만 신고가 있고, 관리자 신고 화면은 서버를 쓰며 시연 탭이 없다', () => {
  const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')
  assert.match(read('../src/views/community/CommunityBoardView.vue'), /v-if="p\.authorId !== session\.userId"[^>]*@click="openReport\(p\)"/)
  const view = read('../src/views/admin/AdminModerationView.vue')
  assert.match(view, /createModerationClient/)
  assert.doesNotMatch(view, />금칙어 관리<|>매니저 관리<|tab === '금칙어'/)
  assert.match(read('../src/AdminApp.vue'), /'\/admin\/moderation'/)
})

test('채팅 신고는 받은 메시지에만 있고, 관리자는 복사한 원문을 보고 조치함·문제없음으로 처리한다(IMP-101)', () => {
  const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')
  const chat = read('../src/features/chat/views/ChatWorkspace.vue')
  assert.match(chat, /<button v-if="session\.userId && message\.senderId !== chatUserId" type="button" class="chat-report"[^>]*@click="openReport\(message\)"/)
  assert.match(read('../src/features/chat/api/chatApi.js'), /report: \(room, message, reason\) => request\(`\/rooms\/\$\{id\(room\)\}\/messages\/\$\{id\(message\)\}\/report`, 'POST'/)
  assert.equal(isChatReport({ messageId: 'm1' }), true)
  assert.equal(isChatReport({ postId: 'p1' }), false)
  assert.equal(decisionLabel({ decision: 'RESOLVE' }), '조치함')
  assert.match(read('../src/views/admin/AdminModerationView.vue'), /v-if="!isPostReport\(report\)"[^>]*@click="decide\(report, 'RESOLVE'\)"/)
})

test('댓글과 이용자도 신고하고, 글이면 가리기·삭제를, 이용자면 조치함을 쓴다', async () => {
  const sent = []
  const request = async (path, options = {}) => { sent.push([options.method, path, JSON.parse(options.body)]); return {} }
  await createCommunityClient({ request }).reportComment('c1', 'p/1', 'm1', ' 욕설 ')
  await createShareClient({ request }).reportUser('u/1', '사칭')
  assert.deepEqual(sent, [
    ['POST', '/api/communities/c1/posts/p%2F1/comments/m1/report', { reason: '욕설' }],
    ['POST', '/api/users/u%2F1/report', { reason: '사칭' }],
  ])
  assert.deepEqual([{ postId: 'p' }, { postId: 'p', commentId: 'c' }, { messageId: 'm' }, { targetUserId: 'u' }].map(isPostReport), [true, true, false, false])
  assert.equal(isUserReport({ targetUserId: 'u' }), true)
  assert.deepEqual([{ senderId: 's' }, { targetUserId: 't' }, { authorId: 'a' }, {}].map(reportedUser), ['s', 't', 'a', ''])
})

test('신고 사유는 고른 구분과 설명을 한 줄로 보내고, 기타는 설명이 있어야 한다', () => {
  assert.equal(reportText('광고·도배', ' 같은 글 반복 '), '광고·도배: 같은 글 반복')
  assert.equal(reportText('광고·도배', ' '), '광고·도배')
  assert.deepEqual([canReport('', '설명'), canReport('기타', ' '), canReport('기타', '설명'), canReport('개인정보 노출', '')], [false, false, true, true])
  assert.ok(Math.max(...REPORT_REASONS.map((kind) => reportText(kind, 'x'.repeat(180)).length)) <= 200, '서버 한도 200자')
})

test('운영자 이름과 연락처는 둘 다 있어야 보이고, 이메일이 아니면 버린다', () => {
  assert.equal(readOperator().ready, false)
  assert.equal(readOperator({ VITE_OPERATOR_NAME: '운영자' }).ready, false)
  assert.equal(readOperator({ VITE_OPERATOR_NAME: '운영자', VITE_OPERATOR_EMAIL: 'javascript:alert(1)' }).email, '')
  const set = readOperator({ VITE_OPERATOR_NAME: ' 운영자 ', VITE_OPERATOR_EMAIL: 'help@example.com' })
  assert.deepEqual([set.ready, set.name], [true, '운영자'])
})
