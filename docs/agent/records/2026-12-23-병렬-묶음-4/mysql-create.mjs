// 실제 MySQL에서, 없는 일지를 옛 version으로 저장하는 요청(A)과 새로 만드는 요청(B)을 겹친다. 성공한 B의 내용이 이력 없이 사라지면 안 된다(IMP-061 (9) 뒤의 리뷰 지적).
// 사용: BASE=http://127.0.0.1:8080 UI_PASSWORD=<8자 이상> node mysql-create.mjs [반복 횟수=300]
const BASE = process.env.BASE ?? 'http://127.0.0.1:8080', rounds = Number(process.argv[2] ?? 300), password = process.env.UI_PASSWORD
const sleep = (ms) => new Promise((done) => setTimeout(done, ms))
let token
async function api(method, path, body) {
  const res = await fetch(BASE + path, { method, headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) }, body: body && JSON.stringify(body) })
  return { status: res.status, data: (await res.json().catch(() => null))?.data }
}
const email = `ui4-create-${Date.now().toString(36)}@example.test`
await api('POST', '/api/auth/signup', { email, nickname: '겹침', password, agreeTerms: true, agreePrivacy: true })
token = (await api('POST', '/api/auth/login', { email, password })).data.accessToken
const log = (title, version) => ({ items: [{ id: 'i1', projectId: 'p1', projectName: '예약', sub: '', title, details: [], status: 'done', excluded: false }], shares: [], ...(version && { version }) })
const seen = {}; let lost = 0
for (let i = 0; i < rounds; i++) {
  const date = new Date(Date.UTC(2025, 0, 1 + i)).toISOString().slice(0, 10), path = `/api/work/logs/${date}`, gap = (i % 9) - 4
  const [a, b] = await Promise.all([sleep(Math.max(0, gap)).then(() => api('PUT', path, log('A', 1))), sleep(Math.max(0, -gap)).then(() => api('PUT', path, log('B')))])
  const days = (await api('GET', `/api/work/days?from=${date}&to=${date}`)).data
  if (i === 0) console.log('읽은 모양', JSON.stringify(days).slice(0, 260))
  const title = JSON.stringify(days).match(/"title":"([AB])"/)?.[1]
  if (!title) throw new Error('저장한 일지를 읽지 못했다: ' + JSON.stringify(days).slice(0, 300))
  const kept = ((await api('GET', `${path}/history`)).data ?? []).map((row) => row.log.items[0].title)
  if (b.status === 200 && title !== 'B' && !kept.includes('B') || a.status === 200 && title !== 'A' && !kept.includes('A')) lost++
  const key = `A ${a.status} B ${b.status} 마지막 ${title} 이력 [${kept}]`; seen[key] = (seen[key] ?? 0) + 1
}
console.log(`${BASE} 성공한 내용이 이력 없이 사라짐 ${lost}/${rounds}`); console.log(seen)
