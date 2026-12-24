// 라우트 path가 바뀔 때만 본문(#main-content)을 맨 위로 올리는지 검사한다.
import test, { beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRouter, createMemoryHistory } from 'vue-router'
import { scrollTopOnPathChange } from '../src/router/scrollTop.mjs'

let calls, router
beforeEach(async () => {
  calls = []
  globalThis.document = { getElementById: (id) => ({ scrollTo: (options) => calls.push([id, options]) }) }
  router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:all(.*)*', component: {} }] })
  router.afterEach(scrollTopOnPathChange)
  await router.push('/stats')
  calls.length = 0
})
afterEach(() => { delete globalThis.document })

test('path가 바뀌면 본문을 맨 위로 한 번 올린다', async () => {
  await router.push('/tasks')
  assert.deepEqual(calls, [['main-content', { top: 0 }]])
})

test('같은 path의 쿼리·해시 변경은 위치를 둔다', async () => {
  await router.push('/stats?tab=week')
  await router.push('/stats?tab=week#chart')
  assert.deepEqual(calls, [])
})

test('막힌 이동은 위치를 둔다', async () => {
  router.beforeEach(() => false)
  await router.push('/tasks')
  assert.deepEqual(calls, [])
})

test('document가 없는 환경(Node)에서도 던지지 않는다', () => {
  delete globalThis.document
  assert.doesNotThrow(() => scrollTopOnPathChange({ path: '/tasks' }, { path: '/stats' }))
})

test('앱 라우터가 afterEach에 등록한다', () => {
  assert.match(readFileSync(new URL('../src/router/index.js', import.meta.url), 'utf8'), /^router\.afterEach\(scrollTopOnPathChange\)/m)
})
