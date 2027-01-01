// IMP-109 ⑥~⑨: 저장하지 않는 버튼, 계정 기준 기본 달, 자동화 문구·기본값, 확인 창 뒤 계정 전환.
import test, { after, before, mock } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { drawn, load, mount, startSsr, stopSsr } from './helpers/ssr.mjs'
import { translate } from '../src/features/i18n/translate.mjs'

const read = (file) => readFileSync(new URL('../src/' + file, import.meta.url), 'utf8')
const originalFetch = globalThis.fetch
const flush = () => new Promise((resolve) => setTimeout(resolve, 0))
let session, boundary, confirmState, sent = []

before(async () => {
  await startSsr()
  ;({ session } = await load('features/auth/session.js'))
  ;({ dayBoundary: boundary } = await load('features/records/dayBoundary.mjs'))
  ;({ confirmState } = await load('design-system/components/tbConfirm.js'))
  globalThis.fetch = async (url, options = {}) => {
    sent.push((options.method ?? 'GET') + ' ' + new URL(url, 'http://x').pathname)
    return new Response(JSON.stringify({ success: true, data: { items: [], total: 0 }, message: '' }))
  }
})
after(async () => { globalThis.fetch = originalFetch; await stopSsr() })

test('⑥ 다이어리 작성에 저장하지 않는 하이라이트 버튼이 없다', () => {
  assert.doesNotMatch(read('views/diary/DiaryEntryView.vue'), /하이라이트|highlight/)
})

test('⑦ 다이어리 목록의 기본 달은 계정 시간대·하루 시작 시각을 따르고, 고른 달은 바꾸지 않는다', async () => {
  mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-01T02:00:00+09:00') })
  try {
    const { vm } = await mount('views/diary/DiaryListView.vue', {}, '/diary')
    // 계정 정보가 화면보다 늦게 온다
    Object.assign(boundary.state, { status: 'ready', startHour: 4, timeZone: 'Asia/Seoul' })
    assert.equal(vm.month, '2026-11')
    vm.month = '2026-09'
    assert.equal(vm.month, '2026-09')
    const { vm: linked } = await mount('views/diary/DiaryListView.vue', {}, '/diary?month=2026-05')
    assert.equal(linked.month, '2026-05')
  } finally {
    mock.timers.reset()
    Object.assign(boundary.state, { status: 'idle', profile: null, startHour: 0, timeZone: '' })
  }
})

test('⑧ 주간 리포트 자동화는 메일을 보내지 않는다고 말하고 기본이 꺼짐이다', async () => {
  const { AUTOMATION_CATALOG, isAutomationOn } = await load('store/automations.js')
  const weekly = AUTOMATION_CATALOG.find((item) => item.id === 'weekly-report')
  assert.equal(isAutomationOn('weekly-report'), false)
  assert.equal(weekly.hidden, true)
  assert.doesNotMatch(weekly.desc, /보내드려요/)
  assert.match(weekly.desc, /메일은 가지 않아요/)
  for (const text of [weekly.title, weekly.desc]) assert.notEqual(translate(text, 'en'), text, '영어 사전: ' + text)
})

test('⑨ 확인 창이 떠 있는 동안 계정이 바뀌면 메모를 지우지 않는다', async () => {
  session.accessToken = 't'; session.userId = 'imp109-a'
  const { vm } = await mount('views/memo/MemoInboxView.vue', {}, '/memos')
  vm.openEdit({ id: 'm1', version: 1, title: '메모', body: '' })
  sent = []
  const job = vm.removeMemo()
  await flush()
  session.userId = 'imp109-b'
  confirmState.resolve?.(true)
  await job
  assert.deepEqual(sent.filter((line) => line.startsWith('DELETE')), [])
  session.userId = ''; session.accessToken = ''
})
