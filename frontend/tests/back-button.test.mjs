// 앱(Capacitor)의 뒤로 가기가 열린 창 → 앞 화면 → 탭의 첫 화면 → 오늘 → 내려두기 순서를 지키고, 가입 중 약관이 창으로 열리는지 검사한다(PLATFORM_DESIGN_GUIDE 5-4).
// 한계: 요소와 window.history는 흉내다(popstate는 브라우저처럼 나중에 온다). 실제 웹뷰의 기록과 내려두기는 기기에서 본다.
import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compile, createRenderer, h, markRaw, ref, ssrContextKey } from 'vue'
import { createRouter, createWebHistory, onBeforeRouteLeave, RouterView } from 'vue-router'
import { startSsr, stopSsr, load } from './helpers/ssr.mjs'

const text = (rel) => readFileSync(new URL('../' + rel, import.meta.url), 'utf8')
// popstate(다음 매크로태스크)와 그 뒤의 이동·다시 그리기까지 기다린다
const settle = async () => { for (let i = 0; i < 4; i += 1) await new Promise((resolve) => setTimeout(resolve, 0)) }
const ui = 'design-system/components/'
// vue-router는 window 없이 location과 history를 바로 읽는다
for (const name of ['location', 'history']) Object.defineProperty(globalThis, name, { configurable: true, get: () => globalThis.window?.[name] })
// v-model이 다시 그릴 때 뿌리 요소의 종류를 본다
globalThis.Document ??= class {}; globalThis.ShadowRoot ??= class {}

/** 웹뷰의 창과 기록. go는 브라우저처럼 바로 돌아오고 popstate는 나중에 온다. */
function fakeWindow() {
  const heard = {}, entries = [{ state: null, url: 'http://app/' }]
  let at = 0
  const win = {
    addEventListener: (type, fn, options) => { (heard[type] ??= []).push({ fn, once: options?.once }) },
    removeEventListener: (type, fn) => { heard[type] = (heard[type] ?? []).filter((entry) => entry.fn !== fn) },
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    get location() { return new URL(entries[at].url) },
    history: {
      get state() { return entries[at].state },
      get length() { return entries.length },
      pushState(state, _title, url) { entries.splice(at + 1, Infinity, { state: structuredClone(state), url }); at += 1 },
      replaceState(state, _title, url) { entries[at] = { state: structuredClone(state), url: url ?? entries[at].url } },
      go(delta) {
        setTimeout(() => {
          if (!entries[at + delta]) return
          at += delta
          for (const entry of [...(heard.popstate ?? [])]) {
            if (entry.once) win.removeEventListener('popstate', entry.fn)
            entry.fn({ state: entries[at].state })
          }
        }, 0)
      },
      back() { this.go(-1) },
    },
    canGoBack: () => at > 0,
    path: () => new URL(entries[at].url).pathname,
  }
  return win
}

