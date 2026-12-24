// 옮긴 뒤 실패한 저장의 알림(DEC-177): 남겨 둔 입력을 한 번만 다시 보내고, 계정이 바뀌면 지우고, 단추·포커스·읽어 주는 문구가 맞는지 검사한다.
import test, { after, before, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compile, computed, nextTick, reactive } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { drawn, load, startSsr, stopSsr } from './helpers/ssr.mjs'
import { translate } from '../src/features/i18n/translate.mjs'

const read = (file) => readFileSync(new URL('../src/' + file, import.meta.url), 'utf8')
let late, session
before(async () => {
  await startSsr()
  ;({ session } = await load('features/auth/session.js'))
  late = await load('features/records/failedSaves.mjs')
})
after(stopSsr)
beforeEach(() => { session.userId = null; session.userId = 'u1' })

const failure = (more = {}) => Object.assign(new Error('안내'), { status: 500, kind: 'server', ...more })
const held = () => { let release; const promise = new Promise((resolve, reject) => { release = { ok: resolve, fail: reject } }); return { promise, ...release } }
const storeOf = (...ids) => {
  const state = reactive({ items: ids.map((id) => ({ id, version: 1 })), loaded: true, loading: false, error: null })
  return { state, list: computed(() => state.items), reload: async () => {} }
}
/** id 기록의 저장 실패를 알린다. */
const report = (id, more = {}) => late.reportFailedSave({
  key: 'task:' + id, name: '할 일 ' + id, owner: 'u1', error: failure(), store: storeOf(id), retry: async () => {}, open: () => {},
  input: { base: { id, version: 1 }, draft: { title: '적은 제목 ' + id, body: '적은 내용' } }, ...more,
})
const shown = () => late.failedSaves.map((item) => [item.key, item.reason, item.action])

test('"다시 저장"은 기다리는 동안 다시 눌러도 한 번만 보내고, 되면 알림이 사라진다', async () => {
  const wait = held()
  let sent = 0
  report('a', { retry: () => { sent++; return wait.promise } })
  const first = late.retryFailedSave('task:a')
  void late.retryFailedSave('task:a')
  late.dismissFailedSave('task:a')
  assert.deepEqual([sent, late.failedSaves[0].busy], [1, true], '보내는 중에는 닫히지도 않는다. 늦은 실패를 알릴 곳이 사라진다')
  wait.ok()
  await first
  assert.deepEqual([sent, shown()], [1, []])
})

test('실패한 까닭마다 문구와 할 일이 다르다', () => {
  const cases = [
    [failure(), 'failed', 'retry', []],
    [failure({ status: undefined, kind: 'network' }), 'failed', 'retry', []],
    [failure({ status: 409, kind: 'unread' }), 'failed', 'retry', []],
    [failure({ status: 409, kind: 'conflict' }), 'conflict', 'open', []],
    [failure({ status: 504, timeout: true }), 'unknown', 'open', []],
    [{ kind: 'changed' }, 'changed', 'open', ['그 뒤에 이 기록이 바뀌었어요.']],
    [failure({ status: 504 }), 'unknown', 'open', []],
    // 바뀐 것이 없는 것이 확실한 시간 초과는 모른다고 하지 않는다
    [failure({ status: 504, timeout: true, notApplied: true }), 'failed', 'retry', []],
    // 새 일정이 남은 나누기를 다시 보내면 하나 더 생긴다
    [failure({ orphan: { id: 'n1' } }), 'unknown', 'open', []],
    [failure({ status: 409, kind: 'conflict', orphan: { id: 'n1' } }), 'unknown', 'open', []],
    [failure({ status: 400, kind: 'invalid' }), 'failed', 'open', ['안내']],
    [failure({ status: 404, kind: 'notFound' }), 'failed', '', ['다른 곳에서 삭제되어 저장하지 못했어요.']],
    [failure({ partialMessage: '일부만 저장했어요.' }), 'failed', 'retry', ['일부만 저장했어요.']],
  ]
  for (const [error, reason, action, notes] of cases) {
    report('a', { error })
    assert.deepEqual([shown(), late.failedSaves[0].notes], [[['task:a', reason, action]], notes], JSON.stringify(error))
  }
  report('a', { error: failure({ kind: 'notFound' }), input: { base: { id: 'a' }, draft: { title: '적은 제목', body: '', subtasks: [{ title: '적은 항목' }] } } })
  assert.equal(late.failedSaves[0].typed, '적은 제목\n적은 항목', '지워진 기록은 열 수 없어 적은 글을 알림에 둔다')
})

