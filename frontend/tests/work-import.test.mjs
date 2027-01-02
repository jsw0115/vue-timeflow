// 업무일지 가져오기의 디코드·해석·공수·비밀번호 줄 처리와 비교·합치기·요청 만들기를 검증한다.
import assert from 'node:assert/strict'
import test from 'node:test'
import { buildDay, buildRequest, capacities, decodeText, mergeDay, parseImport, ranges } from '../src/features/work/importText.mjs'
import { toDraft, toLog } from '../src/components/worklog/logEditor.mjs'
import { DAILY_TEMPLATE, DEFAULT_TEMPLATE, renderDaily } from '../src/features/work/weeklyReport.mjs'
import { itemKey } from '../src/features/work/importText.mjs'
import { summarize } from '../src/features/work/workSummary.mjs'

const opts = { year: 2027, today: '2027-05-01' }
const parse = (text, extra) => parseImport(text, { ...opts, ...extra })
const EXAMPLE = `2027-03-17 (수) A프로젝트 0.75
- 검색 화면 손보기
   . 빈 결과 안내 추가
[ 업무보고 2027.04.08 ]
공수 : A프로젝트 0.25, B프로젝트 0.75
[A프로젝트]
(설정)
 - 알림 항목 추가
   . 기본값 저장
[B프로젝트]
 - 점검 스크립트 작성 진행 중
<차주 작업 예정>
 - 접근 기록 화면`
let ids = 0
const newId = () => 'i' + ++ids
const projectOf = (name) => name ? { id: 'p-' + name[0], title: name } : null
const build = (day, extra) => buildDay(day, { projectOf, capacity: 1, newId, ...extra })
const first = (text, extra) => build(parse(text).days[0], extra)
const titles = (day) => day.items.map((item) => item.title)

test('6절 예시를 두 날로 읽고 차주 구간은 넣지 않는다', () => {
  const { days, skipped } = parse(EXAMPLE)
  assert.deepEqual(days.map((day) => day.date), ['2027-03-17', '2027-04-08'])
  assert.deepEqual(skipped.map((row) => row.line), [12, 13])
  const a = build(days[0]), b = build(days[1])
  assert.deepEqual(a.log.items.map(({ id, ...item }) => item), [{ projectId: 'p-A', projectName: 'A프로젝트', sub: '', title: '검색 화면 손보기', details: ['빈 결과 안내 추가'], status: 'done', excluded: false }])
  assert.deepEqual(a.log.shares, [{ projectId: 'p-A', md: 0.75 }])
  assert.equal(a.mismatch, true)
  assert.deepEqual(b.log.items.map((item) => [item.projectId, item.sub, item.title, item.status]), [['p-A', '설정', '알림 항목 추가', 'done'], ['p-B', '', '점검 스크립트 작성', 'doing']])
  assert.deepEqual(b.log.shares, [{ projectId: 'p-A', md: 0.25 }, { projectId: 'p-B', md: 0.75 }])
  assert.equal(b.mismatch, false)
  assert.equal(b.conflict, false)
})

test('BOM·UTF-8·CP949를 읽고 글이 아닌 파일은 거절한다', () => {
  const euckr = new Uint8Array([0xC7, 0xD1, 0xB1, 0xDB]) // '한글'
  assert.deepEqual(decodeText(euckr), { text: '한글', encoding: 'euc-kr' })
  assert.deepEqual(decodeText(new TextEncoder().encode('한글')), { text: '한글', encoding: 'utf-8' })
  assert.deepEqual(decodeText(new Uint8Array([0xEF, 0xBB, 0xBF, 0x61])), { text: 'a', encoding: 'utf-8' })
  assert.deepEqual(decodeText(new Uint8Array([0xFF, 0xFE, 0x5C, 0xD5])), { text: '한', encoding: 'utf-16le' })
  assert.deepEqual(decodeText(new Uint8Array([0xFE, 0xFF, 0xD5, 0x5C])), { text: '한', encoding: 'utf-16be' })
  assert.equal(decodeText(euckr, 'utf-8').encoding, 'utf-8')
  assert.equal(decodeText(new Uint8Array([0x50, 0x4B, 0x03, 0x00])).error, '텍스트 파일이 아니에요.')
  assert.equal(parse('a\0b').error, '텍스트 파일이 아니에요.')
})

