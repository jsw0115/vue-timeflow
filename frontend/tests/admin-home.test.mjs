// 관리자 첫 화면의 칸과 링크, 역할별로 빠지는 칸, 주소 이동(/admin 첫 화면, /admin/users 사용자 관리)을 확인한다.
// 한계: 열 수와 실제 폭은 브라우저에서 확인한다.
import test, { before, after, afterEach, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { h } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { drawn, load, startSsr, stopSsr } from './helpers/ssr.mjs'
import { EN } from '../src/features/i18n/dictionary.mjs'
import { NAV_ICONS } from '../src/components/icons/iconPaths.mjs'
import { homeMetrics, todoTiles } from '../src/features/admin/homeClient.mjs'

const VIEW = 'views/admin/AdminHomeView.vue'
const read = (path) => readFileSync(new URL('../src/' + path, import.meta.url), 'utf8')
const flush = async () => { for (let n = 0; n < 12; n++) await new Promise((done) => setImmediate(done)) }
const FULL = {
  todo: { newPosts: 12, openBugs: 3, mentorApplications: 2, reports: 5, overdueTickets: 0 },
  weekly: { communityPosts: 14, mentorPosts: 3, mentorAnswers: 6 },
  members: { total: 1200, active: 118 },
  recentAudit: [{ action: 'POST_REMOVE', actor: 'u1', createdAt: '2027-01-02T03:04:05Z' }, { action: 'USER_UPDATE', actor: 'gone-account', createdAt: '2027-01-01T03:04:05Z' }],
}

let home, calls, usersFail, app
before(async () => {
  await startSsr()
  globalThis.fetch = async (url) => {
    const { pathname } = new URL(String(url), 'http://test')
    if (pathname.startsWith('/api/admin/')) calls.push(pathname)
    const answer = (status, data) => ({ status, ok: status < 400, json: async () => ({ success: status < 400, data }) })
    if (pathname === '/api/admin/home') return home ? answer(200, home) : answer(500, null)
    if (pathname === '/api/admin/users') return usersFail ? answer(403, null) : answer(200, { items: [{ id: 'u1', nickname: '민' }], page: 0, size: 100, total: 1 })
    return answer(200, null)
  }
})
after(stopSsr)
beforeEach(async () => {
  home = structuredClone(FULL); calls = []; usersFail = false
  globalThis.document = { body: {}, activeElement: null, documentElement: {}, querySelectorAll: () => [], querySelector: () => null, getElementById: () => null }
  globalThis.Document = globalThis.ShadowRoot = class {}
  const { session } = await load('features/auth/session.js')
  Object.assign(session, { accessToken: 'token', userId: 'admin' })
})
afterEach(async () => {
  app?.unmount(); app = undefined
  const { session } = await load('features/auth/session.js')
  session.userId = undefined
})

async function open() {
  const view = await drawn(VIEW, {}, {
    TbStateView: { props: ['state', 'title', 'action'], setup: (p) => () => h('div', { 'data-state': p.state }, [h('p', p.title), p.action && h('button', { onClick: p.action.onClick }, p.action.label)]) },
    TbButton: { props: ['loading'], setup: (p, { slots }) => () => h('button', slots.default?.()) },
  }, [createRouter({ history: createMemoryHistory(), routes: [{ path: '/:p(.*)*', component: { render: () => null } }] })])
  app = view.app
  await flush()
  const text = (el) => el.text + el.kids.map(text).join('')
  return { ...view, links: () => view.find('a').map((el) => [el.href, text(el)]) }
}

test('받은 수만 정한 순서로 칸이 되고 0도 보인다', () => {
  assert.deepEqual(todoTiles(FULL).map(({ label, to, count }) => [label, to, count]), [
    ['선배 심사 대기', '/admin/mentor-review', 2], ['신고 대기', '/admin/moderation', 5], ['48시간 넘은 문의', '/admin/cs', 0],
    ['버그 미처리', '/admin/cs', 3], ['24시간 새 글', '/admin/posts', 12],
  ])
  assert.deepEqual(todoTiles({ todo: { mentorApplications: 0 } }).map(({ key }) => key), ['mentorApplications'])
  assert.deepEqual(todoTiles({}), [])
  assert.deepEqual(homeMetrics({ members: FULL.members }), [['전체 계정', 1200], ['활성 계정', 118]])
  assert.equal(homeMetrics(FULL).length, 5)
})

test('칸은 목록 링크이고 최근 조치에는 이름·시각과 감사 로그 링크가 있다', async () => {
  const view = await open()
  assert.deepEqual(view.links(), [
    ['/admin/mentor-review', '선배 심사 대기2'], ['/admin/moderation', '신고 대기5'], ['/admin/cs', '48시간 넘은 문의0'],
    ['/admin/cs', '버그 미처리3'], ['/admin/posts', '24시간 새 글12'], ['/admin/audit', '감사 로그'],
  ])
  assert.match(view.text(), /전체 계정1,200/)
  assert.match(view.text(), /새 글 지우기민/)
  assert.match(view.text(), /계정 gone-acc/)
  assert.equal(view.find('time').length, 2)
})

test('역할에 없는 영역은 그리지 않고 사용자 목록도 부르지 않는다', async () => {
  home = { todo: {}, members: { total: 2, active: 1 } }
  const view = await open()
  assert.deepEqual(view.links(), [])
  assert.deepEqual(view.find('h3').map((el) => el.text + el.kids.map((kid) => kid.text).join('')), ['운영 지표'])
  assert.deepEqual(calls, ['/api/admin/home'])
})

test('이름을 읽을 수 없으면 계정 번호로, 조치가 없으면 없다고 보인다', async () => {
  usersFail = true
  assert.match((await open()).text(), /계정 u1/)
  app.unmount()
  home.recentAudit = []
  assert.match((await open()).text(), /아직 관리자 조치가 없어요/)
})

test('불러오지 못하면 다시 시도로 회복한다', async () => {
  home = null
  const view = await open()
  assert.equal(view.find('div').some((el) => el['data-state'] === 'error'), true)
  home = structuredClone(FULL)
  await view.find('button').find((el) => /다시 시도/.test(el.text + el.kids.map((kid) => kid.text).join(''))).on.click()
  await flush()
  assert.match(view.text(), /지금 처리할 것/)
})

test('첫 화면은 관리자 역할 누구나 열고 사용자 관리는 /admin/users에 있다', async () => {
  const { adminItems } = await load('admin/menu.js')
  const { router } = await load('admin/router.js')
  const { canUse } = await load('features/admin/adminClient.mjs')
  const first = adminItems[0], users = adminItems.find((item) => item.name === '사용자 관리')
  assert.deepEqual([first.path, first.name], ['/admin', '관리자 홈'])
  for (const role of ['ADMIN_OPS', 'ADMIN_MENTOR_REVIEW', 'ADMIN_CONTENT', 'ADMIN_SYSTEM', 'SUPER_ADMIN']) assert.ok(canUse([role], first.roles), role)
  assert.deepEqual([users.path, users.roles], ['/admin/users', ['ADMIN_OPS']])
  assert.equal(router.resolve('/admin/users').name, '사용자 관리')
  assert.equal(router.resolve('/admin/billing').name, '구독/결제 관리')
  for (const path of ['/admin', '/admin/users']) assert.ok(NAV_ICONS[path], path)
  const shell = read('AdminApp.vue')
  assert.match(shell, /SERVER_PATHS = new Set\(\[[^\]]*'\/admin\/users'/)
  assert.doesNotMatch(shell, /router\.replace\(firstMenu/)
  assert.match(read('views/admin/AdminSettingsView.vue'), /to="\/admin\/users"/)
  const { SCREENS } = await load('data/screens.js')
  assert.equal(SCREENS.find((screen) => screen.id === 'ADM-001').existingPath, '/admin/users')
})

test('첫 화면 문구에는 영어가 있다', () => {
  const words = ['관리자 홈', '지금 처리할 것', '운영 지표', '최근 관리자 조치', ...todoTiles(FULL).map((tile) => tile.label), ...homeMetrics(FULL).map(([label]) => label)]
  for (const word of words) assert.ok(EN[word], word)
  assert.deepEqual([EN['지금 처리할 것'], EN['운영 지표'], EN['최근 관리자 조치']], ['To do', 'Metrics', 'Recent admin actions'])
})
