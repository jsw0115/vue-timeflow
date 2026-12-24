// PR-09: 루틴 알림 행·설정·저장소 문구 시험
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { actionErrorText, actionKind, actionNotice, canAct, canUndoSkip, clearActionStale, createNotificationClient, handledLabel, isActionStale, needsRoutineLookup, noteActionFailure, pruneActionStale, shouldClearSkipNotice, staleLabel } from '../src/features/notifications/notificationClient.mjs'
import { createDueSettings, readDueSettings } from '../src/features/notifications/dueSettings.mjs'
import { createRoutineStore } from '../src/features/records/routineStore.mjs'
import { saveFailureMessage } from '../src/features/records/saveState.mjs'
import { ref } from 'vue'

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

test('actionNotice: 결과·동작·대상별 안내 문구를 정확히 돌려준다', () => {
  const R = { action: { kind: 'routine' } }, T = { action: { kind: 'task' } }
  assert.equal(actionNotice('skipped', 'skip', R), '오늘은 건너뛰었어요. 루틴 화면의 쉬는 날 목록에서 되돌릴 수 있어요.')
  assert.equal(actionNotice('already', 'skip', R), '이미 쉬는 날이었어요. 알림을 건너뜀으로 바꿨어요.')
  assert.equal(actionNotice('already', 'complete', R), '이미 처리된 루틴이었어요. 알림을 처리됨으로 바꿨어요.')
  assert.equal(actionNotice('already', 'complete', T), '이미 완료된 할 일이었어요. 알림을 처리됨으로 바꿨어요.')
  assert.equal(actionNotice('snoozed', 'snooze', R), '10분 뒤에 다시 알려 드릴게요.')
  assert.equal(actionNotice('snoozed', 'snooze', T), '10분 뒤에 다시 알려 드릴게요.')
  assert.equal(actionNotice('completed', 'complete', R), '루틴을 완료했어요.')
  assert.equal(actionNotice('completed', 'complete', T), '할 일을 완료했어요.')
})

test('people.js는 안내 문구를 actionNotice로, 409 표시를 noteActionFailure로 처리한다', () => {
  const people = read('../src/store/people.js')
  assert.ok(people.includes('notificationState.message = actionNotice(result.result, action, n)'))
  assert.ok(people.includes('notificationState.message = noteActionFailure(error, n)'))
  assert.ok(people.includes('clearActionStale(n.id)'))
})

test('409를 받은 알림만 처리 버튼을 숨긴다(isActionStale·canAct)', () => {
  const n = { ...routine, id: 'routine:R1:2026-12-16' }
  assert.equal(isActionStale(n), false)
  assert.equal(canAct(n, now), true)
  // 네트워크·404·500 같은 오류는 표시하지 않는다(다시 시도할 수 있어야 한다)
  for (const status of [undefined, 0, 404, 500]) assert.equal(noteActionFailure({ status, message: 'x' }, n), actionErrorText({ status, message: 'x' }, n))
  assert.equal(isActionStale(n), false); assert.equal(canAct(n, now), true)
  assert.equal(noteActionFailure({ status: 409, message: '이미 완료한 날은 쉬는 날로 정할 수 없어요.' }, n), '이미 완료한 날은 쉬는 날로 정할 수 없어요.')
  assert.equal(isActionStale(n), true); assert.equal(canAct(n, now), false)
  assert.equal(canAct({ ...routine, id: 'other' }, now), true)
  clearActionStale(n.id)
  assert.equal(canAct(n, now), true)
  noteActionFailure({ status: 409 }, n); pruneActionStale([{ id: 'other' }])
  assert.equal(isActionStale(n), false)
  noteActionFailure({ status: 409 }, n); pruneActionStale([{ ...n, handled: 'skipped' }])
  assert.equal(isActionStale(n), false)
  noteActionFailure({ status: 409 }, n); pruneActionStale([n])
  assert.equal(isActionStale(n), true); clearActionStale(n.id)
  assert.equal(staleLabel, '이미 처리됐거나 처리할 수 없는 알림이에요')
})

