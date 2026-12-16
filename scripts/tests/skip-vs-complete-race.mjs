// 알림 "오늘 건너뛰기"와 루틴 "오늘 완료"를 실제 MySQL 개발 서버에 동시에 보내, 같은 날이 완료와 쉬는 날로 함께 남는 틈이 없는지 확인한다(PR-09 후속 2, DEC-80).
// 사용: TOKEN=<액세스 토큰> node scripts/tests/skip-vs-complete-race.mjs --base=http://127.0.0.1:8080 [--rounds=20] [--routine=<루틴 ID> --alert=<알림 ID>] [--keep] [--allow-remote]
// 토큰은 환경변수 TOKEN으로 주는 것을 권한다(--token=<토큰>도 되지만 프로세스 목록·셸 기록에 그대로 보인다). BASE_URL·ROUNDS·ROUTINE_ID·ALERT_ID·KEEP도 환경변수로 줄 수 있다(인자가 우선). 새 의존성 없이 Node 내장 fetch만 쓴다.
// 종료 코드: 0 모든 라운드를 판단했고 틈 없음, 1 틈 발견(판단 불가 라운드가 섞여도 1), 2 틈은 없지만 판단 불가 라운드가 있거나 준비 실패·예상 밖 오류.
//   판단 불가: 완료 요청이 2xx가 아니었던 라운드(예: 서버가 그 날짜를 회차가 아니라고 400으로 거부. 완료 날짜는 알림의 날짜를 쓰고 서버가 사용자 시간대·하루 시작 시각으로 판정하므로 서울이 아닌 계정도 쓸 수 있다, PR-09 후속 3). 이 라운드는 통과로 세지 않는다.
// 안전: --base가 localhost·127.0.0.1·[::1]이 아니면 --allow-remote 없이는 네트워크 호출 전에 거부한다(실제 계정에 시험 루틴을 만들고 지우므로).
//
// 알림은 API로 되돌릴 수 없다(건너뜀 처리한 알림을 다시 열거나 같은 ID를 새로 만드는 API가 없고, 서버는 5분에 한 번만 알림을 계산한다).
// 그래서 라운드마다 새 루틴을 만들고, 알림 계산(due-refresh) 한 번으로 모든 루틴의 알림이 함께 만들어지게 한 뒤 루틴 하나당 한 라운드만 겨룬다.
// --routine·--alert를 주면 그 한 쌍으로 한 라운드만 한다. 주의: 이 모드는 정리를 하지 않으므로 그 루틴에 오늘의 쉬는 날이나 완료가 영구히 남는다(이미 건너뛴 알림이면 skip은 409라 겨루지 않는다).

const args = Object.fromEntries(process.argv.slice(2).filter((a) => a.startsWith('--')).map((a) => { const [k, ...v] = a.slice(2).split('='); return [k, v.length ? v.join('=') : 'true'] }))
const env = process.env
const BASE = String(args.base ?? env.BASE_URL ?? '').replace(/\/+$/, '')
const TOKEN = args.token ?? env.TOKEN
const ROUNDS = Number(args.rounds ?? env.ROUNDS ?? 20)
const PAIR = args.routine ?? env.ROUTINE_ID ? { routineId: args.routine ?? env.ROUTINE_ID, alertId: args.alert ?? env.ALERT_ID } : null
const KEEP = (args.keep ?? env.KEEP) === 'true' || env.KEEP === '1'
const REFRESH_WAIT_MS = 6 * 60 * 1000 // 서버의 알림 계산 간격(5분)을 넘겨 기다린다

if (!BASE || !TOKEN || (PAIR && !PAIR.alertId) || !(ROUNDS > 0)) { console.error('필요한 값: --base(API 주소), 환경변수 TOKEN(또는 --token), 선택 --rounds, --routine과 --alert(함께)'); process.exit(2) }
let host = ''
try { host = new URL(BASE).hostname } catch { console.error(`--base 주소를 읽을 수 없어요: ${BASE}`); process.exit(2) }
if (!['localhost', '127.0.0.1', '[::1]', '::1'].includes(host) && (args['allow-remote'] ?? env.ALLOW_REMOTE) !== 'true') { console.error(`${host}은(는) 로컬 주소가 아니에요. 실제 서버에 시험 루틴을 만들고 지우므로 --allow-remote를 줘야 해요.`); process.exit(2) }

