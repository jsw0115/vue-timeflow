// 비밀번호 감지, 주간보고·공수 보고 글, 차주 계획 이월(설계 4-3·6-5·6-6·7)을 고정한다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { summarize } from '../src/features/work/workSummary.mjs'
import { hasHidden, hideSecrets, isSecretLine, sameHidden, secretLines, showSecrets } from '../src/features/work/secrets.mjs'
import { carryOver } from '../src/features/work/weekPlan.mjs'
import { DEFAULT_TEMPLATE, renderWeekly } from '../src/features/work/weeklyReport.mjs'
import { renderCost } from '../src/features/work/costReport.mjs'

const NAMES = { a: 'A프로젝트', b: 'B프로젝트' }
const item = (projectId, title, over = {}) => ({ id: `${projectId}-${title}`, projectId, projectName: NAMES[projectId], sub: '', title, details: [], status: 'done', excluded: false, ...over })
const log = (date, ...items) => ({ date, items, shares: [] })
const plan = (projectId, title, over = {}) => ({ id: `p-${title}`, projectId, projectName: NAMES[projectId], sub: '', title, state: 'todo', carried: 0, ...over })
const sum = (from, to, logs, leaves = [], over = {}) => summarize({ from, to, today: '2027-01-01', logs, leaves, holidays: [], holidayYears: [2026], ...over })

test('비밀번호로 보이는 줄', () => {
  for (const line of ['비번 abc123!', 'PW: x', '비밀번호=abc123!', '비번은abc123!', '패스워드 / x', 'password abc123!', 'ID admin PW x', 'ftp://admin:abc123!@files.example.com', '10.0.0.1 admin / abc123!', '계정 관리/비밀번호: x', 'PW(abc123!)', 'root:abc123!@db 접속', '비번 123456', '비밀번호는 0412', '비번 변경 abc123!', 'ID/PW admin/1234', '아이디 admin pw 1234',
    'P/W : abc123', 'pass: abc123', '비밀 번호 : 1234', 'PW - abc123', 'PW → abc123', '비밀번호 -> admin123', '아이디 admin / 비번 admin']) assert.equal(isSecretLine(line), true, line)
  for (const line of ['비밀번호 변경 API 연동', 'password 정책 검토', 'password-reset 화면', '/api/auth/password/reset 연동', 'PWA 설정: 완료', 'password(optional) 칸', '12:30@A회의실', '아이디어 정리 pw', '담당 mailto:hong@example.com', '10:00@A동 회의', '서버 10.0.0.1 점검', 'ID/PW 찾기 화면', 'ID·PW 로그인 API 개발', '비밀번호/계정 관리', 'password grant_type 검토', '비밀번호 3회 오류 잠금', '비밀번호 1000자 제한', '비밀번호 재설정 메일 a1@example.com', '비밀번호 - 정책 검토', '비밀번호 → SSO 전환', '아이디/비밀번호 찾기 화면', '아이디·비밀번호 로그인 개발', 'pass 처리: 완료', 'pass: 30건, fail: 2건', 'Pass: 12 / Fail: 3', '/p/w 경로 정리', '', undefined]) assert.equal(isSecretLine(line), false, String(line))
})

