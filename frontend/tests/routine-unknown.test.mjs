// 이력을 못 읽은 루틴은 '안 함'이 아니라 '확인하지 못함'으로 보이고 다시 읽을 수 있다(IMP-066 (1), DEC-162).
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { startSsr, stopSsr, load, mount, render } from './helpers/ssr.mjs'

before(startSsr)
after(stopSsr)

const LIST = '/api/routine-records'
const ROW = { id: 'r1', title: '아침 산책', body: '', category: '건강', startDate: '2026-01-01', time: '07:00', duration: 10, days: [0, 1, 2, 3, 4, 5, 6], paused: false, version: 1 }
const HISTORY = { items: [], streak: 3, best: 5 }
const fail = () => { throw new Error('500') }
const hang = () => new Promise(() => {})
const settle = async () => { for (let i = 0; i < 10; i++) await new Promise((resolve) => setTimeout(resolve, 1)) }

/** 루틴 한 건이 있는 계정으로 로그인해 run을 부른다. answer.history가 이력 응답이다(던지면 500) */
async function signedIn(answer, run) {
  const original = globalThis.fetch
  globalThis.fetch = async (url, options) => {
    const { pathname } = new URL(String(url), 'http://x')
    const reply = (status, data) => new Response(JSON.stringify({ success: status < 400, data, message: '실패' }), { status, headers: { 'Content-Type': 'application/json' } })
    try {
      if (pathname === '/api/user/profile') return reply(200, { nickname: 'n', timeZone: 'Asia/Seoul', extra: {} })
      if (pathname === LIST) return reply(200, { items: [ROW], page: 0, size: 100, total: 1 })
      if (pathname.endsWith('/history')) return reply(200, await answer.history())
      if (pathname.includes('/history/')) return reply(200, await answer.put(JSON.parse(options.body)))
      return reply(200, [])
    } catch { return reply(500, null) }
  }
  const { session } = await load('features/auth/session.js')
  const { routineStore } = await load('store/appState.js')
  try {
    session.accessToken = 't'; session.userId = 'u' + Math.random(); await settle()
    return await run(routineStore)
  } finally { session.userId = ''; session.accessToken = ''; await settle(); globalThis.fetch = original }
}
const flags = (store) => [store.history.state.loaded, store.history.state.loading, !!store.history.state.error]
const plain = (html) => html.replace(/<!--.*?-->| data-v-[0-9a-f]+/g, '')
const widget = (html) => html.match(/<article[^>]*data-widget="routine"[\s\S]*?<\/article>/)[0]
const unreadMark = (mark, text) => new RegExp(`<span class="routine-unread"><span aria-hidden="true">${mark}</span><span class="sr-only">${text}</span></span>`)

test('루틴 저장소: 이력 읽기 실패를 읽는 중과 구분하고, 다시 시도하면 곧바로 읽는 중이 된다', async () => {
  const answer = { history: fail }
  await signedIn(answer, async (store) => {
    const row = () => store.list.value[0]
    assert.equal(row().historyLoaded, false)
    assert.equal(store.historyFailed(row()), true)
    assert.deepEqual(flags(store), [false, false, true])
    answer.history = () => HISTORY
    const again = store.history.reload()
    // ListLoadState는 reload 직후의 상태를 본다. 늦게 바뀌면 다시 읽기가 곧바로 끝난 것으로 안다
    assert.deepEqual(flags(store), [false, true, false])
    await again
    assert.deepEqual(flags(store), [true, false, false])
    assert.equal(row().streak, 3)
  })
})

test('홈 루틴 위젯: 못 읽은 루틴은 체크박스 대신 "–"와 "확인하지 못함"을 보이고 다시 시도를 둔다', async () => {
  await signedIn({ history: fail }, async () => {
    const box = widget(plain(await render('views/home/HomeView.vue')))
    assert.doesNotMatch(box, /type="checkbox"/)
    assert.match(box, unreadMark('–', '확인하지 못함'))
    assert.match(box, /완료 여부를 확인하지 못했어요<\/p><button[^>]*>다시 시도</)
  })
})

