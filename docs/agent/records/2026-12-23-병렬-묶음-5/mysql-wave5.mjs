// 격리 MySQL의 별도 DB에서 refresh 갱신·폐기의 겹침과 기기 표시 로그인 제한을 센다(IMP-065 (3)(5)).
// 사용: BASE=http://127.0.0.1:8080 node mysql-wave5.mjs [반복 횟수=20]. 시험 계정 w5-*를 만들고 관리자 1명의 역할을 바꾼다.
import { execFileSync } from 'node:child_process'

const BASE = process.env.BASE ?? 'http://127.0.0.1:8080'
const DB = process.env.DB ?? 'timeflow_imp053_20261223'
if (DB === 'timeflow_chat_dev') throw new Error('공용 개발 DB의 관리자 역할은 바꾸지 않는다. 별도 DB를 쓴다.')
const rounds = Number(process.argv[2] ?? 20)
const run = Date.now().toString(36)
const PASSWORDS = ['old-pass-123', 'new-pass-456']
const sql = (query) => execFileSync('docker', ['exec', 'timeflow-chat-mysql-1', 'mysql', '-uroot',
  `-p${process.env.CHAT_DEV_ROOT_PASSWORD ?? 'local-root-only'}`, '-N', '-B', DB, '-e', query], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
const sleep = (ms) => new Promise((done) => setTimeout(done, ms))
async function api(method, path, { token, body, cookie } = {}) {
  const res = await fetch(BASE + path, { method, headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }), ...(cookie && { Cookie: cookie }) }, body: body && JSON.stringify(body) })
  const json = await res.json().catch(() => null)
  return { status: res.status, data: json?.data, message: json?.message, cookie: res.headers.get('set-cookie')?.split(';')[0] }
}
const login = (email, password, cookie) => api('POST', '/api/auth/login', { body: { email, password }, cookie })
const refresh = (refreshToken) => api('POST', '/api/auth/refresh', { body: { refreshToken } })
async function person(name) {
  const email = `w5-${run}-${name}@example.test`
  const signup = await api('POST', '/api/auth/signup', { body: { email, nickname: name, password: PASSWORDS[0], agreeTerms: true, agreePrivacy: true } })
  if (signup.status !== 201) throw new Error(`가입 실패 ${signup.status} ${signup.message}`)
  return { email, id: sql(`SELECT id FROM users WHERE email='${email}'`), password: PASSWORDS[0] }
}
async function session(who) {
  const res = await login(who.email, who.password)
  if (res.status !== 200) throw new Error(`로그인 실패 ${res.status} ${res.message}`)
  return { ...res.data, cookie: res.cookie }
}
const count = (who, where = '1=1') => Number(sql(`SELECT COUNT(*) FROM refresh_token WHERE user_id='${who.id}' AND ${where}`))
const live = (who) => count(who, 'rev_utc IS NULL')
const offsets = [-20, -10, -5, -2, 0, 2, 5, 10, 20]
const together = (round, first, second) => { const gap = offsets[round % offsets.length]; return Promise.all([sleep(Math.max(0, -gap)).then(first), sleep(Math.max(0, gap)).then(second)]) }
const tally = (list) => Object.entries(list.reduce((all, key) => ({ ...all, [key]: (all[key] ?? 0) + 1 }), {})).map(([k, v]) => `${k}×${v}`).join(' ')
let failures = 0
async function report(name, times, step) {
  const seen = []; let bad = 0
  for (let round = 0; round < times; round++) { const { ok, text } = await step(round); if (!ok) bad++; seen.push(text) }
  failures += bad
  console.log(`${bad ? 'FAIL' : 'PASS'} ${bad}/${times}  ${name}  [${tally(seen)}]`)
}

console.log(`${BASE} DB ${DB} rounds ${rounds}`)

const a = await person('refresh')
await report('같은 refresh 동시 3건: 200·200·401, 두 토큰 동일, 행 +1', rounds, async () => {
  const { refreshToken } = await session(a), before = count(a)
  const all = await Promise.all([refresh(refreshToken), refresh(refreshToken), refresh(refreshToken)])
  const codes = all.map((r) => r.status).sort().join('/'), tokens = new Set(all.filter((r) => r.status === 200).map((r) => r.data.refreshToken))
  return { ok: codes === '200/200/401' && tokens.size === 1 && count(a) === before + 1, text: `${codes} 토큰 ${tokens.size}` }
})
await report('R1→R2 뒤 R1 재사용은 같은 R2·행 유지, 세 번째는 401, R2는 유효', rounds, async () => {
  const r1 = (await session(a)).refreshToken, r2 = (await refresh(r1)).data.refreshToken, before = count(a)
  const again = await refresh(r1), rows = count(a) - before, third = await refresh(r1), next = await refresh(r2)
  return { ok: again.status === 200 && again.data.refreshToken === r2 && rows === 0 && third.status === 401 && next.status === 200, text: `${again.status}${again.data?.refreshToken === r2 ? '=R2' : ''} +${rows} ${third.status} ${next.status}` }
})
await report('R2까지 바뀐 뒤 R1은 401', 5, async () => {
  const r1 = (await session(a)).refreshToken, r2 = (await refresh(r1)).data.refreshToken
  await refresh(r2)
  const old = await refresh(r1)
  return { ok: old.status === 401, text: `${old.status}` }
})

