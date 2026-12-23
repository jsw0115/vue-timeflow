// 혼자 남은 최고 관리자가 자기 ID를 소문자·끝 공백으로 보내 자기를 정지·강등할 수 있는지 격리 DB에서 확인한다(IMP-053 (1)).
// 사용: node mysql-selfid.mjs. 백엔드(chat-local)를 아래 DB로 켠 뒤 실행한다. 이 DB의 관리자 역할을 초기화한다.
import { execFileSync } from 'node:child_process'

const BASE = process.env.BASE ?? 'http://127.0.0.1:8080'
const DB = process.env.DB ?? 'timeflow_imp053_20261223'
if (DB === 'timeflow_chat_dev') throw new Error('공용 개발 DB의 관리자 역할은 바꾸지 않는다. 별도 DB를 쓴다.')
const PASSWORD = 'old-pass-123'
const sql = (query) => execFileSync('docker', ['exec', 'timeflow-chat-mysql-1', 'mysql', '-uroot',
  `-p${process.env.CHAT_DEV_ROOT_PASSWORD ?? 'local-root-only'}`, '-N', '-B', DB, '-e', query],
{ encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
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

const email = `self-${Date.now().toString(36)}@example.test`
await api('POST', '/api/auth/signup', { body: { email, nickname: '혼자', password: PASSWORD, agreeTerms: true, agreePrivacy: true } })
const id = sql(`SELECT id FROM users WHERE email='${email}'`)
for (const [name, path, body] of [
  ['소문자 ID로 자기 정지', id.toLowerCase(), { status: 'SUSPENDED' }],
  ['소문자 ID로 자기 최고 관리자 빼기', `${id.toLowerCase()}/roles`, { roles: ['ADMIN_SYSTEM'] }],
  ['끝 공백 ID로 자기 정지', `${id}%20`, { status: 'SUSPENDED' }],
  ['원래 ID로 자기 정지', id, { status: 'SUSPENDED' }],
]) {
  sql(`DELETE FROM user_role; UPDATE users SET role='USER'; UPDATE users SET role='ADMIN', st='ACTIVE', d_at=NULL WHERE id='${id}'`)
  const token = (await api('POST', '/api/auth/login', { body: { email, password: PASSWORD } })).data.accessToken
  const res = await api('PUT', `/api/admin/users/${path}`, { token, body })
  const left = sql(`SELECT CONCAT(st, ' ', role, ' 역할행=', (SELECT COALESCE(GROUP_CONCAT(role),'없음') FROM user_role)) FROM users WHERE id='${id}'`)
  console.log(`${name}: ${res.status}  →  ${left}`)
}
