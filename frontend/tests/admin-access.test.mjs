// 관리자 셸이 서버 응답으로만 권한을 판단하는지 검사한다(PR-10 5단계, UT-199).
import test from 'node:test'
import assert from 'node:assert/strict'
import { ACCOUNT_ROLES, ADMIN_ACCESS_TEXT, canUse, checkAdminAccess, hasAdminRole, rolesOf, toUserRow, adminErrorText, createAdminClient } from '../src/features/admin/adminClient.mjs'

const failing = (status) => async () => { throw Object.assign(new Error('x'), { status }) }

test('UT-199 일반 계정은 서버가 403을 주므로 권한 없음 상태가 된다', async () => {
  assert.deepEqual(await checkAdminAccess(failing(403), true), { state: 'forbidden' })
  assert.match(ADMIN_ACCESS_TEXT.forbidden, /관리자 권한이 없어요/)
})

test('로그아웃 상태는 요청을 보내지 않고 로그인 안내를 보인다. 만료된 토큰(401)도 같다', async () => {
  let calls = 0
  assert.deepEqual(await checkAdminAccess(async () => { calls += 1 }, false), { state: 'signedOut' })
  assert.equal(calls, 0)
  assert.deepEqual(await checkAdminAccess(failing(401), true), { state: 'signedOut' })
})

test('관리자는 지표와 내 역할을 함께 받고, 연결 실패는 오류 상태다', async () => {
  const metrics = { users: 3, activeUsers: 2, tickets: 0, communities: 1 }
  const paths = []
  const request = async (path) => { paths.push(path); return path === '/api/admin/stats' ? metrics : { role: 'ADMIN', roles: ['ADMIN_CONTENT'] } }
  assert.deepEqual(await checkAdminAccess(request, true), { state: 'allowed', metrics, roles: ['ADMIN_CONTENT'] })
  // 지표로 권한을 먼저 확인하고, 메뉴를 거르려고 내 역할을 받는다
  assert.deepEqual(paths, ['/api/admin/stats', '/api/auth/me'])
  assert.deepEqual(await checkAdminAccess(failing(0), true), { state: 'error' })
  // 확인한 지 8시간이 지났으면(428) 코드부터 다시 묻는다
  assert.deepEqual(await checkAdminAccess(failing(428), true), { state: 'code' })
  // 운영 프록시가 바깥 요청을 404로 막으면 내부 경로 안내를 보인다
  assert.deepEqual(await checkAdminAccess(failing(404), true), { state: 'blocked' })
  assert.match(ADMIN_ACCESS_TEXT.blocked, /SSH 터널 주소/)
  assert.match(adminErrorText({ status: 0 }), /연결/)
})

test('사용자 행의 상태·역할을 화면 이름으로 바꾼다', () => {
  const row = toUserRow({ id: 'u1', name: '김', email: 'a@b.c', role: 'ADMIN', status: 'SUSPENDED', createdAt: '2026-11-20T01:02:03' })
  assert.equal(row.state, '정지')
  assert.equal(row.roleLabel, '관리자')
  assert.equal(row.joined, '2026-11-20')
  // 예전 서버(roles 없음)의 ADMIN은 최고 관리자로, 새 서버는 roles를 화면 이름으로 보인다
  assert.deepEqual(row.roleLabels, ['최고 관리자'])
  assert.deepEqual(toUserRow({ id: 'u2', name: '이', email: 'b@c.d', role: 'ADMIN', roles: ['ADMIN_CONTENT', 'ADMIN_OPS'], status: 'ACTIVE' }).roleLabels, ['콘텐츠', '운영·CS'])
  assert.deepEqual(toUserRow({ id: 'u3', name: '박', email: 'c@d.e', role: 'USER', roles: [], status: 'ACTIVE' }).roleLabels, [])
})

