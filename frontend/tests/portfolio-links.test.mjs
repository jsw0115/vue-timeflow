// 포트폴리오 공개 링크의 요청 본문·문구와, 공개 화면이 글자로만 그리고 링크 공개는 검색 수집을 막는지 검사한다(Q-22).
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createSSRApp, createRenderer, h, nextTick, ref, ssrContextKey } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { createRouter, createMemoryHistory } from 'vue-router'
import { startSsr, stopSsr, load } from './helpers/ssr.mjs'
import { DEFAULT_LINK_DAYS, LINK_DAYS, createPortfolioLinkClient, expiryText, linkErrorText, liveItemIds, publicPagePath, scopeLabel } from '../src/features/career/portfolioLinks.mjs'
import { publishable, teamStatusText } from '../src/features/career/portfolioItems.mjs'

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')

test('요청 본문: 링크 공개는 기간을 보내고 전체 공개는 보내지 않는다', async () => {
  const calls = []
  const client = createPortfolioLinkClient(async (path, options = {}) => { calls.push([options.method ?? 'GET', path, options.body]); return {} })
  await client.create({ itemIds: ['p1'], scope: 'link', expiresInDays: 30 })
  await client.create({ itemIds: ['p1', 'p2'], scope: 'public', expiresInDays: 30 })
  await client.list()
  await client.revoke('abc/def')
  assert.deepEqual(calls, [
    ['POST', '/api/work/portfolio-links', '{"itemIds":["p1"],"scope":"link","expiresInDays":30}'],
    ['POST', '/api/work/portfolio-links', '{"itemIds":["p1","p2"],"scope":"public"}'],
    ['GET', '/api/work/portfolio-links', undefined],
    ['DELETE', '/api/work/portfolio-links/abc%2Fdef', undefined],
  ])
  assert.deepEqual(LINK_DAYS, [1, 7, 30, 90])
  assert.equal(DEFAULT_LINK_DAYS, 90)
  const server = read('../../backend/src/main/java/kr/timebar/diary/work/PortfolioLinkController.java')
  assert.match(server, /LINK_DAYS = Set\.of\(1, 7, 30, 90\)/)
  assert.match(server, /DEFAULT_LINK_DAYS = 90/)
})

test('문구: 범위 이름·만료·오류', () => {
  assert.equal(scopeLabel('public'), '전체 공개')
  assert.equal(scopeLabel(undefined), '링크 공개')
  const now = Date.parse('2026-11-22T00:00:00Z')
  assert.equal(expiryText({ expiresAt: '2026-11-29T00:00:00Z' }, now), '7일 뒤 닫혀요')
  assert.equal(expiryText({}, now), '닫을 때까지 열려 있어요')
  assert.equal(expiryText({ expiresAt: '2026-11-21T00:00:00Z' }, now), '기간이 지났어요')
  assert.match(linkErrorText({ status: 409 }), /너무 많아요|닫아 주세요/)
  assert.equal(publicPagePath('T'.repeat(43)), '/p/' + 'T'.repeat(43))
})

test('공개 화면은 로그인 없이 열리는 bare 경로이고, 내용을 글자로만 그리며 링크 공개는 noindex다', () => {
  const router = read('../src/router/index.js')
  const bare = router.slice(router.indexOf('const bareRoutes'), router.indexOf('export const navItems'))
  assert.match(bare, /path: '\/p\/:token'/)
  const view = read('../src/views/share/PublicPortfolioView.vue')
  assert.doesNotMatch(view, /v-html/)
  assert.match(view, /noindex, nofollow/)
  assert.match(view, /setNoIndex\(data\?\.scope !== 'public'\)/)
  assert.match(view, /setNoIndex\(true\)/)
})

test('로그인 상태 포트폴리오 탭은 "준비 중" 대신 공개 링크 관리를 보인다', () => {
  const docs = read('../src/views/work/CareerDocsView.vue')
  assert.match(docs, /<PortfolioLinkPanel v-if="onServer" :items="portfolio" :bundles="pickableBundles" \/>/)
  assert.doesNotMatch(docs, /링크로 공개하는 기능은 아직 준비 중/)
  const panel = read('../src/components/PortfolioLinkPanel.vue')
  assert.match(panel, /rel="noopener noreferrer"/)
  assert.match(panel, /이 주소는 지금만 보여요/)
})

