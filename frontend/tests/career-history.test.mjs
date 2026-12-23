// 경력 수정·삭제 이력(PR-24): 비교 행 변환, 회사명 가림, 요청 경로, 화면 연결을 검사한다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import * as history from '../src/features/career/careerHistory.mjs'
import { createCareerHistoryClient, historyGroups, historyRows, purgeFailed } from '../src/features/career/careerHistory.mjs'
import { savedAt } from '../src/features/career/documentVersions.mjs'
import { translate } from '../src/features/i18n/translate.mjs'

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
  assert.ok(view.includes('‘{title}’ 프로젝트를 삭제할까요?') && view.includes('삭제 직전 내용은 변경 이력에 남아 볼 수만 있고, 거기서 완전히 지울 수 있어요.'))
  const panel = read('components/CareerHistoryPanel.vue')
  assert.match(panel, /<details/)
  const summary = panel.match(/<summary[\s\S]*?<\/summary>/)[0]
  assert.doesNotMatch(summary, /<(button|a|input|select)\b/)
  // 지우기는 펼친 안에만 있어 접힌 줄은 한 줄이다(DEC-143)
  const opened = panel.slice(panel.indexOf('</summary>'), panel.indexOf('</details>'))
  assert.match(opened, /<\/ol>[\s\S]*<button[^>]*:aria-label="[^"]*이력 지우기/)
  assert.doesNotMatch(panel.slice(panel.indexOf('</details>')), /<button/)
  assert.ok(panel.includes('‘{title}’의 변경 이력을 모두 지울까요?'))
  assert.ok(panel.includes('경력은 그대로 두고 이력만 지워져요.'))
  assert.ok(panel.includes('이미 지운 경력이라 이 이력이 그 내용의 마지막 기록이에요.'))
  // 실패 안내는 누른 버튼 바로 뒤(같은 <li>), 성공하면 제목으로 포커스(BUG-018·IMP-030(1))
  assert.match(opened, /<\/button>\s*<p v-if="failedId === group\.careerId"[^>]*role="alert"/)
  assert.match(panel, /<h3 id="career-history-title" ref="heading" tabindex="-1">/)
  assert.match(panel, /heading\.value\?\.focus\(\)/)
})

// 다시 시도를 누르면 안내와 버튼이 '불러오는 중'으로 바뀌며 사라져 포커스가 문서로 떨어진다. 제목으로 돌려보낸다(브라우저에서 BODY로 떨어지는 것을 확인함)
test('변경 이력 목록의 다시 시도 뒤 포커스는 제목으로 간다', () => {
  const panel = readFileSync(new URL('../src/components/CareerHistoryPanel.vue', import.meta.url), 'utf8')
  assert.match(panel, /function retry\(\) \{[^}]*return rescueFocus\(document, heading\.value, nextTick\)/)
})

// 패널의 <details> 템플릿을 실제로 그려 글자를 비교한다(IMP-030 (3)(4)). Vue가 태그 앞머리 빈칸을 지우므로 소스 정규식만으로는 알 수 없다
const panelSource = readFileSync(new URL('../src/components/CareerHistoryPanel.vue', import.meta.url), 'utf8')
const renderGroup = async (group, locale) => {
  const tr = (ko, vars) => translate(ko, locale, vars)
  const template = panelSource.match(/<details>[\s\S]*?<\/details>/)[0]
  const setup = () => ({ group, busy: '', failedId: '', purge: () => {}, tr, savedAt, changeText: (a, c) => history.changeText(a, c, tr), isPair: history.isPair, shown: (v) => history.shown(v, tr) })
  return renderToString(createSSRApp({ template, setup }))
}
const plain = (html) => html.replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]*>/g, '|').replace(/\|+/g, '|')
const wrote = group({ ...base, role: '리드', achievements: ['하나', '셋'] }, [entry(2, base), entry(1, { ...base, role: '시니어' }, 'deleted')])

test('영어 이력의 건수·종류에는 이름이 붙고, 한국어는 그대로다', async () => {
  const en = plain(await renderGroup(wrote, 'en'))
  assert.match(en, /리뉴얼\s+· Entries: 2\|/)
  assert.match(en, /· Edited\|/)
  assert.match(en, /· Removed\|/)
  assert.doesNotMatch(en, /· 2\|/)
  const ko = plain(await renderGroup(wrote, 'ko'))
  assert.match(ko, /리뉴얼\s+· 2건\|/)
  assert.match(ko, /\| · 수정\|/)
  assert.match(ko, /\| · 삭제\|/)
})

test('여러 줄 값은 이전·이후 두 덩어리로 나뉘고, 한 줄 값은 화살표로 읽는다', async () => {
  const html = await renderGroup(wrote, 'ko')
  // 성과(여러 줄): 라벨이 붙은 두 줄, 화살표 없음. 역할(한 줄): 기존 그대로
  const pair = html.match(/<dd class="history-pair">[\s\S]*?<\/dd>/)[0]
  assert.equal(plain(pair), '|이전|하나\n둘|이후|하나\n셋|')
  assert.doesNotMatch(pair, /→/)
  assert.match(html, /<dd>개발 → 리드<\/dd>/)
  // 삭제 항목은 이전 내용만 보이므로 나누지 않는다
  assert.equal(history.isPair('deleted', { before: '하나\n둘', after: '' }), false)
  assert.equal(history.isPair('updated', { before: '', after: '하나\n둘' }), true)
  const en = plain(await renderGroup(wrote, 'en'))
  assert.match(en, /\|Before\|하나\n둘\|After\|하나\n셋\|/)
})

test('접힌 줄의 글자는 제목·건수뿐이고 지우기 버튼은 펼친 안의 맨 끝에 있다(DEC-143)', async () => {
  const html = await renderGroup(wrote, 'ko')
  assert.equal(plain(html.match(/<summary>[\s\S]*?<\/summary>/)[0]).replaceAll('|', '').trim(), '리뉴얼  · 2건')
  assert.match(html, /<\/ol><div class="history-purge"><button[^>]*aria-label="리뉴얼 이력 지우기"[^>]*>이력 지우기<\/button>/)
})

test('펼친 영역이 줄 전체를 쓰고, 영어 이름표는 한 줄이다', () => {
  const css = panelSource.slice(panelSource.indexOf('<style'))
  // 버튼이 옆자리를 차지하지 않으므로 줄을 나누지 않는다
  assert.doesNotMatch(css, /\.history-list > li \{[^}]*display: flex/)
  // 이름표 칸은 내용 폭(영어 'Employment status'도 한 줄)이고, 600px 이하에서는 이름 아래에 값을 쌓는다
  assert.match(css, /\.history-list dl \{[^}]*grid-template-columns: fit-content\(10rem\) minmax\(0, 1fr\)/)
  assert.match(css, /\.history-list dl div \{[^}]*grid-template-columns: subgrid/)
  assert.match(css, /@media \(max-width: 600px\)[\s\S]*\.history-list dl \{[^}]*grid-template-columns: minmax\(0, 1fr\)/)
  assert.doesNotMatch(css, /96px/)
  // 지우기 버튼 44px 유지
  assert.match(css, /\.history-list button \{ min-height: 44px; \}/)
})
