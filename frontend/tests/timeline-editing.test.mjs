// 타임라인에서 계획을 만들고 고치는 화면 동작을 검사한다(DEC-376~379).
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { load, mount, startSsr, stopSsr } from './helpers/ssr.mjs'

before(startSsr)
after(stopSsr)

const DAY = '2026-12-18'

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
