// 기록 상태 한 벌 공유(사용자 수·타이머 정리·계정 분리)와 기록 중 표시(TbRecordingBar)·R 단축키를 검사한다(T5d).
import test, { before, after, mock } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startSsr, stopSsr, load, render, mount } from './helpers/ssr.mjs'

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
test('기록 바: 기록 중 글자·경과·정지(secondary 변형, 명세 10-6)', async () => {
  const h = await render('design-system/components/TbRecordingBar.vue', { recording: { title: '집중', startedAt: '2026-12-18T09:00:00Z' }, elapsed: '00:12:03' })
  assert.match(h, />기록 중</); assert.match(h, /class="num"[^>]*>00:12:03/); assert.match(h, /data-variant="secondary"/); assert.doesNotMatch(h, /data-variant="record"/)
})
test('App: R은 기록 중이면 멈추고, 아니면 오늘로 가서 기록 입력에 포커스, 로그아웃이면 로그인 시트', () => {
  const a = read('App.vue'); assert.match(a, /case 'record'/); assert.match(a, /router\.push\(\{ path: '\/', query: \{ record: '1' \} \}\)/); assert.match(a, /<TbBottomSheet[^>]*:open="loginSheet"/)
})

test('사용자 수 2 → 1 → 0: 기록 중일 때 마지막 화면이 사라질 때만 1초 타이머를 멈춘다', async () => {
  const { useRecording } = await load('features/recording/useRecording.js')
  const { effectScope } = await import('vue')
  mock.timers.enable({ apis: ['setInterval', 'Date'], now: Date.parse('2026-12-18T09:00:00Z') })
  try {
    const a = effectScope(), b = effectScope()
    const ra = a.run(() => useRecording()); b.run(() => useRecording())
    ra.active.value = { id: 't1', title: '집중', state: 'RUNNING', startedAt: '2026-12-18T09:00:00Z' }
    const start = ra.serverNow.value
    mock.timers.tick(1000); assert.equal(ra.serverNow.value - start, 1000)
    a.stop(); mock.timers.tick(1000); assert.equal(ra.serverNow.value - start, 2000, '하나가 남아 있으면 계속 간다')
    b.stop(); mock.timers.tick(5000); assert.equal(ra.serverNow.value - start, 2000, '0이 되면 clearInterval')
    // 다시 쓰기 시작하면 지금 시각부터 다시 간다
    const c = effectScope(); c.run(() => useRecording())
    assert.equal(ra.serverNow.value - start, 7000); mock.timers.tick(1000); assert.equal(ra.serverNow.value - start, 8000)
    c.stop(); ra.active.value = null
  } finally { mock.timers.reset() }
})

test('1초 타이머는 기록이 없으면(로그아웃 포함) 돌지 않고, 기록이 생기면 돌고, 끝나면 멈춘다', async () => {
  const { useRecording } = await load('features/recording/useRecording.js')
  const { effectScope } = await import('vue')
  mock.timers.enable({ apis: ['setInterval', 'Date'], now: Date.parse('2026-12-18T10:00:00Z') })
  try {
    const a = effectScope(); const r = a.run(() => useRecording())
    const start = r.serverNow.value
    mock.timers.tick(5000); assert.equal(r.serverNow.value - start, 0, '기록이 없으면 멈춰 있다')
    r.active.value = { id: 't2', title: '집중', state: 'RUNNING', startedAt: '2026-12-18T10:00:00Z' }
    assert.equal(r.serverNow.value - start, 5000, '기록이 생기면 지금 시각으로 맞춘다')
    mock.timers.tick(2000); assert.equal(r.serverNow.value - start, 7000)
    r.active.value = null
    mock.timers.tick(3000); assert.equal(r.serverNow.value - start, 7000, '기록이 끝나면 멈춘다')
    a.stop()
  } finally { mock.timers.reset() }
})

