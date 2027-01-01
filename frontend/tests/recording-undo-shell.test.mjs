// 셸과 화면에 이은 되돌리기 알림: 묻는 때, 낭독 한 번, 결과 안내, 포커스를 검사한다(DEC-313).
import test, { before, after, afterEach, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startSsr, stopSsr, load, render, mount } from './helpers/ssr.mjs'
import { fakeServer, settle } from './helpers/recording-server.mjs'

const read = (path) => readFileSync(new URL('../src/' + path, import.meta.url), 'utf8')
const fetched = globalThis.fetch, navigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
const online = (onLine) => Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { onLine } })
const running = (more = {}) => ({ id: 'k1', title: '기획 회의', state: 'RUNNING', startedAt: new Date(Date.now() - 42 * 60000).toISOString(), version: 1, ...more })
const keyR = () => ({ key: 'r', code: 'KeyR', target: { tagName: 'BODY' }, repeat: false, defaultPrevented: false, preventDefault() {} })
let vue, session, useRecording, confirmState, overlays, server, scope, r, vm, page

before(async () => {
  await startSsr()
  vue = await import('vue')
  ;({ session } = await load('features/auth/session.js'))
  ;({ useRecording } = await load('features/recording/useRecording.js'))
  ;({ confirmState } = await load('design-system/components/tbConfirm.js'))
  overlays = await load('composables/useOverlayFocus.js')
})
after(stopSsr)
beforeEach(() => {
  const items = new Map()
  globalThis.localStorage = { getItem: (key) => items.get(key) ?? null, setItem: (key, value) => items.set(key, value), removeItem: (key) => items.delete(key) }
  server = fakeServer(session)
})
afterEach(async () => {
  confirmState.resolve?.(false)
  scope?.stop(); scope = null; delete globalThis.document
  session.userId = undefined; await vue.nextTick()
  globalThis.fetch = fetched; Object.defineProperty(globalThis, 'navigator', navigator)
})
/** 포커스가 옮겨 간 자리를 이름으로 남기는 문서 */
function fakePage(pointer = 'keyboard') {
  const moved = [], body = {}
  const doc = {
    body, activeElement: body, documentElement: { dataset: { pointer } },
    getElementById: (id) => ({ focus: () => { moved.push(id); doc.activeElement = { id } } }),
    querySelectorAll: () => [{ getClientRects: () => [], focus: () => moved.push('hidden') }, { getClientRects: () => [1], focus: () => { moved.push('stop'); doc.activeElement = { id: 'stop' } } }],
  }
  return Object.assign(doc, { moved })
}
async function open(path = 'App.vue', url = '/tasks', active = running(), pointer) {
  server.active.A = active
  session.userId = 'A'; await vue.nextTick()
  scope = vue.effectScope(); r = scope.run(() => useRecording()); await settle()
  ;({ vm } = await mount(path, {}, url))
  page = globalThis.document = fakePage(pointer)
  if (path === 'App.vue') vm.undoToast = { focusAction: () => { page.moved.push('undo'); page.activeElement = { id: 'undo' }; return true } }
}

test('R stops without asking when online', async () => {
  await open()
  vm.onShortcut(keyR()); await settle()
  assert.equal(confirmState.open, false); assert.deepEqual(server.finished, ['k1']); assert.equal(r.undoable.value.record.id, 'k1')
})

test('R and every stop button ask first when offline', async () => {
  for (const stop of [() => vm.onShortcut(keyR()), () => { vm.stopRecording() }]) {
    await open()
    online(false)
    vm.recordingNotice = { owner: 'A', announce: '', error: '앞 오류' }
    stop(); await settle()
    assert.equal(confirmState.open, true); assert.equal(confirmState.opts.title, '기록을 멈출까요?'); assert.equal(confirmState.opts.confirmLabel, '기록 종료')
    confirmState.resolve(false); await settle()
    assert.deepEqual(server.finished, []); assert.equal(r.active.value.id, 'k1'); assert.equal(vm.recordingStopError, '앞 오류', '취소하면 아무것도 바뀌지 않는다')
    stop(); await settle(); confirmState.resolve(true); await settle()
    assert.deepEqual(server.finished, ['k1'])
    scope.stop(); session.userId = undefined; await vue.nextTick(); delete globalThis.document; server = fakeServer(session)
  }
  const app = read('App.vue')
  assert.equal((app.match(/@stop(-recording)?="stopRecording"/g) || []).length, 3, '막대·칩·채팅 칩이 같은 길을 쓴다')
})