test('파일·글·줄·날 한도를 넘으면 읽지 않는다', () => {
  const size = '2MiB, 2만 줄까지 읽어요. 나눠서 가져와 주세요.'
  assert.equal(decodeText(new Uint8Array(2 * 1024 * 1024 + 1)).error, size)
  assert.equal(parse('a'.repeat(1_000_001)).error, size)
  assert.equal(parse('a\n'.repeat(20_001)).error, size)
  const heads = Array.from({ length: 801 }, (_, i) => new Date(Date.UTC(2024, 0, 1 + i)).toISOString().slice(0, 10) + '\n- 일').join('\n')
  assert.equal(parse(heads).error, '한 번에 800일까지예요.')
})

test('연도 없는 머리·역행·중복·요일·미래 날짜를 표시한다', () => {
  const { days, skipped } = parse(`머리 앞 줄
[ 업무보고 03.17 ] 팀 이름
- 가
[ 업무보고 2026.12.30 ]
- 나
[ 업무보고 12.29 ]
- 다
2027/03/17 (목)
- 라
2027. 6. 1.
- 마`)
  const by = Object.fromEntries(days.map((day) => [day.date, day]))
  assert.deepEqual(Object.keys(by), ['2027-03-17', '2026-12-30', '2026-12-29', '2027-06-01'])
  assert.deepEqual(skipped.map((row) => row.line), [1])
  assert.equal(by['2027-03-17'].duplicate, true)
  assert.equal(by['2027-03-17'].weekdayMismatch, true)
  assert.deepEqual(by['2027-03-17'].items.map((item) => item.title), ['가', '라'])
  assert.deepEqual([by['2026-12-29'].backwards, by['2026-12-29'].selected], [true, false])
  assert.equal(by['2026-12-30'].backwards, false) // 연도를 적은 머리는 역행으로 보지 않는다
  assert.deepEqual([by['2027-06-01'].future, by['2027-06-01'].selected], [true, false])
  assert.equal(by['2027-03-17'].selected, true)
})

test('없는 날짜의 머리 아래 줄은 앞 날에 붙지 않는다', () => {
  const { days, skipped } = parse('2027-02-26\n- 가\n2027-02-30\n- 나')
  assert.deepEqual(days[0].items.map((item) => item.title), ['가'])
  assert.deepEqual(skipped.map((row) => row.line), [3, 4])
})

test('연차·휴일 날과 내용 없는 날은 넣을 수 없다', () => {
  const { days } = parse('2027-03-01 (월) 대체휴일\n2027-03-02\n연차 : 오전\n2027-03-03\n2027-03-04 반차, A프로젝트 0.5\n- 가')
  assert.deepEqual(days.map((day) => [day.leave, day.items.length, day.selected]), [[true, 0, false], [true, 0, false], [false, 0, false], [true, 1, true]])
  assert.equal(days[3].items[0].projectName, 'A프로젝트')
})

test('주간보고 구간은 날짜로 묶기 전에 버린다', () => {
  const { days, weekly } = parse(`2027-03-19
3월 3주차
[A]
- 주간 요약
2027-03-19
- 일일 작업
2027-03-26
3월 4주차 주간보고
- 주간 요약`)
  assert.deepEqual(days.map((day) => [day.date, day.duplicate, day.items.map((item) => item.title)]), [['2027-03-19', false, ['일일 작업']]])
  assert.deepEqual(weekly.map((row) => [row.line, row.date, row.count]), [[1, '2027-03-19', 3], [7, '2027-03-26', 2]])
})

