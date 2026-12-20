// 공유·소셜 화면 4개의 window.confirm() 12곳을 tbConfirm()으로 바꾼 결과(질문형 제목, 서버 동작에 맞는 설명, 취소하면 아무 일도 안 함, async, 영어 사전)를 검사한다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { EN } from '../src/features/i18n/dictionary.mjs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const CALL = /await tbConfirm\(\{([\s\S]*?)\n\s*\}\)/g

// 호출은 파일 안 등장 순서대로 적는다. tone은 서버 동작(되돌림·연결 자료)에서 정했다.
const SPEC = {
  friends: {
    file: 'src/views/share/FriendsView.vue',
    calls: [
      { name: '받은 요청 거절', tone: 'default', label: '거절', facts: [/알림은 가지 않고/, /새로 요청해야 해요/] },
      { name: '보낸 요청 취소', tone: 'default', label: '요청 취소', facts: [/다시 요청할 수 있어요/] },
      { name: '친구 삭제', tone: 'destructive', label: '친구 삭제', facts: [/되돌릴 수 없어요/, /상대가 수락해야 해요/] },
      { name: '차단', tone: 'destructive', label: '차단하기', facts: [/내가 만든 모든 그룹/, /돌아오지 않아요/] },
    ],
  },
  detail: {
    file: 'src/views/share/GroupDetailView.vue',
    calls: [
      { name: '멤버 내보내기', tone: 'destructive', label: '내보내기', facts: [/공개 범위 설정도 사라져요/, /수락해야 해요/] },
      { name: '보낸 초대 취소', tone: 'default', label: '초대 취소', facts: [/다시 초대할 수 있어요/] },
      { name: '차단', tone: 'destructive', label: '차단하기', facts: [/내가 만든 모든 그룹/, /돌아오지 않아요/] },
      { name: '그룹 나가기', tone: 'destructive', label: '그룹 나가기', facts: [/공개 범위 설정도 사라져요/, /다시 초대해야 해요/] },
      { name: '그룹 삭제', tone: 'destructive', label: '그룹 삭제', facts: [/되돌릴 수 없어요/, /올린 사람에게만 남아요/] },
    ],
  },
  groups: {
    file: 'src/views/share/ShareGroupsView.vue',
    calls: [
      { name: '그룹 초대 거절', tone: 'default', label: '거절', facts: [/알림은 가지 않고/, /다시 초대해야 해요/] },
    ],
  },
  files: {
    file: 'src/views/share/SharedFilesView.vue',
    calls: [
      { name: '파일 삭제', tone: 'destructive', label: '파일 삭제', facts: [/되돌릴 수 없어요/, /공유받은 사람도/] },
      { name: '기간 지난 파일 정리', tone: 'destructive', label: '정리', facts: [/보관 기간이 지난/, /되돌릴 수 없어요/] },
    ],
  },
}
const callsOf = (src) => [...src.matchAll(CALL)]
const strings = (body) => [...body.matchAll(/tr\('((?:[^'\\]|\\.)*)'/g)].map((m) => m[1].replace(/\\'/g, "'"))

test('공유·소셜 4개 화면에 window.confirm이 없고 tbConfirm을 쓴다', () => {
  for (const [key, { file }] of Object.entries(SPEC)) {
    const src = read(file)
    assert.doesNotMatch(src, /window\.confirm\(|[^.\w]confirm\(/, `${key}: confirm() 남음`)
    assert.match(src, /import \{ tbConfirm \} from '[^']*design-system\/components\/tbConfirm\.js'/, `${key}: tbConfirm import 없음`)
  }
})

test('호출 수와 순서가 12곳이다', () => {
  let total = 0
  for (const [key, { file, calls }] of Object.entries(SPEC)) {
    assert.equal(callsOf(read(file)).length, calls.length, `${key}: tbConfirm 호출 수`)
    total += calls.length
  }
  assert.equal(total, 12)
})

test('확인 호출은 질문형 제목·설명·행동 이름을 갖고, 부르는 함수는 async다', () => {
  for (const [key, { file, calls }] of Object.entries(SPEC)) {
    const src = read(file)
    assert.equal(callsOf(src).length, calls.length, `${key}: tbConfirm 호출 수(빈 채로 통과하지 않게)`)
    for (const m of callsOf(src)) {
      assert.match(m[1], /title: tr\('[^']*까요\?'/, `${key}: 질문형 제목`)
      assert.match(m[1], /description: tr\('/, `${key}: 설명`)
      assert.match(m[1], /confirmLabel: tr\('/, `${key}: 행동 이름`)
      const declaration = src.slice(0, m.index).match(/(?:async )?function \w+\([^)]*\) \{(?![\s\S]*(?:async )?function \w+\([^)]*\) \{)/)
      assert.ok(declaration && declaration[0].startsWith('async '), `${key}: await를 쓰는 함수가 async가 아니다`)
    }
  }
})

test('취소하면 서버를 부르지 않는다: 확인 결과가 거짓이면 바로 return한다', () => {
  for (const [key, { file, calls }] of Object.entries(SPEC)) {
    const src = read(file)
    assert.equal(callsOf(src).length, calls.length, `${key}: tbConfirm 호출 수(빈 채로 통과하지 않게)`)
    for (const m of callsOf(src)) {
      const before = src.slice(Math.max(0, m.index - 12), m.index)
      assert.match(before, /if \(!\(\s*$/, `${key}: 확인 결과를 부정으로 받아 return해야 한다`)
      const after = src.slice(m.index + m[0].length, m.index + m[0].length + 12)
      assert.match(after, /^\)\) return/, `${key}: 취소하면 바로 return해야 한다`)
    }
  }
})

test('호출마다 톤·행동 이름·서버 동작에 맞는 사실을 설명에 적는다', () => {
  for (const [key, { file, calls }] of Object.entries(SPEC)) {
    const found = callsOf(read(file))
    calls.forEach((spec, i) => {
      const body = found[i]?.[1] ?? ''
      const where = `${key} ${spec.name}`
      if (spec.tone === 'destructive') assert.match(body, /tone: 'destructive'/, `${where}: 파괴적 톤`)
      else assert.doesNotMatch(body, /tone:/, `${where}: 기본 톤은 tone을 생략한다`)
      assert.ok(body.includes(`confirmLabel: tr('${spec.label}')`), `${where}: 행동 이름 ${spec.label}`)
      const description = body.match(/description: tr\('((?:[^'\\]|\\.)*)'/)?.[1] ?? ''
      for (const fact of spec.facts) assert.match(description, fact, `${where}: 설명에 ${fact} 없음`)
    })
  }
})

test('새 확인 문구는 모두 영어 사전에 있다', () => {
  const missing = []
  let checked = 0
  for (const { file } of Object.values(SPEC)) for (const m of callsOf(read(file))) for (const s of strings(m[1])) { checked++; if (!(s in EN)) missing.push(s) }
  assert.ok(checked >= 36, `확인한 문구 수 ${checked}(호출 12곳 × 제목·설명·행동 이름)`)
  assert.deepEqual(missing, [])
})