/** 필요한 것만 흉내 낸 문서. 겹침의 포커스 규칙(useOverlayFocus)과 v-model이 그대로 돈다. */
function fakeDocument() {
  const heard = {}
  const all = (el) => [el, ...el.kids.flatMap(all)]
  const node = (tag, content = '') => markRaw({
    tag, text: content, on: {}, attrs: {}, kids: [], up: null, value: '', style: {},
    get parentElement() { return this.up }, get children() { return this.kids },
    contains(el) { return all(this).includes(el) },
    getAttribute(key) { return this.attrs[key] ?? null }, setAttribute(key, value) { this.attrs[key] = String(value) }, removeAttribute(key) { delete this.attrs[key] }, hasAttribute(key) { return key in this.attrs },
    querySelector(selector) { return all(this).find((el) => selector === '[data-initial-focus]' && 'data-initial-focus' in el.attrs) ?? null },
    querySelectorAll() { return all(this).filter((el) => ['button', 'input', 'textarea', 'a'].includes(el.tag)) },
    getClientRects: () => [1], getRootNode: () => doc, compareDocumentPosition: () => 0,
    addEventListener(type, fn) { (this.on[type] ??= []).push(fn) },
    focus() { doc.activeElement = this }, setSelectionRange() {},
    fire(type, event = {}) { for (const fn of [this.on[type]].flat().filter(Boolean)) fn({ type, target: this, currentTarget: this, preventDefault() {}, stopPropagation() {}, ...event }) },
  })
  const doc = {
    documentElement: { dataset: {}, style: {} }, body: node('body'), activeElement: null, node, all,
    addEventListener(type, fn) { (heard[type] ??= new Set()).add(fn) }, removeEventListener(type, fn) { heard[type]?.delete(fn) },
    getElementById: () => null, querySelectorAll: () => [], querySelector: () => null,
  }
  return doc
}
const renderer = (doc) => createRenderer({
  createElement: (tag) => doc.node(tag), createText: (content) => doc.node('#text', content), createComment: () => doc.node('#comment'),
  setText(el, content) { el.text = content }, setElementText(el, content) { el.kids = []; el.text = content }, setScopeId() {},
  insert(el, up, before) { if (el.up) el.up.kids.splice(el.up.kids.indexOf(el), 1); el.up = up; up.kids.splice(before ? up.kids.indexOf(before) : up.kids.length, 0, el) },
  remove(el) { if (el.up) { el.up.kids.splice(el.up.kids.indexOf(el), 1); el.up = null } },
  parentNode: (el) => el.up, nextSibling: (el) => el.up.kids[el.up.kids.indexOf(el) + 1] ?? null,
  querySelector: () => doc.body,
  patchProp(el, key, _, value) {
    if (key.startsWith('onUpdate:')) el[key] = value
    else if (/^on[A-Z]/.test(key)) el.on[key.slice(2).toLowerCase()] = value
    else if (value === undefined || value === null) delete el.attrs[key]
    else el.attrs[key] = value
  },
})
/** SFC의 실제 template을 브라우저용으로 엮는다. */
async function client(file) {
  const sfc = (await load(file)).default, source = text('src/' + file)
  return { ...sfc, ssrRender: undefined, setup: (own, context) => ({ ...sfc.setup(own, context) }), render: compile(source.slice(source.indexOf('<template>') + 10, source.lastIndexOf('</template>'))) }
}
const link = { props: ['to'], setup: (props, { slots, attrs }) => () => h('a', { ...attrs, to: props.to }, slots.default?.({ href: '', navigate() {} })) }

/** 앱(web이면 브라우저, desktop이면 preload의 다리가 있는 데스크톱 창)을 새로 켠다. 창·확인 상자·겹침 목록·라우터는 진짜고, 플러그인과 요소만 가짜다. */
async function open({ web = false, desktop = false, platform = 'android', leave } = {}) {
  await stopSsr()
  await startSsr()
  localStorage.clear(); sessionStorage.clear()
  globalThis.Capacitor = web ? undefined : { isNativePlatform: () => true, getPlatform: () => platform }
  globalThis.timeflowDesktop = desktop ? { isDesktop: true } : undefined
  const win = globalThis.window = fakeWindow(), doc = globalThis.document = fakeDocument()
  const heard = [], calls = []
  const App = { addListener: async (name, fn) => { const entry = { name, fn }; heard.push(entry); return { remove: async () => { heard.splice(heard.indexOf(entry), 1) } } }, minimizeApp: async () => { calls.push('minimize') }, exitApp: async () => { calls.push('exit') } }
  const guarded = { setup() { onBeforeRouteLeave(() => leave?.()); return () => null } }
  const router = createRouter({ history: createWebHistory(), routes: [
    { path: '/planner', redirect: () => '/planner/monthly' },
    { path: '/work/log', component: guarded },
    { path: '/:pathMatch(.*)*', component: { render: () => null } },
  ] })
  const back = await load('shell/backButton.js')
  const overlays = await load('composables/useOverlayFocus.js')
  const uninstall = back.installBackButton(router, { App })
  await settle()
  /** 화면을 그린다. view는 진짜 컴포넌트 모음을 받는다. 확인 상자 자리(TbConfirmHost)도 RootApp처럼 함께 둔다. */
  async function show(view, extra = {}) {
    const files = { TbConfirmHost: ui + 'TbConfirmHost.vue', TbDialog: ui + 'TbDialog.vue', TbButton: ui + 'TbButton.vue', TbModal: ui + 'TbModal.vue', TbIconButton: ui + 'TbIconButton.vue', ...extra }
    const parts = Object.fromEntries(await Promise.all(Object.entries(files).map(async ([name, file]) => [name, await client(file)])))
    const app = renderer(doc).createApp({ render: () => [view(parts), h(parts.TbConfirmHost)] })
    app.config.warnHandler = () => {}
    app.use(router).provide(ssrContextKey, {})
    for (const name of ['AppIcon', 'EditPresence', 'BrandMark']) parts[name] = { render: () => null }
    Object.assign(app._context.components, parts, { RouterLink: link })
    const root = doc.node('root')
    doc.body.kids.push(root); root.up = doc.body
    app.mount(root)
    await settle()
    return app
  }
  const texts = () => doc.all(doc.body).map((el) => el.text).join('')
  const find = (tag, label) => doc.all(doc.body).filter((el) => el.tag === tag && (!label || doc.all(el).map((n) => n.text).join('').trim() === label))
  const press = (event = { canGoBack: win.canGoBack() }) => heard.find((entry) => entry.name === 'backButton').fn(event)
  return { win, doc, heard, calls, router, back, overlays, uninstall, show, texts, find, press, dialogs: () => doc.all(doc.body).filter((el) => /dialog/.test(el.attrs.role ?? '')).map((el) => el.attrs.role) }
}
after(stopSsr)

