// 오늘 화면(T6, IA 12-1): 계획·실제 타임라인을 플래너 일간과 같이 쓰고, 지금선·기록 입력·?record=1 포커스, 시연 위젯 제거와 저장된 배치 이관을 검사한다.
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parse } from '@vue/compiler-sfc'
import { startSsr, stopSsr, load, render } from './helpers/ssr.mjs'

const read = (path) => readFileSync(new URL('../src/' + path, import.meta.url), 'utf8')
const style = (path) => parse(read(path)).descriptor.styles.map((s) => s.content).join('\n')
before(startSsr)
after(stopSsr)

// ── 브리프 테스트 ──
test('오늘은 계획·실제를 한 눈금에, 색 말고 글자·무늬로도 구분한다', async () => {
  const h = await render('features/planner/DayTimeline.vue', { date: '2026-12-18', blocks: [], records: [], nowMinutes: 600, filter: 'all', fullDay: false })
  assert.match(h, />계획</); assert.match(h, />실제</)
  const css = style('features/planner/DayTimeline.vue'); assert.match(css, /\.tl-plan[^}]*border-style:\s*dashed/); assert.match(css, /\.tl-now[^}]*var\(--c-signal\)/)
})
test('오늘 화면은 시연 상수와 갓생 점수를 쓰지 않고, 기록은 useRecording에 연결한다', () => {
  const v = read('views/home/HomeView.vue')
  for (const s of ['CATEGORIES', 'WEEKDAYS', 'PLAN_ACTUAL', 'godlifeScore', 'sample-label']) assert.ok(!v.includes(s), s)
  assert.match(v, /useRecording\(\)/); assert.match(v, /<DayTimeline/); assert.match(v, /<QuickCapture /); assert.match(v, /route\.query\.record/)
})
test('플래너 일간도 같은 타임라인을 쓰고 ?date=·?recording=을 유지한다', () => {
  const p = read('views/planner/PlannerDailyView.vue'); assert.match(p, /<DayTimeline/); assert.match(p, /useDayData\(/); assert.match(p, /route\.query\.date/); assert.match(p, /route\.query\.recording/); assert.doesNotMatch(p, /function blockStyle/)
})
test('저장된 옛 위젯 id는 걸러진다', async () => {
  localStorage.setItem('timeflow.dashboard.v3', JSON.stringify([{ id: 'focusTime', visible: true }, { id: 'routine', visible: true }]))
  const { dashboardState } = await load('store/dashboard.js?t=' + Date.now()); assert.ok(!dashboardState.layout.some(w => w.id === 'focusTime')); assert.ok(dashboardState.layout.some(w => w.id === 'routine'))
})

// ── 보강 ──
test('저장된 배치가 지운 위젯만 가졌으면 기본 배치로 시작하고, 기본 배치·카탈로그에 시연 위젯이 없다', async () => {
  const REMOVED = ['focusTime', 'categoryDonut', 'weekdayBar', 'planVsActual', 'godlifeScore', 'dday']
  localStorage.setItem('timeflow.dashboard.v3', JSON.stringify([{ id: 'godlifeScore', size: 'sm', visible: true }, { id: 'dday', size: 'md', visible: true }]))
  const m = await load('store/dashboard.js?only-removed=' + Date.now())
  assert.deepEqual(m.dashboardState.layout, m.templateFor())
  for (const id of REMOVED) { assert.equal(m.WIDGET_CATALOG[id], undefined, id); assert.ok(!m.DEFAULT_LAYOUT.some((w) => w.id === id), id) }
  // 남긴 위젯은 실제 저장소를 읽는다(커리어·루틴·할 일·일정·연속 기록)
  assert.deepEqual(Object.keys(m.WIDGET_CATALOG).sort(), ['career', 'events', 'eventsCount', 'routine', 'routineRate', 'streak', 'tasksProgress'])
})

test('지금 위치(nowMinutes): 그 날짜의 하루 범위 안일 때만 그 날 0시부터 분, 다른 날은 null', async () => {
  const { nowMinutes } = await load('features/planner/dayData.js')
  const at = (s) => +new Date(s)
  assert.equal(nowMinutes('2026-12-18', 0, at('2026-12-18T23:59:00')), 1439)
  assert.equal(nowMinutes('2026-12-18', 0, at('2026-12-18T00:00:00')), 0)
  assert.equal(nowMinutes('2026-12-17', 0, at('2026-12-18T10:00:00')), null)
  assert.equal(nowMinutes('2026-12-19', 0, at('2026-12-18T10:00:00')), null)
  // 하루 시작이 4시면 새벽 1시 30분은 전날 하루의 끝(전날 0시부터 25시간 30분)이다
  assert.equal(nowMinutes('2026-12-17', 4, at('2026-12-18T01:30:00')), 1530)
  assert.equal(nowMinutes('2026-12-18', 4, at('2026-12-18T01:30:00')), null)
})

test('타임라인: 계획·실제를 시작 시각 순 목록(<ol>)으로 읽히고, 항목마다 "계획:"·"실제:"와 시각, 계획 블록은 글자로 구분한다', async () => {
  const blocks = [{ id: 'b1', title: '템플릿 블록', startTime: '13:00', endTime: '14:00' }]
  const events = [{ occurrenceKey: 'e1', title: '기획 회의', startDate: '2026-12-18', endDate: '2026-12-18', startTime: '09:00', endTime: '10:30' }]
  const records = [{ id: 'r1', title: '보고서 작성', state: 'COMPLETED', startedAt: new Date('2026-12-18T09:10:00').toISOString(), endedAt: new Date('2026-12-18T10:20:00').toISOString(), pauses: [] }]
  const h = await render('features/planner/DayTimeline.vue', { date: '2026-12-18', blocks, events, records, nowMinutes: null, filter: 'all', fullDay: false })
  const ol = h.slice(h.indexOf('<ol'), h.indexOf('</ol>'))
  assert.ok(ol.length > 0, 'ol이 있다')
  const order = ['계획: 09:00–10:30', '실제: 09:10–10:20', '계획 블록: 13:00–14:00'].map((s) => ol.indexOf(s))
  assert.ok(order.every((i) => i >= 0), JSON.stringify(order)); assert.deepEqual([...order].sort((a, b) => a - b), order)
  assert.match(ol, /class="tl-item tl-plan"/); assert.match(ol, /class="tl-item tl-actual"/); assert.match(ol, /class="tl-item tl-plan tl-plan-block"/)
  assert.match(ol, /<span class="tl-text" aria-hidden="true"><small class="tl-tag">블록<\/small>/)
  // 지금선이 없으면(다른 날) 그리지 않는다. 위치는 사용자 정의 속성만 인라인으로 둔다
  assert.doesNotMatch(h, /tl-now/)
  assert.doesNotMatch(h, /style="[^"]*(top|height|display):/)
  assert.match(h, /style="--tl-start:[^"]*--tl-span:/)
  // 필터: 계획만이면 실제 항목·레인 머리가 없다
  const planOnly = await render('features/planner/DayTimeline.vue', { date: '2026-12-18', blocks, events, records, nowMinutes: 600, filter: 'plan', fullDay: false })
  assert.doesNotMatch(planOnly, /tl-actual/); assert.doesNotMatch(planOnly, />실제</); assert.match(planOnly, /class="tl-now"[^>]*aria-hidden="true"/)
})