// Vue는 <template> 앞머리 빈칸을 지우므로(BUG-019) 가운뎃점 앞 빈칸은 실제로 그려 본다
const plain = (html) => html.replace(/<[^>]*>/g, '')
const tr = (text, values) => text.replace('{n}', values?.n)

test('공개 링크 줄: 만료 안내와 "· 비밀번호 있음" 사이에 빈칸이 있다(IMP-031 14)', async () => {
  const template = read('../src/components/PortfolioLinkPanel.vue').match(/<span class="portfolio-link-info">.*?<\/span>/)[0]
  const render = (link) => renderToString(createSSRApp({ template, setup: () => ({ link, titleOf: () => '항목', tr, scopeLabel, expiryText: () => '7일 뒤 닫혀요', absoluteUrl: () => '/p/t' }) }))
  assert.equal(plain(await render({ scope: 'link', itemIds: ['a'], protected: true })), '링크 공개 · 항목7일 뒤 닫혀요 · 비밀번호 있음')
  assert.equal(plain(await render({ scope: 'link', itemIds: ['a'], protected: true, token: 't' })), '링크 공개 · 항목7일 뒤 닫혀요 · 비밀번호 있음 · 공개 화면 열기')
})

test('포트폴리오 항목 줄: 근거 건수와 "· 지워진 근거 있음" 사이에 빈칸이 있다(IMP-031 14)', async () => {
  const template = read('../src/views/work/CareerDocsView.vue').match(/<span class="portfolio-title">.*?<\/small>/)[0] + '</span>'
  const p = { title: '항목', activityIds: ['x'] }
  const render = (broken) => renderToString(createSSRApp({ template, setup: () => ({ p, onServer: true, tr, evidence: () => ({ activities: [{ broken }], experience: null }), attachmentCountText: () => '', portfolioAttachmentStore: { countsFor: () => ({}) } }) }))
  assert.equal(plain(await render(true)), '항목근거 1건 · 지워진 근거 있음')
  assert.equal(plain(await render(false)), '항목근거 1건')
})

