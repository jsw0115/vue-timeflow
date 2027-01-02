// 업무 접근 기록·공유 선택·가리기 설정은 계정마다 따로 저장하고, 계정이 바뀌면 그 계정의 것을 다시 읽는다.
import test from 'node:test'
import assert from 'node:assert/strict'

const saved = new Map([['timeflow.workPrivacy.v1', '{"accessLog":[]}']])
globalThis.localStorage = { getItem: (key) => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, String(value)), removeItem: (key) => saved.delete(key) }
const { session } = await import('../src/features/auth/session.js')
const { workPrivacy, logAccess, togglePortfolioShared } = await import('../src/store/workPrivacy.js')
const state = () => [workPrivacy.portfolioVisibility, [...workPrivacy.portfolioSharedIds], workPrivacy.maskCompanyNames, workPrivacy.accessLog.map((row) => row.what)]
const DEFAULT = ['private', [], true, []]

test('A의 설정과 기록은 로그아웃하거나 B로 들어가면 보이지 않고, A로 돌아오면 다시 보인다', () => {
  session.userId = 'a'
  logAccess('이력서 내보내기')
  workPrivacy.portfolioVisibility = 'link'
  workPrivacy.maskCompanyNames = false
  togglePortfolioShared(7)
  const mine = state()
  session.userId = null
  assert.deepEqual(state(), DEFAULT)
  session.userId = 'b'
  assert.deepEqual(state(), DEFAULT)
  logAccess('B의 기록')
  session.userId = 'a'
  assert.deepEqual(state(), mine)
  assert.equal(saved.has('timeflow.workPrivacy.v1'), false)
})