test('상태 접미사를 정한 뒤 제목에서 떼고 글머리·들여쓰기를 읽는다', () => {
  const { days, skipped } = parse(`2027-03-17
* 가 예정
• 나 (진행중)
1. 다 (예정)
2) (진행 중)
- 라예정
    - 하위 글머리
\t.붙은 점
· 가운뎃점
└ 꺾음
    .env 확인
메모 줄
<다음 예정>
- 마`)
  assert.deepEqual(days[0].items.map((item) => [item.title, item.status]), [['가', 'planned'], ['나', 'doing'], ['다', 'planned'], ['(진행 중)', 'doing'], ['라예정', 'done'], ['마', 'planned']])
  assert.deepEqual(days[0].items[4].details, ['하위 글머리', '붙은 점', '가운뎃점', '꺾음', '.env 확인'])
  assert.deepEqual(skipped.map((row) => row.line), [12])
})

test('공수는 같은 곳에서만 더하고 공수 줄이 머리보다 앞선다', () => {
  const day = first('2027-03-17 A 0.5, B: 0.5\n공수 : A 0.2, A 0.3, B 0.4, C 0.1\n[A]\n- 가\n[B]\n- 나\n[C]\n- 다 예정')
  assert.deepEqual(day.log.shares, [{ projectId: 'p-A', md: 0.5 }, { projectId: 'p-B', md: 0.4 }])
  assert.equal(day.conflict, true)
  assert.equal(day.mismatch, true)
  assert.deepEqual(day.dropped, [{ name: 'C', md: 0.1, why: 'uncounted' }])
  assert.equal(first('2027-03-17 A 0.5\n공수 : A 0.5\n- 가').conflict, false)
})

test('한 프로젝트 값이 하루 몫과 같으면 비우고 범위 밖 값은 넣지 않는다', () => {
  assert.deepEqual(first('2027-03-17 A 1\n- 가').log.shares, [])
  assert.deepEqual(first('2027-03-17 A 0.5\n- 가', { capacity: 0.5 }).log.shares, [])
  assert.deepEqual(first('2027-03-17 A 0.5\n- 가', { capacity: 0 }).log.shares, [{ projectId: 'p-A', md: 0.5 }])
  for (const value of ['0', '1.5', '0.125']) {
    const day = first(`2027-03-17 A ${value}\n- 가`)
    assert.deepEqual([day.log.shares, day.dropped.map((row) => row.why), day.mismatch], [[], ['invalid'], false])
  }
  const partial = first('2027-03-17\n공수 : A 0.5, 없는 0.5\n[A]\n- 가\n[B]\n- 나', { projectOf: (name) => name === '없는' ? null : projectOf(name) })
  assert.deepEqual([partial.log.shares.length, partial.mismatch, partial.dropped.map((row) => row.why)], [1, true, ['unmatched']])
  assert.deepEqual(first('2027-03-17\n- 가').log.shares, [])
})

test('맞추지 않은 이름을 알리고 같은 항목은 하나로 합친다', () => {
  const day = first('2027-03-17\n- 항목  하나\n   . 세부\n- 항목 하나\n   . 세부\n   . 둘째', { projectOf: () => null })
  assert.deepEqual(day.unmatched, [''])
  assert.deepEqual(day.log.items.map((item) => [item.projectId, item.title, item.details]), [['', '항목  하나', ['세부', '둘째']]])
})

test('비밀번호로 보이는 줄은 기본으로 빼고 켜면 넣는다', () => {
  const text = `2027-03-17
[A]
- 계정 비밀번호 Abc!2345
   . 딸린 세부
(비번: Qwer1234!)
- 서버 점검
   . 비밀번호 : Zxcv!9876
   . 정상 확인`
  const off = first(text)
  assert.deepEqual(off.log.items.map((item) => [item.sub, item.title, item.details]), [['', '서버 점검', ['정상 확인']]])
  assert.equal(off.secretCount, 4)
  const on = first(text, { includeSecrets: true })
  assert.deepEqual(titles(on.log), ['계정 비밀번호 Abc!2345', '서버 점검'])
  assert.deepEqual([on.log.items[1].sub, on.log.items[1].details.length, on.secretCount], ['비번: Qwer1234!', 2, 4])
})

