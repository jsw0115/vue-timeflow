// 버그 제보에 적는 직전 화면 주소 형태를 기억하는 규칙을 검사한다.
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { lastScreen, rememberScreen, screenPattern } from '../src/features/support/lastScreen.mjs'
import { load, startSsr, stopSsr } from './helpers/ssr.mjs'

/** 서버 FeatureInput의 screen 형식과 같다. */
const SCREEN = /^(\/|(\/(:[A-Za-z]{1,30}|[a-z][a-z0-9-]{0,30})){1,6})$/
const to = (path, pattern = path) => ({ path, matched: [{ path: pattern }] })
before(startSsr)
after(stopSsr)

test('주소는 실제 ID 없이 라우트 형태로 남는다', () => {
  rememberScreen(to('/tasks/3f2a', '/tasks/:id'), 'a')
  assert.equal(lastScreen('a'), '/tasks/:id')
  rememberScreen(to('/settings/notifications', '/settings/:section?'), 'a')
  assert.equal(lastScreen('a'), '/settings/:section')
  assert.equal(screenPattern('/:pathMatch(.*)*'), '/:pathMatch')
  assert.equal(screenPattern('/'), '/')
})

test('문의·설정 첫 화면·더보기·인증 화면은 이전 값을 두고, 다른 계정과 로그아웃에는 빈 값이다', () => {
  rememberScreen(to('/memos'), 'a')
  for (const path of ['/settings', '/settings/support', '/more', '/auth/login']) rememberScreen(to(path), 'a')
  assert.equal(lastScreen('a'), '/memos')
  assert.equal(lastScreen('b'), '')
  assert.equal(lastScreen(''), '')
})

test('라우터의 모든 경로는 서버가 받는 형식이 된다', async () => {
  const { router } = await load('router/index.js')
  const paths = router.getRoutes().map((route) => route.path)
  assert.ok(paths.length > 60)
  assert.deepEqual(paths.filter((path) => !SCREEN.test(screenPattern(path))), [])
})

test('라우터는 끝난 이동만 기억한다', async () => {
  const { router } = await load('router/index.js')
  const { session } = await load('features/auth/session.js')
  const store = await load('features/support/lastScreen.mjs')
  session.userId = 'router-user'
  await router.push('/memos')
  assert.equal(store.lastScreen('router-user'), '/memos')
  const stop = router.beforeEach((next) => next.path !== '/tasks')
  await router.push('/tasks')
  stop()
  assert.equal(store.lastScreen('router-user'), '/memos')
  session.userId = ''
})
