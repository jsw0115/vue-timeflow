// 업무일지 공수 계산(설계 6-1·6-2·6-4)을 손계산 예시로 고정한다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { summarize, weekStart, weekLabel, taskKey } from '../src/features/work/workSummary.mjs'

const item = (projectId, title, over = {}) => ({ id: `${projectId}-${title}`, projectId, projectName: projectId === 'a' ? 'A프로젝트' : 'B프로젝트', sub: '', title, details: [], status: 'done', excluded: false, ...over })
const log = (date, ...items) => ({ date, items, shares: [] })
const leave = (startDate, endDate, over = {}) => ({ type: '연차', owner: '나', status: '승인', startDate, endDate, leaveDays: 1, ...over })
const run = (from, to, over = {}) => summarize({ from, to, today: '2027-01-01', logs: [], leaves: [], holidays: [], holidayYears: [2026], ...over })

test('2026-12-01~24: A 11일·B 4일·연차 3일 → 근무일 18, 61.1%·73.3%', () => {
  const a = ['01', '02', '03', '04', '07', '08', '09', '10', '11', '14', '15'].map((d) => log(`2026-12-${d}`, item('a', '목록 화면 구현')))
  const b = ['16', '17', '18', '21'].map((d) => log(`2026-12-${d}`, item('b', '설정 화면 정리')))
  const s = run('2026-12-01', '2026-12-24', { logs: [...a, ...b], leaves: [leave('2026-12-22', '2026-12-24', { leaveDays: 3 })] })
  assert.equal(s.workdays, 18)
  assert.equal(s.leaveDays, 3)
  assert.equal(s.unknown + s.needsSplit + s.remaining, 0)
  assert.deepEqual(s.projects, [
    { projectId: 'a', name: 'A프로젝트', md: 11, ratioAll: 61.1, ratioWorked: 73.3, titles: ['목록 화면 구현'] },
    { projectId: 'b', name: 'B프로젝트', md: 4, ratioAll: 22.2, ratioWorked: 26.7, titles: ['설정 화면 정리'] },
  ])
  assert.deepEqual(s.leaveDates, [{ date: '2026-12-22', half: false }, { date: '2026-12-23', half: false }, { date: '2026-12-24', half: false }])
  assert.deepEqual(s.days[0], { date: '2026-12-01', kind: 'work', capacity: 1, shares: [{ projectId: 'a', md: 1 }], state: 'ok', mismatch: false })
})

test('2026-04-20~05-20, 공휴일 05-01·05-05 → 근무일 21', () => {
  const s = run('2026-04-20', '2026-05-20', { holidays: [{ date: '2026-05-01', name: '노동절' }, { date: '2026-05-05', name: '어린이날' }] })
  assert.equal(s.workdays, 21)
  assert.equal(s.days.find((d) => d.date === '2026-05-01').kind, 'holiday')
  assert.equal(s.days.find((d) => d.date === '2026-04-25').kind, 'weekend')
})

test('월 경계 연차는 기간 안 근무일만, 다른 담당자는 세지 않고, 취소는 무시한다', () => {
  const s = run('2026-12-01', '2026-12-31', { leaves: [
    leave('2026-11-30', '2026-12-01', { leaveDays: 2 }),
    leave('2026-12-02', '2026-12-02', { owner: '동료' }),
    leave('2026-12-03', '2026-12-03', { status: '취소' }),
  ] })
  assert.equal(s.leaveDays, 1)
  assert.equal(s.skippedLeaves, 1)
  assert.equal(s.days.find((d) => d.date === '2026-12-03').kind, 'work')
})

test('반차·0.5일 연차는 반, 같은 날 겹쳐도 1까지, 휴무는 담당자와 상관없이 비근무일이다', () => {
  const s = run('2026-12-01', '2026-12-04', { logs: [log('2026-12-01', item('a', '목록 화면 구현'))], leaves: [
    leave('2026-12-01', '2026-12-01', { type: '반차', leaveDays: 0.5, owner: '' }),
    leave('2026-12-02', '2026-12-02', { leaveDays: 0.5 }),
    leave('2026-12-03', '2026-12-03'),
    leave('2026-12-03', '2026-12-03', { type: '반차', leaveDays: 0.5 }),
    { type: '휴무', owner: '동료', status: '예정', startDate: '2026-12-04', endDate: '2026-12-04' },
  ] })
  assert.deepEqual(s.days.map((d) => [d.kind, d.capacity]), [['half', 0.5], ['half', 0.5], ['leave', 0], ['off', 0]])
  assert.deepEqual(s.days[0].shares, [{ projectId: 'a', md: 0.5 }])
  assert.equal(s.leaveDays, 2)
  assert.equal(s.workdays, 3)
  assert.equal(s.skippedLeaves, 0)
})

