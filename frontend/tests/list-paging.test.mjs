// 커뮤니티·글·관리자 목록을 100건씩 나눠 읽는 중 삭제·추가가 겹쳐도 행이 빠지지 않고, 어떤 응답에서도 끝나는지 검사한다(IMP-049).
import test from 'node:test'
import assert from 'node:assert/strict'
import { createCommunityClient } from '../src/features/community/communityClient.mjs'
import { createContentClient } from '../src/features/admin/contentClient.mjs'
import { createAuditClient } from '../src/features/admin/auditLog.mjs'
import { createNoticeAdminClient } from '../src/features/admin/noticeAdmin.mjs'

// capped는 쪽 수 한도를 받는 관리자 목록, limit은 total이 끝없이 늘어날 때의 최대 요청 수(다시 읽기 2+2 + 기본 쪽 수 한도)다
const LISTS = [
  { name: '커뮤니티 목록', path: '/api/communities', limit: 1004, read: (request) => createCommunityClient({ request }).list() },
  { name: '커뮤니티 게시글', path: '/api/communities/c1/posts', limit: 1004, read: (request) => createCommunityClient({ request }).posts('c1') },
  { name: '관리자 콘텐츠', path: '/api/admin/content', limit: 24, capped: true, read: (request, options) => createContentClient({ request }).all(options) },
  { name: '관리자 공지', path: '/api/admin/notices', limit: 24, capped: true, read: (request, options) => createNoticeAdminClient({ request }).all(options) },
  { name: '감사 로그', path: '/api/admin/audit', limit: 54, capped: true, withTotal: true, read: (request, options) => createAuditClient({ request }).all(options) },
]

/** 서버처럼 최근에 만든 순서로 100건씩 주고 total은 그때의 전체 수다. between(n)은 n번째 요청에 답하기 직전의 다른 사람 변경이다. */
function pagedServer(count, between = () => {}) {
  const server = { rows: [], paths: [], add: (id) => server.rows.unshift({ id }), remove: (id) => { server.rows = server.rows.filter((row) => row.id !== id) } }
  for (let n = 1; n <= count; n++) server.add('r' + n)
  server.ids = () => server.rows.map((row) => row.id)
  server.request = async (path) => {
    between(server.paths.length + 1, server)
    server.paths.push(path)
    const page = Number(new URLSearchParams(path.split('?')[1]).get('page'))
    return { items: server.rows.slice(page * 100, page * 100 + 100), total: server.rows.length }
  }
  return server
}

async function read(list, request, options) {
  const result = await list.read(request, options)
  return list.withTotal ? { ids: result.items.map((row) => row.id), total: result.total } : { ids: result.map((row) => row.id) }
}

for (const list of LISTS) {
  /** 읽은 목록이 읽기가 끝난 때의 서버 목록과 같아야 한다. */
  const matches = async (server) => {
    const result = await read(list, server.request)
    assert.deepEqual(result.ids, server.ids())
    if (list.withTotal) assert.equal(result.total, server.rows.length)
  }

  test(`${list.name}: 읽는 중 앞쪽 행이 지워져도 뒤의 행이 빠지지 않는다`, async () => {
    for (const count of [101, 200, 201, 300]) await matches(pagedServer(count, (n, s) => { if (n === 2) s.remove('r' + count) }))
  })

  test(`${list.name}: 읽는 중 새 행이 들어와도 새 행이 보이고 같은 행이 두 번 들어가지 않는다`, async () => {
    for (const count of [101, 200, 201, 300]) await matches(pagedServer(count, (n, s) => { if (n === 2) s.add('new') }))
  })

  test(`${list.name}: 삭제와 추가가 겹쳐 total이 같아도 다시 읽는다`, async () => {
    await matches(pagedServer(201, (n, s) => { if (n === 2) { s.remove('r50'); s.add('new') } }))
    // 이미 받은 첫 쪽 안의 삭제는 쪽 경계와 total이 그대로라, 첫 쪽을 다시 봐야 드러난다
    await matches(pagedServer(201, (n, s) => { if (n === 2) { s.remove('r200'); s.add('new') } }))
  })

  test(`${list.name}: 겹친 변경이 없으면 다시 읽지 않고, 여러 쪽이면 끝에 첫 쪽만 한 번 더 본다`, async () => {
    for (const [count, pages] of [[0, 1], [1, 1], [100, 1], [101, 2], [200, 2], [201, 3]]) {
      const server = pagedServer(count)
      assert.equal((await read(list, server.request)).ids.length, count)
      const asked = [...Array.from({ length: pages }, (_, page) => page), ...(pages > 1 ? [0] : [])]
      assert.deepEqual(server.paths, asked.map((page) => `${list.path}?page=${page}&size=100`), `${count}건`)
    }
  })

  test(`${list.name}: 읽을 때마다 변경이 겹쳐도 정한 횟수에서 멈추고 중복 없이 준다`, async () => {
    for (const change of [(n, s) => s.remove(s.rows[0].id), (n, s) => s.add('new' + n)]) {
      const server = pagedServer(250, change)
      const { ids } = await read(list, server.request)
      assert.ok(ids.length > 200, `${ids.length}건`)
      assert.equal(new Set(ids).size, ids.length)
      assert.equal(server.paths.length, 7)
    }
  })

  test(`${list.name}: 어떤 page에도 같은 행을 주는 잘못된 응답이면 정한 횟수에서 멈춘다`, async () => {
    let calls = 0
    const items = Array.from({ length: 100 }, (_, n) => ({ id: 'r' + n }))
    const request = async () => { if (++calls > 20) throw new Error('끝나지 않는다'); return { items, total: 150 } }
    assert.equal((await read(list, request)).ids.length, 100)
    assert.equal(calls, 6)
  })

  test(`${list.name}: total이 요청마다 늘어 끝이 오지 않는 응답에서도 멈춘다`, async () => {
    let calls = 0
    const request = async (path) => {
      if (++calls > list.limit) throw new Error('끝나지 않는다')
      const page = new URLSearchParams(path.split('?')[1]).get('page')
      return { items: Array.from({ length: 100 }, (_, n) => ({ id: `${page}-${n}` })), total: 1e9 + calls }
    }
    assert.ok((await read(list, request)).ids.length > 0)
    assert.equal(calls, list.limit)
  })

  test(`${list.name}: 다시 읽는 중 요청이 실패하면 일부 목록 대신 그 오류를 그대로 던진다`, async () => {
    const failure = Object.assign(new Error('실패'), { status: 503 })
    const server = pagedServer(201, (n, s) => { if (n === 2) s.remove('r201'); if (n === 3) throw failure })
    await assert.rejects(read(list, server.request), (error) => error === failure)
  })

  if (list.capped) test(`${list.name}: 쪽 수 한도를 넘는 목록은 다시 읽지 않고 한도까지만 준다`, async () => {
    const server = pagedServer(250)
    const result = await read(list, server.request, { maxPages: 2 })
    assert.equal(result.ids.length, 200)
    assert.equal(server.paths.length, 3) // 두 쪽과 첫 쪽 확인
    if (list.withTotal) assert.equal(result.total, 250)
  })
}
