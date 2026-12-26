// 일정·개인 화면 12개의 window.confirm() 14곳을 tbConfirm()으로 바꾼 결과와 뒤에 더한 다이어리 떠나기·일정 수정 범위 물음(질문형 제목, 저장 방식에 맞는 설명, 취소하면 아무 일도 안 함, async, 영어 사전)를 검사한다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { EN } from '../src/features/i18n/dictionary.mjs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const CALL = /await tbConfirm\(\{([\s\S]*?)\n\s*\}\)/g
const callsOf = (src) => [...src.matchAll(CALL)]
const strings = (text) => [...text.matchAll(/tr\('((?:[^'\\]|\\.)*)'/g)].map((m) => m[1].replace(/\\'/g, "'"))
// 호출 안의 title·description·confirmLabel·tone은 한 줄씩 적는다
const fields = (body) => Object.fromEntries([...body.matchAll(/^\s+(tone|title|description|confirmLabel): (.*)$/gm)].map((m) => [m[1], m[2]]))

const SCOPE_IMPORT = /import \{ deleteScopeText \} from '[^']*features\/records\/deleteNotice\.mjs'/
const SERVER = '계정에서 지워져 다른 기기에서도 사라지고 되돌릴 수 없어요.'
const LOCAL = '이 브라우저에서만 지워지고 서버에는 없어요. 되돌릴 수 없어요.'
const DEMO = '이 화면의 예시 목록에서만 지워지고 서버에는 저장되지 않아요. 새로고침하면 처음 상태로 돌아와요.'