test('실패가 남은 기록이 목록에서 달라지면 알림이 "비교하기"로 바뀌고, 그 뒤에는 다시 보내지 않는다. 보내는 중에는 자기 저장으로 바뀐 것이라 그대로 둔다', async () => {
  for (const change of [{ version: 2 }, { offline: 'pending' }]) {
    const store = storeOf('a'), wait = held()
    let sent = 0
    report('a', { store, retry: () => { sent++; return wait.promise } })
    const retried = late.retryFailedSave('task:a')
    Object.assign(store.state.items[0], { version: 2 })
    await nextTick()
    assert.deepEqual([shown(), late.failedSaves[0].busy], [[['task:a', 'failed', 'retry']], true])
    wait.ok()
    await retried
    assert.deepEqual([sent, shown()], [1, []])
    const next = storeOf('a')
    report('a', { store: next, retry: () => { sent++ } })
    await nextTick()
    assert.deepEqual(shown(), [['task:a', 'failed', 'retry']])
    Object.assign(next.state.items[0], change)
    await nextTick()
    assert.deepEqual(shown(), [['task:a', 'changed', 'open']], JSON.stringify(change))
    await late.retryFailedSave('task:a')
    assert.equal(sent, 1)
    late.dismissFailedSave('task:a')
  }
})

test('저장됐는지 모르면 첫 "확인하기"는 다시 읽기만 하고, 새 기록을 만들었을지 모르는 저장은 version이 같아도 저장하지 못했다고 하지 않는다', async () => {
  const lost = failure({ status: 504, timeout: true }), READ = '최신 내용을 불러왔어요. 열어서 확인해 주세요.', PARTLY = '할 일은 저장했지만 체크리스트는 확인이 필요해요.'
  for (const [more, reason] of [[{}, 'failed'], [{ creates: true }, 'unknown'], [{ error: Object.assign(failure({ status: 504, timeout: true }), { progress: {}, partialMessage: PARTLY }) }, 'unknown']]) {
    let opened = 0, read = 0
    const store = Object.assign(storeOf('a'), { reload: async () => { read++ } })
    report('a', { store, error: lost, open: () => { opened++ }, ...more })
    await late.openFailedSave('task:a')
    assert.deepEqual([shown(), late.failedSaves[0].notes, read, opened, late.opening.value], [[['task:a', reason, reason === 'failed' ? 'retry' : 'open']], reason === 'failed' ? [] : more.error ? [PARTLY, READ] : [READ], 1, 0, ''])
    if (reason === 'unknown') { await late.openFailedSave('task:a'); assert.deepEqual([read, opened, late.opening.value], [1, 1, 'task:a']) }
    late.dismissFailedSave('task:a')
  }
  // 다시 저장한 것이 또 시간 초과면 다시 읽기부터 한다
  let read = 0
  report('a', { store: Object.assign(storeOf('a'), { reload: async () => { read++ } }), error: lost, retry: async () => { throw lost } })
  await late.openFailedSave('task:a')
  await late.retryFailedSave('task:a')
  await late.openFailedSave('task:a')
  assert.equal(read, 2)
})

test('알림에서 열려던 이동이 막히거나 밀려나거나 실패하면 열기로 한 표시를 지워, 나중에 스스로 연 화면에 옛 입력이 뜨지 않게 한다. 옮겼거나 이미 그 화면이면 남긴다', async () => {
  const wait = held(), blank = { render: () => null }
  const routes = [...['/', '/tasks/a', '/slow', '/other'].map((path) => ({ path, component: blank })), { path: '/broken', component: () => Promise.reject(new Error('화면을 못 받았다')) }]
  const router = createRouter({ history: createMemoryHistory(), routes })
  let stay = false
  router.beforeEach(async (to) => { if (to.path === '/slow') await wait.promise; return !stay })
  router.onError(() => {})
  await router.push('/')
  const press = (to) => { report('a', { open: () => router.push(to) }); return late.openFailedSave('task:a') }
  stay = true
  await press('/tasks/a')
  assert.deepEqual([router.currentRoute.value.path, late.opening.value, shown().length], ['/', '', 1], '떠나지 않기로 했다')
  stay = false
  await assert.rejects(press('/broken'))
  assert.deepEqual([late.opening.value, shown().length], ['', 1], '화면을 받지 못했다')
  // 두 번 누르면 앞의 이동만 밀려난다. 나중 것이 열 화면의 표시까지 지우지 않는다
  const first = press('/slow'), second = press('/tasks/a')
  await Promise.all([first, second])
  assert.deepEqual([router.currentRoute.value.path, late.opening.value], ['/tasks/a', 'task:a'])
  await press('/tasks/a')
  assert.equal(late.opening.value, 'task:a', '이미 그 화면이면 그 화면이 보고 꺼내 간다')
  const pushed = press('/slow')
  await router.push('/other')
  await pushed
  assert.deepEqual([router.currentRoute.value.path, late.opening.value, shown().length], ['/other', '', 1], '다른 곳으로 먼저 갔다')
})