test('서버 작업 이름과 해시 방식 이름은 비밀번호가 아니다. 둘레의 진짜 비밀번호는 그대로 잡는다', () => {
  for (const line of ['10.0.0.1 서버 점검 / nginx 재시작', '10.0.0.1:8080 서버 점검/php-fpm 재기동 완료', '비밀번호 SHA256 해시', '비밀번호 SHA-256 해시 적용', '비밀번호를 SHA256으로 암호화']) assert.equal(isSecretLine(line), false, line)
  for (const line of [
    '10.0.0.1 admin / Pass1234!', '10.0.0.1 root / nginx1234', '10.0.0.1 root / nginx', '10.0.0.1 관리자 / nginx', '10.0.0.1 관리자 / qwerty 입니다', '10.0.0.1 홍길동 / qwerty 점검', '10.0.0.1 서버 점검 / nginx1234 재시작',
    '10.0.0.1 서버 점검 / qwerty', '10.0.0.1 배포 / qwerty 점검', '10.0.0.1 점검 / admin 재시작', '10.0.0.1 점검 / password 재시작', '비밀번호 → SHA256 해시', '암호 -> sha-512 해시 접속', '10.0.0.1 서버 점검 / qwerty 로 접속', '10.0.0.1 서버 점검 / nginx 재시작 / admin / abc123!', '10.0.0.1 서버 점검 / nginx 재시작 admin abc123!', '10.0.0.1 admin / qwerty 점검 / nginx 재시작',
    '비밀번호 SHA256abc!', '비밀번호 SHA256', '비밀번호 해시 a1b2c3!', '비밀번호 SHA256 해시 abc123', '비밀번호 SHA256 해시 a1b2c3!', '비밀번호 SHA256 해시: qwerty', '비밀번호 SHA256 해시값 5e884898da28', '비밀번호: SHA256 해시', '비밀번호 SHA256! 해시', '비밀번호 SHA256 입니다', '비밀번호 SHA256 해시, 비번 abc123', 'abc123 비밀번호 SHA256 해시',
  ]) assert.equal(isSecretLine(line), true, line)
})

test('긴 줄도 바로 끝난다(저장 전에 화면에서 줄마다 부른다)', () => {
  const started = Date.now()
  for (const line of ['10.0.0.1 ' + '점검 / '.repeat(300), '10.0.0.1 ' + '점검 / a '.repeat(300), '10.0.0.1 점검 / ' + 'a.'.repeat(900) + ' 점검', '10.0.0.1 점검' + ' '.repeat(1900) + '/ x', '10.0.0.1 ' + 'a'.repeat(1900), '비밀번호 SHA' + '2'.repeat(1900), '비밀번호 SHA256' + ' '.repeat(1900) + 'x', '비밀번호 SHA256 해시 '.repeat(130), 'a'.repeat(2000), '1.'.repeat(1000), ' '.repeat(2000) + 'x', 'pw '.repeat(600), 'id x '.repeat(500), 'pass: '.repeat(400), '비밀 '.repeat(700)]) isSecretLine(line)
  assert.ok(Date.now() - started < 500, `${Date.now() - started}ms`)
})

test('감지한 곳을 항목·칸·줄 번호로 알려 준다', () => {
  const found = secretLines(log('2026-12-14', item('a', '계정 점검', { id: 'i1', details: ['정상', '비번 abc123!'], excluded: true }), item('a', '비번 abc123!', { id: 'i2', sub: 'PW: x' })))
  assert.deepEqual(found, [
    { itemId: 'i1', field: 'details', index: 1, text: '비번 abc123!' },
    { itemId: 'i2', field: 'title', index: 0, text: '비번 abc123!' },
    { itemId: 'i2', field: 'sub', index: 0, text: 'PW: x' },
  ])
})

const WEEK = [
  log('2026-12-14', item('a', '목록 화면 구현', { sub: '예약 모듈', details: ['검색 조건 반영'] })),
  log('2026-12-15', item('a', '목록 화면 구현', { sub: '예약 모듈', details: ['검색 조건 반영'], status: 'doing' }), item('a', '로그 정리', { sub: '알림 모듈' })),
  log('2026-12-16', item('a', '로그 정리', { sub: '알림 모듈' })),
  log('2026-12-17', item('b', '설정 화면 정리'), item('b', '빼는 일', { excluded: true }), item('b', '아직 안 한 일', { status: 'planned' })),
]
const FRIDAY_OFF = [{ type: '연차', owner: '나', status: '승인', startDate: '2026-12-18', endDate: '2026-12-18', leaveDays: 1 }]

