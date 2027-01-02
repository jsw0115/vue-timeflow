// 관리자 화면 4개의 window.confirm()을 tbConfirm()으로 바꾼 결과와, 확인 함수가 Promise를 돌려줘도 삭제가 취소되는지(첨부 삭제 헬퍼)를 검사한다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { EN } from '../src/features/i18n/dictionary.mjs'
import { translate } from '../src/features/i18n/translate.mjs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const tr = (ko, vars) => translate(ko, 'ko', vars)

test('첨부 삭제 헬퍼: 확인 함수가 Promise(false)를 돌려주면 지우지 않고, Promise(true)면 지운다', async () => {
  const { createAttachmentActions } = await import('../src/features/career/portfolioAttachmentActions.mjs')
  const calls = []
  const rows = [{ id: 'a', itemId: 'i1', name: 'a.pdf', shared: false }]
  const store = { totalBytes: () => 0, upload: async () => null, setShared: async () => null, remove: async (id) => { calls.push(id) } }
  const actions = createAttachmentActions({ store, client: { download: async () => null }, tr, itemId: () => 'i1', rows: () => rows, save: () => {} })
  assert.equal(await actions.remove(rows[0], async () => false), false)
  assert.deepEqual(calls, [], '취소했는데 지워졌다')
  assert.equal(await actions.remove(rows[0], async () => true), true)
  assert.deepEqual(calls, ['a'])
})

const VIEWS = {
  users: 'src/views/admin/AdminUsersView.vue',
  notices: 'src/views/admin/AdminNoticesView.vue',
  moderation: 'src/views/admin/AdminModerationView.vue',
  content: 'src/views/admin/AdminContentView.vue',
}
const CALL = /await tbConfirm\(\{([\s\S]*?)\n\s*\}\)/g

test('관리자 4개 화면에 window.confirm이 없고 tbConfirm을 쓴다', () => {
  for (const [name, file] of Object.entries(VIEWS)) {
    const src = read(file)
    assert.doesNotMatch(src, /window\.confirm\(/, `${name}: window.confirm 남음`)
    assert.match(src, /import \{ tbConfirm \} from '[^']*design-system\/components\/tbConfirm\.js'/, `${name}: tbConfirm import 없음`)
  }
})

test('확인 호출은 질문형 제목·사라지는 것과 되돌림 설명·행동 이름을 갖고, 부르는 함수는 async다', () => {
  const expected = { users: 2, notices: 1, moderation: 1, content: 1 }
  for (const [name, file] of Object.entries(VIEWS)) {
    const src = read(file)
    const calls = [...src.matchAll(CALL)]
    assert.equal(calls.length, expected[name], `${name}: tbConfirm 호출 수`)
    for (const m of calls) {
      assert.match(m[1], /title: tr\('[^']*(?:할까요|바꿀까요)\?/, `${name}: 질문형 제목`)
      assert.match(m[1], /description: tr\('/, `${name}: 설명(무엇이 사라지고 되돌릴 수 있는지)`)
      assert.match(m[1], /confirmLabel: tr\('/, `${name}: 행동 이름`)
      const declaration = src.slice(0, m.index).match(/(?:async )?function \w+\([^)]*\) \{(?![\s\S]*(?:async )?function \w+\([^)]*\) \{)/)
      assert.ok(declaration && declaration[0].startsWith('async '), `${name}: await를 쓰는 함수가 async가 아니다`)
    }
  }
})

test('되돌릴 수 없는 삭제 3곳(공지·콘텐츠·신고된 글)은 파괴적 톤이고 그렇다고 말한다', () => {
  for (const key of ['notices', 'content', 'moderation']) {
    const body = [...read(VIEWS[key]).matchAll(CALL)][0][1]
    assert.match(body, /tone: 'destructive'/, key)
    assert.match(body, /되돌릴 수 없어요/, key)
  }
  // 정지는 선배 자격을 없애므로 바꿀 상태가 정지일 때만 파괴적이다
  assert.match(read(VIEWS.users), /tone: next === 'SUSPENDED' \? 'destructive' : 'default'/)
})

test('계정 정지 확인 창은 선배 자격이 사라지고 돌아오지 않는다고 알리고, 활성화에는 붙이지 않는다', () => {
  const src = read(VIEWS.users)
  const lost = '선배 자격과 대기 신청은 사라지고 다시 활성으로 바꿔도 돌아오지 않아요.'
  assert.ok(src.includes(`+ (next === 'SUSPENDED' ? ' ' + tr('${lost}') : ''),`), '정지일 때만 덧붙인다')
  assert.equal(src.split(lost).length, 2, '활성화 확인 창(ask)에는 없다')
  assert.ok(lost in EN)
})

test('새 확인 문구는 영어 사전에 있다', () => {
  const keys = [
    '{name}님을 {state} 상태로 바꿀까요?',
    '그 계정은 모든 기기에서 다시 로그인해야 해요. 상태는 언제든 다시 바꿀 수 있어요.',
    '상태 바꾸기',
    '그 계정은 모든 기기에서 다시 로그인해야 해요.',
    '신고된 글을 삭제할까요?',
    '글 내용이 사라지고 되돌릴 수 없어요.',
    '글 삭제',
    '‘{name}’ 공지를 삭제할까요?',
    '공지가 목록과 사용자 화면에서 사라지고 되돌릴 수 없어요. 숨기기만 하려면 게시를 꺼 두세요.',
    '공지 삭제',
    '‘{name}’ 콘텐츠를 삭제할까요?',
    '콘텐츠가 목록과 사용자 화면에서 사라지고 되돌릴 수 없어요.',
    '콘텐츠 삭제',
  ]
  assert.deepEqual(keys.filter((k) => !(k in EN)), [])
})

test('시각이 든 72시간 거절은 시각을 떼어 틀에 넣고, 다른 문구는 그대로 옮긴다', async () => {
  const { adminErrorLine } = await import('../src/features/admin/adminClient.mjs')
  const refusal = '2단계 인증 초기화나 임시 비밀번호 발급 뒤 72시간이 지나야 해요. 12월 31일 00:05부터 할 수 있어요.'
  const en = (ko, vars) => translate(ko, 'en', vars)
  assert.equal(adminErrorLine(refusal, tr, 'ko'), refusal)
  assert.equal(adminErrorLine(refusal, en, 'en'), 'Wait 72 hours after a two-step reset or temporary password. Available from December 31 at 12:05 AM.')
  assert.equal(adminErrorLine('비밀번호가 맞지 않아요.', en, 'en'), EN['비밀번호가 맞지 않아요.'])
})