test('타임라인 CSS: 실제는 ink 채움 실선, 지금선은 canvas 띠, 새 토큰만 쓴다', () => {
  const css = style('features/planner/DayTimeline.vue')
  assert.match(css, /\.tl-actual[^}]*background:\s*var\(--c-ink\)/)
  assert.match(css, /\.tl-plan[^}]*var\(--c-plan\)/)
  assert.match(css, /\.tl-now[^}]*var\(--c-canvas\)/)
  assert.doesNotMatch(css, /#[0-9a-fA-F]{3,8}\b/); assert.doesNotMatch(css, /var\(--(space|color|radius|type)-/)
  assert.match(read('features/planner/DayTimeline.vue'), /<script setup>\n\/\/ /, '한 줄 한국어 머리 주석')
  assert.match(read('features/planner/dayData.js'), /^\/\/ /, '한 줄 한국어 머리 주석')
})

test('오늘 화면 구성: 화면 머리 h1, 날짜 이동, 지금 시각(display·num), 세그먼트, 기록 버튼(record), 하루 마무리 링크', () => {
  const v = read('views/home/HomeView.vue')
  assert.match(v, /<TbPageHeader :title="tr\('오늘'\)"/)
  assert.match(v, /query: \{ date: /)
  assert.match(v, /class="num today-clock"/); assert.match(style('views/home/HomeView.vue'), /\.today-clock[^}]*var\(--t-display-size\)/)
  assert.match(v, /<TbSegmented v-model="filter"/)
  assert.match(v, /<TbButton[^>]*variant="record"[^>]*>\{\{ pending \? tr\('기록 저장 다시 시도'\) : tr\('지금부터 기록'\) \}\}/)
  assert.match(v, /path: '\/planner\/daily', query: \{ date: /)
  // 기록 중이면 기록 버튼 대신 기록 막대 하나(신호색 면 하나)
  assert.match(v, /<TbRecordingBar v-if="recording"[^>]*placement="bar"/)
  assert.match(v, /v-else[^>]*class="today-record"/)
  // 로그아웃 상태의 "먼저 로그인해주세요" 오류를 아무 행동 없이 보이지 않는다
  assert.match(v, /recordError && session\.userId/)
  // 한 화면 공용 알림 영역 원칙: 오늘 화면은 role="status"를 새로 두지 않는다
  assert.doesNotMatch(v, /role="status"/)
  assert.match(style('views/home/HomeView.vue'), /@media \(min-width: 1200px\)[^}]*\{[^}]*grid-template-columns:\s*minmax\(0, 8fr\) minmax\(0, 4fr\)/)
})

