// 오늘·지금 선·실제 기록 자리·시각 표시가 계정 시간대와 하루 시작 시각을 따르는지 검사한다(IMP-066 (2), DEC-163).
import test, { before, after, mock } from 'node:test'
import { readFileSync } from 'node:fs'
import { effectScope, nextTick } from 'vue'
import assert from 'node:assert/strict'
import { startSsr, stopSsr, load, mount, render } from './helpers/ssr.mjs'

before(startSsr)
after(stopSsr)

const HOUR = 3600000

/** 브라우저 시간대를 바꾸고 계정 시간대·하루 시작을 넣은 채 실행한다. 바깥의 TZ 환경변수에 기대지 않는다 */
async function inZones(browser, account, startHour, run) {
  const { dayBoundary } = await load('features/records/dayBoundary.mjs')
  const previous = process.env.TZ
  process.env.TZ = browser
  Object.assign(dayBoundary.state, { timeZone: account, startHour })
  try { return await run() } finally {
    Object.assign(dayBoundary.state, { timeZone: '', startHour: 0 })
    if (previous === undefined) delete process.env.TZ
    else process.env.TZ = previous
  }
}
const meeting = (date) => ({ occurrenceKey: 'e1', title: '회의', startDate: date, endDate: date, startTime: '09:00', endTime: '10:00' })
/** 서울 12-23 09:00~10:00 */
const MORNING = { id: 'r1', title: '아침 작업', state: 'COMPLETED', startedAt: '2026-12-23T00:00:00Z', endedAt: '2026-12-23T01:00:00Z', pauses: [] }
const starts = (html) => [...html.matchAll(/--tl-start:([\d.]+)%/g)].map((m) => Math.round(Number(m[1]) * 100) / 100)

test('벽시계 자리와 순간을 오간다: 서버 atZone처럼 빈 시각은 뒤로 밀고 겹치는 시각은 앞쪽이다', async () => {
  const { wallClock, instantAt } = await load('features/quickInput/parseQuickInput.mjs')
  await inZones('America/Los_Angeles', '', 0, () => {
    assert.equal(wallClock(Date.parse('2026-12-23T18:00:00Z'), 'Asia/Seoul'), Date.UTC(2026, 11, 24, 3, 0))
    assert.equal(instantAt('2026-12-24', '03:00', 'Asia/Seoul'), Date.parse('2026-12-23T18:00:00Z'))
    assert.equal(instantAt('2026-03-08', '02:30', 'America/Los_Angeles'), Date.parse('2026-03-08T10:30:00Z'))
    assert.equal(instantAt('2026-11-01', '01:30', 'America/Los_Angeles'), Date.parse('2026-11-01T08:30:00Z'))
    // 시간대가 없으면(로그아웃·계정 못 읽음) 브라우저 시간대
    assert.equal(instantAt('2026-12-23', '09:00', ''), Date.parse('2026-12-23T17:00:00Z'))
    assert.equal(wallClock(Date.parse('2026-12-23T17:00:00Z'), ''), Date.UTC(2026, 11, 23, 9, 0))
  })
})

test('하루 범위는 계정 시간대의 하루 시작부터다. 계정 쪽 서머타임 날은 서버처럼 23·25시간이다', async () => {
  const { dayRange } = await load('features/records/dayBoundary.mjs')
  await inZones('Asia/Seoul', '', 0, () => {
    assert.deepEqual(dayRange('2026-12-23', 4, 'Asia/Seoul'), { start: Date.parse('2026-12-22T19:00:00Z'), end: Date.parse('2026-12-23T19:00:00Z') })
    for (const [date, hours] of [['2026-03-08', 23], ['2026-11-01', 25]]) {
      const day = dayRange(date, 0, 'America/Los_Angeles')
      assert.equal(day.end - day.start, hours * HOUR, date)
    }
  })
})

