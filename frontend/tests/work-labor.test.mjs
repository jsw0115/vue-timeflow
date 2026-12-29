// 공수 계산(DEC-259)의 입력 정리·검사, 산정·합계, 단가 채우기와 업무일지 불러오기 계산, 화면의 저장·확정·충돌을 검증한다.
import assert from 'node:assert/strict'
import test from 'node:test'
import { byProject, logEffort, plannedMd, rowProblems, sameItems, toBody, toDraft, totals, withRate } from '../src/features/work/labor.mjs'

const row = (extra = {}) => ({ id: 'r1', title: '화면 개발', role: '프런트엔드', projectId: 'p1', people: 2, days: 10, ratio: 50, rate: 400000, actualMd: 9.5, ...extra })

test('초안은 칸 순서가 고정이고 다시 보내도 같다. 없는 값은 빈 칸이다', () => {
  const shuffled = { actualMd: 9.5, title: '화면 개발', rate: 400000, id: 'r1', days: 10, projectId: 'p1', ratio: 50, people: 2, role: '프런트엔드' }
  assert.equal(JSON.stringify(toDraft({ items: [shuffled] })), JSON.stringify({ items: [row()] }))
  assert.equal(JSON.stringify(toDraft(toBody({ items: [row()] }))), JSON.stringify({ items: [row()] }))
  assert.deepEqual(toDraft(null), { items: [] })
  assert.deepEqual(toDraft({ items: [{ id: 'r2', title: '조사', people: 1, days: 1, ratio: 100, actualMd: 0 }] }).items[0], { id: 'r2', title: '조사', role: '', projectId: '', people: 1, days: 1, ratio: 100, rate: '', actualMd: 0 })
  assert.ok(sameItems(toDraft({ items: [shuffled] }), toDraft({ items: [row()] })))
  assert.ok(!sameItems({ items: [row()] }, { items: [row({ actualMd: 9 })] }))
})

test('보낼 값은 글의 앞뒤 공백을 지우고 빈 역할·프로젝트·단가를 뺀다. 0은 남는다', () => {
  assert.deepEqual(toBody({ items: [row({ title: ' 조사 ', role: '  ', projectId: '', rate: '' })] }).items[0], { id: 'r1', title: '조사', people: 2, days: 10, ratio: 50, actualMd: 9.5 })
  assert.equal(toBody({ items: [row({ rate: 0 })] }).items[0].rate, 0)
})

test('빈 칸과 범위 밖을 칸 이름으로 알리고 서버 한도와 같다', () => {
  assert.equal(rowProblems(row()).size, 0)
  assert.equal(rowProblems(row({ role: '', projectId: '', rate: '', actualMd: 0 })).size, 0)
  for (const [key, bad] of Object.entries({
    title: ['', '  ', '가'.repeat(201)], role: ['가'.repeat(101)], people: ['', 0, 101, 1.5], days: ['', 0, 32, 1.5], ratio: ['', 0, 101, 1.5],
    rate: [-1, 100000001, 1.5], actualMd: ['', -0.01, 3100.01, 0.001],
  })) for (const value of bad) assert.deepEqual([...rowProblems(row({ [key]: value }))], [key], `${key}=${value}`)
  for (const [key, good] of Object.entries({ title: ['가'.repeat(200)], role: ['가'.repeat(100)], people: [1, 100], days: [1, 31], ratio: [1, 100], rate: [0, 100000000], actualMd: [0, 0.25, 0.29, 3100] }))
    for (const value of good) assert.equal(rowProblems(row({ [key]: value })).size, 0, `${key}=${value}`)
})

test('산정 MD는 소수 둘째 자리이고 인원·기간·투입률이 잘못되면 없다', () => {
  assert.equal(plannedMd(row()), 10)
  assert.equal(plannedMd(row({ people: 1, days: 3, ratio: 33 })), 0.99)
  assert.equal(plannedMd(row({ title: '', actualMd: '' })), 10)
  for (const extra of [{ people: '' }, { days: 0 }, { ratio: 101 }]) assert.equal(plannedMd(row(extra)), null)
})