test('링크 만들기에는 지금 있는 항목만 보낸다. 지운 항목의 ID가 남아 404가 되지 않는다(IMP-031 11)', async () => {
  const items = [{ id: 'a' }, { id: 'b' }]
  assert.deepEqual(liveItemIds(['b', 'gone', 'a'], items), ['b', 'a'])
  assert.deepEqual(liveItemIds(['gone'], items), [])
  assert.deepEqual(liveItemIds(['a'], []), [])
  // 패널은 이 값으로 요청 본문을 만들고, 남은 항목이 없으면 만들 수 없다
  const panel = read('../src/components/PortfolioLinkPanel.vue')
  assert.match(panel, /const liveSelected = computed\(\(\) => liveItemIds\(selected\.value, props\.items\)\)/)
  assert.match(panel, /const canCreate = computed\(\(\) => liveSelected\.value\.length > 0/)
  assert.match(panel, /client\.create\(\{ itemIds: liveSelected\.value,/)
  const calls = []
  const client = createPortfolioLinkClient(async (path, options) => { calls.push(JSON.parse(options.body).itemIds); return {} })
  await client.create({ itemIds: liveItemIds(['gone', 'a'], items), scope: 'public' })
  assert.deepEqual(calls, [['a']])
})

// 팀 결과물에서 가져온 항목(PR-26 ③). teamStatus는 서버가 넣고, 승인된 것만 공개 링크에 실린다
const team = (id, teamStatus) => ({ id, title: id, teamResultId: 'r-' + id, teamStatus })
const teamItems = [{ id: 'own', title: 'own' }, team('ok', 'approved'), team('wait', 'pending'), team('lost', 'gone'), team('unknown')]

test('공개 링크에 실을 ID는 승인 전·원본 삭제·상태를 모르는 팀 결과물 항목을 뺀다', () => {
  assert.deepEqual(liveItemIds(['own', 'ok', 'wait', 'lost', 'unknown', 'deleted'], teamItems), ['own', 'ok'])
})

test('링크 항목 체크: 승인 안 된 팀 결과물 항목은 끄고 이유를 적으며, 고른 뒤 승인이 취소돼도 체크가 남지 않는다', async () => {
  const template = read('../src/components/PortfolioLinkPanel.vue').match(/<label v-for="item in items" :key="item\.id" class="portfolio-check">.*?<\/label>/)[0]
  const selected = ['own', 'wait']
  const html = await renderToString(createSSRApp({ template: `<div>${template}</div>`, setup: () => ({ items: teamItems, selected, liveSelected: liveItemIds(selected, teamItems), publishable, teamStatusText, tr, toggle: () => {} }) }))
  const rows = Object.fromEntries(html.match(/<label.*?<\/label>/g).map((row) => [plain(row).split('팀 결과물')[0], row]))
  const input = (id) => rows[id].match(/<input[^>]*>/)[0]
  for (const id of ['own', 'ok']) {
    assert.doesNotMatch(input(id), / disabled/, id)
    assert.equal(plain(rows[id]), id)
  }
  for (const id of ['wait', 'lost', 'unknown']) assert.match(input(id), / disabled/, id)
  assert.equal(plain(rows.wait), 'wait팀 결과물 · 공개 승인 전')
  assert.equal(plain(rows.lost), 'lost팀 결과물 · 승인받을 수 없음(원본 삭제)')
  assert.match(input('own'), / checked/)
  assert.doesNotMatch(input('wait'), / checked/)
})

test('포트폴리오 항목 줄: 팀 결과물 항목은 제목 아래에 상태 글자를 보인다', async () => {
  const template = read('../src/views/work/CareerDocsView.vue').match(/<span class="portfolio-title">.*?<\/span>/)[0]
  const render = (p) => renderToString(createSSRApp({ template, setup: () => ({ p, onServer: true, tr, teamStatusText, evidence: () => ({ activities: [], experience: null }), attachmentCountText: () => '', portfolioAttachmentStore: { countsFor: () => ({}) } }) }))
  assert.equal(plain(await render(team('항목', 'pending'))), '항목팀 결과물 · 공개 승인 전')
  assert.equal(plain(await render(team('항목', 'approved'))), '항목팀 결과물 · 승인됨')
  assert.equal(plain(await render({ id: 'own', title: '항목' })), '항목')
})

test('?tab=portfolio로 바로 연다. 모르는 값이나 질의가 없으면 경력기술서다', () => {
  const setup = read('../src/views/work/CareerDocsView.vue').match(/const TABS = \[[\s\S]*?\nconst tab = ref\(.*\)\n/)?.[0]
  assert.ok(setup, 'TABS 뒤에 tab 초기값')
  const open = (route) => new Function('ref', 'useRoute', `${setup}\nreturn tab`)((value) => value, () => route)
  assert.equal(open({ query: { tab: 'portfolio' } }), 'portfolio')
  assert.equal(open({ query: { tab: 'nope' } }), 'career')
  assert.equal(open({ query: {} }), 'career')
  assert.equal(open(undefined), 'career')
})

test('로그인 상태에서 포트폴리오 탭을 열면 항목을 다시 불러온다(복사·승인 뒤 옛 목록이 남지 않게)', () => {
  const view = read('../src/views/work/CareerDocsView.vue')
  const line = view.match(/^watch\(\[onServer, tab\].*$/m)[0]
  let run, reloads = 0
  new Function('watch', 'onServer', 'tab', 'portfolioStore', 'portfolioAttachmentStore', line)((_, callback) => { run = callback }, null, null, { reload: async () => { reloads++ } }, { ensure: async () => {} })
  run([false, 'portfolio']); run([true, 'career'])
  assert.equal(reloads, 0)
  run([true, 'portfolio'])
  assert.equal(reloads, 1)
  // 종류 목록은 팀 결과물 화면과 같은 값을 쓴다
  assert.match(view, /import \{[^}]*\bPORTFOLIO_KINDS\b[^}]*\} from '\.\.\/\.\.\/features\/career\/portfolioItems\.mjs'/)
  assert.doesNotMatch(view, /const PORTFOLIO_KINDS/)
})

test('열려 있는 링크 목록: 승인이 없어 빠진 항목은 빠졌다고 적는다', () => {
  const source = read('../src/components/PortfolioLinkPanel.vue').match(/function titleOf\([^)]*\) \{[\s\S]*?\n\}/)?.[0]
  assert.ok(source, 'titleOf')
  const tr = (text, params = {}) => text.replace(/\{(\w+)\}/g, (_, key) => params[key])
  const titleOf = new Function('props', 'publishable', 'tr', `${source}\nreturn titleOf`)({ items: [{ id: 'own', title: '개인 작업' }, { id: 'wait', title: '예약 개편', teamResultId: 'r1', teamStatus: 'pending' }] }, publishable, tr)
  assert.equal(titleOf('own'), '개인 작업')
  assert.equal(titleOf('wait'), '예약 개편 (승인이 없어 링크에서 빠짐)')
  assert.equal(titleOf('없음'), '지운 항목')
})

// ── IMP-056 (3): 승인 409는 고정 문구만 번역하고 제목은 그대로 붙인다 ──
test('링크 만들기 409: 승인 안 된 항목 문구는 번역 함수에 제목을 따로 넘기고, 다른 409는 서버 문구 그대로다', () => {
  const calls = []
  const t = (ko, vars) => { calls.push([ko, vars]); return 'EN ' + vars?.names }
  const message = '공개 승인이 안 된 팀 결과물 항목은 링크에 실을 수 없어요: 예약: 1차, {names}'
  assert.equal(linkErrorText({ status: 409, message }, t), 'EN 예약: 1차, {names}')
  assert.deepEqual(calls, [['공개 승인이 안 된 팀 결과물 항목은 링크에 실을 수 없어요: {names}', { names: '예약: 1차, {names}' }]])
  assert.equal(linkErrorText({ status: 409, message }), message)
  const limit = '열어 둔 공개 링크는 20개까지예요. 쓰지 않는 링크를 먼저 닫아 주세요.'
  assert.equal(linkErrorText({ status: 409, message: limit }, t), limit)
  assert.equal(calls.length, 1)
  assert.match(read('../../backend/src/main/java/kr/timebar/diary/work/PortfolioLinkController.java'), /"공개 승인이 안 된 팀 결과물 항목은 링크에 실을 수 없어요: "/)
  assert.match(read('../src/components/PortfolioLinkPanel.vue'), /linkErrorText\(error, tr\)/)
})

// ── IMP-056 (1): 409면 항목을 다시 불러온다 ──
before(startSsr)
after(stopSsr)

/** 링크 패널을 붙인다. 항목은 저장소 목록을 그대로 내려 다시 불러온 결과가 화면에 닿게 한다. */
async function mountedPanel(t, items, bundles = []) {
  const component = (await load('components/PortfolioLinkPanel.vue')).default
  const { portfolioStore } = await load('store/career.js')
  const original = { reload: portfolioStore.reload, list: portfolioStore.list.value, fetch: globalThis.fetch }
  t.after(() => { portfolioStore.reload = original.reload; portfolioStore.list.value = original.list; globalThis.fetch = original.fetch })
  globalThis.fetch = async () => new Response(JSON.stringify({ success: true, data: [] }))
  portfolioStore.list.value = items
  const shown = ref(bundles)
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:p(.*)*', component: { render: () => null } }] })
  await router.push('/work/career'); await router.isReady()
  const node = () => ({})
  const { createApp } = createRenderer({ insert() {}, remove() {}, createElement: node, createText: node, createComment: node, setText() {}, setElementText() {}, parentNode: () => null, nextSibling: () => null, patchProp() {}, querySelector: () => null })
  let vm
  const app = createApp({ render: () => h(component, { items: portfolioStore.list.value, bundles: shown.value }) }).use(router)
  app.mixin({ created() { if (this.$.type === component) vm = this.$.setupState } })
  app.config.warnHandler = () => {} // SSR로 불러온 SFC에는 클라이언트 render가 없다는 경고뿐이다
  app.provide(ssrContextKey, {})
  app.mount({})
  t.after(() => app.unmount())
  await new Promise((resolve) => setImmediate(resolve))
  return { vm, portfolioStore, shown }
}

test('링크 만들기 409: 항목을 다시 불러와 승인이 취소된 항목의 체크를 끄고 선택에서도 뺀다', async (t) => {
  const team = { id: 'p2', title: '팀 항목', teamResultId: 'r1', teamStatus: 'approved' }
  const mine = { id: 'p1', title: '내 항목' }
  const { vm, portfolioStore } = await mountedPanel(t, [mine, team])
  let error = Object.assign(new Error('공개 승인이 안 된 팀 결과물 항목은 링크에 실을 수 없어요: 팀 항목'), { status: 409 })
  vm.client.create = async () => { throw error }
  const busyAtReload = []
  portfolioStore.reload = async () => { busyAtReload.push(vm.busy); portfolioStore.list.value = [mine, { ...team, teamStatus: 'pending' }] }
  vm.toggle('p1'); vm.toggle('p2')
  await vm.create()
  assert.deepEqual(busyAtReload, [true]) // 다시 불러오는 동안에는 버튼이 꺼져 있다
  assert.deepEqual(vm.liveSelected, ['p1'])
  assert.deepEqual(vm.selected, ['p1']) // 남기면 다시 승인될 때 말없이 체크된다
  assert.equal(vm.message, error.message)
  assert.equal(vm.busy, false)
  // 409가 아닌 실패는 다시 부르지 않고 선택을 그대로 둔다
  error = Object.assign(new Error('서버 오류'), { status: 500 })
  await vm.create()
  assert.equal(busyAtReload.length, 1)
  assert.deepEqual(vm.selected, ['p1'])
})

// ── IMP-031 (9)(10), DEC-142: 묶음 고르기는 "적용"을 눌러야 체크가 바뀌고 결과를 알린다 ──
const bundlesOf = (...lists) => lists.map((itemIds, i) => ({ id: 'b' + (i + 1), title: '묶음 ' + (i + 1), itemIds }))

test('묶음에서 고르기: 상자에서 고르기만 하면 체크는 그대로이고, 적용을 눌러야 그 묶음 항목으로 바뀐다(더하지 않는다)', async (t) => {
  const { vm } = await mountedPanel(t, teamItems, bundlesOf(['ok'], ['own', 'ok']))
  vm.toggle('own')
  for (const id of ['b1', 'b2', 'b1']) { vm.bundleId = id; await nextTick() } // 방향키로 지나가는 묶음
  assert.deepEqual(vm.selected, ['own'])
  assert.equal(vm.bundleNotice, '')
  vm.applyBundle()
  assert.deepEqual(vm.selected, ['ok'])
  assert.equal(vm.bundleNotice, '묶음의 항목 1개로 체크를 바꿨어요.')
  assert.equal(vm.bundleId, 'b1', '누른 단추가 꺼져 포커스가 body로 떨어지지 않게 고른 묶음을 비우지 않는다')
})

test('묶음 적용 결과: 승인 안 된 항목은 만들기와 같은 규칙으로 빼고 알린다. 고를 것이 없으면 체크를 그대로 두고 이유를 알린다', async (t) => {
  const { vm } = await mountedPanel(t, teamItems, bundlesOf(['ok', 'wait', 'lost'], ['wait', 'lost'], ['deleted']))
  const apply = async (id) => { vm.selected = ['own']; vm.bundleId = id; await nextTick(); vm.applyBundle(); return { selected: vm.selected, notice: vm.bundleNotice } }
  // 뺀 ID가 선택에 남으면 나중에 승인될 때 말없이 체크된다
  assert.deepEqual(await apply('b1'), { selected: ['ok'], notice: '묶음의 항목 1개로 체크를 바꿨어요. 공개 승인이 안 된 팀 결과물 항목은 빼고 골랐어요.' })
  assert.deepEqual(await apply('b2'), { selected: ['own'], notice: '이 묶음에는 지금 공개할 수 있는 항목이 없어요.' })
  assert.deepEqual(await apply('b3'), { selected: ['own'], notice: '이 묶음에 남아 있는 항목이 없어요.' })
})

test('묶음 안내는 손으로 체크하거나, 다른 묶음·선택 안 함을 고르거나, 링크를 만들면 사라진다', async (t) => {
  const { vm, shown } = await mountedPanel(t, teamItems, bundlesOf(['ok'], ['deleted']))
  vm.client.create = async () => ({ id: 'l1', scope: 'link', token: 'tok', itemIds: ['ok'] })
  globalThis.window = { location: { href: 'https://app.test/' } }
  t.after(() => { delete globalThis.window })
  for (const [name, change] of [['체크', () => vm.toggle('own')], ['선택 안 함', () => { vm.bundleId = '' }], ['다른 묶음', () => { vm.bundleId = 'b2' }], ['만들기', () => vm.create()]]) {
    vm.bundleId = 'b1'; await nextTick()
    vm.applyBundle()
    assert.ok(vm.bundleNotice, name)
    await change(); await nextTick()
    assert.equal(vm.bundleNotice, '', name)
  }
  assert.equal(vm.message, '')
  assert.ok(vm.created)
  // 고른 묶음이 지워지면 상자도 비워 없는 묶음을 적용하지 않는다
  vm.bundleId = 'b1'
  shown.value = []; await nextTick()
  assert.equal(vm.bundleId, '')
  vm.applyBundle()
  assert.equal(vm.bundleNotice, '')
})

test('묶음 상자와 적용 단추: 단추는 라벨 밖이고 고르기 전에는 꺼져 있다. 상자를 떠나도 고른 값이 남는다', async (t) => {
  const { vm } = await mountedPanel(t, teamItems, bundlesOf(['ok']))
  assert.equal(vm.bundleId, '')
  const panel = read('../src/components/PortfolioLinkPanel.vue')
  assert.match(panel, /<label class="input-field">\{\{ tr\('묶음에서 고르기'\) \}\}\s*<select v-model="bundleId">[\s\S]*?<\/select>\s*<\/label>\s*<button type="button" class="button-secondary" :disabled="!pickedBundle" @click="applyBundle">\{\{ tr\('적용'\) \}\}<\/button>/)
  assert.doesNotMatch(panel, /@blur/)
  // 낭독 영역은 늘 두고 글만 바꾼다
  assert.match(panel, /<p v-if="bundles\.length"[^>]*role="status"[^>]*>\{\{ bundleNotice \}\}<\/p>/)
})

// ── IMP-056 (5): 탭을 연 채 승인이 취소돼도 반영한다 ──
test('항목을 다시 불러와 승인이 취소된 항목은 선택에서도 빠진다. 다시 승인돼도 말없이 체크되지 않는다', async (t) => {
  const approved = team('p2', 'approved')
  const { vm, portfolioStore } = await mountedPanel(t, [{ id: 'p1', title: 'p1' }, approved])
  vm.toggle('p1'); vm.toggle('p2')
  portfolioStore.list.value = [{ id: 'p1', title: 'p1' }, team('p2', 'pending')]
  await nextTick()
  assert.deepEqual(vm.selected, ['p1'])
  portfolioStore.list.value = [{ id: 'p1', title: 'p1' }, approved]
  await nextTick()
  assert.deepEqual(vm.liveSelected, ['p1'])
})

test('돌아와서 다시 읽다 실패해도 목록과 체크는 그대로고, 읽는 동안 불러온 상태가 풀리지 않는다(실제 저장소)', async (t) => {
  const { vm, portfolioStore } = await mountedPanel(t, [])
  const { session } = await load('features/auth/session.js')
  const original = globalThis.fetch
  t.after(() => { delete session.userId; globalThis.fetch = original })
  globalThis.fetch = async () => new Response(JSON.stringify({ success: true, data: { items: [{ id: 'p1', title: 'p1' }], total: 1 } }))
  session.userId = 'u1'
  await portfolioStore.reload(); await nextTick()
  vm.toggle('p1')
  globalThis.fetch = async () => { throw new TypeError('offline') }
  const reloading = portfolioStore.reload() // 던지면 이 시험이 실패한다
  assert.deepEqual([portfolioStore.state.loading, portfolioStore.state.loaded], [true, true])
  await reloading; await nextTick()
  assert.ok(portfolioStore.state.error)
  assert.deepEqual(portfolioStore.list.value.map((item) => item.id), ['p1'])
  assert.deepEqual(vm.selected, ['p1'])
})

test('포트폴리오 탭을 연 채 이 창으로 돌아오면 항목을 다시 불러온다. 다른 탭·숨은 창·로그아웃·불러오는 중에는 부르지 않는다', async (t) => {
  const component = (await load('views/work/CareerDocsView.vue')).default
  const { portfolioStore } = await load('store/career.js')
  const { session } = await load('features/auth/session.js')
  const original = { reload: portfolioStore.reload, fetch: globalThis.fetch }
  const listeners = new Map()
  const target = { addEventListener: (type, run) => listeners.set(type, run), removeEventListener: (type, run) => { if (listeners.get(type) === run) listeners.delete(type) } }
  globalThis.fetch = async () => new Response(JSON.stringify({ success: true, data: [] }))
  globalThis.document = { ...target, visibilityState: 'visible', body: {}, activeElement: null }
  globalThis.window = target
  let app
  t.after(() => { delete session.userId; delete globalThis.document; delete globalThis.window; portfolioStore.reload = original.reload; globalThis.fetch = original.fetch })
  session.userId = 'u1'
  await new Promise((resolve) => setTimeout(resolve, 20))
  let reloads = 0
  portfolioStore.reload = async () => { reloads++ }
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:p(.*)*', component: { render: () => null } }] })
  await router.push('/work/career?tab=portfolio'); await router.isReady()
  const node = () => ({})
  const { createApp } = createRenderer({ insert() {}, remove() {}, createElement: node, createText: node, createComment: node, setText() {}, setElementText() {}, parentNode: () => null, nextSibling: () => null, patchProp() {}, querySelector: () => null })
  let vm
  app = createApp({ render: () => h(component) }).use(router)
  app.mixin({ created() { if (this.$.type === component) vm = this.$.setupState } })
  app.config.warnHandler = () => {}
  app.provide(ssrContextKey, {})
  app.mount({})
  await nextTick()
  const back = () => { reloads = 0; for (const type of ['visibilitychange', 'focus']) listeners.get(type)?.(); return reloads }
  assert.ok(back() >= 1, '탭으로 돌아옴')
  portfolioStore.state.loading = true
  assert.equal(back(), 0, '불러오는 중')
  portfolioStore.state.loading = false
  document.visibilityState = 'hidden'
  assert.equal(back(), 0, '숨은 창')
  document.visibilityState = 'visible'
  vm.tab = 'career'
  assert.equal(back(), 0, '다른 탭')
  vm.tab = 'portfolio'; await nextTick()
  delete session.userId
  assert.equal(back(), 0, '로그아웃')
  app.unmount()
  assert.equal(listeners.size, 0, '화면을 떠나면 듣지 않는다')
})

test('링크를 만든 뒤의 안내는 공개 범위마다 한 문장이다("링크"를 두 번 쓰지 않는다)', () => {
  const panel = readFileSync(new URL('../src/components/PortfolioLinkPanel.vue', import.meta.url), 'utf8')
  assert.match(panel, /<b>\{\{ created\.scope === 'link' \? tr\('공개 링크를 만들었어요\.'\) : tr\('전체 공개 링크를 만들었어요\.'\) \}\}<\/b>/)
})
