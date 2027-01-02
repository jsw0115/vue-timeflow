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
function close() { app?.unmount(); app = undefined; confirmState.resolve?.(false); delete session.nickname; delete session.userId; delete globalThis.window; delete globalThis.document }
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

/** 계정 설정의 읽기·쓰기만 답하는 가짜 서버. offline이면 모두 실패한다. */
function serve(t, { offline = false } = {}) {
  let profile = { id: 'user-1', email: 'a@example.com', nickname: '지수', timeZone: 'Asia/Seoul', extra: {} }
  t.mock.method(globalThis, 'fetch', async (url, { method = 'GET', body } = {}) => {
    if (offline || !String(url).includes('/api/user/profile')) throw new Error('offline')
    if (method === 'PATCH') profile = { ...profile, ...JSON.parse(body).changes }
    return { ok: true, status: 200, json: async () => ({ success: true, data: profile }) }
  })
}
/** 로그인한 프로필 칸(SettingsProfileView가 로그인하면 그리는 AccountProfile). */
function panel() {
  session.userId = 'user-1'
  return open('components/account/AccountProfile.vue', '/settings/profile')
}

test('로그인한 프로필: 저장하지 않은 닉네임이 있으면 떠나거나 새로 고치기 전에 묻는다', async (t) => {
  serve(t)
  const screen = await panel()
  assert.deepEqual([screen.vm().nickname, screen.blocksUnload(), await screen.go('/more')], ['지수', false, false], '손대지 않았다')
  await screen.go('/settings/profile')
  screen.vm().nickname = '지수 '
  assert.equal(screen.blocksUnload(), false, '저장하지 않는 빈칸만 붙었다')
  screen.vm().nickname = '새 이름'
  assert.equal(screen.blocksUnload(), true)
  assert.equal(await screen.go('/settings'), false, '/settings는 같은 화면이다')
  for (const to of ['/settings/theme', '/more']) assert.deepEqual([await screen.go(to), screen.at(), screen.vm().nickname], [true, '/settings', '새 이름'], to)
  assert.deepEqual([await screen.go('/more', true), screen.at(), screen.unload.size], [true, '/more', 0])
})

test('로그인한 프로필: 저장한 닉네임과 불러오지 못한 계정 설정은 묻지 않는다', async (t) => {
  serve(t)
  let screen = await panel()
  screen.vm().nickname = '새 이름'
  screen.vm().saveNickname()
  await settle()
  assert.equal(screen.vm().saving.state.status, 'saved')
  assert.deepEqual([screen.blocksUnload(), await screen.go('/more')], [false, false])
  close()
  t.mock.restoreAll()
  serve(t, { offline: true })
  screen = await panel()
  assert.deepEqual([screen.blocksUnload(), await screen.go('/more')], [false, false])
})

test('로그인한 프로필: 새 비밀번호를 적다 만 채 떠나면 묻고, 현재 비밀번호만 있으면 묻지 않는다', async (t) => {
  serve(t)
  const screen = await panel(), { typed } = screen.vm()
  const { passwordChange } = await load('features/auth/passwordChange.mjs')
  // 결과가 바뀌면 화면이 포커스를 옮기려고 문서를 본다
  globalThis.document = { body: {}, activeElement: {} }
  // 비밀번호 관리자는 손대지 않아도 현재 비밀번호를 채운다
  typed.current = 'old-pass-1'
  assert.equal(screen.blocksUnload(), false)
  for (const key of ['next', 'confirm']) {
    Object.assign(typed, { current: '', next: '', confirm: '' })
    typed[key] = 'new-pass-2'
    assert.equal(screen.blocksUnload(), true, key)
  }
  // 보내는 중이거나 바뀌었는지 모르면 '저장되지 않아요'라고 말할 수 없다
  passwordChange.busy = true
  assert.equal(screen.blocksUnload(), false, '보내는 중')
  Object.assign(passwordChange, { busy: false, result: { status: 'unknown' } })
  assert.equal(screen.blocksUnload(), false, '바뀌었는지 모른다')
  passwordChange.result = { status: 'refused', code: 400, message: '비밀번호가 맞지 않아요.' }
  assert.equal(await screen.go('/more'), true, '거절되면 적던 값이 남아 있다')
  passwordChange.result = null
})

// 부모가 v-if와 :key로 칸을 없애거나 새로 만들어, 남기기를 골라도 지킬 수 없다(account-profile.test.mjs)
test('로그인한 프로필: 로그아웃·만료·계정 전환으로 계정이 바뀌면 묻지 않는다', async (t) => {
  serve(t)
  for (const next of [undefined, 'user-2']) {
    const screen = await panel()
    screen.vm().nickname = '새 이름'
    screen.vm().typed.next = 'new-pass-2'
    assert.equal(screen.blocksUnload(), true)
    delete session.nickname
    if (next) session.userId = next
    else delete session.userId
    assert.deepEqual([screen.blocksUnload(), await screen.go('/more')], [false, false], String(next))
    close()
  }
})

test('글양식: 껐다 다시 켜 처음과 같은 항목이면 저장 단추를 켜지 않고 묻지 않는다', async () => {
  const screen = await open('views/settings/SettingsFormStyleView.vue', '/settings/forms')
  const vm = screen.vm(), saved = [...vm.draftFields.event], first = saved[0]
  vm.toggleField('event', first, false)
  assert.equal(vm.isDirty, true)
  vm.toggleField('event', first, false)
  assert.equal(vm.isDirty, false)
  assert.deepEqual([...vm.draftFields.event], saved, '다시 켠 항목은 제자리에 들어간다')
  assert.deepEqual([await screen.go('/more'), screen.at()], [false, '/more'])
})

test('글양식: "환경 설정"은 키보드로 갈 수 있는 링크다', async () => {
  const { render } = await import('./helpers/ssr.mjs')
  assert.match(await render('views/settings/SettingsFormStyleView.vue', {}, '/settings/forms'), /<a href="\/settings\/env"/)
})
