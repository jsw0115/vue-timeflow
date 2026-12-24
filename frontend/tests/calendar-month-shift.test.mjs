// 캘린더의 이전·다음 달 단추가 어느 날짜에서 눌러도 정확히 한 달씩 옮기는지 검사한다(1월 31일 → 2월).
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { startSsr, stopSsr, mount } from './helpers/ssr.mjs'

before(startSsr)
after(stopSsr)

test('말일에서 눌러도 한 달씩 옮기고 그 달의 칸을 그린다', async () => {
  const { vm } = await mount('views/home/CalendarView.vue')
  const month = () => `${vm.cursor.getFullYear()}-${vm.cursor.getMonth() + 1}`
  const press = (from, delta) => { vm.cursor = from; vm.shiftMonth(delta); return month() }
  assert.equal(press(new Date(2026, 0, 31, 12), 1), '2026-2', '1월 31일 다음 달')
  assert.equal(vm.monthLabel, '2026년 2월')
  assert.ok(vm.grid.some((c) => c.key === '2026-02-28' && !c.out))
  assert.equal(press(new Date(2026, 2, 31, 12), -1), '2026-2', '3월 31일 이전 달')
  assert.equal(press(new Date(2026, 4, 31, 12), 1), '2026-6', '5월 31일 다음 달')
  assert.equal(press(new Date(2026, 11, 31, 12), 1), '2027-1', '해를 넘는 달')
  assert.equal(press(new Date(2026, 0, 31, 12), -1), '2025-12')
  // 말일에서 이어 눌러도 건너뛰는 달이 없다
  vm.cursor = new Date(2026, 0, 31, 12)
  const seen = Array.from({ length: 12 }, () => { vm.shiftMonth(1); return month() })
  assert.deepEqual(seen, ['2026-2', '2026-3', '2026-4', '2026-5', '2026-6', '2026-7', '2026-8', '2026-9', '2026-10', '2026-11', '2026-12', '2027-1'])
})
