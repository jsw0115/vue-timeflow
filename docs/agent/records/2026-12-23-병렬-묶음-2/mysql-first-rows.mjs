// IMP-057 확인용. 사용: node mysql-first-rows.mjs. 백엔드(chat-local)를 격리 DB timeflow_imp053_20261223로 켠 뒤 실행한다.
// 새 이메일 8개에 각 5건씩 한꺼번에 오답(총 40건 동시) x 10: 제한 행을 처음 만드는 upsert가 겹쳐도 409·교착이 없는지 본다.
import { execFileSync } from 'node:child_process'
const BASE = process.env.BASE ?? 'http://127.0.0.1:8080'
const sql = (query) => execFileSync('docker', ['exec', 'timeflow-chat-mysql-1', 'mysql', '-uroot',
  `-p${process.env.CHAT_DEV_ROOT_PASSWORD ?? 'local-root-only'}`, '-N', '-B', 'timeflow_imp053_20261223', '-e', query], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
const deadlocks = () => Number(sql("SELECT COUNT FROM information_schema.INNODB_METRICS WHERE NAME='lock_deadlocks'"))
const run = Date.now().toString(36)
const before = deadlocks()
const seen = {}
let wrongCounts = 0
for (let round = 0; round < 10; round++) {
  const emails = Array.from({ length: 8 }, (_, i) => `first-${run}-${round}-${i}@example.test`)
  await Promise.all(emails.flatMap((email) => Array.from({ length: 5 }, async () => {
    const res = await fetch(BASE + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'wrong-pass-1' }) })
    seen[res.status] = (seen[res.status] ?? 0) + 1
  })))
  wrongCounts += Number(sql(`SELECT COUNT(*) FROM login_throttle WHERE key_val LIKE 'first-${run}-${round}-%' AND fail_cnt<>5`))
}
console.log(`새 이메일 8개 x 동시 오답 5 x 10회 = 400건: ${Object.entries(seen).map(([k, v]) => `${k}x${v}`).join(' ')}  fail_cnt가 5가 아닌 행 ${wrongCounts}  교착 ${deadlocks() - before}`)