test('a record that changed while asking is not stopped', async () => {
  await open()
  online(false)
  const stopping = vm.stopRecording(); await settle()
  r.active.value = running({ id: 'other' })
  confirmState.resolve(true); await stopping
  assert.deepEqual(server.finished, [])
})

test('resending a kept finish never asks', async () => {
  await open()
  online(false)
  server.fail.finish = 'network'
  const first = vm.stopRecording(); await settle(); confirmState.resolve(true); await first
  assert.equal(r.pending.value.kind, 'finish'); assert.ok(vm.recordingStopError)
  server.fail = {}
  await vm.stopRecording()
  assert.equal(confirmState.open, false); assert.deepEqual(server.finished, ['k1'])
})

test('the finish announcement is empty while the toast shows, and speaks when it does not', async () => {
  await open()
  await vm.stopRecording()
  assert.equal(vm.recordingAnnounce, ''); assert.match(vm.undoText, /^기획 회의 42분을\(를\) 저장했어요\.$/)
  scope.stop(); session.userId = undefined; await vue.nextTick(); delete globalThis.document
  await open('App.vue', '/tasks', running({ mode: 'countdown', targetMinutes: 42 }))
  await vm.stopRecording()
  assert.equal(vm.undoText, ''); assert.match(vm.recordingAnnounce, /기획 회의 42분을\(를\) 실제 기록으로 저장했어요/)
})

test('onUndoSettled announces the resumed record', async () => {
  await open()
  await vm.stopRecording()
  await r.reopen(); page.activeElement = page.body; page.moved.length = 0
  vm.onUndoSettled(r.undoResult.value)
  assert.equal(vm.recordingAnnounce, '기획 회의 기록을 이어서 해요.'); assert.equal(vm.recordingStopError, '')
  assert.deepEqual(page.moved, ['stop'], '보이는 정지 단추로 간다')
  // 결과를 늦게 안 사이 다른 곳에서 입력 중이면 포커스를 빼앗지 않는다
  page.activeElement = { id: 'input' }; page.moved.length = 0
  vm.onUndoSettled(r.undoResult.value); assert.deepEqual(page.moved, [])
})

test('onUndoSettled puts a failure in the existing error strip', async () => {
  await open()
  await vm.stopRecording()
  server.fail.reopen = { status: 409, message: '이 뒤에 끝낸 기록이 있어 되돌리지 않았어요.' }
  await r.reopen(); vm.onUndoSettled(r.undoResult.value)
  assert.equal(vm.recordingStopError, '이 뒤에 끝낸 기록이 있어 되돌리지 않았어요.'); assert.equal(vm.recordingAnnounce, ''); assert.equal(vm.undoText, '')
  vm.onUndoSettled(null)
  assert.equal(vm.recordingStopError, '이 뒤에 끝낸 기록이 있어 되돌리지 않았어요.')
})

test('the toast says it is checking while the answer is unknown', async () => {
  await open()
  await vm.stopRecording()
  server.fail = { reopen: 'network', read: 'network' }
  await r.reopen()
  assert.equal(vm.undoText, '되돌렸는지 확인하는 중이에요.')
})

// 서버 렌더에서는 감시자가 돌지 않아 알림이 뜬 순간을 시험이 부른다
const shown = (old = null) => vm.onUndoShown(r.undoable.value, old)
test('focus goes to undo after R, not over an open overlay', async () => {
  for (const [blocked, expected] of [[false, ['undo']], [true, []]]) {
    await open('App.vue', '/tasks', running(), 'mouse')
    page.activeElement = { id: 'link' }
    const close = blocked ? overlays.registerOverlay(() => {}) : null
    const stop = vue.watch(r.undoable, (value) => { if (value) shown() }, { flush: 'sync' })
    await vm.stopRecording({ byKey: true }); stop(); close?.()
    assert.deepEqual(page.moved, expected)
    page.activeElement = { id: 'link' }; page.moved.length = 0
    shown({ ...r.undoable.value }); assert.deepEqual(page.moved, [], '같은 알림이 바뀐 것에는 옮기지 않는다')
    shown(); assert.deepEqual(page.moved, [], 'R 표시는 그 종료에만 쓴다')
    scope.stop(); session.userId = undefined; await vue.nextTick(); delete globalThis.document
  }
})

test('focus goes to undo after a keyboard press, to main after a mouse press', async () => {
  for (const [pointer, expected] of [['keyboard', ['undo']], ['mouse', ['main-content']]]) {
    await open('App.vue', '/tasks', running(), pointer)
    const stop = vue.watch(r.undoable, (value) => { if (value) shown() }, { flush: 'sync' })
    await vm.stopRecording(); stop()
    assert.deepEqual(page.moved, expected, pointer)
    scope.stop(); session.userId = undefined; await vue.nextTick(); delete globalThis.document
  }
})