test('알림함 행: 루틴은 버튼 셋(완료·오늘 건너뛰기·10분 뒤), 할 일은 기존 둘, 처리됨·건너뜀은 글자 배지', () => {
  const view = read('../src/views/home/NotificationsView.vue')
  assert.ok(view.includes("actionKind(n) === 'routine'"))
  for (const s of ["tr('{name} 루틴 완료', { name: n.title })", "tr('{name} 오늘 건너뛰기', { name: n.title })", "tr('{name} 10분 뒤 다시 알림', { name: n.title })", "tr('오늘 건너뛰기')", "actOnNotification(n, 'skip')"]) assert.ok(view.includes(s), s)
  // 할 일 알림의 버튼·이름은 그대로
  assert.ok(view.includes("tr('{name} 할 일 완료', { name: n.title })"))
  // 처리된 알림: 글자 이름표를 배지로(건너뜀은 완료 배지 색을 쓰지 않는다)
  assert.ok(view.includes('handledLabel(n)') && view.includes('class="badge"'))
  assert.ok(/ok:\s*n\.handled !== 'skipped'/.test(view))
  // 건너뛴 알림은 루틴 화면(쉬는 날 되돌리기)으로 안내한다
  assert.ok(view.includes('canUndoSkip(n, undoRoutines, today)') && view.includes("tr('쉬는 날 되돌리기')"))
  assert.ok(/<RouterLink to="\/routines" class="button-text" :aria-label="tr\('\{name\} 쉬는 날 되돌리기', \{ name: n\.title \}\)"/.test(view))
})

test('설정: 루틴 알림 스위치와 채널 안내, 로그인했을 때만 보인다', () => {
  const settings = read('../src/components/DueReminderSettings.vue')
  assert.ok(settings.includes('routineEnabled') && settings.includes("tr('루틴 알림을 알림함에 받기')"))
  assert.ok(settings.includes('routineEnabled: $event.target.checked'))
  assert.ok(settings.includes('아직 이 채널로는 보내지 않아요'))
  assert.ok(read('../src/views/settings/SettingsNotificationsView.vue').includes('<DueReminderSettings v-if="session.userId" />'))
})

test('새 화면 문구는 모두 영어 사전에 있다', async () => {
  const { EN } = await import('../src/features/i18n/dictionary.mjs')
  for (const ko of ['{name} 루틴 완료', '{name} 오늘 건너뛰기', '오늘 건너뛰기', '쉬는 날 되돌리기', '건너뜀', '처리됨', '루틴 알림', '루틴 알림을 알림함에 받기',
    '오늘은 건너뛰었어요. 루틴 화면의 쉬는 날 목록에서 되돌릴 수 있어요.', '이미 처리된 루틴이었어요. 알림을 처리됨으로 바꿨어요.', '이미 쉬는 날이었어요. 알림을 건너뜀으로 바꿨어요.', '이미 처리됐거나 처리할 수 없는 알림이에요', '루틴을 완료했어요.', '루틴이 지워져 처리하지 않았어요.']) assert.ok(EN[ko], ko)
  assert.ok(Object.keys(EN).some((ko) => ko.includes('아직 이 채널로는 보내지 않아요')))
})

test('헤더 알림 패널(SidePanel): 루틴은 버튼 셋, 할 일은 기존 둘, 처리 배지는 handledLabel', () => {
  const panel = read('../src/components/SidePanel.vue')
  assert.ok(panel.includes("actionKind(n) === 'routine'"))
  for (const s of ["tr('{name} 루틴 완료', { name: n.title })", "tr('{name} 오늘 건너뛰기', { name: n.title })", "tr('오늘 건너뛰기')", "actOnNotification(n, 'skip')", "tr('{name} 할 일 완료', { name: n.title })", "tr('{name} 10분 뒤 다시 알림', { name: n.title })"]) assert.ok(panel.includes(s), s)
  assert.ok(panel.includes('handledLabel(n)') && /ok:\s*n\.handled !== 'skipped'/.test(panel))
})

