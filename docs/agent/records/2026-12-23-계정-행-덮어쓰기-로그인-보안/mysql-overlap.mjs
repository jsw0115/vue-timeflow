// 격리 개발 DB(MySQL)와 chat-local 백엔드에 겹치는 요청을 보내, users 행이 되돌려지는지·교착이 나는지·로그인 시간이 갈리는지 잰다.
// 사용: node mysql-overlap.mjs [overlap password login refresh revoke mixed timing]  (생략하면 전부). 시험 계정 ovl-*@example.test를 개발 DB에 만든다.
// login 묶음은 RUN-325의 동시 로그인 시나리오를 다시 만든 것이다(원본 스크립트는 저장소에 없다).
import { execFileSync } from 'node:child_process'

const BASE = process.env.BASE ?? 'http://127.0.0.1:8080'
const OLD = 'old-pass-123'
const NEXT = 'new-pass-456'
const run = Date.now().toString(36)
let seq = 0

const sql = (query) => execFileSync('docker', ['exec', 'timeflow-chat-mysql-1', 'mysql', '-uroot',
  `-p${process.env.CHAT_DEV_ROOT_PASSWORD ?? 'local-root-only'}`, '-N', '-B', 'timeflow_chat_dev', '-e', query],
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
const login = (email, password) => api('POST', '/api/auth/login', { body: { email, password } })
const newEmail = () => `ovl-${run}-${seq++}@example.test`
async function account() {
  const email = newEmail()
  const res = await api('POST', '/api/auth/signup', { body: { email, nickname: '겹침', password: OLD, agreeTerms: true, agreePrivacy: true } })
  if (res.status !== 201) throw new Error(`가입 실패 ${res.status} ${res.message}`)
  return email
}
async function signedIn() {
  const email = await account()
  const res = await login(email, OLD)
  if (res.status !== 200) throw new Error(`로그인 실패 ${res.status}`)
  return { email, ...res.data }
}
const state = (email) => {
  const [av, st, role] = sql(`SELECT auth_version, st, role FROM users WHERE email='${email}'`).split('\t')
  return { av: Number(av), st, role }
}
const changePassword = (token) => api('PUT', '/api/user/password', { token, body: { currentPassword: OLD, newPassword: NEXT } })
const alive = async (token) => (await api('GET', '/api/auth/me', { token })).status === 200
/** first를 먼저 보내고 offset ms 뒤에 second를 보낸다. 음수면 순서가 바뀐다. */
async function overlap(first, second, offset) {
  const late = (fn) => sleep(Math.abs(offset)).then(fn)
  return Promise.all(offset >= 0 ? [first(), late(second)] : [late(first), second()])
}
const tally = (list) => Object.entries(list.reduce((all, key) => ({ ...all, [key]: (all[key] ?? 0) + 1 }), {})).map(([k, v]) => `${k}×${v}`).join(' ')
const statusTally = (results) => tally(results.map((r) => r.status))

async function report(name, offsets, trial) {
  const before = deadlocks()
  const broken = []
  const seen = []
  for (const offset of offsets) {
    const result = await trial(offset)
    seen.push(result.status)
    if (result.broken.length) broken.push(`${offset}ms:${result.broken.join('+')}`)
  }
  console.log(`${broken.length ? '재현' : '재현 안 됨'} ${broken.length}/${offsets.length}  ${name}  [응답 ${tally(seen)}] 교착 ${deadlocks() - before}`)
  if (broken.length) console.log('      ' + broken.join(' | '))
}

/** 로그인(옛 비밀번호)과 다른 변경을 겹친다. 두 요청이 끝난 뒤의 행은 변경 결과를 지켜야 한다. */
const loginVersus = (change, expected) => async (offset) => {
  const user = await signedIn()
  const before = state(user.email)
  const [late, changed] = await overlap(() => login(user.email, OLD), () => change(user), offset)
  const after = state(user.email)
  const broken = []
  if (after.av !== before.av + 1) broken.push(`authVersion ${before.av}->${after.av}`)
  if (await alive(user.accessToken)) broken.push('변경 전 토큰이 살아 있음')
  broken.push(...await expected(after, late))
  return { status: `로그인 ${late.status}/변경 ${changed.status}`, broken }
}
/** 비밀번호 변경이 성공했으면 옛 비밀번호와 옛 토큰은 통하지 않아야 한다. */
async function passwordKept(user) {
  const broken = []
  if ((await login(user.email, OLD)).status === 200) broken.push('옛 비밀번호가 다시 통함')
  if ((await login(user.email, NEXT)).status !== 200) broken.push('새 비밀번호가 통하지 않음')
  if (await alive(user.accessToken)) broken.push('변경 전 토큰이 살아 있음')
  return broken
}

async function adminToken() {
  const user = await signedIn()
  sql(`UPDATE users SET role='ADMIN' WHERE email='${user.email}'`)
  return (await login(user.email, OLD)).data.accessToken
}

const suites = {
  async overlap() {
    const boss = await adminToken()
    const around = [-60, -30, 0, 10, 25, 40, 55, 70, 90, 120, 150]
    const narrow = [-6, -3, -1, 0, 1, 2, 3, 4, 6, 8, 12]
    const adminUser = (user, body) => api('PUT', `/api/admin/users/${user.userId}`, { token: boss, body })
    const saveProfile = (user) => api('PUT', '/api/user/profile', { token: user.accessToken, body: { nickname: '바뀜' } })
    // 비밀번호 변경은 계정을 잠근 채 해시를 두 번 계산하므로, 변경을 먼저 보내고 로그인을 늦춘다
    await report('로그인 × 비밀번호 변경', around, async (offset) => {
      const user = await signedIn()
      const before = state(user.email)
      const [changed, late] = await overlap(() => changePassword(user.accessToken), () => login(user.email, OLD), offset)
      const after = state(user.email)
      const broken = await passwordKept(user)
      if (late.status === 200 && await alive(late.data.accessToken)) broken.push('옛 비밀번호 로그인의 토큰이 살아 있음')
      if (after.av !== before.av + 1) broken.push(`authVersion ${before.av}->${after.av}`)
      return { status: `변경 ${changed.status}/로그인 ${late.status}`, broken }
    })
    await report('로그인 × 계정 정지', around, loginVersus(
      (user) => adminUser(user, { status: 'SUSPENDED' }),
      async (after, late) => [
        ...(after.st !== 'SUSPENDED' ? [`상태 ${after.st}`] : []),
        ...(late.status === 200 && await alive(late.data.accessToken) ? ['정지 뒤 로그인 토큰이 살아 있음'] : []),
      ]))
    await report('로그인 × 강제 로그아웃', around, loginVersus(
      (user) => api('POST', `/api/admin/users/${user.userId}/force-logout`, { token: boss }),
      async () => []))
    await report('로그인 × 권한 변경', around, loginVersus(
      (user) => api('PUT', `/api/admin/users/${user.userId}/roles`, { token: boss, body: { roles: ['ADMIN_CONTENT'] } }),
      async (after) => (after.role !== 'ADMIN' ? [`users.role ${after.role}`] : [])))
    await report('로그인 × 모든 기기 로그아웃', around, loginVersus(
      (user) => api('DELETE', '/api/user/sessions', { token: user.accessToken }),
      async () => []))
    for (const [name, save] of [
      ['프로필 저장 × 비밀번호 변경', saveProfile],
      ['관리자 닉네임 변경 × 비밀번호 변경', (user) => adminUser(user, { nickname: '바뀜' })],
    ]) {
      await report(name, around, async (offset) => {
        const user = await signedIn()
        const [changed, saved] = await overlap(() => changePassword(user.accessToken), () => save(user), offset)
        const broken = changed.status === 200 ? await passwordKept(user) : []
        return { status: `변경 ${changed.status}/저장 ${saved.status}`, broken }
      })
    }
    // 늦게 잠근 쪽이 옛 user_role을 보면 역할 행 없이 users.role만 ADMIN이 되고, 그런 계정은 최고 관리자로 본다
    await report('역할 모두 빼기 × 같은 역할 다시 주기', [...narrow, ...narrow, ...narrow], async (offset) => {
      const user = await signedIn()
      const roles = (list) => api('PUT', `/api/admin/users/${user.userId}/roles`, { token: boss, body: { roles: list } })
      await roles(['ADMIN_OPS'])
      const [removed, given] = await overlap(() => roles([]), () => roles(['ADMIN_OPS']), offset)
      const after = state(user.email)
      const rows = sql(`SELECT COUNT(*) FROM user_role WHERE user_id='${user.userId}'`)
      return { status: `빼기 ${removed.status}/주기 ${given.status}`, broken: after.role === 'ADMIN' && rows === '0' ? ['역할 행 없는 ADMIN'] : [] }
    })
    await report('프로필 저장 × 계정 정지', narrow, async (offset) => {
      const user = await signedIn()
      const [saved, suspended] = await overlap(() => saveProfile(user), () => adminUser(user, { status: 'SUSPENDED' }), offset)
      const after = state(user.email)
      return { status: `저장 ${saved.status}/정지 ${suspended.status}`, broken: after.st !== 'SUSPENDED' ? [`상태 ${after.st}`] : [] }
    })
  },

  async password() {
    const wrong = (user) => api('PUT', '/api/user/password', { token: user.accessToken, body: { currentPassword: 'wrong-pass-1', newPassword: NEXT } })
    const before = deadlocks()
    const seen = []
    for (let round = 0; round < 5; round++) {
      const users = []
      for (let i = 0; i < 8; i++) users.push(await signedIn())
      seen.push(...await Promise.all(users.map(wrong)))
    }
    console.log(`서로 다른 계정 8개의 동시 첫 오답 × 5: ${statusTally(seen)}  교착 ${deadlocks() - before}`)
    const beforeMixed = deadlocks()
    const mixed = []
    for (let round = 0; round < 4; round++) {
      const users = []
      for (let i = 0; i < 4; i++) { const user = await signedIn(); await wrong(user); users.push(user) }
      for (let i = 0; i < 4; i++) users.push(await signedIn())
      mixed.push(...await Promise.all(users.map(wrong)))
    }
    console.log(`제한 행 있음 4 + 없음 4 동시 오답 × 4: ${statusTally(mixed)}  교착 ${deadlocks() - beforeMixed}`)
    const one = await signedIn()
    const same = await Promise.all(Array.from({ length: 8 }, () => wrong(one)))
    const count = sql(`SELECT fail_cnt FROM login_throttle WHERE key_type='PASSWORD' AND key_val='${one.userId}'`)
    console.log(`한 계정의 동시 오답 8: ${statusTally(same)}  fail_cnt=${count}`)
    const ok = await signedIn()
    const changed = await changePassword(ok.accessToken)
    const rows = sql(`SELECT COUNT(*) FROM login_throttle WHERE key_type='PASSWORD' AND key_val='${ok.userId}'`)
    console.log(`성공만 한 계정: 변경 ${changed.status}, 제한 행 ${rows}개`)
  },

  async login() {
    const before = deadlocks()
    let passed = 0
    let total = 0
    const check = (name, ok, detail) => { total++; if (ok) passed++; else console.log(`      FAIL ${name}: ${detail}`) }
    const together = (emails, password = OLD) => Promise.all(emails.map((email) => login(email, password)))
    const all = (results, status) => results.every((r) => r.status === status)

    const different = []
    for (let round = 0; round < 6; round++) {
      const emails = []
      for (let i = 0; i < 10; i++) emails.push(await account())
      different.push(...await together(emails))
    }
    check('서로 다른 계정 10개 × 6', all(different, 200), statusTally(different))
    const one = []
    for (let round = 0; round < 3; round++) one.push(...await together(Array(10).fill(await account())))
    check('한 계정 10 × 3', all(one, 200), statusTally(one))
    const mixed = []
    for (let round = 0; round < 4; round++) {
      const emails = []
      for (let i = 0; i < 6; i++) emails.push((await signedIn()).email)
      for (let i = 0; i < 6; i++) emails.push(await account())
      mixed.push(...await together(emails))
    }
    check('제한 행 있음 6 + 없음 6 × 4', all(mixed, 200), statusTally(mixed))
    const fresh = newEmail()
    const four = await together(Array(4).fill(fresh), 'wrong-pass-1')
    check('새 이메일 동시 오답 4', all(four, 401), statusTally(four))
    const then = []
    for (let i = 0; i < 4; i++) then.push((await login(fresh, 'wrong-pass-1')).status)
    check('이어서 오답 4', then.join() === '401,403,403,403', then.join())
    const twelve = await together(Array(12).fill(newEmail()), 'wrong-pass-1')
    const count = (status) => twelve.filter((r) => r.status === status).length
    check('새 이메일 동시 오답 12', count(401) === 5 && count(403) === 7, statusTally(twelve))
    console.log(`동시 로그인 ${passed}/${total} 묶음 통과 (다른 계정 ${statusTally(different)} · 한 계정 ${statusTally(one)} · 섞음 ${statusTally(mixed)})  교착 ${deadlocks() - before}`)
  },

  /** 토큰 갱신은 토큰 행을 바꾼 뒤 새 토큰을 넣으며 users를 잠근다(FK). 계정 변경은 users를 잠근 뒤 토큰 행을 바꾼다. */
  async refresh() {
    const boss = await adminToken()
    const offsets = [-70, -55, -40, -25, -10, -3, 0, 3]
    for (const [name, change] of [
      ['비밀번호 변경', (user) => changePassword(user.accessToken)],
      ['강제 로그아웃', (user) => api('POST', `/api/admin/users/${user.userId}/force-logout`, { token: boss })],
    ]) {
      const before = deadlocks()
      const seen = []
      for (const offset of offsets) {
        const user = await signedIn()
        const [refreshed, changed] = await overlap(() => api('POST', '/api/auth/refresh', { body: { refreshToken: user.refreshToken } }), () => change(user), offset)
        seen.push(`갱신 ${refreshed.status}/변경 ${changed.status}`)
      }
      console.log(`토큰 갱신 × ${name} ${offsets.length}회: ${tally(seen)}  교착 ${deadlocks() - before}`)
    }
  },

  /** 토큰 행을 바꾸는 요청(로그아웃·세션 하나 삭제)과 갱신의 잠금 순서. 창이 몇 ms라 여러 번 겹친다. */
  async revoke() {
    for (const [name, send] of [
      ['로그아웃', async (user) => () => api('POST', '/api/auth/logout', { body: { refreshToken: user.refreshToken } })],
      ['세션 하나 삭제', async (user) => {
        const session = (await api('GET', '/api/user/sessions', { token: user.accessToken })).data[0]
        return () => api('DELETE', `/api/user/sessions/${session.id}`, { token: user.accessToken })
      }],
    ]) {
      const before = deadlocks()
      const seen = []
      for (let round = 0; round < 25; round++) {
        const users = []
        for (let i = 0; i < 4; i++) { const user = await signedIn(); users.push([user, await send(user)]) }
        const offset = (round % 7) - 2
        seen.push(...(await Promise.all(users.map(([user, revoke]) =>
          overlap(() => api('POST', '/api/auth/refresh', { body: { refreshToken: user.refreshToken } }), revoke, offset)))).flat())
      }
      console.log(`토큰 갱신 × ${name} ${seen.length / 2}쌍: ${statusTally(seen)}  교착 ${deadlocks() - before}`)
    }
  },

  /** 잠금 순서 확인: 한 계정에 로그인·갱신·비밀번호 변경·프로필 저장·관리자 변경을 한꺼번에 보내고, 여러 계정이 동시에 그렇게 한다. */
  async mixed() {
    const boss = await adminToken()
    const before = deadlocks()
    const seen = []
    for (let round = 0; round < 6; round++) {
      const users = []
      for (let i = 0; i < 6; i++) users.push(await signedIn())
      seen.push(...await Promise.all(users.flatMap((u, i) => {
        const change = [
          () => changePassword(u.accessToken),
          () => api('POST', `/api/admin/users/${u.userId}/force-logout`, { token: boss }),
          () => api('PUT', `/api/admin/users/${u.userId}/roles`, { token: boss, body: { roles: ['ADMIN_CONTENT'] } }),
          () => api('PUT', `/api/admin/users/${u.userId}`, { token: boss, body: { status: 'SUSPENDED' } }),
          () => api('DELETE', '/api/user/sessions', { token: u.accessToken }),
          () => changePassword(u.accessToken),
        ][i]
        const refresh = () => api('POST', '/api/auth/refresh', { body: { refreshToken: u.refreshToken } })
        return [
          login(u.email, OLD), refresh(), login(u.email, 'wrong-pass-1'),
          api('PUT', '/api/user/profile', { token: u.accessToken, body: { nickname: `섞음${round}` } }),
          change(), refresh(),
        ]
      })))
    }
    console.log(`섞은 요청 ${seen.length}건: ${statusTally(seen)}  교착 ${deadlocks() - before}`)
  },

  async timing() {
    const known = []
    for (let i = 0; i < 40; i++) known.push(await account())
    const measure = async (email) => {
      const start = process.hrtime.bigint()
      const res = await login(email, 'wrong-pass-1')
      if (res.status !== 401) throw new Error(`예상과 다른 응답 ${res.status}`)
      return { ms: Number(process.hrtime.bigint() - start) / 1e6, message: res.message }
    }
    for (let i = 0; i < 5; i++) await measure(newEmail())
    const times = { 있는: [], 없는: [] }
    const messages = new Set()
    for (const email of known) {
      for (const [kind, target] of [['있는', email], ['없는', newEmail()]]) {
        const result = await measure(target)
        times[kind].push(result.ms)
        messages.add(result.message)
      }
    }
    for (const [kind, list] of Object.entries(times)) {
      list.sort((a, b) => a - b)
      const at = (p) => list[Math.floor((list.length - 1) * p)].toFixed(1)
      console.log(`${kind} 이메일 오답 ${list.length}회: 중앙값 ${at(0.5)}ms, p10 ${at(0.1)}ms, p90 ${at(0.9)}ms`)
    }
    console.log(`응답 문구 ${messages.size}종: ${[...messages].join(' / ')}`)
  },
}

const wanted = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(suites)
for (const name of wanted) {
  console.log(`\n## ${name}`)
  await suites[name]()
}