test('탈퇴로 닫힌 계정은 저장된 상태가 무엇이든 활성·정지로 보이지 않는다(IMP-063)', () => {
  const row = (status, closed) => toUserRow({ id: 'u4', name: '최', email: 'd@e.f', role: 'USER', roles: [], status, closed }).state
  assert.equal(row('ACTIVE', true), '탈퇴로 닫힘')
  assert.equal(row('SUSPENDED', true), '탈퇴로 닫힘')
  assert.equal(row('DELETED', true), '삭제됨')
  assert.equal(row('ACTIVE', false), '활성')
  // 닫힘 칸을 주지 않는 예전 서버
  assert.equal(row('ACTIVE', undefined), '활성')
})

test('S1 역할: 최고 관리자는 모든 메뉴, 다른 관리자 역할은 자기 메뉴만, 일반 사용자는 관리자 메뉴가 없다', () => {
  assert.equal(canUse(['SUPER_ADMIN'], ['ADMIN_SYSTEM']), true)
  assert.equal(canUse(['ADMIN_CONTENT'], ['ADMIN_OPS', 'ADMIN_CONTENT']), true)
  assert.equal(canUse(['ADMIN_CONTENT'], ['ADMIN_OPS']), false)
  assert.equal(canUse(['ADMIN_CONTENT'], []), true)
  assert.equal(canUse([], []), false)
  assert.equal(canUse(['MENTOR'], []), false)
  assert.deepEqual(rolesOf({ role: 'ADMIN' }), ['SUPER_ADMIN'])
  assert.deepEqual(rolesOf({ role: 'ADMIN', roles: ['ADMIN_OPS', 'UNKNOWN'] }), ['ADMIN_OPS'])
  assert.equal(hasAdminRole(['MENTOR']), false)
  assert.deepEqual(ACCOUNT_ROLES.filter((role) => role.grantable).map((role) => role.id), ['SUPER_ADMIN', 'ADMIN_OPS', 'ADMIN_MENTOR_REVIEW', 'ADMIN_CONTENT', 'ADMIN_SYSTEM'])
})

test('S1 역할 바꾸기는 바꾼 뒤의 역할 전체와 현재 비밀번호를 PUT으로 보낸다', async () => {
  const calls = []
  const client = createAdminClient({ request: async (path, init) => { calls.push([path, init.method, JSON.parse(init.body)]); return {} } })
  await client.setRoles({ id: 'u/1' }, ['ADMIN_OPS'], ' my pass ')
  assert.deepEqual(calls, [['/api/admin/users/u%2F1/roles', 'PUT', { roles: ['ADMIN_OPS'], currentPassword: ' my pass ' }]])
})

test('2단계 인증 초기화는 그 계정에 현재 비밀번호를 POST로 보낸다', async () => {
  const calls = []
  await createAdminClient({ request: async (...given) => { calls.push(given) } }).resetTwoFactor({ id: 'u/1' }, ' my pass ')
  assert.deepEqual(calls, [['/api/admin/users/u%2F1/2fa-reset', { method: 'POST', body: '{"currentPassword":" my pass "}' }]])
})

test('상태 바꾸기는 비밀번호를 받았을 때만 함께 보낸다', async () => {
  const bodies = []
  const client = createAdminClient({ request: async (_, init) => { bodies.push(JSON.parse(init.body)) } })
  await client.setStatus({ id: 'u1' }, 'SUSPENDED')
  await client.setStatus({ id: 'u1' }, 'ACTIVE', ' my pass ')
  assert.deepEqual(bodies, [{ status: 'SUSPENDED' }, { status: 'ACTIVE', currentPassword: ' my pass ' }])
})

test('사용자 목록은 100명이 넘어도 끝 쪽까지 이어 부른다', async () => {
  const everyone = Array.from({ length: 106 }, (_, i) => ({ id: 'u' + i }))
  const paths = []
  const client = createAdminClient({ request: async (path) => {
    paths.push(path)
    const page = Number(new URL(path, 'http://x').searchParams.get('page'))
    return { items: everyone.slice(page * 100, page * 100 + 100), total: everyone.length }
  } })
  const result = await client.allUsers()
  assert.equal(result.items.length, 106)
  assert.deepEqual(paths, ['/api/admin/users?page=0&size=100', '/api/admin/users?page=1&size=100'])
})
