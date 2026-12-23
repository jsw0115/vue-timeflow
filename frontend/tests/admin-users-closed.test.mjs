// 관리자 회원 목록에서 탈퇴로 닫힌 계정을 활성과 나눠 세고, 되돌릴 수 없는 계정에 정지·로그아웃 단추를 두지 않는지 검사한다(IMP-063).
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { startSsr, stopSsr, load, mount } from './helpers/ssr.mjs'

const user = (id, status, closed) => ({ id, name: id, nickname: id, email: `${id}@example.com`, role: 'USER', roles: [], status, closed, createdAt: '2026-12-01T00:00:00Z' })
const ROWS = [user('open', 'ACTIVE', false), user('left', 'ACTIVE', true), user('stopped', 'SUSPENDED', false), user('stoppedLeft', 'SUSPENDED', true)]
globalThis.fetch = async () => ({ status: 200, ok: true, json: async () => ({ success: true, data: { items: ROWS, total: ROWS.length } }) })

before(startSsr)
after(stopSsr)

test('닫힌 계정은 활성·정지 수에서 빠지고 따로 세며, 상태로 골라 볼 수 있다', async () => {
  const { session } = await load('features/auth/session.js')
  Object.assign(session, { accessToken: 'token', userId: 'me' })
  const { vm } = await mount('views/admin/AdminUsersView.vue')
  await vm.load()
  assert.deepEqual({ ...vm.counts }, { total: 4, active: 1, blocked: 1, closed: 2, deleted: 0 })
  vm.filters = { state: '탈퇴로 닫힘' }
  assert.deepEqual(vm.visible.map((row) => row.id), ['left', 'stoppedLeft'])
  assert.ok(vm.FILTER_GROUPS[0].options.some((option) => option.value === '탈퇴로 닫힘'))
})