test('기본 양식 글이 설계 6-5의 예와 같다. 다른 주의 일지는 넣지 않는다', () => {
  const logs = [log('2026-12-07', item('a', '지난주 일')), ...WEEK]
  const out = renderWeekly({ template: null, name: '홍길동', weekStart: '2026-12-14', logs, summary: sum('2026-12-14', '2026-12-20', logs, FRIDAY_OFF), nextPlan: [plan('a', '응답 속도 확인'), plan('a', '끝낸 일', { state: 'done' }), plan('a', '보류한 일', { state: 'hold' })] })
  assert.equal(out.text, `[ 업무보고 12.18 ] 홍길동
12월 3주차
연차 : 12.18
공수 : A프로젝트 3, B프로젝트 1

[A프로젝트]
(예약 모듈)
 - 목록 화면 구현
   . 검색 조건 반영
(알림 모듈)
 - 로그 정리

[B프로젝트]
 - 설정 화면 정리

<차주 작업 예정>
[A프로젝트]
 - 응답 속도 확인`)
  assert.equal(out.removedLines, 0)
})

test('빈 값만 있는 줄은 빼고, 모르는 자리표시는 남기고, 반차와 미확인·비율 필요를 적는다', () => {
  const logs = [log('2026-12-14', item('a', '{세부} $& 그대로')), log('2026-12-16', item('a', '가'), item('b', '나'))]
  const summary = sum('2026-12-14', '2026-12-18', logs, [{ type: '반차', status: '예정', startDate: '2026-12-18', endDate: '2026-12-18' }])
  const out = renderWeekly({ template: { ...DEFAULT_TEMPLATE, body: '{연차}\n{공수}\n{x} {날짜}\n{작업}' }, weekStart: '2026-12-14', logs, summary, nextPlan: [] })
  assert.equal(out.text, '12.18(반차)\nA프로젝트 1, 미확인 3, 비율 필요 1\n{x} 12.18\n[A프로젝트]\n - {세부} $& 그대로\n - 가\n\n[B프로젝트]\n - 나')
  const none = renderWeekly({ weekStart: '2026-12-14', logs: [], summary: sum('2026-12-14', '2026-12-18', [], [], { today: '2026-12-14' }), nextPlan: [] })
  assert.doesNotMatch(none.text, /연차 :|공수 :/)
})

test('공휴일 자료가 없는 연도는 글에도 적는다', () => {
  const summary = sum('2028-01-03', '2028-01-09', [])
  assert.match(renderWeekly({ weekStart: '2028-01-03', logs: [], summary, nextPlan: [] }).text, /공휴일 자료 없음: 2028년/)
  assert.match(renderCost({ summary, from: '2028-01-03', to: '2028-01-09' }).text, /공휴일 자료 없음: 2028년/)
})

test('이월: 2주 전 계획의 미완료는 carried+1, hold도 넘기고, 뒤에 done이면 안 넘긴다', () => {
  const previous = { date: '2026-11-30', items: [plan('a', '할 일'), plan('a', '보류 일', { state: 'hold', carried: 2 }), plan('a', '끝낸 일', { state: 'done' }), plan('a', '일지에서 끝낸 일', { state: 'doing' })] }
  const logs = [
    log('2026-11-27', item('a', '범위 앞', { status: 'planned' })),
    log('2026-12-01', item('a', '끝낸 일', { status: 'doing' })),
    log('2026-12-08', item('a', '일지에서 끝낸 일'), item('b', '새 일', { status: 'planned', details: ['응답 속도 확인 예정', '검색 조건 반영'] })),
    log('2026-12-09', item('b', '하던 일', { status: 'doing' }), item('b', '빼는 일', { status: 'planned', excluded: true }), item('b', '다음에 끝낸 일', { status: 'planned' })),
    log('2026-12-10', item('b', '다음에 끝낸 일')),
    log('2026-12-14', item('b', '이번 주 일', { status: 'planned' })),
  ]
  const out = carryOver({ plan: null, previous, logs, weekStart: '2026-12-14' })
  assert.deepEqual(out.items.map((i) => [i.title, i.state, i.carried]), [['할 일', 'todo', 1], ['보류 일', 'hold', 3], ['새 일', 'todo', 0], ['하던 일', 'doing', 0]])
  assert.deepEqual(out.candidates, [{ id: 'b-새 일-0', projectId: 'b', projectName: 'B프로젝트', sub: '', title: '응답 속도 확인', state: 'todo', carried: 0 }])
  assert.equal(new Set([...out.items, ...out.candidates].map((i) => i.id)).size, out.items.length + out.candidates.length)
})

