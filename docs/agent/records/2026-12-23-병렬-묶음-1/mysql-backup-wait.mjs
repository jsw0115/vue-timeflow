// 백업 내보내기·미리보기·복원이 계정 행을 잠근 동안 로그인·토큰 갱신이 얼마나 기다리는지 잰다(IMP-053 (2), 측정만).
// 사용: node mysql-backup-wait.mjs (OTHERS_ONLY=1이면 같은 계정의 로그인·갱신을 보내지 않는 대조군). 백엔드(chat-local)를 격리 DB로 켠 뒤 실행한다. 메모 500개·첨부 40개(5 MiB)를 가진 시험 계정 bak-*@example.test를 만든다.
import { randomBytes } from 'node:crypto'

const BASE = process.env.BASE ?? 'http://127.0.0.1:8080'
const PASSWORD = 'old-pass-123'
const run = Date.now().toString(36)
const othersOnly = process.env.OTHERS_ONLY === '1'
let seq = 0

async function api(method, path, { token, body, form } = {}) {
  const start = process.hrtime.bigint()
  const res = await fetch(BASE + path, {
    method,
    headers: { ...(body && { 'Content-Type': 'application/json' }), ...(token && { Authorization: `Bearer ${token}` }) },
    body: form ?? (body && JSON.stringify(body)),
  })
  let json = null
  try { json = await res.json() } catch { /* 본문 없음 */ }
  return { status: res.status, data: json?.data, message: json?.message, ms: Number(process.hrtime.bigint() - start) / 1e6 }
}
const must = (res, status) => { if (res.status !== status) throw new Error(`예상 ${status}, 받음 ${res.status} ${res.message}`); return res }
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const login = (email) => api('POST', '/api/auth/login', { body: { email, password: PASSWORD } })
async function signup() {
  const email = `bak-${run}-${seq++}@example.test`
  must(await api('POST', '/api/auth/signup', { body: { email, nickname: '백업', password: PASSWORD, agreeTerms: true, agreePrivacy: true } }), 201)
  return email
}
async function signedIn() {
  const email = await signup()
  const data = must(await login(email), 200).data
  return { email, token: data.accessToken, refreshToken: data.refreshToken }
}
const file = (name, content, type) => { const form = new FormData(); form.append('file', new Blob([content], { type }), name); return form }

const source = await signedIn()
for (let i = 0; i < 500; i++) must(await api('POST', '/api/memos', { token: source.token, body: { title: `메모 ${i}`, body: '가'.repeat(300) } }), 201)
for (let i = 0; i < 40; i++) must(await api('POST', '/api/attachments', { token: source.token, form: file(`f${i}.bin`, randomBytes(128 * 1024), 'application/octet-stream') }), 201)
const exported = must(await api('GET', '/api/user/data/backup', { token: source.token }), 200)
const json = JSON.stringify(exported.data)
console.log(`자료: 기록 ${exported.data.records.length}개, 첨부 ${exported.data.attachments.length}개, 백업 JSON ${(json.length / 1024 / 1024).toFixed(2)}M 글자`)

const stats = (list) => { const sorted = [...list].sort((a, b) => a - b); return `중앙값 ${sorted[Math.floor((sorted.length - 1) / 2)].toFixed(0)}ms, 최대 ${sorted.at(-1).toFixed(0)}ms (${sorted.length}회)` }

// 기준: 백업이 없을 때
const existing = await signedIn()
const base = { login: [], refresh: [], first: [] }
let refreshToken = must(await login(source.email), 200).data.refreshToken
for (let i = 0; i < 10; i++) {
  base.login.push(must(await login(source.email), 200).ms)
  const refreshed = must(await api('POST', '/api/auth/refresh', { body: { refreshToken } }), 200)
  base.refresh.push(refreshed.ms)
  refreshToken = refreshed.data.refreshToken
  base.first.push(must(await login(await signup()), 200).ms)
}
console.log(`기준 로그인 ${stats(base.login)}`)
console.log(`기준 토큰 갱신 ${stats(base.refresh)}`)
console.log(`기준 다른 계정의 첫 로그인 ${stats(base.first)}`)

/** 계정 owner의 백업 작업 start를 보낸 뒤 delay ms에 같은 계정의 로그인·갱신을, 150ms 뒤에 다른 계정의 요청을 보낸다. */
async function during(owner, start, delay) {
  const session = must(await login(owner.email), 200).data
  const fresh = await signup()
  const job = start()
  await sleep(delay)
  const same = othersOnly ? [{}, {}] : [login(owner.email), api('POST', '/api/auth/refresh', { body: { refreshToken: session.refreshToken } })]
  await sleep(150)
  const others = [login(fresh), login(existing.email)]
  const [done, mine, refreshed, first, again] = await Promise.all([job, ...same, ...others])
  return { job: done, login: mine, refresh: refreshed, first, again }
}

async function previewed() {
  const owner = await signedIn()
  const preview = must(await api('POST', '/api/user/data/backup/preview', { token: owner.token, form: file('backup.json', json, 'application/json') }), 200)
  return { ...owner, jobId: preview.data.id }
}

const jobs = {
  내보내기: { prepare: async () => source, start: (o) => () => api('GET', '/api/user/data/backup', { token: o.token }) },
  미리보기: { prepare: signedIn, start: (o) => () => api('POST', '/api/user/data/backup/preview', { token: o.token, form: file('backup.json', json, 'application/json') }) },
  복원: { prepare: previewed, start: (o) => () => api('POST', `/api/user/data/backup/${o.jobId}/restore`, { token: o.token, form: file('backup.json', json, 'application/json') }) },
}

for (const [name, { prepare, start }] of Object.entries(jobs)) {
  // 혼자 걸리는 시간. 이 시간을 4등분한 시점마다 겹친다
  const alone = []
  for (let i = 0; i < 3; i++) alone.push(must(await start(await prepare())(), 200).ms)
  const duration = [...alone].sort((a, b) => a - b)[1]
  const seen = { job: [], login: [], refresh: [], first: [], again: [] }
  const statuses = new Set()
  for (const fraction of [0.05, 0.25, 0.5, 0.75]) {
    for (let i = 0; i < 2; i++) {
      const owner = await prepare()
      const result = await during(owner, start(owner), duration * fraction)
      for (const key of Object.keys(seen)) if (result[key].status) { seen[key].push(result[key].ms); statuses.add(`${key} ${result[key].status}`) }
    }
  }
  console.log(`\n## ${name}  (혼자 ${stats(alone)})`)
  console.log(`겹쳤을 때 백업 요청 ${stats(seen.job)}`)
  if (!othersOnly) {
    console.log(`같은 계정 로그인 ${stats(seen.login)}`)
    console.log(`같은 계정 토큰 갱신 ${stats(seen.refresh)}`)
  }
  console.log(`다른 계정의 첫 로그인(제한 행 없음) ${stats(seen.first)}`)
  console.log(`다른 계정의 다시 로그인(제한 행 있음) ${stats(seen.again)}`)
  console.log(`응답: ${[...statuses].join(', ')}`)
}
