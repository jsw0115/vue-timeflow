// 같은 계정의 로그인과 첫 비밀번호 확인이 겹칠 때 login_throttle에서 나는 교착을 센다(IMP-053 검증 중 발견, 관리자 코드와 무관).
// 사용: node mysql-login-password.mjs [묶음 수=25]. 백엔드(chat-local)와 격리 MySQL이 켜져 있어야 한다. 시험 계정 lpw-*@example.test를 그 백엔드의 DB에 만든다.
import { execFileSync } from 'node:child_process'

const BASE = process.env.BASE ?? 'http://127.0.0.1:8080'
const PASSWORD = 'old-pass-123'
const batches = Number(process.argv[2] ?? 25)
const run = Date.now().toString(36)
let seq = 0

const sql = (query) => execFileSync('docker', ['exec', 'timeflow-chat-mysql-1', 'mysql', '-uroot',
  `-p${process.env.CHAT_DEV_ROOT_PASSWORD ?? 'local-root-only'}`, '-N', '-B', '-e', query], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
const deadlocks = () => Number(sql("SELECT COUNT FROM information_schema.INNODB_METRICS WHERE NAME='lock_deadlocks'"))

async function api(method, path, { token, body } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body),
  })
  let json = null
  try { json = await res.json() } catch { /* 본문 없음 */ }
  return { status: res.status, data: json?.data }
}
const login = (email) => api('POST', '/api/auth/login', { body: { email, password: PASSWORD } })

/** 로그인한 적이 있고(EMAIL 제한 행 있음) 비밀번호를 확인한 적은 없는(PASSWORD 제한 행 없음) 계정 */
async function signedIn() {
  const email = `lpw-${run}-${seq++}@example.test`
  await api('POST', '/api/auth/signup', { body: { email, nickname: '겹침', password: PASSWORD, agreeTerms: true, agreePrivacy: true } })
  const res = await login(email)
  if (res.status !== 200) throw new Error(`로그인 실패 ${res.status}`)
  return { email, token: res.data.accessToken }
}

const before = deadlocks()
const seen = {}
for (let batch = 0; batch < batches; batch++) {
  const users = []
  for (let i = 0; i < 8; i++) users.push(await signedIn())
  // 틀린 현재 비밀번호를 보낸다. 확인 순서는 성공과 같고 계정은 바뀌지 않는다
  await Promise.all(users.flatMap((u) => [
    api('PUT', '/api/user/password', { token: u.token, body: { currentPassword: 'wrong-pass-1', newPassword: 'new-pass-456' } }).then((r) => { seen[`확인 ${r.status}`] = (seen[`확인 ${r.status}`] ?? 0) + 1 }),
    login(u.email).then((r) => { seen[`로그인 ${r.status}`] = (seen[`로그인 ${r.status}`] ?? 0) + 1 }),
  ]))
}
console.log(`로그인 × 첫 비밀번호 확인 ${batches * 8}쌍: ${Object.entries(seen).map(([k, v]) => `${k}×${v}`).join(' ')}  교착 ${deadlocks() - before}`)
