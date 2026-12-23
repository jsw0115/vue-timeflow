// 브라우저 확인용 방장·멤버 계정과 그룹을 격리 개발 DB에 만들고 JSON을 출력한다.
const BASE = 'http://127.0.0.1:8080', PASSWORD = 'team-pass-123', run = Date.now().toString(36)
const api = async (method, path, token, body) => {
  const res = await fetch(BASE + path, { method, headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) }, body: body && JSON.stringify(body) })
  const json = await res.json().catch(() => null)
  if (res.status >= 300) throw new Error(`${path} ${res.status} ${json?.message}`)
  return json?.data
}
const account = async (tag, nickname) => {
  const email = `ui-${tag}-${run}@example.test`
  await api('POST', '/api/auth/signup', null, { email, nickname, password: PASSWORD, agreeTerms: true, agreePrivacy: true })
  const data = await api('POST', '/api/auth/login', null, { email, password: PASSWORD })
  return { email, id: data.userId, token: data.accessToken }
}
const owner = await account('owner', '방장 지수'), member = await account('member', '멤버 하늘')
const group = await api('POST', '/api/share/groups', owner.token, { title: '해커톤 팀', description: '화면 확인용' })
await api('POST', `/api/share/groups/${group.id}/members`, owner.token, { userId: member.id })
await api('POST', `/api/share/groups/${group.id}/join`, member.token, {})
console.log(JSON.stringify({ owner: owner.email, member: member.email, password: PASSWORD, group: group.id }))
