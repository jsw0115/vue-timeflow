// 관리자 제재 화면의 요청 본문, 고를 수 있는 종류와 기간, 사유 확인, 처리 중 잠금, 해제 흐름, 신고·새 글 줄의 진입을 확인한다(§5-2, §5-3).
// 한계: 실제 DOM이 아니라 가짜 렌더러라 Esc와 포커스 복귀는 창이 공용 TbModal을 쓰는지까지만 보고, 실제 이동은 브라우저에서 확인한다.
import test, { before, after, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { h } from 'vue'
import { startSsr, stopSsr, load, drawn } from './helpers/ssr.mjs'
import { EN } from '../src/features/i18n/dictionary.mjs'
import { createSanctionClient, isActiveSanction, sanctionName, strongerDays } from '../src/features/admin/sanctionClient.mjs'
import { describeAudit } from '../src/features/admin/auditLog.mjs'

const DAY = 86400000
const at = (days) => new Date(Date.now() + days * DAY).toISOString()
const fill = (text, values = {}) => text.replace(/\{(\w+)\}/g, (_, key) => values[key])
const flush = async () => { for (let n = 0; n < 12; n++) await new Promise((done) => setImmediate(done)) }
const reply = (status, data, message) => ({ status, ok: status < 400, json: async () => ({ success: status < 400, data, message }) })
const suspended = (more = {}) => ({ id: 's1', userId: 'u1', nickname: '민', kind: 'SUSPEND', reason: '광고', startsAt: at(-1), endsAt: at(6), liftedAt: null, liftReason: null, ...more })

let calls, rows, intercept, apps, dialogs
before(async () => {
  await startSsr()
  globalThis.fetch = async (url, { method = 'GET', body } = {}) => {
    const { pathname, search } = new URL(String(url), 'http://test')
    const call = { method, path: pathname + search, body: body && JSON.parse(body) }
    calls.push(call)
    const answered = await intercept?.(call)
    if (answered) return answered
    if (pathname === '/api/admin/users') return reply(200, { items: [{ id: 'u1', nickname: '민', email: 'min@example.com' }, { id: 'u2', nickname: '', email: 'park@example.com' }], total: 2 })
    if (pathname === '/api/admin/sanctions' && method === 'GET') {
      const only = new URLSearchParams(search).get('userId')
      const items = rows.filter((row) => !only || row.userId === only)
      return reply(200, { items, page: 0, size: 20, total: items.length })
    }
    return reply(method === 'POST' ? 201 : 200, {})
  }
})
after(stopSsr)
beforeEach(async () => {
  calls = []; rows = []; intercept = null; apps = []; dialogs = []
  globalThis.document = { body: {}, activeElement: null, querySelectorAll: () => [], querySelector: () => null, getElementById: () => null, documentElement: {} }
  globalThis.Document = globalThis.ShadowRoot = class {}
  const { session } = await load('features/auth/session.js')
  Object.assign(session, { accessToken: 'admin', email: 'admin@example.com', userId: 'admin' })
})
afterEach(async () => {
  for (const app of apps.splice(0)) app.unmount()
  ;(await confirmation()).resolve?.(false)
  const { session } = await load('features/auth/session.js')
  Object.assign(session, { accessToken: undefined, email: undefined, userId: undefined })
})
const confirmation = async () => (await load('design-system/components/tbConfirm.js')).confirmState

const STUBS = {
  TbStateView: { props: ['state', 'title', 'body', 'action'], setup: (p) => () => h('div', [h('p', p.title), p.action?.onClick && h('button', { onClick: p.action.onClick }, p.action.label)]) },
  TbBadge: { props: ['label', 'variant', 'tone'], setup: (p) => () => h('span', p.label) },
  TbButton: { props: ['variant', 'loading', 'disabled'], emits: ['click'], setup: (p, { slots, emit }) => () => h('button', { disabled: !!p.disabled, loading: !!p.loading, onClick: () => p.disabled || p.loading || emit('click') }, slots.default?.()) },
  TbField: { props: ['label', 'help', 'error', 'required'], setup: (p, { slots }) => () => h('div', [h('p', p.label), slots.default?.({ id: 'f', describedby: 'h', invalid: Boolean(p.error) }), h('p', p.help), p.error && h('p', p.error)]) },
  TbSegmented: { props: ['options', 'modelValue', 'label'], emits: ['update:modelValue'], setup: (p, { emit }) => () => h('div', p.options.map((each) => h('button', { onClick: () => emit('update:modelValue', each.value) }, each.label))) },
  TbTabs: { props: ['tabs', 'modelValue', 'label'], emits: ['update:modelValue'], setup: (p, { slots, emit }) => () => h('div', [...p.tabs.map((tab) => h('button', { onClick: () => emit('update:modelValue', tab.id) }, tab.label)), slots[`panel-${p.modelValue}`]?.()]) },
  TbModal: { props: ['title', 'size', 'dirty', 'locked'], emits: ['close'], setup: (p, { slots, emit }) => () => h('dialog', { dirty: p.dirty, locked: p.locked, onClose: () => emit('close') }, [h('h2', p.title), slots.default?.(), slots.footer?.()]) },
  AdminSanctionDialog: { props: ['target'], emits: ['close', 'done'], setup: (p, { emit }) => { dialogs.push({ target: p.target, done: () => emit('done'), close: () => emit('close') }); return () => h('dialog') } },
  AdminSanctions: { render: () => null }, AdminMentorReports: { render: () => null },
}
async function open(file, props = {}) {
  const screen = await drawn('views/admin/' + file, props, STUBS)
  apps.push(screen.app)
  await flush()
  const words = (el) => [el, ...el.kids.flatMap((kid) => [kid, ...kid.kids])].map((kid) => kid.text).join('').trim()
  const button = (text) => screen.find('button').find((el) => words(el) === text)
  return {
    ...screen, button,
    async press(text) { const found = button(text); assert.ok(found, `단추 없음: ${text}`); found.on.click({}); await flush() },
    async type(tag, value) { const el = screen.find(tag)[0]; el.value = value; el.on.input({ target: el }); await flush() },
    radio: (value) => screen.inputs().find((el) => el.type === 'radio' && el.value === value),
    async pick(value) { const el = this.radio(value); el.on.change({ target: el }); await flush() },
  }
}
const sent = () => calls.filter((call) => call.method !== 'GET')

test('제재 요청의 주소와 본문, 이름과 적용 여부', async () => {
  const seen = []
  const client = createSanctionClient({ request: async (path, options = {}) => { seen.push([options.method ?? 'GET', path, options.body && JSON.parse(options.body)]); return { items: [] } } })
  await client.list('all', 2)
  assert.equal(await client.current('u/1'), null)
  await client.create({ userId: 'u1', kind: 'WARN', reason: '광고' })
  await client.lift('s/1', '확인함')
  assert.deepEqual(seen, [
    ['GET', '/api/admin/sanctions?state=all&page=2', undefined],
    ['GET', '/api/admin/sanctions?state=active&userId=u%2F1', undefined],
    ['POST', '/api/admin/sanctions', { userId: 'u1', kind: 'WARN', reason: '광고' }],
    ['PUT', '/api/admin/sanctions/s%2F1/lift', { reason: '확인함' }],
  ])
  const names = [suspended(), suspended({ kind: 'BAN', endsAt: null }), suspended({ kind: 'WARN', endsAt: null })]
  assert.deepEqual(names.map((row) => sanctionName(row, fill)), ['7일 정지', '영구 정지', '경고'])
  assert.deepEqual([...names, suspended({ endsAt: at(-0.1) }), suspended({ liftedAt: at(-0.1) })].map((row) => isActiveSanction(row)), [true, true, false, false, false])
})

test('지금 제재보다 늦게 끝나는 기간만 고른다', () => {
  assert.deepEqual(strongerDays(null), [1, 7, 30])
  assert.deepEqual(strongerDays(suspended({ endsAt: at(6) })), [7, 30])
  assert.deepEqual(strongerDays(suspended({ endsAt: at(29) })), [30])
  assert.deepEqual(strongerDays(suspended({ kind: 'BAN', endsAt: null })), [])
})

test('사유가 있어야 보내고, 기간 정지는 고른 날수를 함께 보낸다', async () => {
  const closed = []
  const dialog = await open('AdminSanctionDialog.vue', { target: { userId: 'u1', name: '민' }, onDone: () => closed.push('done') })
  assert.match(dialog.text(), /대상: 민.*사유는 대상에게 그대로 보여요\. 글 제목이나 신고자를 적지 마세요\. 0\/200/)
  await dialog.press('제재하기')
  assert.match(dialog.text(), /제재 사유를 써 주세요\./)
  await dialog.pick('SUSPEND')
  await dialog.press('30일')
  await dialog.type('textarea', ' 광고 글 반복 ')
  assert.equal(dialog.find('textarea')[0].maxlength, '200')
  assert.match(dialog.text(), /9\/200/)
  await dialog.press('제재하기')
  assert.deepEqual(sent().map((call) => call.body), [{ userId: 'u1', kind: 'SUSPEND', reason: '광고 글 반복', days: 30 }])
  assert.deepEqual(closed, ['done'])
})

test('적용 중인 제재를 보이고 더 센 것과 경고만 고르며, 바꿀 때 그것을 가리킨다', async () => {
  rows = [suspended({ endsAt: at(20), startsAt: at(-10), reason: '도배' })]
  const dialog = await open('AdminSanctionDialog.vue', { target: { userId: 'u1', name: '민' } })
  assert.match(dialog.text(), /지금 제재: 30일 정지.*이유: 도배/)
  // 경고는 지금 제재를 끝내지 않는다
  assert.doesNotMatch(dialog.text(), /바꾸면 지금 제재는 끝나요/)
  await dialog.pick('SUSPEND')
  assert.match(dialog.text(), /바꾸면 지금 제재는 끝나요/)
  assert.ok(dialog.button('30일') && !dialog.button('7일') && !dialog.button('1일'))
  await dialog.type('textarea', '계속 도배')
  await dialog.pick('WARN')
  await dialog.press('제재하기')
  await dialog.pick('SUSPEND')
  await dialog.press('제재하기')
  assert.deepEqual(sent().map((call) => call.body), [{ userId: 'u1', kind: 'WARN', reason: '계속 도배' }, { userId: 'u1', kind: 'SUSPEND', reason: '계속 도배', days: 30, replaceId: 's1' }])

  rows = [suspended({ kind: 'BAN', endsAt: null })]
  const banned = await open('AdminSanctionDialog.vue', { target: { userId: 'u1', name: '민' } })
  assert.deepEqual(['WARN', 'SUSPEND', 'BAN'].map((kind) => Boolean(banned.radio(kind).disabled)), [false, true, true])
})

test('영구 정지는 한 번 더 묻고, 보내는 동안에는 닫거나 다시 보내지 않는다', async () => {
  const heard = []
  const dialog = await open('AdminSanctionDialog.vue', { target: { userId: 'u1', name: '민' }, onClose: () => heard.push('close'), onDone: () => heard.push('done') })
  await dialog.type('textarea', '계속 광고')
  await dialog.pick('BAN')
  await dialog.press('제재하기')
  const asked = await confirmation()
  assert.deepEqual([asked.open, asked.opts.tone, asked.opts.title], [true, 'destructive', '민님을 영구 정지할까요?'])
  asked.resolve(false)
  await flush()
  assert.equal(sent().length, 0)

  let finish
  intercept = (call) => call.method === 'POST' && new Promise((done) => { finish = () => done(reply(201, {})) })
  await dialog.press('제재하기')
  ;(await confirmation()).resolve(true)
  await flush()
  assert.deepEqual([dialog.find('dialog')[0].locked, dialog.button('취소').disabled, dialog.button('제재하기').loading], [true, true, true])
  await dialog.press('제재하기')
  dialog.find('dialog')[0].on.close()
  assert.deepEqual([sent().length, heard.length], [1, 0])
  finish()
  await flush()
  assert.deepEqual(heard, ['done'])
})

test('그사이 제재가 바뀌었으면 사유를 두고 지금 제재를 다시 읽는다', async () => {
  const dialog = await open('AdminSanctionDialog.vue', { target: { userId: 'u1', name: '민' } })
  await dialog.pick('SUSPEND')
  await dialog.type('textarea', '광고')
  intercept = (call) => {
    if (call.method !== 'POST') return
    rows = [suspended({ kind: 'BAN', endsAt: null })]
    return reply(409, null, '적용 중인 제재가 바뀌었어요. 목록을 새로 불러와 주세요.')
  }
  await dialog.press('제재하기')
  assert.match(dialog.text(), /지금 제재: 영구 정지.*그사이 제재가 바뀌었어요\./)
  assert.equal(dialog.find('textarea')[0].value, '광고')
  intercept = (call) => call.method === 'POST' && reply(403, null, '접근 권한이 없습니다.')
  await dialog.press('제재하기')
  assert.match(dialog.text(), /관리자 계정은 최고 관리자만 제재할 수 있어요\./)
})

test('대상 없이 열면 계정을 찾아 고른다. 지금 제재를 읽지 못하면 보낼 수 없다', async () => {
  const dialog = await open('AdminSanctionDialog.vue')
  assert.equal(dialog.button('제재하기'), undefined)
  await dialog.type('input', 'PARK')
  intercept = (call) => call.path.startsWith('/api/admin/sanctions') && reply(500, null, '잠시 뒤 다시 시도해 주세요.')
  await dialog.press('park@example.compark@example.com')
  assert.match(dialog.text(), /대상: park@example\.com/)
  assert.equal(dialog.button('제재하기').disabled, true)
  intercept = null
  await dialog.press('다시 시도')
  assert.equal(dialog.button('제재하기').disabled, false)
})

test('제재 탭은 적용 중인 것을 사유와 함께 해제하고, 전체에서는 끝난 것도 보인다', async () => {
  rows = [suspended()]
  const tab = await open('AdminSanctions.vue')
  assert.match(tab.text(), /민7일 정지.*광고/)
  await tab.press('제재 해제')
  const modal = () => tab.find('dialog')[0]
  assert.match(tab.text(), /민님의 제재를 해제할까요\?/)
  const lift = () => tab.find('button').filter((el) => el.kids.some((kid) => kid.text === '제재 해제')).at(-1)
  lift().on.click(); await flush()
  assert.match(tab.text(), /해제 사유를 써 주세요\./)
  await tab.type('input', ' 확인함 ')
  rows = []
  lift().on.click(); await flush()
  assert.deepEqual(sent(), [{ method: 'PUT', path: '/api/admin/sanctions/s1/lift', body: { reason: '확인함' } }])
  assert.equal(modal(), undefined)
  assert.match(tab.text(), /제재를 해제했어요\. 대상에게 알림이 가요\..*적용 중인 제재가 없어요/)

  rows = [suspended({ liftedAt: at(0), liftReason: '확인함' }), suspended({ id: 's2', endsAt: at(-0.1) }), suspended({ id: 's3', kind: 'WARN', endsAt: null })]
  await tab.press('전체')
  assert.equal(calls.at(-1).path, '/api/admin/sanctions?state=all&page=0')
  assert.match(tab.text(), /해제: 확인함.*기간이 끝났어요.*경고/)
  assert.equal(tab.button('제재 해제'), undefined)

  await tab.press('제재하기')
  assert.equal(dialogs.at(-1).target ?? null, null)
  dialogs.at(-1).done(); await flush()
  assert.match(tab.text(), /제재했어요\. 대상에게 알림이 가요\./)
})

test('신고와 새 글의 줄에서 작성자를 바로 제재하고, 작성자를 모르는 줄에는 단추가 없다', async () => {
  const list = (items) => reply(200, { items, page: 0, size: 20, total: items.length })
  const report = (more) => ({ id: 'r1', ownerId: 'o1', version: 1, postId: 'p1', postBody: '본문', reason: '광고', createdAt: at(-1), ...more })
  intercept = (call) => call.path.startsWith('/api/admin/moderation') && list([report({ authorId: 'u1' }), report({ id: 'r2', postBody: null })])
  const reports = await open('AdminModerationView.vue')
  assert.ok(reports.button('제재'), '제재 탭')
  assert.equal(reports.find('button').filter((el) => el.text === '작성자 제재').length, 1)
  assert.equal(reports.button('작성자 제재')['aria-label'], '민님, 작성자 제재')
  await reports.press('작성자 제재')
  assert.deepEqual({ ...dialogs.at(-1).target }, { userId: 'u1', name: '민' })
  dialogs.at(-1).done(); await flush()
  assert.match(reports.text(), /제재했어요\. 대상에게 알림이 가요\./)

  // 글이 아닌 신고에는 작성자가 없다
  intercept = (call) => call.path.startsWith('/api/admin/moderation') && list([{ id: 'r3', ownerId: 'o1', version: 1, targetUserId: 'u1', reason: '사칭', createdAt: at(-1) }])
  const person = await open('AdminModerationView.vue')
  assert.equal(person.button('작성자 제재'), undefined)
  assert.equal(person.button('제재하기')['aria-label'], '민님 제재하기')
  assert.ok(person.text().includes('처리 대기 1건'))
  await person.press('처리함')
  intercept = (call) => call.path.startsWith('/api/admin/moderation') && reply(200, { items: [], page: 0, size: 20, total: call.path.includes('pending') ? 3 : 0 })
  await person.press('새로 불러오기')
  assert.ok(person.text().includes('처리 대기 3건'), '처리함에서 새로 불러와도 대기 수를 다시 센다')

  const post = { version: 1, title: '', body: '본문', createdAt: at(-1), pendingReports: 0, hiddenAt: null }
  intercept = (call) => call.path.startsWith('/api/admin/posts/mentor') ? list([{ ...post, id: 'm1', kind: 'QUESTION', anonymous: true, status: 'VISIBLE' }])
    : call.path.startsWith('/api/admin/posts/') && list([{ ...post, id: 'p1', communityId: 'c1', communityTitle: '모임', visibility: 'public', authorId: 'u2', authorName: '박', commentCount: 0 }])
  const posts = await open('AdminPostsView.vue')
  await posts.press('작성자 제재')
  assert.deepEqual({ ...dialogs.at(-1).target }, { userId: 'u2', name: '박' })
  await posts.press('선배')
  assert.equal(posts.button('작성자 제재'), undefined)

  const mentor = { version: 1, targetKind: 'POST', title: '제목', body: '본문', reason: '광고·도배', createdAt: at(-1), purged: false, hiddenAt: null }
  intercept = (call) => call.method === 'POST' ? reply(200, { userId: 'u9', nickname: '숨은 사람' }) : call.path.startsWith('/api/admin/mentor/reports') && list([{ ...mentor, id: 'n1', anonymous: true }])
  const mentors = await open('AdminMentorReports.vue')
  assert.equal(mentors.button('작성자 제재'), undefined)
  await mentors.press('작성자 확인')
  await mentors.press('작성자 제재')
  assert.deepEqual({ ...dialogs.at(-1).target }, { userId: 'u9', name: '숨은 사람' })
})

test('제재 창은 공용 창을 쓰고, 문구와 감사 이름에 영어가 있다', () => {
  const read = (path) => readFileSync(new URL('../src/' + path, import.meta.url), 'utf8')
  const files = ['views/admin/AdminSanctions.vue', 'views/admin/AdminSanctionDialog.vue'].map(read)
  for (const source of files) assert.match(source, /<TbModal [^>]*@close="close/)
  const words = files.flatMap((source) => [...source.matchAll(/tr\('([^']+)'/g)].map((found) => found[1]))
  assert.deepEqual([...words, '운영 기준에 따라 경고를 받았어요. 이유: {reason}', '커뮤니티 이용 제한이 해제됐어요.'].filter((word) => !(word in EN)), [])
  assert.deepEqual(describeAudit({ action: 'SANCTION_CREATE', detail: { kind: 'BAN', replaceId: 's1' } }), { category: '신고', label: '커뮤니티 제재', detail: '종류: 영구 정지, 바꾼 제재: s1', at: '' })
  assert.equal(describeAudit({ action: 'SANCTION_LIFT', detail: { kind: 'SUSPEND' } }).detail, '종류: 기간 정지')
})
