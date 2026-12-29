// 서버 기록의 조회·생성·수정·삭제·상태 명령을 한곳에서 처리하고, 응답의 version을 다음 요청에 그대로 보낸다(PR-07, UF-80).
import { settleKept } from '../auth/keptDrafts.mjs'

/** 실패를 화면이 다르게 다룰 종류로 나눈다. 409는 다른 곳에서 바뀜, 400은 입력 확인, 상태 코드가 없으면 연결 실패다. 409인데 최신 값을 못 읽었으면 호출한 쪽이 'unread'로 바꾼다. */
export function errorKind(error) {
  const status = error?.status
  if (status === 409) return 'conflict'
  if (status === 400) return 'invalid'
  if (status === 404) return 'notFound'
  if (status == null || status === 0) return 'network'
  return 'server'
}

// 서버는 최근에 만든 순서로 100건씩 준다. 읽는 사이 앞쪽 행이 지워지면 total이 줄고, 새 행이 들어오면 total이 늘거나 같은 행이 다시 온다. 그러면 처음부터 다시 읽는다(IMP-045, IMP-049)
// 첫 쪽 안에서 지워지고 더해지면 total과 쪽 경계가 그대로라, 여러 쪽을 읽었으면 끝에 첫 쪽을 한 번 더 본다(새 행은 첫 쪽에 온다)
// shortcut: 두 번까지만 다시 읽고, 그래도 겹치면 마지막에 읽은 목록을 준다(겹친 수만큼 다음 읽기까지 안 보이거나 지운 행이 남을 수 있다). 문제가 되면 커서 페이지로 바꾼다
// shortcut: maxPages쪽까지만 읽는다. 기본 1000쪽(10만 건)은 total이 계속 늘어나는 응답에서도 끝나게 하는 상한이고, 목록이 그만큼 커지면 커서 페이지로 바꾼다
export async function readAllPages(request, path, { maxPages = 1000, retries = 2 } = {}) {
  const rows = new Map(), read = (page) => request(`${path}?page=${page}&size=100`)
  const ids = (result) => (result?.items ?? []).map((row) => row.id).join()
  let total = 0, first = '', pages = 0
  for (let page = 0; page < maxPages; page++) {
    const result = await read(page)
    if (page === 0) first = ids(result)
    pages++
    const items = result?.items ?? [], before = total
    total = result?.total ?? 0
    for (const row of items) rows.set(row.id, row)
    // 끝은 받은 위치로 판단한다. 고유 행 수로 보면 같은 행만 오는 응답에서 끝나지 않는다
    const end = !items.length || page * 100 + items.length >= total
    const changed = (page > 0 && total !== before) || (end && rows.size < total)
    if (changed && retries > 0) return readAllPages(request, path, { maxPages, retries: retries - 1 })
    if (end) break
  }
  if (pages > 1 && retries > 0 && ids(await read(0)) !== first) return readAllPages(request, path, { maxPages, retries: retries - 1 })
  return { items: [...rows.values()], total }
}

/**
 * request는 features/auth/apiRequest.js처럼 성공 응답의 data를 돌려주고 실패면 status를 담아 던지는 함수다.
 * 기록 API 규칙은 PUT 본문 version, DELETE·상태 명령 ?version=이다. 생성 요청에는 version을 보내지 않는다.
 * paged는 목록이 { items, total } 페이지로 오는 API(feature_record 계열, 한 번에 최대 100건)다. 끝까지 모아 배열로 돌려준다.
 * 생성에 idempotencyKey를 주면 Idempotency-Key 헤더로 보내, 같은 키로 다시 보내도 서버가 처음 만든 기록을 돌려준다(Q-13).
 */
export function createRecordClient({ request, path, paged = false }) {
  const item = (id) => `${path}/${encodeURIComponent(id)}`
  const versioned = (url, record) => `${url}?version=${encodeURIComponent(record.version)}`
  // 서버가 409로 거절했는데 최신 값을 못 읽은 기록의 version. 같은 version은 다시 보내도 거절되므로 최신 값부터 읽는다
  let rejected = new Map()
  const unread = (record) => rejected.has(record?.id) && rejected.get(record.id) === record.version
  async function call(run, record) {
    const id = record?.id, mine = rejected
    try {
      if (unread(record)) throw Object.assign(new Error('다른 곳에서 먼저 고쳤어요.'), { status: 409 })
      return await run()
    } catch (error) {
      error.kind = errorKind(error)
      // 충돌이면 비교 화면에 쓸 최신 서버 값을 함께 준다. 자동으로 덮어쓰지 않는다(UF-84)
      if (error.kind === 'conflict' && id != null) {
        mine.delete(id)
        try { error.latest = await request(item(id)) } catch (cause) {
          error.latest = null
          error.kind = errorKind(cause) === 'notFound' ? 'notFound' : 'unread'
          if (error.kind === 'unread') mine.set(id, record.version)
        }
      }
      throw error
    }
  }
  /** 새 기록을 만드는 요청. 키를 붙이면 같은 키로 다시 보내도 서버가 처음 만든 결과를 돌려준다. */
  async function make(url, body, idempotencyKey) {
    const startedAt = Date.now()
    const saved = await request(url, { method: 'POST', body: JSON.stringify(body), ...(idempotencyKey ? { headers: { 'Idempotency-Key': idempotencyKey } } : {}) })
    // 계정이 바뀌어 부른 쪽이 답을 버려도, 저장된 것은 보관분에서 지운다
    if (idempotencyKey) settleKept(idempotencyKey, startedAt)
    return saved
  }
  return {
    list: () => call(async () => (paged ? (await readAllPages(request, path)).items : request(path))),
    get: (id) => call(() => request(item(id))),
    create: ({ version, ...body }, { idempotencyKey } = {}) => call(() => make(path, body, idempotencyKey)),
    /** 한 기록을 둘로 나눈다(DEC-338). body.version이 기준이라 다시 보낼 때는 처음 보낸 version이 그대로 나간다. */
    async split(record, body, { idempotencyKey } = {}) {
      try {
        return await call(() => make(`${item(record.id)}/split`, body, idempotencyKey), { id: record.id, version: body.version })
      } catch (error) {
        // 이 경로가 없는 서버도 404로 답한다. 원본을 다시 읽어 없을 때만 지워진 것이다
        if (error.status === 404 && !(await request(item(record.id)).then(() => false, (cause) => errorKind(cause) === 'notFound'))) error.kind = 'server'
        throw error
      }
    },
    update: (record, body) => call(() => request(item(record.id), { method: 'PUT', body: JSON.stringify({ ...body, version: record.version }) }), record),
    remove: (record) => call(() => request(versioned(item(record.id), record), { method: 'DELETE' }), record),
    command: (record, action, method = 'PATCH') => call(() => request(versioned(`${item(record.id)}/${action}`, record), { method }), record),
    /** 이 version이 거절됐는데 최신 값을 아직 못 읽었는가. */
    unread,
    /** 계정이 바뀌면 부른다. 회고처럼 ID가 날짜인 기록은 다음 계정과 ID가 겹친다. 늦게 끝난 앞 계정 요청은 버려진 목록에 적힌다. */
    forgetRejected() { rejected = new Map() },
  }
}
