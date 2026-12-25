// 데스크톱 저장 창에서 고른 결과가 화면까지 오는지 검사한다: main.cjs의 will-download → preload의 다리 → saveBlob → 부르는 화면(데스크톱 설계 3-4).
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { bridge, child, download, launch } from './helpers/electron.mjs'
import { startSsr, stopSsr, load, mount, render } from './helpers/ssr.mjs'

const FAILED = '파일을 저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.'
const CANCELLED = '저장하지 않았어요.'
const URL_A = 'blob:timebar://app/a', URL_B = 'blob:timebar://app/b'
const app = launch()
const [main] = app.windows
const admin = child(main, 'timebar://app/admin')

/* ---------------- 주 프로세스와 preload ---------------- */

test('내려받기 처리기는 앱에 한 번만 걸고, 결과는 내려받은 창에만 간다', () => {
  const again = launch()
  again.windows[0].destroyed = true
  again.events['second-instance']()
  again.events.activate()
  assert.deepEqual([again.windows.length, again.downloads.length], [2, 1])

  download(app, admin, URL_A).emit('done', {}, 'cancelled')
  assert.deepEqual([admin.sent, main.sent], [[['timeflow:download', URL_A, 'cancelled']], []])
})

test('결과가 오기 전에 창이 닫혔으면 보내지 않는다', () => {
  const closed = launch()
  const item = download(closed, closed.windows[0], URL_A)
  closed.windows[0].destroyed = true
  item.emit('done', {}, 'completed')
  assert.deepEqual(closed.windows[0].sent, [])
})

// 이어받을 수 있는 중단에는 done이 오지 않는다(electron.d.ts의 DownloadItem). 그대로 두면 단추가 계속 기다린다
test('이어받을 수 있는 중단은 실패로 알리고 내려받기를 끊는다', async () => {
  const stuck = launch()
  const [window] = stuck.windows
  const result = bridge(window).downloadResult(URL_A)
  const item = download(stuck, window, URL_A)
  item.emit('updated', {}, 'progressing')
  assert.deepEqual([window.sent, item.cancels], [[], 0])
  item.emit('updated', {}, 'interrupted')
  assert.deepEqual([await result, item.cancels], ['interrupted', 1])
})

test('preload는 그 주소의 결과만 받고, 받은 뒤에는 더 듣지 않는다', async () => {
  const fresh = launch()
  const [window] = fresh.windows
  const api = bridge(window)
  const first = api.downloadResult(URL_A), second = api.downloadResult(URL_B)
  download(fresh, window, URL_B).emit('done', {}, 'completed')
  assert.equal(await second, 'completed')
  download(fresh, window, URL_A).emit('done', {}, 'cancelled')
  assert.equal(await first, 'cancelled')
  assert.equal(window.incoming.listenerCount('timeflow:download'), 0)
})

/* ---------------- 부르는 화면까지 ---------------- */

// 누른 링크가 window의 내려받기를 시작한다. 결과는 시험이 answer로 낸다
let current = main, item, count = 0
const link = { click: () => { item = download(app, current, link.href) }, remove() {} }
const answer = (state) => item.emit('done', {}, state)
const kept = [globalThis.document, URL.createObjectURL, URL.revokeObjectURL]

before(async () => {
  await startSsr()
  globalThis.document = { createElement: () => link, body: { appendChild() {} } }
  URL.createObjectURL = () => 'blob:timebar://app/' + ++count
  URL.revokeObjectURL = () => {}
})
after(async () => {
  await stopSsr()
  ;[globalThis.document, URL.createObjectURL, URL.revokeObjectURL] = kept
  delete globalThis.timeflowDesktop
})
/** window의 다리를 지금 화면의 것으로 둔다 */
const on = (window) => { current = window; globalThis.timeflowDesktop = bridge(window) }

test('업무 히스토리: 저장 창을 취소하거나 저장에 실패하면 기록을 남기지 않고 쓰던 내용을 그대로 둔다', async () => {
  const { vm } = await mount('views/work/WorkHistoryView.vue')
  const { workPrivacy } = await load('store/workPrivacy.js')
  on(main)
  vm.openCreate()
  Object.assign(vm.draft, { title: '인수인계', to: '서연' })
  const before = [vm.docs.length, workPrivacy.accessLog.length]
  const state = () => [vm.docs.length, workPrivacy.accessLog.length, vm.showCreate, vm.draft.title]

  for (const [result, said] of [['cancelled', CANCELLED], ['interrupted', FAILED]]) {
    const done = vm.download('word')
    assert.deepEqual([state(), vm.exporting], [[...before, true, '인수인계'], 'word'], '결과를 기다리는 동안')
    answer(result)
    await done
    assert.deepEqual([state(), vm.notice, vm.sent, vm.exporting], [[...before, true, '인수인계'], said, '', ''], result)
  }

  const done = vm.download('word')
  answer('completed')
  await done
  assert.deepEqual([state().slice(0, 3), vm.sent], [[before[0] + 1, before[1] + 1, false], ''])
})

test('경력 문서: 저장 창을 취소하거나 저장에 실패하면 열람 기록을 남기지 않고 성공 색을 쓰지 않는다', async () => {
  const { vm } = await mount('views/work/CareerDocsView.vue')
  const { workPrivacy } = await load('store/workPrivacy.js')
  on(main)
  const before = workPrivacy.accessLog.length
  for (const [result, said, logged, tone] of [['cancelled', CANCELLED, 0, 'warn'], ['interrupted', FAILED, 0, 'warn'], ['completed', '내보냈어요. 열람 기록에 남았습니다.', 1, 'ok']]) {
    const done = vm.exportDoc('word')
    answer(result)
    await done
    assert.deepEqual([workPrivacy.accessLog.length, vm.exportNotice, vm.exportTone], [before + logged, said, tone], result)
  }
})

test('관리자 창의 감사 로그 CSV도 그 창에서 고른 결과를 알린다', async () => {
  const { vm } = await mount('views/admin/AdminAuditView.vue')
  on(admin)
  for (const [result, said] of [['cancelled', CANCELLED], ['interrupted', FAILED], ['completed', '']]) {
    const done = vm.exportCsv()
    assert.equal(vm.saving, true)
    answer(result)
    await done
    assert.deepEqual([vm.notice, vm.saving], [said, false], result)
  }
})

test('녹화본: 저장에 실패하면 두 집중 화면에 알리고, 다시 누르면 앞 안내를 지운다', async () => {
  const { mediaState, saveRecording } = await load('store/mediaShare.js')
  on(main)
  Object.assign(mediaState, { lastRecording: new Blob(['x']), lastRecordingName: 'a.webm', error: '' })
  let done = saveRecording()
  answer('interrupted')
  await done
  assert.equal(mediaState.error, FAILED)
  // 화면을 그릴 때는 가짜 document를 치운다(SSR에는 document가 없다)
  const { document } = globalThis
  delete globalThis.document
  try {
    for (const view of ['views/focus/FocusView.vue', 'views/focus/CoFocusView.vue']) assert.ok((await render(view)).includes(FAILED), view)
  } finally { globalThis.document = document }
  for (const result of ['cancelled', 'completed']) {
    mediaState.error = FAILED
    done = saveRecording()
    answer(result)
    await done
    assert.equal(mediaState.error, '', result)
  }
})