// 파일 안 등장 순서대로 적는다. head는 호출을 감싼 함수의 머리 줄, before·after는 호출 바로 앞뒤(취소하면 곧바로 끝나는지)다.
const NEGATED = { before: /\n  if \(!\(\s*$/, after: /^\)\) return\n/ }
const SPEC = {
  profile: {
    file: 'src/components/ProfileModal.vue',
    calls: [{
      name: '차단·차단 해제(삼항 한 호출)', head: /^async function onBlock\(\) \{$/, ...NEGATED,
      tone: /^p\.value\.blocked \? 'default' : 'destructive',$/,
      title: /^p\.value\.blocked \? tr\('\{name\}님의 차단을 해제할까요\?', \{ name: p\.value\.name \}\) : tr\('\{name\}님을 차단할까요\?', \{ name: p\.value\.name \}\),$/,
      label: /^p\.value\.blocked \? tr\('차단 해제'\) : tr\('차단하기'\),$/,
      desc: [/^p\.value\.blocked \? tr\('예시 주소록에서만 바뀌고 서버에는 저장되지 않아요\. 이미 빠진 그룹에는 돌아오지 않아요\.'\) : tr\('이 화면의 예시 주소록에서만 바뀌고 서버에는 저장되지 않아요\. 상대가 내가 만든 모든 그룹에서 빠지고, 나중에 차단을 풀어도 그룹에는 돌아오지 않아요\. 새로고침하면 처음 상태로 돌아가요\.'\),$/],
    }],
  },
  outbox: {
    file: 'src/components/OutboxPanel.vue',
    calls: [{
      name: '보내지 못한 변경 지우기', head: /^const discard = async \(item\) => \{$/, before: /\n  if \(busy\.value\) return\n  if \(!\(\s*$/, after: NEGATED.after,
      tone: /^'destructive',$/, label: /^tr\('변경 지우기'\),$/,
      title: /^tr\('‘\{title\}’ 변경을 지울까요\?', \{ title: title\(item\) \}\),$/,
      desc: [/^tr\('아직 서버로 보내지 못한 이 변경이 이 기기에서 지워지고 되돌릴 수 없어요\. 같은 기록의 뒤따른 변경도 함께 지워지고, 서버에 이미 있는 내용은 그대로예요\.'\),$/],
    }],
  },
  diary: {
    file: 'src/views/diary/DiaryEntryView.vue',
    calls: [{
      name: '쓰던 글을 두고 떠나기', head: /^const mayLeave = async \(\) => !unsaved\(\) \|\| /, before: /\|\| $/, after: /^\nonBeforeRouteLeave\(mayLeave\)\n/,
      tone: /^'destructive',$/, label: /^tr\('버리기'\),$/, title: /^tr\('작성 중인 내용을 버릴까요\?'\),$/,
      desc: [/^tr\('지금까지 입력한 내용은 저장되지 않아요\.'\),$/],
    }, {
      name: '템플릿 이어서 추가', head: /^async function insertTemplate\(text\) \{$/, before: /if \(body\.value\.trim\(\) && body\.value !== saved\.value\.body\) \{\n    if \(!\(\s*$/, after: NEGATED.after,
      tone: null, label: /^tr\('이어서 추가'\),$/, title: /^tr\('템플릿을 이어서 추가할까요\?'\),$/,
      desc: [/^tr\('지금 쓰는 글 뒤에 템플릿이 붙어요\. 쓴 내용은 지워지지 않아요\.'\),$/],
    }],
  },
  dday: {
    file: 'src/views/events/DdayManageView.vue',
    calls: [{
      name: 'D-Day 삭제', head: /^async function remove\(d\) \{$/, ...NEGATED,
      tone: /^'destructive',$/, label: /^tr\('D-Day 삭제'\),$/, title: /^tr\('‘\{title\}’ D-Day를 삭제할까요\?', \{ title: d\.title \}\),$/,
      desc: [/^deleteScopeText\(ddayMode\.value\),$/],
    }],
  },
  event: {
    file: 'src/views/events/EventListView.vue',
    calls: [{
      name: '다른 수정 범위의 입력 버리기', keeps: true, head: /^async function confirmDrop\(\) \{$/, before: /\n  const ok = $/, after: /^\n  return ok && /,
      tone: /^'destructive',$/, label: /^tr\('버리고 계속'\),$/, title: /^tr\('다른 범위에 적은 내용을 버릴까요\?'\),$/,
      desc: [/^tr\('\{scopes\}에 적은 내용은 저장되지 않아요\.', \{ scopes: names \}\),$/],
    }, {
      name: '적던 일정 창을 두고 나가기', keeps: true, head: /^async function mayLeave\(reason = ''\) \{$/, before: /\n  return $/, after: /^\n\}\nonBeforeRouteLeave\(async \(\) => \{\n/,
      tone: /^'destructive',$/, label: /^tr\('버리기'\),$/, title: /^tr\('작성 중인 내용을 버릴까요\?'\),$/,
      desc: [/^\(reason \? tr\(reason\) \+ ' ' : ''\) \+ tr\('지금까지 입력한 내용은 저장되지 않아요\.'\),$/],
    }, {
      name: '일정 삭제', head: /^async function removeActive\(\) \{$/, before: /\n  if \(!active\.value\) return\n  if \(!\(\s*$/, after: NEGATED.after,
      tone: /^'destructive',$/, label: /^tr\('일정 삭제'\),$/, title: /^tr\('‘\{title\}’ 일정을 삭제할까요\?', \{ title: active\.value\.title \}\),$/,
      desc: [/^\(isRepeating\(active\.value\) \? tr\('반복 일정이라 모든 회차가 함께 지워져요\.'\) \+ ' ' : ''\) \+ deleteScopeText\(eventMode\.value\),$/],
    }],
  },
  eventTemplate: {
    file: 'src/views/events/EventTemplatesView.vue',
    calls: [{
      name: '일정 템플릿 삭제', head: /^async function remove\(t\) \{$/, ...NEGATED,
      tone: null, label: /^tr\('템플릿 삭제'\),$/, title: /^tr\('‘\{title\}’ 템플릿을 삭제할까요\?', \{ title: t\.title \}\),$/,
      desc: [/^deleteScopeText\('demo'\),$/],
    }],
  },
  focus: {
    file: 'src/views/focus/FocusView.vue',
    calls: [{
      name: '타이머 취소', head: /^async function onCancel\(\) \{$/, before: /\n  if \(!id\) return\n  const ok = $/, after: /^\n  if \(ok && active\.value\?\.id === id/,
      tone: /^'destructive',$/, label: /^tr\('타이머 취소'\),$/, title: /^tr\('타이머를 취소할까요\?'\),$/,
      desc: [/^tr\('지금까지 잰 시간은 기록되지 않고, 이 타이머 기록이 삭제돼요\. 되돌릴 수 없어요\.'\),$/],
    }],
  },
  memo: {
    file: 'src/views/memo/MemoInboxView.vue',
    calls: [{
      name: '메모 삭제', head: /^async function removeMemo\(\) \{$/, before: /\n  if \(!editing\.value \|\| !\(\s*$/, after: NEGATED.after,
      tone: /^'destructive',$/, label: /^tr\('메모 삭제'\),$/, title: /^tr\('‘\{title\}’ 메모를 삭제할까요\?', \{ title: editing\.value\.title \}\),$/,
      desc: [/^deleteScopeText\(memoMode\.value\),$/],
    }],
  },
  money: {
    file: 'src/views/money/MoneyLogView.vue',
    calls: [{
      name: '머니로그 내역 삭제', head: /^async function removeEntry\(e\) \{$/, ...NEGATED,
      tone: /^'destructive',$/, label: /^tr\('내역 삭제'\),$/, title: /^tr\('‘\{title\}’ 내역을 삭제할까요\?', \{ title: e\.title \}\),$/,
      desc: [/^deleteScopeText\(moneyMode\.value\),$/],
    }],
  },
  plannerTemplate: {
    file: 'src/views/planner/PlannerTemplatesView.vue',
    calls: [{
      name: '플래너 템플릿 삭제(로그인이면 파괴적)', head: /^async function remove\(t\) \{$/, ...NEGATED,
      tone: /^onServer\.value \? 'destructive' : 'default',$/, label: /^tr\('템플릿 삭제'\),$/, title: /^tr\('‘\{title\}’ 템플릿을 삭제할까요\?', \{ title: t\.title \}\),$/,
      desc: [/^deleteScopeText\(onServer\.value \? 'server' : 'demo'\),$/],
    }],
  },
  canvas: {
    file: 'src/views/planner/ProjectCanvasView.vue',
    calls: [
      {
        name: '카드 삭제', head: /^async function onRemove\(\) \{$/, before: /\n  if \(editing\.value === 'new'\) return\n  if \(!\(\s*$/, after: NEGATED.after,
        tone: /^'destructive',$/, label: /^tr\('카드 삭제'\),$/, title: /^tr\('‘\{title\}’ 카드를 삭제할까요\?', \{ title: editing\.value\.title \}\),$/,
        desc: [/^deleteScopeText\(boardMode\.value\),$/],
      },
      {
        name: '컬럼 삭제', head: /^async function onRemoveColumn\(col\) \{$/, ...NEGATED,
        tone: /^'destructive',$/, label: /^tr\('컬럼 삭제'\),$/, title: /^tr\('‘\{title\}’ 컬럼을 삭제할까요\?', \{ title: storedDefault\(col\.title\) \}\),$/,
        desc: [/^tr\('컬럼과 그 안의 카드 \{n\}개가 모두 지워져요\.', \{ n: countOf\(col\.id\) \}\) \+ ' ' \+ deleteScopeText\(boardMode\.value\),$/],
      },
      {
        name: '보드 처음 상태로', head: /^async function onReset\(\) \{$/, ...NEGATED,
        tone: /^'destructive',$/, label: /^tr\('처음 상태로'\),$/, title: /^tr\('보드를 처음 상태로 되돌릴까요\?'\),$/,
        desc: [/^\(boardMode\.value === 'server' \? tr\('지금까지 만든 카드와 컬럼이 모두 사라지고 기본 컬럼만 남아요\.'\) : tr\('지금까지 만든 카드와 컬럼이 모두 사라지고 예시 보드로 바뀌어요\.'\)\) \+ ' ' \+ deleteScopeText\(boardMode\.value\),$/],
      },
    ],
  },
  routine: {
    file: 'src/views/routines/RoutineListView.vue',
    calls: [{
      name: '루틴 삭제', head: /^async function removeRoutine\(r\) \{$/, ...NEGATED,
      tone: /^'destructive',$/, label: /^tr\('루틴 삭제'\),$/, title: /^tr\('‘\{title\}’ 루틴을 삭제할까요\?', \{ title: r\.title \}\),$/,
      desc: [/^tr\('연속 기록도 함께 사라져요\.'\) \+ ' ' \+ deleteScopeText\(routineMode\.value\),$/],
    }],
  },
}
const COUNTS = { profile: 1, outbox: 1, diary: 2, dday: 1, event: 3, eventTemplate: 1, focus: 1, memo: 1, money: 1, plannerTemplate: 1, canvas: 3, routine: 1 }
const SCOPE_USERS = ['dday', 'event', 'eventTemplate', 'memo', 'money', 'plannerTemplate', 'canvas', 'routine']
// 이 브라우저·예시에만 있는 화면(서버에 저장하지 않는다). 서버 문구를 쓰면 거짓 안내가 된다
const LOCAL_ONLY = ['eventTemplate']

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

test('일정 화면의 떠나기 가드는 확인의 답을 따르고, 창이나 화면이 이미 없을 때만 거절을 풀어 준다', () => {
  assert.match(read(SPEC.event.file), /\n    return \(await mayLeave\(deleting \? removeMessage\.value : ''\)\) \|\| !alive \|\| !showDetailModal\.value\n/)
})

test('12개 화면에 window.confirm이 없고 tbConfirm을 쓴다', () => {
  assert.equal(Object.keys(SPEC).length, 12)
  for (const [key, { file }] of Object.entries(SPEC)) {
    const src = read(file)
    assert.doesNotMatch(src, /window\.confirm\(|[^.\w]confirm\(/, `${key}: confirm() 남음`)
    assert.match(src, /import \{ (?:confirmState, )?tbConfirm \} from '[^']*design-system\/components\/tbConfirm\.js'/, `${key}: tbConfirm import 없음`)
  }
})

test('호출 수가 파일별로 1·1·2·1·3·1·1·1·1·1·3·1, 모두 17곳이다', () => {
  let total = 0
  for (const [key, { file, calls }] of Object.entries(SPEC)) {
    assert.equal(callsOf(read(file)).length, COUNTS[key], `${key}: tbConfirm 호출 수`)
    assert.equal(calls.length, COUNTS[key], `${key}: 시험 명세 수`)
    total += COUNTS[key]
  }
  assert.equal(total, 17)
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

test('async로 바뀐 함수는 async로 선언되고 템플릿에서 클릭 처리기로만 불러 반환값을 쓰지 않는다', () => {
  const NAMES = [['onBlock', 'src/components/ProfileModal.vue'], ['insertTemplate', 'src/views/diary/DiaryEntryView.vue'], ['removeActive', 'src/views/events/EventListView.vue'], ['onCancel', 'src/views/focus/FocusView.vue'], ['removeMemo', 'src/views/memo/MemoInboxView.vue'], ['removeEntry', 'src/views/money/MoneyLogView.vue'], ['onRemove', 'src/views/planner/ProjectCanvasView.vue'], ['onRemoveColumn', 'src/views/planner/ProjectCanvasView.vue'], ['onReset', 'src/views/planner/ProjectCanvasView.vue'], ['removeRoutine', 'src/views/routines/RoutineListView.vue']]
  for (const [name, file] of NAMES) {
    const src = read(file)
    const uses = [...src.matchAll(new RegExp('(.{0,20})\\b' + name + '\\b', 'g'))]
    assert.ok(uses.length >= 2, `${file}: ${name} 선언과 사용`)
    for (const [, prefix] of uses) assert.match(prefix, /(?:async function |@click(?:\.stop)?=")$/, `${file}: ${name}의 반환값을 쓰면 안 된다(앞: ${prefix})`)
  }
})

test('OutboxPanel: 확인은 run(busy) 밖에서 먼저 묻는다(눌린 버튼이 비활성화되지 않아 닫을 때 포커스가 돌아온다)', () => {
  const src = read('src/components/OutboxPanel.vue')
  const start = src.indexOf('const discard = ')
  assert.ok(start > 0, 'discard 선언')
  const body = src.slice(start, src.indexOf('\n</script>', start))
  const confirmAt = body.indexOf('tbConfirm(')
  const runAt = body.indexOf('run(')
  assert.ok(confirmAt > 0 && runAt > 0, 'tbConfirm·run 호출')
  assert.ok(confirmAt < runAt, 'tbConfirm이 run보다 앞이어야 한다')
  assert.doesNotMatch(body.slice(0, confirmAt), /run\(/, '확인 앞에서 run을 열면 안 된다')
  assert.match(body.slice(runAt), /run\(async \(\) => \{ await outbox\.discard\(item\); await reload\(item\) \}\)/, '지우기는 확인 뒤 run 안에서')
  assert.doesNotMatch(body.slice(runAt), /tbConfirm/, '확인이 run 콜백 안에 있으면 안 된다')
})

test('FocusView: 묻기 전에 타이머 id를 잡고, 확인 뒤 같은 타이머일 때만 취소한다(확인 창이 열린 사이 다른 타이머로 바뀌거나 끝나도 안전)', () => {
  const src = read('src/views/focus/FocusView.vue')
  const start = src.indexOf('async function onCancel()')
  const body = src.slice(start, src.indexOf('\n}\n', start))
  assert.ok(start > 0, 'onCancel 선언')
  const idAt = body.indexOf('const id = active.value?.id')
  const guardAt = body.indexOf('if (!id) return')
  const confirmAt = body.indexOf('await tbConfirm(')
  const cancelAt = body.indexOf('cancel()')
  assert.ok(idAt > 0 && idAt < guardAt && guardAt < confirmAt && confirmAt < cancelAt, 'id → 없으면 return → 확인 → cancel 순서')
  assert.match(body, /if \(ok && active\.value\?\.id === id && !pending\.value\) cancel\(\)/, '같은 id이고 대기 중 명령이 없을 때만 cancel')
  assert.equal([...body.matchAll(/\bcancel\(\)/g)].length, 1, 'cancel 호출은 한 곳')
})

test('취소하면 아무 일도 하지 않는다: 확인 결과가 거짓이면 바로 끝나고, 앞 조건은 그대로다', () => {
  eachCall(({ src, m, spec, where }) => {
    assert.match(src.slice(Math.max(0, m.index - 200), m.index), spec.before, `${where}: 앞 조건과 부정 형태`)
    assert.match(src.slice(m.index + m[0].length, m.index + m[0].length + 40), spec.after, `${where}: 취소하면 바로 끝나야 한다`)
  })
})

test('호출마다 톤·행동 이름·제목·설명이 표와 같다(같은 파일 안 다른 호출과 섞이지 않는다)', () => {
  eachCall(({ m, spec, where }) => {
    const f = fields(m[1])
    if (spec.tone) assert.match(f.tone ?? '', spec.tone, `${where}: 톤`)
    else assert.equal(f.tone, undefined, `${where}: 기본 톤은 tone을 생략한다`)
    assert.match(f.confirmLabel, spec.label, `${where}: 행동 이름`)
    assert.match(f.title, spec.title, `${where}: 제목`)
    for (const d of spec.desc) assert.match(f.description, d, `${where}: 설명`)
  })
})

test('저장 방식에 맞는 설명 도우미: 세 모드 문구가 정확하고, 모르는 모드는 로컬이다', async () => {
  // store/locale은 브라우저 의존이라 node에서 못 읽는다. tr 가져오기 한 줄만 항등 함수로 바꿔 실제 파일을 그대로 실행한다
  const source = read('src/features/records/deleteNotice.mjs')
  assert.match(source, /^import \{ tr \} from '\.\.\/\.\.\/store\/locale'$/m, 'tr import')
  const { deleteScopeText } = await import('data:text/javascript,' + encodeURIComponent(source.replace(/^import \{ tr \}.*$/m, 'const tr = (text) => text')))
  assert.equal(deleteScopeText('server'), SERVER)
  assert.equal(deleteScopeText('local'), LOCAL)
  assert.equal(deleteScopeText('demo'), DEMO)
  for (const other of [undefined, null, '', 'remote', 'SERVER']) assert.equal(deleteScopeText(other), LOCAL, String(other))
  for (const text of [SERVER, LOCAL, DEMO]) assert.ok(source.includes(`tr('${text}')`), `tr로 감싼 ${text}`)
})

test('도우미를 쓰는 8개 화면은 import하고, 지우는 호출 수만큼 deleteScopeText를 부른다', () => {
  for (const key of SCOPE_USERS) {
    // keeps는 아무것도 지우지 않는 확인이다
    const src = read(SPEC[key].file), deletes = SPEC[key].calls.filter((c) => !c.keeps)
    assert.match(src, SCOPE_IMPORT, `${key}: deleteScopeText import`)
    const used = deletes.filter((c) => c.desc.some((d) => d.source.includes('deleteScopeText'))).length
    assert.equal(used, deletes.length, `${key}: 지우는 호출은 모두 deleteScopeText를 쓴다`)
    assert.equal([...src.matchAll(/deleteScopeText\(/g)].length, deletes.length, `${key}: deleteScopeText 호출 수`)
  }
  for (const key of ['dday', 'event', 'memo', 'money', 'routine']) {
    const mode = { dday: 'ddayMode', event: 'eventMode', memo: 'memoMode', money: 'moneyMode', routine: 'routineMode' }[key]
    assert.match(read(SPEC[key].file), new RegExp('const ' + mode + ' = \\w+\\.mode'), `${key}: ${mode}는 저장소 mode`)
    assert.match(read(SPEC[key].file), new RegExp('deleteScopeText\\(' + mode + '\\.value\\)'), `${key}: ${mode}는 computed라 .value로 넘긴다`)
    assert.doesNotMatch(read(SPEC[key].file), new RegExp('deleteScopeText\\(' + mode + '\\)'), `${key}: ref 객체를 그대로 넘기면 항상 로컬 문구가 나온다`)
  }
})

test('저장소 mode는 computed라 .value를 넘겨야 서버 문구가 나온다', async () => {
  const { computed } = await import('vue')
  const source = read('src/features/records/deleteNotice.mjs')
  const { deleteScopeText } = await import('data:text/javascript,' + encodeURIComponent(source.replace(/^import \{ tr \}.*$/m, 'const tr = (text) => text')))
  const mode = computed(() => 'server') // syncedCollection.mjs의 mode와 같은 모양
  assert.equal(deleteScopeText(mode.value), SERVER)
  assert.equal(deleteScopeText(mode), LOCAL, 'ref 객체를 그대로 넘기면 서버 문구가 나오지 않는다')
  assert.equal(deleteScopeText(computed(() => 'local').value), LOCAL)
  assert.match(read('src/features/records/syncedCollection.mjs'), /mode: computed\(\(\) => \(onServer\(\) \? 'server' : 'local'\)\)/, '저장소 mode는 computed')
})

test('예시에만 있는 화면은 서버 문구를 쓰지 않고, 캔버스는 저장 방식에 맞는 문구를 쓴다', () => {
  for (const key of LOCAL_ONLY) {
    const src = read(SPEC[key].file)
    for (const m of callsOf(src)) assert.doesNotMatch(m[1], /deleteScopeText\(['"]?server|계정에서 지워져/, `${key}: 서버 문구`)
    assert.doesNotMatch(src, /deleteScopeText\([^)]*server/, `${key}: 서버 모드`)
  }
  const tpl = callsOf(read(SPEC.eventTemplate.file))[0][1]
  assert.match(tpl, /deleteScopeText\('demo'\)/, '일정 템플릿은 예시')
  assert.doesNotMatch(read(SPEC.eventTemplate.file), /localStorage|sessionStorage|apiRequest|Store\b/, '일정 템플릿 화면에 저장소가 생기면 local로 바꿔야 한다')
  assert.match(read('src/store/canvas.js'), /export const boardMode = computed\(\(\) => \(onServer\(\) \? 'server' : 'local'\)\)/, '캔버스 mode는 computed')
})

test('새 확인 문구는 모두 영어 사전에 있다', () => {
  const missing = []
  let checked = 0
  for (const { file } of Object.values(SPEC)) for (const m of callsOf(read(file))) for (const s of strings(m[1])) { checked++; if (!(s in EN)) missing.push(s) }
  for (const s of strings(read('src/features/records/deleteNotice.mjs'))) { checked++; if (!(s in EN)) missing.push(s) }
  assert.ok(checked >= 40, `확인한 문구 수 ${checked}`)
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
  const labels = { '차단하기': 'Block', '차단 해제': 'Unblock', '변경 지우기': 'Delete change', '이어서 추가': 'Add after', 'D-Day 삭제': 'Delete D-Day', '일정 삭제': 'Delete event', '템플릿 삭제': 'Delete template', '타이머 취소': 'Cancel timer', '메모 삭제': 'Delete memo', '내역 삭제': 'Delete entry', '카드 삭제': 'Delete card', '컬럼 삭제': 'Delete column', '처음 상태로': 'Reset board', '루틴 삭제': 'Delete routine' }
  for (const [ko, en] of Object.entries(labels)) assert.equal(EN[ko], en, ko)
  // 같은 영어 단추 글자가 서로 다른 한국어 단추에 겹치지 않는다
  const values = Object.values(labels)
  assert.equal(new Set(values).size, values.length)
  assert.equal(EN['{name}님을 차단할까요?'], 'Block {name}?')
  assert.equal(EN['{name}님의 차단을 해제할까요?'], 'Unblock {name}?')
  assert.equal(EN['‘{title}’ 템플릿을 삭제할까요?'], 'Delete the template "{title}"?')
  for (const old of ['차단을 해제할까요?', '{name}님을 차단할까요? 모든 그룹에서 함께 제외돼요.', '‘{title}’ 변경을 지울까요? 이 기기에서도 사라져요.', '이미 작성 중인 내용이 있어요. 템플릿을 이어서 추가할까요?', '이 일정을 삭제할까요?', '기록하지 않고 타이머를 취소할까요? 지금까지 잰 시간은 남지 않아요.', '‘{title}’ 컬럼과 그 안의 카드 {n}개를 모두 삭제할까요?', '보드를 초기 상태로 되돌릴까요? 지금까지 만든 카드가 사라져요.', '‘{title}’ 루틴을 삭제할까요? 연속 기록도 함께 사라져요.']) {
    assert.equal(old in EN, false, `옛 키: ${old}`)
  }
})