test('leaveUndo moves to main only when nothing else took the focus', async () => {
  await open()
  await vm.leaveUndo(); assert.deepEqual(page.moved, ['main-content'])
  page.activeElement = { id: 'stop' }; page.moved.length = 0
  await vm.leaveUndo(); assert.deepEqual(page.moved, [])
})

test('another account never sees the previous toast text', async () => {
  await open()
  await vm.stopRecording(); assert.match(vm.undoText, /기획 회의/)
  session.userId = 'B'; await vue.nextTick()
  assert.equal(vm.undoText, ''); assert.equal(vm.recordingAnnounce, '')
})

test('home keeps focus on undo after its own stop button', async () => {
  for (const [inside, count] of [[true, 0], [false, 1]]) {
    await open('views/home/HomeView.vue', '/')
    let focused = 0
    vm.recordButton = { $el: { focus: () => { focused += 1 } } }
    page.activeElement = { closest: (selector) => (inside && selector === '.tb-toast' ? {} : null) }
    await vm.stopRecord()
    assert.deepEqual(server.finished, ['k1']); assert.equal(focused, count)
    scope.stop(); session.userId = undefined; await vue.nextTick(); delete globalThis.document; server = fakeServer(session)
  }
})

test('saved line drops role while the toast shows', async () => {
  for (const [path, url, line] of [['views/planner/PlannerDailyView.vue', '/planner/daily', /<p class="input-field-help" data-state="success"([^>]*)>저장했어요\./], ['views/focus/FocusView.vue', '/focus', /<p([^>]*)>기획 회의 42분을\(를\) 실제 기록으로 저장했어요/]]) {
    await open(path, url)
    delete globalThis.document
    await r.finish()
    assert.doesNotMatch((await render(path, {}, url)).match(line)[1], /role/, path)
    r.dismissUndo()
    assert.match((await render(path, {}, url)).match(line)[1], /role="status"/, path)
    scope.stop(); session.userId = undefined; await vue.nextTick(); server = fakeServer(session)
  }
})

test('focus view asks first when offline, never at the goal', async () => {
  await open('views/focus/FocusView.vue', '/focus')
  online(false)
  const no = vm.onFinish(); await settle(); assert.equal(confirmState.open, true)
  confirmState.resolve(false); await no; assert.deepEqual(server.finished, [])
  const changed = vm.onFinish(); await settle(); r.active.value = running({ id: 'other' })
  confirmState.resolve(true); await changed; assert.deepEqual(server.finished, [], '묻는 사이 바뀐 기록은 끝내지 않는다')
  r.active.value = running()
  const yes = vm.onFinish(); await settle(); confirmState.resolve(true); await yes; await settle()
  assert.deepEqual(server.finished, ['k1'])
  const source = read('views/focus/FocusView.vue')
  assert.match(source, /@click="onFinish\(\)"/); assert.match(source, /autoFinished = active\.value\.id\n\s*finish\(end\)/)
})

test('App renders one toast for every screen', async () => {
  for (const url of ['/', '/tasks', '/chat', '/planner/daily']) assert.equal(((await render('App.vue', {}, url)).match(/class="tb-toast"/g) || []).length, 1, url)
  const app = read('App.vue')
  assert.match(app, /watch\(undoable, onUndoShown, \{ flush: 'post' \}\)/); assert.match(app, /watch\(undoResult, onUndoSettled, \{ flush: 'post' \}\)/)
  const toast = app.match(/<TbToast[^>]*>/)[0]
  for (const part of [':duration="5000"', ':until="undoable?.until"', '@action="reopenRecording"', '@close="dismissUndo"', '@lost-focus="leaveUndo"']) assert.ok(toast.includes(part), part)
})

test('every server reason has an English text', async () => {
  const { EN } = await load('features/i18n/dictionary.mjs')
  for (const text of ['되돌릴 수 있는 시간이 지났어요.', '이 뒤에 끝낸 기록이 있어 되돌리지 않았어요.', '다른 기록이 진행 중이라 되돌리지 않았어요.', '다른 항목에 넣은 기록이라 되돌리지 않았어요.', '끝낸 기록만 되돌릴 수 있습니다.', '기록이 다른 곳에서 바뀌었습니다. 기록 상태를 다시 확인해주세요.']) assert.ok(EN[text], text)
})