test('하루 몫은 휴가·공휴일·주말로 센다', () => {
  const map = capacities([{ from: '2027-03-01', to: '2027-03-06', holidays: [{ date: '2027-03-01' }], leaves: [{ type: '반차', startDate: '2027-03-02', owner: '나' }] }])
  assert.deepEqual(['01', '02', '03', '06'].map((day) => map.get('2027-03-' + day)), [0, 0.5, 1, 0])
})

const DATE = '2027-03-17'
const built = (body, head = '') => first(`${DATE} ${head}\n${body}`).log
const stored = (log, version = 1) => ({ id: DATE, date: DATE, version, createdAt: 'c', updatedAt: 'u', ...log })
const compare = (existing, incoming) => mergeDay(existing, incoming, { date: DATE, capacity: 1 })
/** 저장한 일지를 편집기에서 다시 저장해도 그대로여야 한다. */
const stable = (log) => assert.deepEqual(toLog(toDraft(log, DATE)), { date: DATE, ...log })
const BASE = '[A]\n(설정)\n- 알림\n   . 기본값 저장'

test('새 날·같음·늘어남·다름과 처음 선택', () => {
  const base = built(BASE)
  const fresh = compare(null, base)
  assert.deepEqual([fresh.kind, fresh.choice, fresh.merged], ['new', 'merge', base])
  const same = compare(stored(base), built('[A]\n(설정)\n-  알림\n   . 기본값  저장'))
  assert.deepEqual([same.kind, same.choice], ['same', 'keep'])
  const added = compare(stored(base), built(BASE + '\n   . 둘째\n- 새 항목'))
  assert.deepEqual([added.kind, added.choice], ['added', 'merge'])
  assert.deepEqual(added.merged.items.map((item) => [item.title, item.details]), [['알림', ['기본값 저장', '둘째']], ['새 항목', []]])
  assert.equal(added.merged.items[0].id, base.items[0].id)
  const different = compare(stored(base), built('[A]\n(설정)\n- 알림\n   . 다른 줄'))
  assert.deepEqual([different.kind, different.choice], ['different', null])
  assert.deepEqual(different.merged.items[0].details, ['기본값 저장', '다른 줄'])
  assert.deepEqual(different.replaced.items[0].details, ['다른 줄'])
  assert.deepEqual(different.lost.details, [{ title: '알림', line: '기본값 저장' }])
  for (const log of [fresh.merged, added.merged, different.merged, different.replaced]) stable(log)
})

test('가져온 것이 기존의 일부면 같음이고 같은 파일의 중복 날짜도 다시 가져오면 같음이다', () => {
  assert.equal(compare(stored(built(BASE + '\n- 더 있음')), built(BASE)).kind, 'same')
  const text = `${DATE} A 0.5\n- 가\n${DATE}\n- 가\n- 나`
  assert.equal(compare(stored(first(text).log), first(text).log).kind, 'same')
})

test('상태·공수 차이와 선택별 결과', () => {
  const existing = stored({ ...built('[A]\n- 가\n[B]\n- 나', 'A 0.5, B 0.5'), startTime: '09:00', endTime: '18:00' })
  existing.items[0] = { ...existing.items[0], excluded: false, status: 'done' }
  const result = compare(existing, built('[A]\n- 가 진행 중\n[B]\n- 나', 'A 0.25, B 0.75'))
  assert.deepEqual([result.kind, result.diffs], ['different', ['status', 'shares']])
  assert.deepEqual([result.merged.items[0].status, result.merged.shares.map((share) => share.md), result.merged.startTime], ['done', [0.5, 0.5], '09:00'])
  assert.deepEqual([result.replaced.items[0].status, result.replaced.shares.map((share) => share.md), result.replaced.endTime], ['doing', [0.25, 0.75], '18:00'])
  assert.deepEqual(result.lost.status, [{ title: '가', from: 'done', to: 'doing' }])
  assert.equal(result.lost.shares.length, 2)
  assert.equal(compare(existing, built('[A]\n- 가\n[B]\n- 나')).kind, 'same') // 가져온 공수가 정해지지 않으면 차이가 아니다
  stable(result.merged); stable(result.replaced)
})

