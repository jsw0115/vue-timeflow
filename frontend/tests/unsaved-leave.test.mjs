// 다이어리·설정 화면에서 저장하지 않은 값이 떠날 때 말없이 사라지지 않는지 검사한다(IMP-075 (2)(4)(5)). 앱의 로그인 만료·안내 닫기 (1)은 back-button.test.mjs가 본다.
// 한계: 화면 요소는 그리지 않고 setup과 라우터 가드만 돌린다. 확인 창의 모양, 브라우저의 뒤로 가기와 새로 고침 물음은 브라우저에서 본다.
import test, { after, afterEach, before } from 'node:test'
import assert from 'node:assert/strict'
import { createRenderer, h, ssrContextKey } from 'vue'
import { createMemoryHistory, createRouter, RouterView, useRoute } from 'vue-router'
import { load, startSsr, stopSsr } from './helpers/ssr.mjs'

const settle = async () => { for (let i = 0; i < 4; i += 1) await new Promise((done) => setTimeout(done, 0)) }
const node = () => ({})
const { createApp } = createRenderer({ insert() {}, remove() {}, createElement: node, createText: node, createComment: node, setText() {}, setElementText() {}, parentNode: () => null, nextSibling: () => null, patchProp() {} })

let confirmState, session, ownSignOut
before(async () => {
  await startSsr()
  ;({ confirmState } = await load('design-system/components/tbConfirm.js'))
  ;({ session, ownSignOut } = await load('features/auth/session.js'))
})
after(stopSsr)

let app
function close() { app?.unmount(); app = undefined; confirmState.resolve?.(false); delete session.userId; delete globalThis.window }
afterEach(close)

/** 화면 하나를 RouterView 아래에 붙인다. 설정 구역은 SettingsView처럼 주소의 구역이 그 화면일 때만 있다(구역이 없으면 프로필). */
async function open(file, path) {
  const component = (await load(file)).default, section = path.split('/')[2]
  const host = { setup() { const route = useRoute(); return () => (!path.startsWith('/settings') || (route.params.section || 'profile') === section ? h(component) : null) } }
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/settings/:section?', component: host }, { path: '/diary/entry', component: host }, { path: '/:p(.*)*', component: { render: () => null } }] })
  await router.push(path)
  const unload = new Set()
  globalThis.window = { addEventListener: (type, fn) => { if (type === 'beforeunload') unload.add(fn) }, removeEventListener: (type, fn) => { if (type === 'beforeunload') unload.delete(fn) }, matchMedia: () => ({ matches: false }) }
  let vm
  app = createApp({ render: () => h(RouterView) }).use(router)
  app.mixin({ created() { if (this.$.type === component) vm = this.$.setupState } })
  app.config.warnHandler = () => {} // SSR로 불러온 SFC에는 클라이언트 render가 없다는 경고뿐이다
  app.provide(ssrContextKey, {})
  app.mount({})
  await settle()
  /** to로 가 본다. 물었는지를 돌려주고, 물었으면 answer로 답한다. */
  async function go(to, answer = false) {
    const moving = router.push(to)
    await settle()
    const asked = confirmState.open
    if (asked) confirmState.resolve(answer)
    await moving; await settle()
    return asked
  }
  /** 새로 고치거나 탭을 닫을 때 브라우저가 묻는가. */
  const blocksUnload = () => { let blocked = false; for (const fn of unload) fn({ preventDefault: () => { blocked = true } }); return blocked }
  return { vm: () => vm, at: () => router.currentRoute.value.path, go, blocksUnload, unload }
}

// 앞 시험이 테마를 적용할 수 있어, 지금 값과 다른 것을 고른다
const otherTheme = (vm) => { vm.draft.theme = vm.draft.theme === 'dark' ? 'contrast' : 'dark' }
const SETTINGS = [
  ['notifications', 'SettingsNotificationsView', (vm) => { vm.dnd.on = false }, (vm) => vm.dnd.on === false],
  ['security', 'SettingsSecurityView', (vm) => { vm.options.twoFactor = true }, (vm) => vm.options.twoFactor],
  ['forms', 'SettingsFormStyleView', (vm) => vm.toggleField('event', 'repeat', false), (vm) => vm.draftFields.event.includes('repeat')],
  ['theme', 'SettingsThemeView', otherTheme, (vm) => vm.draft.theme !== 'light'],
  ['profile', 'SettingsProfileView', (vm) => { vm.draft.nickname = '새 이름' }, (vm) => vm.draft.nickname === '새 이름'],
]

