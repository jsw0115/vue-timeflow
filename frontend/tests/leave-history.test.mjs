// 나가기 확인이 떠 있는 동안 브라우저의 뒤로·앞으로를 더 눌러도 주소와 화면이 함께 움직이는지 검사한다(IMP-080 ⑯). 실제 화면의 가드와 Vue Router의 web history를 돌린다.
// 한계: window.history는 흉내이고 화면 요소는 그리지 않는다. 확인 창의 모양과 포커스는 브라우저에서 본다.
import test, { after, afterEach, before } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRenderer, h, ssrContextKey } from 'vue'
import { createRouter, createWebHistory, RouterView } from 'vue-router'
import { load, startSsr, stopSsr } from './helpers/ssr.mjs'
import { fakeWindow } from './helpers/web-history.mjs'

const settle = async () => { for (let i = 0; i < 12; i += 1) await new Promise((done) => setTimeout(done, 0)) }
const node = () => ({})
// createWebHistory는 document도 듣는다
const browser = () => { globalThis.window = fakeWindow(); globalThis.document = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} } }
const { createApp } = createRenderer({ insert() {}, remove() {}, createElement: node, createText: node, createComment: node, setText() {}, setElementText() {}, parentNode: () => null, nextSibling: () => null, patchProp() {} })

let confirmState, tbConfirm, holdWhileAsking
before(async () => {
  await startSsr()
  ;({ confirmState, tbConfirm } = await load('design-system/components/tbConfirm.js'))
  ;({ holdWhileAsking } = await load('router/holdWhileAsking.mjs'))
})
after(stopSsr)

let app
afterEach(() => { app?.unmount(); app = undefined; confirmState.resolve?.(false); delete globalThis.window; delete globalThis.document })

const SCREENS = {
  diary: ['views/diary/DiaryEntryView.vue', '/diary/entry', '/diary/entry', (vm) => { vm.body = '오늘 한 일' }],
  theme: ['views/settings/SettingsThemeView.vue', '/settings/:section?', '/settings/theme', (vm) => { vm.draft.theme = vm.draft.theme === 'dark' ? 'contrast' : 'dark' }],
}

/** 앞에 네 화면, 뒤에 한 화면이 남은 자리에서 화면을 고친다. */
async function open(name) {
  const [file, route, path, edit] = SCREENS[name], component = (await load(file)).default
  browser()
  const router = createRouter({ history: createWebHistory(), routes: [{ path: route, component }, { path: '/:p(.*)*', component: { render: () => null } }] })
  holdWhileAsking(router)
  let vm
  app = createApp({ render: () => h(RouterView) }).use(router)
  app.mixin({ created() { if (this.$.type === component) vm = this.$.setupState } })
  app.config.warnHandler = () => {} // SSR로 불러온 SFC에는 클라이언트 render가 없다는 경고뿐이다
  app.provide(ssrContextKey, {})
  app.mount({})
  for (const to of ['/a', '/b', '/c', '/d', path, '/after']) await router.push(to)
  window.history.back()
  await settle()
  edit(vm)
  const at = () => ({ url: window.path(), position: window.history.state.position, screen: router.currentRoute.value.path, asking: confirmState.open })
  /** B는 뒤로, F는 앞으로. apart가 아니면 화면이 답하기 전에 잇달아 누른다. */
  const press = async (keys, apart = true) => {
    for (const key of keys) { window.history.go(key === 'B' ? -1 : 1); if (apart) await settle() }
    await settle()
  }
  const answer = async (value) => { confirmState.resolve(value); await settle() }
  return { router, path, start: at().position, at, press, answer }
}

for (const name of Object.keys(SCREENS)) {
  for (const [keys, apart] of [['B', true], ['BB', true], ['BBB', true], ['BF', true], ['BBF', true], ['BB', false], ['BBB', false]]) {
    for (const discard of [true, false]) {
      test(`${name}: ${keys}${apart ? '' : '(잇달아)'} 뒤 ${discard ? '버리기' : '취소'}면 주소와 화면이 함께 ${discard ? '떠난다' : '남는다'}`, async () => {
        const screen = await open(name), { start, path } = screen
        await screen.press(keys, apart)
        assert.equal(screen.at().asking, true, '묻는다')
        await screen.answer(discard)
        const [url, position] = discard ? ['/d', start - 1] : [path, start]
        assert.deepEqual(screen.at(), { url, position, screen: url, asking: false })
        // 되돌리기가 남긴 것이 없어, 다음 뒤로 가기는 평소처럼 한 칸이다
        await screen.press('B')
        if (screen.at().asking) await screen.answer(true)
        const next = discard ? ['/c', start - 2] : ['/d', start - 1]
        assert.deepEqual(screen.at(), { url: next[0], position: next[1], screen: next[0], asking: false })
      })
    }
  }
}

test('링크로 떠나려다 뒤로 가기를 거듭 눌러도 뒤로 간 곳을 한 번만 묻는다', async () => {
  const screen = await open('diary'), { start } = screen
  const clicked = screen.router.push('/e')
  await settle()
  await screen.press('BBB')
  await screen.answer(true)
  await clicked
  assert.deepEqual(screen.at(), { url: '/d', position: start - 1, screen: '/d', asking: false })
})

test('나가기와 상관없는 확인(삭제 등)이 열려 있으면 뒤로 가기는 전처럼 움직인다', async () => {
  browser()
  const router = createRouter({ history: createWebHistory(), routes: [{ path: '/:p(.*)*', component: { render: () => null } }] })
  holdWhileAsking(router)
  app = createApp({ render: () => h(RouterView) }).use(router)
  app.mount({})
  for (const to of ['/a', '/b', '/c']) await router.push(to)
  const asked = tbConfirm({ title: '지울까요?' })
  for (const url of ['/b', '/a']) {
    window.history.back()
    await settle()
    assert.deepEqual([window.path(), router.currentRoute.value.path], [url, url])
  }
  confirmState.resolve(false)
  assert.equal(await asked, false)
})

test('앱의 라우터가 나가기 확인 중의 이동을 붙든다', () => {
  assert.match(readFileSync(new URL('../src/router/index.js', import.meta.url), 'utf8'), /^holdWhileAsking\(router\)$/m)
})