test('나누기 필요인 날에 값이 생기면 늘어남이고, 프로젝트가 늘면 나누기를 알린다', () => {
  const both = '[A]\n- 가\n[B]\n- 나'
  const filled = compare(stored(built(both)), built(both, 'A 0.5, B 0.5'))
  assert.deepEqual([filled.kind, filled.merged.shares.map((share) => share.md)], ['added', [0.5, 0.5]])
  const grown = compare(stored(built('[A]\n- 가')), built(both))
  assert.deepEqual([grown.kind, grown.needsSplit, grown.merged.shares], ['added', true, []])
  stable(filled.merged); stable(grown.merged)
})

test('바꾸기는 일치하는 항목의 ID·보고 제외와 남는 기능별 공수를 지키고 비밀번호 줄도 사라지는 목록에 넣는다', () => {
  const base = built('[A]\n(화면)\n- 가\n(서버)\n- 나\n- 다')
  const existing = stored({ ...base, items: base.items.map((item) => item.title === '다' ? { ...item, excluded: true } : { ...item, details: item.title === '가' ? ['비밀번호 : Zxcv!9876'] : [] }), features: [{ projectId: 'p-A', sub: '화면', md: 0.5 }, { projectId: 'p-A', sub: '서버', md: 0.5 }] })
  const result = compare(existing, built('[A]\n(화면)\n- 가\n(서버)\n- 다\n- 라'))
  assert.deepEqual(result.replaced.items.map((item) => [item.title, item.excluded]), [['가', false], ['다', true], ['라', false]])
  assert.equal(result.replaced.items[1].id, existing.items[2].id)
  assert.deepEqual(result.replaced.features, [{ projectId: 'p-A', sub: '화면', md: 0.5 }, { projectId: 'p-A', sub: '서버', md: 0.5 }])
  assert.deepEqual(result.lost.items.map((item) => item.title), ['나'])
  assert.deepEqual(result.lost.details, [{ title: '가', line: '비밀번호 : Zxcv!9876' }])
  assert.deepEqual(result.merged.items[0].details, ['비밀번호 : Zxcv!9876'])
  stable(result.replaced); stable(result.merged)
})

test('하루 한도(항목·세부·길이·128 KiB)를 넘으면 알린다', () => {
  const lines = (count, text) => Array.from({ length: count }, (_, i) => `- 항목 ${i}\n   . ${text}`).join('\n')
  assert.equal(first(`${DATE}\n${lines(50, '짧게')}`).over, false)
  assert.equal(first(`${DATE}\n${lines(51, '짧게')}`).over, true)
  const long = first(`${DATE}\n- 가\n- ${'가'.repeat(201)}`)
  assert.deepEqual([long.over, long.overLine], [true, 3])
  const big = first(`${DATE}\n` + Array.from({ length: 45 }, (_, i) => `- 항목 ${i}\n   . ${'가'.repeat(500)}\n   . ${'나'.repeat(500)}`).join('\n'))
  assert.equal(big.over, true)
  const half = (mark) => built(Array.from({ length: 30 }, (_, i) => `- ${mark} ${i}`).join('\n'))
  const merged = compare(stored(half('앞')), half('뒤'))
  assert.deepEqual(merged.over, { merge: true, replace: false })
})

test('조회 구간은 날짜가 있는 곳만 400일 이하로 나눈다', () => {
  assert.deepEqual(ranges(['2027-03-01', '2026-01-01', '2027-02-04', '2027-02-05']), [{ from: '2026-01-01', to: '2027-02-04' }, { from: '2027-02-05', to: '2027-03-01' }])
  assert.deepEqual(ranges([]), [])
})

