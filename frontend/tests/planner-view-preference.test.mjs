// 플래너 기본 보기의 계정 저장(FD-14): 읽기·저장·충돌·실패와 계정 전환 뒤 늦은 응답을 검사한다.
import test, { after, before, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { createMemoryHistory, createRouter } from 'vue-router'
import { drawn, load, startSsr, stopSsr } from './helpers/ssr.mjs'

const PATH = '/api/planner/preferences', KEY = 'timebar.planner.default-view'
const reply = (status, data = null, message = null) => ({ ok: status < 400, status, json: async () => ({ success: status < 400, data, message }) })
const row = (defaultView, version) => reply(200, { defaultView, version })
let sent, answer
globalThis.fetch = async (url, { method = 'GET', body, headers } = {}) => {
  if (url !== PATH) return reply(404)
  const call = { method, body: body && JSON.parse(body), token: headers.Authorization }
  sent.push(call)
  return answer(call)
}
const puts = () => sent.filter(call => call.method === 'PUT')
const tick = () => new Promise(resolve => setTimeout(resolve, 10))
const later = () => { let done; const promise = new Promise(resolve => { done = resolve }); return { promise, done } }

let store, session, views = []
before(async () => {
  await startSsr()
  ;({ session } = await load('features/auth/session.js'))
  store = await load('store/plannerPreferences.js')
})
after(stopSsr)
beforeEach(async () => {
  views.splice(0).forEach(view => view.app.unmount())
  answer = () => row('DAILY', 0)
  delete session.userId
  await store.setDefaultPlannerView('monthly')
  sent = []
})

async function login(who = 'a') {
  session.accessToken = `${who}-token`
  session.userId = who
  await tick()
}
function logout() { delete session.userId; delete session.accessToken }

async function open(url = '/planner/monthly') {
  const router = createRouter({ history: createMemoryHistory(), routes: store.plannerViews.map(view => ({ path: view.path, component: {} })) })
  await router.push(url)
  const view = await drawn('components/PlannerViewSettings.vue', {}, ['router-link'], [router])
  views.push(view)
  const button = () => view.find('button').find(el => el.class === 'planner-save-default')
  const notice = () => view.find('p')[0]
  const textOf = el => el ? el.text + el.kids.map(textOf).join('') : ''
  return { router, button, label: () => textOf(button()).trim(), press: () => button().on.click(), notice: () => textOf(notice()).trim(), state: () => notice()?.['data-state'] }
}

test('저장한 적이 없으면(version 0) 브라우저 값을 쓰고, 누르기 전에는 계정에 올리지 않는다', async () => {
  await login()
  assert.equal(store.defaultPlannerView.value, 'monthly', '서버의 DAILY로 바꾸지 않는다')
  assert.equal(puts().length, 0)
  const view = await open()
  assert.equal(view.label(), '이 보기를 기본으로')
  assert.equal(view.button().disabled, false, '브라우저 기본값과 같아도 계정에 저장할 수 있다')
  const answered = later()
  answer = () => answered.promise
  view.press(); view.press()
  await tick()
  assert.equal(view.notice(), '', '서버가 저장하기 전에는 알리지 않는다')
  assert.equal(view.button()['aria-busy'], true)
  answered.done(row('MONTHLY', 1))
  await tick()
  assert.deepEqual(puts().map(call => call.body), [{ defaultView: 'MONTHLY', version: 0 }])
  assert.equal(view.notice(), '저장했어요.')
  assert.equal(view.label(), '기본 보기')
  assert.equal(view.button().disabled, true)
  await view.router.push('/planner/weekly'); await tick()
  assert.equal(view.notice(), '', '보기를 옮기면 안내를 지운다')
})

test('계정 값을 적용하되 브라우저에는 쓰지 않고, 로그아웃하면 브라우저 값으로 돌아간다', async () => {
  answer = () => row('WEEKLY', 3)
  const view = await open()
  await login()
  assert.equal(store.plannerLanding(), '/planner/weekly')
  assert.equal(view.router.currentRoute.value.path, '/planner/monthly', '늦게 온 응답이 보는 화면을 옮기지 않는다')
  assert.equal(sent[0].token, 'Bearer a-token')
  assert.equal(localStorage.getItem(KEY), 'monthly')
  logout()
  assert.equal(store.plannerLanding(), '/planner/monthly')
})

test('읽지 못하면 브라우저 값을 쓰고, 저장 실패는 이유와 다시 시도할 방법을 보인다', async () => {
  answer = () => reply(500, null, '서버 오류예요.')
  await login()
  assert.equal(store.defaultPlannerView.value, 'monthly')
  const view = await open('/planner/weekly')
  view.press(); await tick()
  assert.equal(view.notice(), '기본 보기를 바꾸지 못했어요: 주간. 그 보기에서 다시 눌러 주세요. 서버 오류예요.')
  assert.equal(view.state(), 'error')
  assert.equal(store.defaultPlannerView.value, 'monthly')
  answer = () => Promise.reject(new TypeError('Failed to fetch'))
  view.press(); await tick()
  assert.equal(view.notice(), '서버에 연결하지 못했어요. 연결을 확인하고 다시 시도해 주세요.')
  answer = () => row('WEEKLY', 1)
  view.press(); await tick()
  assert.equal(view.notice(), '저장했어요.')
  assert.equal(store.defaultPlannerView.value, 'weekly')
})

test('409면 최신 값을 읽어 알리고 다시 저장하지 않는다', async () => {
  await login()
  const view = await open('/planner/weekly')
  answer = ({ method }) => method === 'PUT' ? reply(409, null, '다른 곳에서 바뀌었어요.') : row('YEARLY', 4)
  view.press(); await tick()
  assert.equal(puts().length, 1)
  assert.equal(store.defaultPlannerView.value, 'yearly')
  assert.equal(view.notice(), '계정에 저장된 기본 보기를 불러왔어요: 연간. 바꾸려면 원하는 보기에서 다시 눌러 주세요.')
  answer = () => row('WEEKLY', 5)
  view.press(); await tick()
  assert.deepEqual(puts().at(-1).body, { defaultView: 'WEEKLY', version: 4 })
})

test('저장 중에 보기를 옮겨도 실패는 누른 보기 이름과 함께 알린다', async () => {
  await login()
  const view = await open('/planner/weekly'), write = later()
  answer = () => write.promise
  view.press()
  await view.router.push('/planner/yearly')
  write.done(reply(500, null, '서버 오류예요.')); await tick()
  assert.equal(view.notice(), '기본 보기를 바꾸지 못했어요: 주간. 그 보기에서 다시 눌러 주세요. 서버 오류예요.')
})

test('시간 초과 뒤 다시 읽어 저장돼 있으면 성공으로, 아니면 알 수 없다고 알린다', async () => {
  await login()
  const view = await open('/planner/weekly')
  const message = '30초 동안 응답이 없어 서버에 반영됐는지 알 수 없어요.'
  let stored = row('YEARLY', 1)
  answer = ({ method }) => method === 'PUT' ? Promise.reject(Object.assign(new Error(message), { status: 504, timeout: true })) : stored
  view.press(); await tick()
  assert.equal(view.notice(), message)
  assert.equal(view.state(), 'error')
  stored = row('WEEKLY', 2)
  view.press(); await tick()
  assert.equal(view.notice(), '저장했어요.')
  assert.equal(view.label(), '기본 보기')
})

test('계정이 바뀐 뒤 늦게 온 앞 계정의 읽기·저장 응답은 버린다', async () => {
  const read = later()
  answer = () => read.promise
  await login('a')
  answer = () => row('DAILY', 0)
  await login('b')
  read.done(row('YEARLY', 2)); await tick()
  assert.equal(store.defaultPlannerView.value, 'monthly')

  const write = later()
  answer = () => write.promise
  const saving = store.setDefaultPlannerView('weekly')
  answer = () => row('DAILY', 0)
  await login('c')
  write.done(row('WEEKLY', 1))
  assert.equal(await saving, null)
  assert.equal(store.defaultPlannerView.value, 'monthly')
  assert.equal(store.plannerViewStored.value, false)
})

test('저장한 뒤 늦게 온 읽기 응답이 새 값을 덮지 않는다', async () => {
  const read = later()
  answer = ({ method }) => method === 'GET' ? read.promise : row('WEEKLY', 1)
  await login()
  assert.equal(await store.setDefaultPlannerView('weekly'), 'saved')
  read.done(row('YEARLY', 1)); await tick()
  assert.equal(store.defaultPlannerView.value, 'weekly')
})