test('이월: 계획이 없으면 4주 전부터, 있으면 8주까지만 본다. 다시 연 완료 작업은 다시 넘긴다', () => {
  const logs = [log('2026-10-16', item('a', '8주 밖', { status: 'planned' })), log('2026-11-13', item('a', '4주 밖', { status: 'planned' })), log('2026-11-16', item('a', '4주 안', { status: 'planned' }))]
  assert.deepEqual(carryOver({ plan: null, previous: null, logs, weekStart: '2026-12-14' }).items.map((i) => i.title), ['4주 안'])
  assert.deepEqual(carryOver({ plan: null, previous: { date: '2026-09-07', items: [] }, logs, weekStart: '2026-12-14' }).items.map((i) => i.title), ['4주 밖', '4주 안'])
  const reopened = carryOver({ plan: null, previous: { date: '2026-11-30', items: [plan('a', '다시 연 일', { state: 'done' })] }, logs: [log('2026-12-08', item('a', '다시 연 일', { status: 'doing' }))], weekStart: '2026-12-14' })
  assert.deepEqual(reopened.items.map((i) => i.title), ['다시 연 일'])
})

test('이월: 하위 구분만 다른 같은 일을 합칠 때 보고에서 뺀 항목이 끝난 일을 되살리지 않고, 이미 두 줄로 저장한 계획은 한 줄로 넘긴다', () => {
  const at = (logs, previous = null) => carryOver({ plan: null, previous, logs, weekStart: '2026-12-14' }).items.map((i) => [i.sub, i.title, i.state])
  const done = log('2026-12-07', item('a', '회의', { sub: 'X' }))
  assert.deepEqual(at([done, log('2026-12-08', item('a', '회의', { status: 'doing', excluded: true }))]), [])
  assert.deepEqual(at([done, log('2026-12-08', item('a', '회의', { status: 'doing' }))]), [['X', '회의', 'doing']], '빼지 않았으면 다시 연 일이다')
  assert.deepEqual(at([log('2026-12-07', item('a', '회의', { sub: 'X', status: 'doing' })), log('2026-12-08', item('a', '회의', { excluded: true }))]), [], '뺀 항목도 완료 표시에는 쓴다')
  const goingOn = { date: '2026-12-07', items: [plan('a', '회의', { sub: 'X', state: 'doing' })] }
  assert.deepEqual(at([done, log('2026-12-08', item('a', '회의', { status: 'doing', excluded: true }))], goingOn), [['X', '회의', 'doing']], '지난 계획의 남은 일은 사라지지 않는다')
  const uneven = { date: '2026-12-07', items: [plan('a', '회의', { state: 'doing', carried: 2 }), plan('a', '회의', { id: 'p-x', sub: 'X', state: 'hold' })] }
  assert.deepEqual(carryOver({ plan: null, previous: uneven, logs: [], weekStart: '2026-12-14' }).items.map((i) => [i.id, i.state, i.carried]), [['p-x', 'doing', 3]], '두 줄 가운데 더 진행된 상태와 큰 이월 횟수를 남긴다')
  const twice = { date: '2026-12-07', items: [plan('a', '회의'), plan('a', '회의', { id: 'p-x', sub: 'X', state: 'doing' })] }
  assert.deepEqual(at([], twice), [['X', '회의', 'doing']])
  assert.deepEqual(at([], { ...twice, items: [...twice.items, plan('a', '회의', { id: 'p-y', sub: 'Y' })] }).length, 3, '하위 구분이 둘이면 어느 것인지 몰라 그대로 둔다')
})