test('요청에는 서버가 아는 칸만 담고 11 MiB를 넘으면 알린다', () => {
  const log = built('[A]\n- 가')
  const { body, tooLarge } = buildRequest([{ date: DATE, existing: null, log }, { date: '2027-03-18', existing: stored(log, 7), log: { ...stored(log), items: [{ ...log.items[0], extra: 1 }], shares: [{ projectId: '없음', md: 1 }] } }])
  assert.equal(tooLarge, false)
  assert.deepEqual(body.days, [{ date: DATE, log }, { date: '2027-03-18', version: 7, log }])
  const heavy = { ...log, items: [{ ...log.items[0], details: ['가'.repeat(500)] }] }
  assert.equal(buildRequest(Array.from({ length: 8000 }, () => ({ date: DATE, existing: null, log: heavy }))).tooLarge, true)
})

test('같은 날짜의 공수는 블록끼리 더하지 않고 먼저 적은 것을 쓰며 다른 값은 알린다', () => {
  const twice = first(`${DATE} A 1\n- 가\n${DATE} A 1\n- 가`)
  assert.deepEqual([twice.log.shares, twice.dropped], [[], []])
  const differ = first(`${DATE} A 0.5\n- 가\n${DATE}\n공수 : A 0.25\n- 나`)
  assert.deepEqual(differ.log.shares, [{ projectId: 'p-A', md: 0.5 }])
  assert.deepEqual(differ.dropped, [{ name: 'A', md: 0.25, why: 'duplicate' }])
  const later = first(`${DATE}\n[A]\n- 가\n${DATE} A 0.5\n- 나`)
  assert.deepEqual([later.log.shares, later.dropped], [[{ projectId: 'p-A', md: 0.5 }], []])
})

test('공수 없는 프로젝트가 남으면 나누기를 알린다', () => {
  const some = compare(stored(built('[A]\n- 가\n[C]\n- 다', 'A 0.5, C 0.5')), built('[B]\n- 나\n[D]\n- 라'))
  assert.equal(some.needsSplit, true)
  const auto = compare(stored(built('[A]\n- 가')), built('[B]\n- 나', 'B 0.5'))
  assert.deepEqual([auto.merged.shares, auto.needsSplit], [[], true])
})

test('예정 항목과 한 일 항목은 제목이 같아도 합치지 않고 다시 가져오면 같음이다', () => {
  const text = '[A]\n- 화면 작업 진행 중\n   . 목록까지 함\n<예정>\n[A]\n- 화면 작업\n   . 상세 화면'
  const log = built(text)
  assert.deepEqual(log.items.map((item) => [item.status, item.details]), [['doing', ['목록까지 함']], ['planned', ['상세 화면']]])
  assert.equal(compare(stored(log), built(text)).kind, 'same')
  const done = built('[A]\n- 화면 작업')
  const grown = compare(stored(done), built(text.replace(' 진행 중', '').replace('목록까지 함', '둘째')))
  assert.deepEqual(grown.merged.items.map((item) => [item.status, item.details]), [['done', ['둘째']], ['planned', ['상세 화면']]])
  assert.deepEqual(grown.replaced.items.map((item) => item.id === done.items[0].id), [true, false])
  const other = compare(stored(built('<예정>\n[A]\n- 가')), built('[A]\n- 가'))
  assert.deepEqual([other.kind, other.merged.items.map((item) => item.status)], ['different', ['planned', 'done']])
  assert.deepEqual(other.lost.items.map((item) => item.status), ['planned'])
})

test('합치기는 기존의 자동 계산 공수를 가져온 값으로 바꾸지 않는다', () => {
  const result = compare(stored(built('[A]\n- 가')), built('[A]\n- 가', 'A 0.5'))
  assert.deepEqual([result.kind, result.diffs, result.merged.shares, result.needsSplit], ['different', ['shares'], [], false])
})

test('중복 날짜의 뒤 블록에만 있는 프로젝트 공수는 살린다', () => {
  const split = first(`${DATE} A 0.5\n- 가\n${DATE} B 0.5\n- 나`)
  assert.deepEqual([split.log.shares, split.dropped, split.mismatch], [[{ projectId: 'p-A', md: 0.5 }, { projectId: 'p-B', md: 0.5 }], [], false])
  const some = first(`${DATE} A 0.5\n- 가\n${DATE}\n공수 : A 0.25, B 0.25\n[B]\n- 나`)
  assert.deepEqual(some.log.shares, [{ projectId: 'p-A', md: 0.5 }, { projectId: 'p-B', md: 0.25 }])
  assert.deepEqual([some.dropped, some.mismatch], [[{ name: 'A', md: 0.25, why: 'duplicate' }], true])
})

