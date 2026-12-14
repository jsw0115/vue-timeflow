// 경력 수정·삭제 이력(PR-24): 비교 행 변환, 회사명 가림, 요청 경로, 화면 연결을 검사한다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createCareerHistoryClient, historyGroups, historyRows, purgeFailed } from '../src/features/career/careerHistory.mjs'

const base = { title: '리뉴얼', role: '개발', company: '타임바', startDate: '2026-03-01', endDate: '2026-09-30', employmentStatus: 'ended', employmentType: 'full-time', achievements: ['하나', '둘'] }
const entry = (version, snapshot, action = 'updated') => ({ version, action, changedAt: '2026-12-14T06:20:00Z', snapshot })
const group = (current, entries, options) => historyGroups([{ careerId: 'c1', current, entries }], options)[0]

test('rows keep a fixed order and join achievements', () => {
  const rows = historyRows(base)
  assert.deepEqual(rows.map(([label]) => label), ['프로젝트', '역할', '회사', '부서', '고용 형태', '재직 상태', '시작일', '종료일', '기술', '담당 업무', '성과'])
  const values = Object.fromEntries(rows)
  assert.equal(values['고용 형태'], '정규직')
  assert.equal(values['재직 상태'], '종료')
  assert.equal(values['성과'], '하나\n둘')
  // 시작일이 없을 때만 기간 행이 종료일 뒤에 들어간다
  assert.equal(historyRows({ ...base, startDate: '', period: 'x' })[8][0], '기간')
})

test('period turning into dates is a change', () => {
  const result = group({ ...base }, [entry(1, { ...base, startDate: '', period: '2020 상반기' })])
  assert.deepEqual(result.entries[0].changes, [{ label: '시작일', before: '', after: '2026-03-01' }, { label: '기간', before: '2020 상반기', after: '' }])
})

test('day-only change is visible', () => {
  const result = group({ ...base, startDate: '2026-03-15' }, [entry(1, base)])
  assert.deepEqual(result.entries[0].changes, [{ label: '시작일', before: '2026-03-01', after: '2026-03-15' }])
})

test('newest update compares with current', () => {
  const result = group({ ...base, role: '리드' }, [entry(2, base)])
  assert.equal(result.deleted, false)
  assert.deepEqual(result.entries[0].changes, [{ label: '역할', before: '개발', after: '리드' }])
})

test('older update compares with the next entry', () => {
  const result = group({ ...base, role: '리드' }, [entry(2, { ...base, department: '플랫폼팀' }), entry(1, base)])
  assert.deepEqual(result.entries[1].changes, [{ label: '부서', before: '', after: '플랫폼팀' }])
  assert.deepEqual(result.entries.map((e) => [e.version, e.action, e.changedAt]), [[2, 'updated', '2026-12-14T06:20:00Z'], [1, 'updated', '2026-12-14T06:20:00Z']])
})

test('deleted group lists the last content', () => {
  const entries = [entry(2, { ...base, title: '새 제목' }, 'deleted'), entry(1, base)]
  for (const item of [{ careerId: 'c1', entries }, { careerId: 'c1', current: null, entries }]) {
    const result = historyGroups([item])[0]
    assert.equal(result.deleted, true)
    assert.equal(result.title, '새 제목')
    assert.deepEqual(result.entries[0].changes.map((c) => c.label), ['프로젝트', '역할', '회사', '고용 형태', '재직 상태', '시작일', '종료일', '성과'])
    assert.ok(result.entries[0].changes.every((c) => c.before && c.after === ''))
    assert.deepEqual(result.entries[1].changes, [{ label: '프로젝트', before: '리뉴얼', after: '새 제목' }])
  }
})

test('legacy period text is shown', () => {
  const legacy = { title: '예전', role: '개발', period: '2020 상반기' }
  assert.equal(Object.fromEntries(historyRows(legacy))['기간'], '2020 상반기')
  const result = group(null, [entry(1, legacy, 'deleted')])
  assert.ok(result.entries[0].changes.some((c) => c.label === '기간' && c.before === '2020 상반기'))
})

