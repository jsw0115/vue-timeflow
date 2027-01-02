// 자동화 규칙을 계정 설정에 읽고 저장하는 일, 설정 화면의 상태, 메모의 할 일 후보 판정을 검사한다.
import test, { before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { createSSRApp, h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { createMemoryHistory, createRouter } from 'vue-router'
import { startSsr, stopSsr, load } from './helpers/ssr.mjs'
import { AUTOMATION_PATH, createAutomationSettings, readAutomation } from '../src/features/notifications/automationSettings.mjs'

const OFF = { routineStreakAlert: false, routineStreakDays: 3, overdueTaskAlert: false, eventReviewAlert: false, memoTodoAlert: false }
const originalFetch = globalThis.fetch
let session, store, categories, tagging
/** 서버 흉내. row는 automation 구역의 저장값, sent는 받은 저장 본문이다. */
let row, sent, reply
const flush = () => new Promise((resolve) => setTimeout(resolve, 10))
const answer = (data, status = 200) => new Response(JSON.stringify(status < 300 ? { success: true, data } : { success: false, message: '실패' }), { status })
before(async () => {
  await startSsr()
  ;({ session } = await load('features/auth/session.js'))
  store = await load('store/automations.js')
  ;({ categories } = await load('store/categories.js'))
  tagging = await load('store/tagging.js')
  globalThis.fetch = async (url, options = {}) => {
    if (!String(url).includes('/api/settings/automation')) return answer(null)
    if (options.method !== 'POST') return reply?.get ? reply.get() : answer(row)
    const body = JSON.parse(options.body)
    sent.push(body)
    if (reply?.post) return reply.post(body)
    row = { value: body.value, version: (row?.version ?? 0) + 1 }
    return answer(row)
  }
})
after(async () => { globalThis.fetch = originalFetch; await stopSsr() })
beforeEach(async () => { session.userId = ''; row = null; sent = []; reply = null; await flush() })
const signIn = async (id) => { session.accessToken = 't'; session.userId = id; await store.loadAutomations(); await flush() }

test('저장값이 없으면 네 규칙은 꺼짐이고 놓친 횟수는 3이다', () => {
  for (const value of [undefined, null, [], 'x', {}]) assert.deepEqual(readAutomation(value), OFF)
  assert.equal(readAutomation({ routineStreakDays: 15, overdueTaskAlert: 'true' }).routineStreakDays, 3)
  assert.equal(readAutomation({ overdueTaskAlert: 'true' }).overdueTaskAlert, false)
})

test('저장은 먼저 읽고, 알려진 키만 합쳐 version과 함께 보낸다', async () => {
  const calls = []
  let stored = null
  const client = createAutomationSettings({ request: async (path, options) => {
    calls.push([path, options?.method ?? 'GET'])
    if (!options) return stored
    const body = JSON.parse(options.body)
    calls.push(body)
    return { value: body.value, version: 1 }
  } })
  await client.save({ overdueTaskAlert: true })
  assert.deepEqual(calls, [[AUTOMATION_PATH, 'GET'], [AUTOMATION_PATH, 'POST'], { value: { overdueTaskAlert: true } }])
  calls.length = 0
  stored = { value: { memoTodoAlert: true, legacy: 1 }, version: 4 }
  await client.save({ routineStreakDays: 5 })
  assert.deepEqual(calls.at(-1), { value: { memoTodoAlert: true, routineStreakDays: 5 }, version: 4 })
  calls.length = 0
  assert.equal(await client.save({ overdueTaskAlert: true }, () => false), null)
  assert.deepEqual(calls, [[AUTOMATION_PATH, 'GET']])
})

test('로그인 계정의 값만 켜짐으로 보이고, 예전 브라우저 값은 쓰지 않는다', async () => {
  localStorage.setItem('timeflow.automations.v1', JSON.stringify({ enabled: { 'overdue-reschedule': true, 'memo-to-task': true } }))
  assert.equal(store.isAutomationOn('overdue-reschedule'), false)
  assert.equal(store.isAutomationOn('memo-to-task'), false)
  await signIn('auto-a')
  assert.equal(store.automationAccount.status, 'ready')
  assert.equal(store.isAutomationOn('memo-to-task'), false)
  await store.saveAutomation({ memoTodoAlert: true })
  assert.equal(store.isAutomationOn('memo-to-task'), true)
  session.userId = ''
  await flush()
  assert.equal(store.automationAccount.status, 'signedOut')
  assert.equal(store.isAutomationOn('memo-to-task'), false)
})

test('두 규칙을 잇달아 켜도 둘 다 저장되고, 누른 것만 저장 중이다', async () => {
  await signIn('auto-b')
  const both = [store.saveAutomation({ overdueTaskAlert: true }), store.saveAutomation({ memoTodoAlert: true })]
  assert.deepEqual({ ...store.automationAccount.saving }, { overdueTaskAlert: true, memoTodoAlert: true })
  assert.equal(await store.saveAutomation({ memoTodoAlert: false }), false)
  await Promise.all(both)
  assert.equal(sent.length, 2)
  assert.deepEqual(row.value, { overdueTaskAlert: true, memoTodoAlert: true })
  assert.equal(store.automationAccount.values.overdueTaskAlert, true)
  assert.equal(store.automationAccount.values.memoTodoAlert, true)
})

test('저장 실패와 409에서는 그 값만 이전으로 되돌리고 문구를 보인다', async () => {
  await signIn('auto-c')
  for (const [status, message] of [[500, '저장하지 못했어요. 이전 설정을 유지했어요.'], [409, '다른 기기에서 설정이 바뀌었어요. 화면을 새로 고친 뒤 다시 바꿔 주세요.']]) {
    reply = { post: () => answer(null, status) }
    assert.equal(await store.saveAutomation({ eventReviewAlert: true }), false)
    assert.equal(store.automationAccount.values.eventReviewAlert, false)
    assert.equal(store.automationAccount.message, message)
    assert.deepEqual({ ...store.automationAccount.saving }, {})
  }
})

test('다시 읽는 동안 누른 스위치는 누른 값을 지키고 나머지만 새로 읽으며, 저장이 실패하면 읽어 온 값으로 돌아간다', async () => {
  await signIn('auto-g')
  for (const [status, stored, after] of [[200, false, true], [500, true, true], [500, false, false]]) {
    Object.assign(store.automationAccount.values, { overdueTaskAlert: false, routineStreakDays: 3 })
    let release
    reply = { get: () => new Promise((resolve) => { release = () => resolve(answer({ value: { overdueTaskAlert: stored, routineStreakDays: 5 }, version: 7 })) }) }
    const loading = store.loadAutomations()
    await flush()
    const saving = store.saveAutomation({ overdueTaskAlert: true })
    // 줄 선 저장이 다시 읽는 요청까지 붙잡지 않게 여기서부터는 바로 답한다
    const first = release
    reply = status === 200 ? null : { post: () => answer(null, status) }
    let seen
    first()
    await loading
    seen = { ...store.automationAccount.values }
    assert.deepEqual([seen.overdueTaskAlert, seen.routineStreakDays], [true, 5], '저장 중인 값은 그대로, 나머지는 새 값')
    await saving
    assert.equal(store.automationAccount.values.overdueTaskAlert, after, JSON.stringify([status, stored]))
  }
})

test('요청하는 동안 계정이 바뀌면 이전 계정의 응답을 버리고 보내지 않는다', async () => {
  await signIn('auto-d')
  let release
  reply = { get: () => new Promise((resolve) => { release = () => resolve(answer({ value: { overdueTaskAlert: true }, version: 2 })) }) }
  const saving = store.saveAutomation({ memoTodoAlert: true })
  await flush()
  session.userId = ''
  release()
  assert.equal(await saving, false)
  assert.equal(sent.length, 0)
  assert.equal(store.automationAccount.values.overdueTaskAlert, false)
})

async function settingsHtml(status) {
  const component = (await load('views/settings/SettingsAutomationView.vue')).default
  const app = createSSRApp({ render: () => h(component) }).use(createRouter({ history: createMemoryHistory(), routes: [{ path: '/:pathMatch(.*)*', component: { render: () => null } }] }))
  // 화면이 열리며 다시 읽기를 시작하므로, 보려는 상태는 setup 뒤에 놓는다
  if (status) app.mixin({ created() { if (this.$.type === component) store.automationAccount.status = status } })
  return renderToString(app)
}
const switches = (html) => [...html.matchAll(/<button[^>]*role="switch"[^>]*>/g)].map((m) => m[0])

test('비로그인, 불러오는 중, 실패에서는 네 스위치가 막히고 상태를 글로 알린다', async () => {
  for (const [status, text] of [['signedOut', '로그인하면 켤 수 있어요'], ['loading', '설정을 불러오는 중이에요'], ['failed', '설정을 불러오지 못했어요']]) {
    session.userId = status === 'signedOut' ? '' : 'auto-e'
    await flush()
    const html = await settingsHtml(status)
    assert.equal(switches(html).length, 4, status)
    for (const button of switches(html)) {
      assert.match(button, /\bdisabled\b/, status)
      assert.match(button, /aria-describedby="automation-desc-[\w-]+ automation-state"/, status)
    }
    assert.ok(html.includes(text), text)
    assert.equal(html.includes('다시 시도'), status === 'failed', status)
    assert.ok(!html.includes('주간 갓생 리포트 메일'))
    assert.ok(html.includes('알림은 앱이나 알림함을 열 때 만들어져요. 메일이나 푸시는 보내지 않아요'))
  }
})

test('회고 규칙은 업무 카테고리가 있는지에 따라 안내가 다르고, 놓친 횟수는 켠 규칙에만 있다', async () => {
  await signIn('auto-f')
  Object.assign(categories, { status: 'ready', items: [{ id: 'work', label: '업무', color: '', subs: [] }] })
  let html = await settingsHtml()
  assert.ok(html.includes('카테고리 이름을 바꾸면 전에 만든 일정은 알림에서 빠져요'))
  assert.ok(!html.includes('type="number"'))
  Object.assign(categories, { items: [] })
  await store.saveAutomation({ routineStreakAlert: true })
  html = await settingsHtml()
  assert.ok(html.includes('‘업무’ 카테고리가 없어 알림이 만들어지지 않아요'))
  assert.match(html, /<input type="number" min="1" max="14"[^>]*value="3"/)
})

test('할 일 후보는 표시가 있거나 #할일·#todo 태그가 있는 메모다', () => {
  for (const memo of [{ actionable: true }, { title: '#할일 장보기' }, { body: '내일 #TODO' }, { body: '#' + '할일'.normalize('NFD') }, { body: '#ｔｏｄｏ' }])
    assert.equal(tagging.isTaskCandidate(memo), true, JSON.stringify(memo))
  for (const memo of [{ title: '할일' }, { body: '#할일목록' }, { body: 'a#todo' }, { body: '#todo-list' }, {}])
    assert.equal(tagging.isTaskCandidate(memo), false, JSON.stringify(memo))
})
