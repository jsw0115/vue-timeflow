// 프록시 뒤에서 닫힌 채팅 창이 정리되는지 센다(IMP-067 (2)(6)). 사용: node proxy-check.mjs http://127.0.0.1:18081 [...]
import http from 'node:http'

const PASSWORD = 'old-pass-123', run = Date.now().toString(36)
const sleep = (ms) => new Promise((done) => setTimeout(done, ms))
async function post(base, path, body) {
  const res = await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const json = await res.json().catch(() => null)
  return { status: res.status, data: json?.data, message: json?.message }
}
async function person(base, name) {
  const email = `px-${run}-${name}@example.test`
  const signup = await post(base, '/api/auth/signup', { email, nickname: name, password: PASSWORD, agreeTerms: true, agreePrivacy: true })
  if (signup.status !== 201) throw new Error(`가입 실패 ${signup.status} ${signup.message}`)
  return (await post(base, '/api/auth/login', { email, password: PASSWORD })).data.accessToken
}
const open = (base, token) => new Promise((done, fail) => {
  const started = Date.now()
  const req = http.get(base + '/api/chat/events', { headers: { Authorization: `Bearer ${token}`, Accept: 'text/event-stream' }, agent: false }, (res) => {
    res.once('data', () => { clearTimeout(limit); done({ status: res.statusCode, ms: Date.now() - started, close: () => req.destroy() }) })
    res.on('error', () => {})
  })
  const limit = setTimeout(() => { req.destroy(); done({ status: '응답없음', ms: 10000, close: () => {} }) }, 10000)
  req.on('error', (error) => { clearTimeout(limit); fail(error) })
})
const tally = (list) => Object.entries(list.reduce((all, key) => ({ ...all, [key]: (all[key] ?? 0) + 1 }), {})).map(([k, v]) => `${k}×${v}`).join(' ')

for (const [index, base] of process.argv.slice(2).entries()) {
  const full = [], after = [], together = [], first = []
  for (let n = 0; n < 5; n++) {
    const token = await person(base, `p${index}-${n}`), windows = []
    for (let i = 0; i < 5; i++) windows.push(await open(base, token))
    first.push(...windows.map((w) => (w.ms < 2000 ? '2초 안' : '늦음')))
    const sixth = await open(base, token); sixth.close(); full.push(sixth.status)
    windows.forEach((w) => w.close())
    const again = await open(base, token); after.push(again.status); again.close()
    await sleep(500)
    const five = []
    for (let i = 0; i < 5; i++) five.push(await open(base, token))
    five.forEach((w) => w.close())
    const burst = await Promise.all([0, 1, 2].map((i) => sleep(i * 60).then(() => open(base, token))))
    together.push(...burst.map((w) => w.status)); burst.forEach((w) => w.close())
    await sleep(500)
  }
  console.log(`${base}\n  첫 신호 [${tally(first)}]\n  열린 5개 뒤 여섯째(429) [${tally(full)}]\n  닫은 바로 뒤(200) [${tally(after)}]\n  닫은 뒤 3개가 함께(200) [${tally(together)}]`)
}
