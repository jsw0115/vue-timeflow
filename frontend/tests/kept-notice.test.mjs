// 보관한 글의 안내 한 줄, 로그인 화면의 지우기와 돌아갈 곳, 남은 항목 줄, 채움 안내를 검사한다(DEC-341~343).
// 한계: 가짜 DOM이라 줄바꿈·색·가로 스크롤은 브라우저에서 확인한다.
import test, { after, before, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { h, nextTick, ref } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { drawn, load, startSsr, stopSsr } from './helpers/ssr.mjs'
import { SHELL } from '../src/features/i18n/messages.mjs'
import { translate } from '../src/features/i18n/translate.mjs'

const settle = () => new Promise((resolve) => setTimeout(resolve))
const read = (path) => readFileSync(new URL('../src/' + path, import.meta.url), 'utf8')
const KEPT = { web: SHELL.sessionKept.ko, app: SHELL.sessionKeptApp.ko }
let K, auth, confirmState, main, view
const store = { value: null, getItem: () => store.value, setItem: (_, value) => { store.value = value }, removeItem: () => { store.value = null } }
/** 보관분을 만든다. rows는 [key, path, label, 더할 값]이다. */
function put(rows, { persistent = true, userId = 'u1' } = {}) {
  K.setupKept({ storage: store, persistent })
  const stops = rows.map(([key, path, label, data = { title: '적던 글' }]) => K.registerKept({ key: () => key, path: () => path, label: () => label, read: () => ({ data }) }))
  K.collectKept(userId)
  for (const stop of stops) stop()
}
const all = (el) => [el, ...el.kids.flatMap(all)]
const words = (el) => all(el).map((each) => each.text).join('').replace(/\s+/g, ' ').trim()
const find = (test) => all(view.root).find(test)
const button = (label) => find((el) => (el.tag === 'button' || el.tag === 'TbButton') && words(el) === label)
const press = async (label) => { button(label).on.click({}); await settle() }
async function show(file, props = {}, { path = '/', meta = {} } = {}) {
  view?.app.unmount()
  const none = { render: () => null }
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:p(.*)*', component: none, meta }] })
  await router.push(path)
  const TbButton = { emits: ['click'], render() { return h('TbButton', { onClick: (event) => this.$emit('click', event) }, this.$slots.default?.()) } }
  view = await drawn(file, props, { TbButton, BrandMark: none, TbBanner: none, TwoFactorCode: none, TwoFactorSetup: none }, [router])
  view.router = router
}

before(async () => {
  main = { focus() { document.activeElement = main } }
  const body = {}
  Object.assign(globalThis, { document: { body, activeElement: body, getElementById: (id) => (id === 'main-content' ? main : find((el) => el.id === id) ?? null) }, Document: class {}, ShadowRoot: class {} })
  await startSsr()
  K = await load('features/auth/keptDrafts.mjs')
  auth = await load('features/auth/session.js')
  ;({ confirmState } = await load('design-system/components/tbConfirm.js'))
  K.KEPT_FIELDS.note = ['title', 'body', 'rows']
})
after(async () => { view?.app.unmount(); for (const name of ['document', 'Document', 'ShadowRoot']) delete globalThis[name]; await stopSsr() })
beforeEach(() => {
  store.value = null
  auth.clearSession()
  Object.assign(auth.sessionNotice, { ended: false, lostBoard: false, lostDraft: false })
  K.setupKept({ storage: store })
  globalThis.fetch = async (url, options) => ({ ok: true, status: 200, json: async () => ({ success: true, data: { userId: JSON.parse(options.body).email[0] === 'a' ? 'u1' : 'u2', email: 'x', nickname: 'n', role: 'USER', accessToken: 'a', refreshToken: 'r' } }) })
})

test('만료 안내는 보관한 글이 있을 때만 웹·앱 문구로 바뀌고, 겹치면 잃은 것부터 한 줄에 적는다', () => {
  const lines = (signedIn, notice) => K.endNotices(signedIn, notice)
  assert.deepEqual(lines(false, { ended: true }), ['sessionEnded'])
  put([['note:1', '/a', '글']])
  assert.deepEqual(lines(false, { ended: true }), ['sessionKept'])
  put([['note:1', '/a', '글']], { persistent: false })
  assert.deepEqual(lines(false, { ended: true }), ['sessionKeptApp'])
  Object.assign(K.kept.notices, { missed: true, otherAccount: true, expired: true })
  const every = { ended: true, lostBoard: true, lostDraft: true }
  assert.deepEqual(lines(false, every), ['boardLost', 'draftLost', 'keptMissed', 'keptOther', 'keptExpired', 'sessionKeptApp'])
  assert.deepEqual(lines(true, every), ['boardLostSwitched', 'draftLostSwitched', 'keptMissed', 'keptOther', 'keptExpired'])
  K.closeKeptNotices()
  assert.deepEqual([lines(true, {}), K.kept.entries.length], [[], 1], '안내를 닫아도 보관분은 남는다')
  for (const key of ['sessionKept', 'sessionKeptApp', 'keptMissed', 'keptOther', 'keptExpired']) assert.ok(SHELL[key].en && !/[가-힣]/.test(SHELL[key].en), key)
})

test('앱 안내는 로그인 전과 뒤에 하나씩이고, 닫기는 안내만 닫는다', () => {
  const app = read('App.vue')
  assert.equal(app.match(/class="callout session-ended" role="alert"/g).length, 2)
  assert.match(app, /v-if="endLines\.length && !session\.userId"/)
  assert.match(app, /v-if="endLines\.length && session\.userId"/)
  assert.doesNotMatch(app, /discardKept|dropKept/)
})

test('로그인 화면은 보관 안내와 지우기를 보이고 글의 제목은 보이지 않는다. 확인해야 지운다', async () => {
  put([['note:1', '/a', '비밀 제목']])
  await show('views/auth/LoginView.vue')
  assert.ok(words(view.root).includes(KEPT.web), '새로 고친 뒤에도 보인다')
  assert.doesNotMatch(words(view.root), /비밀 제목|적던 글/)
  await press('보관한 내용 지우기')
  assert.deepEqual([confirmState.open, confirmState.opts?.tone], [true, 'destructive'])
  confirmState.resolve(false); await settle()
  assert.equal(K.kept.entries.length, 1)
  await press('보관한 내용 지우기')
  confirmState.resolve(true); await settle()
  assert.deepEqual([K.kept.entries.length, store.value, button('보관한 내용 지우기')], [0, null, undefined])
  assert.equal(document.activeElement.id, 'login-email')
})

test('관리자 사이트의 로그인 화면에는 보관 안내와 단추가 없다', async () => {
  put([['note:1', '/a', '글']])
  K.kept.notices.missed = true
  auth.sessionNotice.ended = true
  await show('views/auth/LoginView.vue', {}, { meta: { adminSite: true } })
  assert.ok(words(view.root).includes('로그인이 끝났어요. 다시 로그인해 주세요.'))
  assert.equal(button('보관한 내용 지우기'), undefined)
  assert.doesNotMatch(words(view.root), /보관/)
})

test('로그인한 뒤에는 redirect, 보관한 글의 주소, 첫 화면 순으로 가고 바깥 주소는 쓰지 않는다', async () => {
  const cases = [
    ['a@example.test', '/login?redirect=/tasks', '/note/1', '/tasks'],
    ['a@example.test', '/login', '/note/1', '/note/1'],
    ['a@example.test', '/login?redirect=//evil.example', '/note/1', '/note/1'],
    ['a@example.test', '/login', '//evil.example', '/'],
    ['a@example.test', '/login', 'https://evil.example', '/'],
    ['b@example.test', '/login', '/note/1', '/'],
  ]
  for (const [email, path, kept, to] of cases) {
    auth.clearSession()
    put([['note:1', kept, '글']])
    await show('views/auth/LoginView.vue', {}, { path })
    const state = view.app._instance.setupState
    state.email = email; state.password = 'password-1'
    await state.signIn(); await settle()
    assert.equal(view.router.currentRoute.value.fullPath, to, `${email} ${path} ${kept}`)
  }
})

test('아직 채우지 않은 글은 같은 계정으로 로그인한 뒤에만 줄로 보이고, 열기는 고른 항목의 화면으로 간다', async () => {
  put([['note:1', '/a', '첫 글'], ['note:2', '/b', '둘째 글']])
  await show('components/FailedSaves.vue')
  assert.equal(words(view.root), '')
  K.keptAccount('u1'); await settle()
  assert.match(words(view.root), /첫 글.*열기.*버리기.*둘째 글/)
  K.kept.filled.push('note:1'); await settle()
  assert.doesNotMatch(words(view.root), /첫 글/)
  await press('열기')
  assert.deepEqual([view.router.currentRoute.value.path, K.kept.opening], ['/b', 'note:2'])
  await press('버리기'); confirmState.resolve(false); await settle()
  assert.equal(K.kept.entries.length, 2)
  await press('버리기'); confirmState.resolve(true); await settle()
  assert.deepEqual([K.kept.entries.map((entry) => entry.key), words(view.root)], [['note:1'], ''])
})

test('원래 기록이 없어진 글은 열기 대신 읽기 전용 글과 복사를 준다', async () => {
  put([['note:1', '/a', '첫 글', { kind: 'COMMENT', roomId: 'r1', title: '제목', body: '', mentionIds: ['u2'], rows: [{ id: 'x1', clientMessageId: 'c1', text: '항목' }] }]])
  K.keptAccount('u1'); K.changeKept('note:1', { gone: true })
  await show('components/FailedSaves.vue')
  const area = find((el) => el.tag === 'textarea')
  assert.deepEqual([area.value, 'readonly' in area, button('열기')], ['제목\n항목', true, undefined])
  const wrote = [], real = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { clipboard: { writeText: async (text) => { if (wrote.length) throw new Error('막힘'); wrote.push(text) } } } })
  try {
    await press('복사')
    assert.deepEqual([wrote, /복사했어요/.test(words(view.root))], [['제목\n항목'], true])
    await press('복사')
    assert.match(words(view.root), /복사하지 못했어요\. 글을 직접 골라 복사해 주세요\./)
  } finally { if (real) Object.defineProperty(globalThis, 'navigator', real); else delete globalThis.navigator }
})

