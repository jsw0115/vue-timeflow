// 커뮤니티 화면 6개의 window.confirm() 8곳을 tbConfirm()으로 바꾼 결과(질문형 제목, 서버 동작에 맞는 설명, 취소하면 아무 일도 안 함, async, 영어 사전)를 검사한다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { EN } from '../src/features/i18n/dictionary.mjs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const CALL = /await tbConfirm\(\{([\s\S]*?)\n\s*\}\)/g

const LEAVE_FACTS = [/게시판과 챌린지에 들어갈 수 없어요/, /쓴 글은 남고/, /방장에게 알림은 가지 않아요/, /승인제는 승인, 비공개는 초대/]
const CANCEL_FACTS = [/신청이 사라져요/, /방장에게 알림은 가지 않아요/, /정원이 차기 전에는 다시 신청할 수 있어요/]

// 호출은 파일 안 등장 순서대로 적는다. tone은 서버 동작(되돌림·연결 자료)에서 정했다.
const SPEC = {
  challenge: {
    file: 'src/views/community/ChallengeView.vue',
    calls: [
      { name: '챌린지 참여 취소', tone: 'destructive', label: '참여 취소', title: /참여를 취소할까요\?', \{ name: c\.title \}/, facts: [/공개한 기록이 모두 지워지고/, /다른 회원에게도 더 보이지 않아요/, /지금까지의 인증이 모두 지워져요/, /되돌릴 수 없어요/, /끝난 챌린지에는 다시 참여할 수 없어요/] },
    ],
  },
  board: {
    file: 'src/views/community/CommunityBoardView.vue',
    calls: [
      { name: '글 삭제', tone: 'destructive', label: '글 삭제', title: /이 글을 삭제할까요\?'/, facts: [/글과 댓글, 좋아요가 모두 지워지고/, /되돌릴 수 없어요/] },
      { name: '글쓴이 차단', tone: 'destructive', label: '차단하기', title: /님을 차단할까요\?', \{ name: author\.name \|\| tr\('이름 없음'\) \}/, facts: [/서로의 글과 댓글이 보이지 않고/, /친구 화면에서 풀 수 있지만/, /끊긴 관계는 돌아오지 않아요/] },
    ],
  },
  feed: {
    file: 'src/views/community/CommunityFeedView.vue',
    calls: [
      { name: '커뮤니티 나가기', tone: 'destructive', label: '커뮤니티 나가기', title: /커뮤니티에서 나갈까요\?', \{ name: c\.title \}/, facts: LEAVE_FACTS },
      { name: '가입 신청 취소', tone: 'default', label: '신청 취소', title: /가입 신청을 취소할까요\?', \{ name: c\.title \}/, facts: CANCEL_FACTS },
    ],
  },
  home: {
    file: 'src/views/community/CommunityHomeView.vue',
    calls: [
      { name: '커뮤니티 나가기', tone: 'destructive', label: '커뮤니티 나가기', title: /커뮤니티에서 나갈까요\?', \{ name: c\.title \}/, facts: LEAVE_FACTS },
      { name: '가입 신청 취소', tone: 'default', label: '신청 취소', title: /가입 신청을 취소할까요\?', \{ name: c\.title \}/, facts: CANCEL_FACTS },
    ],
  },
  join: {
    file: 'src/views/community/JoinRequestView.vue',
    calls: [
      { name: '가입 신청 취소', tone: 'default', label: '신청 취소', title: /가입 신청을 취소할까요\?', \{ name: community\.value\.title \}/, facts: CANCEL_FACTS },
    ],
  },
  members: {
    file: 'src/views/community/MemberManageView.vue',
    calls: [
      { name: '회원 내보내기', tone: 'destructive', label: '내보내기', title: /님을 내보낼까요\?', \{ name: m\.nickname \|\| tr\('이 회원'\) \}/, facts: [/회원 자격이 사라지고/, /상대에게 알림은 가지 않아요/, /쓴 글은 남아요/, /차단되지는 않아서/, /가입 절차를 거쳐 다시 들어올 수 있어요/] },
    ],
  },
}
const callsOf = (src) => [...src.matchAll(CALL)]
const strings = (body) => [...body.matchAll(/tr\('((?:[^'\\]|\\.)*)'/g)].map((m) => m[1].replace(/\\'/g, "'"))
const field = (body, name) => body.match(new RegExp(name + ':([\\s\\S]*?)(?:,\\n\\s*(?:title|description|confirmLabel|tone):|,?$)'))?.[1] ?? ''

test('커뮤니티 6개 화면에 window.confirm이 없고 tbConfirm을 쓴다', () => {
  for (const [key, { file }] of Object.entries(SPEC)) {
    const src = read(file)
    assert.doesNotMatch(src, /window\.confirm\(|[^.\w]confirm\(/, `${key}: confirm() 남음`)
    assert.match(src, /import \{ tbConfirm \} from '[^']*design-system\/components\/tbConfirm\.js'/, `${key}: tbConfirm import 없음`)
  }
})

test('호출 수와 순서가 9곳이다(파일별 1·2·2·2·1·1)', () => {
  let total = 0
  for (const [key, { file, calls }] of Object.entries(SPEC)) {
    assert.equal(callsOf(read(file)).length, calls.length, `${key}: tbConfirm 호출 수`)
    total += calls.length
  }
  assert.equal(total, 9)
})

test('확인 호출은 질문형 제목·설명·행동 이름을 갖고, 부르는 함수는 async다', () => {
  for (const [key, { file, calls }] of Object.entries(SPEC)) {
    const src = read(file)
    assert.equal(callsOf(src).length, calls.length, `${key}: tbConfirm 호출 수(빈 채로 통과하지 않게)`)
    for (const m of callsOf(src)) {
      assert.match(m[1], /title: tr\('[^']*까요\?'/, `${key}: 질문형 제목`)
      assert.match(m[1], /description: (?:c\.openRecords\s*\?\s*)?tr\('/, `${key}: 설명`)
      assert.match(m[1], /confirmLabel: tr\('/, `${key}: 행동 이름`)
      const declaration = src.slice(0, m.index).match(/(?:async )?function \w+\([^)]*\) \{(?![\s\S]*(?:async )?function \w+\([^)]*\) \{)/)
      assert.ok(declaration && declaration[0].startsWith('async '), `${key}: await를 쓰는 함수가 async가 아니다`)
    }
  }
})

test('취소하면 서버를 부르지 않는다: 확인 결과가 거짓이면 바로 return하고, 앞 조건은 그대로다', () => {
  for (const [key, { file, calls }] of Object.entries(SPEC)) {
    const src = read(file)
    assert.equal(callsOf(src).length, calls.length, `${key}: tbConfirm 호출 수(빈 채로 통과하지 않게)`)
    for (const m of callsOf(src)) {
      const before = src.slice(Math.max(0, m.index - 40), m.index)
      assert.match(before, /if \((?:busy\.value \|\| |action === '(?:leave|cancel)' && )?!\(\s*$/, `${key}: 확인 결과를 부정으로 받아 return해야 한다`)
      const after = src.slice(m.index + m[0].length, m.index + m[0].length + 12)
      assert.match(after, /^\)\) return/, `${key}: 취소하면 바로 return해야 한다`)
    }
  }
  assert.match(read(SPEC.members.file), /busy\.value \|\| !\(\s*await tbConfirm/, '회원 내보내기: busy 앞 조건 유지')
  assert.match(read(SPEC.join.file), /busy\.value \|\| !\(\s*await tbConfirm/, '가입 신청 취소: busy 앞 조건 유지')
  const feed = read(SPEC.feed.file)
  assert.match(feed, /action === 'leave' && !\(await tbConfirm/, '피드 나가기: 분기 유지')
  assert.match(feed, /action === 'cancel' && !\(await tbConfirm/, '피드 신청 취소: 분기 유지')
})

test('호출마다 톤·행동 이름·제목·서버 동작에 맞는 사실을 적는다', () => {
  for (const [key, { file, calls }] of Object.entries(SPEC)) {
    const found = callsOf(read(file))
    calls.forEach((spec, i) => {
      const body = found[i]?.[1] ?? ''
      const where = `${key} ${spec.name}`
      assert.ok(body, `${where}: 호출이 없다`)
      if (spec.tone === 'destructive') assert.match(body, /tone: 'destructive'/, `${where}: 파괴적 톤`)
      else assert.doesNotMatch(body, /tone:/, `${where}: 기본 톤은 tone을 생략한다`)
      assert.ok(body.includes(`confirmLabel: tr('${spec.label}')`), `${where}: 행동 이름 ${spec.label}`)
      assert.match(body, new RegExp("title: tr\\('[^']*" + spec.title.source), `${where}: 제목 ${spec.title}`)
      const description = field(body, 'description')
      for (const fact of spec.facts) assert.match(description, fact, `${where}: 설명에 ${fact} 없음`)
    })
  }
})

test('같은 문구를 쓰는 화면은 글자까지 같다(사전 키 하나)', () => {
  const pick = (key, i, name) => field(callsOf(read(SPEC[key].file))[i]?.[1] ?? '', name).replace(/\s+/g, ' ').trim()
  for (const name of ['title', 'description', 'confirmLabel']) {
    assert.ok(pick('feed', 0, name), `feed 나가기 ${name}`)
    assert.equal(pick('home', 0, name), pick('feed', 0, name), `나가기 ${name}`)
    assert.ok(pick('feed', 1, name), `feed 신청 취소 ${name}`)
    assert.equal(pick('home', 1, name), pick('feed', 1, name), `신청 취소 ${name}`)
  }
  const joinCancel = callsOf(read(SPEC.join.file))[0]?.[1] ?? ''
  assert.equal(field(joinCancel, 'description').replace(/\s+/g, ' ').trim(), pick('feed', 1, 'description'), '가입 화면 신청 취소 설명')
})

test('새 확인 문구는 모두 영어 사전에 있다', () => {
  const missing = []
  let checked = 0
  for (const { file } of Object.values(SPEC)) for (const m of callsOf(read(file))) for (const s of strings(m[1])) { checked++; if (!(s in EN)) missing.push(s) }
  assert.ok(checked >= 24, `확인한 문구 수 ${checked}(호출 8곳 × 제목·설명·행동 이름)`)
  assert.deepEqual(missing, [])
})

test('영어 확인 단추 글자가 뜻이 겹치지 않는다', () => {
  assert.equal(EN['커뮤니티 나가기'], 'Leave community')
  assert.equal(EN['글 삭제'], 'Delete post')
})
