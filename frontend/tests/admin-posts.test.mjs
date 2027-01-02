// 관리자 새 글 화면의 호출 경로, 메뉴(새 글 확인 추가·결제 메뉴 숨김), 목록 상태와 지우기 흐름을 확인한다.
// 한계: 실제 DOM이 아니라 가짜 렌더러라 포커스 이동·줄 자르기·화면 폭은 브라우저에서 확인한다.
import test, { before, after, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createSSRApp, h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { startSsr, stopSsr, load, drawn } from './helpers/ssr.mjs'
import { EN } from '../src/features/i18n/dictionary.mjs'
import { NAV_ICONS } from '../src/components/icons/iconPaths.mjs'
import { createPostsClient } from '../src/features/admin/postsClient.mjs'
import { describeAudit } from '../src/features/admin/auditLog.mjs'

const VIEW = 'views/admin/AdminPostsView.vue'
const read = (path) => readFileSync(new URL('../src/' + path, import.meta.url), 'utf8')
const flush = async () => { for (let n = 0; n < 12; n++) await new Promise((done) => setImmediate(done)) }
const reply = (status, data, message) => ({ status, ok: status < 400, json: async () => ({ success: status < 400, data, message }) })

let calls, community, mentor, intercept, apps
const post = (more = {}) => ({ id: 'p1', communityId: 'c1', communityTitle: '아침 모임', visibility: 'private', authorId: 'u1', authorName: '민', title: '', body: '첫 글 본문', createdAt: '2026-12-29T05:02:00Z', hiddenAt: null, commentCount: 0, pendingReports: 2, version: 3, ...more })
const question = (more = {}) => ({ id: 'm1', kind: 'QUESTION', title: '이직 고민', body: '질문 본문', anonymous: true, createdAt: '2026-12-29T04:40:00Z', status: 'VISIBLE', pendingReports: 0, version: 1, ...more })
const page = (items, total = items.length, n = 0) => ({ items, page: n, size: 20, total })

before(async () => {
  await startSsr()
  globalThis.fetch = async (url, { method = 'GET' } = {}) => {
    const { pathname, search } = new URL(String(url), 'http://test')
    const call = `${method} ${pathname.replace('/api/admin/posts/', '')}${search}`
    if (!pathname.startsWith('/api/admin/posts/')) return reply(200, null)
    calls.push(call)
    const answered = await intercept?.(call)
    if (answered) return answered
    if (method === 'DELETE') {
      community = community.filter((row) => !pathname.endsWith('/' + row.id))
      mentor = mentor.filter((row) => !pathname.endsWith('/' + row.id))
      return { status: 204, ok: true }
    }
    if (pathname.endsWith('/community')) return reply(200, page(community))
    if (pathname.endsWith('/mentor')) return reply(200, page(mentor))
    return reply(200, null)
  }
})
after(stopSsr)
beforeEach(async () => {
  community = [post()]; mentor = [question()]; calls = []; intercept = null; apps = []
  globalThis.document = { body: { appendChild() {} }, activeElement: null, querySelectorAll: () => [], querySelector: () => null, getElementById: () => null, documentElement: {} }
  globalThis.Document = globalThis.ShadowRoot = class {}
  await signIn('admin')
})
afterEach(async () => {
  for (const app of apps.splice(0)) app.unmount()
  const { confirmState } = await load('design-system/components/tbConfirm.js')
  confirmState.resolve?.(false)
  await signIn(undefined)
})
async function signIn(userId) {
  const { session } = await load('features/auth/session.js')
  Object.assign(session, { accessToken: userId, email: userId && `${userId}@example.com` })
  session.userId = userId
}

const STUBS = {
  TbStateView: { props: ['state', 'title', 'body', 'action'], setup: (p) => () => h('div', { 'data-state': p.state }, [h('p', p.title), p.action?.onClick && h('button', { onClick: p.action.onClick }, p.action.label)]) },
  TbBadge: { props: ['label', 'variant', 'tone'], setup: (p) => () => h('span', p.label) },
  TbButton: { props: ['variant', 'loading', 'disabled'], setup: (p, { slots }) => () => h('button', { disabled: !!p.disabled }, slots.default?.()) },
  TbTabs: { props: ['tabs', 'modelValue', 'label'], emits: ['update:modelValue'], setup: (p, { slots, emit }) => () => h('div', [...p.tabs.map((tab) => h('button', { onClick: () => emit('update:modelValue', tab.id) }, tab.label)), slots[`panel-${p.modelValue}`]?.()]) },
}
async function open() {
  const screen = await drawn(VIEW, {}, STUBS)
  apps.push(screen.app)
  await flush()
  const label = (el) => [el, ...el.kids].map((kid) => kid.text).join('').trim()
  return {
    ...screen,
    button: (text) => screen.find('button').find((el) => label(el) === text),
    async press(text) { const found = this.button(text); assert.ok(found, `단추 없음: ${text}`); found.on.click(); await flush() },
  }
}
const confirmation = async () => (await load('design-system/components/tbConfirm.js')).confirmState
async function answer(agreed) { (await confirmation()).resolve(agreed); await flush() }

test('클라이언트는 종류별 쪽을 읽고, 커뮤니티 글은 커뮤니티와 글 번호로, 선배 글은 글 번호로 version을 붙여 지운다', async () => {
  const sent = []
  const client = createPostsClient({ request: async (path, options) => { sent.push([options?.method ?? 'GET', path]) } })
  await client.list('community', 0)
  await client.list('mentor', 2)
  await client.remove('community', { communityId: 'c/1', id: 'p/1', version: 3 })
  await client.remove('mentor', { id: 'm/1', version: 1 })
  assert.deepEqual(sent, [
    ['GET', '/api/admin/posts/community?page=0'],
    ['GET', '/api/admin/posts/mentor?page=2'],
    ['DELETE', '/api/admin/posts/community/c%2F1/p%2F1?version=3'],
    ['DELETE', '/api/admin/posts/mentor/m%2F1?version=1'],
  ])
})

test('새 글 확인 메뉴를 운영 역할에 보이고, 결제 메뉴는 숨기되 주소는 남긴다', async () => {
  const { router } = await load('admin/router.js')
  const { adminItems } = await load('admin/menu.js')
  const item = adminItems.find((entry) => entry.path === '/admin/posts')
  assert.equal(item.name, '새 글 확인')
  assert.deepEqual(router.resolve('/admin/posts').meta.adminRoles, ['ADMIN_OPS'])
  assert.match(read('AdminApp.vue'), /SERVER_PATHS = new Set\(\[[^\]]*'\/admin\/posts'/)
  assert.ok(NAV_ICONS['/admin/posts'])
  for (const ko of [item.name, item.title]) assert.ok(ko in EN, ko)
  assert.equal(router.resolve('/admin/billing').matched.at(-1)?.path, '/admin/billing')

  const { adminAccess } = await load('features/admin/admin.js')
  // 권한 확인은 화면을 만들 때 다시 시작해서, 그리기 직전에 허용 상태를 넣는다
  const { default: RootAdmin } = await load('admin/RootAdmin.vue')
  await router.push('/admin/cs')
  const shell = createSSRApp(RootAdmin).use(router).mixin({ serverPrefetch() { Object.assign(adminAccess, { state: 'allowed', roles: ['SUPER_ADMIN'] }) } })
  const html = await renderToString(shell)
  assert.match(html, />새 글 확인</)
  assert.match(html, />커뮤니티 관리</)
  assert.doesNotMatch(html, />구독\/결제 관리</)
})

test('커뮤니티 탭은 비공개 표시와 신고 수를 보이고, 확인한 뒤에만 지우고 다시 읽는다', async () => {
  const screen = await open()
  assert.match(screen.text(), /첫 글 본문/)
  assert.match(screen.text(), /아침 모임\(비공개\) · 민/)
  assert.match(screen.text(), /신고 2/)
  await screen.press('지우기')
  assert.match((await confirmation()).opts.description, /댓글과 좋아요도 함께 없어지고 되돌릴 수 없어요/)
  await answer(false)
  assert.deepEqual(calls, ['GET community?page=0'])
  await screen.press('지우기')
  await answer(true)
  assert.deepEqual(calls, ['GET community?page=0', 'DELETE community/c1/p1?version=3', 'GET community?page=0'])
  assert.match(screen.text(), /새 글이 없어요/)
})

test('선배 탭의 익명 글은 익명으로 보이고, 숨긴 글에는 지우기가 없다', async () => {
  mentor = [question(), question({ id: 'm2', kind: 'TIP', title: '면접 팁', anonymous: false, authorId: 'u2', authorName: '선배닉', status: 'HIDDEN' })]
  const screen = await open()
  await screen.press('선배')
  assert.match(screen.text(), /선배 질문 · 익명/)
  assert.match(screen.text(), /선배 팁 · 선배닉/)
  assert.match(screen.text(), /숨김/)
  assert.equal(screen.find('li').length, 2)
  assert.equal(screen.find('button').filter((el) => el.kids.map((kid) => kid.text).join('').trim() === '지우기').length, 1)
  await screen.press('지우기')
  assert.match((await confirmation()).opts.description, /답변도 안 보이고 되돌릴 수 없어요/)
  await answer(true)
  assert.ok(calls.includes('DELETE mentor/m1?version=1'))
})

test('선배 글을 숨긴 뒤에는 남아 있는 그 줄이 아니라 다음 줄의 단추로, 다음 줄이 없으면 목록 제목으로 포커스를 옮긴다', async () => {
  mentor = [question({ body: '긴 글\n둘\n셋\n넷' }), question({ id: 'm2', title: '다음 글' })]
  intercept = (call) => {
    if (!call.startsWith('DELETE')) return null
    mentor = mentor.map((row) => (call.includes('/' + row.id + '?') ? { ...row, status: 'HIDDEN' } : row))
    return { status: 204, ok: true }
  }
  const screen = await open()
  const firstButton = (el) => (el.tag === 'button' ? el : el.kids.map(firstButton).find(Boolean))
  globalThis.document.querySelector = (selector) => {
    const id = selector.match(/^\[data-row="(.+)"\] button$/)?.[1]
    const row = screen.find('li').find((el) => el['data-row'] === id)
    return row ? firstButton(row) : null
  }
  await screen.press('선배')
  await screen.press('지우기')
  await answer(true)
  assert.equal(globalThis.document.activeElement, firstButton(screen.find('li')[1]))
  await screen.press('지우기')
  await answer(true)
  assert.equal(globalThis.document.activeElement?.tag, 'h2')
})

test('404와 409는 무슨 일인지 알리고 목록을 다시 읽는다', async () => {
  for (const [status, message] of [[404, '이미 지워진 글이에요'], [409, '내용이 바뀌었어요']]) {
    calls = []
    intercept = (call) => (call.startsWith('DELETE') ? reply(status, null) : null)
    const screen = await open()
    await screen.press('지우기')
    await answer(true)
    assert.ok(screen.text().includes(message), message)
    assert.equal(calls.filter((call) => call === 'GET community?page=0').length, 2)
  }
})

test('불러오는 중, 실패와 다시 시도를 따로 보인다', async () => {
  let release
  intercept = () => new Promise((done) => { release = done })
  const screen = await open()
  assert.equal(screen.find('div').some((el) => el['data-state'] === 'loading'), true)
  release(reply(500, null))
  await flush()
  assert.equal(screen.find('div').some((el) => el['data-state'] === 'error'), true)
  intercept = null
  await screen.press('다시 시도')
  assert.match(screen.text(), /첫 글 본문/)
})

test('20건이 넘으면 쪽을 넘기고, 마지막 쪽의 마지막 글을 지우면 앞쪽을 읽는다', async () => {
  intercept = (call) => (call === 'GET community?page=0' ? reply(200, page([post()], 21)) : call === 'GET community?page=1' ? reply(200, page(calls.some((each) => each.startsWith('DELETE')) ? [] : [post({ id: 'p21', body: '스물한 번째' })], 21, 1)) : null)
  const screen = await open()
  assert.match(screen.text(), /1 \/ 2/)
  await screen.press('다음 쪽')
  assert.match(screen.text(), /스물한 번째/)
  await screen.press('지우기')
  await answer(true)
  assert.equal(calls.at(-1), 'GET community?page=0')
})

test('쪽을 읽는 동안 목록을 그대로 두고 단추를 막으며, 읽고 나면 첫 줄의 단추로 포커스를 옮긴다', async () => {
  let release
  intercept = (call) => (call === 'GET community?page=0' ? reply(200, page([post()], 21)) : call === 'GET community?page=1' ? new Promise((done) => { release = () => done(reply(200, page([post({ id: 'p21', body: '스물한 번째' })], 21, 1))) }) : null)
  const screen = await open()
  const first = () => screen.find('li')[0].kids.flatMap(function all(el) { return [el, ...el.kids.flatMap(all)] }).find((el) => el.tag === 'button')
  globalThis.document.querySelector = (selector) => (selector === '[data-row="p21"] button' ? first() : null)
  await screen.press('다음 쪽')
  assert.match(screen.text(), /첫 글 본문/)
  assert.deepEqual(['지우기', '이전 쪽', '다음 쪽'].map((label) => screen.button(label).disabled), [true, true, true])
  release()
  await flush()
  assert.match(screen.text(), /스물한 번째/)
  assert.equal(globalThis.document.activeElement, first())
  // 숨긴 글만 있어 단추가 없으면 목록 제목으로 옮긴다
  intercept = () => reply(200, page([question({ status: 'HIDDEN' })], 21))
  await screen.press('이전 쪽')
  assert.equal(globalThis.document.activeElement?.tag, 'h2')
})

test('목록 줄의 클래스 이름은 전역 게시글 스타일과 겹치지 않는다', () => {
  const styles = ['styles.css', 'typography.css'].map(read).join('\n')
  const classes = [...read(VIEW).split('<style scoped>')[1].matchAll(/\.((?:admin-)?post-[a-z-]+)/g)].map((match) => match[1])
  assert.ok(classes.length)
  assert.deepEqual(classes.filter((name) => new RegExp(`\\.${name}(?![\\w-])`).test(styles)), [])
})

test('화면 문구는 영어 사전에 있고 감사 로그는 지우기를 한국어로 보인다', () => {
  const keys = [...read(VIEW).matchAll(/'([^'\n]*[가-힣][^'\n]*)'/g)].map((m) => m[1])
  assert.ok(keys.length > 10)
  assert.deepEqual(keys.filter((ko) => !(ko in EN)), [])
  assert.deepEqual(describeAudit({ action: 'POST_REMOVE', detail: { kind: 'MENTOR', id: 'm1' } }), { category: '신고', label: '새 글 지우기', detail: '종류: 선배, 대상 ID: m1', at: '' })
})