// 서버 가짜: 요청을 보낸 순간의 로그인 계정으로 답한다. gate[계정]을 걸면 그 계정의 /current 응답을 붙잡아 둔다.
function fakeServer(session) {
  const server = { current: 0, starts: 0, active: {}, gate: {}, finished: [] }
  const json = (data, status = 200) => ({ status, ok: status < 400, json: async () => ({ success: status < 400, data }) })
  globalThis.fetch = async (url, options = {}) => {
    const user = session.userId
    if (url.endsWith('/api/planner/recordings/current')) {
      server.current += 1
      // 응답 내용은 요청한 순간의 서버 상태다(늦게 도착해도)
      const snapshot = server.active[user] ?? null
      await server.gate[user]
      return json({ active: snapshot, serverTime: new Date().toISOString() })
    }
    if (url.endsWith('/api/planner/recordings') && (options.method ?? 'GET') === 'GET') return json(server.active[user] ? [server.active[user]] : [])
    const finish = url.match(/\/api\/planner\/recordings\/([^/]+)\/finish$/)
    if (finish) { const done = { ...server.active[user], state: 'COMPLETED', endedAt: JSON.parse(options.body).endedAt }; server.active[user] = null; server.finished.push(done.id); return json(done) }
    if (url.endsWith('/api/planner/recordings/start')) { server.starts += 1; const body = JSON.parse(options.body); return json(server.active[user] = { id: body.requestId, title: body.title, state: 'RUNNING', startedAt: new Date().toISOString(), version: 1 }) }
    return json(null, 404)
  }
  return server
}

test('화면이 들어올 때마다 서버를 다시 읽는다(읽는 중이면 그 응답을 쓴다). 쓰는 화면이 없으면 읽지 않고, 로그아웃 뒤 로그인하면 다시 읽는다', async () => {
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
    assert.equal(server.current, 1, '동시에 들어온 두 화면은 읽는 중인 응답 하나를 같이 쓴다'); assert.equal(ra.active.value?.id, 'a1'); assert.equal(ra.loaded.value, true)
    // 다른 기기에서 끝냈다: 다음 화면이 들어오면 다시 읽어 막대가 사라진다
    server.active.A = null
    const c = effectScope(); const rc = c.run(() => useRecording()); await settle()
    assert.equal(server.current, 2, '두 번째 화면이 들어오면 다시 읽는다'); assert.equal(rc.active.value, null)
    a.stop(); b.stop()
    session.userId = undefined; await nextTick(); await settle()
    assert.equal(rc.active.value, null); assert.equal(rc.loaded.value, false)
    server.active.A = { id: 'a2', title: 'A의 새 기록', state: 'RUNNING', startedAt: '2026-12-18T09:30:00Z', version: 1 }
    session.userId = 'A'; await nextTick(); await settle()
    assert.equal(server.current, 3, '로그아웃 뒤 로그인하면 다시 부른다'); assert.equal(rc.active.value?.id, 'a2')
    c.stop()
  } finally { globalThis.fetch = original; session.userId = undefined; await nextTick() }
})

test('관리자 창을 오가듯 사용자 수가 1 → 0 → 1이 되면 다시 읽고, 그 전에 보낸 늦은 응답은 버린다', async () => {
  const { useRecording } = await load('features/recording/useRecording.js')
  const { session } = await load('features/auth/session.js')
  const { effectScope, nextTick, watch } = await import('vue')
  const original = globalThis.fetch
  const server = fakeServer(session)
  server.active.A = { id: 'old', title: '예전 기록', state: 'RUNNING', startedAt: '2026-12-18T08:00:00Z', version: 1 }
  let release
  server.gate.A = new Promise((resolve) => { release = resolve })
  try {
    session.userId = 'A'; await nextTick()
    const app = effectScope(); app.run(() => useRecording()); await settle()
    app.stop()
    server.gate.A = undefined; server.active.A = { id: 'new', title: '새 기록', state: 'RUNNING', startedAt: '2026-12-18T09:00:00Z', version: 1 }
    const back = effectScope(); const r = back.run(() => useRecording()); await settle()
    assert.equal(server.current, 2); assert.equal(r.active.value?.id, 'new')
    const seen = []
    back.run(() => watch(() => r.active.value?.id ?? null, (id) => seen.push(id), { flush: 'sync' }))
    release(); await settle(); await settle()
    assert.equal(r.active.value?.id, 'new'); assert.deepEqual(seen, [], '늦은 응답(old)이 덮어쓰지 않는다')
    back.stop()
  } finally { globalThis.fetch = original; session.userId = undefined; await nextTick() }
})