test('SidePanel: 처리 가능한 루틴 행은 좁은 폭에서 제목 아래로 버튼이 줄바꿈한다', () => {
  const panel = read('../src/components/SidePanel.vue')
  assert.ok(/:class="\{[^}]*'notif-routine': canAct\(n\) && actionKind\(n\) === 'routine'/.test(panel))
  const style = panel.slice(panel.indexOf('<style scoped>'))
  assert.ok(/\.notif-row\.notif-routine\s*\{[^}]*flex-wrap:\s*wrap/.test(style))
  // 제목은 16rem 밑으로 줄 때만 버튼과 다른 줄이 된다(넓은 패널에서는 한 줄). 할 일·처리 불가 행은 notif-routine이 없어 그대로다
  assert.ok(/\.notif-row\.notif-routine \.notif-main\s*\{[^}]*flex:\s*1 1 16rem\s*;/.test(style))
  assert.ok(!/flex:\s*1 1 100%/.test(style))
  // 409로 버튼이 사라진 행(긴 글자 배지)도 같은 규칙: 제목이 세로로 무너지지 않는다
  assert.ok(/:class="\{[^}]*'notif-stale': isActionStale\(n\) && !n\.handled/.test(panel))
  assert.ok(/\.notif-row\.notif-stale\s*\{[^}]*flex-wrap:\s*wrap/.test(style))
  assert.ok(/\.notif-row\.notif-stale \.notif-main\s*\{[^}]*flex:\s*1 1 16rem\s*;/.test(style))
})

test('알림에서 루틴을 처리한 뒤 refreshRoutine이 목록과 그 루틴의 이력(오늘 완료)을 다시 읽는다', async () => {
  const TODAY = '2026-12-16'
  let server = { id: 'r1', version: 1, title: '물', time: '08:00', days: [0, 1, 2, 3, 4, 5, 6], recurrence: null }, completedToday = false
  const request = async (path) => {
    if (path.includes('/history')) return { routineId: 'r1', items: [{ date: TODAY, completed: completedToday, status: completedToday ? 'done' : 'pending', version: completedToday ? 1 : 0 }], streak: completedToday ? 1 : 0, best: 1 }
    return { items: [{ ...server }], page: 0, size: 100, total: 1 }
  }
  const store = createRoutineStore({ local: ref([]), request, owner: () => 'U1', today: () => TODAY })
  await store.whenSettled()
  assert.equal(store.list.value[0].recurrence, null)
  assert.equal(store.list.value[0].done, false)
  // 서버에서 알림으로 건너뛰기(쉬는 날 추가, version 올림)와 완료가 일어난 상황
  server = { ...server, version: 2, recurrence: { frequency: 'none', exceptions: [{ date: TODAY, action: 'skip' }] } }; completedToday = true
  await store.refreshRoutine('r1')
  const row = store.list.value[0]
  assert.equal(row.version, 2)
  assert.deepEqual(row.recurrence.exceptions, [{ date: TODAY, action: 'skip' }])
  assert.equal(row.done, true)
  store.stop()
})

test('actOnNotification: 루틴 알림을 완료·건너뜀·이미 처리로 끝내면 루틴 저장소를 다시 읽는다(snooze는 제외)', () => {
  const people = read('../src/store/people.js')
  assert.ok(/import \{[^}]*\broutineStore\b[^}]*\} from '\.\/appState'/.test(people))
  assert.ok(/routine && result\.result !== 'snoozed'[\s\S]*routineStore\.refreshRoutine\(n\.action\.id\)/.test(people))
})

test('새 서버 안내 문구는 모두 영어 사전에 있다', async () => {
  const { EN } = await import('../src/features/i18n/dictionary.mjs')
  for (const ko of ['이미 건너뛰었어요.', '이 알림은 건너뛸 수 없어요.', '오늘 회차가 아니라 처리하지 않았어요.', '쉬는 날로 정한 날짜라 완료하지 않았어요.', '이미 완료했어요.', '{name} 쉬는 날 되돌리기']) assert.ok(EN[ko], ko)
})

