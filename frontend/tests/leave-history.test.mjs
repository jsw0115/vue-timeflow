// 나가기 확인이 떠 있는 동안 브라우저의 뒤로·앞으로를 더 눌러도 주소와 화면이 함께 움직이는지 검사한다(IMP-080 ⑯). 실제 화면의 가드와 Vue Router의 web history를 돌린다.
// 한계: window.history는 흉내이고 화면 요소는 그리지 않는다. 확인 창의 모양과 포커스는 브라우저에서 본다.
import test, { after, afterEach, before } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRenderer, h, ssrContextKey } from 'vue'
import { createRouter, createWebHashHistory, createWebHistory, onBeforeRouteLeave, RouterView } from 'vue-router'
import { load, startSsr, stopSsr } from './helpers/ssr.mjs'
import { fakeWindow } from './helpers/web-history.mjs'

const settle = async () => { for (let i = 0; i < 12; i += 1) await new Promise((done) => setTimeout(done, 0)) }
const node = () => ({})
// createWebHistory는 document도 듣는다
const browser = () => { globalThis.window = fakeWindow(); globalThis.document = { visibilityState: 'visible', querySelector: () => null, addEventListener() {}, removeEventListener() {} } }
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

/**
 * 저장·삭제를 기다린 뒤에 묻는 화면(업무일지 logEditor.mayLeave, 할 일·D-Day의 삭제 중)과 같은 모양의 가드.
 * open()으로 기다림을 끝낸다. after가 있으면 묻는 대신 그 답을 쓴다.
 */
async function waiting({ after, history = createWebHistory } = {}) {
  browser()
  let open, armed = false
  const gate = new Promise((done) => { open = done })
  const screenView = { setup() { onBeforeRouteLeave(async (to) => { if (!armed) return true; await gate; return after ? after(to) : tbConfirm({ title: '버릴까요?' }) }); return () => null } }
  const router = createRouter({ history: history(), routes: [
    { path: '/form', component: screenView },
    { path: '/no', component: { render: () => null }, beforeEnter: () => false },
    { path: '/:p(.*)*', component: { render: () => null } },
  ] })
  holdWhileAsking(router)
  app = createApp({ render: () => h(RouterView) }).use(router)
  app.mount({})
  for (const to of ['/a', '/b', '/c', '/d', '/form', '/after']) await router.push(to)
  window.history.back()
  await settle()
  armed = true
  const url = () => (history === createWebHashHistory ? window.location.hash.slice(1) : window.path())
  const at = () => ({ url: url(), position: window.history.state.position, screen: router.currentRoute.value.path, asking: confirmState.open })
  const press = async (keys) => { for (const key of keys) { window.history.go(key === 'B' ? -1 : 1); await settle() } }
  const release = async () => { open(); await settle() }
  const answer = async (value) => { confirmState.resolve(value); await settle() }
  /** 붙든 것이 남지 않았으면 평범한 뒤로 가기 한 번이 한 칸 움직이고 주소와 화면이 같다. */
  const oneStep = async () => {
    const from = at().position
    await press('B')
    if (confirmState.open) await answer(true)
    const now = at()
    assert.deepEqual([now.position, now.url], [from - 1, now.screen], '다음 뒤로 가기는 한 칸')
  }
  /** 붙든 채로 남았으면 되돌려져 자리가 그대로다. 라우터에 닿으면 한 칸 움직이고 화면이 따라온다. */
  const moves = async () => {
    const from = at().position
    await press('B')
    const now = at()
    assert.deepEqual([now.position, now.url], [from - 1, now.screen], '다음 뒤로 가기가 라우터에 닿는다')
  }
  return { router, start: at().position, at, press, release, answer, oneStep, moves }
}

