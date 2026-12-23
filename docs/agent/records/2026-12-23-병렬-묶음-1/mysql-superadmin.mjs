// 격리 MySQL의 별도 DB에서 최고 관리자끼리 서로를 동시에 정지·역할 해제해 활성 최고 관리자가 0명이 되는지 센다(IMP-053 (1)).
// 사용: node mysql-superadmin.mjs [반복 횟수=33]. 백엔드를 chat-local + 아래 DB로 켠 뒤 실행한다. 이 DB의 관리자 역할은 매 회 초기화한다.
import { execFileSync } from 'node:child_process'

const BASE = process.env.BASE ?? 'http://127.0.0.1:8080'
const DB = process.env.DB ?? 'timeflow_imp053_20261223'
if (DB === 'timeflow_chat_dev') throw new Error('공용 개발 DB의 관리자 역할은 바꾸지 않는다. 별도 DB를 쓴다.')
const PASSWORD = 'old-pass-123'
const rounds = Number(process.argv[2] ?? 33)
const run = Date.now().toString(36)

const sql = (query) => execFileSync('docker', ['exec', 'timeflow-chat-mysql-1', 'mysql', '-uroot',
  `-p${process.env.CHAT_DEV_ROOT_PASSWORD ?? 'local-root-only'}`, '-N', '-B', DB, '-e', query],
{ encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
const deadlocks = () => Number(sql("SELECT COUNT FROM information_schema.INNODB_METRICS WHERE NAME='lock_deadlocks'"))
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function api(method, path, { token, body } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body),
  })
  let json = null
  try { json = await res.json() } catch { /* 본문 없음 */ }
  return { status: res.status, data: json?.data, message: json?.message }
}

const people = []
for (let i = 0; i < 3; i++) {
  const email = `sup-${run}-${i}@example.test`
  const res = await api('POST', '/api/auth/signup', { body: { email, nickname: '최고', password: PASSWORD, agreeTerms: true, agreePrivacy: true } })
  if (res.status !== 201) throw new Error(`가입 실패 ${res.status} ${res.message}`)
  people.push({ email })
}
for (const p of people) p.id = sql(`SELECT id FROM users WHERE email='${p.email}'`)

/** 참가자만 활성 최고 관리자로 만들고 다시 로그인한다. explicit이면 user_role 행으로, 아니면 users.role=ADMIN만으로 둔다. */
async function reset(count, explicit) {
  const list = people.slice(0, count)
  const ids = list.map((p) => `'${p.id}'`).join(',')
  sql(`DELETE FROM user_role; UPDATE users SET role='USER'; UPDATE users SET role='ADMIN', st='ACTIVE', d_at=NULL WHERE id IN (${ids})`
    + (explicit ? `; INSERT INTO user_role(user_id, role, granted_at) SELECT id, 'SUPER_ADMIN', UTC_TIMESTAMP(6) FROM users WHERE id IN (${ids})` : ''))
  for (const p of list) {
    const res = await api('POST', '/api/auth/login', { body: { email: p.email, password: PASSWORD } })
    if (res.status !== 200) throw new Error(`로그인 실패 ${res.status} ${res.message}`)
    p.token = res.data.accessToken
  }
  return list
}
const activeSupers = () => Number(sql("SELECT COUNT(*) FROM users u WHERE u.st='ACTIVE' AND (EXISTS(SELECT 1 FROM user_role r WHERE BINARY r.user_id=BINARY u.id AND r.role='SUPER_ADMIN')"
  + " OR (u.role='ADMIN' AND NOT EXISTS(SELECT 1 FROM user_role r WHERE BINARY r.user_id=BINARY u.id)))"))

const suspend = (by, to) => api('PUT', `/api/admin/users/${to.id}`, { token: by.token, body: { status: 'SUSPENDED' } })
const demote = (by, to) => api('PUT', `/api/admin/users/${to.id}/roles`, { token: by.token, body: { roles: [] } })
const offsets = [-6, -3, -1, 0, 1, 2, 3, 4, 6, 8, 12]
const tally = (list) => Object.entries(list.reduce((all, key) => ({ ...all, [key]: (all[key] ?? 0) + 1 }), {})).map(([k, v]) => `${k}×${v}`).join(' ')

async function report(name, count, explicit, actions) {
  const before = deadlocks()
  let zero = 0
  const seen = []
  const left = []
  for (let round = 0; round < rounds; round++) {
    const list = await reset(count, explicit)
    const offset = offsets[round % offsets.length]
    // 음수면 첫 요청을 늦춘다. 세 번째 요청은 두 번째와 같은 시각에 보낸다
    const results = await Promise.all(actions(list).map(async (action, i) => {
      await sleep(i === 0 ? Math.max(0, -offset) : Math.max(0, offset))
      return action()
    }))
    const supers = activeSupers()
    if (supers === 0) zero++
    left.push(supers)
    seen.push(results.map((r) => r.status).join('/'))
  }
  console.log(`${zero ? '재현' : '재현 안 됨'} ${zero}/${rounds}(활성 최고 관리자 0명)  ${name}  [응답 ${tally(seen)}] [남은 수 ${tally(left)}] 교착 ${deadlocks() - before}`)
}

console.log(`DB ${DB}`)
await report('서로 정지', 2, false, ([a, b]) => [() => suspend(a, b), () => suspend(b, a)])
await report('서로 최고 관리자 빼기', 2, true, ([a, b]) => [() => demote(a, b), () => demote(b, a)])
await report('정지 × 역할 빼기', 2, false, ([a, b]) => [() => suspend(a, b), () => demote(b, a)])
await report('세 명 고리(A→B 정지, B→C 빼기, C→A 정지)', 3, true, ([a, b, c]) => [() => suspend(a, b), () => demote(b, c), () => suspend(c, a)])