/** 순서만 볼 때 쓰는 부름. 무엇을 불렀는지 남긴다. */
async function order(options) {
  const { handleBack } = await load('shell/backButton.js')
  const did = []
  const result = handleBack({ canGoBack: false, closeOverlay: () => false, back: () => did.push('back'), go: (to) => did.push(to), minimize: () => did.push('minimize'), ...options })
  return [result, ...did]
}

test('뒤로 가기 순서', async (t) => {
  // 창 없이 불러온다. 전체 라우터를 창이 있는 채로 불러오면 화면 저장소들이 타이머를 켠다
  await startSsr()
  await t.test('overlay first: 창이 열려 있으면 그것만 닫고 경로는 그대로다', async () => {
    for (const path of ['/', '/tasks', '/tasks/3', '/auth/login']) assert.deepEqual(await order({ path, canGoBack: true, closeOverlay: () => true }), ['overlay'], path)
  })
  await t.test('detail goes one step back: 앞 화면이 있으면 하나 뒤로 간다', async () => {
    assert.deepEqual(await order({ path: '/tasks/3', canGoBack: true }), ['back', 'back'])
    // 월간에서 연 날짜처럼 플래너의 다른 보기도 앞 화면으로 돌아간다
    assert.deepEqual(await order({ path: '/planner/daily', canGoBack: true }), ['back', 'back'])
  })
  await t.test('detail opened directly goes to its tab: 앞 화면이 없으면 그 탭의 첫 화면이다', async () => {
    for (const [path, tab] of [['/tasks/3', '/tasks'], ['/diary/entry', '/tasks'], ['/events', '/planner'], ['/planner/weekly', '/planner'], ['/stats/daily', '/more'], ['/settings/security', '/more'], ['/chat', '/more']]) assert.deepEqual(await order({ path }), ['root', tab], path)
    // 집중 모드와 오늘의 일간은 오늘 탭이다
    for (const path of ['/focus', '/planner/daily']) assert.deepEqual(await order({ path }), ['today', '/'], path)
  })
  await t.test('other tab root goes to today: 앞 화면이 있어도 오늘로 간다', async () => {
    // /planner는 고른 보기로 넘어가므로 실제로 머무는 경로(/planner/monthly)도 첫 화면이다. 다시 /planner로 보내면 제자리다
    for (const path of ['/planner', '/planner/monthly', '/tasks', '/stats', '/more']) for (const canGoBack of [true, false]) assert.deepEqual(await order({ path, canGoBack }), ['today', '/'], path)
    const { setDefaultPlannerView } = await load('store/plannerPreferences.js')
    setDefaultPlannerView('weekly')
    try { assert.deepEqual(await order({ path: '/planner/weekly', canGoBack: true }), ['today', '/']) } finally { setDefaultPlannerView('monthly') }
  })
  await t.test('날짜를 골라 연 플래너는 첫 화면이 아니다: 앞 화면으로 가고, 앞 화면이 없으면 플래너 탭이다', async () => {
    const { setDefaultPlannerView } = await load('store/plannerPreferences.js')
    const { dayBoundary } = await load('features/records/dayBoundary.mjs')
    const path = '/planner/daily', date = '2026-01-02', today = dayBoundary.today()
    setDefaultPlannerView('daily')
    try {
      assert.deepEqual(await order({ path, canGoBack: true }), ['today', '/'], '날짜가 없으면 탭의 첫 화면이다')
      assert.deepEqual(await order({ path, date, canGoBack: true }), ['back', 'back'])
      // 집중 기록의 링크는 오늘 날짜를 달고 온다
      assert.deepEqual(await order({ path, date: today, canGoBack: true }), ['back', 'back'])
      assert.deepEqual(await order({ path, date }), ['root', '/planner'])
      assert.deepEqual(await order({ path, date: today }), ['today', '/'])
    } finally { setDefaultPlannerView('monthly') }
    assert.deepEqual(await order({ path, date }), ['root', '/planner'], '기본 보기가 일간이 아니어도 다른 날짜는 플래너 탭이다')
  })
  await t.test('today minimizes: 묻지 않고 내려둔다', async () => {
    for (const canGoBack of [true, false]) assert.deepEqual(await order({ path: '/', canGoBack }), ['minimized', 'minimize'])
  })
  await t.test('login goes back or to today', async () => {
    assert.deepEqual(await order({ path: '/auth/login', canGoBack: true }), ['back', 'back'])
    assert.deepEqual(await order({ path: '/auth/login' }), ['today', '/'])
  })
  await t.test('탭 밖 화면(셸 없는 화면·관리자)은 모두 오늘로 간다', async () => {
    const { router } = await load('router/index.js')
    const outside = router.getRoutes().filter((route) => route.meta.bare || route.meta.admin).map((route) => route.path.replace(/:\w+\??/, 'x'))
    assert.ok(outside.length > 15, String(outside.length))
    for (const path of outside) assert.deepEqual(await order({ path }), ['today', '/'], path)
  })
})

