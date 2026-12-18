// 기록 상태 한 벌 공유(사용자 수·타이머 정리·계정 분리)와 기록 중 표시(TbRecordingBar)·R 단축키를 검사한다(T5d).
import test, { before, after, mock } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startSsr, stopSsr, load, render } from './helpers/ssr.mjs'

const read = (path) => readFileSync(new URL('../src/' + path, import.meta.url), 'utf8')
const settle = () => new Promise((resolve) => setTimeout(resolve, 0))
before(startSsr)
after(stopSsr)

// 이 파일의 시험은 모듈 상태(사용자 수·계정)를 이어 쓰므로 순서대로 돈다. 한 시험이 연 scope는 그 시험 안에서 닫는다.
test('두 곳에서 부른 useRecording은 같은 상태를 쓰고, 한쪽이 사라져도 기록이 남는다', async () => {
  const { useRecording } = await load('features/recording/useRecording.js')
  const { effectScope } = await import('vue')
  const a = effectScope(), b = effectScope()
  const ra = a.run(() => useRecording()), rb = b.run(() => useRecording())
  assert.equal(ra.active, rb.active); assert.equal(ra.elapsed, rb.elapsed)
  ra.active.value = { id: 'r1', title: '집중', startedAt: new Date().toISOString() }
  a.stop(); assert.equal(rb.active.value?.id, 'r1')
  b.stop()
  ra.active.value = null
})
test('정리는 onScopeDispose, 컴포넌트 전용 onBeforeUnmount가 아니다', () => {
  const s = read('features/recording/useRecording.js'); assert.match(s, /onScopeDispose\(/); assert.doesNotMatch(s, /onBeforeUnmount\(/)
})
test('기록 바: 기록 중 글자·경과·정지(record 변형)', async () => {
  const h = await render('design-system/components/TbRecordingBar.vue', { recording: { title: '집중', startedAt: '2026-12-18T09:00:00Z' }, elapsed: '00:12:03' })
  assert.match(h, />기록 중</); assert.match(h, /class="num"[^>]*>00:12:03/); assert.match(h, /data-variant="record"/)
})
test('App: R은 기록 중이면 멈추고, 아니면 오늘로 가서 기록 입력에 포커스, 로그아웃이면 로그인 시트', () => {
  const a = read('App.vue'); assert.match(a, /case 'record'/); assert.match(a, /router\.push\(\{ path: '\/', query: \{ record: '1' \} \}\)/); assert.match(a, /<TbBottomSheet[^>]*:open="loginSheet"/)
})

test('사용자 수 2 → 1 → 0: 마지막이 사라질 때만 1초 타이머를 멈춘다', async () => {
  const { useRecording } = await load('features/recording/useRecording.js')
  const { effectScope } = await import('vue')
  mock.timers.enable({ apis: ['setInterval', 'Date'], now: Date.parse('2026-12-18T09:00:00Z') })
  try {
    const a = effectScope(), b = effectScope()
    const ra = a.run(() => useRecording()); b.run(() => useRecording())
    const start = ra.serverNow.value
    mock.timers.tick(1000); assert.equal(ra.serverNow.value - start, 1000)
    a.stop(); mock.timers.tick(1000); assert.equal(ra.serverNow.value - start, 2000, '하나가 남아 있으면 계속 간다')
    b.stop(); mock.timers.tick(5000); assert.equal(ra.serverNow.value - start, 2000, '0이 되면 clearInterval')
    // 다시 쓰기 시작하면 지금 시각부터 다시 간다
    const c = effectScope(); c.run(() => useRecording())
    assert.equal(ra.serverNow.value - start, 7000); mock.timers.tick(1000); assert.equal(ra.serverNow.value - start, 8000)
    c.stop()
  } finally { mock.timers.reset() }
})

// 서버 가짜: 요청을 보낸 순간의 로그인 계정으로 답한다. gate[계정]을 걸면 그 계정의 /current 응답을 붙잡아 둔다.
function fakeServer(session) {
  const server = { current: 0, active: {}, gate: {}, finished: [] }
  const json = (data, status = 200) => ({ status, ok: status < 400, json: async () => ({ success: status < 400, data }) })
  globalThis.fetch = async (url, options = {}) => {
    const user = session.userId
    if (url.endsWith('/api/planner/recordings/current')) {
      server.current += 1
      await server.gate[user]
      return json({ active: server.active[user] ?? null, serverTime: new Date().toISOString() })
    }
    if (url.endsWith('/api/planner/recordings') && (options.method ?? 'GET') === 'GET') return json(server.active[user] ? [server.active[user]] : [])
    const finish = url.match(/\/api\/planner\/recordings\/([^/]+)\/finish$/)
    if (finish) { const done = { ...server.active[user], state: 'COMPLETED', endedAt: JSON.parse(options.body).endedAt }; server.active[user] = null; server.finished.push(done.id); return json(done) }
    if (url.endsWith('/api/planner/recordings/start')) { const body = JSON.parse(options.body); return json(server.active[user] = { id: body.requestId, title: body.title, state: 'RUNNING', startedAt: new Date().toISOString(), version: 1 }) }
    return json(null, 404)
  }
  return server
}

test('recover()는 처음 한 번만 돌고, 상태가 남아 있으면 사용자 수가 0 → 1이 되어도 다시 부르지 않는다. 로그아웃 뒤 로그인하면 다시 부른다', async () => {
  const { useRecording } = await load('features/recording/useRecording.js')
  const { session } = await load('features/auth/session.js')
  const { effectScope, nextTick } = await import('vue')
  const original = globalThis.fetch
  const server = fakeServer(session)
  server.active.A = { id: 'a1', title: 'A의 기록', state: 'RUNNING', startedAt: '2026-12-18T09:00:00Z', version: 1 }
  try {
    session.userId = 'A'; await nextTick(); await settle()
    assert.equal(server.current, 0, '쓰는 화면이 없으면 서버를 부르지 않는다')
    const a = effectScope(), b = effectScope()
    const ra = a.run(() => useRecording()); b.run(() => useRecording())
    await settle()
    assert.equal(server.current, 1); assert.equal(ra.active.value?.id, 'a1'); assert.equal(ra.loaded.value, true)
    a.stop(); b.stop()
    const c = effectScope(); const rc = c.run(() => useRecording()); await settle()
    assert.equal(server.current, 1, '이미 불러온 상태면 다시 부르지 않는다'); assert.equal(rc.active.value?.id, 'a1')
    session.userId = undefined; await nextTick(); await settle()
    assert.equal(rc.active.value, null); assert.equal(rc.loaded.value, false)
    session.userId = 'A'; await nextTick(); await settle()
    assert.equal(server.current, 2, '로그아웃 뒤 로그인하면 다시 부른다'); assert.equal(rc.active.value?.id, 'a1')
    c.stop()
  } finally { globalThis.fetch = original; session.userId = undefined; await nextTick() }
})

test('계정 A의 기록은 계정 B에 한 번도 보이지 않는다(A의 늦은 응답도 버린다)', async () => {
  const { useRecording } = await load('features/recording/useRecording.js')
  const { session } = await load('features/auth/session.js')
  const { effectScope, nextTick, watch } = await import('vue')
  const original = globalThis.fetch
  const server = fakeServer(session)
  server.active.A = { id: 'a1', title: 'A의 기록', state: 'RUNNING', startedAt: '2026-12-18T09:00:00Z', version: 1 }
  let release
  server.gate.A = new Promise((resolve) => { release = resolve })
  const scope = effectScope()
  try {
    const r = scope.run(() => useRecording())
    session.userId = 'A'; await nextTick(); await settle()
    assert.equal(r.active.value, null, 'A의 응답을 아직 받지 않았다')
    const seen = []
    scope.run(() => watch(() => r.active.value?.id ?? null, (id) => seen.push(id), { flush: 'sync' }))
    session.userId = 'B'; await nextTick()
    release(); await settle(); await settle()
    assert.equal(r.active.value, null); assert.ok(!seen.includes('a1'), `B로 바뀐 뒤 본 값: ${seen.join()}`)
    // B에서 A로 돌아오면 A의 기록이 다시 보인다
    session.userId = 'A'; await nextTick(); await settle()
    assert.equal(r.active.value?.id, 'a1')
  } finally { scope.stop(); globalThis.fetch = original; session.userId = undefined; await nextTick() }
})

test('toggle은 한 상태를 바꾸므로 다른 곳의 기록 표시도 함께 끝난다', async () => {
  const { useRecording } = await load('features/recording/useRecording.js')
  const { session } = await load('features/auth/session.js')
  const { effectScope, nextTick } = await import('vue')
  const original = globalThis.fetch
  const server = fakeServer(session)
  server.active.A = { id: 'a1', title: '집중', state: 'RUNNING', startedAt: '2026-12-18T09:00:00Z', version: 1 }
  const a = effectScope(), b = effectScope()
  try {
    session.userId = 'A'; await nextTick()
    const ra = a.run(() => useRecording()), rb = b.run(() => useRecording())
    await settle()
    assert.equal(ra.active.value?.id, 'a1')
    const result = await rb.toggle()
    assert.equal(result.state, 'COMPLETED'); assert.deepEqual(server.finished, ['a1'])
    assert.equal(ra.active.value, null); assert.equal(ra.saved.value?.id, 'a1'); assert.equal(ra.records.value[0].id, 'a1')
  } finally { a.stop(); b.stop(); globalThis.fetch = original; session.userId = undefined; await nextTick() }
})

test('사용자 수가 0이 될 때 진행 중이던 요청은 버리고, 다시 쓰면 busy에 갇히지 않고 서버 상태를 다시 읽는다', async () => {
  const { useRecording } = await load('features/recording/useRecording.js')
  const { session } = await load('features/auth/session.js')
  const { effectScope, nextTick } = await import('vue')
  const original = globalThis.fetch
  const server = fakeServer(session)
  server.active.A = { id: 'a1', title: '집중', state: 'RUNNING', startedAt: '2026-12-18T09:00:00Z', version: 1 }
  let release
  server.gate.A = new Promise((resolve) => { release = resolve })
  try {
    session.userId = 'A'; await nextTick()
    const a = effectScope(); const ra = a.run(() => useRecording()); await settle()
    assert.equal(ra.busy.value, true)
    a.stop(); release(); await settle()
    server.gate.A = undefined
    const b = effectScope(); const rb = b.run(() => useRecording()); await settle()
    assert.equal(server.current, 2); assert.equal(rb.busy.value, false); assert.equal(rb.active.value?.id, 'a1')
    b.stop()
  } finally { globalThis.fetch = original; session.userId = undefined; await nextTick() }
})

test('할 일·일정에서 시작한 기록(startRecordingFrom)도 공유 상태에 들어가 기록 바가 안다', async () => {
  const { useRecording, startRecordingFrom } = await load('features/recording/useRecording.js')
  const { session } = await load('features/auth/session.js')
  const { effectScope, nextTick } = await import('vue')
  const original = globalThis.fetch
  const server = fakeServer(session)
  const a = effectScope()
  try {
    session.userId = 'A'; await nextTick()
    const ra = a.run(() => useRecording()); await settle()
    assert.equal(ra.active.value, null)
    const { started, active } = await startRecordingFrom('보고서 쓰기', { kind: 'task', id: 't1' })
    assert.equal(started, true); assert.equal(ra.active.value?.id, active.id); assert.equal(ra.active.value.title, '보고서 쓰기')
    assert.equal(ra.records.value[0].id, active.id)
  } finally { a.stop(); globalThis.fetch = original; session.userId = undefined; await nextTick() }
})

test('로그아웃이면 서버 기록이 없으므로 기록 바도 없다(시연 기록을 서버 기록처럼 보이지 않는다)', async () => {
  const { useRecording } = await load('features/recording/useRecording.js')
  const { effectScope } = await import('vue')
  const a = effectScope(); const r = a.run(() => useRecording())
  assert.equal(r.active.value, null); assert.equal(r.loaded.value, false)
  a.stop()
  assert.doesNotMatch(await render('shell/AppNav.vue', { recording: null, elapsed: '' }, '/tasks'), /tb-recording/)
})

test('기록 바: recording이 없으면 그리지 않고, 정지 버튼 이름과 영역 이름이 있고, 일시정지는 그렇게 쓴다', async () => {
  assert.doesNotMatch(await render('design-system/components/TbRecordingBar.vue', { recording: null, elapsed: '' }), /tb-recording/)
  const h = await render('design-system/components/TbRecordingBar.vue', { recording: { title: '긴 제목의 기획 회의', startedAt: '2026-12-18T09:00:00Z' }, elapsed: '1:02:03' })
  assert.match(h, /<section[^>]*class="tb-recording"[^>]*data-placement="bar"[^>]*aria-label="기록 중"/)
  assert.match(h, /<button[^>]*data-variant="record"[^>]*>[\s\S]*기록 종료[\s\S]*<\/button>/)
  assert.match(h, /class="tb-recording-dot" aria-hidden="true"/)
  assert.match(h, /긴 제목의 기획 회의/)
  const chip = await render('design-system/components/TbRecordingBar.vue', { recording: { title: '집중', startedAt: '2026-12-18T09:00:00Z', state: 'PAUSED' }, elapsed: '05:00', placement: 'chip' })
  assert.match(chip, /data-placement="chip"/); assert.match(chip, />일시정지</); assert.doesNotMatch(chip, />기록 중</)
})

test('기록 바는 오늘(/)에서 숨고 다른 화면에서는 탭 바 위·헤더 칩에 같은 제목으로 보인다', async () => {
  const props = { recording: { id: 'r1', title: '기획 회의', startedAt: '2026-12-18T09:00:00Z' }, elapsed: '12:03' }
  const navTasks = await render('shell/AppNav.vue', props, '/tasks')
  assert.match(navTasks, /<section[^>]*data-placement="bar"[\s\S]*기획 회의[\s\S]*<\/section>(<!--\]-->)?<nav class="app-tabbar"/)
  assert.doesNotMatch(await render('shell/AppNav.vue', props, '/'), /tb-recording/)
  const headTasks = await render('shell/AppHeader.vue', props, '/tasks')
  assert.match(headTasks, /data-placement="chip"[\s\S]*기획 회의/)
  assert.doesNotMatch(await render('shell/AppHeader.vue', props, '/'), /tb-recording/)
  // 기록 바가 있어도 더보기 배지 자리는 그대로다
  assert.match(navTasks, /class="tab-item"[^>]*href="\/more"|href="\/more"[^>]*class="tab-item/)
})

test('기록 바 배치: 탭 바와 같은 흐름 안(order)이라 본문을 가리지 않고, 600 이상은 칩만 보인다. 신호색은 모양·글자와 함께', () => {
  const css = read('design-system/layout.css')
  assert.match(css, /\.app-shell > \.tb-recording\[data-placement="bar"\]\s*\{[^}]*order:\s*1/)
  assert.match(css, /\.app-shell \.tb-recording\[data-placement="chip"\]\s*\{\s*display:\s*none/)
  assert.match(css, /@media \(min-width: 600px\)[\s\S]*\.app-shell > \.tb-recording\[data-placement="bar"\]\s*\{\s*display:\s*none[\s\S]*\.app-shell \.tb-recording\[data-placement="chip"\]\s*\{\s*display:\s*flex/)
  const bar = read('design-system/components/TbRecordingBar.vue')
  // 토큰만: hex 없음, px은 1px·2px만
  assert.doesNotMatch(bar, /#[0-9a-fA-F]{3,8}\b/)
  assert.deepEqual([...new Set([...bar.matchAll(/\b(\d+)px\b/g)].map((m) => m[1]))].filter((n) => n !== '1' && n !== '2'), [])
  // 움직임이 없다(맥동 없음): 동작 줄이기 설정과 무관하게 멈춰 있다
  assert.doesNotMatch(bar, /animation|@keyframes/)
})

test('App: R은 로그아웃·기록 중·그 밖을 가르고, 기록 바·칩의 정지와 같은 함수로 멈추며, 경과는 알리지 않는다', () => {
  const a = read('App.vue')
  assert.match(a, /case 'record':[\s\S]*if \(!session\.userId\) loginSheet\.value = true[\s\S]*else if \(recording\.value \|\| recordingPending\.value\?\.kind === 'finish'\) stopRecording\(\)[\s\S]*else router\.push/)
  assert.match(a, /<AppNav :recording="recording" :elapsed="recordingElapsed" @stop-recording="stopRecording" \/>/)
  assert.match(a, /<AppHeader [^\n]*:recording="recording" :elapsed="recordingElapsed"[^\n]*@stop-recording="stopRecording"/)
  assert.match(a, /<p class="sr-only" role="status">\{\{ recordingAnnounce \}\}<\/p>/)
  assert.match(a, /로그인하면 기록을 계정에 저장할 수 있어요\./); assert.match(a, /to="\/auth\/login"/)
  // 로그인 화면으로 가면 시트를 닫는다(로그인 뒤 다시 열리지 않게)
  assert.match(a, /watch\(\(\) => route\.path, \(\) => \{ loginSheet\.value = false \}\)/)
})

test('서버 렌더(SSR)는 마운트하지 않으므로 컴포넌트 안의 useRecording이 1초 타이머를 만들지 않는다(RootApp SSR 시험이 끝나지 않던 문제)', async () => {
  const { useRecording } = await load('features/recording/useRecording.js')
  const { createSSRApp, h } = await import('vue')
  const { renderToString } = await import('vue/server-renderer')
  const realSetInterval = globalThis.setInterval
  let made = 0
  globalThis.setInterval = (...args) => { made += 1; return realSetInterval(...args) }
  try {
    const html = await renderToString(createSSRApp({ setup() { const r = useRecording(); return () => h('p', r.active.value ? 'on' : 'off') } }))
    assert.equal(html, '<p>off</p>'); assert.equal(made, 0)
  } finally { globalThis.setInterval = realSetInterval }
})