test('화면이 들어오면 앞 화면의 저장 안내(saved)를 지운다', async () => {
  const { useRecording } = await load('features/recording/useRecording.js')
  const { session } = await load('features/auth/session.js')
  const { effectScope, nextTick } = await import('vue')
  const original = globalThis.fetch
  const server = fakeServer(session)
  server.active.A = { id: 's1', title: '집중', state: 'RUNNING', startedAt: '2026-12-18T09:00:00Z', version: 1 }
  const a = effectScope()
  try {
    session.userId = 'A'; await nextTick()
    const ra = a.run(() => useRecording()); await settle()
    await ra.finish(); assert.equal(ra.saved.value?.id, 's1')
    const b = effectScope(); b.run(() => useRecording()); await settle()
    assert.equal(ra.saved.value, null)
    b.stop()
  } finally { a.stop(); globalThis.fetch = original; session.userId = undefined; await nextTick() }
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

test('첫 읽기(기록 없음)가 도착하기 전에 할 일에서 시작한 기록은 늦은 응답에 지워지지 않는다', async () => {
  const { useRecording, startRecordingFrom } = await load('features/recording/useRecording.js')
  const { session } = await load('features/auth/session.js')
  const { effectScope, nextTick, watch } = await import('vue')
  const original = globalThis.fetch
  const server = fakeServer(session)
  let release
  server.gate.A = new Promise((resolve) => { release = resolve })
  const a = effectScope()
  try {
    session.userId = 'A'; await nextTick()
    const ra = a.run(() => useRecording()); await settle()
    server.gate.A = undefined
    const { active } = await startRecordingFrom('보고서 쓰기', { kind: 'task', id: 't9' })
    await settle()
    const seen = []
    a.run(() => watch(() => ra.active.value?.id ?? null, (id) => seen.push(id), { flush: 'sync' }))
    release(); await settle(); await settle()
    assert.equal(ra.active.value?.id, active.id); assert.deepEqual(seen, [])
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
  assert.match(h, /<button[^>]*data-variant="secondary"[^>]*>[\s\S]*기록 종료[\s\S]*<\/button>/)
  assert.match(h, /class="tb-recording-dot" aria-hidden="true"/)
  assert.match(h, /긴 제목의 기획 회의/)
  const chip = await render('design-system/components/TbRecordingBar.vue', { recording: { title: '집중', startedAt: '2026-12-18T09:00:00Z', state: 'PAUSED' }, elapsed: '05:00', placement: 'chip' })
  assert.match(chip, /data-placement="chip"/); assert.match(chip, />일시정지</); assert.doesNotMatch(chip, />기록 중</)
  // 최종 리뷰 A M6: 영역 이름도 보이는 상태와 같다(일시정지면 "기록 중"이라 읽지 않는다)
  assert.match(chip, /<section[^>]*aria-label="일시정지"/); assert.doesNotMatch(chip, /aria-label="기록 중"/)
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
  assert.match(a, /case 'record':[\s\S]*if \(!session\.userId\) loginSheet\.value = true[\s\S]*else if \(recording\.value \|\| recordingPending\.value\?\.kind === 'finish'\) confirmStopRecording\(\)[\s\S]*else router\.push/)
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

// App.vue를 서버 렌더로 띄워(setupState) 셸의 기록 동작을 직접 부른다. 공유 상태는 effectScope로 먼저 불러 둔다.
async function appWithRecording(url, active) {
  const { useRecording } = await load('features/recording/useRecording.js')
  const { session } = await load('features/auth/session.js')
  const { effectScope, nextTick } = await import('vue')
  const server = fakeServer(session)
  server.active.A = active
  session.userId = 'A'; await nextTick()
  const scope = effectScope(); const r = scope.run(() => useRecording()); await settle()
  const { vm, html } = await mount('App.vue', {}, url)
  return { vm, html, r, scope, server, session }
}
const keyR = () => ({ key: 'r', code: 'KeyR', target: { tagName: 'BODY' }, repeat: false, defaultPrevented: false, preventDefault() {} })
const fakeDocument = () => ({ activeElement: null, body: {}, getElementById: () => null })

test('App(라우트): 채팅은 본문 맨 위 칩, 다른 화면은 헤더 칩·탭 바 위 막대 하나씩, 오늘(/)은 없음', async () => {
  const original = globalThis.fetch
  const { nextTick } = await import('vue')
  const rec = { id: 'c1', title: '채팅 중 기록', state: 'RUNNING', startedAt: '2026-12-18T09:00:00Z', version: 1 }
  const { scope, session } = await appWithRecording('/chat', rec)
  try {
    const chat = await render('App.vue', {}, '/chat')
    assert.equal((chat.match(/data-placement="chip"/g) || []).length, 1); assert.match(chat, /<main[^>]*class="chat-shell"[^>]*>(?:<!--[\s\S]*?-->)?<section class="tb-recording chat-recording" data-placement="chip"[\s\S]*?채팅 중 기록/)
    assert.equal((chat.match(/data-placement="bar"/g) || []).length, 1)
    const tasks = await render('App.vue', {}, '/tasks')
    assert.equal((tasks.match(/data-placement="chip"/g) || []).length, 1); assert.doesNotMatch(tasks, /chat-recording/)
    assert.equal((tasks.match(/data-placement="bar"/g) || []).length, 1)
    assert.doesNotMatch(await render('App.vue', {}, '/'), /tb-recording/)
  } finally { scope.stop(); globalThis.fetch = original; session.userId = undefined; await nextTick() }
})

test('App: 계정이 바뀌면 이전 계정의 종료 알림·오류가 보이지 않는다', async () => {
  const original = globalThis.fetch, originalDocument = globalThis.document
  const { nextTick } = await import('vue')
  const { vm, scope, session } = await appWithRecording('/tasks', { id: 'n1', title: 'A만 아는 제목', state: 'RUNNING', startedAt: '2026-12-18T09:00:00Z', version: 1 })
  try {
    globalThis.document = fakeDocument()
    await vm.stopRecording()
    assert.match(vm.recordingAnnounce, /A만 아는 제목 .*저장했어요/)
    vm.recordingNotice = { owner: 'A', announce: vm.recordingAnnounce, error: 'A의 오류' }
    assert.equal(vm.recordingStopError, 'A의 오류')
    session.userId = 'B'; await nextTick()
    assert.equal(vm.recordingAnnounce, ''); assert.equal(vm.recordingStopError, '')
  } finally { globalThis.document = originalDocument; scope.stop(); globalThis.fetch = original; session.userId = undefined; await nextTick() }
})

test('App: R(기록 중)은 먼저 묻는다. 취소하면 그대로, 확인하면 끝낸다', async () => {
  const original = globalThis.fetch, originalDocument = globalThis.document
  const { nextTick } = await import('vue')
  const { confirmState } = await load('design-system/components/tbConfirm.js')
  const { vm, r, scope, server, session } = await appWithRecording('/tasks', { id: 'k1', title: '키로 멈출 기록', state: 'RUNNING', startedAt: '2026-12-18T09:00:00Z', version: 1 })
  try {
    globalThis.document = fakeDocument()
    vm.onShortcut(keyR()); await settle()
    assert.equal(confirmState.open, true); assert.equal(confirmState.opts.title, '기록을 멈출까요?'); assert.equal(confirmState.opts.confirmLabel, '기록 종료')
    confirmState.resolve(false); await settle()
    assert.deepEqual(server.finished, []); assert.equal(r.active.value?.id, 'k1')
    vm.onShortcut(keyR()); await settle()
    confirmState.resolve(true); await settle(); await settle()
    assert.deepEqual(server.finished, ['k1']); assert.equal(r.active.value, null)
  } finally { globalThis.document = originalDocument; scope.stop(); globalThis.fetch = original; session.userId = undefined; await nextTick() }
})

test('App: 검색·만들기 단축키는 화면 밖으로 밀린 헤더 버튼으로 포커스를 옮기지 않는다(보던 위치 유지)', async () => {
  const original = globalThis.fetch, originalDocument = globalThis.document
  const { nextTick } = await import('vue')
  const { vm, scope, session } = await appWithRecording('/tasks', null)
  try {
    let focused = 0, top = -120
    const body = {}
    globalThis.document = { ...fakeDocument(), body, activeElement: body, querySelector: () => ({ focus: () => { focused += 1 }, getBoundingClientRect: () => ({ top }) }) }
    const press = (key) => vm.onShortcut({ ...keyR(), key, code: '' })
    press('/'); press('n')
    assert.equal(focused, 0, '포커스를 옮기면 본문이 맨 위로 스크롤된다')
    top = 24; press('/')
    assert.equal(focused, 1, '보이는 버튼이면 닫을 때 그 버튼으로 돌아가게 포커스를 둔다')
  } finally { globalThis.document = originalDocument; scope.stop(); globalThis.fetch = original; session.userId = undefined; await nextTick() }
})

test('App: 멈추는 길(막대·칩·R)은 기록이 없으면 새 기록을 시작하지 않는다', async () => {
  const original = globalThis.fetch
  const { nextTick } = await import('vue')
  const { vm, r, scope, server, session } = await appWithRecording('/tasks', null)
  try {
    assert.equal(await vm.stopRecording(), undefined)
    assert.equal(server.starts, 0); assert.deepEqual(server.finished, [])
    // 시작을 시도하지도 않는다(toggle은 제목 없이 start를 불러 오류 문구를 남겼다)
    assert.equal(r.error.value, ''); assert.equal(r.pending.value, null); assert.equal(vm.recordingStopError, '')
  } finally { scope.stop(); globalThis.fetch = original; session.userId = undefined; await nextTick() }
})