test('오늘(/) 라우트는 본문 h1을 쓰고(ownHeading), 상단 바는 제목·눈썹·설명을 그리지 않는다', () => {
  assert.match(read('router/index.js'), /item\.path === '\/' \? \{ ownHeading: true \} : \{\}/)
  assert.match(read('shell/AppHeader.vue'), /<template v-if="!route\.meta\.ownHeading">\s*<p v-if="pageGroup" class="eyebrow">/)
})

test('?record=1이면 기록 입력에 포커스하고 주소에서 뗀다. 입력은 불러오는 중에도 막지 않는다', () => {
  const v = read('views/home/HomeView.vue')
  assert.match(v, /watch\(\(\) => route\.query\.record/)
  assert.match(v, /recordInput\.value\?\.focus\(\)/)
  assert.match(v, /router\.replace\(/)
  const input = v.match(/<input id="today-record-title"[^>]*>/)?.[0] ?? ''
  assert.ok(input, '기록 입력이 있다'); assert.doesNotMatch(input, /recordBusy/)
})

test('플래너 일간: 기록 중이면 자기 기록 버튼을 숨겨 셸 기록 표시 하나만 신호색이다', () => {
  const p = read('views/planner/PlannerDailyView.vue')
  assert.match(p, /<button v-if="!recording" type="submit" class="record"/)
  assert.doesNotMatch(p, /record-on/)
  assert.doesNotMatch(p, /class="record-status"/)
})

test('자정을 넘는 실제 기록은 두 날짜 타임라인에 모두 보이고(잘라서), 시각 글자는 원래 시작·끝이다', async () => {
  // 이 브라우저(테스트 프로세스) 시간대 기준이다. TZ를 바꿔 돌려도 같아야 한다
  const records = [{ id: 'm1', title: '야간 작업', state: 'COMPLETED', startedAt: new Date('2026-12-17T23:30:00').toISOString(), endedAt: new Date('2026-12-18T00:30:00').toISOString(), pauses: [] }]
  for (const date of ['2026-12-17', '2026-12-18']) {
    const h = await render('features/planner/DayTimeline.vue', { date, blocks: [], events: [], records, nowMinutes: null, filter: 'all', fullDay: true })
    assert.match(h, /실제: 23:30–00:30 야간 작업/, date)
    // 하루 24시간 중 30분 = 2.0833% 높이로 잘린다(그 날짜 밖은 그리지 않는다)
    assert.match(h, /--tl-span:2\.08\d*%/, date)
  }
  // 다음 날에는 맨 위(0%)부터, 전날에는 23:30(97.9%)부터
  assert.match(await render('features/planner/DayTimeline.vue', { date: '2026-12-18', records, fullDay: true }), /--tl-start:0%/)
  assert.match(await render('features/planner/DayTimeline.vue', { date: '2026-12-17', records, fullDay: true }), /--tl-start:97\.91\d*%/)
})

test('실제 기록을 아직 못 읽었으면(loading) 타임라인은 "없어요"라고 말하지 않는다', async () => {
  const empty = '이 날짜에 계획한 일과 실제 기록이 없어요'
  assert.match(await render('features/planner/DayTimeline.vue', { date: '2026-12-18' }), new RegExp(empty))
  assert.doesNotMatch(await render('features/planner/DayTimeline.vue', { date: '2026-12-18', loading: true }), new RegExp(empty))
  assert.match(read('views/planner/PlannerDailyView.vue'), /<DayTimeline [^>]*:loading="!!session\.userId && !recordLoaded"/)
})

test('오늘 화면: 기록을 못 읽으면 명시한 제목·본문의 오류 상태와 다시 시도, 시작은 셸 공용 알림 영역에 알린다', () => {
  const v = read('views/home/HomeView.vue')
  const stateView = v.match(/<TbStateView [^>]*\/>/)?.[0] ?? ''
  assert.match(stateView, /v-if="recordsFailed" state="error" :title="tr\('실제 기록을 불러오지 못했어요'\)" :body="tr\('연결을 확인한 뒤 다시 시도해 주세요'\)" :action="\{ label: tr\('다시 시도'\), onClick: refreshRecords \}"/)
  // 이 화면은 쓰던 내용을 보관하지 않으므로 TbStateView 기본 본문("…그대로 있어요")을 쓰지 않는다
  assert.doesNotMatch(v, /그대로 있어요/)
  assert.match(v, /const recordsUnknown = computed\(\(\) => !!session\.userId && !recordLoaded\.value\)/)
  assert.match(v, /<DayTimeline [^>]*:loading="recordsUnknown"/)
  // 기록 버튼 옆 오류는 읽은 뒤의 시작·종료 실패만(못 읽은 오류는 위 상태 보기 하나가 말한다)
  assert.match(v, /<p v-if="recordError && session\.userId && recordLoaded" id="today-record-error"/)
  assert.match(v, /recordingShell\?\.started\(result\)/)
  assert.match(read('views/planner/PlannerDailyView.vue'), /recordingShell\?\.started\(result\)/)
  assert.match(read('App.vue'), /provide\('recordingShell', \{ stop: stopRecording, started: announceStart,/)
  assert.match(read('App.vue'), /tr\('\{title\} 기록을 시작했어요\.', \{ title: row\.title \}\)/)
  // <time>의 기계 값은 지금의 달력 날짜(하루 시작 시각 뒤 새벽에는 보이는 날짜와 다르다)
  assert.match(v, /:datetime="clockIso"/)
})
