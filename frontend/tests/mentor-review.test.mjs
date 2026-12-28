// 선배 심사 관리자 화면(/admin/mentor-review)·API 모듈·메뉴: 경로와 본문, 빈 반려 사유, 확인 창, 다시 읽기, 증빙 내려받기, 계정 전환을 검사한다.
// 한계: 실제 DOM이 아니라 가짜 렌더러라 포커스 이동·크기·테마는 브라우저에서 확인한다.
import test, { before, after, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { h } from 'vue'
import { startSsr, stopSsr, load, drawn } from './helpers/ssr.mjs'
import { EN } from '../src/features/i18n/dictionary.mjs'
import { documentLang } from '../src/features/i18n/translatedRoutes.mjs'
import { ACCOUNT_ROLES } from '../src/features/admin/adminClient.mjs'
import { NAV_ICONS } from '../src/components/icons/iconPaths.mjs'
import { createMentorReviewClient } from '../src/features/mentor/mentorReviewClient.mjs'

const VIEW = 'views/admin/AdminMentorReviewView.vue'
const read = (path) => readFileSync(new URL('../src/' + path, import.meta.url), 'utf8')
const flush = async () => { for (let n = 0; n < 12; n++) await new Promise((done) => setImmediate(done)) }

test('클라이언트는 정해진 경로·메서드·본문으로 부르고, 새 신청의 버전 0도 보낸다', async () => {
  const calls = []
  const client = createMentorReviewClient({
    request: async (path, options) => { calls.push([options?.method ?? 'GET', path, options?.body && JSON.parse(options.body)]); return [] },
    fetcher: async (path) => { calls.push(['FILE', path]); return { ok: true, blob: async () => new Blob(['x']) } },
  })
  await client.applications()
  await client.decide('a/1', { action: 'APPROVE', version: 0 })
  await client.decide('a1', { action: 'REJECT', reason: '증빙이 흐려요', version: 2 })
  assert.ok(await client.evidence('a1', 'f/1') instanceof Blob)
  await client.mentors()
  await client.revoke('u/1')
  assert.deepEqual(calls, [
    ['GET', '/api/admin/mentor/applications', undefined],
    ['PUT', '/api/admin/mentor/applications/a%2F1', { action: 'APPROVE', version: 0 }],
    ['PUT', '/api/admin/mentor/applications/a1', { action: 'REJECT', reason: '증빙이 흐려요', version: 2 }],
    ['FILE', '/api/admin/mentor/applications/a1/evidence/f%2F1'],
    ['GET', '/api/admin/mentor/mentors', undefined],
    ['DELETE', '/api/admin/mentor/mentors/u%2F1', undefined],
  ])
})

test('반려 사유가 비면 요청하지 않고, 증빙을 거절하면 서버 문구와 상태를 던진다', async () => {
  let asked = 0
  const client = createMentorReviewClient({ request: async () => { asked++ }, fetcher: async () => ({ ok: false, status: 404, json: async () => ({ message: '없어요' }) }) })
  for (const reason of [undefined, '', '   ']) await assert.rejects(client.decide('a1', { action: 'REJECT', reason, version: 0 }), (error) => error.status === 400)
  assert.equal(asked, 0)
  await assert.rejects(client.evidence('a1', 'f1'), (error) => error.status === 404 && error.message === '없어요')
})

test('메뉴는 선배 심사 역할에게만 보이고, 서버에 연결한 화면이라 시연 안내를 붙이지 않는다', async () => {
  const { router } = await load('router/index.js')
  const { adminGroups } = await load('admin/menu.js')
  const item = adminGroups.find((group) => group.label === '운영').items.find((entry) => entry.path === '/admin/mentor-review')
  assert.equal(item.name, '선배 심사')
  assert.deepEqual(item.roles, ['ADMIN_MENTOR_REVIEW'])
  assert.deepEqual(router.resolve('/admin/mentor-review').meta.adminRoles, ['ADMIN_MENTOR_REVIEW'])
  assert.match(read('AdminApp.vue'), /SERVER_PATHS = new Set\(\[[^\]]*'\/admin\/mentor-review'/)
  assert.ok(NAV_ICONS['/admin/mentor-review'])
  assert.equal(documentLang('en', '/admin/mentor-review'), 'en')
  for (const ko of [item.name, item.title]) assert.ok(ko in EN, ko)
  const desc = Object.fromEntries(ACCOUNT_ROLES.map((role) => [role.id, role.desc]))
  assert.equal(desc.ADMIN_MENTOR_REVIEW, '선배 인증 심사')
  assert.equal(desc.MENTOR, '선배 인증을 통과하면 받아요')
  for (const ko of [desc.ADMIN_MENTOR_REVIEW, desc.MENTOR]) assert.ok(ko in EN, ko)
})

test('화면과 모듈의 문구는 영어 사전에 있고, 증빙은 띄우지 않는다', () => {
  const view = read(VIEW)
  const keys = [...view.matchAll(/'([^'\n]*[가-힣][^'\n]*)'/g)].map((m) => m[1])
  assert.ok(keys.length > 20)
  const server = ['자신의 신청은 심사할 수 없어요.', '이용이 중지됐거나 탈퇴를 신청한 계정은 승인할 수 없어요.', '반려 사유에는 줄바꿈이나 보이지 않는 문자를 쓸 수 없어요.', '반려 사유는 1~500자로 써 주세요.', '반려 사유를 써 주세요.', '파일을 내려받지 못했어요.']
  assert.deepEqual([...keys, ...server].filter((ko) => !(ko in EN)), [])
  assert.doesNotMatch(view, /createObjectURL|<img|<iframe|<object|<embed|v-html|window\.open/)
})

// ── 가짜 서버 ──
let applications, mentors, calls, intercept, saved, apps
const reply = (status, data, message = '') => ({ status, ok: status < 400, json: async () => ({ success: status < 400, data, message }), blob: async () => new Blob(['pdf']) })
const application = (more = {}) => ({ id: 'a1', userId: 'u1', nickname: '홍길동', company: '타임바', jobGroup: '개발', yearsBand: '4~6년', createdAt: '2026-12-20T03:00:00Z', files: [{ id: 'f1', name: '재직증명서.pdf', sizeBytes: 2048 }], revokedBefore: 0, version: 0, ...more })
const mentor = (more = {}) => ({ userId: 'u9', nickname: '김선배', company: '눈금', expiresAt: '2099-01-02T03:00:00Z', reportCount: 0, ...more })

before(async () => {
  await startSsr()
  globalThis.fetch = async (url, { method = 'GET', body } = {}) => {
    const path = new URL(String(url), 'http://test').pathname.replace('/api/admin/mentor/', '')
    calls.push({ call: `${method} ${path}`, body })
    const answered = await intercept?.(`${method} ${path}`)
    if (answered) return answered
    if (method === 'GET') return reply(200, path === 'applications' ? applications : path === 'mentors' ? mentors : null)
    if (method === 'PUT') { applications = applications.filter((row) => `applications/${row.id}` !== path); return reply(200, {}) }
    mentors = mentors.filter((row) => `mentors/${row.userId}` !== path)
    return { status: 204, ok: true }
  }
})
after(stopSsr)
beforeEach(async () => {
  applications = [application()]; mentors = [mentor()]; calls = []; intercept = null; saved = []; apps = []
  globalThis.document = { body: { appendChild() {} }, activeElement: null, querySelectorAll: () => [], querySelector: () => null, createElement: () => ({ click() { saved.push(this.download) }, remove() {} }) }
  // v-model이 다시 그릴 때 보는 브라우저 전역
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
const box = (tag, props, draw) => ({ props, setup: (p, { slots }) => () => h(tag, draw(p, slots)) })
const STUBS = {
  TbStateView: { props: ['state', 'title', 'body', 'action'], setup: (p) => () => h('div', { 'data-state': p.state }, [h('p', p.title), p.action?.onClick && h('button', { onClick: p.action.onClick }, p.action.label)]) },
  TbBadge: box('span', ['label', 'variant', 'tone'], (p) => p.label),
  TbField: box('div', ['label', 'help', 'error', 'required'], (p, slots) => [h('label', p.label), p.error ? h('p', p.error) : null, slots.default?.({ id: p.label })]),
  TbButton: { props: ['type', 'variant', 'loading', 'disabled', 'disabledReason', 'to', 'size'], setup: (p, { slots }) => () => h('button', { variant: p.variant, disabled: !!p.disabled }, slots.default?.()) },
  TbModal: box('section', ['title', 'size', 'locked', 'dirty'], (p, slots) => [h('h2', p.title), slots.default?.(), slots.footer?.()]),
}
async function open() {
  const screen = await drawn(VIEW, {}, STUBS)
  apps.push(screen.app)
  await flush()
  const label = (el) => [el, ...el.kids].map((kid) => kid.text).join('').trim()
  return {
    ...screen,
    vm: screen.app._instance.setupState,
    button: (text) => screen.find('button').find((el) => label(el) === text),
    async press(text) { const found = this.button(text); assert.ok(found, `단추 없음: ${text}`); found.on.click(); await flush() },
  }
}
const sent = (call) => calls.filter((c) => c.call === call)
const confirmation = async () => (await load('design-system/components/tbConfirm.js')).confirmState
async function answer(agreed) { (await confirmation()).resolve(agreed); await flush() }
const rejectWith = async (screen, reason) => {
  screen.vm.rejecting.reason = reason
  await flush()
  screen.find('form')[0].on.submit({ preventDefault() {} })
  await flush()
}

test('대기 신청에는 이전 해제 횟수를, 선배 목록에는 만료와 신고 수를 보인다', async () => {
  applications = [application({ revokedBefore: 2 }), application({ id: 'a2', userId: 'abcdef123456', nickname: '', files: [] })]
  mentors = [mentor({ reportCount: 3 }), mentor({ userId: 'u8', nickname: '이만료', expiresAt: '2020-01-02T03:00:00Z' })]
  const screen = await open()
  assert.match(screen.text(), /홍길동/)
  assert.match(screen.text(), /타임바/)
  assert.match(screen.text(), /재직증명서\.pdf/)
  assert.match(screen.text(), /이전 해제2회/)
  assert.match(screen.text(), /이전 해제없음/)
  assert.match(screen.text(), /계정 abcdef12/)
  await screen.press('선배 목록 2')
  assert.match(screen.text(), /김선배/)
  assert.match(screen.text(), /신고 수3건/)
  assert.match(screen.text(), /신고 수0건/)
  assert.equal(screen.text().match(/만료됨/g).length, 1)
})

test('빈 목록과 불러오기 실패를 따로 보이고, 다시 시도하면 읽는다', async () => {
  intercept = () => reply(500, null)
  const screen = await open()
  assert.match(screen.text(), /서버 응답을 확인하지 못했/)
  intercept = null; applications = []; mentors = []
  await screen.press('다시 시도')
  assert.match(screen.text(), /심사할 신청이 없어요/)
  await screen.press('선배 목록 0')
  assert.match(screen.text(), /인증받은 선배가 없어요/)
})

test('대기 탭에는 내려받은 증빙을 지우라는 안내가 결정한 뒤에도 남는다', async () => {
  const phrase = '내려받은 파일은 결정한 뒤 기기에서 지워요.'
  const screen = await open()
  assert.ok(screen.text().includes(phrase))
  await screen.press('선배 목록 1')
  assert.ok(!screen.text().includes(phrase))
  applications = []
  await screen.press('새로 불러오기')
  await screen.press('대기 신청 0')
  assert.ok(screen.text().includes(phrase))
  assert.ok(phrase in EN)
})

test('승인은 확인한 뒤에만 보내고, 두 목록을 다시 읽는다', async () => {
  const screen = await open()
  await screen.press('승인하기')
  assert.match((await confirmation()).opts.description, /증빙 파일은 바로 지워지고 되돌릴 수 없어요/)
  assert.equal(sent('PUT applications/a1').length, 0)
  await answer(false)
  assert.equal(sent('PUT applications/a1').length, 0)
  await screen.press('승인하기')
  await answer(true)
  assert.deepEqual(JSON.parse(sent('PUT applications/a1')[0].body), { action: 'APPROVE', version: 0 })
  assert.equal(sent('GET applications').length, 2)
  assert.equal(sent('GET mentors').length, 2)
  assert.match(screen.text(), /선배 신청을 승인했어요/)
  assert.doesNotMatch(screen.text(), /홍길동/)
})

test('반려는 사유를 써야 보내고, 400이면 입력을 남긴다', async () => {
  const screen = await open()
  await screen.press('반려하기')
  await rejectWith(screen, '  ')
  assert.equal(sent('PUT applications/a1').length, 0)
  assert.match(screen.text(), /반려 사유를 써 주세요/)
  intercept = (call) => call === 'PUT applications/a1' && reply(400, null, '반려 사유에는 줄바꿈이나 보이지 않는 문자를 쓸 수 없어요.')
  await rejectWith(screen, '흐려요')
  assert.match(screen.text(), /보이지 않는 문자/)
  assert.equal(screen.vm.rejecting.reason, '흐려요')
  intercept = null
  await rejectWith(screen, '증빙이 흐려요')
  assert.deepEqual(JSON.parse(sent('PUT applications/a1')[1].body), { action: 'REJECT', reason: '증빙이 흐려요', version: 0 })
  assert.equal(screen.vm.rejecting, null)
  assert.match(screen.text(), /선배 신청을 반려했어요/)
})

test('409는 다시 읽고 서버 문구를 보이며, 일반 충돌 문구는 다른 관리자가 처리했다고 알린다', async () => {
  const screen = await open()
  intercept = (call) => call === 'PUT applications/a1' && reply(409, null, '자신의 신청은 심사할 수 없어요.')
  await screen.press('승인하기'); await answer(true)
  assert.equal(sent('GET applications').length, 2)
  assert.match(screen.text(), /자신의 신청은 심사할 수 없어요/)
  assert.doesNotMatch(screen.text(), /승인했어요/)

  intercept = (call) => { if (call !== 'PUT applications/a1') return; applications = []; return reply(409, null, '요청이 현재 상태와 충돌합니다.') }
  await screen.press('반려하기')
  await rejectWith(screen, '흐려요')
  assert.equal(screen.vm.rejecting, null, '없어진 신청의 창은 닫는다')
  assert.match(screen.text(), /다른 관리자가 먼저 처리했/)
})

test('응답이 끊겨도 다시 읽은 목록에 없으면 다시 보내라고 하지 않는다', async () => {
  const screen = await open()
  intercept = (call) => { if (call === 'PUT applications/a1') { applications = []; throw new TypeError('Failed to fetch') } }
  await screen.press('승인하기'); await answer(true)
  assert.equal(sent('GET applications').length, 2)
  assert.match(screen.text(), /새로 읽은 목록에서는 이미 처리됐어요/)
  assert.doesNotMatch(screen.text(), /다시 시도해 주세요|승인했어요|홍길동/)

  await screen.press('선배 목록 1')
  intercept = (call) => { if (call === 'DELETE mentors/u9') { mentors = []; return reply(500, null) } }
  await screen.press('자격 해제'); await answer(true)
  assert.match(screen.text(), /선배 자격을 해제했어요/)
})

test('응답이 끊기고 신청이 남아 있으면 실패를 알린다', async () => {
  const screen = await open()
  intercept = (call) => { if (call === 'PUT applications/a1') throw new TypeError('Failed to fetch') }
  await screen.press('승인하기'); await answer(true)
  assert.match(screen.text(), /서버에 연결하지 못했어요/)
  assert.match(screen.text(), /홍길동/)
})

test('409 뒤에도 신청이 남아 있으면 다시 보낼 때 새로 읽은 버전을 쓴다', async () => {
  const screen = await open()
  intercept = (call) => { if (call !== 'PUT applications/a1') return; applications = [application({ version: 1 })]; return reply(409, null, '요청이 현재 상태와 충돌합니다.') }
  await screen.press('반려하기')
  await rejectWith(screen, '흐려요')
  intercept = null
  await rejectWith(screen, '흐려요')
  assert.deepEqual(sent('PUT applications/a1').map((c) => JSON.parse(c.body).version), [0, 1])
})

test('충돌 뒤 다시 읽지 못하면 새로 불러왔다고 하지 않는다', async () => {
  const screen = await open()
  intercept = (call) => {
    if (call === 'PUT applications/a1') return reply(409, null, '요청이 현재 상태와 충돌합니다.')
    if (call === 'GET applications') return reply(500, null, '서버 오류가 발생했습니다.')
  }
  await screen.press('승인하기'); await answer(true)
  assert.match(screen.text(), /서버 오류가 발생했습니다/)
  assert.doesNotMatch(screen.text(), /새로 불러왔어요/)
})

test('처리한 뒤 다시 읽지 못해도 처리한 신청을 남기지 않는다', async () => {
  const screen = await open()
  intercept = (call) => call === 'GET applications' && reply(500, null)
  await screen.press('승인하기'); await answer(true)
  assert.match(screen.text(), /선배 신청을 승인했어요/)
  assert.doesNotMatch(screen.text(), /홍길동/)
  assert.match(screen.text(), /심사 대기 0건/)
})

test('자격 해제는 파괴적 확인을 거쳐 보내고 두 목록을 다시 읽는다', async () => {
  const screen = await open()
  await screen.press('선배 목록 1')
  await screen.press('자격 해제')
  const { opts } = await confirmation()
  assert.equal(opts.tone, 'destructive')
  assert.match(opts.description, /대기 중인 새 신청도 취소되고/)
  assert.equal(sent('DELETE mentors/u9').length, 0)
  await answer(true)
  assert.equal(sent('DELETE mentors/u9').length, 1)
  assert.equal(sent('GET applications').length, 2)
  assert.match(screen.text(), /선배 자격을 해제했어요/)
})

test('확인 창이 떠 있는 사이 계정이 바뀌면 보내지 않는다', async () => {
  const screen = await open()
  await screen.press('승인하기')
  await signIn('other')
  await answer(true)
  assert.equal(sent('PUT applications/a1').length, 0)
})

test('자격 해제를 취소하거나, 확인 창이 떠 있는 사이 계정이 바뀌면 보내지 않는다', async (t) => {
  for (const [name, leave, agreed] of [['취소', () => {}, false], ['계정 전환', () => signIn('other'), true]]) {
    await t.test(name, async () => {
      calls = []
      await signIn('admin')
      const screen = await open()
      await screen.press('선배 목록 1')
      await screen.press('자격 해제')
      await leave()
      await answer(agreed)
      assert.equal(sent('DELETE mentors/u9').length, 0)
    })
  }
})

test('증빙은 받은 이름으로 내려받고, 받는 사이 계정이 바뀌거나 화면을 떠나면 저장하지 않는다', async () => {
  let screen = await open()
  await screen.press('내려받기')
  assert.deepEqual(saved, ['재직증명서.pdf'])
  assert.match(screen.text(), /내려받았어요/)

  let release
  intercept = (call) => call.includes('/evidence/') && new Promise((done) => { release = () => done(reply(200)) })
  await screen.press('내려받기')
  await screen.press('내려받기')
  assert.equal(sent('GET applications/a1/evidence/f1').length, 2, '받는 동안 다시 누르면 요청하지 않는다')
  await signIn('other'); release(); await flush()
  assert.equal(saved.length, 1)

  screen = await open()
  await screen.press('내려받기')
  apps.pop().unmount(); release(); await flush()
  assert.equal(saved.length, 1)
})

test('증빙을 받지 못하면 까닭을 보이고, 428은 코드 확인 창을 열며 404는 다시 읽는다', async () => {
  const screen = await open()
  const { adminVerify } = await load('features/admin/admin.js')
  intercept = (call) => call.includes('/evidence/') && reply(428, null, '코드를 한 번 더 확인해 주세요')
  await screen.press('내려받기')
  assert.equal(adminVerify.open, true)
  adminVerify.open = false
  intercept = (call) => call.includes('/evidence/') && reply(404, null, '요청한 리소스를 찾을 수 없습니다.')
  await screen.press('내려받기')
  assert.equal(sent('GET applications').length, 2)
  assert.match(screen.text(), /찾을 수 없습니다/)
  assert.deepEqual(saved, [])
})