test('주말에도 적은 공수가 있는데 빠진 프로젝트가 있으면 알린다', () => {
  const result = mergeDay(stored(built('[A]\n- 가', 'A 0.5')), built('[B]\n- 나'), { date: DATE, capacity: 0 })
  assert.equal(result.needsSplit, true)
})

test('머리 줄의 시각과 쉬는 낱말에 붙은 수는 프로젝트로 읽지 않고, 맨 앞 BOM은 뗀다', () => {
  const clock = parse(`${DATE} 18:30\n- 가`)
  assert.deepEqual([clock.days[0].effort, clock.days[0].items[0].projectName, clock.skipped.length], [[{ head: [], meta: [] }], '', 1])
  const leave = parse(`${DATE} (수) 연차 1`)
  assert.deepEqual([leave.days[0].leave, leave.days[0].effort[0].head], [true, []])
  const half = parse(`${DATE} 반차 0.5, A 0.5\n- 가`)
  assert.deepEqual([half.days[0].leave, half.days[0].items[0].projectName], [true, 'A'])
  assert.deepEqual(parse(`${DATE} 휴가관리 0.5\n- 가`).days[0].effort[0].head, [{ name: '휴가관리', md: 0.5 }])
  assert.equal(parse(`\uFEFF${DATE}\n- 가`).days.length, 1)
})

test('한 날에 항목이 아주 많아도 멈추지 않는다', () => {
  const text = `${DATE}\n` + Array.from({ length: 8000 }, (_, i) => `- 항목 ${i}`).join('\n')
  const started = performance.now()
  assert.equal(first(text).over, true)
  assert.ok(performance.now() - started < 2000)
})

test('출퇴근 시각을 적지 않은 날은 빈 시각 칸 없이 보낸다', async () => {
  const { toDraft, toLog } = await import('../src/components/worklog/logEditor.mjs')
  const log = { startTime: '', endTime: '', items: [], shares: [] }
  const [day] = buildRequest([{ date: '2026-12-14', existing: null, log }]).body.days
  for (const sent of [day.log, toLog(toDraft(null, '2026-12-14'))]) assert.deepEqual(['startTime', 'endTime'].filter((key) => key in sent), [])
  assert.equal(toLog(toDraft({ startTime: '09:00', items: [] }, '2026-12-14')).startTime, '09:00')
})

const REPORT_DAY = '2027-03-17'
const work = (over) => ({ id: 'd' + ++ids, projectId: 'p-A', projectName: 'A프로젝트', sub: '', title: '', details: [], status: 'done', excluded: false, ...over })
const dayOf = (log, extra) => summarize({ from: log.date, to: log.date, today: opts.today, logs: [log], leaves: [], holidays: [], ...extra }).days[0]
const daily = (items, { shares = [], extra, ...over } = {}) => {
  const log = { date: REPORT_DAY, items, shares }
  return renderDaily({ name: '홍길동', log, day: dayOf(log, extra), ...over })
}

test('일일 보고 기본 양식: 머리·연차·공수·작업·예정', () => {
  assert.equal(DAILY_TEMPLATE.item, DEFAULT_TEMPLATE.item)
  const { text, removedLines } = daily([
    work({ title: '검색 화면', details: ['빈 결과 안내'] }),
    work({ title: '다음 화면', status: 'planned' }),
  ], { extra: { leaves: [{ type: '반차', startDate: REPORT_DAY, owner: '나' }] } })
  assert.equal(text, '[ 업무보고 2027.03.17 ] 홍길동\n연차 : 03.17(반차)\n공수 : A프로젝트 0.5\n\n[A프로젝트]\n - 검색 화면\n   . 빈 결과 안내\n\n<예정>\n[A프로젝트]\n - 다음 화면')
  assert.equal(removedLines, 0)
})