const skipped = { id: 'routine:R1:2026-12-16', handled: 'skipped', action: { kind: 'routine', id: 'R1', date: '2026-12-16' } }
const restRoutine = (exceptions) => ({ id: 'R1', recurrence: { frequency: 'none', exceptions } })

test('canUndoSkip: 오늘 건너뛴 알림이고 그 루틴의 쉬는 날 목록에 그 날짜가 있을 때만 참이다', () => {
  const today = '2026-12-16'
  const rest = [restRoutine([{ date: today, action: 'skip' }])]
  assert.equal(canUndoSkip(skipped, rest, today), true)
  // 루틴 id는 숫자·문자열 어느 쪽이어도 같은 루틴으로 본다
  assert.equal(canUndoSkip(skipped, [{ ...rest[0], id: 'R1' }], today), true)
  assert.equal(canUndoSkip({ ...skipped, action: { ...skipped.action, id: 7 } }, [{ ...rest[0], id: '7' }], today), true)
  // 쉬는 날을 되돌렸다, 다른 날짜만 있다, override 예외뿐이다
  assert.equal(canUndoSkip(skipped, [restRoutine([])], today), false)
  assert.equal(canUndoSkip(skipped, [restRoutine([{ date: '2026-12-17', action: 'skip' }])], today), false)
  assert.equal(canUndoSkip(skipped, [restRoutine([{ date: today, action: 'override' }])], today), false)
  assert.equal(canUndoSkip(skipped, [{ id: 'R1', recurrence: null }], today), false)
  // 루틴이 지워졌거나 목록을 아직 못 읽었다
  assert.equal(canUndoSkip(skipped, [], today), false)
  assert.equal(canUndoSkip(skipped, undefined, today), false)
  assert.equal(canUndoSkip(skipped, [{ ...rest[0], id: 'R2' }], today), false)
  // 건너뛴 알림이 아니거나 오늘 날짜가 아니다
  assert.equal(canUndoSkip({ ...skipped, handled: 'completed' }, rest, today), false)
  assert.equal(canUndoSkip({ ...skipped, handled: null }, rest, today), false)
  assert.equal(canUndoSkip(skipped, rest, '2026-12-17'), false)
  assert.equal(canUndoSkip({ ...skipped, action: null }, rest, today), false)
})

test('알림함: 되돌리기 링크는 canUndoSkip(루틴 저장소 목록)으로 정하고, 409를 받은 알림은 글자 배지를 보인다(알림함·헤더 패널)', () => {
  const view = read('../src/views/home/NotificationsView.vue')
  assert.ok(/import \{[^}]*\broutines\b[^}]*\} from '\.\.\/\.\.\/store\/appState'/.test(view))
  assert.ok(view.includes('v-if="canUndoSkip(n, undoRoutines, today)"'))
  assert.ok(!view.includes("n.handled === 'skipped' && n.action?.date === today"))
  for (const [name, src] of [['알림함', view], ['패널', read('../src/components/SidePanel.vue')]]) {
    assert.ok(/<span v-else-if="isActionStale\(n\) && !n\.handled" class="badge">\{\{ tr\(staleLabel\) \}\}<\/span>/.test(src), name)
    assert.ok(/import \{[^}]*\bisActionStale\b[^}]*\bstaleLabel\b[^}]*\} from/.test(src), name)
  }
})

