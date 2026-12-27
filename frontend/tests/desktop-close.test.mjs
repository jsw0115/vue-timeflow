// 관리자 창이 열려 있으면 주 창을 닫거나 앱을 끝내기 전에 묻고, 어느 물음에서 취소해도 창이 남는지 검사한다(DEC-188, 데스크톱 설계 3-2).
import test from 'node:test'
import assert from 'node:assert/strict'
import { child, launch } from './helpers/electron.mjs'

const ASK = '관리자 창도 함께 닫혀요. 관리자 화면에 적던 내용은 사라져요.'
const OK = 0, CANCEL = 1
const settle = async () => { for (let i = 0; i < 5; i += 1) await new Promise(setImmediate) }
const open = async () => { const app = await launch(); const [main] = app.windows; return { app, main, admin: child(main, 'timebar://app/admin') } }
// 뜬 물음의 순서. admin은 관리자 창까지 닫는지, leave는 저장하지 못한 변경을 두고 나갈지다
const asked = (app) => app.boxes.map(({ box }) => (box.message === ASK ? 'admin' : 'leave'))
const alive = (...windows) => windows.map((window) => !window.destroyed)

// Option+닫기 단추(모두 닫기)는 한 차례에 모든 창에 닫기를 보낸다. 앞에 있는 창부터다
const closeAll = (...windows) => windows.filter(Boolean).forEach((window) => window.close())
/** 빨간 단추·Cmd+W는 main.close(), Cmd+Q는 app.pressQuit()이다 */
const WAYS = {
  '주 창 닫기': ({ main }) => main.close(), '앱 끝내기': ({ app }) => app.pressQuit(),
  'Option+닫기(주 창이 앞)': ({ main, admin }) => closeAll(main, admin), 'Option+닫기(관리자 창이 앞)': ({ main, admin }) => closeAll(admin, main),
}
const act = async (way, opened, ...answers) => {
  opened.app.answers.push(...answers)
  WAYS[way](opened)
  await settle()
}

test('관리자 창이 없으면 묻지 않는다. 인쇄 창과 이미 닫은 관리자 창은 세지 않는다', async () => {
  const without = {
    '창 하나': () => {},
    '인쇄 창': (main) => child(main, 'about:blank'),
    '닫은 관리자 창': async (main) => { child(main, 'timebar://app/admin').close(); await settle() },
  }
  for (const [name, prepare] of Object.entries(without)) for (const way of Object.keys(WAYS)) {
    const app = await launch()
    const [main] = app.windows
    await prepare(main)
    await act(way, { app, main })
    assert.deepEqual([asked(app), app.all.filter((window) => !window.destroyed).length, app.exited], [[], 0, way === '앱 끝내기'], `${name}, ${way}`)
  }
})

test('관리자 창만 닫을 때는 묻지 않는다', async () => {
  const { app, main, admin } = await open()
  admin.close()
  await settle()
  assert.deepEqual([asked(app), alive(main, admin)], [[], [true, false]])
})

test('관리자 창만 닫을 때 저장하지 못한 변경은 따로 묻는다. Option+닫기를 취소한 뒤에도 같다', async () => {
  for (const before of ['주 창 닫기', 'Option+닫기(관리자 창이 앞)']) {
    const opened = await open()
    const { app, main, admin } = opened
    await act(before, opened, CANCEL)
    admin.dirty = true
    app.answers.push(CANCEL)
    admin.close()
    await settle()
    assert.deepEqual([asked(app), alive(main, admin)], [['admin', 'leave'], [true, true]], before)
    app.answers.push(OK)
    admin.close()
    await settle()
    assert.deepEqual([asked(app), alive(main, admin)], [['admin', 'leave', 'leave'], [true, false]], before)
  }
})

test('관리자 창이 있으면 주 창에 묻는다. 기본과 Esc는 취소이고, 취소하면 둘 다 남아 다음에 다시 묻는다', async () => {
  for (const way of Object.keys(WAYS)) {
    const opened = await open()
    const { app, main, admin } = opened
    await act(way, opened, CANCEL)
    assert.deepEqual([asked(app), alive(main, admin), app.exited], [['admin'], [true, true], false], way)
    const [{ window, box }] = app.boxes
    assert.equal(window, main)
    assert.deepEqual([box.type, box.buttons, box.defaultId, box.cancelId], ['warning', ['닫기', '취소'], 1, 1])
    await act(way, opened, CANCEL)
    assert.deepEqual([asked(app), alive(main, admin), app.exited], [['admin', 'admin'], [true, true], false], way)
  }
})