test('여러 실패가 함께 남고, 같은 기록의 새 실패만 자리를 지키며 바뀐다. 닫은 것만 사라진다', () => {
  report('a')
  report('b')
  report('a', { error: failure({ status: 409, kind: 'conflict' }) })
  assert.deepEqual(shown(), [['task:a', 'conflict', 'open'], ['task:b', 'failed', 'retry']])
  late.dismissFailedSave('task:a')
  assert.deepEqual(shown(), [['task:b', 'failed', 'retry']])
})

test('로그아웃하거나 계정이 바뀌면 지우고, 앞 계정의 늦은 실패도 넣지 않는다', async () => {
  for (const next of [null, 'u2']) {
    session.userId = 'u1'
    report('a')
    const wait = held()
    report('b', { retry: () => wait.promise })
    const retried = late.retryFailedSave('task:b')
    await late.openFailedSave('task:a')
    assert.equal(late.opening.value, 'task:a')
    session.userId = next
    assert.deepEqual([shown(), late.opening.value], [[], ''], String(next))
    report('c')
    wait.fail(failure())
    await retried
    assert.deepEqual(shown(), [], String(next))
  }
  session.userId = 'u1'
  report('d', { error: failure({ kind: 'stale' }) })
  assert.deepEqual(shown(), [])
  // 같은 계정으로 다시 로그인해도 로그아웃 전의 다시 저장이 되살아나지 않는다
  const wait = held()
  report('e', { retry: () => wait.promise })
  const retried = late.retryFailedSave('task:e')
  session.userId = null
  session.userId = 'u1'
  wait.fail(failure())
  await retried
  assert.deepEqual(shown(), [])
})

test('입력은 localStorage와 sessionStorage에 쓰지 않는다', async () => {
  const wrote = [], stores = [localStorage, sessionStorage], originals = stores.map((store) => store.setItem)
  stores.forEach((store) => { store.setItem = (...args) => wrote.push(args) })
  try {
    report('a')
    await late.openFailedSave('task:a')
    late.takeFailedSave('task:a')
  } finally { stores.forEach((store, i) => { store.setItem = originals[i] }) }
  assert.deepEqual(wrote, [])
})

/* ---------- 알림 ---------- */
const textOf = (el) => (el.text + el.kids.map(textOf).join('')).replace(/\s+/g, ' ').trim()
async function notice(t) {
  const body = {}, main = { focus() { document.activeElement = main } }
  Object.assign(globalThis, { document: { body, activeElement: body, getElementById: (id) => (id === 'main-content' ? main : null) }, Document: class {}, ShadowRoot: class {} })
  const sfc = (await load('design-system/components/TbButton.vue')).default, source = read('design-system/components/TbButton.vue')
  const TbButton = { ...sfc, ssrRender: undefined, setup: (own, context) => ({ ...sfc.setup(own, context) }), render: compile(source.slice(source.indexOf('<template>') + 10, source.lastIndexOf('</template>'))), components: { AppIcon: () => null, RouterLink: () => null } }
  const view = await drawn('components/FailedSaves.vue', {}, { TbButton })
  t.after(() => { view.app.unmount(); for (const name of ['document', 'Document', 'ShadowRoot']) delete globalThis[name] })
  const root = () => view.app._instance.setupState.root
  const settle = async () => { await nextTick(); if (root()) Object.assign(root(), { querySelector: (tag) => view.find(tag)[0], contains: (el) => view.find('button').includes(el) }) }
  const button = (label, nth = 0) => view.find('button').filter((el) => textOf(el) === label)[nth]
  return { ...view, main, settle, button, press: async (label, nth) => { const el = button(label, nth); el.focus(); await el.on.click({ preventDefault() {} }); for (let i = 0; i < 5; i++) await settle() },
    alerts: () => view.find('p').filter((el) => el.role === 'alert').map(textOf), labels: () => view.find('button').map(textOf) }
}

