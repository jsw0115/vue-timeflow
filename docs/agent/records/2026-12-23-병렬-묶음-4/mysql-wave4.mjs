// 격리 MySQL의 별도 DB에서 업무일지 저장·이력 지우기, 탈퇴를 신청한 최고 관리자, 닫힌 채팅 창의 겹침을 센다(IMP-060 (5), IMP-061 (6)(9), IMP-063 (3)).
// 사용: BASE=http://127.0.0.1:8080 node mysql-wave4.mjs [반복 횟수=22]. 이 DB의 관리자 역할은 매 회 초기화한다.
import { execFileSync } from 'node:child_process'
import http from 'node:http'

const BASE = process.env.BASE ?? 'http://127.0.0.1:8080'
const DB = process.env.DB ?? 'timeflow_imp053_20261223'
if (DB === 'timeflow_chat_dev') throw new Error('공용 개발 DB의 관리자 역할은 바꾸지 않는다. 별도 DB를 쓴다.')
const PASSWORD = 'old-pass-123'
const rounds = Number(process.argv[2] ?? 22)
const run = Date.now().toString(36)
const sql = (query) => execFileSync('docker', ['exec', 'timeflow-chat-mysql-1', 'mysql', '-uroot',
  `-p${process.env.CHAT_DEV_ROOT_PASSWORD ?? 'local-root-only'}`, '-N', '-B', DB, '-e', query], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
const deadlocks = () => Number(sql("SELECT COUNT FROM information_schema.INNODB_METRICS WHERE NAME='lock_deadlocks'"))
const sleep = (ms) => new Promise((done) => setTimeout(done, ms))
async function api(method, path, { token, body } = {}) {
  const res = await fetch(BASE + path, { method, headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) }, body: body && JSON.stringify(body) })
  const json = await res.json().catch(() => null)
  return { status: res.status, data: json?.data, message: json?.message }
}
async function person(name) {
  const email = `w4-${run}-${name}@example.test`
  const signup = await api('POST', '/api/auth/signup', { body: { email, nickname: name, password: PASSWORD, agreeTerms: true, agreePrivacy: true } })
  if (signup.status !== 201) throw new Error(`가입 실패 ${signup.status} ${signup.message}`)
  const login = await api('POST', '/api/auth/login', { body: { email, password: PASSWORD } })
  if (login.status !== 200) throw new Error(`로그인 실패 ${login.status} ${login.message}`)
  const [id, version] = sql(`SELECT id, auth_version FROM users WHERE email='${email}'`).split('\t')
  return { email, id, version, token: login.data.accessToken }
}
const offsets = [-6, -3, -1, 0, 1, 2, 3, 4, 6, 8, 12]
/** 음수면 첫 요청을 늦춘다. */
const together = (round, first, second) => { const gap = offsets[round % offsets.length]; return Promise.all([sleep(Math.max(0, -gap)).then(first), sleep(Math.max(0, gap)).then(second)]) }
const tally = (list) => Object.entries(list.reduce((all, key) => ({ ...all, [key]: (all[key] ?? 0) + 1 }), {})).map(([k, v]) => `${k}×${v}`).join(' ')
async function report(name, step) {
  const before = deadlocks(), seen = []; let bad = 0
  for (let round = 0; round < rounds; round++) { const { ok, text } = await step(round); if (!ok) bad++; seen.push(text) }
  console.log(`${bad ? '재현' : '재현 안 됨'} ${bad}/${rounds}  ${name}  [${tally(seen)}] 교착 ${deadlocks() - before}`)
}

console.log(`${BASE} DB ${DB}`)
// 1. 업무일지. 날짜마다 이력 20건을 채운 뒤 겹친다
const writer = await person('writer')
const day = (n) => new Date(Date.UTC(2026, 0, 1 + n)).toISOString().slice(0, 10)
const put = (date, title, version) => api('PUT', `/api/work/logs/${date}`, { token: writer.token, body: { items: [{ id: 'i1', projectId: 'p1', title, details: [], status: 'done' }], shares: [], ...(version && { version }) } })
const history = async (date) => (await api('GET', `/api/work/logs/${date}/history`, { token: writer.token })).data.length
const clear = (date) => api('DELETE', `/api/work/logs/${date}/history`, { token: writer.token })
async function full(date) { for (let v = 0; v <= 20; v++) { const res = await put(date, `T${v}`, v); if (res.status !== 200) throw new Error(`준비 실패 ${res.status} ${res.message}`) } }
let next = 0
await report('저장 × 이력 지우기(200/204, 이력 0~1건)', async (round) => {
  const date = day(next++); await full(date)
  const [a, b] = await together(round, () => put(date, '새 내용', 21), () => clear(date)), left = await history(date)
  return { ok: a.status === 200 && b.status === 204 && left <= 1, text: `${a.status}/${b.status} 이력 ${left}` }
})
await report('이력 지우기 × 이력 지우기(204/204, 0건)', async (round) => {
  const date = day(next++); await full(date)
  const [a, b] = await together(round, () => clear(date), () => clear(date)), left = await history(date)
  return { ok: a.status === 204 && b.status === 204 && left === 0, text: `${a.status}/${b.status} 이력 ${left}` }
})
const same = day(next++); await put(same, '처음')
await report('같은 version 저장 둘(200 하나·409 하나, 이력 한 건)', async (round) => {
  const version = (await api('GET', `/api/work/days?from=${same}&to=${same}`, { token: writer.token })).data
  const from = Number(JSON.stringify(version).match(/"version":(\d+)/)[1]), before = await history(same)
  const [a, b] = await together(round, () => put(same, `A${round}`, from), () => put(same, `B${round}`, from)), added = await history(same) - before
  return { ok: [a.status, b.status].sort().join() === '200,409' && added === (before === 20 ? 0 : 1), text: `${[a.status, b.status].sort().join('/')}` }
})