test('합계: 계정 시간대의 하루에 든 일정·기록을 센다(브라우저 LA, 계정 서울, 하루 시작 4시)', async () => {
  const { dayTotals } = await load('features/planner/dayData.js')
  await inZones('America/Los_Angeles', 'Asia/Seoul', 4, () => {
    const at = (startedAt, endedAt) => ({ startedAt, endedAt, pauses: [] })
    const records = [
      MORNING,
      at('2026-12-23T17:00:00Z', '2026-12-23T17:30:00Z'), // 서울 12-24 02:00 = 아직 12-23
      at('2026-12-23T19:00:00Z', '2026-12-23T19:45:00Z'), // 서울 12-24 04:00 = 다음 날
    ]
    assert.deepEqual(dayTotals({ date: '2026-12-23', events: [meeting('2026-12-23')], blocks: [], records }), { plan: 60, actual: 90 })
  })
})

test('타임라인: 실제 기록은 계정 시간대 자리에 놓이고 계획과 같은 눈금이다', async () => {
  await inZones('America/Los_Angeles', 'Asia/Seoul', 4, async () => {
    const props = { date: '2026-12-23', events: [meeting('2026-12-23')], records: [MORNING] }
    const full = await render('features/planner/DayTimeline.vue', { ...props, fullDay: true })
    assert.match(full, /실제: 09:00–10:00 아침 작업/)
    assert.deepEqual(starts(full), [20.83, 20.83])
    assert.deepEqual(starts(await render('features/planner/DayTimeline.vue', props)), [6.67, 6.67])
  })
})

test('타임라인: 브라우저가 서머타임 전환일이어도 자리가 밀리지 않는다', async () => {
  await inZones('America/Los_Angeles', 'Asia/Seoul', 0, async () => {
    const html = await render('features/planner/DayTimeline.vue', { date: '2026-03-08', events: [meeting('2026-03-08')], fullDay: true })
    assert.deepEqual(starts(html), [37.5])
    assert.match(html, /계획: 09:00–10:00 회의/)
  })
})

test('지금 선은 계정 시간대의 자리다', async () => {
  const { nowMinutes } = await load('features/planner/dayData.js')
  await inZones('America/Los_Angeles', 'Asia/Seoul', 4, () => {
    const at = Date.parse('2026-12-23T16:30:00Z') // 서울 12-24 01:30
    assert.equal(nowMinutes('2026-12-23', 4, at), 1530)
    assert.equal(nowMinutes('2026-12-24', 4, at), null)
    assert.equal(nowMinutes('2026-12-24', 4, Date.parse('2026-12-23T19:00:00Z')), 240)
  })
})

test('플래너의 오늘은 계정 시간대와 하루 시작 시각의 날짜다', async () => {
  const { refreshToday } = await load('store/plannerDate.js')
  await inZones('America/Los_Angeles', 'Asia/Seoul', 4, () => {
    assert.equal(refreshToday(Date.parse('2026-12-23T20:00:00Z')), '2026-12-24') // 서울 12-24 05:00
    assert.equal(refreshToday(Date.parse('2026-12-23T18:00:00Z')), '2026-12-23') // 서울 12-24 03:00
  })
})

test('재배치 기본 시각은 계정 시간대의 지금이다', async () => {
  const { defaultFrom } = await load('features/planner/reschedule.mjs')
  await inZones('America/Los_Angeles', 'Asia/Seoul', 4, () => {
    const now = new Date('2026-12-24T02:37:00Z') // 서울 11:37
    assert.equal(defaultFrom(now, { date: '2026-12-24', today: '2026-12-24', startHour: 4, timeZone: 'Asia/Seoul' }), '11:35')
  })
})

// ── 화면 ──
/** 서울 12-24 05:00, 로스앤젤레스 12-23 12:00 */
const NOW = '2026-12-23T20:00:00Z'
/** 지금을 고정하고, 브라우저는 로스앤젤레스·계정은 서울(하루 시작 4시)로 둔다. 일정은 시험이 끝나면 되돌린다 */
async function onScreen(run, { now = NOW, events: rows } = {}) {
  const { events } = await load('store/appState.js')
  const backup = events.value
  return inZones('America/Los_Angeles', 'Asia/Seoul', 4, async () => {
    mock.timers.enable({ apis: ['Date'], now: Date.parse(now) })
    try {
      if (rows) events.value = rows
      return await run()
    } finally { mock.timers.reset(); if (rows) events.value = backup }
  })
}
const at = (id, title, date, startTime, endTime) => ({ id, title, startDate: date, endDate: date, startTime, endTime })