/** 할 일 쓰기 창. 저장 중에는 부모가 닫기를 막고 묻지도 않는다(TbModal을 쓰는 화면들의 규칙). */
async function writing(app, { title = '', saving = false } = {}) {
  const state = { shown: ref(true), title: ref(title), saving: ref(saving) }
  const close = () => { if (!state.saving.value) state.shown.value = false }
  await app.show(({ TbModal }) => (state.shown.value ? h(TbModal, { title: '새 할 일', dirty: !state.saving.value && state.title.value !== '', locked: state.saving.value, onClose: close }, { default: () => h('input', { value: state.title.value }) }) : null))
  return state
}

test('overlay first: 앱에서 누르면 열린 창만 닫고, 주소와 앱은 그대로다', async () => {
  const app = await open()
  await app.router.push('/tasks'); await app.router.push('/tasks/3')
  const { shown } = await writing(app)
  assert.deepEqual(app.dialogs(), ['dialog'])
  app.press(); await settle()
  assert.deepEqual([shown.value, app.dialogs(), app.win.path(), app.calls], [false, [], '/tasks/3', []])
  app.press(); await settle()
  assert.equal(app.win.path(), '/tasks')
})

test('back asks before closing a dirty modal: 물음이 열리고 창과 입력은 그대로다. 한 번 더 누르면 물음만 닫힌다', async () => {
  const app = await open()
  const { shown, title } = await writing(app, { title: '장보기' })
  app.press(); await settle()
  assert.deepEqual(app.dialogs(), ['dialog', 'alertdialog'])
  assert.match(app.texts(), /작성 중인 내용을 버릴까요\?/)
  app.press(); await settle()
  assert.deepEqual([app.dialogs(), shown.value, app.find('input')[0].attrs.value, app.calls], [['dialog'], true, '장보기', []], '물음만 닫힌다')
  // 물음이 그려지기 전에 이어서 눌러도 물음 하나만 열린다
  app.press(); app.press(); await settle()
  assert.deepEqual([app.dialogs(), shown.value, title.value], [['dialog', 'alertdialog'], true, '장보기'])
  app.find('button', '버리기')[0].fire('click'); await settle()
  assert.deepEqual([shown.value, app.dialogs(), app.calls], [false, [], []])
})

test('locked modal stays: 저장 중에는 닫히지 않고 앱도 내려가지 않는다', async () => {
  const app = await open()
  const { shown, saving } = await writing(app, { title: '장보기', saving: true })
  app.press(); app.press(); await settle()
  assert.deepEqual([shown.value, app.dialogs(), app.calls], [true, ['dialog'], []])
  saving.value = false; shown.value = false; await settle()
  app.press()
  assert.deepEqual(app.calls, ['minimize'])
})

