// 글의 저장 시각(UTC)이 내 글·통합 검색에서는 계정 시간대의 날짜로, 태그함·멘션함에서는 날짜와 시각으로 보이는지 검사한다.
// 프로세스 시간대(UTC)와 계정 시간대(Asia/Seoul)를 다르게 둬야 브라우저 시간대로 바꾸는 실수를 잡는다
process.env.TZ = 'UTC'
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { startSsr, stopSsr, load, mount, render } from './helpers/ssr.mjs'

before(startSsr)
after(stopSsr)

const EARLY = '2026-12-24T16:10:00.434477Z', LATE = '2026-12-24T16:40:00Z'
/** 같은 날(서울 12-25)의 두 글, 날짜뿐인 글, 남이 나를 부른 글을 색인에 둔다. */
async function fixture(t) {
  const { posts } = await load('store/tagging.js')
  const { dayBoundary } = await load('features/records/dayBoundary.mjs')
  const saved = posts.value
  const row = (id, title, at, over) => ({ id, kind: '메모', title, body: '#날짜', author: '김지수', at, link: '/memos', ...over })
  posts.value = [row(901, '이른글', EARLY), row(902, '늦은글', LATE), row(903, '날짜글', '2026-12-20'), row(904, '부른글', LATE, { author: '박민준', body: '@김지수 #날짜' })]
  dayBoundary.state.timeZone = 'Asia/Seoul'
  t.after(() => { posts.value = saved; dayBoundary.state.timeZone = '' })
  return { dayBoundary }
}
const titles = (html) => ['이른글', '늦은글', '날짜글'].sort((a, b) => html.indexOf(a) - html.indexOf(b))

test('도우미: 시각이 든 값은 계정 시간대의 날짜, 날짜뿐이거나 못 읽는 값은 그대로다', async (t) => {
  const { dayBoundary } = await fixture(t)
  const { postDateText } = await load('features/records/dayBoundary.mjs')
  assert.equal(postDateText(EARLY), '2026-12-25')
  assert.equal(postDateText('2026-12-20'), '2026-12-20')
  assert.equal(postDateText('T'), 'T')
  assert.equal(postDateText(undefined), undefined)
  dayBoundary.state.timeZone = 'America/New_York'
  assert.equal(postDateText('2026-12-24T03:00:00Z'), '2026-12-23')
  assert.equal(postDateText('2026-12-20'), '2026-12-20', '날짜뿐인 값을 UTC로 읽으면 하루 밀린다')
})

test('내 글 모아보기는 날짜를 보이고, 같은 날의 순서는 저장 시각 그대로다', async (t) => {
  await fixture(t)
  const { vm, html } = await mount('views/tags/MyPostsView.vue')
  assert.match(html, /2026-12-25/)
  assert.doesNotMatch(html, /T16:/)
  assert.match(html, />2026-12-20</)
  assert.deepEqual(titles(html), ['늦은글', '이른글', '날짜글'])
  vm.filters = { kind: '전체', sort: '오래된순' }
  assert.deepEqual(vm.visible.map((p) => p.title), ['날짜글', '이른글', '늦은글'])
})

test('통합 검색 결과의 곁글도 날짜다', async (t) => {
  await fixture(t)
  const { vm } = await mount('components/SearchPanel.vue')
  const meta = (id) => vm.entries.find((e) => e.id === 'post:' + id).meta
  assert.equal(meta(901), '메모 · 김지수 · 2026-12-25')
  assert.equal(meta(903), '메모 · 김지수 · 2026-12-20')
})

test('태그함·멘션함의 글은 계정 시간대의 날짜와 시각이고, 날짜뿐인 글에는 시각을 지어내지 않는다', async (t) => {
  const { dayBoundary } = await fixture(t)
  const shown = async (url) => Object.fromEntries([...(await render('features/inbox/views/UnifiedInbox.vue', {}, url)).matchAll(/<article.*?<\/article>/gs)]
    .map(([row]) => [row.match(/inbox-title">([^<]*)/)[1], row.match(/<small>([^<]*)<\/small>/)[1]]))
  const tagged = await shown('/tags')
  assert.equal(tagged['이른글'], '2026. 12. 25. 오전 1:10:00')
  assert.equal(tagged['날짜글'], '2026. 12. 20.')
  assert.equal((await shown('/mentions'))['부른글'], '2026. 12. 25. 오전 1:40:00')
  dayBoundary.state.timeZone = 'America/New_York'
  assert.equal((await shown('/tags'))['날짜글'], '2026. 12. 20.', '날짜뿐인 값은 시간대를 옮기지 않는다')
  assert.equal((await shown('/tags'))['이른글'], '2026. 12. 24. 오전 11:10:00')
  // 서버(ZoneId)는 받지만 브라우저(Intl)는 모르는 이름이다. 화면이 깨지지 않고 브라우저 시간대(UTC)로 보인다
  for (const zone of ['GMT+9', 'Z', 'UT']) {
    dayBoundary.state.timeZone = zone
    assert.equal((await shown('/tags'))['이른글'], '2026. 12. 24. 오후 4:10:00', zone)
    assert.equal((await shown('/mentions'))['부른글'], '2026. 12. 24. 오후 4:40:00', zone)
  }
  dayBoundary.state.timeZone = ''
  assert.equal((await shown('/tags'))['이른글'], '2026. 12. 24. 오후 4:10:00', '계정 시간대를 모르면 브라우저 시간대(UTC)다')
})
