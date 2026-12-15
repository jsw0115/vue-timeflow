// PR-09: 루틴 알림 행·설정·저장소 문구 시험
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { actionErrorText, actionKind, canAct, createNotificationClient, handledLabel } from '../src/features/notifications/notificationClient.mjs'
import { createDueSettings, readDueSettings } from '../src/features/notifications/dueSettings.mjs'

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')
const now = Date.parse('2026-12-16T05:00:00Z')
const routine = { action: { kind: 'routine', id: 'R1', date: '2026-12-16' }, handled: null, expiresAt: '2026-12-17T00:00:00Z' }

test('canAct: 루틴·할 일 알림은 처리 전·기간 안에서만 참이다', () => {
  assert.equal(canAct(routine, now), true)
  assert.equal(canAct({ ...routine, handled: 'skipped' }, now), false)
  assert.equal(canAct({ ...routine, handled: 'completed' }, now), false)
  assert.equal(canAct({ ...routine, expiresAt: '2026-12-16T04:59:00Z' }, now), false)
  assert.equal(canAct({ ...routine, action: null }, now), false)
  assert.equal(canAct({ ...routine, action: { kind: 'event', id: 'E1' } }, now), false)
  assert.equal(canAct({ ...routine, action: { kind: 'task', id: 'T1' } }, now), true)
})

test('actionKind·handledLabel', () => {
  assert.equal(actionKind(routine), 'routine')
  assert.equal(actionKind({ action: { kind: 'task', id: 'T1' } }), 'task')
  assert.equal(actionKind({ action: null }), null)
  assert.equal(actionKind({ action: { kind: 'event' } }), null)
  assert.equal(handledLabel({ handled: 'skipped' }), '건너뜀')
  assert.equal(handledLabel({ handled: 'completed' }), '처리됨')
  assert.equal(handledLabel({ handled: null }), '')
  assert.equal(handledLabel({}), '')
})

test('readDueSettings: 루틴 알림은 저장값이 false일 때만 꺼진다', () => {
  assert.equal(readDueSettings(undefined).routineEnabled, true)
  assert.equal(readDueSettings({ routineReminders: false }).routineEnabled, false)
  assert.equal(readDueSettings({ routineReminders: 'false' }).routineEnabled, true)
})

test('save는 같은 구역의 다른 키를 지우지 않고 routineReminders를 보낸다', async () => {
  let row = { id: 'notifications', version: 4, value: { quietHours: '22-07', routineReminders: true } }
  const sent = []
  const request = async (path, options = {}) => {
    if ((options.method ?? 'GET') === 'GET') return row
    const body = JSON.parse(options.body); sent.push(body); row = { ...row, version: row.version + 1, value: body.value }; return row
  }
  const settings = createDueSettings({ request })
  const saved = await settings.save({ enabled: true, leadMinutes: 60, leadDays: null, routineEnabled: false })
  assert.equal(saved.routineEnabled, false)
  assert.deepEqual(sent[0].value, { quietHours: '22-07', routineReminders: false, dueReminders: true, dueLeadMinutes: 60 })
  // routineEnabled를 주지 않으면 저장된 값을 건드리지 않는다
  await settings.save({ enabled: true, leadMinutes: 60, leadDays: null })
  assert.equal(sent[1].value.routineReminders, false)
})

test('act는 skip 동작을 POST로 보낸다', async () => {
  const calls = []
  await createNotificationClient(async (path, options) => { calls.push(`${options.method} ${path}`); return {} }).act({ id: 'routine:R1:2026-12-16' }, 'skip')
  assert.deepEqual(calls, ['POST /api/notifications/routine%3AR1%3A2026-12-16/actions/skip'])
})

test('actionErrorText: 루틴 알림의 404는 루틴 문구, 할 일은 기존 문구', () => {
  assert.equal(actionErrorText({ status: 404 }), '할 일이 지워져 처리하지 않았어요.')
  assert.equal(actionErrorText({ status: 404 }, routine), '루틴이 지워져 처리하지 않았어요.')
})

test('people.js: 결과별 안내 문구(할 일 문구는 그대로, 루틴 문구 추가)', () => {
  const people = read('../src/store/people.js')
  assert.ok(people.includes("'오늘은 건너뛰었어요. 루틴 화면의 쉬는 날 목록에서 되돌릴 수 있어요.'"))
  assert.ok(people.includes("'이미 처리된 루틴이었어요. 알림을 처리됨으로 바꿨어요.'"))
  assert.ok(people.includes("'루틴을 완료했어요.'"))
  assert.ok(people.includes("'이미 완료된 할 일이었어요. 알림을 처리됨으로 바꿨어요.'"))
  assert.ok(people.includes("'10분 뒤에 다시 알려 드릴게요.'"))
  assert.ok(people.includes("'할 일을 완료했어요.'"))
})