/** 서버 응답은 { success, data, message } 봉투다. 상태 코드와 함께 돌려주고 던지지 않는다. */
async function call(method, path, body) {
  const response = await fetch(`${BASE}${path}`, { method, headers: { Authorization: `Bearer ${TOKEN}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined })
  const json = await response.json().catch(() => null)
  return { status: response.status, data: json?.data ?? null, message: json?.message ?? '' }
}
const must = async (method, path, body) => { const r = await call(method, path, body); if (r.status >= 300) throw new Error(`${method} ${path} -> ${r.status} ${r.message}`); return r.data }
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const skipDays = (routine) => new Set((routine?.recurrence?.exceptions ?? []).filter((e) => e.action === 'skip').map((e) => e.date))

async function notifications() {
  const rows = []
  for (let page = 0; ; page++) {
    const result = await must('GET', `/api/notifications?page=${page}&size=100`)
    rows.push(...(result?.items ?? []))
    if (!result?.items?.length || rows.length >= (result?.total ?? 0)) return rows
  }
}

async function prepare(created) {
  if (PAIR) {
    const alert = (await notifications()).find((n) => n.id === PAIR.alertId)
    if (!alert?.action?.date) throw new Error('알림을 찾지 못했거나 루틴 알림이 아니에요.')
    return [{ routineId: PAIR.routineId, alertId: alert.id, day: alert.action.date, created: false }]
  }
  const start = new Date(Date.now() - 3 * 86400000).toISOString().slice(0, 10) // 시간대와 상관없이 이미 시작한 루틴
  const stamp = `경합시험 ${Date.now()}`
  const routines = []
  for (let i = 0; i < ROUNDS; i++) {
    // 시각 00:00·reminderMinutes 0이면 오늘 시작부터 알림 구간이 열려 있다
    const routine = await must('POST', '/api/routine-records', { title: `${stamp} #${i + 1}`, startDate: start, time: '00:00', duration: 10, days: [0, 1, 2, 3, 4, 5, 6], goal: { count: 1, unit: '회' }, notify: true, reminderMinutes: 0 })
    routines.push(routine.id); created.push({ routineId: routine.id })
  }
  const found = new Map()
  const deadline = Date.now() + REFRESH_WAIT_MS
  for (;;) {
    await call('POST', '/api/notifications/due-refresh')
    for (const n of await notifications()) { const m = /^routine:(.+):(\d{4}-\d{2}-\d{2})$/.exec(n.id); if (m && routines.includes(m[1]) && !n.handled) found.set(m[1], { routineId: m[1], alertId: n.id, day: m[2], created: true }) }
    if (found.size === routines.length || Date.now() > deadline) break
    console.log(`알림 ${found.size}/${routines.length}개 확인, 서버의 5분 간격을 기다려요...`)
    await sleep(20000)
  }
  const missing = routines.filter((id) => !found.has(id))
  for (const id of missing) { const orphan = created.find((t) => t.routineId === id); await cleanup(orphan); created.splice(created.indexOf(orphan), 1) } // 알림이 안 생긴 루틴은 겨루지 못하므로 치운다
  if (missing.length) console.warn(`알림이 없는 루틴 ${missing.length}개는 뺐어요(알림 설정이 꺼져 있거나 다른 날짜일 수 있어요).`)
  const targets = routines.filter((id) => found.has(id)).map((id) => found.get(id))
  for (const target of targets) created.splice(created.findIndex((t) => t.routineId === target.routineId), 1, target) // 알림 ID까지 알게 된 대상으로 바꿔 둔다
  return targets
}

async function round(target, index) {
  const { routineId, alertId, day } = target
  const [skip, complete] = await Promise.all([
    call('POST', `/api/notifications/${encodeURIComponent(alertId)}/actions/skip`),
    call('PUT', `/api/routine-records/${encodeURIComponent(routineId)}/history/${day}`, { completed: true }),
  ])
  const routine = await must('GET', `/api/routine-records/${encodeURIComponent(routineId)}`)
  const history = await must('GET', `/api/routine-records/${encodeURIComponent(routineId)}/history?from=${day}&to=${day}`)
  const completed = (history?.items ?? []).some((item) => item.date === day && item.completed === true)
  const skipped = skipDays(routine).has(day)
  const violation = completed && skipped
  console.log(`#${index + 1} skip ${skip.status} / complete ${complete.status} -> 완료 ${completed}, 쉬는 날 ${skipped}${violation ? '  <== 틈 발견' : ''}`)
  const undecidable = complete.status < 200 || complete.status >= 300
  if (undecidable) console.warn(`#${index + 1} 판단 불가: 완료 요청이 ${complete.status}(${complete.message})라 겨루지 못했어요.`)
  return { violation, undecidable, outcome: `skip ${skip.status} / complete ${complete.status}` }
}

async function cleanup(target) {
  if (KEEP || PAIR) return
  try {
    const routine = await call('GET', `/api/routine-records/${encodeURIComponent(target.routineId)}`)
    if (routine.data) await call('DELETE', `/api/routine-records/${encodeURIComponent(target.routineId)}?version=${routine.data.version}`)
    if (target.alertId) { const note = (await notifications()).find((n) => n.id === target.alertId); if (note) await call('DELETE', `/api/notifications/${encodeURIComponent(target.alertId)}?version=${note.version}`) }
  } catch (error) { console.warn(`정리하지 못했어요(${target.routineId}): ${error.message}`) }
}

// 만든 루틴·알림은 중간에 예외가 나도 치운다.
const created = []
const results = []
let exitCode = 2
try {
  const targets = await prepare(created)
  if (!targets.length) throw new Error('겨룰 루틴·알림이 없어요.')
  for (const [index, target] of targets.entries()) { results.push(await round(target, index)); await cleanup(target); const at = created.indexOf(target); if (at >= 0) created.splice(at, 1) }
  const violations = results.filter((r) => r.violation).length, undecided = results.filter((r) => r.undecidable).length
  const outcomes = results.reduce((acc, r) => ({ ...acc, [r.outcome]: (acc[r.outcome] ?? 0) + 1 }), {})
  console.log(`\n라운드 ${results.length}회, 틈 ${violations}회, 판단 불가 ${undecided}회`)
  console.log('응답 조합:', JSON.stringify(outcomes))
  console.log(violations ? '실패: 같은 날이 완료와 쉬는 날로 함께 남았어요.' : undecided ? '판단 불가: 틈은 못 찾았지만 완료 요청이 거부된 라운드가 있어 통과로 세지 않아요.' : '통과: 완료와 쉬는 날이 함께 남은 경우가 없어요.')
  exitCode = violations ? 1 : undecided ? 2 : 0
} catch (error) {
  console.error(`중단: ${error.message}`)
  const violations = results.filter((r) => r.violation).length
  console.error(`중단 전까지 라운드 ${results.length}회, 틈 ${violations}회${violations ? ' (틈이 이미 발견됐어요)' : ''}`)
  exitCode = violations ? 1 : 2
} finally {
  for (const target of created) await cleanup(target)
}
process.exit(exitCode)
