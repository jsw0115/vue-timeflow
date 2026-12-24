// 달력의 D-Day 칸(PR-32 11단계에서 찾은 기존 버그): 표시 문구("12월 10일")가 아니라 ISO 날짜로 칸을 찾고, isoDate가 없는 시연·예전 D-Day도 칸에 넣는지 검사한다. 그날 목록의 중복 할 일과 D-Day 표식 모양(IMP-059 (5)(8))도 본다.
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { nextTick } from 'vue'
import { ddayCellDate } from '../src/utils/dday.mjs'
import { startSsr, stopSsr, load, mount } from './helpers/ssr.mjs'

before(startSsr)
after(stopSsr)

test('그날 목록에 같은 할 일은 한 번만 나오고, 색인에만 있는 내 기록은 그대로 보인다(IMP-059 (5))', async () => {
  const { tasks } = await load('store/appState.js')
  await load('store/postIndex.js')
  const { posts, addPost } = await load('store/tagging.js')
  const { localDate } = await load('utils/postValidation.mjs')
  const today = localDate(), backup = tasks.value
  const memo = addPost({ kind: '메모', title: '오늘 메모', body: '', at: today })
  try {
    tasks.value = [{ id: 901, title: '한 번만', date: today, category: '업무', done: false }]
    await nextTick()
    assert.ok(posts.value.some((p) => p.sourceKey === 'task:901'), '검색 색인에는 할 일 사본이 있다')
    const { vm } = await mount('views/home/CalendarView.vue')
    const kinds = (title) => vm.selectedItems.filter((i) => i.title === title).map((i) => i.kind)
    assert.deepEqual(kinds('한 번만'), ['task'])
    assert.deepEqual(kinds('오늘 메모'), ['post'])
    // '할 일'을 끄면 사본이 '내 기록'으로 되살아나지 않는다
    vm.on.task = false
    assert.deepEqual(kinds('한 번만'), [])
  } finally { tasks.value = backup; posts.value = posts.value.filter((p) => p.id !== memo.id) }
})

test('D-Day 표식은 둥글림 없는 마름모다(DESIGN.md 5장 Corner radius, IMP-059 (8))', () => {
  const view = readFileSync(new URL('../src/views/home/CalendarView.vue', import.meta.url), 'utf8')
  assert.match(view, /\.kind-mark\.kind-dday \{ border-radius: 0; transform: rotate\(45deg\)/)
})

test('D-Day 칸 날짜는 isoDate를 쓰고, 없으면 예전 날짜 문구를 오늘의 연도로 읽는다', () => {
  assert.equal(ddayCellDate({ isoDate: '2026-12-10', date: '12월 10일' }, '2026-11-25'), '2026-12-10')
  assert.equal(ddayCellDate({ date: '8월 31일 · 저녁 식사' }, '2026-11-25'), '2026-08-31')
  assert.equal(ddayCellDate({ date: '날짜 미정' }, '2026-11-25'), null)
  assert.equal(ddayCellDate(undefined, '2026-11-25'), null)
})

test('시연 D-Day는 모두 달력 칸 날짜를 가진다', () => {
  // store/ddays.js는 브라우저 저장소를 불러 Node에서 열 수 없어, 시연 목록의 날짜 문구를 소스에서 읽는다
  const store = readFileSync(new URL('../src/store/ddays.js', import.meta.url), 'utf8')
  const seeds = store.slice(store.indexOf('DDAY_SEEDS = ['), store.indexOf(']\n', store.indexOf('DDAY_SEEDS = [')))
  const dates = [...seeds.matchAll(/date: '([^']+)'/g)].map((m) => m[1])
  assert.equal(dates.length, 5)
  for (const date of dates) assert.match(ddayCellDate({ date }, '2026-11-25'), /^2026-\d{2}-\d{2}$/, date)
})

test('달력은 D-Day 칸 날짜를 ddayCellDate로 고른다', () => {
  const view = readFileSync(new URL('../src/views/home/CalendarView.vue', import.meta.url), 'utf8')
  assert.match(view, /add\(ddayCellDate\(d, today\.value\)/)
})