test('앱의 기록: 앞 화면은 라우터가 남긴 것만 보고, 로그인한 뒤에는 로그인 화면으로 돌아가지 않는다', async () => {
  const app = await open()
  const { session } = await load('features/auth/session.js')
  await app.router.push('/tasks'); await app.router.push('/tasks/3')
  app.press(); await settle()
  assert.equal(app.win.path(), '/tasks')
  app.press(); await settle()
  assert.equal(app.win.path(), '/')
  app.press()
  assert.deepEqual(app.calls, ['minimize'], '첫 화면에서는 웹뷰에 기록이 남아 있어도 내려둔다')
  // 웹뷰 기록에는 앱을 새로 연 문서의 앞 화면도 들어 있다. 라우터가 남긴 앞 화면이 없으면 탭의 첫 화면으로 간다
  await app.router.push('/tasks/3')
  app.win.history.replaceState({ ...app.win.history.state, back: null }, '')
  app.press({ canGoBack: true }); await settle()
  assert.equal(app.win.path(), '/tasks')
  // 로그인하기 전에는 앞 화면으로, 로그인한 뒤에는 로그인 화면을 건너뛴다
  await app.router.push('/auth/login'); await app.router.push('/auth/signup')
  app.press(); await settle()
  assert.equal(app.win.path(), '/auth/login')
  session.userId = 'user-1'
  await app.router.push('/diary/entry')
  app.press(); await settle()
  assert.equal(app.win.path(), '/tasks')
})

test('기본 보기가 일간이어도 날짜를 골라 연 일간에서는 앞 화면으로 돌아간다', async () => {
  const app = await open()
  const { setDefaultPlannerView } = await load('store/plannerPreferences.js')
  setDefaultPlannerView('daily')
  await app.router.push('/tasks'); await app.router.push('/tasks/3'); await app.router.push('/planner/daily?date=2026-01-02')
  app.press(); await settle()
  assert.equal(app.win.path(), '/tasks/3')
})

test('빠르게 두 번 누르면 한 화면만 돌아간다', async () => {
  const app = await open()
  for (const path of ['/tasks', '/tasks/1', '/tasks/2', '/tasks/3']) await app.router.push(path)
  app.press(); app.press(); await settle()
  assert.deepEqual([app.win.path(), app.router.currentRoute.value.path], ['/tasks/2', '/tasks/2'])
  app.press(); await settle()
  assert.equal(app.win.path(), '/tasks/1', '이동이 끝나면 다시 듣는다')
  await app.router.push('/stats')
  app.press(); app.press(); await settle()
  assert.deepEqual([app.win.path(), app.calls], ['/', []], '탭의 첫 화면에서도 오늘까지만 간다')
})

test('떠나기를 묻는 화면: 물음을 건너뛰지 않고, 물음이 떠 있을 때 누르면 물음만 닫힌다', async () => {
  let asked = 0, ask
  const app = await open({ leave: () => { asked += 1; return ask({ tone: 'destructive', title: '작성 중인 내용을 버릴까요?', confirmLabel: '버리기' }) } })
  ask = (await load('design-system/components/tbConfirm.js')).tbConfirm
  await app.show(() => h(RouterView))
  await app.router.push('/work'); await app.router.push('/work/log'); await settle()
  const at = () => [app.win.path(), app.router.currentRoute.value.path, app.dialogs().length]
  app.press(); app.press(); await settle()
  assert.deepEqual([asked, app.dialogs()], [1, ['alertdialog']], '두 번 눌러도 한 번만 묻는다')
  assert.equal(app.router.currentRoute.value.path, '/work/log')
  app.press(); await settle()
  assert.deepEqual([at(), asked], [['/work/log', '/work/log', 0], 1], '물음만 닫히고 주소도 돌아온다')
  // 남기로 한 뒤에도 주소는 조금 뒤에 돌아온다. 그 사이에 누른 것은 떠나려던 화면의 기록을 보게 되므로 듣지 않는다
  app.press(); await settle()
  app.press(); for (let i = 0; i < 30; i += 1) await null
  assert.deepEqual(at(), ['/work', '/work/log', 0], '물음은 닫혔고 주소는 아직이다')
  app.press(); await settle()
  assert.deepEqual([at(), asked], [['/work/log', '/work/log', 0], 2])
  app.press(); await settle()
  assert.equal(asked, 3, '주소가 돌아온 뒤에는 다시 듣는다')
  app.find('button', '버리기')[0].fire('click'); await settle()
  assert.deepEqual(at(), ['/work', '/work', 0])
  // 앞 화면이 없어 탭으로 보낼 때도 물음에 따른다
  await app.router.push('/work/log'); await settle()
  app.win.history.replaceState({ ...app.win.history.state, back: null }, '')
  app.press(); await settle(); app.press(); await settle()
  assert.deepEqual(at(), ['/work/log', '/work/log', 0])
  app.press(); await settle()
  app.find('button', '버리기')[0].fire('click'); await settle()
  assert.deepEqual(at(), ['/more', '/more', 0])
})

