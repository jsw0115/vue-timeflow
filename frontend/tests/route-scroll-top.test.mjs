// 라우트 path가 바뀔 때만 본문(#main-content)과 window를 맨 위로 올리고 잃은 포커스만 본문에 두는지, 그래서 환경설정이 따로 올리지 않는지 검사한다.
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

/** 이동 전 포커스와 새 본문을 꾸민다. moved는 본문이 포커스를 받은 방식이다. */
function focusPage(active) {
  const body = {}, moved = []
  const main = { focus: (options) => { moved.push(options); doc.activeElement = main } }
  const doc = { body, activeElement: active === 'body' ? body : active, getElementById: () => main }
  globalThis.document = doc
  return { doc, body, main, moved }
}
const settled = () => new Promise(setImmediate)

test('누른 요소가 사라졌으면 화면을 옮긴 뒤 본문에 포커스를 둔다', async () => {
  for (const active of ['body', null]) {
    const { moved } = focusPage(active)
    await router.push(active ? '/tasks' : '/notes')
    await settled()
    assert.deepEqual(moved, [{ preventScroll: true }])
  }
})

test('남아 있는 요소의 포커스, 쿼리만 바뀐 이동, 막힌 이동은 건드리지 않는다', async () => {
  const link = {}, kept = focusPage(link)
  await router.push('/tasks')
  await settled()
  assert.equal(kept.doc.activeElement, link)
  const { moved } = focusPage('body')
  await router.push('/tasks?tab=done')
  const allow = router.beforeEach(() => false)
  await router.push('/stats')
  allow()
  await settled()
  assert.deepEqual(moved, [])
})

test('첫 진입은 포커스를 옮기지 않는다', async () => {
  const { moved } = focusPage('body')
  const fresh = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:all(.*)*', component: {} }] })
  fresh.afterEach(scrollTopOnPathChange)
  await fresh.push('/stats')
  await settled()
  assert.deepEqual(moved, [])
})

test('화면의 감시자가 nextTick 뒤에 옮긴 포커스가 먼저다', async () => {
  const { doc, body, moved } = focusPage('body'), row = {}
  let seen
  const stop = watch(() => router.currentRoute.value.path, async () => { await nextTick(); seen = doc.activeElement; doc.activeElement = row })
  await router.push('/tasks')
  await settled()
  stop()
  assert.equal(seen, body, '감시자는 아직 풀린 포커스를 본다')
  assert.equal(doc.activeElement, row)
  assert.deepEqual(moved, [])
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