for (const [id, name, edit, kept] of SETTINGS) {
  test(`${name}: 바꾸고 저장하지 않으면 다른 화면·다른 구역으로 가기 전에 묻는다`, async () => {
    const screen = await open(`views/settings/${name}.vue`, `/settings/${id}`), here = `/settings/${id}`
    assert.equal(screen.blocksUnload(), false)
    assert.equal(await screen.go('/more'), false, '손대지 않았다')
    await screen.go(here)
    edit(screen.vm())
    assert.equal(screen.blocksUnload(), true, '새로 고침')
    for (const to of ['/more', `/settings/${id === 'theme' ? 'env' : 'theme'}`]) {
      assert.equal(await screen.go(to), true, to)
      assert.deepEqual([screen.at(), kept(screen.vm())], [here, true], '남으면 그대로다')
    }
    assert.equal(await screen.go('/more', true), true)
    assert.equal(screen.at(), '/more', '버리면 떠난다')
    assert.equal(screen.unload.size, 0, '떠난 화면은 새로 고침을 막지 않는다')
  })
}

test('테마: 버리고 나갔다 오면 저장 전 값이고, 적용한 테마는 그대로다', async () => {
  const screen = await open('views/settings/SettingsThemeView.vue', '/settings/theme')
  const { themeState } = await load('store/theme.js')
  const applied = themeState.theme
  screen.vm().draft.theme = 'dark'
  assert.equal(await screen.go('/more', true), true)
  await screen.go('/settings/theme')
  assert.deepEqual([screen.vm().draft.theme, themeState.theme], [applied, applied])
})

test('프로필: /settings와 /settings/profile은 같은 화면이라 오갈 때 묻지 않는다', async () => {
  const screen = await open('views/settings/SettingsProfileView.vue', '/settings/profile')
  screen.vm().draft.nickname = '새 이름'
  assert.equal(await screen.go('/settings'), false)
  assert.equal(await screen.go('/settings/profile'), false)
  assert.equal(screen.vm().draft.nickname, '새 이름')
  await screen.go('/settings')
  assert.equal(await screen.go('/settings/theme'), true, '목록에서 다른 구역을 고르면 값이 사라진다')
})

test('저장한 뒤에는 묻지 않는다', async () => {
  let screen = await open('views/settings/SettingsFormStyleView.vue', '/settings/forms')
  screen.vm().toggleField('event', 'repeat', false)
  screen.vm().save()
  assert.deepEqual([await screen.go('/more'), screen.at()], [false, '/more'])
  close()
  screen = await open('views/settings/SettingsThemeView.vue', '/settings/theme')
  screen.vm().draft.theme = 'dark'
  await screen.vm().apply()
  assert.deepEqual([await screen.go('/more'), screen.at()], [false, '/more'])
})

const SCREENS = [['views/diary/DiaryEntryView.vue', '/diary/entry', (vm) => { vm.body = '오늘 한 일' }], ...SETTINGS.map(([id, name, edit]) => [`views/settings/${name}.vue`, `/settings/${id}`, edit])]

test('이 창에서 로그아웃해 떠나면 묻지 않고, 그 밖에 로그인이 끝난 때는 묻는다', async () => {
  for (const [file, path, edit] of SCREENS) {
    for (const own of [true, false]) {
      session.userId = 'user-1'
      const screen = await open(file, path)
      edit(screen.vm())
      assert.equal(screen.blocksUnload(), true, `${file} 바꿨다`)
      // session.js처럼 계정이 비는 순간에만 켜져 있고, 떠나는 때에는 이미 꺼져 있다
      ownSignOut.active = own
      delete session.userId
      ownSignOut.active = false
      assert.deepEqual([screen.blocksUnload(), await screen.go('/auth/login', true)], [!own, !own], `${file} own=${own}`)
      close()
    }
  }
})

test('다이어리(웹): 쓰던 글을 두고 떠나거나 새로 고치기 전에 묻는다', async () => {
  const screen = await open('views/diary/DiaryEntryView.vue', '/diary/entry')
  assert.equal(screen.blocksUnload(), false)
  screen.vm().body = '오늘 한 일'
  assert.equal(screen.blocksUnload(), true)
  assert.equal(await screen.go('/tasks'), true)
  assert.deepEqual([screen.at(), screen.vm().body], ['/diary/entry', '오늘 한 일'])
  assert.equal(await screen.go('/tasks', true), true)
  assert.equal(screen.at(), '/tasks')
})

test('다이어리: 저장하는 중에 더한 태그는 저장된 것으로 치지 않는다', async () => {
  const screen = await open('views/diary/DiaryEntryView.vue', '/diary/entry'), vm = screen.vm()
  vm.entryTitle = '하루'
  vm.tags.push('보낸')
  const saving = vm.save()
  vm.tagInput = '뒤에 더한'
  vm.addTag()
  await saving
  assert.equal(vm.saving.state.status, 'saved')
  assert.deepEqual([[...vm.saved.tags], [...vm.tags], vm.isDirty], [['보낸'], ['보낸', '뒤에 더한'], true])
  assert.equal(await screen.go('/tasks'), true)
})

test('다이어리(웹): 저장한 뒤에는 제목 끝 빈칸이 있었어도 묻지 않는다', async () => {
  const screen = await open('views/diary/DiaryEntryView.vue', '/diary/entry'), vm = screen.vm()
  vm.entryTitle = '하루 '
  await vm.save()
  assert.deepEqual([vm.isDirty, screen.blocksUnload(), await screen.go('/tasks')], [false, false, false])
})