/** 다이어리 쓰기 화면을 앞 화면(/tasks) 다음에 연다. userId가 없으면 이 기기에만 저장한다. */
async function diary({ userId, ...options } = {}) {
  const app = await open(options)
  const { session, sessionNotice, ownSignOut } = await load('features/auth/session.js')
  if (userId) session.userId = userId
  const view = await client('views/diary/DiaryEntryView.vue')
  let vm
  app.router.addRoute({ path: '/diary/entry', component: { ...view, setup: (props, context) => (vm = view.setup(props, context)) } })
  const blank = { render: () => null }
  const mounted = await app.show(() => h(RouterView))
  for (const name of ['SaveStatus', 'ConflictCompare', 'StorageNote', 'TagMentionInput', 'EditPresence', 'DayRecords', 'PageActions']) mounted._context.components[name] = blank
  await app.router.push('/tasks'); await app.router.push('/diary/entry'); await settle()
  const at = () => app.router.currentRoute.value.fullPath
  return { ...app, session, sessionNotice, ownSignOut, vm: () => vm, at }
}

test('쓰던 다이어리는 떠나기 전에 묻는다: 남으면 글이 그대로고, 버리면 앞 화면으로 간다', async () => {
  const app = await diary()
  app.vm().body.value = '오늘 한 일'
  app.press(); await settle()
  assert.deepEqual([app.dialogs(), app.at()], [['alertdialog'], '/diary/entry'])
  assert.match(app.texts(), /작성 중인 내용을 버릴까요\?/)
  assert.match(app.texts(), /지금까지 입력한 내용은 저장되지 않아요\./)
  app.press(); await settle()
  assert.deepEqual([app.dialogs(), app.at(), app.vm().body.value], [[], '/diary/entry', '오늘 한 일'], '물음만 닫힌다')
  app.press(); await settle()
  app.find('button', '버리기')[0].fire('click'); await settle()
  assert.deepEqual([app.dialogs(), app.at()], [[], '/tasks'])
})

test('다른 다이어리로 옮겨 가도 쓰던 글이 덮이기 전에 묻는다', async () => {
  const app = await diary(), vm = app.vm(), { diaryStore } = await load('store/writing.js')
  const ids = []
  for (const title of ['월요일', '화요일']) ids.push((await diaryStore.create({ title, date: '2026-01-02', body: title, tags: [], mood: 'calm' })).id)
  for (const id of ids) { await app.router.push('/diary/entry?id=' + id); await settle() }
  vm.body.value = '오늘 한 일'
  app.press(); await settle()
  assert.deepEqual([app.dialogs(), app.at(), vm.body.value], [['alertdialog'], '/diary/entry?id=' + ids[1], '오늘 한 일'])
  app.find('button', '버리기')[0].fire('click'); await settle()
  assert.deepEqual([app.at(), vm.body.value], ['/diary/entry?id=' + ids[0], '월요일'])
})

test('묻지 않을 때: 손대지 않았거나, 저장이 끝났거나, 로그아웃해서 떠나면 바로 떠난다', async (t) => {
  await t.test('손대지 않았다', async () => {
    const app = await diary()
    app.press(); await settle()
    assert.deepEqual([app.dialogs(), app.at()], [[], '/tasks'])
  })
  await t.test('저장이 끝났다. 휴대폰 키보드가 제목 끝에 붙인 빈칸도 고친 것으로 치지 않는다', async () => {
    const app = await diary(), vm = app.vm()
    vm.entryTitle.value = '하루 '; vm.body.value = '오늘 한 일'
    await vm.save(); await settle()
    assert.equal(vm.saving.state.status, 'saved')
    app.press(); await settle()
    assert.deepEqual([app.dialogs(), app.at()], [[], '/tasks'])
  })
  await t.test('로그아웃했다. 로그인이 만료된 때는 안내를 닫았어도 글이 화면에 남아 있으므로 묻는다', async () => {
    // own은 이 창의 로그아웃 단추, ended는 '로그인이 끝났어요' 안내. 안내 닫기는 ended만 끈다
    for (const [own, ended] of [[true, false], [false, true], [false, false]]) {
      const app = await diary({ userId: 'user-1' })
      app.vm().body.value = '오늘 한 일'
      app.ownSignOut.active = own
      delete app.session.userId
      app.ownSignOut.active = false
      app.sessionNotice.ended = ended
      void app.router.push('/auth/login'); await settle()
      assert.deepEqual([app.dialogs(), app.at()], own ? [[], '/auth/login'] : [['alertdialog'], '/diary/entry'], JSON.stringify({ own, ended }))
    }
  })
})