test('로그아웃하면 409 표시도 비운다', () => {
  assert.ok(/if \(!session\.userId\) \{ serverNotifications\.value = \[\]; pruneActionStale\(\[\]\);/.test(read('../src/store/people.js')))
})

test('루틴 화면: 서버가 쉬는 날 추가를 400으로 거부하면 그 문구를 그대로 보이고, 영어 사전에도 있다', async () => {
  const { EN } = await import('../src/features/i18n/dictionary.mjs')
  const message = '이미 완료한 날은 쉬는 날로 정할 수 없어요.'
  const shown = saveFailureMessage(Object.assign(new Error(message), { status: 400, kind: 'invalid' }))
  assert.equal(shown, `저장하지 못했어요. ${message}`)
  assert.ok(EN[message] && EN[shown])
  const view = read('../src/views/routines/RoutineListView.vue')
  assert.ok(view.includes('tr(saveFailureMessage(error))') && view.includes('{{ tr(restMessage) }}'))
})

test('actionErrorText: 400의 서버 문구(한도·완료한 날)를 그대로 보이고, 문구가 없거나 500이면 일반 문구다', () => {
  const limit = '쉬는 날·회차 변경은 반복마다 최대 366개입니다.'
  assert.equal(actionErrorText({ status: 400, message: limit }, routine), limit)
  assert.equal(actionErrorText({ status: 400 }, routine), '처리하지 못했어요. 잠시 뒤 다시 시도해 주세요.')
  assert.equal(actionErrorText({ status: 500, message: limit }, routine), '처리하지 못했어요. 잠시 뒤 다시 시도해 주세요.')
})

const TODAY = '2026-12-16'
test('needsRoutineLookup: 오늘 건너뛴 알림인데 그 루틴이 목록에 없을 때만 참이다', () => {
  const inList = [{ id: 'R1' }]
  assert.equal(needsRoutineLookup(skipped, [], TODAY), true)
  assert.equal(needsRoutineLookup(skipped, undefined, TODAY), true)
  assert.equal(needsRoutineLookup(skipped, [{ id: 'R2' }], TODAY), true)
  // 목록에 있다(숫자·문자열 id는 같은 루틴)
  assert.equal(needsRoutineLookup(skipped, inList, TODAY), false)
  assert.equal(needsRoutineLookup({ ...skipped, action: { ...skipped.action, id: 7 } }, [{ id: '7' }], TODAY), false)
  // 오늘이 아니거나 건너뜀이 아니거나 대상이 없다
  assert.equal(needsRoutineLookup(skipped, [], '2026-12-17'), false)
  assert.equal(needsRoutineLookup({ ...skipped, handled: 'completed' }, [], TODAY), false)
  assert.equal(needsRoutineLookup({ ...skipped, handled: null }, [], TODAY), false)
  assert.equal(needsRoutineLookup({ ...skipped, action: null }, [], TODAY), false)
  assert.equal(needsRoutineLookup({ ...skipped, action: { kind: 'routine', date: TODAY } }, [], TODAY), false)
})

test('shouldClearSkipNotice: 건너뜀 안내이고 더는 되돌릴 수 없을 때만 지운다', () => {
  const notice = actionNotice('skipped', 'skip', skipped)
  assert.equal(shouldClearSkipNotice(notice, false), true)
  assert.equal(shouldClearSkipNotice(notice, true), false)
  // 다른 안내(409·오류·완료·10분 뒤)는 건드리지 않는다
  for (const other of ['', '이미 처리했거나 기간이 지난 알림이에요.', actionNotice('completed', 'complete', skipped), actionNotice('snoozed', 'snooze', skipped), actionNotice('already', 'skip', skipped), '알림을 불러오지 못했어요.', undefined, null]) assert.equal(shouldClearSkipNotice(other, false), false, String(other))
})

test('routineStore.readOne: 목록에 없는 루틴도 한 건을 읽고, 실패·404·로컬 모드는 던지지 않고 null이다', async () => {
  const row = { id: 'R150', version: 3, title: '스트레칭', time: '08:00', days: [0, 1, 2, 3, 4, 5, 6], recurrence: { frequency: 'none', exceptions: [{ date: TODAY, action: 'skip' }] } }
  const calls = []
  let mode = 'ok'
  const request = async (path) => {
    calls.push(path)
    if (path.includes('/history')) return { items: [], streak: 0, best: 0 }
    if (path === '/api/routine-records/R150') {
      if (mode === 'notFound') throw Object.assign(new Error('없어요'), { status: 404 })
      if (mode === 'network') throw new TypeError('Failed to fetch')
      return row
    }
    return { items: [], page: 0, size: 100, total: 0 }
  }
  let owner = 'U1'
  const store = createRoutineStore({ local: ref([]), request, owner: () => owner, today: () => TODAY })
  await store.whenSettled()
  const one = await store.readOne('R150')
  assert.equal(one.id, 'R150')
  assert.equal(canUndoSkip(skipped_for('R150'), [one], TODAY), true)
  assert.ok(calls.includes('/api/routine-records/R150'))
  assert.equal(store.list.value.length, 0, '목록은 건드리지 않는다')
  mode = 'notFound'; assert.equal(await store.readOne('R150'), null)
  mode = 'network'; assert.equal(await store.readOne('R150'), null)
  owner = null; mode = 'ok'; assert.equal(await store.readOne('R150'), null, '로그아웃(로컬 모드)에서는 읽지 않는다')
  store.stop()
})
const skipped_for = (id) => ({ id: `routine:${id}:${TODAY}`, handled: 'skipped', action: { kind: 'routine', id, date: TODAY } })

test('알림함: 목록에 없는 루틴은 한 건을 읽어 링크를 판단하고(루틴 id마다 한 번), 되돌린 뒤 건너뜀 안내만 지운다', () => {
  const view = read('../src/views/home/NotificationsView.vue')
  assert.ok(/import \{[^}]*\bneedsRoutineLookup\b[^}]*\bshouldClearSkipNotice\b[^}]*\} from '\.\.\/\.\.\/features\/notifications\/notificationClient\.mjs'/.test(view))
  assert.ok(view.includes('needsRoutineLookup(n, undoRoutines.value, today.value)') && view.includes('routineStore.readOne('))
  assert.ok(/const undoRoutines = computed\(\(\) => \[\.\.\.routines\.value, \.\.\.extraRoutines\.value\]\)/.test(view))
  assert.ok(/asked\.has\(/.test(view) && /asked\.add\(/.test(view), '루틴 id마다 한 번만 읽는다')
  assert.ok(/shouldClearSkipNotice\(notificationState\.message, false\)/.test(view) && /notificationState\.message = ''/.test(view))
  assert.ok(!/\.catch\(|console\./.test(view), '읽기 실패는 readOne이 삼키고 화면은 로그를 남기지 않는다')
})

test('낡은 행 배지: 알림함·패널 모두 글자 배지가 제목 줄과 같은 들여쓰기에서 시작한다', () => {
  const view = read('../src/views/home/NotificationsView.vue')
  const panel = read('../src/components/SidePanel.vue')
  assert.ok(/:class="\{[^}]*'notif-stale': isActionStale\(n\) && !n\.handled/.test(view))
  for (const [name, src] of [['알림함', view], ['패널', panel]]) {
    const style = src.slice(src.indexOf('<style scoped>'))
    // 줄바꿈된 배지와 글머리표(종류 글자)가 같은 왼쪽 선에서 시작한다. 고정 px·hex 없이 간격 토큰만 쓴다
    assert.ok(/\.notif-row\.notif-stale \.notif-main\s*\{[^}]*padding-inline-start:\s*var\(--space-sm\)\s*;/.test(style), name)
    assert.ok(/\.notif-row\.notif-stale > \.badge\s*\{[^}]*margin-inline-start:\s*var\(--space-sm\)\s*;/.test(style), name)
    assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(style), name)
  }
  // 처리 가능한 루틴 행·처리됨 행·할 일 행의 규칙은 그대로다
  const panelStyle = panel.slice(panel.indexOf('<style scoped>'))
  assert.ok(/\.notif-row\.notif-routine \.notif-main\s*\{[^}]*flex:\s*1 1 16rem\s*;/.test(panelStyle))
  assert.ok(!/notif-routine[^{]*\.badge|notif-handled/.test(panelStyle))
})
