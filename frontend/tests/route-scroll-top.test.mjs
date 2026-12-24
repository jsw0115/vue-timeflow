// 라우트 path가 바뀔 때만 본문(#main-content)과 window를 맨 위로 올리는지, 그래서 환경설정이 따로 올리지 않는지 검사한다.
import test, { beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRouter, createMemoryHistory } from 'vue-router'
import { computed, nextTick, ref, watch } from 'vue'
import { runScript } from './helpers/save-conflict.mjs'
import { scrollTopOnPathChange } from '../src/router/scrollTop.mjs'

let calls, router
beforeEach(async () => {
  calls = []
  globalThis.document = { getElementById: (id) => ({ scrollTo: (options) => calls.push([id, options]) }) }
  globalThis.window = { scrollTo: (options) => calls.push(['window', options]) }
  router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:all(.*)*', component: {} }] })
  router.afterEach(scrollTopOnPathChange)
  await router.push('/stats')
  calls.length = 0
})
afterEach(() => { delete globalThis.document; delete globalThis.window })

test('path가 바뀌면 본문과 window를 맨 위로 한 번씩 올린다', async () => {
  await router.push('/tasks')
  assert.deepEqual(calls, [['main-content', { top: 0 }], ['window', { top: 0 }]])
})

// 로그인·가입·시작 설정·약관에는 #main-content가 없고 window가 스크롤된다
test('본문 상자가 없는 화면에서도 window를 올린다', async () => {
  globalThis.document.getElementById = () => null
  await router.push('/onboarding')
  assert.deepEqual(calls, [['window', { top: 0 }]])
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

test('window·document가 없거나 scrollTo가 없는 환경(Node)에서도 던지지 않는다', () => {
  const move = () => scrollTopOnPathChange({ path: '/tasks' }, { path: '/stats' })
  delete globalThis.document
  globalThis.window = {}
  assert.doesNotThrow(move)
  delete globalThis.window
  assert.doesNotThrow(move)
})

test('앱 라우터가 afterEach에 등록한다', () => {
  assert.match(readFileSync(new URL('../src/router/index.js', import.meta.url), 'utf8'), /^router\.afterEach\(scrollTopOnPathChange\)/m)
})

test('환경설정 구역을 바꾸면 화면의 구역 감시가 이어지기 전에 이미 맨 위다', async () => {
  await router.push('/settings/menu')
  calls.length = 0
  const stop = watch(() => router.currentRoute.value.path, async () => { await nextTick(); calls.push(['watch']) })
  await router.push('/settings/trash')
  await new Promise(setImmediate)
  stop()
  assert.deepEqual(calls.map(([id]) => id), ['main-content', 'window', 'watch'])
})

test('환경설정은 구역을 바꿀 때 따로 스크롤하지 않고, 좁은 화면에서는 구역 제목에 포커스를 둔다', async () => {
  /** 화면 스크립트를 그대로 돌려 구역 감시를 한 번 부른다. 구역 머리가 화면 위에 있다고 꾸며도 스크롤하지 않아야 한다. */
  const change = async (listShown) => {
    const watchers = [], scrolled = [], focused = []
    const read = runScript('views/settings/SettingsView.vue', {
      computed, nextTick, ref, watch: (source, run) => watchers.push(run),
      useRoute: () => ({ path: '/settings/trash', params: { section: 'trash' } }), useRouter: () => ({ replace() {} }),
      findSection: () => null, visibleSettingsGroups: () => [], localeState: { locale: 'ko' },
      shellText: () => '', settingLabel: () => '', settingDesc: () => '', settingsGroupLabel: () => '',
    })
    read('listEl').value = { getClientRects: () => (listShown ? [{}] : []) }
    const heading = { focus: () => focused.push('h2') }
    read('paneEl').value = { getBoundingClientRect: () => ({ top: -150 }), scrollIntoView: () => scrolled.push('pane'), querySelector: () => heading }
    await watchers[1]('trash', 'menu')
    return { scrolled, focused }
  }
  assert.deepEqual(await change(true), { scrolled: [], focused: [] })
  assert.deepEqual(await change(false), { scrolled: [], focused: ['h2'] })
})