test('저장한 계획은 그대로 두고, 없는 작업만 후보로 보인다', () => {
  const saved = { date: '2026-12-14', items: [plan('a', '저장한 일'), plan('a', '비번 abc123!')] }
  const logs = [log('2026-12-08', item('a', ' 저장한 일 ', { status: 'planned' }), item('a', '뒤에 적은 일', { status: 'planned', details: ['(추가) 문서 정리(예정)', 'x'.repeat(300) + ' 예정'] }))]
  const out = carryOver({ plan: saved, previous: null, logs, weekStart: '2026-12-14' })
  assert.deepEqual(out.items, saved.items)
  assert.deepEqual(out.candidates.map((c) => c.title), ['뒤에 적은 일', '(추가) 문서 정리', 'x'.repeat(200)])
})

test('비밀번호는 보고 글·차주 예정·주요 작업·이월 어디에도 없다', () => {
  const logs = [log('2026-12-14',
    item('a', '비번 abc123!', { status: 'planned' }),
    item('a', '비번 abc123!', { details: ['함께 빠지는 줄'] }),
    item('a', '서버 점검', { sub: '비번 abc123!', status: 'doing', details: ['비번 abc123!', '비번 abc123! 확인 예정', '정상 줄'] }))]
  const summary = sum('2026-12-14', '2026-12-18', logs)
  const weekly = renderWeekly({ weekStart: '2026-12-14', logs, summary, nextPlan: [plan('a', '비번 abc123!'), plan('a', '확인', { sub: '비번 abc123!' })] })
  const cost = renderCost({ summary, from: '2026-12-14', to: '2026-12-18' })
  const carried = carryOver({ plan: null, previous: { date: '2026-12-07', items: [plan('b', '비번 abc123!')] }, logs, weekStart: '2026-12-21' })
  assert.doesNotMatch(weekly.text + cost.text + JSON.stringify([carried, summary.projects]), /abc123!/)
  assert.doesNotMatch(weekly.text, /함께 빠지는 줄/)
  assert.match(weekly.text, /서버 점검\n {3}\. 정상 줄/)
  // 뺀 줄: 제목 1 + 그 항목의 세부 1, 하위 구분 1, 세부 2, 차주 제목 1·하위 1
  assert.equal(weekly.removedLines, 7)
  assert.equal(cost.removedLines, 1)
  assert.deepEqual(carried.items.map((i) => [i.title, i.sub]), [['서버 점검', '']])
})

test('하위 구분을 지우고 넘긴 작업은 뒤의 일지에서 done이면 더 넘기지 않는다', () => {
  const previous = { date: '2026-12-07', items: [plan('a', '서버 점검', { state: 'doing' })] }
  const out = carryOver({ plan: null, previous, logs: [log('2026-12-08', item('a', '서버 점검', { sub: '비번 abc123!' }))], weekStart: '2026-12-14' })
  assert.deepEqual(out.items, [])
})

// ── 하위 구분을 비운 일(IMP-061 (10)) ──
const SUB = (sub, over = {}) => ({ sub, id: `i-${sub}`, ...over })
const shown = (rows) => rows.map((row) => [row.title, row.sub, row.state])
const next = (over) => carryOver({ plan: null, previous: null, logs: [], weekStart: '2026-12-14', ...over })

test('하위 구분을 비운 계획과 적은 일지는 같은 일이라 한 번만 나오고, 어느 쪽이 끝나도 끝난 것이다', () => {
  for (const [mine, theirs] of [['', 'API'], ['API', '']]) {
    const previous = (state) => ({ date: '2026-12-07', items: [plan('a', '점검', { sub: mine, state })] })
    const logs = (status, date = '2026-12-08') => [log(date, item('a', ' 점검 ', SUB(theirs, { status })))]
    const name = `계획 '${mine}' 일지 '${theirs}'`
    assert.deepEqual(shown(next({ previous: previous('todo'), logs: logs('planned') }).items), [['점검', mine, 'todo']], name)
    assert.deepEqual(next({ previous: previous('todo'), logs: logs('done') }).items, [], `${name}: 일지에서 끝냄`)
    assert.deepEqual(next({ previous: previous('done'), logs: logs('planned') }).items, [], `${name}: 계획에서 끝냄`)
    assert.deepEqual(shown(next({ previous: { ...previous('done'), date: '2026-11-30' }, logs: logs('doing') }).items), [[' 점검 ', theirs, 'doing']], `${name}: 끝낸 주 뒤에 다시 엶`)
    // 저장한 계획이 있으면 후보로도 나오지 않는다. 세부 줄에서 찾은 것도 같다
    const saved = { date: '2026-12-14', items: [plan('a', '점검', { sub: mine }), plan('a', '문서 정리', { sub: mine })] }
    const out = next({ plan: saved, logs: [log('2026-12-08', item('a', '점검', SUB(theirs, { status: 'planned', details: ['문서 정리 예정'] })))] })
    assert.deepEqual(out.items, saved.items, name)
    assert.deepEqual(out.candidates, [], name)
  }
})