test('오늘 화면: 날짜·지금 시각·오늘 일정이 계정 시간대와 하루 시작을 따른다', async () => {
  await onScreen(async () => {
    const { vm } = await mount('views/home/HomeView.vue')
    assert.equal(vm.date, '2026-12-24')
    assert.equal(vm.clock, '05:00')
    assert.equal(vm.clockIso, '2026-12-24T05:00')
    assert.deepEqual(vm.todayEvents.map((e) => e.title), ['오늘 아침'])
  }, { events: [at('a', '어제 낮', '2026-12-23', '13:00', '14:00'), at('b', '오늘 아침', '2026-12-24', '09:00', '10:00')] })
})

test('달력: 오늘은 계정 오늘이고, 날짜를 고르기 전에는 늦게 온 하루 시작 시각을 따라간다', async () => {
  await onScreen(async () => {
    const { dayBoundary } = await load('features/records/dayBoundary.mjs')
    const { vm } = await mount('views/home/CalendarView.vue')
    assert.equal(vm.selected, '2026-12-24')
    dayBoundary.state.startHour = 6
    assert.equal(vm.selected, '2026-12-23')
    vm.selected = '2026-12-01'
    dayBoundary.state.startHour = 4
    assert.equal(vm.selected, '2026-12-01')
    vm.goToday()
    assert.equal(vm.selected, '2026-12-24')
  })
  // 오늘이 1일이어도 그 달을 연다
  await onScreen(async () => {
    const { vm } = await mount('views/home/CalendarView.vue')
    assert.equal(vm.cursor.getMonth(), 0)
  }, { now: '2026-12-31T20:00:00Z' })
})

test('D-Day 화면·달력의 남은 날은 계정 오늘 기준이다', async () => {
  const { ddays } = await load('store/ddays.js')
  const backup = ddays.value
  try {
    await onScreen(async () => {
      ddays.value = [{ id: 'd1', title: '마감', category: '개인', isoDate: '2026-12-24', date: '12월 24일', dday: 'D-1', notifyDays: [] }]
      assert.match(await render('views/home/DdayView.vue'), /class="dday-num"[^>]*>D-Day</)
      assert.match(await render('views/home/CalendarView.vue'), /class="figure cal-dday"[^>]*>D-Day</)
    })
  } finally { ddays.value = backup }
})

test('다이어리의 그날 일정·기록: 계정 시간대의 하루와 시각이다', async () => {
  await onScreen(async () => {
    const { vm } = await mount('components/DayRecords.vue', { date: '2026-12-23' })
    // 서울 12-23 09:00(로스앤젤레스로는 전날)
    vm.recordings = { status: 'ready', items: [MORNING] }
    assert.deepEqual(vm.actuals.map((row) => row.title), ['아침 작업'])
    assert.equal(vm.clock(MORNING.startedAt), '09:00')
  })
})

test('일간 플래너: 기록 시각과 시간대 안내가 계정 시간대 기준이다', async () => {
  await onScreen(async () => {
    const { vm, html } = await mount('views/planner/PlannerDailyView.vue', {}, '/planner/daily')
    assert.match(vm.when(MORNING.startedAt), /12\. 23\. 오전 9:00:00/)
    assert.match(html, /시각과 날짜는 계정 시간대\(Asia\/Seoul\) 기준이에요/)
    assert.doesNotMatch(html, /이 브라우저 시간대로 그리고/)
  })
})

test('내비게이션: 계정 오늘의 일간 플래너는 오늘 목적지다', async () => {
  await onScreen(async () => {
    const { vm } = await mount('shell/AppNav.vue', {}, '/planner/daily?date=2026-12-24')
    assert.equal(vm.current, 'today')
  })
})

test("'계획 대비 실제': 기록 중인 시간이 이 하루의 것인지도 계정 시간대로 본다", async () => {
  await onScreen(async () => {
    // 서울 12-24 04:30에 시작해 지금(05:00)도 기록 중이다
    const recording = { id: 'r9', startedAt: '2026-12-23T19:30:00Z', state: 'RUNNING' }
    const html = await render('features/planner/PlanActualSummary.vue', { date: '2026-12-24', blocks: [], events: [], records: [], planState: 'ready', actualState: 'ready', recording, retry: () => {} })
    assert.match(html, /기록 중인 시간은 끝낸 뒤에 더해요/)
  })
})

