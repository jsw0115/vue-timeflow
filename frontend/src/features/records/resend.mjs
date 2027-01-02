// 결과를 모르는 생성의 키와 본문을 자리별로 기억했다가, 다음 저장 때 그것부터 같은 키로 다시 보내 하나만 생기게 한다(DEC-339).
import { uuid } from '../../utils/uuid.mjs'

/** 서버가 반영하지 않은 것이 확실한 실패(notApplied, 4xx). 계정이 바뀌어 버린 답은 원래 오류(cause)로 본다. */
function notTaken(error) {
  const why = error.kind === 'stale' ? error.cause ?? error : error
  return Boolean(why.notApplied) || (why.status >= 400 && why.status < 500)
}
/**
 * 던져진 저장을 useKeptDraft의 finish()에 줄 결과로 가른다. 던지지 않았으면 부르는 쪽이 'saved'를 준다.
 * 키로 보낸 저장(keyed)은 처음 요청만 성공했을 수 있어 'saved'로 보지 않는다. 고친 것이 없으면 settleKept가 지운다.
 */
export function saveResult(error, { keyed = false } = {}) {
  // 오류가 없으면 앞 저장이 끝나지 않아 보내지 않은 것이다(createSaveState의 busy)
  if (!error || notTaken(error)) return 'refused'
  return error.saved && !keyed ? 'saved' : 'unknown'
}
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b)
// 화면이 본문을 고쳐도 보낸 것은 그대로 둔다
const copy = (body) => JSON.parse(JSON.stringify(body))

const failed = (more) => Object.assign(new Error('저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.'), more)
/** 서버는 제목·이름의 앞뒤 공백을 지우고(FeatureInput), 빈 값은 그대로 두거나 지우거나 null로 바꾼다. 어느 쪽이든 같은 값으로 읽는다. */
const at = (body, key) => (['title', 'name'].includes(key) ? String(body[key] ?? '').trim() : body[key] ?? '')
/**
 * toBody는 저장소의 것으로, 화면 값과 서버가 준 기록을 같은 요청 본문 모양으로 바꾼다. 그 모양으로만 견준다.
 */