test('겹침 목록에 없던 메뉴: Android에서는 뒤로 가기가 메뉴부터 닫고, 뒤로 가기가 없는 iOS와 웹에서는 등록하지 않는다', async () => {
  for (const options of [{}, { platform: 'ios' }, { web: true }]) {
    const app = await open(options), android = !options.platform && !options.web
    const { useBackClose } = await load('shell/backButton.js')
    const menu = ref(false), there = ref(true)
    const user = { setup() { useBackClose(menu, () => { menu.value = false }); return () => null } }
    await app.show(() => (there.value ? h(user) : null))
    menu.value = true; await settle()
    // 등록하면 전역 단축키가 꺼지고, 창 안에서는 그 창의 Tab·Esc가 멈춘다(iPad는 키보드를 쓴다)
    assert.equal(app.overlays.hasOpenOverlay(), android, JSON.stringify(options))
    if (!android) continue
    app.press(); await settle()
    assert.deepEqual([menu.value, app.overlays.hasOpenOverlay(), app.calls], [false, false, []])
    menu.value = true; await settle()
    there.value = false; await settle()
    assert.equal(app.overlays.hasOpenOverlay(), false, '열린 채 화면이 사라지면 함께 뺀다')
  }
})

test('창 안의 태그 추천: 추천만 닫히고, 다음에 창이 묻는다', async () => {
  const app = await open()
  const body = ref('')
  await app.show(({ TbModal, TagMentionInput }) => h(TbModal, { title: '새 메모', dirty: body.value !== '' }, { default: () => h(TagMentionInput, { modelValue: body.value, 'onUpdate:modelValue': (value) => { body.value = value } }) }), { TagMentionInput: 'components/TagMentionInput.vue' })
  const area = app.find('textarea')[0], box = area.parentElement
  box.fire('focusin')
  area.fire('input', { target: { value: '@', selectionStart: 1 } }); await settle()
  assert.equal(app.doc.all(app.doc.body).filter((el) => el.attrs.role === 'listbox').length, 1)
  app.press(); await settle()
  assert.equal(app.doc.all(app.doc.body).filter((el) => el.attrs.role === 'listbox').length, 0)
  assert.deepEqual([body.value, app.dialogs()], ['@', ['dialog']])
  app.press(); await settle()
  assert.deepEqual(app.dialogs(), ['dialog', 'alertdialog'])
})

test('떠 있는 메뉴와 옆 패널은 모두 뒤로 가기에 닫힌다', () => {
  for (const [file, call] of [
    ['shell/AppHeader.vue', 'useBackClose(menuOpen, () => closeMenu(true))'],
    ['AdminApp.vue', 'useBackClose(mobileNav, () => { mobileNav.value = false })'],
    ['components/TermHint.vue', 'useBackClose(open, close)'],
    ['components/TagMentionInput.vue', 'useBackClose(showSuggestions, () => { dismissed.value = true })'],
    ['features/chat/components/ChatComposer.vue', 'useBackClose(showMentions, closeMentions)'],
    ['features/chat/views/ChatWorkspace.vue', 'useBackClose(coversList, () => { chat.selectedId = null; backToList() })'],
  ]) assert.ok(text('src/' + file).includes(call), file)
})

test('web registers nothing: 브라우저에서는 듣지 않고 플러그인도 불러오지 않는다', async () => {
  const web = await open({ web: true })
  assert.deepEqual(web.heard, [])
  assert.doesNotThrow(() => web.uninstall())
  assert.doesNotMatch(text('src/shell/backButton.js'), /^import .*@capacitor/m)
  // 관리자 화면에는 App.vue가 없다. 셸과 상관없이 한 번만 듣게 앱을 켤 때 부른다
  assert.match(text('src/main.js'), /^installBackButton\(router\)$/m)
  const app = await open()
  assert.deepEqual(app.heard.map((entry) => entry.name), ['backButton'])
  app.uninstall(); await settle()
  assert.deepEqual(app.heard, [])
})

test('듣기에 실패해도 처리되지 않은 거절을 남기지 않는다', async () => {
  const app = await open(), { installBackButton } = await load('shell/backButton.js')
  const errors = [], kept = console.error
  console.error = (error) => { errors.push(error.message) }
  try {
    const uninstall = installBackButton(app.router, { App: { addListener: async () => { throw new Error('no plugin') } } })
    await settle()
    uninstall(); await settle()
  } finally { console.error = kept }
  assert.deepEqual(errors, ['no plugin'])
})