test('알림은 DEC-177의 문구와 단추로 어느 기록인지 알리고, 포커스를 가져가지 않으며, 단추마다 그 문구가 이어져 있다', async (t) => {
  const { settle, alerts, labels, find } = await notice(t)
  assert.deepEqual([alerts(), labels()], [[], []])
  report('a')
  report('b', { error: failure({ status: 409, kind: 'conflict' }) })
  report('c', { error: failure({ status: 504, timeout: true }) })
  report('d', { error: failure({ status: 404, kind: 'notFound' }) })
  report('e', { error: { kind: 'changed' } })
  await settle()
  assert.deepEqual(alerts(), [
    '‘할 일 a’을(를) 저장하지 못했어요.',
    '‘할 일 b’을(를) 다른 기기에서 먼저 고쳤어요.',
    '‘할 일 c’이(가) 저장됐는지 알 수 없어요.',
    '‘할 일 d’을(를) 저장하지 못했어요. 다른 곳에서 삭제되어 저장하지 못했어요.',
    '‘할 일 e’을(를) 저장하지 못했어요. 그 뒤에 이 기록이 바뀌었어요.',
  ])
  assert.deepEqual(labels(), ['다시 저장', '닫기', '비교하기', '닫기', '확인하기', '닫기', '닫기', '비교하기', '닫기'])
  assert.equal(document.activeElement, document.body)
  const ids = find('p').map((el) => el.id)
  assert.equal(new Set(ids).size, 5)
  assert.deepEqual(find('button').map((el) => el['aria-describedby']), [ids[0], ids[0], ids[1], ids[1], ids[2], ids[2], ids[3], ids[4], ids[4]])
  const [typed, ...more] = find('textarea')
  assert.deepEqual([typed.value, 'readonly' in typed, typed['aria-label'], more.length], ['적은 제목 d\n적은 내용', true, '내 입력', 0])
  for (const text of ['‘{name}’을(를) 저장하지 못했어요.', '‘{name}’을(를) 다른 기기에서 먼저 고쳤어요.', '‘{name}’이(가) 저장됐는지 알 수 없어요.', '다시 저장', '그 뒤에 이 기록이 바뀌었어요.', '최신 내용을 불러왔어요. 열어서 확인해 주세요.']) assert.doesNotMatch(translate(text, 'en', { name: '' }), /[가-힣]/)
})

test('누른 단추가 알림과 함께 사라지면 포커스가 남은 알림으로, 없으면 본문으로 간다. 보내는 동안은 두 단추를 막고 포커스는 그대로다', async (t) => {
  const { settle, press, button, main, labels } = await notice(t), wait = held()
  report('a')
  report('b', { retry: () => wait.promise })
  await settle()
  await press('닫기')
  assert.deepEqual([labels(), textOf(document.activeElement)], [['다시 저장', '닫기'], '다시 저장'])
  const pressed = press('다시 저장')
  await settle()
  assert.deepEqual([button('저장하는 중')?.['aria-busy'], button('닫기').disabled, textOf(document.activeElement)], ['true', true, '저장하는 중'])
  wait.ok()
  await pressed
  await settle()
  assert.deepEqual([labels(), document.activeElement === main], [[], true])
})

test('알림에서 연 화면이 입력을 늦게 꺼내 가도 포커스가 풀리지 않는다. 알림 밖에 있던 포커스는 옮기지 않고, 다시 저장이 404로 끝나 단추가 바뀌면 남은 단추로 간다', async (t) => {
  const { settle, press, main, button, labels } = await notice(t), other = {}
  report('a', { error: failure({ status: 409, kind: 'conflict' }) })
  await settle()
  await press('비교하기')
  assert.equal(textOf(document.activeElement), '비교하기', '화면이 최신 내용을 읽는 동안은 그대로다')
  late.takeFailedSave('task:a')
  assert.equal(document.activeElement, button('비교하기'))
  await settle()
  assert.equal(document.activeElement, main)
  report('b')
  await settle()
  document.activeElement = other
  late.dismissFailedSave('task:b')
  await settle()
  assert.equal(document.activeElement, other)
  report('c', { retry: async () => { throw failure({ status: 404, kind: 'notFound' }) } })
  await settle()
  await press('다시 저장')
  assert.deepEqual([labels(), textOf(document.activeElement)], [['닫기'], '닫기'])
})

test('App.vue의 안내 자리에서 화면보다 위에 그린다', () => {
  const app = read('App.vue')
  assert.match(app, /^import FailedSaves from '\.\/components\/FailedSaves\.vue'$/m)
  assert.equal(app.split('<FailedSaves />').length, 2)
  assert.ok(app.indexOf('<main id="main-content"') < app.indexOf('<FailedSaves />') && app.indexOf('<FailedSaves />') < app.lastIndexOf('<router-view />'))
})