for (const history of [createWebHistory, createWebHashHistory]) {
  for (const keys of ['B', 'BB', 'BBB', 'BF', 'BBF']) {
    for (const discard of [true, false]) {
      // hash 방식(GitLab Pages 빌드)은 대표로 두 번 누른 것만 본다
      if (history === createWebHashHistory && keys !== 'BB') continue
      test(`기다린 뒤 묻는 화면${history === createWebHashHistory ? '(hash)' : ''}: ${keys} 뒤 ${discard ? '버리기' : '취소'}면 주소와 화면이 함께 ${discard ? '떠난다' : '남는다'}`, async () => {
        const screen = await waiting({ history }), { start } = screen
        await screen.press(keys)
        assert.equal(screen.at().asking, false, '기다리는 동안은 묻지 않는다')
        await screen.release()
        assert.equal(screen.at().asking, true, '끝나면 묻는다')
        await screen.answer(discard)
        const [url, position] = discard ? ['/d', start - 1] : ['/form', start]
        assert.deepEqual(screen.at(), { url, position, screen: url, asking: false })
        await screen.oneStep()
      })
    }
  }
}

test('기다린 뒤 묻지 않고 보내는 화면은 처음 누른 곳으로 간다', async () => {
  const screen = await waiting({ after: () => true }), { start } = screen
  await screen.press('BB')
  await screen.release()
  assert.deepEqual(screen.at(), { url: '/d', position: start - 1, screen: '/d', asking: false })
  await screen.oneStep()
})

// 붙든 것이 어떤 끝에도 남지 않는다
for (const [title, after] of [
  ['가드가 거절하면', () => false],
  ['가드가 던지면', () => { throw new Error('가드') }],
  ['가드가 다른 곳으로 돌리면', () => '/x'],
  ['돌린 곳이 거절되면', () => '/no'],
]) {
  test(`붙들기는 ${title} 풀린다`, async (t) => {
    t.mock.method(console, 'error', () => {})
    // 처음 한 번만 그 답을 내고, 다음 뒤로 가기는 보낸다
    let first = true
    const screen = await waiting({ after: () => { if (!first) return true; first = false; return after() } })
    await screen.press('BB')
    await screen.release()
    // 거절된 되돌리기는 Vue Router가 되돌리지 않아 주소가 남을 수 있다. 다음 뒤로 가기가 라우터에 닿는지만 본다
    await screen.moves()
  })
}

for (const [title, to] of [['다른 곳', '/e'], ['지금 화면', '/form']]) {
  test(`붙들기는 기다리는 동안 코드가 ${title}으로 보내도 풀린다`, async () => {
    const screen = await waiting({ after: () => true })
    await screen.press('B')
    const pushed = screen.router.push(to)
    await settle()
    await screen.release()
    await pushed
    await screen.moves()
  })
}

// 지금 화면으로 보내는 것은 거절로 끝난다. 붙든 이동의 끝이 아니다
test('붙들기는 기다리는 동안 다른 이동이 거절돼도 이어지고, 붙든 이동이 끝나면 풀린다', async () => {
  const screen = await waiting({ after: () => true }), { start } = screen
  await screen.press('B')
  await screen.router.push('/form')
  await screen.press('B')
  assert.equal(screen.at().position, start - 1, '아직 붙든다')
  await screen.release()
  await screen.press('B')
  assert.equal(screen.at().position, start - 2)
})

// 같은 화면의 쿼리 바꾸기(일정 창 닫기 등)는 가드 없이 바로 끝나 주소와 화면이 같아진다
test('붙들기는 기다리는 동안 다른 이동이 끝나면 풀린다', async () => {
  const screen = await waiting()
  await screen.press('B')
  await screen.router.replace('/form?x=1')
  const from = screen.at().position
  await screen.press('B')
  assert.equal(screen.at().position, from - 1)
})

// '목록' 링크처럼 링크와 뒤로 가기의 목적지가 같으면, 거절된 링크가 뒤로 가기보다 먼저 끝난다
test('링크로 앞 화면에 가려다 뒤로 가기를 거듭 눌러도 주소와 화면이 함께 움직인다', async () => {
  const screen = await open('diary'), { start } = screen
  const clicked = screen.router.push('/d')
  await settle()
  await screen.press('BB')
  await screen.answer(true)
  await clicked
  assert.deepEqual(screen.at(), { url: '/d', position: start - 1, screen: '/d', asking: false })
})

test('앱의 라우터가 나가기 확인 중의 이동을 붙든다', () => {
  assert.match(readFileSync(new URL('../src/router/index.js', import.meta.url), 'utf8'), /^holdWhileAsking\(router\)$/m)
})
