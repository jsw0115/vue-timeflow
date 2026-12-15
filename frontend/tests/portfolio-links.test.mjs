// 포트폴리오 공개 링크의 요청 본문·문구와, 공개 화면이 글자로만 그리고 링크 공개는 검색 수집을 막는지 검사한다(Q-22).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { DEFAULT_LINK_DAYS, LINK_DAYS, createPortfolioLinkClient, expiryText, linkErrorText, liveItemIds, publicPagePath, scopeLabel } from '../src/features/career/portfolioLinks.mjs'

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