export function createResender(toBody, { newKey = uuid } = {}) {
  // 자리(slot) → { key, body, edited, unsure, tried, busy }. edited는 고치기를 보낸 적이 있음, unsure는 이 키의 결과를 모른 적이 있음, tried는 반영됐을 수 있는 고쳐 보낸 본문들이다
  const slots = new Map()
  const match = (a, b, skip = () => false) => {
    const x = toBody(a), y = toBody(b)
    return Object.keys({ ...x, ...y }).every((key) => equal(at(x, key), at(y, key)) || skip(y, key))
  }
  /** 두 본문이 다시 고칠 것 없이 같은가. */
  const same = (a, b) => match(a, b)
  /**
   * 서버의 기록(row)이 본문대로인가. 본문에 아예 없는 칸은 서버가 채우므로(할 일의 소요 시간, 메모의 날짜) 보지 않는다.
   * 값만 없는 칸은 고칠 때 기록의 값을 지우므로 견준다. 기억한 본문은 JSON 사본이라 그런 칸이 빠져 있어 지금 본문(now)의 칸도 함께 본다.
   */
  const holds = (row, body, now = body) => match(row, body, (sent, key) => sent[key] === undefined && !(key in body) && !(key in now))

  /**
   * 새 기록을 만든다. send(본문, 키)가 만들고, 앞서 결과를 모른 것이 있으면 그 키와 본문을 먼저 보낸다.
   * 그 뒤에 본문을 고쳤으면 amend(처음 결과, 지금 본문, 처음 본문)로 맞춘다. 실패하면 다음 저장에서도 amend까지 한다.
   * forget(오류, 처음 본문)이 참이면 처음 것은 만들어지지 않았다고 보고 새 키로 지금 본문을 보낸다.
   * fresh(처음 본문, 지금 본문)가 참이면 다른 입력이다. 처음 것을 다시 보내지 않고 새 키로 지금 본문만 보낸다.
   * record(결과, 지금 본문)는 결과에서 만든 기록을 꺼낸다. 만든 뒤(version 1) 다른 곳에서 바뀐 기록은 고치지 않고 잊은 뒤 changed를 단 실패를 던진다.
   * 그 실패의 made는 만든 때의 version으로 돌린 기록이다. 화면이 이것을 기준으로 고치기로 바꾸면 다음 저장에서 비교 화면이 뜬다.
   */
  async function run(slot, body, options) {
    const { send, amend, forget = (error) => [400, 404].includes(error.status), fresh = () => false, record = (result) => result } = options
    const before = slots.get(slot)
    if (before?.busy) throw failed({ kind: 'busy' })
    const again = before && !fresh(before.body, body) ? before : null
    const sent = again ?? { key: newKey(), body: copy(body), edited: false, unsure: false }
    // 다시 보내는 사이 이 자리를 비우거나 새 요청이 차지했으면 건드리지 않는다
    const done = () => { if (slots.get(slot) === sent) slots.delete(slot) }
    slots.set(slot, sent)
    sent.busy = true
    try {
      let result
      try {
        result = await send(sent.body, sent.key)
      } catch (error) {
        if (!again) { if (notTaken(error)) done(); else sent.unsure = true; throw error }
        if (!forget(error, sent.body)) throw error
        done()
        return await run(slot, body, options)
      }
      if (again && (sent.edited || !same(sent.body, body))) {
        // 고치기가 반영됐는지 모른 채 입력을 처음 내용으로 되돌려도 다시 고친다
        sent.edited = true
        const row = record(result, body), changed = row.version > 1
        // 내가 보낸 고치기로 바뀐 것이면 이어서 고친다
        const mine = changed && sent.tried?.find((one) => holds(row, one, body))
        if (changed && !mine && !holds(row, body)) { done(); throw failed({ kind: 'server', changed: true, made: { ...row, version: 1 } }) }
        if (!changed || (mine && !same(mine, body))) result = await attempt(sent, body, () => amend(result, body, sent.body))
      }
      done()
      return result
    } finally { sent.busy = false }
  }

  /** 고치기를 보낸다. 결과를 모르면 다음에 알아보게 본문을 남기고, 이번에 처음 보낸 것이 거절됐으면 뺀다. */
  async function attempt(sent, body, amend) {
    const tried = sent.tried ?? []
    if (!tried.some((one) => same(one, body))) sent.tried = [...tried, copy(body)]
    try { return await amend() } catch (error) {
      if (notTaken(error)) sent.tried = tried
      throw error
    }
  }

  return {
    run,
    /** 이 자리에서 보내는 중이거나 결과를 모르는 요청. 없으면 null이다. edited는 지금 본문이 보낸 것과 다르다는 뜻이다. */
    pending(slot, body) {
      const sent = slots.get(slot)
      return sent ? { key: sent.key, body: sent.body, edited: sent.edited || !same(sent.body, body), unsure: sent.unsure, ...(sent.tried?.length && { tried: sent.tried }) } : null
    },
    /** 보관했던 pending을 되돌린다. 보내는 중에 보관한 것도 결과를 모르므로 다음 저장이 먼저 다시 보낸다. */
    restore(slot, { key, body, edited, tried }) { slots.set(slot, { key, body: copy(body), edited: Boolean(edited), unsure: true, tried: tried && copy(tried) }) },
    /** 자리를 비운다. 잊은 요청의 결과를 몰랐으면 true다. */
    clear(slot) {
      const sent = slots.get(slot)
      slots.delete(slot)
      return Boolean(sent && (sent.unsure || sent.busy))
    },
  }
}

/** 저장소 하나에 새 기록을 만드는 보내기. 화면은 create(자리, 화면 값)만 부른다. */
export function createSender(store) {
  const sender = createResender(store.toBody)
  return { ...sender, create: (slot, body) => sender.run(slot, body, { send: (sent, idempotencyKey) => store.create(sent, { idempotencyKey }), amend: (row, now) => store.update(row, now) }) }
}