test('일지끼리도 하위 구분을 비운 줄은 같은 일이다: 마지막 상태를 따르고 하위 구분은 남긴다', () => {
  const two = (first, second) => next({ logs: [log('2026-12-08', item('a', '점검', first)), log('2026-12-09', item('a', '점검', second))] }).items
  assert.deepEqual(two(SUB('', { status: 'planned' }), SUB('API')), [])
  assert.deepEqual(shown(two(SUB('API', { status: 'planned' }), SUB('', { status: 'doing' }))), [['점검', 'API', 'doing']])
  assert.deepEqual(shown(two(SUB('API', { status: 'planned' }), SUB('', { status: 'planned', excluded: true }))), [['점검', 'API', 'todo']], '보고에서 뺀 줄 때문에 사라지지 않는다')
  const sameDay = next({ logs: [log('2026-12-08', item('a', '점검', SUB('', { status: 'planned' })), item('a', '점검', SUB('API')))] }).items
  assert.equal(sameDay.length, 1, '같은 날 끝낸 줄과 예정 줄을 함께 적었으면 예정이 사라지지 않는다')
})

test('하위 구분이 둘 이상이면 비운 것이 어느 쪽인지 모르므로 합치지 않고 모두 남긴다', () => {
  const both = (a, b) => [log('2026-12-08', item('a', '점검', SUB('API', { status: a })), item('a', '점검', SUB('알림', { status: b })))]
  const blank = { date: '2026-12-07', items: [plan('a', '점검')] }
  assert.deepEqual(next({ previous: blank, logs: both('planned', 'planned') }).items.map((row) => row.sub), ['', 'API', '알림'])
  assert.deepEqual(next({ previous: blank, logs: both('planned', 'done') }).items.map((row) => row.sub), ['', 'API'])
  assert.deepEqual(next({ plan: { ...blank, date: '2026-12-14' }, logs: both('planned', 'done') }).candidates.map((row) => row.sub), ['API'])
  const pair = { date: '2026-12-07', items: [plan('a', '점검', { sub: 'API' }), plan('a', '점검', { sub: '알림' })] }
  assert.deepEqual(next({ previous: pair, logs: [log('2026-12-08', item('a', '점검'))] }).items.map((row) => row.sub), ['API', '알림'])
  // 양쪽 모두 적었고 다르면 다른 일이다. 프로젝트나 제목이 달라도 그렇다
  assert.deepEqual(next({ previous: { date: '2026-12-07', items: [plan('a', '점검', { sub: 'API' })] }, logs: both('done', 'planned') }).items.map((row) => row.sub), ['알림'])
  assert.equal(next({ previous: blank, logs: [log('2026-12-08', item('b', '점검', SUB('API', { status: 'planned' })), item('a', '점검 2', SUB('API', { status: 'planned' })))] }).items.length, 3)
})

const COST_LOGS = [log('2026-12-01', item('a', '목록 화면 구현')), log('2026-12-02', item('a', '로그 정리')), log('2026-12-03', item('b', '설정 화면 정리'))]
const costSummary = () => sum('2026-12-01', '2026-12-07', COST_LOGS, [{ type: '연차', status: '승인', startDate: '2026-12-04', endDate: '2026-12-04', leaveDays: 1 }], { today: '2026-12-07' })