test('앱 머리의 오늘 날짜는 본문처럼 계정 오늘이다', async () => {
  await onScreen(async () => {
    const { vm } = await mount('App.vue')
    assert.match(vm.todayLabel, /2026년 12월 24일/)
    // 서울 05:00은 하루 시작이 6시면 아직 전날이다
    const { dayBoundary } = await load('features/records/dayBoundary.mjs')
    dayBoundary.state.startHour = 6
    assert.match(vm.todayLabel, /2026년 12월 23일/)
  })
})

test('D-Day 관리 표: 남은 날과 지남 판정은 계정 오늘 기준이다', async () => {
  const { ddays } = await load('store/ddays.js')
  const backup = ddays.value
  try {
    await onScreen(async () => {
      // 저장소 문구는 브라우저 날짜(12-23) 기준이고, 계정 오늘(12-24)로는 하루 지났다
      ddays.value = [{ id: 'd1', title: '마감', category: '개인', isoDate: '2026-12-23', date: '12월 23일', dday: 'D-Day', notifyDays: [] }]
      const { vm, html } = await mount('views/events/DdayManageView.vue')
      assert.match(html, /<b class="figure"[^>]*>D\+1<\/b>/)
      assert.match(html, /opacity:0\.55/)
      vm.filters.scope = '지남'
      assert.deepEqual(vm.visible.map((d) => d.title), ['마감'])
      vm.filters.scope = '예정'
      assert.deepEqual(vm.visible.map((d) => d.title), [])
    })
  } finally { ddays.value = backup }
})

const source = (file) => readFileSync(new URL('../src/' + file, import.meta.url), 'utf8')
const settle = async () => { for (let i = 0; i < 10; i++) await new Promise((resolve) => setTimeout(resolve, 1)) }

test('새 글·새 일기·할 일 배치의 기본 날짜는 홈의 오늘이다', async () => {
  await onScreen(async () => {
    const { makePostDraft, postKinds } = await load('store/postComposer.js')
    for (const kind of postKinds) assert.deepEqual([makePostDraft(kind).date, makePostDraft(kind).endDate], ['2026-12-24', '2026-12-24'], kind)
    assert.equal((await mount('views/diary/DiaryEntryView.vue')).vm.entryDate, '2026-12-24')
    assert.equal((await mount('views/tasks/TaskDetailView.vue')).vm.slot.date, '2026-12-24')
  })
})

test('작성 창: 계정 정보가 늦게 오면 손대지 않은 날짜만 옮기고, 열면서 받은 날짜는 그대로다', async () => {
  const { makePostDraft, syncPristine } = await load('store/postComposer.js')
  const { dayBoundary } = await load('features/records/dayBoundary.mjs')
  await inZones('America/Los_Angeles', '', 0, () => {
    mock.timers.enable({ apis: ['Date'], now: Date.parse(NOW) })
    try {
      const drafts = { 루틴: makePostDraft('루틴'), 일정: makePostDraft('일정'), '할 일': makePostDraft('할 일'), 회고: { ...makePostDraft('회고'), date: '2026-12-23' } }
      drafts['할 일'].startDate = '2026-12-01'
      const pristine = JSON.stringify(drafts)
      Object.assign(dayBoundary.state, { timeZone: 'Asia/Seoul', startHour: 4 })
      const next = syncPristine(drafts, pristine, '2026-12-23', { 회고: ['date'] })
      assert.deepEqual([drafts.일정.date, drafts.일정.startDate, drafts.일정.endDate], ['2026-12-24', '2026-12-24', '2026-12-24'])
      // 날짜를 하나라도 바꾼 초안은 기간이 어긋나지 않게 통째로 둔다
      assert.deepEqual([drafts['할 일'].startDate, drafts['할 일'].endDate], ['2026-12-01', '2026-12-23'])
      assert.equal(drafts.회고.date, '2026-12-23')
      assert.equal(next, JSON.stringify(drafts), '손대지 않은 창은 고친 것으로 치지 않는다')
    } finally { mock.timers.reset() }
  })
})

