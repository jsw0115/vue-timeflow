import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath } from 'node:url'
import { nextTick } from 'vue'
import { filterEntries, matchesKind, normalizeTag } from '../src/features/inbox/model/entries.mjs'
let server
const cache = new Map()
before(async () => {
  globalThis.localStorage = { getItem: key => cache.get(key) ?? null, setItem: (key, value) => cache.set(key, value) }
  server = await createServer({ root: fileURLToPath(new URL('../', import.meta.url)), configFile: false, plugins: [vue()], optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true }, appType: 'custom' })
})
after(async () => { await server.close(); delete globalThis.localStorage })
const load = path => server.ssrLoadModule('/src/' + path)

test('플래너는 원본 일정·할 일·루틴을 중복 생성하지 않고 필터링한다', () => {
  assert.ok(matchesKind('일정', '플래너'))
  assert.ok(matchesKind('할 일', '플래너'))
  assert.ok(!matchesKind('채팅', '플래너'))
  assert.equal(normalizeTag('#ＰＬＡＮ'), 'plan')
  const rows = [{ key: 'event:1', kind: '일정', title: '회의', body: '준비', author: '지수', read: false, at: '2026-09-27' }, { key: 'chat:1', kind: '채팅', title: '회의', at: '2026-09-26', read: true }]
  assert.equal(filterEntries(rows, { kind: '플래너', query: '준비', unread: true }).length, 1)
})
test('모든 글 저장소가 제목·본문 태그와 수신 멘션을 등록하고 원본 수정·삭제를 반영한다', async () => {
  await load('store/postIndex.js')
  const { posts, mentions, markMentionRead } = await load('store/tagging.js')
  const { events, tasks, routines } = await load('store/appState.js')
  const { diaries, memos } = await load('store/writing.js')
  const { ddays } = await load('store/ddays.js')
  const { plannerReviews } = await load('store/plannerReviews.js')
  const sources = { event: events, task: tasks, routine: routines, diary: diaries, memo: memos, dday: ddays, planner: plannerReviews }
  for (const [source, list] of Object.entries(sources)) {
    list.value.push({ id: 'inbox-test', title: `${source} #통합`, body: '@김지수 확인해주세요 #Plan', author: '이서연' })
  }
  await nextTick()
  assert.equal(posts.value.filter(p => p.sourceKey?.endsWith(':inbox-test')).length, 7)
  assert.equal(mentions.value.filter(p => p.id.endsWith(':inbox-test')).length, 7)
  markMentionRead(mentions.value.find(p => p.id === 'dday:inbox-test'))
  assert.ok(mentions.value.find(p => p.id === 'dday:inbox-test').read)
  assert.ok(JSON.parse(cache.get('timeflow.demo.v1.mention-states')).find(item => item.id === 'dday:inbox-test').read)
  const dday = ddays.value.find(item => item.id === 'inbox-test')
  dday.body = '언급 제거 #수정'; dday.title = '날짜 변경'
  await nextTick()
  assert.ok(!mentions.value.some(p => p.id === 'dday:inbox-test'))
  assert.equal(posts.value.filter(p => p.sourceKey === 'dday:inbox-test').length, 1)
  assert.match(posts.value.find(p => p.sourceKey === 'dday:inbox-test').body, /#수정/)
  ddays.value = ddays.value.filter(item => item.id !== 'inbox-test')
  await nextTick()
  assert.ok(!posts.value.some(p => p.sourceKey === 'dday:inbox-test'))
})
test('내가 쓴 글의 자기 멘션은 받은 멘션으로 만들지 않는다', async () => {
  const { addPost, mentions, ME } = await load('store/tagging.js')
  const post = addPost({ kind: '메모', title: '자기 기록', body: '@김지수 #회고', author: ME })
  assert.ok(!mentions.value.some(item => item.postId === post.id))
})
test('로그인하면 계정 기록과 이 브라우저의 글을 구분해 보이고, 로그아웃 상태의 표시는 그대로다', async () => {
  const { createSSRApp, h } = await import('vue')
  const { renderToString } = await import('vue/server-renderer')
  const { createRouter, createMemoryHistory } = await import('vue-router')
  const { EN } = await import('../src/features/i18n/dictionary.mjs')
  const reply = data => new Response(JSON.stringify({ success: true, data }), { status: 200, headers: { 'Content-Type': 'application/json' } })
  const plain = globalThis.fetch
  globalThis.fetch = async url => reply(String(url).includes('/api/tasks') ? [{ id: 't1', title: '계정 할 일 #통합표시 @김지수', done: false, version: 1, author: '이서연' }] : { items: [], total: 0 })
  const { session } = await load('features/auth/session.js')
  const { posts } = await load('store/tagging.js')
  const { tasks } = await load('store/appState.js')
  const view = (await load('features/inbox/views/UnifiedInbox.vue')).default
  /** 화면에 보인 글의 제목과 출처. */
  const shown = async path => {
    const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:all(.*)*', component: {} }] })
    await router.push(path)
    const html = await renderToString(createSSRApp({ render: () => h(view) }).use(router))
    return [...html.matchAll(/<article.*?<\/article>/gs)].map(([row]) => [row.match(/inbox-title">([^<]*)/)[1].split(' #')[0], row.match(/<\/strong><span>([^<]*)/)[1]])
  }
  try {
    posts.value.unshift({ id: 9001, kind: '메모', title: '브라우저 글 #통합표시', body: '@김지수', author: '이서연', at: '2026-12-23', link: '/memos' })
    tasks.value.push({ id: 'local-1', title: '로컬 할 일 #통합표시 @김지수', author: '이서연' })
    await nextTick()
    for (const path of ['/tags?tag=통합표시', '/mentions']) {
      const rows = new Map(await shown(path))
      assert.deepEqual([rows.get('브라우저 글'), rows.get('로컬 할 일')], ['이 브라우저의 글', '이 브라우저의 글'], path)
    }
    session.userId = 'a'
    for (let i = 0; i < 10; i++) await new Promise(resolve => setTimeout(resolve, 2))
    const rows = new Map(await shown('/tags?tag=통합표시'))
    assert.deepEqual([...rows].sort(), [['계정 할 일', '내 계정의 기록'], ['브라우저 글', '이 브라우저의 글']])
    assert.ok(EN['내 계정의 기록'])
    // 연결이 없어 아직 보내지 않은 글은 계정에 없다
    const { syncPostCollection } = await load('store/tagging.js')
    const waiting = { id: 'offline:1', title: '대기 글 #통합표시', author: '이서연' }
    syncPostCollection('memo', [{ ...waiting, offline: 'pending' }], '메모', '/memos')
    assert.equal(new Map(await shown('/tags?tag=통합표시')).get('대기 글'), '이 브라우저의 글')
    // 계정에 있는 글을 고쳐 두고 보내기를 기다리는 중이면 원본은 계정에 있다
    syncPostCollection('memo', [{ ...waiting, id: 'm1', offline: 'pending' }], '메모', '/memos')
    assert.equal(new Map(await shown('/tags?tag=통합표시')).get('대기 글'), '내 계정의 기록')
    syncPostCollection('memo', [], '메모', '/memos')
  } finally { delete session.userId; globalThis.fetch = plain }
})
