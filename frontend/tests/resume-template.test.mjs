// 이력서 템플릿(PR-25): 템플릿 순서·제목, 넣을 기록 선택 규칙, 항목 조립, 보유 기술 추천, 내보내기 모양을 검사한다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { HIDEABLE_SECTIONS, SECTION_IDS, TEMPLATES, composeResume, initialSelection, selectRecords, skillSuggestions, templateOf, toExportSections, unselectedCount } from '../src/features/career/resumeTemplate.mjs'

const careers = [
  { id: 'c1', title: '결제', role: '프런트엔드', company: '가나다', startDate: '2022-01-01', endDate: '2023-12-31', employmentStatus: 'ended', stack: 'Vue, React / SQL' },
  { id: 'c2', title: '정산', role: '백엔드', company: '라마바', startDate: '2024-01-01', employmentStatus: 'current', stack: 'Java' },
]
const activities = [
  { id: 'a1', title: '해커톤', activityType: 'project', date: '2025-05-01', role: '팀장', skillTags: ['Docker', 'react'], achievements: ['대상'] },
  { id: 'a2', title: '스터디', activityType: 'study', date: '2025-06-01' },
]
const portfolio = [{ id: 'p1', title: '포트폴리오 사이트', kind: '웹', links: ['https://example.com'], updatedAt: '2025-07-01T00:00:00Z' }]
const base = { name: '김지수', headline: '프런트엔드 개발자', years: 3, skills: 'vue · SQL', education: '한국대학교 컴퓨터공학', email: 'me@example.com', phone: '010-1234-5678', links: [], certificates: [{ name: '정보처리기사', issuer: '한국산업인력공단', date: '2024-06' }], languages: [], awards: [], hiddenSections: [] }

test('템플릿 3개의 순서와 제목은 설계와 같고, 없거나 모르는 템플릿은 경력이다', () => {
  assert.deepEqual(TEMPLATES.map((t) => t.id), ['entry', 'experienced', 'skills'])
  assert.deepEqual(templateOf('entry').order, ['profile', 'contact', 'education', 'activities', 'skills', 'certificates', 'languages', 'awards', 'career', 'portfolio'])
  assert.deepEqual(templateOf('experienced').order, ['profile', 'contact', 'career', 'activities', 'skills', 'certificates', 'languages', 'education', 'awards', 'portfolio'])
  assert.deepEqual(templateOf('skills').order, ['profile', 'contact', 'skills', 'activities', 'portfolio', 'career', 'certificates', 'languages', 'education', 'awards'])
  assert.equal(templateOf('entry').headings.activities, '활동·프로젝트')
  assert.equal(templateOf('entry').headings.career, '경력·인턴')
  assert.equal(templateOf('experienced').headings.activities, '프로젝트')
  assert.equal(templateOf('skills').headings.activities, '프로젝트·활동')
  assert.equal(templateOf('skills').headings.certificates, '자격증')
  assert.equal(templateOf('').id, 'experienced')
  assert.equal(templateOf('modern').id, 'experienced')
  assert.equal(SECTION_IDS.length, 10)
  assert.ok(!HIDEABLE_SECTIONS.includes('profile'))
  const server = readFileSync(new URL('../../backend/src/main/java/kr/timebar/diary/feature/FeatureInput.java', import.meta.url), 'utf8')
  assert.match(server, new RegExp('RESUME_HIDEABLE = List\\.of\\(' + HIDEABLE_SECTIONS.map((id) => '"' + id + '"').join(', ') + '\\)'))
})

test('선택이 없으면 경력 전체·활동 없음이고, 배열이면 그 ID만 최근 순으로 고르며 지워진 ID는 무시한다', () => {
  const unset = selectRecords(base, { careers, activities, portfolio })
  assert.deepEqual(unset.careers.map((c) => c.id), ['c2', 'c1'])
  assert.deepEqual(unset.activities, [])
  assert.deepEqual(unset.portfolio, [])
  const picked = selectRecords({ ...base, careerIds: ['c1', 'gone'], activityIds: ['a1', 'a2'], portfolioIds: [] }, { careers, activities, portfolio })
  assert.deepEqual(picked.careers.map((c) => c.id), ['c1'])
  assert.deepEqual(picked.activities.map((a) => a.id), ['a2', 'a1'])
  assert.deepEqual(initialSelection(base, careers), { careerIds: ['c1', 'c2'], activityIds: [], portfolioIds: [] })
  assert.deepEqual(initialSelection({ ...base, careerIds: ['c1'], activityIds: ['a1'], portfolioIds: [] }, careers), { careerIds: ['c1'], activityIds: ['a1'], portfolioIds: [] })
  assert.equal(unselectedCount(base, { careers, activities, portfolio }), 0)
  assert.equal(unselectedCount({ ...base, careerIds: ['c1'], activityIds: [], portfolioIds: [] }, { careers, activities, portfolio }), 4)
})

