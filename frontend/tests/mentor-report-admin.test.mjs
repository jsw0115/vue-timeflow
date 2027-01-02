// 커뮤니티 관리의 선배 탭: 신고 API 경로와 본문, 확인 창, 익명 작성자 확인 전 해제 차단, 영어 문구, 선배 심사의 "탈퇴 신청 중"을 검사한다.
// 한계: 실제 DOM이 아니라 가짜 렌더러라 포커스 이동·크기·테마는 브라우저에서 확인한다.
import test, { before, after, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compile, h } from 'vue'
import { startSsr, stopSsr, load, drawn } from './helpers/ssr.mjs'
import { EN } from '../src/features/i18n/dictionary.mjs'
import { createMentorReportClient } from '../src/features/mentor/mentorReportAdmin.mjs'
import { describeAudit } from '../src/features/admin/auditLog.mjs'

const VIEW = 'views/admin/AdminMentorReports.vue'
const read = (path) => readFileSync(new URL('../src/' + path, import.meta.url), 'utf8')
const flush = async () => { for (let n = 0; n < 12; n++) await new Promise((done) => setImmediate(done)) }
const row = (more = {}) => ({ id: 'r1', targetKind: 'POST', targetId: 'p1', reason: '욕설', title: '질문 제목', body: '질문 본문', anonymous: false, authorChecked: false, author: { userId: 'u1', nickname: '홍길동' }, createdAt: '2026-12-20T03:00:00Z', ...more })
const anonymous = (more = {}) => { const { author, ...rest } = row({ anonymous: true, ...more }); return rest }