test('확인하면 한 번만 묻고 둘 다 닫힌다. 끝내기였으면 앱이 끝나고, 주 창 닫기였으면 macOS 앱은 남는다', async () => {
  for (const way of Object.keys(WAYS)) {
    const opened = await open()
    const { app, main, admin } = opened
    await act(way, opened, OK)
    assert.deepEqual([asked(app), alive(main, admin), app.exited], [['admin'], [false, false], way === '앱 끝내기'], way)
  }
})

test('저장하지 못한 변경이 있으면 이어서 묻고, 거기서 취소해도 두 창이 남는다. 다음에는 두 물음이 한 번씩만 뜬다', async () => {
  for (const way of Object.keys(WAYS)) {
    const opened = await open()
    const { app, main, admin } = opened
    main.dirty = true
    await act(way, opened, OK, CANCEL)
    assert.deepEqual([asked(app), alive(main, admin), app.exited], [['admin', 'leave'], [true, true], false], way)
    await act(way, opened, OK, OK)
    assert.deepEqual([asked(app), alive(main, admin), app.exited], [['admin', 'leave', 'admin', 'leave'], [false, false], way === '앱 끝내기'], way)
  }
})

test('관리자 물음에서 취소하면 나가기는 묻지 않는다', async () => {
  for (const way of Object.keys(WAYS)) {
    const opened = await open()
    opened.main.dirty = true
    await act(way, opened, CANCEL)
    assert.deepEqual([asked(opened.app), alive(opened.main, opened.admin)], [['admin'], [true, true]], way)
  }
})

test('끝내기를 어느 물음에서든 취소한 뒤에 주 창만 닫으면 앱은 끝나지 않는다', async () => {
  for (const [dirty, answers] of [[false, [CANCEL]], [true, [OK, CANCEL]]]) {
    const opened = await open()
    const { app, main, admin } = opened
    main.dirty = dirty
    await act('앱 끝내기', opened, ...answers)
    main.dirty = false
    await act('주 창 닫기', opened, OK)
    assert.deepEqual([alive(main, admin), app.exited], [[false, false], false], answers.join())
    // 그 뒤의 Cmd+Q는 보통처럼 끝난다
    app.pressQuit()
    assert.equal(app.exited, true)
  }
})

test('관리자 화면에 쓰던 내용이 있어도 확인한 뒤에는 다시 묻지 않고 사라진다', async () => {
  for (const way of Object.keys(WAYS)) {
    const opened = await open()
    opened.admin.dirty = true
    await act(way, opened, OK)
    assert.deepEqual([asked(opened.app), alive(opened.main, opened.admin)], [['admin'], [false, false]], way)
  }
})

// Electron은 연 창을 뒤에 없앤다. 그 사이에 누른 Cmd+Q는 사라진 주 창을 건드리지 않고 끝난다
test('주 창이 사라지고 관리자 창이 아직 남은 사이의 끝내기는 그대로 끝난다', async () => {
  const { app, main, admin } = await open()
  main.destroy()
  app.pressQuit()
  await settle()
  assert.deepEqual([asked(app), alive(main, admin), app.exited], [[], [false, false], true])
})

test('dock에서 다시 연 주 창도 묻는다', async () => {
  const opened = await open()
  await act('주 창 닫기', opened, OK)
  const { app } = opened
  app.events.activate()
  const main = app.windows[1]
  const admin = child(main, 'timebar://app/admin')
  await act('앱 끝내기', { app, main }, CANCEL)
  assert.deepEqual([asked(app), app.boxes[1].window === main, alive(main, admin), app.exited], [['admin', 'admin'], true, [true, true], false])
})

test('Windows·Linux에서는 주 창 닫기를 확인하면 둘 다 닫히고 앱이 끝난다', async () => {
  const app = await launch({ platform: 'win32' })
  const [main] = app.windows
  const admin = child(main, 'timebar://app/admin')
  await act('주 창 닫기', { app, main }, OK)
  assert.deepEqual([asked(app), alive(main, admin), app.exited], [['admin'], [false, false], true])
})

test('화면의 표시 언어가 영어면 영어로 묻는다', async () => {
  const opened = await open()
  opened.main.ipc['timeflow:language']({}, 'en')
  await act('주 창 닫기', opened, CANCEL)
  const [{ box }] = opened.app.boxes
  assert.deepEqual([box.buttons, box.message], [['Close', 'Cancel'], 'The admin window will close too. Anything you typed there will be lost.'])
})