test('masked company never leaks', () => {
  const list = [
    { careerId: 'c1', current: { ...base, company: '새회사' }, entries: [entry(1, base)] },
    { careerId: 'c2', entries: [entry(1, base, 'deleted')] },
  ]
  const result = historyGroups(list, { maskCompany: true })
  assert.doesNotMatch(JSON.stringify(result), /타임바|새회사/)
  // 가린 뒤 차이가 없으면 바뀐 칸도 없다
  assert.deepEqual(result[0].entries[0].changes, [])
  assert.match(JSON.stringify(result[1]), /회사명 비공개/)
})

test('client paths', async () => {
  const calls = []
  const client = createCareerHistoryClient(async (path, options) => { calls.push([options?.method ?? 'GET', path]) })
  await client.list()
  await client.purge('a/b')
  assert.deepEqual(calls, [['GET', '/api/work/career/history'], ['DELETE', '/api/work/career/history/a%2Fb']])
})

test('purge fails on an error, or on 404 while the history is still there', async () => {
  const run = async (status, left) => {
    const calls = []
    const failed = await purgeFailed('c1', {
      purge: async () => { calls.push('purge'); if (status) throw Object.assign(new Error(), { status }) },
      reload: async () => { calls.push('reload'); return left },
    })
    return [failed, calls]
  }
  assert.deepEqual(await run(0, []), [false, ['purge', 'reload']])
  assert.deepEqual(await run(500, []), [true, ['purge']])
  assert.deepEqual(await run(404, [{ careerId: 'c2' }]), [false, ['purge', 'reload']])
  assert.deepEqual(await run(404, [{ careerId: 'c1' }]), [true, ['purge', 'reload']])
  // 다시 읽기도 실패하면 남았는지 모르므로 패널의 조회 실패 안내에 맡긴다
  assert.deepEqual(await run(404, undefined), [false, ['purge', 'reload']])
})

test('panel wiring', () => {
  const read = (file) => readFileSync(new URL('../src/' + file, import.meta.url), 'utf8')
  const view = read('views/work/CareerDocsView.vue')
  assert.match(view, /<CareerHistoryPanel v-if="onServer"[^>]*:mask-company="workPrivacy\.maskCompanyNames"/)
  assert.ok(view.includes('‘{title}’ 프로젝트를 삭제할까요? 지운 내용은 변경 이력에 남고, 거기서 완전히 지울 수 있어요.'))
  const panel = read('components/CareerHistoryPanel.vue')
  assert.match(panel, /<details/)
  const summary = panel.match(/<summary[\s\S]*?<\/summary>/)[0]
  assert.doesNotMatch(summary, /<(button|a|input|select)\b/)
  assert.match(panel.slice(panel.indexOf('</details>')), /<button[^>]*:aria-label="[^"]*이력 지우기/)
  assert.ok(panel.includes('‘{title}’의 변경 이력을 모두 지울까요? 경력은 그대로 두고, 지운 이력은 되돌릴 수 없어요.'))
  assert.ok(panel.includes('‘{title}’의 변경 이력을 모두 지울까요? 지운 이력은 되돌릴 수 없어요.'))
  // 실패 안내는 누른 버튼 바로 뒤(같은 <li>), 성공하면 제목으로 포커스(BUG-018·IMP-030(1))
  const afterDetails = panel.slice(panel.indexOf('</details>'))
  assert.match(afterDetails.slice(0, afterDetails.indexOf('</li>')), /<\/button>\s*<p v-if="failedId === group\.careerId"[^>]*role="alert"/)
  assert.match(panel, /<h3 id="career-history-title" ref="heading" tabindex="-1">/)
  assert.match(panel, /heading\.value\?\.focus\(\)/)
})
