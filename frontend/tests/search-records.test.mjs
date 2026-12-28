// 통합 검색이 화면 색인에 없는 경력·포트폴리오·경력 활동·지원 기록·보고서를 서버에서 찾는 흐름(FD-42)을 검사한다.
import test, { before, after, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { createRenderer, h, nextTick, ssrContextKey } from 'vue'
import { createRouter, createMemoryHistory } from 'vue-router'
import { startSsr, stopSsr, load, drawn } from './helpers/ssr.mjs'

const reply = (status, data) => new Response(JSON.stringify(status < 400 ? { success: true, data } : { success: false, message: '안 돼요' }), { status })
const found = (items, total = items.length) => reply(200, { items, total })
const row = (domain, title, more = {}) => ({ id: domain + title, domain, title, ...more })
const sleep = (ms = 0) => new Promise((done) => setTimeout(done, ms))
const settle = () => sleep(260) // 입력이 멈춘 뒤 보내는 시간보다 길게
let originalFetch, session, calls, answer, view, router, closed

async function server(url) {
  const [path, query = ''] = String(url).split('?')
  if (path === '/api/search') { const params = Object.fromEntries(new URLSearchParams(query)); calls.push(params); return answer(params) }
  if (path === '/api/chat/search') return reply(200, { items: [], nextCursor: null })
  return reply(200, [])
}
const signIn = (id) => Object.assign(session, { accessToken: id, userId: id })
const signOut = () => { delete session.userId; delete session.accessToken }
const textOf = (el) => el.text + el.kids.map(textOf).join('')
const hitButtons = () => view.find('button').filter((el) => el.class === 'unified-search-hit')
const hits = () => hitButtons().map(textOf)
const button = (label) => view.find('button').find((el) => textOf(el).trim() === label)
const options = () => view.find('option').map(textOf)
async function type(text) {
  const [input] = view.find('input')
  input.value = text
  input.on.input({ target: input })
  await nextTick()
}
async function pick(label) {
  for (const option of view.find('option')) option.selected = textOf(option) === label
  const [select] = view.find('select')
  select.on.change({ target: select })
  await nextTick()
}
async function open() {
  router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:p(.*)*', component: { render: () => null } }] })
  await router.push('/')
  view = await drawn('components/SearchPanel.vue', { onClose: () => closed++ }, [], [router])
}

before(async () => {
  originalFetch = globalThis.fetch
  globalThis.fetch = server
  await startSsr()
  ;({ session } = await load('features/auth/session.js'))
})
after(async () => { globalThis.fetch = originalFetch; await stopSsr() })
beforeEach(async () => { calls = []; closed = 0; answer = () => found([]); signOut(); await sleep() })
afterEach(async () => { view?.app.unmount(); view = undefined; signOut(); await sleep() })

test('로그아웃 상태에서는 서버 검색을 부르지 않고 새 검색 범위도 없다', async () => {
  await open()
  await type('리뉴얼'); await settle()
  assert.equal(calls.length, 0)
  for (const label of ['경력 프로젝트', '경력 활동', '지원 기록', '보고서']) assert.ok(!options().includes(label), label)
})

test('입력이 멈춘 뒤 한 번만 빠진 다섯 종류를 물어 보이고, 회사명은 보이지 않는다', async () => {
  signIn('a'); await open()
  answer = () => found([
    row('career', '타임바 리뉴얼', { role: '프런트', company: '가려야할회사', startDate: '2026-03-01', endDate: '2026-09-30' }),
    row('job_application', '플랫폼 지원', { body: '면접 준비', company: '가려야할회사' }),
  ])
  await type('리'); await type('리뉴'); await type('리뉴얼')
  assert.equal(calls.length, 0)
  assert.doesNotMatch(view.text(), /검색 결과가 없어요/) // 아직 묻기 전에 없다고 하지 않는다
  assert.match(view.text(), /검색 중/)
  await settle()
  assert.deepEqual(calls, [{ q: '리뉴얼', types: 'career,portfolio,career_activity,job_application,report', page: '0', size: '40' }])
  assert.match(hits()[0], /^경력 프로젝트타임바 리뉴얼2026\D+0?3 ~ 2026\D+0?9 · 프런트$/)
  assert.match(hits()[1], /^지원 기록플랫폼 지원면접 준비$/)
  assert.doesNotMatch(view.text(), /가려야할회사/)
})

test('종류마다 라우터에 있는 화면을 열고 창을 닫는다', async () => {
  const paths = { career: '/work/career', portfolio: '/work/career?tab=portfolio', career_activity: '/career/activities', job_application: '/career/applications', report: '/work' }
  signIn('a'); await open()
  answer = () => found(Object.keys(paths).map((domain) => row(domain, domain)))
  await type('zzz'); await settle() // 화면 색인에는 없는 말
  const { routes } = await load('router/index.js')
  const real = createRouter({ history: createMemoryHistory(), routes })
  for (const [index, path] of Object.values(paths).entries()) {
    hitButtons()[index].on.click(); await sleep()
    assert.equal(router.currentRoute.value.fullPath, path)
    assert.equal(real.resolve(path).matched.at(-1).path, path.split('?')[0])
  }
  assert.equal(closed, 5)
})

test('검색 범위에서 새 종류를 고르면 그 종류만 묻고, 화면 색인의 종류를 고르면 묻지 않는다', async () => {
  signIn('a'); await open()
  for (const label of ['경력 프로젝트', '포트폴리오', '경력 활동', '지원 기록', '보고서']) assert.ok(options().includes(label), label)
  await pick('지원 기록'); await type('면접'); await settle()
  assert.deepEqual(calls.map((call) => call.types), ['job_application'])
  await pick('메뉴·설정'); await settle()
  assert.equal(calls.length, 1)
  await pick('지원 기록'); await settle()
  // 로그아웃으로 고른 종류가 사라지면 전체로 되돌려 화면 색인의 결과가 다시 보인다
  await type('테마'); await settle()
  assert.deepEqual(hits(), [])
  signOut(); await settle()
  assert.ok(hits().length && hits().every((text) => text.startsWith('메뉴·설정')))
})

test('검색어가 바뀐 뒤 늦게 온 응답은 버린다', async () => {
  signIn('a'); await open()
  let release
  answer = ({ q }) => (q === '앞' ? new Promise((done) => { release = () => done(found([row('report', '늦은 보고서')])) }) : found([row('report', '새 보고서')]))
  await type('앞'); await settle()
  await type('뒤'); await settle()
  release(); await sleep()
  assert.deepEqual(hits(), ['보고서새 보고서'])
})

test('계정이 바뀌면 앞 계정의 결과를 바로 비우고 늦게 온 응답도 버린다', async () => {
  signIn('a'); await open()
  answer = () => found([row('report', 'A의 보고서')])
  await type('보고'); await settle()
  assert.deepEqual(hits(), ['보고서A의 보고서'])
  let release
  answer = () => new Promise((done) => { release = () => done(found([row('report', 'A의 늦은 보고서')])) })
  await type('보고서'); await settle()
  answer = () => found([row('report', 'B의 보고서')])
  signIn('b'); await nextTick()
  assert.deepEqual(hits(), [])
  release(); await settle()
  assert.deepEqual(hits(), ['보고서B의 보고서'])
})

test('서버 검색이 실패해도 화면 색인의 결과는 남고, 그 부분만 다시 시도한다', async () => {
  signIn('a'); await open()
  answer = () => reply(500)
  await type('테마'); await settle()
  const local = hits()
  assert.ok(local.length && local.every((text) => text.startsWith('메뉴·설정')))
  assert.match(view.text(), /보고서는 찾지 못했어요/)
  assert.doesNotMatch(view.text(), /검색 결과가 없어요/)
  answer = () => found([row('report', '테마 보고서')])
  button('다시 시도').on.click(); await sleep()
  assert.deepEqual(hits(), [...local, '보고서테마 보고서'])
  assert.doesNotMatch(view.text(), /찾지 못했어요/)
  assert.deepEqual(calls.map((call) => call.page), ['0', '0'])
})

test('더 보기는 다음 쪽을 덧붙이고, 실패하면 받은 결과를 두고 같은 쪽을 다시 묻는다', async () => {
  signIn('a'); await open()
  answer = () => found([row('report', '하나'), row('report', '둘')], 3)
  await type('보고'); await settle()
  answer = () => reply(503)
  button('더 보기').on.click(); await sleep()
  assert.equal(hits().length, 2)
  assert.match(view.text(), /찾지 못했어요/)
  answer = () => found([row('report', '셋')], 3)
  button('다시 시도').on.click(); await sleep()
  assert.deepEqual(hits(), ['보고서하나', '보고서둘', '보고서셋'])
  assert.equal(button('더 보기'), undefined)
  assert.deepEqual(calls.map((call) => call.page), ['0', '1', '1'])
})

// 여기부터는 결과가 여는 /work/career 화면이 이미 열려 있을 때 탭이 따라가는지 본다.
async function careerDocs(t, url) {
  const component = (await load('views/work/CareerDocsView.vue')).default
  const { RECORD_KINDS } = await load('features/search/recordSearch.mjs')
  const target = { addEventListener() {}, removeEventListener() {} }
  globalThis.document = { ...target, visibilityState: 'visible', body: {}, activeElement: null }
  globalThis.window = target
  const routes = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:p(.*)*', component: { render: () => null } }] })
  await routes.push('/tags'); await routes.push(url)
  const node = () => ({})
  const { createApp } = createRenderer({ insert() {}, remove() {}, createElement: node, createText: node, createComment: node, setText() {}, setElementText() {}, parentNode: () => null, nextSibling: () => null, patchProp() {}, querySelector: () => null })
  let vm
  const app = createApp({ render: () => h(component) }).use(routes)
  app.mixin({ created() { if (this.$.type === component) vm = this.$.setupState } })
  app.config.warnHandler = () => {}
  app.provide(ssrContextKey, {})
  app.mount({})
  t.after(() => { app.unmount(); delete globalThis.document; delete globalThis.window })
  await sleep()
  const go = async (to) => { await routes.push(to); await sleep() }
  return { vm, routes, go, open: (domain) => go(RECORD_KINDS[domain].path) }
}

test('경력 화면이 열려 있어도 결과를 누르면 그 탭으로 바뀌고, 모르는 ?tab은 경력기술서다', async (t) => {
  const { vm, go, open } = await careerDocs(t, '/work/career')
  await open('portfolio'); assert.equal(vm.tab, 'portfolio')
  await open('career'); assert.equal(vm.tab, 'career')
  await open('portfolio'); await go('/work/career?tab=nope'); assert.equal(vm.tab, 'career')
})

test('탭 단추로 옮긴 뒤에 같은 주소의 결과를 눌러도 바뀐다. 단추는 방문 기록을 쌓지 않는다', async (t) => {
  const { vm, routes, open } = await careerDocs(t, '/work/career')
  vm.tab = 'portfolio'; await sleep() // 탭 단추
  assert.equal(routes.currentRoute.value.query.tab, 'portfolio')
  await open('career'); assert.equal(vm.tab, 'career')
  await open('portfolio')
  vm.tab = 'resume'; await sleep()
  await open('portfolio'); assert.equal(vm.tab, 'portfolio')
  vm.tab = 'cover'; await sleep()
  routes.back(); await sleep()
  routes.back(); await sleep()
  routes.back(); await sleep()
  routes.back(); await sleep()
  assert.equal(routes.currentRoute.value.fullPath, '/tags')
})

test('결과를 눌러 탭이 바뀌어도 적던 이력서·자기소개서 내용은 남는다', async (t) => {
  signIn('a')
  const { vm, open } = await careerDocs(t, '/work/career?tab=resume')
  vm.resumeDraft = { ...vm.resumeDraft, name: '적던 이름' }
  vm.coverDraft = { ...vm.coverDraft, title: '적던 제목' }
  await open('portfolio'); assert.equal(vm.tab, 'portfolio')
  await open('career'); assert.equal(vm.tab, 'career')
  assert.deepEqual([vm.resumeDraft.name, vm.coverDraft.title], ['적던 이름', '적던 제목'])
})

// 여기부터는 키보드로 "다시 시도"·"더 보기"를 누른 뒤 초점이 검색 창에 남는지 본다. 가짜 DOM은 지워진 요소의 초점만 body로 풀어 disabled는 따로 확인한다.
function fakeDocument(t) {
  const body = {}
  const all = (el) => [el, ...el.kids.flatMap(all)]
  const match = (el, selector) => selector.split(', ').some((one) => {
    const [outer, inner] = one.split(' ')
    if (!inner) return String(el.class ?? '').split(' ').includes(outer.slice(1))
    for (let up = el.up; up; up = up.up) if (String(up.class ?? '').split(' ').includes(outer.slice(1))) return el.tag === inner
    return false
  })
  const querySelectorAll = (selector) => all(view.root).filter((el) => match(el, selector))
  globalThis.document = { body, activeElement: body, querySelector: (selector) => querySelectorAll(selector)[0] ?? null, querySelectorAll }
  t.after(() => { delete globalThis.document })
}
const searchInput = () => view.inputs()[0]
const moreButton = () => view.find('button').find((el) => String(el.class ?? '').includes('record-more'))
async function press(el) { el.focus(); el.on.click(); await sleep() }
// 가짜 요소끼리 assert.equal로 비교하면 실패할 때 차이를 만들다 멈춘다
const focused = (el) => assert.ok(document.activeElement === el, '초점: ' + (document.activeElement === document.body ? 'body' : textOf(document.activeElement) || document.activeElement.type))
const same = (el) => assert.ok(moreButton() === el, '단추가 바뀜')
/** 응답을 붙들어 두는 서버. 돌려준 함수를 부르면 그 응답이 온다. */
function held() {
  let release
  answer = () => new Promise((done) => { release = done })
  return async (response) => { release(response); await sleep() }
}

test('다시 시도: 읽는 동안 단추와 초점이 남고 두 번 보내지 않으며, 끝나면 새 첫 결과로 간다', async (t) => {
  fakeDocument(t)
  signIn('a'); await open()
  answer = () => reply(500)
  await type('테마'); await settle()
  const local = hits().length
  assert.ok(local)
  const pressed = button('다시 시도'), send = held()
  await press(pressed)
  focused(pressed)
  same(pressed)
  assert.equal(pressed['aria-busy'], 'true')
  assert.equal(textOf(pressed), '검색 중…')
  assert.ok(!pressed.disabled)
  assert.doesNotMatch(view.text(), /찾지 못했어요/)
  await press(pressed)
  assert.equal(calls.length, 2)
  await send(found([row('report', '테마 보고서')]))
  focused(hitButtons()[local])
  assert.equal(textOf(document.activeElement), '보고서테마 보고서')
})

test('다시 시도: 결과가 없으면 검색 칸으로, 또 실패하면 같은 단추에 남는다', async (t) => {
  fakeDocument(t)
  signIn('a'); await open()
  answer = () => reply(500)
  await type('zzz'); await settle()
  const pressed = button('다시 시도')
  await press(pressed)
  focused(pressed)
  same(pressed)
  assert.match(view.text(), /찾지 못했어요/)
  answer = () => found([])
  await press(pressed)
  assert.ok(!moreButton(), '단추가 남음')
  focused(searchInput())
})

test('더 보기: 남은 쪽이 있으면 단추에 남고, 실패하면 다시 시도가 되며, 마지막 쪽이면 새 첫 결과로 간다', async (t) => {
  fakeDocument(t)
  signIn('a'); await open()
  answer = () => found([row('report', '하나')], 3)
  await type('zzz'); await settle()
  const pressed = button('더 보기')
  let send = held()
  await press(pressed)
  focused(pressed)
  assert.equal(pressed['aria-busy'], 'true')
  assert.ok(!pressed.disabled)
  await send(found([row('report', '둘')], 3))
  focused(pressed)
  assert.equal(textOf(pressed), '더 보기')
  answer = () => reply(503)
  await press(pressed)
  focused(pressed)
  assert.equal(textOf(pressed), '다시 시도')
  answer = () => found([row('report', '셋')], 3)
  await press(pressed)
  assert.ok(!moreButton(), '단추가 남음')
  assert.equal(textOf(document.activeElement), '보고서셋')
})

test('읽는 동안 다른 곳으로 옮긴 초점은 되돌리지 않는다', async (t) => {
  fakeDocument(t)
  signIn('a'); await open()
  answer = () => found([row('report', '하나')], 2)
  await type('zzz'); await settle()
  const send = held()
  await press(button('더 보기'))
  searchInput().focus()
  await send(found([row('report', '둘')], 2))
  focused(searchInput())
})