/** 가입 화면. 앱이면 약관 창과 본문도 진짜로 그린다. */
async function signup(options) {
  const app = await open(options)
  await app.router.push('/auth/signup')
  await app.show(({ SignupView }) => h(SignupView), { SignupView: 'features/auth/views/SignupView.vue', LegalDocument: 'components/LegalDocument.vue' })
  return app
}

test('app opens terms over the form: 약관은 창으로 열리고, 닫으면 적던 값이 그대로다', async () => {
  const app = await signup()
  assert.equal(app.find('a').filter((el) => /약관/.test(app.doc.all(el).map((n) => n.text).join(''))).length, 0, '앱에는 새 창 링크가 없다')
  const type = (id, value) => { const el = app.find('input').find((input) => input.attrs.id === id); el.value = value; el.fire('input') }
  type('signup-email', 'back@example.com'); type('signup-password', 'timebar-123')
  for (const box of app.find('input').filter((el) => el.attrs.type === 'checkbox')) { box.checked = true; box.fire('change') }
  await settle()
  const values = () => app.find('input').map((el) => (el.attrs.type === 'checkbox' ? el.checked : el.value))
  const typed = ['', 'back@example.com', 'timebar-123', '', true, true]
  assert.deepEqual(values(), typed)
  const button = app.find('button', '약관 전문 보기')[0]
  // 양식 안의 버튼이라 종류를 적지 않으면 가입이 눌린다
  assert.equal(button.attrs.type, 'button')
  button.fire('click'); await settle()
  assert.deepEqual(app.dialogs(), ['dialog'])
  // 웹 링크(?doc=이용약관)와 같은 문서부터 보이고, 다른 문서로도 옮긴다
  assert.equal(app.find('button', '이용약관')[0].attrs['aria-pressed'], 'true')
  assert.match(app.texts(), /이 문서의 본문은 아직 준비 중이에요\./)
  assert.doesNotMatch(app.texts(), /시행/)
  app.find('button', '개인정보처리방침')[0].fire('click'); await settle()
  assert.match(app.texts(), /1\. 수집하는 개인정보 항목/)
  assert.match(app.texts(), /v2\.4 · 2027\.01\.01 시행/, '약관 화면처럼 판과 시행일이 보인다')
  app.press(); await settle()
  assert.deepEqual([app.dialogs(), values(), app.win.path()], [[], typed, '/auth/signup'])
})

// 데스크톱은 새 창 표(electron/main.cjs)가 앱의 다른 화면을 새 창으로 열지 않는다
test('desktop opens terms over the form: 데스크톱도 새 창 대신 창 안에서 열고, 닫으면 적던 값이 그대로다', async () => {
  const app = await signup({ web: true, desktop: true })
  assert.equal(app.find('a').filter((el) => /약관/.test(app.doc.all(el).map((n) => n.text).join(''))).length, 0, '데스크톱에는 새 창 링크가 없다')
  const type = (id, value) => { const el = app.find('input').find((input) => input.attrs.id === id); el.value = value; el.fire('input') }
  type('signup-email', 'desk@example.com'); type('signup-password', 'timebar-123')
  await settle()
  const values = () => app.find('input').map((el) => (el.attrs.type === 'checkbox' ? Boolean(el.checked) : el.value))
  const typed = values()
  app.find('button', '약관 전문 보기')[0].fire('click'); await settle()
  assert.deepEqual(app.dialogs(), ['dialog'])
  app.find('button').find((el) => el.attrs['aria-label'] === '닫기').fire('click'); await settle()
  assert.deepEqual([app.dialogs(), values(), app.win.path()], [[], typed, '/auth/signup'])
  assert.ok(typed.includes('desk@example.com'))
})

test('web keeps the new tab link: 웹의 링크와 문구는 그대로다', async () => {
  const web = await signup({ web: true })
  const links = web.find('a', '약관 전문 보기(새 창)')
  assert.deepEqual(links.map((el) => [el.attrs.target, el.attrs.to]), [['_blank', { path: '/legal', query: { doc: '이용약관' } }]])
  assert.equal(web.find('button', '약관 전문 보기').length, 0)
  assert.ok(text('src/features/auth/views/SignupView.vue').includes(`target="_blank" class="inline-link consent-link">{{ tr('약관 전문 보기(새 창)') }}</RouterLink>`))
  const { EN } = await import('../src/features/i18n/dictionary.mjs')
  assert.equal(EN['약관 전문 보기'], 'Read the full terms')
  // 본문은 한 벌이다. 약관 화면도 같은 컴포넌트를 쓴다
  assert.match(text('src/views/legal/LegalViewerView.vue'), /<LegalDocument [^>]*:doc="route\.query\.doc"/)
})
