// 타임라인에서 계획을 만들고 고치는 화면 동작을 검사한다(DEC-376~379).
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { load, mount, render, startSsr, stopSsr } from './helpers/ssr.mjs'

before(startSsr)
after(stopSsr)

const DAY = '2026-12-18'
const DT = 'features/planner/DayTimeline.vue'
const event = (id, startTime, endTime, over = {}) => ({ id, sourceId: id, occurrenceKey: id + ':' + DAY, title: '일정 ' + id, category: '', startDate: DAY, startTime, endDate: DAY, endTime, ...over })
const planBlock = (id, startTime, endTime, over = {}) => ({ id, title: '블록 ' + id, date: DAY, startTime, endTime, category: '', item: { id, date: DAY, version: 1 }, ...over })
const items = (html) => html.replace(/<!--.*?-->/g, '').match(/<li class="tl-item[\s\S]*?<\/li>/g) ?? []
const of = (html, text) => items(html).find((item) => item.includes(text))

test('일정·계획 블록은 분류 이름을 접근 이름과 글자로 알리고 분류 색 막대를 둔다', async () => {
  const h = await render(DT, { date: DAY, fullDay: true, events: [event('a', '09:00', '10:00', { category: '업무' })], blocks: [planBlock('b', '13:00', '14:00')] })
  const named = of(h, '일정 a'), plain = of(h, '블록 b')
  assert.match(named, /<span class="sr-only">계획: 09:00–10:00 일정 a, 분류 업무, 열기<\/span>/)
  assert.match(named, /data-cat/); assert.match(named, /--tl-cat:/); assert.match(named, /<small class="tl-tag">업무<\/small>/)
  assert.match(plain, /블록 b, 열기/); assert.doesNotMatch(plain, /data-cat|--tl-cat|분류/)
})

test('겹치는 계획은 짧은 것이 위이고 목록 순서는 시작 순 그대로다. 계획의 높이는 실제 비율이다', async () => {
  const h = await render(DT, { date: DAY, fullDay: true, events: [event('long', '09:00', '12:00'), event('short', '10:00', '10:15')] })
  const rank = (text) => Number(of(h, text).match(/--tl-z:(\d+)/)[1])
  assert.ok(rank('일정 short') > rank('일정 long'))
  assert.deepEqual(items(h).map((item) => item.match(/일정 (long|short),/)[1]), ['long', 'short'])
  assert.match(of(h, '일정 short'), /--tl-span:1\.041/)
})

test('타임라인에서 연 만들기 창은 저장 뒤 화면을 옮기지 않고, stay는 저장 값에 남지 않는다', async () => {
  const { openPostComposer, composer, events } = await load('store/appState.js')
  const seed = { startDate: DAY, startTime: '09:00', endDate: DAY, endTime: '10:00' }
  for (const [stay, moved] of [[true, []], [undefined, ['/events']]]) {
    openPostComposer('일정', stay ? '머무는 일정' : '옮겨 가는 일정', { ...seed, ...(stay ? { stay } : {}) })
    const { vm } = await mount('components/PostComposer.vue')
    const pushed = []
    vm.router.push = async (to) => { pushed.push(to.path) }
    await vm.save()
    assert.equal(composer.value, false)
    assert.deepEqual(pushed, moved)
    assert.equal('stay' in events.value[0], false)
    assert.equal(events.value[0].startTime, '09:00')
  }
})