test('루틴 목록: 못 읽은 루틴의 완료·달성률을 안 함이나 0%로 말하지 않는다', async () => {
  await signedIn({ history: fail }, async () => {
    const html = plain(await render('views/routines/RoutineListView.vue'))
    assert.doesNotMatch(html, /type="checkbox"/)
    assert.match(html, unreadMark('–', '확인하지 못함'))
    assert.match(html, /완료 여부를 확인하지 못했어요<\/p><button[^>]*>다시 시도</)
    assert.match(html, /<b class="figure"[^>]*>–<small>\/1<\/small><\/b>/)
    assert.doesNotMatch(html, /오늘 완료 · 0%|>0%</)
  })
})

test('이력을 읽는 중에는 실패와 다른 표시("…", 확인 중)이고 다시 시도를 두지 않는다', async () => {
  await signedIn({ history: hang }, async () => {
    for (const view of ['views/home/HomeView.vue', 'views/routines/RoutineListView.vue']) {
      const html = plain(await render(view))
      assert.match(html, unreadMark('…', '확인 중'), view)
      assert.doesNotMatch(html, /확인하지 못함|완료 여부를 확인하지 못했어요/, view)
    }
  })
})

test('로그아웃 루틴은 그대로 체크박스다', async () => {
  const box = widget(plain(await render('views/home/HomeView.vue')))
  assert.match(box, /type="checkbox"/)
  assert.doesNotMatch(box, /routine-unread|확인하지 못함/)
})

test('완료 저장은 됐는데 이력 다시 읽기가 실패하면 체크는 저장한 대로 두고, 수치는 "–"로 알린다', async () => {
  const puts = []
  const answer = { history: () => HISTORY, put: (body) => { puts.push(body); return { id: 'r1@d', completed: body.completed, version: puts.length } } }
  await signedIn(answer, async (store) => {
    const row = () => store.list.value[0]
    answer.history = fail
    await store.toggleToday(row())
    assert.equal(row().done, true)
    assert.equal(row().historyLoaded, true)
    assert.match(store.notice.message, /저장했어요/)
    const list = plain(await render('views/routines/RoutineListView.vue'))
    assert.match(list, /type="checkbox"[^>]* checked/)
    assert.match(list, /연속 –일/)
    assert.doesNotMatch(list, /연속 3일/)
    const home = widget(plain(await render('views/home/HomeView.vue')))
    assert.match(home, /type="checkbox"[^>]* checked/)
    assert.match(home, /–일 연속/)
    // 다음 누름은 PUT 응답의 version을 보낸다
    answer.history = () => HISTORY
    await store.toggleToday(row())
    assert.deepEqual(puts, [{ completed: true }, { completed: false, version: 1 }])
  })
})

test('루틴 위젯을 숨긴 홈에서도 이력을 다시 읽을 수 있다', async () => {
  const { dashboardState } = await load('store/dashboard.js')
  await signedIn({ history: fail }, async () => {
    const entry = dashboardState.layout.find((w) => w.id === 'routine')
    const shown = plain(await render('views/home/HomeView.vue'))
    assert.equal(shown.match(/완료 여부를 확인하지 못했어요/g).length, 1, '위젯이 있으면 한 번만 알린다')
    entry.visible = false
    try {
      const html = plain(await render('views/home/HomeView.vue'))
      assert.doesNotMatch(html, /data-widget="routine"/)
      assert.match(html, /완료 여부를 확인하지 못했어요<\/p><button[^>]*>다시 시도</)
    } finally { entry.visible = true }
  })
})

test('루틴 목록: 확인 못 한 루틴은 "미완료"에 넣지 않고, 오늘을 쉬는 날로 정하지 않는다', async () => {
  const { addDays } = await load('features/quickInput/parseQuickInput.mjs')
  await signedIn({ history: fail }, async () => {
    const { vm } = await mount('views/routines/RoutineListView.vue')
    vm.filters.scope = '미완료'
    assert.deepEqual(vm.visible.map((r) => r.id), [])
    vm.restTargetId = 'r1'
    vm.restFrom = vm.restTo = vm.today
    assert.match(vm.restError, /확인하지 못해/)
    vm.restFrom = vm.restTo = addDays(vm.today, 1)
    assert.equal(vm.restError, '')
  })
})
