// 관리자 문의 목록의 상태·유형 거르기 함수와 화면의 유형 거르기·유형 이름표를 검사한다(DEC-29).
// 화면은 소스에서 잘라 낸 블록(유형 거르기 묶음, 행의 이름표 줄)만 실제로 그린다. 값만 시험이 setup으로 준다.
// 한계: 블록 추출은 시작 문자열부터 첫 닫는 태그까지라 중첩이 생기면 시험을 고쳐야 한다. 라우터·서버 호출은 불러오지 않는다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { TICKET_CATEGORIES, categoryLabel, filterTickets, statusLabel, ticketMetrics } from '../src/features/support/tickets.mjs'

const tk = (id, status, category, createdAt = '2026-12-01T00:00:00Z') => ({ id, status, category, createdAt })
const SAMPLE = [
  tk('a', 'OPEN', 'BUG'), tk('b', 'ANSWERED', 'BUG'), tk('c', 'OPEN', 'GENERAL'),
  tk('d', 'HOLD', 'IMPROVEMENT'), tk('e', undefined, undefined), tk('f', 'OPEN', '자유 글자'), tk('g', 'IN_PROGRESS', 'bug'),
]
const ids = (list) => list.map((ticket) => ticket.id)

test('filterTickets: 둘 다 ALL이면 전부, 인자가 없어도 전부 돌려준다', () => {
  assert.deepEqual(ids(filterTickets(SAMPLE, { status: 'ALL', category: 'ALL' })), ids(SAMPLE))
  assert.deepEqual(ids(filterTickets(SAMPLE)), ids(SAMPLE))
  assert.deepEqual(ids(filterTickets(SAMPLE, {})), ids(SAMPLE))
})

test('filterTickets: 상태만·유형만·둘을 함께(AND) 거른다', () => {
  assert.deepEqual(ids(filterTickets(SAMPLE, { status: 'OPEN' })), ['a', 'c', 'e', 'f'])
  assert.deepEqual(ids(filterTickets(SAMPLE, { category: 'BUG' })), ['a', 'b'])
  assert.deepEqual(ids(filterTickets(SAMPLE, { status: 'OPEN', category: 'BUG' })), ['a'])
  assert.deepEqual(ids(filterTickets(SAMPLE, { status: 'ANSWERED', category: 'IMPROVEMENT' })), [])
})

test('filterTickets: 유형이 없거나 목록 밖(자유 글자·소문자)인 옛 문의는 일반 문의로 센다', () => {
  assert.deepEqual(ids(filterTickets(SAMPLE, { category: 'GENERAL' })), ['c', 'e', 'f', 'g'])
  assert.deepEqual(ids(filterTickets(SAMPLE, { status: 'OPEN', category: 'GENERAL' })), ['c', 'e', 'f'])
  // 유형 세 값을 합치면 전체와 같다(빠지는 문의가 없다)
  const sum = TICKET_CATEGORIES.flatMap((category) => filterTickets(SAMPLE, { category: category.id }))
  assert.equal(sum.length, SAMPLE.length)
})

test('filterTickets: 입력을 바꾸지 않고 원래 순서를 지킨다', () => {
  const copy = structuredClone(SAMPLE)
  const out = filterTickets(SAMPLE, { category: 'BUG' })
  assert.deepEqual(SAMPLE, copy)
  assert.notEqual(out, SAMPLE)
  assert.deepEqual(ids(filterTickets(SAMPLE, { category: 'ALL' })), ids(SAMPLE))
  assert.notEqual(filterTickets(SAMPLE), SAMPLE)
})

test('ticketMetrics는 거르기와 무관하게 전체 문의를 센다(거른 목록이 아니라 전체를 넘긴다)', () => {
  assert.equal(ticketMetrics(SAMPLE).total, SAMPLE.length)
  assert.equal(ticketMetrics(filterTickets(SAMPLE, { category: 'BUG' })).total, 2)
})

// ---- 화면 ----
const VIEW = readFileSync(new URL('../src/views/admin/AdminCsView.vue', import.meta.url), 'utf8')
const tr = (text) => text
const cut = (startRe, endTag) => {
  const from = VIEW.search(startRe)
  assert.ok(from >= 0, `AdminCsView에서 ${startRe} 블록을 못 찾음`)
  return VIEW.slice(from, VIEW.indexOf(endTag, from) + endTag.length)
}
const render = (template, setup) => renderToString(createSSRApp({ template: `<div class="wrap">${template}</div>`, setup: () => ({ tr, ...setup }) }))
const CATEGORY_FILTERS = [{ id: 'ALL', label: '전체' }, ...TICKET_CATEGORIES]

test('유형 거르기: role=group+aria-label, aria-pressed가 .selected와 함께 바뀐다', async () => {
  const block = cut(/<div class="filter" role="group" :aria-label="tr\('유형 거르기'\)"/, '</div>')
  for (const [i, selected] of CATEGORY_FILTERS.entries()) {
    const html = await render(block, { CATEGORY_FILTERS, categoryFilter: selected.id })
    assert.match(html, /<div class="filter" role="group" aria-label="유형 거르기"/)
    const buttons = [...html.matchAll(/<button([^>]*)>([\s\S]*?)<\/button>/g)].map(([, attrs, text]) => ({
      text: text.trim(), type: attrs.match(/type="([^"]*)"/)?.[1], pressed: attrs.match(/aria-pressed="([^"]*)"/)?.[1], selected: /class="[^"]*\bselected\b/.test(attrs),
    }))
    assert.deepEqual(buttons.map((b) => b.text), ['전체', '일반 문의', '버그 제보', '개선 요청'])
    buttons.forEach((b, j) => {
      assert.equal(b.type, 'button')
      assert.equal(b.pressed, j === i ? 'true' : 'false', `${selected.id}: ${b.text} aria-pressed`)
      assert.equal(b.selected, j === i, `${selected.id}: ${b.text} .selected`)
    })
  }
})

test('상태 거르기는 그대로 있고 유형 거르기가 따로 하나 더 있다', () => {
  assert.equal([...VIEW.matchAll(/<div class="filter" role="group" :aria-label="tr\('([^']+)'\)"/g)].map((m) => m[1]).join('|'), '처리 상태 거르기|유형 거르기|답변 템플릿')
})

test('행의 유형 이름표는 categoryLabel을 쓰고 윤곽선 모양과 글자로 상태 이름표와 구분된다', async () => {
  const block = cut(/<span class="cs-actions">/, '</button></span>')
  for (const ticket of [tk('a', 'OPEN', 'BUG'), tk('b', 'ANSWERED', 'IMPROVEMENT'), tk('c', undefined, '자유 글자'), tk('d', 'HOLD', undefined)]) {
    const html = await render(block, { ticket, who: () => '홍', categoryLabel, statusLabel, openReply: () => {} })
    const tags = [...html.matchAll(/<span class="tag([^"]*)">([^<]*)<\/span>/g)].map((m) => ({ cls: m[1].trim(), text: m[2] }))
    assert.deepEqual(tags.map((t) => t.text), [categoryLabel(ticket), statusLabel(ticket)])
    assert.equal(tags[0].cls, 'tag-type')
    assert.equal(tags[1].cls, '')
  }
  assert.match(VIEW, /\.tag-type \{[^}]*background: transparent;[^}]*border: 1px solid var\(--color-control-border\)/)
})

test('빈 목록 문구는 상태와 유형 조합을 모두 아우른다', () => {
  assert.match(VIEW, /이 조건의 문의가 없어요\. 다른 상태나 유형을 골라 보세요\./)
})
