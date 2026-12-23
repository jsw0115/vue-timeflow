// 업무일지 API 클라이언트의 요청 경로·메서드·본문·version(설계 8절)을 고정한다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createWorkDaysClient } from '../src/features/work/workDaysClient.mjs'

function recorder() {
  const calls = []
  const client = createWorkDaysClient(async (path, options = {}) => { calls.push([options.method ?? 'GET', path, options.body ? JSON.parse(options.body) : undefined]); return null })
  return { client, calls }
}
const meta = { id: '2026-12-17', createdAt: 't', updatedAt: 't' }

test('조회와 삭제 경로', async () => {
  const { client, calls } = recorder()
  await client.days('2026-12-01', '2026-12-31')
  await client.removeLog('2026-12-17', 3)
  await client.week('2026-12-14')
  await client.template()
  await client.resetTemplate(2)
  await client.rates()
  assert.deepEqual(calls, [
    ['GET', '/api/work/days?from=2026-12-01&to=2026-12-31', undefined],
    ['DELETE', '/api/work/logs/2026-12-17?version=3', undefined],
    ['GET', '/api/work/weeks/2026-12-14', undefined],
    ['GET', '/api/work/report-template', undefined],
    ['DELETE', '/api/work/report-template?version=2', undefined],
    ['GET', '/api/work/rates', undefined],
  ])
})

test('저장은 PUT 본문 version이고, 서버가 거절하는 id·createdAt·updatedAt와 빈 값은 보내지 않는다', async () => {
  const { client, calls } = recorder()
  await client.saveLog('2026-12-17', { ...meta, version: 3, date: '2026-12-01', startTime: '09:00', endTime: '', items: [], shares: [] })
  await client.saveLog('2026-12-18', { startTime: '', items: [] })
  await client.saveWeek('2026-12-14', { ...meta, version: null, items: [] })
  await client.saveTemplate({ ...meta, version: 1, body: 'b', project: 'p', sub: 's', item: 'i', detail: 'd' })
  await client.saveRates({ enabled: true, rates: [] })
  assert.deepEqual(calls, [
    ['PUT', '/api/work/logs/2026-12-17', { items: [], shares: [], date: '2026-12-17', startTime: '09:00', version: 3 }],
    ['PUT', '/api/work/logs/2026-12-18', { items: [], date: '2026-12-18' }],
    ['PUT', '/api/work/weeks/2026-12-14', { items: [], date: '2026-12-14' }],
    ['PUT', '/api/work/report-template', { body: 'b', project: 'p', sub: 's', item: 'i', detail: 'd', version: 1 }],
    ['PUT', '/api/work/rates', { enabled: true, rates: [] }],
  ])
})
