// 옮긴 뒤 실패한 저장·삭제의 알림(DEC-177): 남겨 둔 입력을 한 번만 다시 보내고, 계정이 바뀌면 지우고, 단추·포커스·읽어 주는 문구가 맞는지 검사한다.
import test, { after, before, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compile, computed, nextTick, reactive } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { drawn, load, startSsr, stopSsr } from './helpers/ssr.mjs'
import { translate } from '../src/features/i18n/translate.mjs'

const read = (file) => readFileSync(new URL('../src/' + file, import.meta.url), 'utf8')
let late, session, confirmState
before(async () => {
  await startSsr()
  ;({ session } = await load('features/auth/session.js'))
  late = await load('features/records/failedSaves.mjs')
  ;({ confirmState } = await load('design-system/components/tbConfirm.js'))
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
    [failure({ status: 400, kind: 'invalid' }), 'failed', 'open', ['안내']],
    [failure({ status: 404, kind: 'notFound' }), 'failed', '', ['다른 곳에서 삭제되어 저장하지 못했어요.']],
    [failure({ partialMessage: '일부만 저장했어요.' }), 'failed', 'retry', ['일부만 저장했어요.']],
  ]
  for (const [error, reason, action, notes] of cases) {
    report('a', { error })
    assert.deepEqual([shown(), late.failedSaves[0].notes], [[['task:a', reason, action]], notes], JSON.stringify(error))
  }
  // 같은 키로 다시 보내는 저장은 결과를 몰라도 다시 저장하면 된다. 충돌은 비교하게 한다
  for (const [error, reason, action] of [[failure({ status: 504, timeout: true }), 'unknown', 'retry'], [failure({ status: 409, kind: 'conflict' }), 'conflict', 'open']]) {
    report('a', { error, again: true })
    assert.deepEqual(shown(), [['task:a', reason, action]])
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

test('같은 키로 다시 보내는 저장은 그 기록의 version이 올라도 "다시 저장"이 남고, 처음 요청을 다시 보낸다', async () => {
  const store = storeOf('a')
  let sent = 0
  report('a', { store, again: true, error: failure({ status: 502 }), retry: () => { sent++ } })
  Object.assign(store.state.items[0], { version: 2 })
  await nextTick()
  assert.deepEqual(shown(), [['task:a', 'failed', 'retry']])
  await late.retryFailedSave('task:a')
  assert.deepEqual([sent, shown()], [1, []])
})

test('저장됐는지 모르면 첫 "확인하기"는 다시 읽기만 한다. version이 같으면 저장하지 못한 것이고, 체크리스트는 열어서 확인한다', async () => {
  const lost = failure({ status: 504, timeout: true }), READ = '최신 내용을 불러왔어요. 열어서 확인해 주세요.', PARTLY = '할 일은 저장했지만 체크리스트는 확인이 필요해요.'
  for (const [more, reason] of [[{}, 'failed'], [{ error: Object.assign(failure({ status: 504, timeout: true }), { progress: {}, partialMessage: PARTLY }) }, 'unknown']]) {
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

/* ---------- 옮긴 뒤 실패한 삭제의 알림(IMP-076 (12)) ---------- */
/** id 기록의 삭제 실패를 알린다. store.remove는 보낸 기록을 removed에 남긴다. */
const removable = (...ids) => {
  const store = storeOf(...ids)
  store.removed = []
  store.remove = async (row) => { store.removed.push(row) }
  return store
}
const reportRemove = (id, more = {}) => late.reportFailedDelete({ key: 'task:' + id, name: '할 일 ' + id, owner: 'u1', error: failure(), base: { id, version: 1 }, store: removable(id), open: () => {}, ...more })
const timeout = (more = {}) => failure({ status: 504, timeout: true, ...more })
const flush = async () => { for (let i = 0; i < 10; i++) await new Promise(setImmediate) }

test('삭제가 실패한 까닭마다 할 일이 다르다. 이미 지워진 것(404)과 앞 계정의 것은 알리지 않는다', async () => {
  const cases = [
    [failure(), [['remove:task:a', 'failed', 'retry']], []],
    [failure({ status: undefined, kind: 'network' }), [['remove:task:a', 'failed', 'retry']], []],
    [failure({ status: 409, kind: 'unread' }), [['remove:task:a', 'conflict', 'open']], []],
    [failure({ status: 409, kind: 'conflict' }), [['remove:task:a', 'conflict', 'open']], []],
    [failure({ status: 400, kind: 'invalid' }), [['remove:task:a', 'failed', 'open']], ['안내']],
    // 바뀐 것이 없는 것이 확실한 시간 초과는 다시 읽지 않고 알린다
    [timeout({ notApplied: true }), [['remove:task:a', 'failed', 'retry']], []],
    [failure({ status: 404, kind: 'notFound' }), [], []],
    [failure({ kind: 'stale' }), [], []],
  ]
  for (const [error, expected, notes] of cases) {
    await reportRemove('a', { error })
    assert.deepEqual([shown(), late.failedSaves[0]?.notes ?? []], [expected, notes], JSON.stringify(error))
    late.dismissFailedSave('remove:task:a')
  }
  await reportRemove('a', { owner: 'u2' })
  await reportRemove('a')
  await reportRemove('a', { error: failure({ status: 404, kind: 'notFound' }) })
  assert.deepEqual(shown(), [], '뒤에 온 404는 앞 알림도 거둔다')
})

test('같은 기록의 저장 실패 알림이 있으면 둘 다 남아 적던 내용을 잃지 않는다. 계정이 바뀌면 함께 비운다', async () => {
  const store = removable('a')
  report('a', { store })
  await reportRemove('a', { store, warning: '함께 사라져요.' })
  assert.deepEqual(shown(), [['task:a', 'failed', 'retry'], ['remove:task:a', 'failed', 'retry']])
  const retried = late.retryFailedSave('remove:task:a')
  assert.deepEqual(confirmState.opts, { tone: 'destructive', title: '‘할 일 a’을(를) 삭제할까요?', description: '함께 사라져요. 계정에서 지워져 다른 기기에서도 사라지고 되돌릴 수 없어요.', confirmLabel: '삭제' }, '삭제는 확인 창을 거친다')
  confirmState.resolve(true)
  await retried
  assert.deepEqual([store.removed, shown()], [[{ id: 'a', version: 1 }], [['task:a', 'failed', 'retry']]])
  assert.equal(late.takeFailedSave('task:a').draft.title, '적은 제목 a')
  report('a')
  await reportRemove('a')
  session.userId = 'u2'
  assert.deepEqual(shown(), [])
})

test('"다시 삭제"의 확인을 취소하거나 묻는 사이 계정이 바뀌면 보내지 않는다', async () => {
  const store = removable('a')
  await reportRemove('a', { store })
  let retried = late.retryFailedSave('remove:task:a')
  confirmState.resolve(false)
  await retried
  assert.deepEqual([store.removed, shown()], [[], [['remove:task:a', 'failed', 'retry']]])
  retried = late.retryFailedSave('remove:task:a')
  session.userId = 'u2'
  assert.equal(confirmState.open, false, '앞 계정의 기록 이름이 든 확인 창을 남기지 않는다')
  await retried
  assert.deepEqual([store.removed, shown()], [[], []])
})

test('시간 초과한 삭제는 다시 읽은 뒤에 알리고, 읽는 사이 계정이 바뀌면 알리지 않는다', async () => {
  const cases = [
    [(state) => { state.items = [] }, []],
    [() => {}, [['remove:task:a', 'failed', 'retry']]],
    [(state) => { state.items[0].version = 2 }, [['remove:task:a', 'changed', 'open']]],
    [(state) => { state.error = new Error('못 읽음') }, [['remove:task:a', 'unknown', 'open']]],
    [() => { session.userId = 'u2' }, []],
  ]
  for (const [apply, expected] of cases) {
    session.userId = 'u1'
    const store = removable('a'), wait = held()
    store.reload = async () => { await wait.promise; apply(store.state) }
    const reported = reportRemove('a', { store, error: timeout() })
    await nextTick()
    assert.deepEqual(shown(), [], '읽기 전에는 실패했다고 하지 않는다')
    wait.ok()
    await reported
    assert.deepEqual(shown(), expected, apply.toString())
    late.dismissFailedSave('remove:task:a')
  }
})

test('삭제 알림의 기록이 그 뒤에 바뀌면 열어 확인하게 하고, 목록에서 없어지면 이미 지워진 것이라 알림을 거둔다', async () => {
  const store = removable('a')
  await reportRemove('a', { store })
  store.state.items[0].version = 2
  await flush()
  assert.deepEqual([shown(), late.failedSaves[0].notes], [[['remove:task:a', 'changed', 'open']], ['그 뒤에 이 기록이 바뀌었어요.']])
  store.state.items = []
  await flush()
  assert.deepEqual(shown(), [])
})

test('삭제 알림의 "확인하기"는 화면을 열 뿐 지우지 않고, 이동이 막히면 열기로 한 표시를 지운다', async () => {
  const store = removable('a')
  let opened = 0
  await reportRemove('a', { store, error: failure({ status: 409, kind: 'conflict' }), open: () => { opened++ } })
  await late.openFailedSave('remove:task:a')
  assert.deepEqual([opened, store.removed, late.opening.value], [1, [], 'remove:task:a'])
  late.dismissFailedSave('remove:task:a')
  const blank = { render: () => null }, router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/', component: blank }, { path: '/tasks/a', component: blank }] })
  router.beforeEach((to) => to.path === '/')
  await router.push('/')
  await reportRemove('a', { error: failure({ status: 409, kind: 'conflict' }), open: () => router.push('/tasks/a') })
  await late.openFailedSave('remove:task:a')
  assert.deepEqual([late.opening.value, shown()], ['', [['remove:task:a', 'conflict', 'open']]])
})

test('삭제 알림은 저장 실패와 구별되는 문구와 "다시 삭제"·"확인하기"를 보인다', async (t) => {
  const { settle, alerts, labels } = await notice(t)
  await reportRemove('a')
  await reportRemove('b', { error: failure({ status: 409, kind: 'conflict' }) })
  const store = removable('c')
  store.reload = async () => { store.state.error = new Error('못 읽음') }
  await reportRemove('c', { store, error: timeout() })
  await settle()
  assert.deepEqual(alerts(), ['‘할 일 a’을(를) 삭제하지 못했어요.', '‘할 일 b’을(를) 다른 기기에서 먼저 고쳐서 삭제하지 않았어요.', '‘할 일 c’이(가) 삭제됐는지 알 수 없어요.'])
  assert.deepEqual(labels(), ['다시 삭제', '닫기', '확인하기', '닫기', '확인하기', '닫기'])
  for (const text of ['‘{name}’을(를) 삭제할까요?', '‘{name}’을(를) 삭제하지 못했어요.', '‘{name}’을(를) 다른 기기에서 먼저 고쳐서 삭제하지 않았어요.', '‘{name}’이(가) 삭제됐는지 알 수 없어요.', '다시 삭제', '삭제하는 중']) assert.doesNotMatch(translate(text, 'en', { name: '' }), /[가-힣]/)
})