let rows, calls, asked, intercept, apps
before(async () => {
  await startSsr()
  globalThis.fetch = async (url, { method = 'GET', body } = {}) => {
    const path = new URL(String(url), 'http://test').pathname.replace('/api/admin/mentor/', '')
    calls.push([`${method} ${path}`, body && JSON.parse(body)])
    const answered = intercept?.(`${method} ${path}`)
    if (answered) return answered
    if (method === 'GET') { asked.push(new URL(String(url), 'http://test').search); return reply(200, paged(rows, url)) }
    if (method === 'POST') return reply(200, { userId: 'u7', nickname: '익명이' })
    const action = body && JSON.parse(body).action
    if (action === 'TEMP_HIDE') {
      const hiddenAt = '2026-12-21T01:00:00Z'
      rows = rows.map((each) => (`reports/${each.id}` === path ? { ...each, hiddenAt } : each))
      return reply(200, { id: path.slice('reports/'.length), action, hiddenAt })
    }
    rows = rows.filter((each) => `reports/${each.id}` !== path)
    return reply(200, {})
  }
})
/** 서버처럼 page 쪽의 20건과 전체 수를 준다. */
const paged = (items, url) => { const page = Number(new URL(String(url), 'http://test').searchParams.get('page') ?? 0); return { items: items.slice(page * 20, page * 20 + 20), page, size: 20, total: items.length } }
const reply = (status, data, message) => ({ status, ok: status < 400, json: async () => ({ success: status < 400, data, message }), headers: new Headers({ 'content-type': 'application/json' }) })
after(stopSsr)
beforeEach(async () => {
  rows = [row()]; calls = []; asked = []; intercept = null; apps = []
  globalThis.document = { body: { appendChild() {} }, activeElement: null, querySelectorAll: () => [], querySelector: () => null }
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
  TbStateView: { props: ['state', 'title', 'body', 'action'], setup: (p) => () => h('div', [h('p', p.title), p.action?.onClick && h('button', { onClick: p.action.onClick }, p.action.label)]) },
  TbBadge: { props: ['label', 'variant'], setup: (p) => () => h('span', p.label) },
  TbButton: { props: ['type', 'variant', 'loading', 'disabled', 'disabledReason'], setup: (p, { slots }) => () => h('button', { disabled: !!p.disabled, reason: p.disabled ? p.disabledReason : undefined }, slots.default?.()) },
}
async function open() {
  const screen = await drawn(VIEW, {}, STUBS)
  apps.push(screen.app)
  await flush()
  const text = (el) => [el, ...el.kids].map((kid) => kid.text).join('').trim()
  const button = (label) => screen.find('button').find((each) => text(each) === label)
  return { ...screen, button, press: async (label) => { const found = button(label); assert.ok(found, label); found.on.click(); await flush() } }
}
async function confirmation() { const { confirmState } = await load('design-system/components/tbConfirm.js'); return confirmState }
async function answer(agreed) { (await confirmation()).resolve(agreed); await flush() }
const sent = (name) => calls.filter(([call]) => call === name)

test('클라이언트는 정해진 경로·메서드·본문으로 부른다', async () => {
  const seen = []
  const client = createMentorReportClient({ request: async (path, options) => { seen.push([options?.method ?? 'GET', path, options?.body && JSON.parse(options.body)]); return [] } })
  await client.list(2)
  await client.author('r/1')
  await client.handle('r/1', 'HIDE')
  assert.deepEqual(seen, [
    ['GET', '/api/admin/mentor/reports?page=2', undefined],
    ['POST', '/api/admin/mentor/reports/r%2F1/author', undefined],
    ['PUT', '/api/admin/mentor/reports/r%2F1', { action: 'HIDE' }],
  ])
})

test('숨김과 자격 해제는 확인한 뒤에만 보내고, 경고와 무시는 바로 보낸다', async () => {
  for (const [label, action] of [['숨김', 'HIDE'], ['자격 해제', 'REVOKE']]) {
    rows = [row()]; calls = []
    const screen = await open()
    await screen.press(label)
    assert.ok((await confirmation()).opts.title)
    assert.match((await confirmation()).opts.description, /답변과 댓글도 안 보여요/)
    await answer(false)
    assert.equal(sent('PUT reports/r1').length, 0)
    await screen.press(label)
    await answer(true)
    assert.deepEqual(sent('PUT reports/r1')[0][1], { action })
    assert.equal(sent('GET reports').length, 2)
  }
  for (const [label, action] of [['경고', 'WARN'], ['무시', 'IGNORE']]) {
    rows = [row()]; calls = []
    const screen = await open()
    await screen.press(label)
    assert.deepEqual(sent('PUT reports/r1')[0][1], { action })
    assert.match(screen.text(), /처리할 선배 신고가 없어요/)
  }
})

test('30일 가리기는 바로 보내고 신고를 목록에 남기며, 가린 때와 나머지 단추를 보인다', async () => {
  const screen = await open()
  await screen.press('30일 가리기')
  assert.deepEqual(sent('PUT reports/r1')[0][1], { action: 'TEMP_HIDE' })
  assert.match(screen.text(), /30일 동안 가렸어요\./)
  assert.match(screen.text(), /2026년 12월 21일부터 가렸어요\. 30일이 지나면 다시 보여요\./)
  assert.equal(screen.button('30일 가리기'), undefined)
  for (const label of ['숨김', '경고', '자격 해제', '무시']) assert.ok(screen.button(label), label)
  await screen.press('무시')
  assert.match(screen.text(), /신고를 처리했어요/)
})

test('30일 가리기는 남아 있는 글과 답변·댓글에만 있고, 이미 가렸던 글이면 서버 문구를 보인다', async () => {
  for (const [more, shown] of [[{}, true], [{ targetKind: 'REPLY', title: undefined }, true], [{ targetKind: 'PROFILE' }, false], [{ body: '' }, false], [{ body: null, purged: true }, false]]) {
    rows = [row(more)]
    assert.equal(Boolean((await open()).button('30일 가리기')), shown, JSON.stringify(more))
  }
  rows = [row()]
  intercept = (call) => call === 'PUT reports/r1' && reply(409, null, '이미 30일 동안 가렸어요. 삭제하거나 문제없음으로 마쳐 주세요.')
  const screen = await open()
  await screen.press('30일 가리기')
  assert.match(screen.text(), /이미 30일 동안 가렸어요\. 삭제하거나 문제없음으로 마쳐 주세요\./)
})

test('익명 신고는 작성자를 확인하기 전에는 해제할 수 없고, 확인한 이름은 그때만 보인다', async () => {
  rows = [anonymous()]
  const screen = await open()
  assert.match(screen.text(), /익명/)
  assert.doesNotMatch(screen.text(), /홍길동|익명이/)
  assert.equal(screen.button('자격 해제').disabled, true)
  assert.match(screen.text(), /작성자를 확인한 뒤에 자격을 해제할 수 있어요/)
  await screen.press('작성자 확인')
  assert.equal(sent('POST reports/r1/author').length, 1)
  assert.match(screen.text(), /익명이/)
  assert.equal(screen.button('자격 해제').disabled, false)
})

test('이미 확인한 신고를 다시 불러오면 해제할 수 있고, 이름은 다시 확인해야 보인다', async () => {
  rows = [anonymous({ authorChecked: true })]
  const screen = await open()
  assert.equal(screen.button('자격 해제').disabled, false)
  assert.ok(screen.button('작성자 확인'))
})

test('다른 관리자가 뒤에 확인해 해제가 거절되면 다시 확인할 수 있다', async () => {
  rows = [anonymous()]
  const screen = await open()
  await screen.press('작성자 확인')
  intercept = (call) => call === 'PUT reports/r1' && reply(409, null, '익명 글은 작성자를 확인한 뒤에 자격을 해제할 수 있어요.')
  await screen.press('자격 해제')
  await answer(true)
  assert.ok(screen.button('작성자 확인'))
  assert.equal(screen.button('자격 해제').disabled, true)
  assert.doesNotMatch(screen.text(), /익명이/)
})

/** drawn()처럼 SFC의 template을 브라우저용으로 엮은 실제 하위 컴포넌트. */
async function real(file) {
  const sfc = (await load(file)).default, source = read(file)
  const setup = (props, context) => { const { __isScriptSetup, ...state } = Object.getOwnPropertyDescriptors(sfc.setup(props, context)); return Object.defineProperties({}, state) }
  return { ...sfc, ssrRender: undefined, setup, render: compile(source.slice(source.indexOf('<template>') + 10, source.lastIndexOf('</template>'))) }
}

test('누른 버튼이 사라지면 다음 행(버튼이 아니라 행 자체)이나 제목으로, 작성자 확인 뒤에는 그 행의 자격 해제로 포커스를 옮긴다', async () => {
  for (const [label, confirms] of [['숨김', true], ['경고', false], ['자격 해제', true], ['무시', false]]) {
    rows = [row(), row({ id: 'r2' })]
    const screen = await open()
    const kids = (el) => [el, ...el.kids.flatMap(kids)]
    const matching = (selector) => kids(screen.root).filter((el) => selector[0] === '#' ? el.id === selector.slice(1) : String(el.class ?? '').split(' ').includes(selector.slice(1)))
    Object.assign(document, { querySelectorAll: matching, querySelector: (selector) => matching(selector)[0] ?? null })
    const buttons = () => screen.find('button').filter((each) => [each, ...each.kids].map((kid) => kid.text).join('').trim() === label)
    for (const last of [false, true]) {
      const pressed = buttons()[0]
      pressed.focus()
      pressed.on.click()
      await flush()
      if (confirms) await answer(true)
      assert.equal(document.activeElement, last ? matching('.mr-heading')[0] : matching('#mr-row-r2')[0], `${label} ${last}`)
      assert.notEqual(document.activeElement, undefined)
    }
  }
  rows = [anonymous()]
  const screen = await open()
  const kids = (el) => [el, ...el.kids.flatMap(kids)]
  const matching = (selector) => kids(screen.root).filter((el) => selector[0] === '#' ? el.id === selector.slice(1) : String(el.class ?? '').split(' ').includes(selector.slice(1)))
  Object.assign(document, { querySelectorAll: matching, querySelector: (selector) => matching(selector)[0] ?? null })
  screen.button('작성자 확인').focus()
  await screen.press('작성자 확인')
  assert.equal(document.activeElement, screen.button('자격 해제'))
})

test('작성자 확인이 거절되어 행이 사라지면 다른 행의 버튼이 아니라 행이나 제목으로 포커스를 옮긴다', async () => {
  for (const status of [404, 409]) for (const rest of [[anonymous({ id: 'r2' })], []]) {
    rows = [anonymous(), ...rest]
    const screen = await open()
    const kids = (el) => [el, ...el.kids.flatMap(kids)]
    const matching = (selector) => kids(screen.root).filter((el) => selector[0] === '#' ? el.id === selector.slice(1) : String(el.class ?? '').split(' ').includes(selector.slice(1)))
    Object.assign(document, { querySelectorAll: matching, querySelector: (selector) => matching(selector)[0] ?? null })
    intercept = (call) => {
      if (call !== 'POST reports/r1/author') return false
      rows = rest
      return reply(status, null, '이미 처리한 신고예요.')
    }
    const pressed = screen.button('작성자 확인')
    pressed.focus()
    pressed.on.click()
    // 가짜 DOM은 사라진 요소의 포커스를 body로 돌리지 않는다
    document.activeElement = document.body
    await flush()
    // equal은 실패할 때 가짜 DOM 전체를 비교 문구로 만들다 멈추므로 ok를 쓴다
    const wanted = rest.length ? matching('#mr-row-r2')[0] : matching('.mr-heading')[0]
    assert.ok(wanted && document.activeElement === wanted, `${status} ${rest.length}: ${document.activeElement?.class}`)
  }
})

test('내용이 지워진 계정의 신고에는 작성자 확인·경고·자격 해제를 내놓지 않는다', async () => {
  rows = [row({ purged: true, anonymous: true, title: '', body: '', author: undefined })]
  const screen = await open()
  for (const label of ['작성자 확인', '경고', '자격 해제']) assert.equal(screen.button(label), undefined, label)
  assert.ok(screen.button('숨김'))
  assert.ok(screen.button('무시'))
  assert.doesNotMatch(screen.text(), /작성자를 확인한 뒤에/)
})

test('행마다 버튼 이름이 다르고, 막힌 자격 해제에는 까닭이 붙는다', async () => {
  rows = [anonymous(), anonymous({ id: 'r2' })]
  const screen = await open()
  const names = screen.find('button').map((each) => each['aria-label']).filter(Boolean)
  assert.equal(names.length, 12)
  assert.equal(new Set(names).size, 12)
  assert.match(names[0], /^작성자 확인/)
  assert.match(screen.button('자격 해제').reason, /작성자를 확인한 뒤에/)
})

test('새로 불러오거나 코드를 다시 확인하면 지난 안내를 지운다', async () => {
  const { adminVerify } = await load('features/admin/admin.js')
  rows = [row()]
  const screen = await open()
  intercept = (call) => call === 'PUT reports/r1' && reply(409, null, '선배가 아닌 작성자예요.')
  await screen.press('경고')
  assert.match(screen.text(), /선배가 아닌 작성자예요/)
  await screen.press('새로 불러오기')
  assert.doesNotMatch(screen.text(), /선배가 아닌 작성자예요/)
  await screen.press('경고')
  adminVerify.done = true
  await flush()
  assert.doesNotMatch(screen.text(), /선배가 아닌 작성자예요/)
  adminVerify.done = false
  intercept = null
  await screen.press('경고')
  assert.match(screen.text(), /신고를 처리했어요/)
  await screen.press('새로 불러오기')
  assert.doesNotMatch(screen.text(), /신고를 처리했어요/)
})

test('커뮤니티 관리는 실제 탭으로 커뮤니티 신고를 먼저 보이고 선배 탭으로 바꾼다', async () => {
  const community = { id: 'c1', ownerId: 'u2', postId: 'p9', postBody: '커뮤니티 신고 글', reason: '광고', createdAt: '2026-12-20T00:00:00Z' }
  const before = globalThis.fetch
  globalThis.fetch = async (url, options) => String(url).includes('/api/admin/moderation') ? reply(200, paged([community], url))
    : String(url).includes('/api/admin/users') ? reply(200, { items: [], total: 0 }) : before(url, options)
  try {
    const components = { ...STUBS, TbTabs: await real('design-system/components/TbTabs.vue'), AdminMentorReports: await real(VIEW) }
    components.AdminMentorReports.components = STUBS
    const screen = await drawn('views/admin/AdminModerationView.vue', {}, components)
    apps.push(screen.app)
    await flush()
    assert.match(screen.text(), /커뮤니티 신고 글/)
    const tab = screen.find('button').find((each) => each.role === 'tab' && [each, ...each.kids].some((kid) => /선배/.test(kid.text)))
    assert.ok(tab)
    tab.on.click()
    await flush()
    assert.match(screen.text(), /질문 본문/)
  } finally { globalThis.fetch = before }
})

test('거절되면 서버 문구를 보이고 다시 읽으며, 지워진 대상도 그린다', async () => {
  rows = [row({ body: null, title: undefined, author: undefined, targetKind: 'REPLY' }), row({ id: 'r2', body: '', anonymous: true })]
  const screen = await open()
  assert.match(screen.text(), /내용이 지워져 볼 수 없어요/)
  intercept = (call) => call === 'PUT reports/r1' && reply(409, null, '선배가 아닌 작성자예요.')
  await screen.press('경고')
  assert.match(screen.text(), /선배가 아닌 작성자예요/)
  assert.equal(sent('GET reports').length, 2)
})

test('신고 시점과 지금이 다르면 둘 다, 같으면 하나만 보인다', async () => {
  const shown = async (more) => { rows = [row(more)]; return (await open()).text() }
  assert.doesNotMatch(await shown({ reportedTitle: '질문 제목', reportedBody: '질문 본문' }), /신고 시점|지금 글/)
  assert.match(await shown({ reportedTitle: '처음 제목', reportedBody: '처음 본문' }), /신고 시점[\s\S]*처음 제목[\s\S]*처음 본문[\s\S]*지금 글[\s\S]*질문 제목[\s\S]*질문 본문/)
  assert.match(await shown({ title: '', body: '', reportedTitle: '처음 제목', reportedBody: '처음 본문' }), /처음 본문[\s\S]*지금은 지워진 글이에요/)
})

test('커뮤니티 신고도 신고 시점과 지금이 다르면 둘 다 보인다', async () => {
  const before = globalThis.fetch
  const shown = async (more) => {
    globalThis.fetch = async (url, options) => String(url).includes('/api/admin/moderation') ? reply(200, paged([{ id: 'c1', ownerId: 'u2', postId: 'p9', reason: '광고', createdAt: '2026-12-20T00:00:00Z', postTitle: null, ...more }], url))
      : String(url).includes('/api/admin/users') ? reply(200, { items: [], total: 0 }) : before(url, options)
    const components = { ...STUBS, TbTabs: await real('design-system/components/TbTabs.vue'), AdminMentorReports: { render: () => null } }
    const screen = await drawn('views/admin/AdminModerationView.vue', {}, components)
    apps.push(screen.app)
    await flush()
    return screen.text()
  }
  try {
    assert.doesNotMatch(await shown({ postBody: '그대로', reportedBody: '그대로' }), /신고 시점/)
    assert.match(await shown({ postBody: '고친 글', reportedTitle: '처음 제목', reportedBody: '처음 글' }), /신고 시점[\s\S]*처음 제목[\s\S]*처음 글[\s\S]*지금 글[\s\S]*고친 글/)
    assert.match(await shown({ postBody: null, reportedBody: '처음 글' }), /처음 글[\s\S]*지금은 지워진 글이에요/)
  } finally { globalThis.fetch = before }
})

test('이미 가렸던 커뮤니티 글을 다시 가리면 까닭을 그대로 보인다', async () => {
  const before = globalThis.fetch
  const refused = (message) => { globalThis.fetch = async (url, options) => String(url).includes('/api/admin/moderation') ? (options?.method === 'PUT' ? reply(409, null, message) : reply(200, paged([{ id: 'c1', ownerId: 'u2', postId: 'p9', reason: '명예훼손', version: 1, createdAt: '2026-12-20T00:00:00Z', postBody: '글' }], url)))
    : String(url).includes('/api/admin/users') ? reply(200, { items: [], total: 0 }) : before(url, options) }
  try {
    for (const [message, shown] of [['이미 30일 동안 가렸어요. 삭제하거나 문제없음으로 마쳐 주세요.', /이미 30일 동안 가렸어요\. 삭제하거나/], ['요청이 현재 상태와 충돌합니다.', /다른 관리자가 먼저 처리했거나/]]) {
      refused(message)
      const components = { ...STUBS, TbTabs: await real('design-system/components/TbTabs.vue'), AdminMentorReports: { render: () => null } }
      const screen = await drawn('views/admin/AdminModerationView.vue', {}, components)
      apps.push(screen.app)
      await flush()
      screen.find('button').find((each) => each['aria-label'] === '신고된 글 가리기: 명예훼손').on.click()
      await flush()
      assert.match(screen.text(), shown)
    }
  } finally { globalThis.fetch = before }
})

/** 그린 화면을 document.querySelector로 찾게 한다. 아이디와 클래스 하나만 쓴다. */
function findable(screen) {
  const kids = (el) => [el, ...el.kids.flatMap(kids)]
  const matching = (selector) => kids(screen.root).filter((el) => selector[0] === '#' ? el.id === selector.slice(1) : String(el.class ?? '').split(' ').includes(selector.slice(1)))
  Object.assign(document, { querySelectorAll: matching, querySelector: (selector) => matching(selector)[0] ?? null })
  return matching
}

test('선배 신고는 20건씩 보이고 대기 수는 전체이며, 마지막 쪽의 마지막 신고를 처리하면 앞쪽으로 간다', async () => {
  rows = Array.from({ length: 20 }, (_, n) => row({ id: 'r' + (n + 1) }))
  const single = await open()
  assert.equal(single.button('다음 쪽'), undefined)
  rows.push(row({ id: 'r21', body: '스물한 번째 본문' }))
  const screen = await open(), matching = findable(screen)
  assert.match(screen.text(), /처리 대기 21건/)
  assert.match(screen.text(), /1 \/ 2/)
  assert.equal(screen.find('li').length, 20)
  assert.equal(screen.button('이전 쪽').disabled, true)
  await screen.press('다음 쪽')
  assert.match(screen.text(), /2 \/ 2/)
  assert.match(screen.text(), /스물한 번째 본문/)
  assert.ok(document.activeElement === matching('#mr-row-r21')[0], '넘긴 쪽의 첫 신고로 포커스를 옮긴다')
  assert.equal(screen.button('다음 쪽').disabled, true)
  asked = []
  screen.button('무시').focus()
  await screen.press('무시')
  assert.deepEqual(asked, ['?page=1', '?page=0'])
  assert.match(screen.text(), /처리 대기 20건/)
  assert.ok(document.activeElement === matching('#mr-row-r1')[0])
})

test('커뮤니티 신고는 대기와 처리함을 따로 20건씩 읽고, 처리하면 다음 신고로 포커스를 옮긴다', async () => {
  const before = globalThis.fetch, report = (n) => ({ id: 'c' + n, ownerId: 'u2', postId: 'p' + n, reason: '광고', version: 1, createdAt: '2026-12-20T00:00:00Z', postBody: `글 ${n}번` })
  let waiting = Array.from({ length: 21 }, (_, n) => report(n + 1)), done = [{ ...report(99), decision: 'IGNORE' }], users = 0, hold, release
  const seen = []
  globalThis.fetch = async (url, options) => {
    const at = new URL(String(url), 'http://test')
    if (at.pathname === '/api/admin/users') { users += 1; return reply(200, { items: [{ id: 'u2', nickname: '신고한이' }], total: 1 }) }
    if (!at.pathname.startsWith('/api/admin/moderation')) return before(url, options)
    if (options?.method === 'PUT') {
      await hold
      const closed = waiting.find((each) => at.pathname.endsWith('/' + each.id))
      waiting = waiting.filter((each) => each !== closed)
      done = [{ ...closed, decision: 'IGNORE' }, ...done]
      return reply(200, done[0])
    }
    seen.push(at.search)
    return reply(200, paged(at.searchParams.get('state') === 'done' ? done : waiting, url))
  }
  try {
    const components = { ...STUBS, TbTabs: await real('design-system/components/TbTabs.vue'), AdminMentorReports: { render: () => null } }
    const screen = await drawn('views/admin/AdminModerationView.vue', {}, components)
    apps.push(screen.app)
    await flush()
    const matching = findable(screen), text = (el) => [el, ...el.kids].map((kid) => kid.text).join('').trim()
    const press = async (label) => { const found = screen.find('button').find((each) => text(each) === label); assert.ok(found, label); found.focus(); found.on.click(); await flush() }
    const focused = (id, why) => assert.ok(document.activeElement === matching(id)[0] && matching(id)[0], why)
    assert.match(screen.text(), /처리 대기 21건/)
    assert.equal(matching('.mod-item').length, 20)
    await press('다음 쪽')
    assert.match(screen.text(), /글 21번[\s\S]*신고한이/)
    focused('#mod-row-u2-c21', '넘긴 쪽의 첫 신고')
    await press('문제없음')
    assert.deepEqual(seen, ['?state=pending&page=0', '?state=pending&page=1', '?state=pending&page=1', '?state=pending&page=0'])
    focused('#mod-row-u2-c1', '앞쪽의 첫 신고')
    hold = new Promise((resolve) => { release = resolve })
    await press('문제없음')
    assert.equal(screen.find('button').find((each) => text(each) === '처리함').disabled, true, '처리하는 동안 목록을 바꾸지 않는다')
    release()
    await flush()
    focused('#mod-row-u2-c2', '다음 신고')
    assert.match(screen.text(), /처리 대기 19건/)
    await press('처리함')
    assert.equal(seen.at(-1), '?state=done&page=0')
    assert.match(screen.text(), /글 1번[\s\S]*글 21번[\s\S]*글 99번/, '서버가 준 순서 그대로다')
    assert.match(screen.text(), /처리 대기 19건/, '처리함에서도 대기 수를 보인다')
    waiting = [report(1)]
    await press('처리 대기')
    await press('문제없음')
    assert.match(screen.text(), /처리할 신고가 없어요/)
    focused('.mod-heading', '남은 신고가 없으면 제목')
    assert.equal(users, 1, '이름은 쪽을 넘길 때마다 다시 읽지 않는다')
  } finally { globalThis.fetch = before }
})

test('불러오기 실패는 다시 시도할 수 있다', async () => {
  intercept = () => reply(500, null)
  const screen = await open()
  assert.match(screen.text(), /서버 응답을 확인하지 못했/)
  intercept = null
  await screen.press('다시 시도')
  assert.match(screen.text(), /질문 본문/)
})

test('커뮤니티 관리에 탭이 있고, 선배 심사는 탈퇴 신청 중을 보이며, 문구는 영어 사전에 있다', () => {
  const page = read('views/admin/AdminModerationView.vue')
  assert.match(page, /<TbTabs[\s\S]*#panel-community[\s\S]*#panel-mentor[\s\S]*<AdminMentorReports/)
  assert.match(read('views/admin/AdminMentorReviewView.vue'), /v-if="row\.withdrawing"[^>]*:label="tr\('탈퇴 신청 중'\)"/)
  const keys = [...read(VIEW).matchAll(/'([^'\n]*[가-힣][^'\n]*)'/g)].map((m) => m[1])
  assert.ok(keys.length > 15)
  const server = ['이미 처리한 신고예요.', '익명 글의 신고에서만 작성자를 확인해요.', '작성자 자료가 없어요.', '내 글의 신고는 직접 처리할 수 없어요.',
    '익명 글은 작성자를 확인한 뒤에 자격을 해제할 수 있어요.', '작성자 자료가 없어 이 처리를 할 수 없어요.', '선배가 아닌 작성자예요.', '이미 신고했어요.', '내 글은 신고할 수 없어요.',
    '광고·영업', '개인정보 요구', '부적절한 조언', '회사 기밀', '욕설', '탈퇴 신청 중', '커뮤니티', '선배', '익명 작성자 확인', '선배 신고 처리', '이미 숨기거나 지운 글이에요.', '이미 30일 동안 가렸어요. 삭제하거나 문제없음으로 마쳐 주세요.', '30일 가리기는 글과 답변·댓글에만 쓸 수 있어요.',
    '신고한 내용을 확인하고 조치했어요.', '신고한 내용을 확인했고, 운영 기준에 어긋나지 않아 그대로 두었어요.', '신고가 들어온 내 글이나 프로필을 확인한 운영자가 경고했어요. 글쓰기 규칙을 지켜 주세요.', '신고한 내용은 이미 지워졌어요.',
    '운영 기준에 맞지 않아 내 선배 글이나 프로필을 숨겼어요. 이의가 있으면 문의로 알려 주세요.',
    '운영 기준에 맞지 않아 내 선배 글이나 프로필을 숨기고 선배 자격을 해제했어요. 이의가 있으면 문의로 알려 주세요.',
    '운영 기준에 맞지 않아 선배 자격을 해제했어요. 이의가 있으면 문의로 알려 주세요.']
  assert.deepEqual([...keys, ...server].filter((ko) => !(ko in EN)), [])
  assert.doesNotMatch(read(VIEW), /window\.confirm|v-html|--c-signal/)
})

test('감사 로그는 선배 신고 처리의 결정을 말로 보인다', () => {
  assert.match(describeAudit({ action: 'MENTOR_REPORT', detail: { action: 'REVOKE' } }).detail, /자격 해제/)
  for (const [action, mentor, community] of [['TEMP_HIDE', '30일 가리기', '30일 가리기'], ['HIDE', '숨김', '가리기'], ['IGNORE', '무시', '문제없음']]) {
    assert.ok(describeAudit({ action: 'MENTOR_REPORT', detail: { action } }).detail.endsWith(mentor))
    assert.ok(describeAudit({ action: 'MODERATION', detail: { action } }).detail.endsWith(community))
  }
})