test('조립은 템플릿 순서를 따르고 숨긴 항목·빈 항목을 빼며, 회사명 비공개를 따른다', () => {
  const lists = selectRecords({ ...base, careerIds: ['c1'], activityIds: ['a1'], portfolioIds: [] }, { careers, activities, portfolio })
  const entry = composeResume({ ...base, template: 'entry' }, lists)
  assert.deepEqual(entry.map((s) => s.id), ['profile', 'contact', 'education', 'activities', 'skills', 'certificates', 'career'])
  assert.equal(entry[0].name, '김지수')
  assert.deepEqual(entry.find((s) => s.id === 'contact').lines, ['me@example.com · 010-1234-5678'])
  assert.deepEqual(entry.find((s) => s.id === 'certificates').lines, ['정보처리기사 · 한국산업인력공단 · 2024-06'])
  const activity = entry.find((s) => s.id === 'activities')
  assert.equal(activity.heading, '활동·프로젝트')
  assert.deepEqual(activity.items[0], { title: '해커톤', meta: '2025-05-01 · 개인 프로젝트 · 팀장', bullets: ['대상'] })
  const career = entry.find((s) => s.id === 'career')
  assert.deepEqual(career.table, { head: ['기간', '역할', '소속', '프로젝트'], rows: [['2022.01 ~ 2023.12', '프런트엔드', '가나다', '결제']] })
  assert.equal(composeResume(base, lists, { maskCompany: true }).find((s) => s.id === 'career').table.rows[0][2], '회사명 비공개')
  const hidden = composeResume({ ...base, template: 'skills', hiddenSections: ['contact', 'certificates'] }, lists)
  assert.deepEqual(hidden.map((s) => s.id), ['profile', 'skills', 'activities', 'career', 'education'])
  const withPortfolio = composeResume(base, { ...lists, portfolio })
  assert.deepEqual(withPortfolio.find((s) => s.id === 'portfolio').items[0], { title: '포트폴리오 사이트', meta: '웹', bullets: ['https://example.com'] })
})

test('보유 기술 추천은 고른 기록의 기술 중 이미 쓴 것(대소문자 무시)을 빼고 12개까지다', () => {
  assert.deepEqual(skillSuggestions('vue · SQL', [careers[0]], [activities[0]]), ['React', 'Docker'])
  const many = [{ stack: Array.from({ length: 20 }, (_, i) => 'T' + i).join(', ') }]
  assert.equal(skillSuggestions('', many, []).length, 12)
  assert.deepEqual(skillSuggestions('', [], []), [])
})

test('내보내기는 이름을 제목으로 두고 항목별 제목과 내용을 같은 순서로 만든다', () => {
  const lists = selectRecords({ ...base, careerIds: ['c1'], activityIds: ['a1'], portfolioIds: [] }, { careers, activities, portfolio })
  const out = toExportSections(composeResume({ ...base, template: 'entry' }, lists))
  assert.deepEqual(out[0], { type: 'title', text: '김지수' })
  assert.deepEqual(out[1], { type: 'meta', text: '프런트엔드 개발자 · 경력 3년' })
  assert.deepEqual(out.filter((s) => s.type === 'h2').map((s) => s.text), ['연락처', '학력', '활동·프로젝트', '보유 기술', '자격증', '경력·인턴'])
  assert.ok(out.some((s) => s.type === 'table' && s.rows[0][3] === '결제'))
})

test('저장 본문은 템플릿을 늘 유효한 값으로, 세 선택을 늘 배열로 보내고, 빈 이름 줄을 센다', async () => {
  const { blankEntries, resumeSaveBody } = await import('../src/features/career/resumeTemplate.mjs')
  const legacy = resumeSaveBody({ ...base, template: '', careerIds: null, activityIds: null, portfolioIds: null }, careers)
  assert.equal(legacy.template, 'experienced')
  assert.deepEqual([legacy.careerIds, legacy.activityIds, legacy.portfolioIds], [['c1', 'c2'], [], []])
  assert.equal(resumeSaveBody({ ...base, template: 'skills', careerIds: [], activityIds: ['a1'], portfolioIds: [] }, careers).template, 'skills')
  assert.equal(blankEntries(base), 0)
  assert.equal(blankEntries({ ...base, certificates: [{ name: ' ', issuer: 'x', date: '' }], languages: [{ test: '', score: '900', date: '' }], awards: [{ name: '상', issuer: '', date: '' }] }), 2)
})

test('예전 이력서는 경력을 다 불러오기 전에 체크해도 선택을 고정하지 않는다(PR-25 리뷰)', async () => {
  const { toggleSelection } = await import('../src/features/career/resumeTemplate.mjs')
  const legacy = { ...base, careerIds: null, activityIds: null, portfolioIds: null }
  assert.equal(toggleSelection(legacy, [], 'activityIds', 'a1', false), null)
  assert.deepEqual(toggleSelection(legacy, careers, 'activityIds', 'a1', true), { careerIds: ['c1', 'c2'], activityIds: ['a1'], portfolioIds: [] })
  const saved = { ...base, careerIds: ['c1'], activityIds: ['a1'], portfolioIds: [] }
  assert.deepEqual(toggleSelection(saved, [], 'careerIds', 'c1', false), { careerIds: [], activityIds: ['a1'], portfolioIds: [] }, '이미 고정된 선택은 목록과 상관없이 바꾼다')
})
