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
  if (notTaken(error)) return 'refused'
  return error.saved && !keyed ? 'saved' : 'unknown'
}
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b)
// 화면이 본문을 고쳐도 보낸 것은 그대로 둔다
const copy = (body) => JSON.parse(JSON.stringify(body))

const failed = (more) => Object.assign(new Error('저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.'), more)
/** 서버가 준 기록에서 본문에 있는 칸만 꺼낸다. */
const madeFrom = (row, body) => ({ version: row?.version, body: Object.fromEntries(Object.keys(body).map((key) => [key, row?.[key]])) })
/** same(보낸 본문, 지금 본문)은 다시 고칠 것이 없는지 가른다. */
export function createResender({ newKey = uuid, same = equal } = {}) {
  // 자리(slot) → { key, body, edited, unsure, tried, busy }. edited는 고치기를 보낸 적이 있음, unsure는 이 키의 결과를 모른 적이 있음, tried는 마지막에 고쳐 보낸 본문이다
  const slots = new Map()

  /**
   * 새 기록을 만든다. send(본문, 키)가 만들고, 앞서 결과를 모른 것이 있으면 그 키와 본문을 먼저 보낸다.
   * 그 뒤에 본문을 고쳤으면 amend(처음 결과, 지금 본문, 처음 본문)로 맞춘다. 실패하면 다음 저장에서도 amend까지 한다.
   * forget(오류, 처음 본문)이 참이면 처음 것은 만들어지지 않았다고 보고 새 키로 지금 본문을 보낸다.
   * fresh(처음 본문, 지금 본문)가 참이면 다른 입력이다. 처음 것을 다시 보내지 않고 새 키로 지금 본문만 보낸다.
   * made(결과, 지금 본문)는 받은 기록의 { version, body }다. 만든 뒤(version 1) 다른 곳에서 바뀐 기록은 고치지 않고 잊은 뒤 changed를 단 실패를 던진다.
   */
  async function run(slot, body, options) {
    const { send, amend, forget = (error) => [400, 404].includes(error.status), fresh = () => false, made = madeFrom } = options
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
        const now = made(result, body), changed = now.version > 1
        if (!changed || !same(now.body, body)) {
          // 내가 보낸 고치기(tried)로 바뀐 것이면 이어서 고친다
          if (changed && !(sent.tried && same(now.body, sent.tried))) { done(); throw failed({ kind: 'server', changed: true }) }
          sent.tried = copy(body)
          result = await amend(result, body, sent.body)
        }
      }
      done()
      return result
    } finally { sent.busy = false }
  }

  return {
    run,
    /** 이 자리에서 보내는 중이거나 결과를 모르는 요청. 없으면 null이다. edited는 지금 본문이 보낸 것과 다르다는 뜻이다. */
    pending(slot, body) {
      const sent = slots.get(slot)
      return sent ? { key: sent.key, body: sent.body, edited: sent.edited || !same(sent.body, body), unsure: sent.unsure, ...(sent.tried && { tried: sent.tried }) } : null
    },
    /** 보관했던 pending을 되돌린다. 보내는 중에 보관한 것도 결과를 모르므로 다음 저장이 먼저 다시 보낸다. */
    restore(slot, { key, body, edited, tried }) { slots.set(slot, { key, body: copy(body), edited: Boolean(edited), unsure: true, tried: tried && copy(tried) }) },
    clear: (slot) => { slots.delete(slot) },
  }
}
