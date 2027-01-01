// 가짜 서버가 일정 나누기(POST /api/schedules/{id}/split)에 실제 서버와 같은 규칙으로 답하게 한다.
import { splitRecurrence } from '../../src/utils/recurrence.mjs'

/** rows는 id → 행(version 포함), keys는 멱등 키 → 처음 요청이다. nextId()로 새 일정의 id를 받는다. [상태 코드, 본문]을 준다. */
export function answerSplit({ rows, keys, id, key, body, nextId }) {
  const request = JSON.stringify([id, body]), first = key && keys.get(key), row = rows.get(id)
  if (first) return first.request === request ? [201, { original: row ?? null, tail: rows.get(first.tail) ?? null }] : [409]
  if (!row) return [404]
  if (body.version !== row.version) return [409]
  const split = splitRecurrence(row, body.date)
  if (!split) return [400]
  const original = { ...row, recurrence: split.head, version: row.version + 1 }, tail = { ...body.tail, id: nextId(), version: 1 }
  rows.set(id, original)
  rows.set(tail.id, tail)
  if (key) keys.set(key, { request, tail: tail.id })
  return [201, { original, tail }]
}
