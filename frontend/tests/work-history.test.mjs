// 업무 히스토리와 인수인계 문서(DEC-258·DEC-260)의 누적 계산, 저장·내보내기와 처리방침 문구를 검증한다.
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { handoverItems, handoverSections, projectName, secretCount } from '../src/features/work/handover.mjs'
import { summarize } from '../src/features/work/workSummary.mjs'

const read = (path) => readFileSync(new URL('../src/' + path, import.meta.url), 'utf8')

test('처리방침의 업무 기록에 공수 계산표와 인수인계 문서, 적은 다른 사람의 정보가 있다', () => {
  const legal = read('components/LegalDocument.vue')
  assert.match(legal, /업무 기록\(공수 계산표, 인수인계 문서 포함\. 인수인계 문서에 이용자가 적은 인수자 이름과 담당자·연락처 같은 다른 사람의 정보 포함\)/)
  // 판은 그대로 v2.6이다
  assert.match(legal, /\[PRIVACY\]: 'v2\.6 · 2027\.01\.01 시행'/)
})

const item = (projectId, title, extra = {}) => ({ id: projectId + title, projectId, projectName: '', sub: '', title, details: [], status: 'done', excluded: false, ...extra })
const log = (date, items, shares = []) => ({ date, items, shares })

test('프로젝트가 하나인 날은 나눈 값이 없어도 합계에 든다', () => {
  const summary = summarize({ from: '2026-12-01', to: '2026-12-03', today: '2026-12-29', leaves: [], holidays: [], holidayYears: [2026], logs: [
    log('2026-12-01', [item('p1', '화면 개발')]),
    log('2026-12-02', [item('p1', '화면 개발'), item('p2', '회의')], [{ projectId: 'p1', md: 0.25 }, { projectId: 'p2', md: 0.75 }]),
    log('2026-12-03', [item('p2', '회의')]),
  ] })
  assert.deepEqual(handoverItems(summary.projects, new Map([['p1', '타임바']])), [
    { projectId: 'p2', name: '이름 없는 프로젝트', md: 1.75, tasks: '회의' },
    { projectId: 'p1', name: '타임바', md: 1.25, tasks: '화면 개발' },
  ])
})

test('프로젝트 이름은 일지, WBS, 이름 없는 프로젝트 순이고 ID를 보이지 않는다', () => {
  const titles = new Map([['p1', 'WBS 제목']])
  assert.equal(projectName({ projectId: 'p1', name: '일지 이름' }, titles), '일지 이름')
  assert.equal(projectName({ projectId: 'p1', name: 'p1' }, titles), 'WBS 제목')
  assert.equal(projectName({ projectId: 'p2', name: 'p2' }, titles), '이름 없는 프로젝트')
  assert.equal(projectName({ projectId: 'p2', name: '  ' }, titles), '이름 없는 프로젝트')
  assert.equal(projectName({ projectId: 'p2', name: 'p2' }, titles, 'Untitled project'), 'Untitled project')
})

test('작업 제목은 전체를 이어 1000자까지 담고 글자를 반으로 자르지 않는다', () => {
  const tasks = (titles) => handoverItems([{ projectId: 'p1', name: 'A', md: 1, titles }], new Map())[0].tasks
  assert.equal(tasks(['하나', '둘', '셋', '넷', '다섯', '여섯']), '하나, 둘, 셋, 넷, 다섯, 여섯')
  assert.equal(tasks(['가'.repeat(700), '나'.repeat(700)]).length, 1000)
  assert.equal(tasks(['가'.repeat(999) + '\u{1F600}']), '가'.repeat(999))
})

const doc = { title: '<b>인수</b>인계', receiver: '받는 사람', author: '쓰는 사람', from: '2026-01-01', to: '2026-12-31', items: [{ projectId: 'p1', name: 'A<b>', md: 12.25, tasks: '화면 개발, QA 대응' }],
  pending: '남은 일\n\n  배포 확인  ', contacts: 'API 문의 - 민준 (minjun@timebar.kr)\n관리자 비밀번호: test-Pass-1234', cautions: 'VPN 비번 123456' }

test('비밀번호로 보이는 줄은 내보낼 값에서 빠지고 수가 맞는다. 담당자 줄은 남는다', () => {
  assert.equal(secretCount(doc), 2)
  assert.equal(secretCount({ title: '문서' }), 0)
  const sections = handoverSections(doc, '2026-12-29')
  assert.deepEqual(sections, [
    { type: 'title', text: '<b>인수</b>인계' },
    { type: 'meta', text: '기간 2026-01-01 ~ 2026-12-31 · 인계자 쓰는 사람 → 인수자 받는 사람 · 작성일 2026-12-29' },
    { type: 'h2', text: '업무 범위 및 누적 MD' },
    { type: 'table', head: ['프로젝트', '누적 MD', '주요 작업'], rows: [['A<b>', '12.25', '화면 개발, QA 대응']] },
    { type: 'h2', text: '진행중 · 미완료 업무' }, { type: 'list', items: ['남은 일', '배포 확인'] },
    { type: 'h2', text: '관련 담당자 · 연락처' }, { type: 'list', items: ['API 문의 - 민준 (minjun@timebar.kr)'] },
  ])
  assert.equal(handoverSections({ ...doc, author: '' }, '2026-12-29')[1].text, '기간 2026-01-01 ~ 2026-12-31 · 인수자 받는 사람 · 작성일 2026-12-29')
})