test('합계의 비용은 실제 MD × 일단가이고 산정이 0이면 비율이 없다', () => {
  const rows = [row(), row({ id: 'r2', people: 1, days: 1, ratio: 100, actualMd: 1.25, rate: '' }), row({ id: 'r3', people: 1, days: 1, ratio: 10, actualMd: 0.2, rate: 0 })]
  assert.deepEqual(totals(rows), { planned: 11.1, actual: 10.95, diff: -0.15, cost: 3800000, pending: 1, ratio: 99 })
  assert.deepEqual(totals([row({ people: '', actualMd: 3 })]), { planned: 0, actual: 3, diff: 3, cost: 1200000, pending: 0, ratio: null })
  assert.deepEqual(totals([]), { planned: 0, actual: 0, diff: 0, cost: 0, pending: 0, ratio: null })
})

test('편차가 0.5 MD보다 작으면 일치로 본다', () => {
  assert.equal(totals([row({ actualMd: 9.51 })]).pending, 0)
  assert.equal(totals([row({ actualMd: 10.49 })]).pending, 0)
  assert.equal(totals([row({ actualMd: 10.5 })]).pending, 1)
})

test('프로젝트별 집계는 projectId로, 없으면 제목으로 묶는다', () => {
  const groups = byProject([row(), row({ id: 'r2', title: '다른 제목', actualMd: 0.5 }), row({ id: 'r3', projectId: '', title: '조사', actualMd: 1 }), row({ id: 'r4', projectId: '', title: '조사 ', people: '', actualMd: 1 })])
  assert.deepEqual(groups.map(({ projectId, title, planned, actual, cost, ratio }) => [projectId, title, planned, actual, cost, ratio]), [
    ['p1', '화면 개발', 20, 10, 4000000, 50], ['', '조사', 10, 2, 800000, 20],
  ])
})

test('프로젝트를 고르면 빈 단가만 한 번 채운다', () => {
  const rates = [{ projectId: 'p1', rate: 500000 }, { projectId: 'p2', rate: 200000000 }]
  assert.equal(withRate(row({ rate: '' }), rates).rate, 500000)
  assert.equal(withRate(row({ rate: 0 }), rates).rate, 0)
  assert.equal(withRate(row({ rate: 300000, projectId: 'p2' }), rates).rate, 300000)
  assert.equal(withRate(row({ rate: '', projectId: 'p9' }), rates).rate, '')
  assert.equal(withRate(row({ rate: '' }), undefined).rate, '')
  // 한도(1억 원)를 넘는 단가가 채워지면 그 칸이 문제로 잡힌다
  assert.deepEqual([...rowProblems(withRate(row({ rate: '', projectId: 'p2' }), rates))], ['rate'])
})

test('불러올 공수: 없음·같음·채움·바꿈을 가르고 겹침과 빠진 날을 센다', () => {
  const summary = { projects: [{ projectId: 'p1', md: 7.5 }, { projectId: 'p2', md: 0 }], needsSplit: 2, unknown: 1 }
  const target = row(), others = [target, row({ id: 'r2', actualMd: 0 }), row({ id: 'r3', projectId: 'p2', actualMd: 5 })]
  assert.deepEqual(logEffort(summary, target, others), { md: 7.5, kind: 'replace', overlap: false, left: 3 })
  assert.equal(logEffort(summary, row({ actualMd: 7.5 }), others).kind, 'same')
  for (const actualMd of ['', 0]) assert.equal(logEffort(summary, row({ actualMd }), others).kind, 'fill')
  assert.equal(logEffort(summary, target, [...others, row({ id: 'r4', actualMd: 1 })]).overlap, true)
  assert.equal(logEffort(summary, row({ projectId: 'p2' }), others).kind, 'none')
  assert.equal(logEffort(summary, row({ projectId: 'p9' }), others).kind, 'none')
})