test('채움 안내는 채워지면 초점을 받고, 닫으면 안내만 닫힌다. 다시 채우면 다시 보인다', async () => {
  const draft = { restored: ref(false), maybeSaved: ref(false) }
  await show('components/KeptNotice.vue', { draft })
  const note = () => find((el) => el.role === 'status')
  assert.equal(note(), undefined)
  draft.restored.value = true; await nextTick(); await settle()
  assert.equal(words(note()), '로그인 전에 적던 내용을 다시 채웠어요. 아직 저장되지 않았어요. 닫기')
  assert.equal(String(note().tabindex), '-1')
  assert.equal(document.activeElement, note())
  draft.maybeSaved.value = true; await settle()
  assert.match(words(note()), /이미 저장됐을 수 있어요\. 목록을 확인한 뒤 저장해 주세요\./)
  await press('닫기')
  assert.deepEqual([note(), draft.restored.value, document.activeElement === main], [undefined, true, true])
  draft.restored.value = false; await settle()
  draft.restored.value = true; await settle()
  assert.ok(note())
  // 채운 뒤에 그려진 안내도 초점을 받는다
  await show('components/KeptNotice.vue', { draft }); await settle()
  assert.equal(document.activeElement, note())
})

test('새 문구는 영어로도 나온다', () => {
  for (const text of [KEPT.web, KEPT.app, SHELL.keptMissed.ko, SHELL.keptExpired.ko, '보관한 내용 지우기', '로그인 전에 적던 내용을 다시 채웠어요. 아직 저장되지 않았어요.', '이미 저장됐을 수 있어요. 목록을 확인한 뒤 저장해 주세요.', '열기', '버리기', '복사']) assert.doesNotMatch(translate(text, 'en'), /[가-힣]/, text)
})
