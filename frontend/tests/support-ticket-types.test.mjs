// 1:1 문의 유형(일반 문의·버그 제보·개선 요청)의 모델 함수·요청 본문·영어 사전 항목을 검사한다(DEC-29).
import test from 'node:test'
import assert from 'node:assert/strict'
import { EN } from '../src/features/i18n/dictionary.mjs'
import { TICKET_CATEGORIES, DEFAULT_CATEGORY, categoryLabel, categoryOf, createSupportClient, emptyDraft } from '../src/features/support/tickets.mjs'

const ids = ['GENERAL', 'BUG', 'IMPROVEMENT']

test('유형 목록은 서버 값 세 가지와 화면 이름이고 기본값은 GENERAL이다', () => {
  assert.deepEqual(TICKET_CATEGORIES.map((c) => [c.id, c.label]), [['GENERAL', '일반 문의'], ['BUG', '버그 제보'], ['IMPROVEMENT', '개선 요청']])
  assert.equal(DEFAULT_CATEGORY, 'GENERAL')
  assert.deepEqual(emptyDraft(), { title: '', body: '', category: 'GENERAL', includeInfo: true })
  assert.notEqual(emptyDraft(), emptyDraft())
})

test('categoryOf는 목록에 있는 값만 쓰고 없음·빈 글자·자유 글자·대소문자 다른 값은 GENERAL로 읽는다', () => {
  for (const id of ids) assert.equal(categoryOf({ category: id }), id)
  for (const value of [undefined, null, '', ' ', 'xyz', '결제 문의', 'bug', 'Bug', ' BUG', 'BUG ', 7, {}, ['BUG']]) assert.equal(categoryOf({ category: value }), 'GENERAL', String(value))
  assert.equal(categoryOf({}), 'GENERAL')
  assert.equal(categoryOf(null), 'GENERAL')
  assert.equal(categoryOf(undefined), 'GENERAL')
  assert.equal(categoryLabel({ category: 'BUG' }), '버그 제보')
  assert.equal(categoryLabel({ category: 'IMPROVEMENT' }), '개선 요청')
  assert.equal(categoryLabel({ category: 'legacy free text' }), '일반 문의')
  assert.equal(categoryLabel(undefined), '일반 문의')
})

test('문의 만들기는 category를 보내고, 목록에 없거나 비면 GENERAL로 보낸다', async () => {
  const sent = []
  const client = createSupportClient({ request: async (path, options) => { sent.push({ path, method: options.method, body: JSON.parse(options.body) }); return {} } })
  for (const category of ['BUG', 'IMPROVEMENT', 'GENERAL', undefined, null, '', ' ', 'bug', '결제 문의']) await client.create({ title: ' 제목 ', body: ' 내용 ', category })
  assert.deepEqual(sent.map((s) => s.body.category), ['BUG', 'IMPROVEMENT', 'GENERAL', 'GENERAL', 'GENERAL', 'GENERAL', 'GENERAL', 'GENERAL', 'GENERAL'])
  assert.ok(sent.every((s) => s.path === '/api/support/tickets' && s.method === 'POST' && s.body.title === '제목' && s.body.body === '내용'))
  assert.ok(sent.every((s) => ids.includes(s.body.category)), '서버가 400으로 거절하는 빈 category는 보내지 않는다')
})

test('새 문구는 영어 사전에 있다', () => {
  const words = ['문의 유형', ...TICKET_CATEGORIES.flatMap((c) => [c.label, c.hint, c.placeholder])]
  assert.deepEqual(words.filter((w) => !(w in EN)), [])
})