const b = await person('revoke')
/** 갱신과 폐기를 겹친 뒤, 갱신이 돌려준 토큰이 살아 있지 않아야 한다. */
async function race(round, who, revoke, expected) {
  const s = await session(who)
  const [renewed, revoked] = await together(round, () => refresh(s.refreshToken), () => revoke(s))
  const after = renewed.status === 200 ? (await refresh(renewed.data.refreshToken)).status : '-'
  const original = (await refresh(s.refreshToken)).status, left = live(who)
  const ok = expected.includes(revoked.status) && [200, 401, 403].includes(renewed.status) && (after === '-' || after >= 400) && original >= 400
  return { ok, text: `${renewed.status}/${revoked.status} 뒤 ${after},${original} 남은 ${left}`, left }
}
await report('갱신 × 로그아웃: 남은 토큰 0', rounds, async (round) => {
  const r = await race(round, b, (s) => api('POST', '/api/auth/logout', { body: { refreshToken: s.refreshToken } }), [200])
  return { ok: r.ok && r.left === 0, text: r.text }
})
await report('갱신 × 모든 세션 로그아웃: 남은 토큰 0', rounds, async (round) => {
  const r = await race(round, b, (s) => api('DELETE', '/api/user/sessions', { token: s.accessToken }), [204])
  return { ok: r.ok && r.left === 0, text: r.text }
})
await report('갱신 × 세션 하나 삭제: 로그인 전체 폐기', rounds, async (round) => {
  const r = await race(round, b, async (s) => {
    const rows = (await api('GET', '/api/user/sessions', { token: s.accessToken })).data
    return api('DELETE', `/api/user/sessions/${rows.at(0).id}`, { token: s.accessToken })
  }, [204])
  return { ok: r.ok && r.left === 0, text: r.text }
})
const c = await person('password')
await report('갱신 × 비밀번호 변경: 돌려받은 토큰 무효', rounds, async (round) => {
  const next = PASSWORDS[(round + 1) % 2]
  const r = await race(round, c, (s) => api('PUT', '/api/user/password', { token: s.accessToken, body: { currentPassword: c.password, newPassword: next } }), [200])
  c.password = next
  return { ok: r.ok, text: r.text }
})

const admin = await person('admin'), target = await person('suspended')
sql(`UPDATE users SET role='ADMIN' WHERE id='${admin.id}'; INSERT INTO user_role(user_id, role, granted_at) VALUES ('${admin.id}','SUPER_ADMIN', UTC_TIMESTAMP(6))`)
const boss = (await session(admin)).accessToken
const status = (value) => api('PUT', `/api/admin/users/${target.id}`, { token: boss, body: { status: value } })
await report('갱신 × 계정 정지: 돌려받은 토큰 무효', rounds, async (round) => {
  const r = await race(round, target, () => status('SUSPENDED'), [200])
  await status('ACTIVE')
  return { ok: r.ok, text: r.text }
})

const d = await person('legacy')
await report('묶음 없는 옛 토큰: 동시 갱신 2건이 같은 후속, 묶음 기록', rounds, async () => {
  const { refreshToken } = await session(d)
  sql(`UPDATE refresh_token SET device_id=NULL WHERE user_id='${d.id}' AND rev_utc IS NULL`)
  const [x, y] = await Promise.all([refresh(refreshToken), refresh(refreshToken)])
  const same = x.data?.refreshToken && x.data.refreshToken === y.data?.refreshToken, missing = count(d, 'device_id IS NULL AND rev_utc IS NULL')
  sql(`UPDATE refresh_token SET rev_utc=UTC_TIMESTAMP(6) WHERE user_id='${d.id}' AND rev_utc IS NULL`)
  return { ok: x.status === 200 && y.status === 200 && Boolean(same) && missing === 0, text: `${x.status}/${y.status} ${same ? '동일' : '다름'} 빈 묶음 ${missing}` }
})
await report('묶음 없는 옛 토큰: 로그아웃하면 폐기', 5, async () => {
  const { refreshToken } = await session(d)
  sql(`UPDATE refresh_token SET device_id=NULL WHERE user_id='${d.id}' AND rev_utc IS NULL`)
  const out = await api('POST', '/api/auth/logout', { body: { refreshToken } }), after = await refresh(refreshToken)
  return { ok: out.status === 200 && after.status === 401 && live(d) === 0, text: `${out.status}/${after.status}` }
})

await report('처음 실패하는 이메일에 동시 로그인 10건: 500 없음, 뒤이어 잠김', 10, async (round) => {
  const e = await person(`burst${round}`)
  const all = await Promise.all(Array.from({ length: 10 }, () => login(e.email, 'wrong-pass-000')))
  const next = await login(e.email, e.password)
  return { ok: all.every((r) => r.status === 401 || r.status === 403) && next.status === 403, text: `${tally(all.map((r) => r.status))} → ${next.status}` }
})
await report('남이 이메일을 잠가도 쓰던 브라우저는 로그인, 표시의 횟수는 따로', 5, async (round) => {
  const e = await person(`owner${round}`), mine = await session(e)
  for (let i = 0; i < 5; i++) await login(e.email, 'wrong-pass-000')
  const stranger = await login(e.email, e.password), owner = await login(e.email, e.password, mine.cookie)
  const wrong = await Promise.all(Array.from({ length: 10 }, () => login(e.email, 'wrong-pass-000', mine.cookie)))
  const locked = await login(e.email, e.password, mine.cookie)
  return { ok: stranger.status === 403 && owner.status === 200 && wrong.every((r) => r.status === 401 || r.status === 403) && locked.status === 403, text: `${stranger.status}/${owner.status}/${locked.status}` }
})

await report('121초 지난 옛 토큰은 401, 새 토큰은 유효', 1, async () => {
  const r1 = (await session(a)).refreshToken, r2 = (await refresh(r1)).data.refreshToken
  await sleep(121_000)
  const old = await refresh(r1), next = await refresh(r2)
  return { ok: old.status === 401 && next.status === 200, text: `${old.status}/${next.status}` }
})

console.log(failures ? `실패 ${failures}` : '전부 통과')
process.exit(failures ? 1 : 0)