test('공수 보고 글: 주차별·프로젝트별·주요 작업, 단가를 안 켜면 금액이 없다', () => {
  for (const rates of [undefined, null, { enabled: false, rates: [{ projectId: 'a', rate: 100000 }] }]) {
    const out = renderCost({ summary: costSummary(), from: '2026-12-01', to: '2026-12-07', rates })
    assert.doesNotMatch(out.text, /원|단가|금액|100,000/)
    assert.equal(out.total, null)
    assert.deepEqual(Object.keys(out.rows[0]), ['projectId', 'name', 'md', 'ratioAll', 'ratioWorked'])
  }
  const { text } = renderCost({ summary: costSummary(), from: '2026-12-01', to: '2026-12-07' })
  const lines = text.split('\n').map((line) => line.replace(/ +/g, ' '))
  assert.deepEqual(lines, [
    '[공수 집계] 2026.12.01 ~ 12.07',
    '근무일 5일 · 연차 1일 · 남은 근무일 1일',
    '',
    '주차 A프로젝트 B프로젝트 연차',
    '12월 1주차 2 1 1',
    '12월 2주차 0 0 0',
    '',
    '프로젝트 MD 전체(연차 포함) 실투입(연차 제외)',
    'A프로젝트 2 50.0% 66.7%',
    'B프로젝트 1 25.0% 33.3%',
    '',
    '[A프로젝트] 주요 작업',
    ' - 목록 화면 구현',
    ' - 로그 정리',
    '',
    '[B프로젝트] 주요 작업',
    ' - 설정 화면 정리',
  ])
})

test('단가를 켜면 MD × 단가를 원 단위로 반올림하고, 없는 프로젝트는 -', () => {
  const rates = { enabled: true, rates: [{ projectId: 'a', rate: 100001 }] }
  const half = sum('2026-12-01', '2026-12-03', COST_LOGS, [{ type: '반차', status: '승인', startDate: '2026-12-01', endDate: '2026-12-01' }])
  const out = renderCost({ summary: half, from: '2026-12-01', to: '2026-12-03', rates })
  assert.deepEqual(out.rows.map((row) => [row.md, row.rate, row.amount]), [[1.5, 100001, 150002], [1, null, null]])
  assert.equal(out.total, 150002)
  assert.match(out.text, /단가 +금액/)
  assert.match(out.text, /100,001원 +150,002원/)
  assert.match(out.text, /B프로젝트 .*% +- +-\n/)
  assert.match(out.text, /합계 150,002원 \(단가를 넣은 프로젝트만\)/)
  const all = renderCost({ summary: half, from: '2026-12-01', to: '2026-12-03', rates: { enabled: true, rates: [...rates.rates, { projectId: 'b', rate: 0 }] } })
  assert.match(all.text, /합계 150,002원\n/)
  assert.equal(renderCost({ summary: half, from: '2026-12-01', to: '2026-12-03', rates: { enabled: true, rates: [] } }).total, null)
})

test('보관할 글에서 뺀 비밀번호 줄은 같은 기록을 주면 제자리에 돌아오고, 없으면 그 줄만 빠진다', () => {
  const saved = { items: [{ title: '배포', detail: '하나\n비밀번호: abc123!\n둘' }] }, typed = { items: [{ title: 'PW: zxc987!', detail: '새 줄\n하나\n비밀번호: abc123!\n둘' }], md: 1, none: null }
  const kept = hideSecrets(typed, saved)
  assert.deepEqual([/abc123|zxc987/.test(JSON.stringify(kept)), hasHidden(kept), hasHidden(saved)], [false, true, false])
  assert.deepEqual(showSecrets(kept, saved), { ...typed, items: [{ title: '배포', detail: typed.items[0].detail }] })
  assert.deepEqual(showSecrets(kept), { ...typed, items: [{ title: '', detail: '새 줄\n하나\n둘' }] })
  assert.deepEqual([sameHidden(hideSecrets(saved, saved), saved), sameHidden(kept, saved), sameHidden({ title: 'PW: zxc987!' }, { title: '비밀번호: abc123!' })], [true, false, false])
})