test('프로젝트 둘에 shares가 없으면 비율 필요, 그 날은 합계에 없다', () => {
  const s = run('2026-12-01', '2026-12-01', { logs: [log('2026-12-01', item('a', '가'), item('b', '나'))] })
  assert.equal(s.needsSplit, 1)
  assert.equal(s.days[0].state, 'needsSplit')
  assert.deepEqual(s.days[0].shares, [])
  assert.deepEqual(s.projects.map((p) => [p.md, p.ratioAll, p.ratioWorked]), [[0, null, null], [0, null, null]])
})

test('뺀 항목만 있는 지난 날은 미확인, 오늘과 앞 날은 남은 근무일이다', () => {
  const s = run('2026-12-01', '2026-12-03', { today: '2026-12-02', logs: [log('2026-12-01', item('a', '가', { excluded: true })), log('2026-12-02', item('a', '나', { status: 'planned' }))] })
  assert.deepEqual(s.days.map((d) => d.state), ['unknown', 'remaining', 'remaining'])
  assert.equal(s.unknown, 1)
  assert.equal(s.remaining, 2)
  assert.deepEqual(s.projects, [])
})

test('직접 나눈 값: 합이 하루 몫과 다르면 표시하고, 휴일 근무는 shares가 있을 때만 센다', () => {
  const split = (date, shares, ...items) => ({ date, items, shares })
  const s = run('2026-12-04', '2026-12-07', { logs: [
    split('2026-12-04', [{ projectId: 'a', md: 0.3 }, { projectId: 'b', md: 0.6 }], item('a', '가'), item('b', '나')),
    log('2026-12-05', item('a', '가')),
    split('2026-12-06', [{ projectId: 'a', md: 0.5 }], item('a', '가')),
    split('2026-12-07', [{ projectId: 'c', md: 1 }]),
  ] })
  assert.deepEqual(s.days.map((d) => [d.state, d.mismatch]), [['ok', true], ['none', false], ['ok', false], ['ok', false]])
  assert.deepEqual(s.projects.map((p) => [p.name, p.md]), [['c', 1], ['A프로젝트', 0.8], ['B프로젝트', 0.6]])
})

test('주요 작업은 제목을 합쳐 일한 날이 많은 순이고 이름은 마지막 저장 값이다', () => {
  const s = run('2026-12-01', '2026-12-03', { logs: [
    log('2026-12-01', item('a', '로그 정리')),
    log('2026-12-02', item('a', 'API 연동', { sub: '예약' })),
    log('2026-12-03', item('a', ' api 연동 ', { sub: '알림', projectName: 'A프로젝트 2차' })),
    log('2026-12-09', item('b', '기간 밖')),
  ] })
  assert.equal(s.projects.length, 1)
  assert.equal(s.projects[0].name, 'A프로젝트 2차')
  assert.deepEqual(s.projects[0].titles, ['API 연동', '로그 정리'])
})

test('공휴일 자료가 없는 연도를 알린다', () => {
  assert.deepEqual(run('2026-12-31', '2027-01-02').missingHolidayYears, [2027])
})

test('주 시작·주차 이름·같은 작업 키', () => {
  assert.equal(weekStart('2026-12-13'), '2026-12-07')
  assert.equal(weekStart('2026-12-14'), '2026-12-14')
  assert.equal(weekLabel('2026-11-30'), '12월 1주차')
  assert.equal(weekLabel('2026-12-14'), '12월 3주차')
  assert.equal(taskKey({ projectId: 'a', sub: ' API ', title: 'Log 정리 ' }), taskKey({ projectId: 'a', sub: 'api', title: 'log 정리' }))
  assert.notEqual(taskKey({ projectId: 'a', title: '가' }), taskKey({ projectId: 'a', sub: '나', title: '가' }))
})