// 2. 최고 관리자. A·B는 탈퇴를 신청해 남는 사람으로 세지 않는다
const supers = []
for (const name of ['a', 'b', 'x', 'y']) supers.push(await person(name))
const [A, B, X, Y] = supers
function reset() {
  const ids = supers.map((p) => `'${p.id}'`).join(',')
  sql(`DELETE FROM user_role; UPDATE users SET role='USER'; UPDATE users SET role='ADMIN', st='ACTIVE', d_at=NULL, wd_req_utc=NULL WHERE id IN (${ids});`
    + ` UPDATE users SET wd_req_utc=UTC_TIMESTAMP(6) WHERE id IN ('${A.id}','${B.id}'); INSERT INTO user_role(user_id, role, granted_at) SELECT id, 'SUPER_ADMIN', UTC_TIMESTAMP(6) FROM users WHERE id IN (${ids});`
    + supers.map((p) => ` UPDATE users SET auth_version=${p.version} WHERE id='${p.id}';`).join(''))
}
// 역할이 바뀌면 전에 받은 토큰은 401이다. 최고 관리자로 만든 뒤 로그인하고, 매 회 auth_version을 그때 값으로 되돌려 토큰을 이어 쓴다
reset()
for (const p of supers) {
  p.token = (await api('POST', '/api/auth/login', { body: { email: p.email, password: PASSWORD } })).data.accessToken
  p.version = sql(`SELECT auth_version FROM users WHERE id='${p.id}'`)
}
const staying = () => Number(sql("SELECT COUNT(*) FROM users u JOIN user_role r ON BINARY r.user_id=BINARY u.id AND r.role='SUPER_ADMIN' WHERE u.st='ACTIVE' AND u.wd_req_utc IS NULL"))
const demote = (by, to) => api('PUT', `/api/admin/users/${to.id}/roles`, { token: by.token, body: { roles: [] } })
const suspend = (by, to) => api('PUT', `/api/admin/users/${to.id}`, { token: by.token, body: { status: 'SUSPENDED' } })
const remove = (by, to) => api('DELETE', `/api/admin/users/${to.id}`, { token: by.token })
const leave = (who) => api('POST', '/api/user/withdrawal', { token: who.token, body: { password: PASSWORD } })
for (const [name, first, second] of [
  ['A가 X 역할 빼기 × B가 Y 정지', () => demote(A, X), () => suspend(B, Y)],
  ['A가 X 역할 빼기 × B가 Y 삭제', () => demote(A, X), () => remove(B, Y)],
  ['X가 탈퇴 신청 × B가 Y 역할 빼기', () => leave(X), () => demote(B, Y)],
]) await report(`${name}(성공 하나·409 하나, 1명 남음)`, async (round) => {
  reset()
  const [a, b] = await together(round, first, second), left = staying(), statuses = [a.status, b.status]
  return { ok: left === 1 && statuses.filter((s) => s === 409).length === 1 && statuses.some((s) => s < 300), text: `${statuses.join('/')} 남음 ${left}` }
})

// 3. 채팅 창 다섯 개를 닫은 바로 뒤에 여는 여섯 번째 창
const open = (token) => new Promise((done, fail) => {
  const req = http.get(BASE + '/api/chat/events', { headers: { Authorization: `Bearer ${token}`, Accept: 'text/event-stream' }, agent: false }, (res) => { res.once('data', () => done({ status: res.statusCode, close: () => req.destroy() })); res.on('error', () => {}) })
  req.on('error', fail)
})
const fifth = []
for (let n = 0; n < 5; n++) {
  const who = await person(`chat${n}`), windows = []
  for (let i = 0; i < 5; i++) windows.push(await open(who.token))
  const live = await open(who.token); live.close()
  windows.forEach((w) => w.close())
  const after = await open(who.token); after.close()
  fifth.push(`열린 5개 뒤 ${live.status}, 닫은 뒤 ${after.status}`)
}
console.log(`채팅 창(429, 200이어야 한다)  [${tally(fifth)}]`)
