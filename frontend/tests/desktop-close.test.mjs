// 주 창을 닫거나 앱을 끝낼 때 저장하지 못한 변경만 묻고, 취소하면 창이 남는지 검사한다(IMP-046, 데스크톱 설계 3-2).
import test from 'node:test'
import assert from 'node:assert/strict'
import { child, launch } from './helpers/electron.mjs'

const ASK = '저장하지 못한 변경이 있어요. 나갈까요?'
const OK = 0, CANCEL = 1
const settle = async () => { for (let i = 0; i < 5; i += 1) await new Promise(setImmediate) }
const open = async (options) => { const app = await launch(options); const [main] = app.windows; return { app, main } }
const asked = (app) => app.boxes.map(({ box }) => box.message)

/** 빨간 단추·Cmd+W는 main.close(), Cmd+Q는 app.pressQuit()이다 */
const WAYS = { '주 창 닫기': ({ main }) => main.close(), '앱 끝내기': ({ app }) => app.pressQuit() }
const act = async (way, opened, ...answers) => {
  opened.app.answers.push(...answers)
  WAYS[way](opened)
  await settle()
}

test('주 창 닫기와 앱 끝내기는 묻지 않고 지나간다(저장 못 한 변경 확인은 그대로)', async () => {
  // 주 창이 연 창은 주소가 무엇이든 인쇄 창처럼 막혀, 로그인 처리기가 없고 닫을 때도 묻지 않는다
  const children = { '창 하나': [], '인쇄 창': ['about:blank'], '관리자 주소로 생긴 창': ['timebar://app/admin'] }
  for (const [name, urls] of Object.entries(children)) for (const way of Object.keys(WAYS)) {
    const opened = await open()
    for (const url of urls) assert.deepEqual(child(opened.main, url).ipc, {}, name)
    await act(way, opened)
    assert.deepEqual([asked(opened.app), opened.app.all.filter((window) => !window.destroyed).length, opened.app.exited], [[], 0, way === '앱 끝내기'], `${name}, ${way}`)
  }
  for (const way of Object.keys(WAYS)) {
    const opened = await open()
    const { app, main } = opened
    main.dirty = true
    await act(way, opened, CANCEL)
    assert.deepEqual([asked(app), main.destroyed, app.exited], [[ASK], false, false], way)
    const [{ window, box }] = app.boxes
    assert.equal(window, main)
    assert.deepEqual([box.type, box.buttons, box.defaultId, box.cancelId], ['warning', ['나가기', '취소'], 1, 1])
    await act(way, opened, OK)
    assert.deepEqual([asked(app), main.destroyed, app.exited], [[ASK, ASK], true, way === '앱 끝내기'], way)
  }
})

test('끝내기를 취소한 뒤에 주 창만 닫으면 앱은 끝나지 않고, 그 뒤의 Cmd+Q는 끝난다', async () => {
  const opened = await open()
  const { app, main } = opened
  main.dirty = true
  await act('앱 끝내기', opened, CANCEL)
  main.dirty = false
  await act('주 창 닫기', opened)
  assert.deepEqual([main.destroyed, app.exited], [true, false])
  app.pressQuit()
  assert.equal(app.exited, true)
})

test('Windows·Linux에서는 주 창을 닫으면 앱이 끝난다', async () => {
  for (const platform of ['win32', 'linux']) {
    const opened = await open({ platform })
    await act('주 창 닫기', opened)
    assert.deepEqual([asked(opened.app), opened.main.destroyed, opened.app.exited], [[], true, true], platform)
  }
})

test('dock에서 다시 연 주 창도 저장하지 못한 변경을 묻는다', async () => {
  const opened = await open()
  await act('주 창 닫기', opened)
  const { app } = opened
  app.events.activate()
  const main = app.windows[1]
  main.dirty = true
  await act('앱 끝내기', { app, main }, CANCEL)
  assert.deepEqual([asked(app), app.boxes[0].window === main, main.destroyed, app.exited], [[ASK], true, false, false])
})

test('화면의 표시 언어가 영어면 영어로 묻는다', async () => {
  const opened = await open()
  opened.main.ipc['timeflow:language']({}, 'en')
  opened.main.dirty = true
  await act('주 창 닫기', opened, CANCEL)
  const [{ box }] = opened.app.boxes
  assert.deepEqual([box.buttons, box.message], [['Leave', 'Cancel'], 'Some changes were not saved. Leave anyway?'])
})
