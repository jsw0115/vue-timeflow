// 다이어리 달력·이번 주 요약·기간 요약이 내 다이어리를 센 값만 보이는지 확인한다(FD-26).
import test, { after, before, mock } from 'node:test'
import assert from 'node:assert/strict'
import { startSsr, stopSsr, load, render, mount, drawn } from './helpers/ssr.mjs'
import { monthCalendar, presetRange, dayCount, summarize } from '../src/features/diary/diarySummary.mjs'

before(startSsr)
after(stopSsr)

const settle = async () => { for (let i = 0; i < 10; i++) await new Promise((resolve) => setTimeout(resolve, 1)) }
const ENTRY = 'views/diary/DiaryEntryView.vue'
const SUMMARY = 'views/diary/DiarySummaryView.vue'
const diary = (id, date, extra = {}) => ({ id, date, title: '하루 ' + id, body: '', tags: [], mood: 'calm', ...extra })
const marked = (html) => [...html.matchAll(/<span data-date="\d{4}-\d{2}-(\d{2})" class="written"/g)].map((m) => Number(m[1]))
const dayCells = (html) => (html.match(/data-date="/g) ?? []).length

test('달력: 2월·윤년의 날 수와 1일의 요일(일요일 시작)이 맞다', () => {
  for (const [month, count, offset] of [['2026-02', 28, 0], ['2028-02', 29, 2], ['2026-12', 31, 2], ['2027-04', 30, 4]]) {
    const calendar = monthCalendar(month)
    assert.deepEqual([calendar.dates.length, calendar.offset], [count, offset], month)
    assert.deepEqual([calendar.dates[0], calendar.dates.at(-1)], [month + '-01', month + '-' + count])
  }
})

test('기간: 이번 주는 월요일부터라 달과 해를 걸치고, 지난 몇 달은 월말을 맞춘다', () => {
  assert.deepEqual(presetRange('week', '2026-03-01'), { from: '2026-02-23', to: '2026-03-01' })
  assert.deepEqual(presetRange('week', '2027-01-01'), { from: '2026-12-28', to: '2027-01-01' })
  assert.deepEqual(presetRange('week', '2026-12-28'), { from: '2026-12-28', to: '2026-12-28' })
  assert.equal(presetRange('month', '2028-02-29').from, '2028-02-01')
  assert.equal(presetRange('quarter', '2026-05-31').from, '2026-03-01')
  assert.equal(presetRange('quarter', '2026-02-15').from, '2025-11-16')
  assert.equal(presetRange('half', '2028-08-29').from, '2028-03-01')
  assert.equal(presetRange('year', '2026-12-27').from, '2026-01-01')
  assert.equal(dayCount('2028-02-28', '2028-03-01'), 3)
  assert.equal(dayCount('2026-12-27', '2026-12-27'), 1)
})

test('요약: 같은 날 여러 편이면 쓴 날은 1일이고, 기분과 태그도 날마다 한 번만 센다', () => {
  const result = summarize([
    diary(1, '2026-02-01', { mood: 'calm', tags: ['회고', '운동'] }),
    diary(2, '2026-02-01', { mood: '😌', tags: ['회고'] }), // 예전 이모지는 코드로 읽는다
    diary(3, '2026-02-01', { mood: 'tired' }), // 하루에 기분이 둘이면 둘 다 1일이다
    diary(4, '2026-02-02', { mood: 'calm', tags: ['운동', '독서'] }),
    diary(5, '2026-02-03', { mood: undefined, tags: undefined }),
    diary(6, '2026-02-04', { mood: '모름', tags: [] }),
    diary(7, '2026-01-31'), diary(8, '2026-03-01'), diary(9, undefined),
  ], '2026-02-01', '2026-02-28')
  assert.equal(result.days, 4)
  assert.deepEqual(result.moods.map((m) => [m.code, m.days]), [['calm', 2], ['tired', 1]])
  assert.deepEqual(result.tags, [{ name: '운동', days: 2 }, { name: '독서', days: 1 }, { name: '회고', days: 1 }])
  const many = summarize([diary(1, '2026-02-01', { tags: ['a', 'b', 'c', 'd', 'e', 'f'] })], '2026-02-01', '2026-02-01')
  assert.equal(many.tags.length, 5, '자주 쓴 태그는 5개까지다')
})

test('요약: 태그 칸과 제목·본문의 #태그를 함께 세고 같은 날 같은 태그는 한 번이다', async () => {
  const { parseTags } = await load('store/tagging.js')
  const result = summarize([
    diary(1, '2026-02-01', { title: '#운동 한 날', body: '적었다 #회고 #Run', tags: ['회고', '#운동'] }),
    diary(2, '2026-02-01', { body: '#run', tags: undefined }),
    diary(3, '2026-02-02', { title: undefined, body: undefined, tags: ['RUN'] }),
  ], '2026-02-01', '2026-02-28', parseTags)
  assert.deepEqual(result.tags, [{ name: 'run', days: 2 }, { name: '운동', days: 1 }, { name: '회고', days: 1 }])
  await withRecords({ now: '2026-12-27T12:00:00', diaries: [diary('a', '2026-12-26', { body: '오늘 #본문태그' })] }, async () => {
    assert.match(await render(SUMMARY), /#본문태그/)
    assert.match(await render(ENTRY, {}, '/diary/entry'), /#본문태그/)
  })
})

test('작성 화면: 기록 날짜를 바꾸면 달력과 일정이 따라가고, 비우면 오늘의 달과 빈 목록이다', async () => {
  await withRecords({ now: '2026-12-27T12:00:00', events: [event('윤일 회의', '2028-02-29', '09:00')] }, async () => {
    const { vm } = await mount(ENTRY, {}, '/diary/entry')
    assert.deepEqual([vm.calendar.dates.length, vm.plannerItems.length], [31, 0])
    vm.entryDate = '2028-02-29'
    assert.deepEqual([vm.calendar.dates.length, vm.calendar.offset, vm.plannerItems.map((e) => e.title)], [29, 2, ['윤일 회의']])
    vm.entryDate = ''
    assert.deepEqual([vm.calendar.dates[0], vm.plannerItems.length], ['2026-12-01', 0])
  })
})

/**
 * 화면 하나만 가짜 DOM에 띄우고 하루 시작 시각을 넘긴다.
 * 오늘은 화면들이 함께 쓰는 값이라, 두 화면을 같이 띄우면 한쪽 타이머만 있어도 둘 다 바뀌어 빠진 쪽을 못 잡는다.
 */
async function acrossDayStart(file, run) {
  const diaries = [diary('a', '2026-12-27', { tags: ['지난주'] }), diary('b', '2026-12-28', { tags: ['새주'] })]
  const stubs = ['StorageNote', 'ListLoadState', 'RouterLink', 'AppIcon', 'PageActions', 'ConflictCompare', 'SaveStatus', 'EditPresence', 'TagMentionInput', 'DayRecords']
  const { createRouter, createMemoryHistory } = await import('vue-router')
  // 서울 12-28(월) 03:59:50 = 계정의 12-27(일). 30초 뒤에는 새 주의 월요일이다
  await withRecords({ diaries, now: '2026-12-27T18:59:50Z', timeZone: 'Asia/Seoul', startHour: 4 }, async () => {
    const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:pathMatch(.*)*', component: { render: () => null } }] })
    await router.push('/diary/entry')
    // v-model이 다시 그릴 때 읽는 DOM 전역
    Object.assign(globalThis, { document: { body: {}, activeElement: null }, Document: class {}, ShadowRoot: class {} })
    const view = await drawn(file, {}, stubs, [router])
    try {
      await settle()
      assert.doesNotMatch(view.text(), /#새주/)
      await run(view, async () => { mock.timers.tick(30000); await settle() })
    } finally {
      view.app.unmount()
      for (const name of ['document', 'Document', 'ShadowRoot']) delete globalThis[name]
    }
  })
}

test('작성 화면: 연 채 하루 시작 시각을 넘기면 이번 주 요약이 따라가고, 적던 기록 날짜와 글은 그대로다', async () => {
  await acrossDayStart(ENTRY, async (view, pass) => {
    const vm = view.app._instance.setupState
    vm.entryTitle = '적던 제목'
    vm.body = '적던 글'
    await settle()
    assert.match(view.text(), /#지난주/)
    await pass()
    assert.match(view.text(), /#새주/)
    assert.doesNotMatch(view.text(), /#지난주/)
    assert.deepEqual([vm.entryDate, vm.entryTitle, vm.body, vm.isDirty], ['2026-12-27', '적던 제목', '적던 글', true])
  })
})

test('기간 요약: 연 채 하루 시작 시각을 넘기면 프리셋의 끝이 오늘로 옮겨 간다', async () => {
  await acrossDayStart(SUMMARY, async (view, pass) => {
    await pass()
    assert.match(view.text(), /#새주/)
  })
})

/** 로그아웃 상태의 다이어리·일정과 계정 시각 설정을 두고 시험한 뒤 되돌린다. */
async function withRecords({ diaries = [], events = [], now, timeZone = '', startHour = 0 }, run) {
  const { diaryStore } = await load('store/writing.js')
  const { eventStore } = await load('store/appState.js')
  const { dayBoundary } = await load('features/records/dayBoundary.mjs')
  const { refreshToday } = await load('store/plannerDate.js')
  const keep = [diaryStore.local.value, eventStore.local.value]
  if (now) mock.timers.enable({ apis: ['Date', 'setInterval'], now: Date.parse(now) })
  diaryStore.local.value = diaries
  eventStore.local.value = events
  Object.assign(dayBoundary.state, { timeZone, startHour })
  refreshToday()
  try { return await run({ dayBoundary }) } finally {
    mock.timers.reset()
    ;[diaryStore.local.value, eventStore.local.value] = keep
    Object.assign(dayBoundary.state, { timeZone: '', startHour: 0 })
    refreshToday()
  }
}
const event = (id, date, startTime, extra = {}) => ({ id, title: id, startDate: date, endDate: date, startTime, endTime: startTime.slice(0, 2) + ':30', tag: '업무', ...extra })

test('작성 화면: 달력은 기록 날짜의 달을 그리고 쓴 날을 글자로도 알린다. 플래너 항목은 그날 것만이다', async () => {
  await withRecords({
    now: '2028-03-20T12:00:00', timeZone: 'Asia/Seoul', startHour: 4,
    diaries: [diary('a', '2028-02-29'), diary('b', '2028-02-01'), diary('c', '2028-03-02')],
    events: [event('윤일 회의', '2028-02-29', '09:00'), event('새벽 작업', '2028-03-01', '02:00'), event('다음 날 회의', '2028-03-01', '09:00')],
  }, async () => {
    const html = await render(ENTRY, {}, '/diary/entry?id=a')
    assert.match(html, /<h3[^>]*>2028년 2월<\/h3>/)
    assert.equal(dayCells(html), 29)
    assert.deepEqual(marked(html), [1, 29])
    assert.equal((html.match(/다이어리 있음/g) ?? []).length, 2)
    assert.match(html, /이 날의 플래너 항목/)
    assert.match(html, /<b[^>]*>윤일 회의<\/b>/)
    assert.match(html, /<b[^>]*>새벽 작업<\/b>/) // 하루 시작이 4시라 다음 날 02:00은 이 날이다
    assert.doesNotMatch(html, /<b[^>]*>다음 날 회의<\/b>/)
    assert.doesNotMatch(html, /DIARY-001|‘팀 회의’|sample-label/)
  })
})

test('작성 화면: 일정·다이어리가 없으면 없다고 알리고, 로그아웃 예시 일정에는 예시라고 적는다', async () => {
  await withRecords({ now: '2026-12-27T12:00:00' }, async () => {
    const html = await render(ENTRY, {}, '/diary/entry')
    assert.match(html, /이 날 플래너 항목이 없어요\./)
    assert.match(html, /이번 주에 쓴 다이어리가 없어요\./)
    assert.doesNotMatch(html, /항목을 클릭하면/)
  })
  await withRecords({ now: '2026-12-27T12:00:00', events: [event('디자인 싱크', '2026-12-27', '11:00', { origin: 'demo' })] }, async () => {
    assert.match(await render(ENTRY, {}, '/diary/entry'), /<b[^>]*>디자인 싱크<\/b>[\s\S]*?class="sample-label"[^>]*>예시</)
  })
})

test('이번 주·기간 요약의 오늘은 계정 오늘이다(하루 시작 4시면 새벽 3시는 아직 어제)', async () => {
  const diaries = [diary('a', '2026-12-21', { tags: ['회고'] }), diary('b', '2026-12-27', { mood: 'proud' }), diary('c', '2026-12-28')]
  // 서울 12-28(월) 03:00 = 계정의 12-27(일)
  await withRecords({ diaries, now: '2026-12-27T18:00:00Z', timeZone: 'Asia/Seoul', startHour: 4 }, async () => {
    const entry = (await mount(ENTRY, {}, '/diary/entry')).vm
    assert.deepEqual([entry.week.days, entry.week.moods.map((m) => m.code)], [2, ['calm', 'proud']])
    const { vm, html } = await mount(SUMMARY)
    assert.deepEqual(vm.range, { from: '2026-12-01', to: '2026-12-27' })
    assert.equal(vm.summary.days, 2)
    assert.match(html, /전체 27일 중/)
  })
  await withRecords({ diaries, now: '2026-12-27T20:00:00Z', timeZone: 'Asia/Seoul', startHour: 4 }, async () => {
    assert.equal((await mount(ENTRY, {}, '/diary/entry')).vm.week.days, 1, '05:00이면 새 주의 월요일이다')
  })
})

test('기간 요약: 늦게 온 계정 설정은 프리셋에 반영하고 직접 고른 날짜는 그대로 둔다', async () => {
  await withRecords({ now: '2026-12-27T18:00:00Z' }, async ({ dayBoundary }) => {
    Object.assign(dayBoundary.state, { timeZone: 'Asia/Seoul', startHour: 0 })
    const { vm } = await mount(SUMMARY)
    assert.equal(vm.range.to, '2026-12-28')
    dayBoundary.state.startHour = 4
    assert.equal(vm.range.to, '2026-12-27')
    vm.setDate('from', '2026-11-01')
    assert.deepEqual([vm.preset, vm.range], ['custom', { from: '2026-11-01', to: '2026-12-27' }])
    dayBoundary.state.startHour = 0
    assert.equal(vm.range.to, '2026-12-27')
    for (const [from, to] of [['2026-12-02', '2026-12-01'], ['', '2026-12-01']]) {
      vm.setDate('from', from); vm.setDate('to', to)
      assert.equal(vm.invalid, true, from + '~' + to)
    }
  })
})

test('기간 요약: 센 값만 보이고, 없으면 빈 상태를 보인다', async () => {
  await withRecords({ now: '2026-12-27T12:00:00', diaries: [diary('a', '2026-12-26', { mood: 'proud', tags: ['회고'] })] }, async () => {
    const html = await render(SUMMARY)
    for (const text of ['작성일', '기분별 날 수', '뿌듯함', '자주 쓴 태그', '#회고']) assert.match(html, new RegExp(text), text)
    assert.doesNotMatch(html, /sample-label|하이라이트|작성률|감정 변화|class="chart"|키워드/)
  })
  await withRecords({ now: '2026-12-27T12:00:00' }, async () => {
    const html = await render(SUMMARY)
    assert.match(html, /이 기간에 쓴 다이어리가 없어요\./)
    assert.doesNotMatch(html, /기분별 날 수/)
  })
})

test('로그인: 불러오는 중·실패에는 0이나 없음을 보이지 않고, 계정이 바뀌면 앞 계정 값을 바로 비운다', async (t) => {
  const { session } = await load('features/auth/session.js')
  const rows = { 'user-1': [{ id: 'd1', version: 0, date: '2026-12-26', title: '앞 계정', tags: ['비밀'], mood: 'calm' }] }
  let answer = 'hang'
  const hanging = [] // 시험 끝에 끊어 요청 시간 초과 타이머가 남지 않게 한다
  t.mock.method(globalThis, 'fetch', async (url) => {
    if (!String(url).includes('/api/diaries')) throw new Error('offline')
    if (answer === 'hang') return new Promise((_, reject) => hanging.push(reject))
    if (answer === 'fail') throw new Error('offline')
    return { ok: true, status: 200, json: async () => ({ success: true, data: { items: rows[session.userId] ?? [], total: (rows[session.userId] ?? []).length } }) }
  })
  await withRecords({ now: '2026-12-27T12:00:00' }, async () => {
    try {
      for (const [mode, user, text] of [['hang', 'user-0', '다이어리를 불러오는 중이에요.'], ['fail', 'user-9', '다이어리를 불러오지 못했어요.']]) {
        answer = mode
        session.userId = user
        await settle()
        for (const file of [ENTRY, SUMMARY]) {
          const html = await render(file, {}, '/diary/entry')
          assert.match(html, new RegExp(text), file + mode)
          assert.doesNotMatch(html, /쓴 다이어리가 없어요|기분별 날 수/, file + mode)
        }
      }
      answer = 'ok'
      session.userId = 'user-1'
      await settle()
      const view = await drawn(SUMMARY, {}, ['StorageNote', 'ListLoadState', 'RouterLink'])
      try {
        assert.match(view.text(), /#비밀/)
        answer = 'hang'
        session.userId = 'user-2'
        await settle()
        assert.doesNotMatch(view.text(), /#비밀/)
      } finally { view.app.unmount() }
    } finally {
      delete session.userId
      for (const reject of hanging) reject(new Error('offline'))
      await settle()
    }
  })
})