test('보고 제외 항목과 비밀번호로 보이는 줄은 한 일과 예정 모두에서 뺀다', () => {
  const { text, removedLines } = daily([
    work({ title: '화면', details: ['비번 abc123!'] }),
    work({ title: '비밀번호: qwer12!@', details: ['딸린 줄'] }),
    work({ title: '예정 화면', status: 'planned', sub: 'pw: qwer12!', details: ['password=zxcv99!'] }),
    work({ title: '빼 둔 일', excluded: true }),
    work({ title: '빼 둔 예정', excluded: true, status: 'planned' }),
  ])
  assert.doesNotMatch(text, /abc123|qwer12|zxcv99|딸린 줄|빼 둔/)
  assert.match(text, / - 화면\n\n<예정>\n\[A프로젝트\]\n - 예정 화면/)
  assert.equal(removedLines, 5)
})

test('나누기가 필요한 날은 공수 줄을 넣지 않고, 일부만 나눴으면 적은 값만 넣는다', () => {
  const items = [work({ title: '가' }), work({ projectId: 'p-B', projectName: 'B프로젝트', title: '나' })]
  assert.doesNotMatch(daily(items).text, /공수|미확인|비율/)
  assert.match(daily(items, { shares: [{ projectId: 'p-B', md: 0.25 }] }).text, /공수 : B프로젝트 0\.25\n/)
})

test('제목을 적기 전의 항목은 넣지 않고, 프로젝트를 고르기 전의 항목은 남의 프로젝트 아래에 두지 않는다', () => {
  const { text } = daily([
    work({ title: '가' }),
    work({ title: '  ', details: ['제목 없는 세부'] }),
    work({ projectId: '', projectName: '', title: '고르기 전' }),
  ])
  assert.doesNotMatch(text, /제목 없는 세부/)
  assert.ok(text.indexOf(' - 고르기 전') < text.indexOf('[A프로젝트]'))
})

test('일일 보고를 다시 가져오면 프로젝트·하위·제목·세부가 같다(진행 중은 완료가 된다)', () => {
  const b = { projectId: 'p-B', projectName: 'B프로젝트' }
  const items = [
    work({ sub: '설정', title: '알림 항목', details: ['.env 정리', '- 값'] }),
    work({ title: '검색 화면', status: 'doing', details: ['빈 결과 안내'] }),
    work({ title: '검색 화면', status: 'planned', details: ['정렬'] }),
    work({ ...b, title: '점검' }),
    work({ ...b, sub: '배치', title: '일정', status: 'planned' }),
    work({ ...b, title: '다음 점검', status: 'planned' }),
  ]
  const { text } = daily(items)
  const read = parse(text)
  assert.deepEqual([read.days.map((day) => day.date), read.skipped], [[REPORT_DAY], []])
  const back = build(read.days[0])
  const shape = (list) => list.map((item) => JSON.stringify([itemKey(item), item.status, item.details])).sort()
  assert.deepEqual(shape(back.log.items), shape(items.map((item) => ({ ...item, status: item.status === 'doing' ? 'done' : item.status }))))
  assert.deepEqual([back.log.shares, back.secretCount, back.mismatch], [[], 0, false])
})

test('고친 일일 양식을 쓴다', () => {
  assert.equal(daily([work({ title: '가' })], { template: { ...DAILY_TEMPLATE, body: '{이름} {작업}', project: '', item: '* {작업}' } }).text, '홍길동 * 가')
})

test('일일 보고의 공수 줄은 제목을 아직 적지 않은 프로젝트도 이름으로 적는다', () => {
  const { text } = daily([work({ title: '설계' }), work({ projectId: 'p-B', projectName: 'B프로젝트', title: '' })], { shares: [{ projectId: 'p-A', md: 0.5 }, { projectId: 'p-B', md: 0.5 }] })
  assert.match(text, /공수 : A프로젝트 0\.5, B프로젝트 0\.5/)
})
