// 모니터링 값 표시 변환과, 서버가 모으지 않는 지표를 화면에 만들지 않는지 검사한다(PR-10 UF-117 7-6).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { heapPercent, mib, requestFigures, uptimeLabel } from '../src/features/admin/monitoring.mjs'

test('가동 시간·메모리·사용률을 사람이 읽는 값으로 바꾼다', () => {
  assert.equal(uptimeLabel(59_999), '0분')
  assert.equal(uptimeLabel(3 * 86_400_000 + 4 * 3_600_000 + 5 * 60_000), '3일 4시간 5분')
  assert.equal(uptimeLabel(86_400_000), '1일 0시간 0분')
  assert.equal(uptimeLabel(-1), '—')
  assert.equal(mib(1_572_864), '1.5')
  assert.equal(heapPercent(256, 1024), 25)
  assert.equal(heapPercent(1, -1), null)
})

test('요청 수치를 사람이 읽는 값으로 바꾼다', () => {
  assert.deepEqual(requestFigures({ count: 12, serverErrors: 2, unavailable: 1, averageMs: 35, maxMs: 210 }), { count: '12', serverErrors: '2', unavailable: '1', average: '35', max: '210' })
  assert.deepEqual(requestFigures({ count: 1234567, serverErrors: 1000, unavailable: 999, averageMs: 1500, maxMs: 30000 }), { count: '1,234,567', serverErrors: '1,000', unavailable: '999', average: '1,500', max: '30,000' })
  // 요청이 없으면 응답 시간은 0이 아니라 없는 값이다
  assert.deepEqual(requestFigures({ count: 0, serverErrors: 0, unavailable: 0, averageMs: 0, maxMs: 0 }), { count: '0', serverErrors: '0', unavailable: '0', average: '—', max: '—' })
  // requests를 주지 않는 예전 서버
  const none = { count: '—', serverErrors: '—', unavailable: '—', average: '—', max: '—' }
  assert.deepEqual(requestFigures(undefined), none)
  assert.deepEqual(requestFigures({ count: '3', averageMs: null }), none)
})

test('모니터링 화면은 서버 값만 쓰고 시연 지표·알림 규칙을 만들지 않는다', () => {
  const view = readFileSync(new URL('../src/views/admin/AdminMonitoringView.vue', import.meta.url), 'utf8')
  assert.match(view, /loadMonitoring/)
  assert.doesNotMatch(view, /store\/adminOps/)
  assert.doesNotMatch(view, /role="switch"/)
  assert.match(view, /장애 기록과 알림 규칙은 이 화면에 없어요/)
  assert.match(view, /requestFigures/)
  const unavailable = '그중 503 응답 {n}건. 아직 연결하지 않은 기능의 응답도 들어 있어요'
  assert.ok(view.includes(`tr('${unavailable}'`), unavailable)
  assert.ok(readFileSync(new URL('../src/features/i18n/dictionary.mjs', import.meta.url), 'utf8').includes(`"${unavailable}":`), unavailable)
  assert.doesNotMatch(view, /--c-signal|--c-danger/)
  assert.match(readFileSync(new URL('../src/AdminApp.vue', import.meta.url), 'utf8'), /'\/admin\/logs'/)
})
