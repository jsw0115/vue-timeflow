// 업무·경력 화면 12개의 window.confirm() 14곳을 tbConfirm()으로 바꾼 결과(질문형 제목, 저장 방식에 맞는 설명, 취소하면 아무 일도 안 함, 처리 래퍼보다 먼저 묻기, async, 영어 사전)를 검사한다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { EN } from '../src/features/i18n/dictionary.mjs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
// 첨부 삭제는 actions.remove(row, () => tbConfirm({...}))로 콜백 안에서 묻는다
const CALL = /(?:await |=> )tbConfirm\(\{([\s\S]*?)\n\s*\}\)/g
const callsOf = (src) => [...src.matchAll(CALL)]
const strings = (text) => [...text.matchAll(/tr\('((?:[^'\\]|\\.)*)'/g)].map((m) => m[1].replace(/\\'/g, "'"))
// 호출 안의 title·description·confirmLabel·tone은 한 줄씩 적는다
const fields = (body) => Object.fromEntries([...body.matchAll(/^\s+(tone|title|description|confirmLabel): (.*)$/gm)].map((m) => [m[1], m[2]]))

const SCOPE_IMPORT = /import \{ deleteScopeText \} from '[^']*features\/records\/deleteNotice\.mjs'/
// 파일 안 등장 순서대로 적는다. 글자는 한 줄 그대로(끝의 쉼표까지)다. head는 호출을 감싼 함수의 머리 줄,
// before·after는 호출 바로 앞뒤(취소하면 곧바로 끝나는지), wrap은 눌린 버튼을 비활성화하거나 상태를 바꾸는 처리 코드(확인이 이보다 앞서야 한다)다.
const NEGATED = { before: /\n  if \(!\(\s*$/, after: /^\)\) return\n/ }
const D = "'destructive',"
const SPEC = {
  wiki: {
    file: 'src/views/work/WorkWikiView.vue',
    calls: [
      {
        name: '문서 삭제', head: /^async function onRemove\(doc\) \{$/, ...NEGATED, wrap: /saving\.run\(/, scope: "wikiStore.mode.value",
        tone: D, label: "tr('문서 삭제'),", title: "tr('‘{title}’ 문서를 삭제할까요?', { title: doc.title }),",
        desc: "tr('하위 문서는 상위 문서로 옮겨져요.') + ' ' + deleteScopeText(wikiStore.mode.value),",
      },
      {
        name: '위키 초기화', head: /^async function onReset\(\) \{$/, ...NEGATED, wrap: /resetWiki\(\)/, scope: "'local'",
        tone: D, label: "tr('위키 초기화'),", title: "tr('위키를 초기 상태로 되돌릴까요?'),",
        desc: "tr('작성한 문서가 모두 사라지고 예시 문서로 바뀌어요.') + ' ' + deleteScopeText('local'),",
      },
    ],
  },
  career: {
    file: 'src/views/work/CareerDocsView.vue',
    calls: [
      {
        name: '프로젝트(경력) 삭제', head: /^async function removeProject\(p\) \{$/, ...NEGATED, wrap: /careerStore\.remove\(/, scope: "'server'",
        tone: D, label: "tr('프로젝트 삭제'),", title: "tr('‘{title}’ 프로젝트를 삭제할까요?', { title: p.title }),",
        desc: "tr('삭제 직전 내용은 변경 이력에 남아 볼 수만 있고, 거기서 완전히 지울 수 있어요.') + ' ' + tr('이 프로젝트에 연결된 포트폴리오·활동은 그대로 남아요.') + ' ' + deleteScopeText('server'),",
      },
      {
        name: '포트폴리오 항목 삭제', head: /^async function removePortfolio\(p\) \{$/, ...NEGATED, wrap: /portfolioStore\.remove\(/, scope: "'server'",
        tone: D, label: "tr('항목 삭제'),", title: "tr('‘{title}’ 항목을 삭제할까요?', { title: p.title }),",
        desc: "tr('올려 둔 첨부 파일도 함께 지워져요. 공개 링크는 그대로 열려 있고 이 항목만 빠져요.') + ' ' + deleteScopeText('server'),",
      },
    ],
  },
  wbs: {
    file: 'src/views/work/WbsView.vue',
    calls: [{
      name: '작업 삭제', head: /^async function removeNode\(n\) \{$/, ...NEGATED, wrap: /persist\(|wbsStore\.remove\(/, scope: 'wbsStore.mode.value',
      tone: D, label: "tr('작업 삭제'),", title: "tr('‘{title}’ 작업을 삭제할까요?', { title: n.title }),",
      desc: "tr('하위 작업도 모두 함께 지워져요.') + ' ' + deleteScopeText(wbsStore.mode.value),",
    }],
  },
  labor: {
    file: 'src/components/labor/LaborSheet.vue',
    calls: [
      {
        name: '공수 항목 삭제', head: /^async function removeRow\(id\) \{$/, before: /\n  if \(row && !\(\s*$/, after: NEGATED.after, wrap: /state\.draft\.items = rows\.value\.filter/,
        tone: null, label: "tr('항목 삭제'),", title: "tr('‘{name}’ 공수 항목을 삭제할까요?', { name: [row.title, row.role].filter(Boolean).join(' · ') }),",
        desc: "tr('저장해야 계정에 반영돼요.'),",
      },
      {
        name: '업무일지 공수 불러오기', head: /^async function loadEffort\(row\) \{$/, before: /\n  if \(\(found\.kind === 'replace' \|\| found\.overlap\) && !\(\s*$/, after: NEGATED.after, wrap: /row\.actualMd = found\.md/,
        tone: null, label: "tr('불러오기'),", title: "found.kind === 'replace' ? tr('{old} MD를 {md} MD로 바꿀까요?', { old: mdText(row.actualMd), md }) : tr('{md} MD를 넣을까요?', { md }),",
        desc: "(found.overlap ? tr('내 업무일지 공수 전체라 겹쳐 셀 수 있어요.') + ' ' : '') + tr('저장해야 계정에 반영돼요.'),",
      },
      {
        name: '확정 해제', head: /^async function unlock\(\) \{$/, ...NEGATED, wrap: /await setConfirmed\(false\)/,
        tone: null, label: "tr('확정 해제'),", title: "tr('{month} 확정을 해제할까요?', { month: monthLabel.value }),",
        desc: "tr('해제하면 이 달의 공수를 다시 고칠 수 있어요.'),",
      },
    ],
  },
  job: {
    file: 'src/views/career/JobApplicationsView.vue',
    calls: [{
      name: '지원 기록 삭제', head: /^async function remove\(item\) \{$/, ...NEGATED, wrap: /applicationStore\.remove\(/, scope: "'server'",
      tone: D, label: "tr('지원 기록 삭제'),", title: "tr('‘{name}’ 지원 기록을 삭제할까요?', { name: item.company + ' · ' + item.title }),",
      desc: "tr('제출 문서 연결이 함께 지워지고 문서 버전은 그대로예요. 이미 알림함에 온 마감·면접 알림은 만료될 때까지 남아요.') + ' ' + deleteScopeText('server'),",
    }],
  },
  activity: {
    file: 'src/views/career/CareerActivitiesView.vue',
    calls: [{
      name: '활동 삭제', head: /^async function remove\(item\) \{$/, ...NEGATED, wrap: /activityStore\.remove\(/, scope: "'server'",
      tone: D, label: "tr('활동 삭제'),", title: "tr('‘{title}’ 활동을 삭제할까요?', { title: item.title }),",
      desc: "tr('연결한 근거와의 연결이 함께 지워지고 원본 일정·기록은 그대로예요. 포트폴리오에는 ‘지워진 근거 있음’이 표시돼요.') + ' ' + deleteScopeText('server'),",
    }],
  },
  records: {
    file: 'src/components/WorkRecords.vue',
    calls: [{
      name: '업무 기록 삭제', head: /^async function remove\(record\) \{$/, ...NEGATED, wrap: /workRecordStore\.remove\(/, scope: 'workRecordStore.mode.value',
      tone: D, label: "tr('업무 기록 삭제'),", title: "tr('‘{title}’ 업무 기록을 삭제할까요?', { title: record.title }),",
      desc: "deleteScopeText(workRecordStore.mode.value),",
    }],
  },
  report: {
    file: 'src/components/ProjectReportPanel.vue',
    calls: [{
      name: '초안 다시 만들기', head: /^async function regenerate\(\) \{$/, before: /\n  const asked = edited\.value\n  if \(asked && !\(\s*$/, after: /^\)\) return\n  if \(asked && \(key/, wrap: /text\.value = generated\.value/, scope: null,
      tone: D, label: "tr('다시 만들기'),", title: "tr('초안을 다시 만들까요?'),",
      desc: "tr('고친 초안 글이 지금 기록으로 만든 초안으로 바뀌어요. 저장하지 않은 수정은 사라지고 되돌릴 수 없어요. 서버에 저장한 내용과 원본 기록은 그대로예요.'),",
    }],
  },
  bundle: {
    file: 'src/components/PortfolioBundlePanel.vue',
    calls: [{
      name: '묶음 삭제', head: /^async function remove\(bundle, event\) \{$/, ...NEGATED, wrap: /deleting\.value = bundle\.id/, scope: "'server'",
      tone: D, label: "tr('묶음 삭제'),", title: "tr('‘{title}’ 묶음을 삭제할까요?', { title: bundle.title }),",
      desc: "tr('묶음만 지워지고 안의 항목과 이미 만든 공개 링크는 그대로예요.') + ' ' + deleteScopeText('server'),",
    }],
  },
  attachment: {
    file: 'src/components/PortfolioAttachmentPanel.vue',
    // 콜백이라 앞뒤가 다르다: actions.remove가 줄이 바쁘면 묻지 않고, 취소(false)면 false를 돌려줘 return한다
    calls: [{
      name: '첨부 파일 삭제', head: /^async function remove\(row\) \{$/, before: /\n  if \(!\(await actions\.remove\(row, \(\) $/, after: /^\)\)\) return\n/, wrap: null, scope: null,
      tone: D, label: "tr('파일 삭제'),", title: "tr('‘{name}’ 파일을 삭제할까요?', { name: row.name }),",
      desc: "tr('파일이 계정에서 지워지고 공개 링크에서도 바로 사라져요. 되돌릴 수 없어요.'),",
    }],
  },
  version: {
    file: 'src/components/DocumentVersionPanel.vue',
    calls: [{
      name: '버전 삭제', head: /^async function remove\(version\) \{$/, ...NEGATED, wrap: /busy\.value = true/, scope: "'server'",
      tone: D, label: "tr('버전 삭제'),", title: "tr('‘{name}’ 버전을 지울까요?', { name: versionName(version) }),",
      desc: "tr('원본 문서는 그대로예요.') + ' ' + deleteScopeText('server'),",
    }],
  },
  history: {
    file: 'src/components/CareerHistoryPanel.vue',
    calls: [{
      // 두 분기(경력이 이미 지워졌는지)가 서로 바뀌면 안 되므로 삼항 전체를 한 줄로 고정한다
      name: '이력 지우기(삭제된 경력이면 마지막 기록 안내)', head: /^async function purge\(group, event\) \{$/, ...NEGATED, wrap: /busy\.value = group\.careerId/, scope: "'server'",
      tone: D, label: "tr('이력 지우기'),", title: "tr('‘{title}’의 변경 이력을 모두 지울까요?', vars),",
      desc: "(group.deleted ? tr('이미 지운 경력이라 이 이력이 그 내용의 마지막 기록이에요.') : tr('경력은 그대로 두고 이력만 지워져요.')) + ' ' + deleteScopeText('server'),",
    }],
  },
}
const COUNTS = { wiki: 2, career: 2, wbs: 1, labor: 3, job: 1, activity: 1, records: 1, report: 1, bundle: 1, attachment: 1, version: 1, history: 1 }
// deleteScopeText를 쓰는 파일(첨부 파일·초안 다시 만들기·공수 초안은 저장 범위 문구가 없다)
const SCOPE_USERS = ['wiki', 'career', 'wbs', 'job', 'activity', 'records', 'bundle', 'version', 'history']

// 호출을 감싼 함수의 머리 줄(그 호출 앞에서 가장 가까운 함수·화살표 선언)
const headOf = (src, index) => {
  const lines = src.slice(0, index).split('\n')
  for (let i = lines.length - 1; i >= 0; i--) if (/^(?:async )?function \w+\(|^const \w+ = .*=>/.test(lines[i])) return lines[i]
  return ''
}
const eachCall = (fn) => {
  for (const [key, { file, calls }] of Object.entries(SPEC)) {
    const src = read(file)
    const found = callsOf(src)
    assert.equal(found.length, calls.length, `${key}: tbConfirm 호출 수(빈 채로 통과하지 않게)`)
    found.forEach((m, i) => fn({ key, src, m, spec: calls[i], where: `${key} ${calls[i].name}` }))
  }
}

test('호출 수가 파일별로 2·2·1·3·1·1·1·1·1·1·1·1, 모두 16곳이다', () => {
  let total = 0
  for (const [key, { file, calls }] of Object.entries(SPEC)) {
    assert.equal(callsOf(read(file)).length, COUNTS[key], `${key}: tbConfirm 호출 수`)
    assert.equal(calls.length, COUNTS[key], `${key}: 시험 명세 수`)
    total += COUNTS[key]
  }
  assert.equal(Object.keys(SPEC).length, 12)
  assert.equal(total, 16)
})

test('12개 화면에 window.confirm·맨 confirm이 없고 tbConfirm을 import한다', () => {
  for (const [key, { file }] of Object.entries(SPEC)) {
    const src = read(file)
    assert.doesNotMatch(src, /window\.confirm\(|[^.\w]confirm\(/, `${key}: confirm() 남음`)
    assert.match(src, /import \{ tbConfirm \} from '[^']*design-system\/components\/tbConfirm\.js'/, `${key}: tbConfirm import 없음`)
  }
})

test('확인 호출은 질문형 제목·설명·행동 이름을 갖고, 부르는 함수는 async다', () => {
  eachCall(({ src, m, spec, where }) => {
    const f = fields(m[1])
    assert.ok(f.title && f.description && f.confirmLabel, `${where}: title·description·confirmLabel`)
    assert.match(f.title, /까요\?'/, `${where}: 질문형 제목`)
    const head = headOf(src, m.index)
    assert.match(head, spec.head, `${where}: 감싼 함수`)
    assert.match(head, /async/, `${where}: await를 쓰는 함수가 async가 아니다`)
  })
})

test('async로 바뀐 함수(위키 초기화·공수 삭제·초안 다시 만들기)는 클릭 처리기로만 불러 반환값을 쓰지 않는다', () => {
  const NAMES = [['onReset', 'src/views/work/WorkWikiView.vue'], ['removeRow', 'src/components/labor/LaborSheet.vue'], ['regenerate', 'src/components/ProjectReportPanel.vue']]
  for (const [name, file] of NAMES) {
    const src = read(file)
    const uses = [...src.matchAll(new RegExp('(.{0,20})\\b' + name + '\\b', 'g'))]
    assert.ok(uses.length >= 2, `${file}: ${name} 선언과 사용`)
    for (const [, prefix] of uses) assert.match(prefix, /(?:async function |@click(?:\.stop)?=")$/, `${file}: ${name}의 반환값을 쓰면 안 된다(앞: ${prefix})`)
  }
})

test('취소하면 아무 일도 하지 않는다: 확인 결과가 거짓이면 바로 끝나고, 앞 조건은 그대로다', () => {
  eachCall(({ src, m, spec, where }) => {
    assert.match(src.slice(Math.max(0, m.index - 200), m.index), spec.before, `${where}: 앞 조건과 부정 형태`)
    assert.match(src.slice(m.index + m[0].length, m.index + m[0].length + 40), spec.after, `${where}: 취소하면 바로 끝나야 한다`)
  })
})

test('확인은 눌린 버튼을 막거나 상태를 바꾸는 처리보다 먼저 묻는다(닫을 때 포커스가 돌아온다)', () => {
  eachCall(({ src, m, spec, where }) => {
    if (!spec.wrap) return
    const start = src.lastIndexOf('\n' + headOf(src, m.index), m.index)
    assert.ok(start >= 0, `${where}: 함수 시작`)
    assert.doesNotMatch(src.slice(start, m.index), spec.wrap, `${where}: 확인 앞에서 처리를 시작하면 안 된다`)
    assert.match(src.slice(m.index + m[0].length, m.index + m[0].length + 1500), spec.wrap, `${where}: 확인 뒤에 처리가 이어진다`)
  })
  // 첨부 삭제는 actions.remove 안에서 busy인 줄이면 묻지 않고(=콜백을 부르지 않고), 묻는 동안 상태를 바꾸지 않는다
  const attach = read('src/components/PortfolioAttachmentPanel.vue')
  assert.match(attach, /actions\.remove\(row, \(\) => tbConfirm\(\{/, '확인 콜백을 actions.remove에 넘긴다')
  assert.match(read('src/features/career/portfolioAttachmentActions.mjs'), /if \(state\.busy\[row\.id\] \|\| !\(await ask\(\)\)\) return false\n    return act\(/, 'busy면 묻지 않고, 확인 뒤에 act')
})

test('같은 파일의 두 호출·이력 지우기의 두 분기가 서로 바뀌지 않는다: 호출마다 톤·행동 이름·제목·설명이 표와 같다', () => {
  eachCall(({ m, spec, where }) => {
    const f = fields(m[1])
    if (spec.tone) assert.equal(f.tone, spec.tone, `${where}: 톤`)
    else assert.equal(f.tone, undefined, `${where}: 기본 톤은 tone을 생략한다`)
    assert.equal(f.confirmLabel, spec.label, `${where}: 행동 이름`)
    assert.equal(f.title, spec.title, `${where}: 제목`)
    assert.equal(f.description, spec.desc, `${where}: 설명`)
  })
  // 위키: 첫 호출이 문서 삭제, 둘째가 초기화(순서가 바뀌면 위 head 검사도 깨진다)
  const wiki = callsOf(read(SPEC.wiki.file))
  assert.match(wiki[0][1], /문서 삭제/)
  assert.match(wiki[1][1], /위키 초기화/)
  const career = callsOf(read(SPEC.career.file))
  assert.match(career[0][1], /프로젝트 삭제/)
  assert.match(career[1][1], /항목 삭제/)
  // 이력 지우기: 지운 경력 안내가 group.deleted 쪽, 경력 그대로 안내가 아닌 쪽이다
  const desc = fields(callsOf(read(SPEC.history.file))[0][1]).description
  assert.match(desc, /^\(group\.deleted \? tr\('이미 지운 경력이라/)
  assert.match(desc, /\) : tr\('경력은 그대로 두고 이력만 지워져요\.'\)\) \+ ' ' \+ deleteScopeText\('server'\),$/)
})

test('저장 방식에 맞는 설명: 도우미를 import하고 호출 수만큼 쓰며, 모드는 computed라 .value로 넘긴다', () => {
  for (const key of SCOPE_USERS) {
    const src = read(SPEC[key].file)
    assert.match(src, SCOPE_IMPORT, `${key}: deleteScopeText import`)
    assert.equal([...src.matchAll(/deleteScopeText\(/g)].length, SPEC[key].calls.length, `${key}: deleteScopeText 호출 수`)
    assert.doesNotMatch(src, /deleteScopeText\([\w.]*[mM]ode\)/, `${key}: ref 객체를 그대로 넘기면 항상 로컬 문구가 나온다`)
  }
  for (const key of ['report', 'attachment', 'labor']) assert.doesNotMatch(read(SPEC[key].file), /deleteScopeText/, `${key}: 저장 범위 문구가 없다`)
  // 저장소 mode는 computed(syncedCollection)라 .value가 필요하다
  assert.match(read('src/features/records/syncedCollection.mjs'), /mode: computed\(\(\) => \(onServer\(\) \? 'server' : 'local'\)\)/, '저장소 mode는 computed')
  for (const [key, expr] of [['wiki', 'wikiStore.mode.value'], ['wbs', 'wbsStore.mode.value'], ['records', 'workRecordStore.mode.value']]) {
    assert.match(read(SPEC[key].file), new RegExp('deleteScopeText\\(' + expr.replace(/\./g, '\\.') + '\\)'), `${key}: ${expr}`)
  }
})

test('저장 범위별 문구: 서버 전용(3·4·7·8·11·13·14)은 server, 이 브라우저(2)는 local을 쓰고, 공수(6)는 저장해야 반영된다고 한다', () => {
  const server = [['career', 0], ['career', 1], ['job', 0], ['activity', 0], ['bundle', 0], ['version', 0], ['history', 0]]
  for (const [key, i] of server) assert.match(fields(callsOf(read(SPEC[key].file))[i][1]).description, /deleteScopeText\('server'\),$/, `${key}[${i}]: 서버 문구`)
  const wikiReset = fields(callsOf(read(SPEC.wiki.file))[1][1]).description
  assert.match(wikiReset, /deleteScopeText\('local'\),$/, '위키 초기화는 이 브라우저(local)')
  assert.doesNotMatch(wikiReset, /server|\.mode/, '위키 초기화는 서버 문구를 쓰지 않는다(local에서만 보이는 버튼)')
  assert.match(read(SPEC.wiki.file), /v-if="wikiStore\.mode\.value === 'local'"[^>]*@click="onReset"/, '초기화 버튼은 local에서만 보인다')
  const labor = read(SPEC.labor.file)
  assert.match(fields(callsOf(labor)[0][1]).description, /저장해야 계정에 반영돼요/, '행 삭제는 저장하기 전의 초안만 바꾼다')
  assert.doesNotMatch(labor, /localStorage/, '공수는 브라우저에 두지 않는다')
})

test('새 확인 문구는 모두 영어 사전에 있다', () => {
  const missing = []
  let checked = 0
  for (const { file } of Object.values(SPEC)) for (const m of callsOf(read(file))) for (const s of strings(m[1])) { checked++; if (!(s in EN)) missing.push(s) }
  assert.ok(checked >= 35, `확인한 문구 수 ${checked}`)
  assert.deepEqual(missing, [])
})

test('영어 사전 객체에 같은 키가 두 번 나오지 않는다', () => {
  const src = read('src/features/i18n/dictionary.mjs')
  const body = src.slice(src.indexOf('export const EN = {'), src.indexOf('\n}\n'))
  const keys = [...body.matchAll(/^ {2}("(?:[^"\\]|\\.)*"):/gm)].map((m) => m[1])
  assert.ok(keys.length > 3000)
  const seen = new Set()
  const dup = keys.filter((k) => (seen.has(k) ? true : (seen.add(k), false)))
  assert.deepEqual(dup, [])
})

test('영어 확인 단추 글자가 뜻이 겹치지 않고, 옛 한국어 키가 남아 있지 않다', () => {
  const labels = { '문서 삭제': 'Delete page', '위키 초기화': 'Reset wiki', '프로젝트 삭제': 'Delete project', '항목 삭제': 'Delete item', '작업 삭제': 'Delete work item', '지원 기록 삭제': 'Delete application', '활동 삭제': 'Delete activity', '업무 기록 삭제': 'Delete work record', '다시 만들기': 'Rebuild', '묶음 삭제': 'Delete bundle', '파일 삭제': 'Delete file', '버전 삭제': 'Delete version', '이력 지우기': 'Clear history', '불러오기': 'Load effort', '확정 해제': 'Unlock' }
  for (const [ko, en] of Object.entries(labels)) {
    assert.equal(EN[ko], en, ko)
    // 같은 영어 글자가 다른 한국어 키에 붙어 있으면 뜻이 겹친다
    assert.deepEqual(Object.entries(EN).filter(([, v]) => v === en).map(([k]) => k), [ko], `영어 '${en}'가 다른 키와 겹침`)
  }
  const values = Object.values(labels)
  assert.equal(new Set(values).size, values.length)
  // 쓰는 확인 단추 글자는 모두 위 표에 있다
  for (const { file } of Object.values(SPEC)) for (const m of callsOf(read(file))) for (const s of strings(fields(m[1]).confirmLabel)) assert.ok(s in labels, `표에 없는 단추: ${s}`)
  assert.equal(EN['‘{title}’ 문서를 삭제할까요?'], 'Delete the page "{title}"?')
  assert.equal(EN['‘{title}’ 작업을 삭제할까요?'], 'Delete the work item "{title}"?')
  assert.equal(EN['초안을 다시 만들까요?'], 'Rebuild the draft?')
  for (const old of ['‘{title}’ 문서를 삭제할까요? 하위 문서는 상위로 옮겨져요.', '위키를 초기 상태로 되돌릴까요? 작성한 문서가 사라져요.', '‘{title}’ 프로젝트를 삭제할까요? 지운 내용은 변경 이력에 남고, 거기서 완전히 지울 수 있어요.', '‘{title}’ 작업과 하위 작업을 모두 삭제할까요?', '이 업무 기록을 삭제할까요?', '고친 초안 글을 지금 기록으로 다시 만들까요? 고친 내용은 사라져요.', '‘{title}’ 묶음을 삭제할까요? 항목과 이미 만든 공개 링크는 그대로예요.', '‘{name}’ 파일을 삭제할까요? 공개 링크에서도 사라져요.', '‘{name}’ 버전을 지울까요? 지운 버전은 되돌릴 수 없어요.', '‘{title}’의 변경 이력을 모두 지울까요? 경력은 그대로 두고, 지운 이력은 되돌릴 수 없어요.', '‘{title}’의 변경 이력을 모두 지울까요? 지운 이력은 되돌릴 수 없어요.']) {
    assert.equal(old in EN, false, `옛 키: ${old}`)
  }
})

test('ProjectReportPanel: 묻기 전에 key를 잡고, 확인 뒤 같은 프로젝트·기간이고 준비됐을 때만 초안 글을 바꾼다(확인 창이 열린 사이 프로젝트가 바뀌어도 안전)', () => {
  const src = read('src/components/ProjectReportPanel.vue')
  const start = src.indexOf('async function regenerate()')
  const body = src.slice(start, src.indexOf('\n}\n', start))
  assert.ok(start > 0, 'regenerate 선언')
  const atAt = body.indexOf('const at = key.value')
  const askedAt = body.indexOf('const asked = edited.value')
  const confirmAt = body.indexOf('await tbConfirm(')
  const guardAt = body.indexOf("if (asked && (key.value !== at || status.value !== 'ready')) return")
  const assignAt = body.indexOf('text.value = generated.value')
  assert.ok(atAt > 0 && atAt < askedAt && askedAt < confirmAt && confirmAt < guardAt && guardAt < assignAt, 'key 잡기 → 편집 여부 → 확인 → 같은 key 가드 → 대입 순서')
  assert.equal([...body.matchAll(/text\.value = generated\.value/g)].length, 1, '대입은 한 곳')
  assert.doesNotMatch(body, /const \w+ = generated\.value/, 'generated를 미리 잡으면 옛 프로젝트 초안이 새 편집창에 들어간다')
})
