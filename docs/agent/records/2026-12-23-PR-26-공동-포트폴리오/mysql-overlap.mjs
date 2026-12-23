// 격리 MySQL + chat-local 백엔드에서 PR-26 ③의 겹침을 확인한다: 같은 사용자의 동시 복사, 복사 × 그룹 삭제.
// 사용: node mysql-overlap.mjs  (백엔드 8080, 컨테이너 timeflow-chat-mysql-1). 시험 계정 team-*@example.test를 개발 DB에 만든다.
import { execFileSync } from 'node:child_process'

const BASE = process.env.BASE ?? 'http://127.0.0.1:8080'
const PASSWORD = 'team-pass-123'
const run = Date.now().toString(36)
let seq = 0

const sql = (query) => execFileSync('docker', ['exec', 'timeflow-chat-mysql-1', 'mysql', '-uroot',
  `-p${process.env.CHAT_DEV_ROOT_PASSWORD ?? 'local-root-only'}`, '-N', '-B', 'timeflow_chat_dev', '-e', query],
{ encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
const deadlocks = () => Number(sql("SELECT COUNT FROM information_schema.INNODB_METRICS WHERE NAME='lock_deadlocks'"))
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const tally = (list) => Object.entries(list.reduce((all, key) => ({ ...all, [key]: (all[key] ?? 0) + 1 }), {})).map(([k, v]) => `${k}×${v}`).join(' ')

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
const must = (res, status, what) => { if (res.status !== status) throw new Error(`${what} ${res.status} ${res.message}`); return res.data }

async function account(nickname) {
  const email = `team-${run}-${seq++}@example.test`
  must(await api('POST', '/api/auth/signup', { body: { email, nickname, password: PASSWORD, agreeTerms: true, agreePrivacy: true } }), 201, '가입')
  const data = must(await api('POST', '/api/auth/login', { body: { email, password: PASSWORD } }), 200, '로그인')
  return { email, id: data.userId, token: data.accessToken }
}
/** 방장·멤버가 있는 그룹과 팀 결과물 하나. */
async function teamGroup() {
  const owner = await account('방장')
  const member = await account('멤버')
  const group = must(await api('POST', '/api/share/groups', { token: owner.token, body: { title: `겹침 ${run}-${seq}` } }), 201, '그룹')
  must(await api('POST', `/api/share/groups/${group.id}/members`, { token: owner.token, body: { userId: member.id } }), 200, '초대')
  must(await api('POST', `/api/share/groups/${group.id}/join`, { token: member.token, body: {} }), 200, '수락')
  const path = `/api/share/groups/${group.id}/team-results`
  const result = must(await api('POST', path, { token: member.token, body: { title: '팀 작업', kind: '문서', body: '소개' } }), 201, '결과물')
  return { owner, member, group, path, result }
}
const copies = (user, resultId) => Number(sql(`SELECT COUNT(*) FROM feature_record WHERE owner_id='${user}' AND kind='PORTFOLIO' AND payload LIKE '%${resultId}%'`))
const leftovers = (groupId) => Number(sql(`SELECT COUNT(*) FROM feature_record WHERE owner_id='${groupId}' AND kind='TEAM_RESULT'`))

const failures = []
const check = (ok, text) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${text}`); if (!ok) failures.push(text) }

// 1) 같은 사용자가 복사 8개를 동시에 보낸다. 5번 반복
for (let round = 1; round <= 5; round++) {
  const { member, path, result } = await teamGroup()
  const before = deadlocks()
  const responses = await Promise.all(Array.from({ length: 8 }, () => api('POST', `${path}/${result.id}/copy`, { token: member.token })))
  const statuses = tally(responses.map((r) => r.status))
  const count = copies(member.id, result.id)
  check(statuses === '201×1 409×7' && count === 1, `동시 복사 ${round}회차: 응답 ${statuses}, 저장 ${count}건, 교착 ${deadlocks() - before}`)
}

// 2) 복사와 그룹 삭제를 시차를 두고 겹친다. 500이 없고 팀 결과물이 남지 않아야 한다
const seen = []
let leftover = 0
const before = deadlocks()
for (const offset of [-40, -20, -10, -5, 0, 0, 0, 5, 10, 20, 40]) {
  const { owner, member, group, path, result } = await teamGroup()
  const late = (fn) => sleep(Math.abs(offset)).then(fn)
  const copy = () => api('POST', `${path}/${result.id}/copy`, { token: member.token })
  const remove = () => api('DELETE', `/api/share/groups/${group.id}?version=${group.version}`, { token: owner.token })
  const [copied, removed] = await Promise.all(offset >= 0 ? [copy(), late(remove)] : [late(copy), remove()])
  seen.push(`${copied.status}/${removed.status}`)
  leftover += leftovers(group.id)
}
check(!seen.some((s) => s.includes('500')) && leftover === 0, `복사 × 그룹 삭제 11회: (복사/삭제) ${tally(seen)}, 남은 TEAM_RESULT ${leftover}건, 교착 ${deadlocks() - before}`)

console.log(failures.length ? `\n실패 ${failures.length}` : '\n모두 통과')
process.exitCode = failures.length ? 1 : 0
