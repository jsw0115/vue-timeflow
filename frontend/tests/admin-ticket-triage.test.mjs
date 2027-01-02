// 관리자 문의 화면의 유형별 수치, 단계·심각도·묶기·처리 번호, 일괄 적용과 내 문의의 단계 이름을 검사한다(관리자 운영 설계 5-5).
import test, { after, afterEach, before, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { SEVERITIES, createSupportAdminClient, mainOptions, ticketChanges, typeMetrics, weekStart } from '../src/features/admin/ticketAdmin.mjs'
import { TICKET_STAGES, stageLabel } from '../src/features/support/tickets.mjs'
import { EN } from '../src/features/i18n/dictionary.mjs'
import { h } from 'vue'
import { drawn, load, startSsr, stopSsr } from './helpers/ssr.mjs'

const NOW = Date.parse('2027-01-06T12:00:00Z') // 수요일
const tk = (id, more) => ({ id, ownerId: 'u1', version: 1, title: id, body: '본문', category: 'BUG', createdAt: '2027-01-05T00:00:00Z', updatedAt: '2027-01-05T00:00:00Z', stage: '', severity: '', duplicateOf: '', ref: '', duplicateCount: 0, ...more })

test('이번 주는 서울의 월요일 0시부터다', () => {
  const monday = Date.parse('2027-01-03T15:00:00Z')
  assert.equal(weekStart(NOW), monday)
  assert.equal(weekStart(monday), monday)
  assert.equal(weekStart(monday - 1), monday - 7 * 86400000)
})

test('유형마다 미처리, 48시간 초과, 이번 주 접수와 처리를 센다', () => {
  const rows = typeMetrics([
    tk('a', { createdAt: '2027-01-03T14:59:59Z' }), tk('b', { createdAt: '2027-01-03T15:00:00Z', status: 'HOLD' }), tk('c', { createdAt: '2027-01-06T00:00:00Z' }),
    tk('d', { status: 'ANSWERED', createdAt: '2026-12-01T00:00:00Z', answeredAt: '2027-01-03T15:00:00Z' }),
    tk('e', { status: 'ANSWERED', createdAt: '2026-12-01T00:00:00Z', answeredAt: '2027-01-03T14:59:59Z', updatedAt: '2027-01-06T00:00:00Z' }),
    // 답한 시각이 없는 옛 문의는 마지막으로 바뀐 때로 센다
    tk('f', { category: undefined, status: 'ANSWERED', createdAt: '2026-12-01T00:00:00Z', updatedAt: '2027-01-04T00:00:00Z' }),
    tk('g', { category: '불편', createdAt: '2026-12-01T00:00:00Z' }),
  ], NOW)
  assert.deepEqual(rows, [
    { id: 'GENERAL', label: '일반 문의', open: 1, overdue: 1, received: 0, handled: 1 },
    { id: 'BUG', label: '버그 제보', open: 3, overdue: 2, received: 2, handled: 1 },
    { id: 'IMPROVEMENT', label: '개선 요청', open: 0, overdue: 0, received: 0, handled: 0 },
  ])
})

test('단계 이름은 유형에 맞는 것만 보인다', () => {
  assert.deepEqual(TICKET_STAGES.BUG.map((stage) => stage.label), ['재현 확인', '수정 중', '배포 완료'])
  assert.deepEqual(TICKET_STAGES.IMPROVEMENT.map((stage) => stage.label), ['검토 중', '계획됨', '반영함'])
  assert.equal(stageLabel(tk('a', { stage: 'FIXING' })), '수정 중')
  for (const ticket of [tk('a'), tk('a', { stage: 'PLANNED' }), tk('a', { stage: 'FIXING', category: 'GENERAL' }), {}]) assert.equal(stageLabel(ticket), '')
})

test('바뀐 칸만 보내고 대표로는 같은 유형의 묶이지 않은 문의만 고른다', async () => {
  const ticket = tk('a', { stage: 'FIXING', ref: 'BUG-1' })
  assert.deepEqual(ticketChanges(ticket, { stage: 'FIXING', severity: 'ERROR', duplicateOf: '', ref: '' }), { severity: 'ERROR', ref: '' })
  assert.deepEqual(mainOptions(ticket, [ticket, tk('b'), tk('c', { duplicateOf: 'b' }), tk('d', { category: 'IMPROVEMENT' })]).map((each) => each.id), ['b'])
  const sent = []
  const client = createSupportAdminClient({ request: async (path, options) => sent.push(JSON.parse(options.body)) })
  await client.reply(ticket, { reply: '답', status: 'ANSWERED', severity: 'ERROR', applyToDuplicates: true })
  assert.deepEqual(sent, [{ userId: 'u1', version: 1, reply: '답', status: 'ANSWERED', severity: 'ERROR', applyToDuplicates: true }])
})

test('새 문구에 영어가 있고, 심각도는 사용자 화면이 읽는 파일에 없다', () => {
  const read = (path) => readFileSync(new URL('../src/' + path, import.meta.url), 'utf8')
  const words = [...read('views/admin/AdminCsView.vue').matchAll(/tr\('([^']+)'/g)].map((found) => found[1])
  const labels = [...SEVERITIES, ...Object.values(TICKET_STAGES).flat()].map((each) => each.label)
  assert.deepEqual([...words, ...labels].filter((word) => !(word in EN)), [])
  assert.doesNotMatch(read('features/support/tickets.mjs') + read('views/settings/SettingsSupportView.vue'), /severity|duplicateOf|심각도/)
})

// ---- 화면 ----
const original = globalThis.fetch
let tickets, sent, screens, answer
const reply = (status, data) => new Response(JSON.stringify(status < 400 ? { success: true, data } : { success: false, message: data }), { status, headers: { 'Content-Type': 'application/json' } })
const flush = async () => { for (let i = 0; i < 5; i += 1) await new Promise((resolve) => setTimeout(resolve, 0)) }
before(async () => {
  await startSsr()
  globalThis.fetch = async (url, options = {}) => {
    const { pathname } = new URL(String(url), 'http://test')
    if (pathname === '/api/admin/users') return reply(200, { items: [{ id: 'u1', nickname: '지수' }], total: 1 })
    if (options.method === 'PUT') { sent.push({ path: pathname, ...JSON.parse(options.body) }); return answer?.() ?? reply(200, tickets.find((each) => pathname.endsWith(each.id))) }
    return reply(200, tickets)
  }
})
after(async () => { globalThis.fetch = original; await stopSsr() })
beforeEach(async () => {
  sent = []; screens = []; answer = null
  globalThis.document = { body: {}, activeElement: null, querySelectorAll: () => [], querySelector: () => null, getElementById: () => null, documentElement: {} }
  globalThis.Document = globalThis.ShadowRoot = class {}
  Object.assign((await load('features/auth/session.js')).session, { accessToken: 't', userId: 'admin' })
})
afterEach(async () => {
  for (const app of screens.splice(0)) app.unmount()
  Object.assign((await load('features/auth/session.js')).session, { accessToken: undefined, userId: undefined })
})
const STUBS = {
  TbButton: { props: ['variant', 'loading', 'disabled'], emits: ['click'], setup: (p, { slots, emit }) => () => h('button', { disabled: !!p.disabled, onClick: () => p.disabled || p.loading || emit('click') }, slots.default?.()) },
  TbModal: { props: ['title', 'dirty'], emits: ['close'], setup: (p, { slots }) => () => h('dialog', { dirty: p.dirty }, [h('h2', p.title), slots.default?.(), slots.footer?.()]) },
}
async function open(rows) {
  tickets = rows
  const screen = await drawn('views/admin/AdminCsView.vue', {}, STUBS)
  screens.push(screen.app)
  await flush()
  return Object.assign(screen, { vm: screen.app._instance.setupState })
}

test('목록은 유형별 수치와 묶음·중복 이름표를 보인다', async () => {
  const screen = await open([tk('대표', { duplicateCount: 2 }), tk('묶인 것', { duplicateOf: '대표' })])
  assert.match(screen.text(), /일반 문의미처리0.*버그 제보미처리2.*개선 요청미처리0/)
  assert.match(screen.text(), /묶음 2건/)
  assert.match(screen.text(), /중복/)
})

test('창은 유형에 맞는 칸만 보이고, 바뀐 것만 보낸 뒤 묶기가 바뀌면 목록을 다시 읽는다', async () => {
  const bug = tk('버그'), main = tk('대표'), idea = tk('개선', { category: 'IMPROVEMENT' }), plain = tk('일반', { category: 'GENERAL' })
  const { vm, text } = await open([bug, main, idea, plain])
  vm.openReply(plain); await flush()
  assert.doesNotMatch(text(), /심각도|같은 건의 대표|재현 확인/)
  vm.openReply(idea); await flush()
  assert.match(text(), /검토 중계획됨반영함/)
  assert.doesNotMatch(text(), /심각도/)
  vm.openReply(bug); await flush()
  assert.match(text(), /재현 확인수정 중배포 완료[\s\S]*심각도[\s\S]*서비스 중단기능 오류불편문구[\s\S]*같은 건의 대표/)
  assert.doesNotMatch(text(), /묶인 문의/)
  Object.assign(vm.replying, { status: 'IN_PROGRESS', stage: 'REPRODUCED', ref: 'bug-3' })
  await flush()
  assert.match(text(), /BUG-12처럼/)
  await vm.save()
  assert.deepEqual(sent, [], '처리 번호의 모양이 다르면 보내지 않는다')
  Object.assign(vm.replying, { ref: 'BUG-3', duplicateOf: '대표' })
  tickets = [tk('버그', { version: 2, duplicateOf: '대표', stage: 'REPRODUCED' }), tk('대표', { duplicateCount: 1 })]
  await vm.save(); await flush()
  assert.deepEqual(sent, [{ path: '/api/admin/tickets/' + encodeURIComponent('버그'), userId: 'u1', version: 1, reply: '', status: 'IN_PROGRESS', stage: 'REPRODUCED', duplicateOf: '대표', ref: 'BUG-3' }])
  assert.match(text(), /묶음 1건/)
})

test('대표는 경고를 읽고 묶인 문의에 함께 적용하며, 거절된 내용은 그대로 둔다', async () => {
  const { vm, text } = await open([tk('대표', { duplicateCount: 3 })])
  vm.openReply(tickets[0]); await flush()
  assert.match(text(), /묶인 문의 3건에도 같은 상태·단계·답변 적용[\s\S]*답변이 묶인 모두에게 가요\. 개인 내용은 적지 마세요\. 이미 답변 완료인 문의는 단계만 바뀌어요\. 답변을 비워 두면 묶인 문의의 답변은 그대로예요\./)
  assert.doesNotMatch(text(), /같은 건의 대표/)
  Object.assign(vm.replying, { reply: '고쳤어요', stage: 'RELEASED', all: true })
  answer = () => reply(409, '충돌')
  await vm.save(); await flush()
  assert.deepEqual([vm.replying.reply, vm.replying.all], ['고쳤어요', true])
  answer = null
  await vm.save(); await flush()
  assert.deepEqual(sent.at(-1).applyToDuplicates, true)
  assert.equal(vm.replying, null)
})
