// 실제 기록 API를 흉내 낸다. 계정마다 진행 중 기록 하나와 끝낸 기록을 갖고, 끝내기·되돌리기에 version을 올린다.
export const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

/**
 * fail: { reopen | finish | start | read } 값이 있으면 그 요청이 실패한다. 'network'는 응답 없음, { status, message }는 서버의 거절이다.
 * lose: true면 되돌리기를 저장한 뒤 응답만 잃는다.
 */
export function fakeServer(session) {
  const server = { current: 0, starts: 0, reopens: 0, active: {}, done: {}, gate: {}, finished: [], fail: {}, lose: false }
  const json = (data, status = 200, message) => ({ status, ok: status < 400, json: async () => ({ success: status < 400, data, message }) })
  const refuse = (kind) => {
    const fail = server.fail[kind]
    if (fail === 'network') throw new TypeError('Failed to fetch')
    return fail && json(null, fail.status, fail.message)
  }
  globalThis.fetch = async (url, options = {}) => {
    const user = session.userId, done = server.done[user] ??= []
    if (url.endsWith('/api/planner/recordings/current')) {
      server.current += 1
      // 응답 내용은 요청한 순간의 서버 상태다(늦게 도착해도)
      const snapshot = server.active[user] ?? null
      await server.gate[user]
      return refuse('read') ?? json({ active: snapshot, serverTime: new Date(Date.now() + (server.ahead ?? 0)).toISOString() })
    }
    if (url.endsWith('/api/planner/recordings') && (options.method ?? 'GET') === 'GET') return refuse('read') ?? json([server.active[user], ...done].filter(Boolean))
    if (url.endsWith('/finish')) {
      const refused = refuse('finish'); if (refused) return refused
      const open = server.active[user], { endedAt } = JSON.parse(options.body)
      const row = { ...open, state: 'COMPLETED', endedAt, version: open.version + 1, ...(open.pauses ? { pauses: open.pauses.map((pause) => ({ ...pause, to: pause.to ?? endedAt })) } : {}) }
      server.active[user] = null; done.unshift(row); server.finished.push(row.id)
      return json(row)
    }
    if (url.endsWith('/reopen')) {
      server.reopens += 1
      const refused = refuse('reopen'); if (refused) return refused
      const { endedAt, ...row } = done.shift(), last = row.pauses?.[row.pauses.length - 1]
      const paused = last?.to === endedAt
      server.active[user] = { ...row, version: row.version + 1, state: paused ? 'PAUSED' : 'RUNNING', ...(paused ? { pauses: [...row.pauses.slice(0, -1), { from: last.from }] } : {}) }
      if (server.lose) throw new TypeError('Failed to fetch')
      return json(server.active[user])
    }
    if (url.endsWith('/api/planner/recordings/start')) {
      server.starts += 1
      const refused = refuse('start'); if (refused) return refused
      const body = JSON.parse(options.body)
      return json(server.active[user] = { id: body.requestId, title: body.title, state: 'RUNNING', startedAt: new Date().toISOString(), version: 1 })
    }
    return json(null, 404)
  }
  return server
}