test('followToday: 기본값 그대로인 동안만 늦게 온 계정 오늘을 따라간다. 일기와 할 일 화면이 쓴다', async () => {
  const { followToday, dayBoundary } = await load('features/records/dayBoundary.mjs')
  await inZones('America/Los_Angeles', '', 0, async () => {
    mock.timers.enable({ apis: ['Date'], now: Date.parse(NOW) })
    const scope = effectScope()
    try {
      let kept = dayBoundary.today(), changed = '2026-12-01'
      scope.run(() => { followToday(() => kept, (day) => { kept = day }); followToday(() => changed, (day) => { changed = day }) })
      Object.assign(dayBoundary.state, { timeZone: 'Asia/Seoul', startHour: 4 })
      await nextTick()
      assert.deepEqual([kept, changed], ['2026-12-24', '2026-12-01'])
    } finally { scope.stop(); mock.timers.reset() }
  })
  for (const file of ['views/diary/DiaryEntryView.vue', 'views/tasks/TaskDetailView.vue']) assert.match(source(file), /followToday\(/, file)
})

test('커리어의 오늘은 홈과 같은 계정 오늘이고, 늦게 온 하루 시작도 따른다', async () => {
  const { dayBoundary } = await load('features/records/dayBoundary.mjs')
  await onScreen(async () => {
    for (const file of ['views/career/CareerDashboardView.vue', 'views/career/JobApplicationsView.vue']) {
      const { vm } = await mount(file)
      assert.equal(vm.today, '2026-12-24', file)
      dayBoundary.state.startHour = 6
      assert.equal(vm.today, '2026-12-23', file)
      dayBoundary.state.startHour = 4
    }
  })
})

test('오늘의 흐름: 같은 제목의 일정 두 건도 서로 다른 key다', async () => {
  const { eventsOn } = await load('features/planner/dayData.js')
  const keys = eventsOn([at('a', '회의', '2026-12-24', '09:00', '10:00'), at('b', '회의', '2026-12-24', '11:00', '12:00')], '2026-12-24').map((e) => e.occurrenceKey)
  assert.deepEqual(keys, ['a:2026-12-24', 'b:2026-12-24'])
  assert.match(source('views/home/HomeView.vue'), /v-for="event in todayEvents" :key="event\.occurrenceKey"/)
})

test('집중 타이머: 오늘 기록·화면 시각·플래너 링크의 날짜가 계정 기준이다', async () => {
  const { session } = await load('features/auth/session.js')
  const original = globalThis.fetch
  globalThis.fetch = async () => { throw new TypeError('offline') }
  const row = (id, startedAt) => ({ id, title: id, mode: 'pomodoro', state: 'COMPLETED', startedAt, endedAt: startedAt, pauses: [] })
  try {
    await onScreen(async () => {
      session.accessToken = 't'; session.userId = 'focus-user'; await settle()
      // 로그인하면 계정 정보를 다시 읽는다(여기서는 실패). 계정 시간대와 하루 시작을 다시 넣는다
      const { dayBoundary } = await load('features/records/dayBoundary.mjs')
      Object.assign(dayBoundary.state, { timeZone: 'Asia/Seoul', startHour: 4 })
      const { vm } = await mount('views/focus/FocusView.vue')
      await settle()
      // 서울 04:30은 하루 시작(4시) 뒤라 12-24, 03:00은 12-23이다
      vm.records = [row('새 하루', '2026-12-23T19:30:00Z'), row('전날 새벽', '2026-12-23T18:00:00Z')]
      assert.deepEqual(vm.sessions.map((r) => r.id), ['새 하루'])
      assert.equal(vm.timeOf('2026-12-23T19:30:00Z'), '04:30')
      vm.saved = vm.records[0]
      assert.match(await render('views/focus/FocusView.vue'), /href="\/planner\/daily\?date=2026-12-24&amp;recording=/)
    })
  } finally { session.userId = ''; session.accessToken = ''; globalThis.fetch = original; await settle() }
})
