// 타임라인과 계획 시트가 같이 쓰는 저장 한 길: 보내기 직전의 최신 원본에 시각만 덮고, 결과를 화면이 다룰 종류로 나눈다(DEC-376·377).
import { errorKind } from '../records/recordClient.mjs'
import { hhmm } from './reschedule.mjs'
import { blockBody, eventPatch, isRecurring, needsAttendeeConfirm, occurrencePatch } from './timelineEdit.mjs'
import { overrideFor } from '../../utils/recurrence.mjs'

/**
 * target은 { kind: 'event'|'block', id, date(회차 날짜) }, next는 { startTime, endTime, startDate?, endDate? }다. 날짜를 빼면 최신 원본의 날짜를 둔다.
 * 결과의 status: saved(undo 함수 또는 null)·cancelled·stale·auth·conflict(current)·unread·gone·missing·invalid(message)·unconfirmed(reloaded).
 */
export function createTimelineSaver({ userId, findEvent, updateEvent, reloadEvents, findBlock, putBlock, applyBlock, reloadBlocks, confirm, nowWall }) {
  const find = (target) => (target.kind === 'event' ? findEvent(target.id) : findBlock(target.id))
  /** 지금 저장된 시각. 반복 일정은 그 회차의 변경이 먼저다 */
  function timesOf(target) {
    const now = find(target)
    if (!now) return null
    const changed = target.kind === 'event' && isRecurring(now) ? overrideFor(now.recurrence, target.date) : null
    return { from: hhmm(changed?.startTime ?? now.startTime), to: hhmm(changed?.endTime ?? now.endTime) }
  }
  async function failed(error, target, owner) {
    const kind = target.kind
    const why = error.kind ?? errorKind(error)
    if (why === 'stale' || userId() !== owner) return { status: 'stale' }
    if (error.status === 401) return { status: 'auth' }
    const reload = kind === 'block' ? reloadBlocks : reloadEvents
    let result
    // 일정 목록은 충돌의 최신 값을 이미 넣어 두었다
    if (why === 'conflict') result = kind === 'block' && !(await reload()) ? { status: 'unread' } : { status: 'conflict', current: timesOf(target) }
    else if (why === 'unread') result = { status: 'unread' }
    else if (why === 'notFound') { await reload(); result = { status: 'gone' } }
    else if (why === 'offline' || why === 'busy' || (error.status >= 400 && error.status < 500)) return { status: 'invalid', message: error.message }
    else result = { status: 'unconfirmed', reloaded: await reload() }
    return userId() === owner ? result : { status: 'stale' }
  }
  async function write(target, base, values, previous, undoable) {
    const owner = userId(), kind = target.kind
    try {
      const row = kind === 'event' ? await updateEvent(base, values) : await putBlock(blockBody(base, values))
      // 계획 블록 응답은 계정이 바뀌었으면 버린다. 일정 목록은 stale 오류로 알린다
      if (userId() !== owner) return { status: 'stale' }
      // 다시 읽기의 성패와 상관없이 저장 응답(새 version)을 먼저 반영한다
      if (kind === 'block') { applyBlock(row); await reloadBlocks() }
      return { status: 'saved', undo: undoable ? () => write(target, row, previous, values, false) : null }
    } catch (error) {
      return failed(error, target, owner)
    }
  }
  async function save(target, next) {
    const owner = userId()
    let source = find(target), confirmed = false
    // 계획 블록 목록은 이 날짜 것만이라, 없으면 지워졌는지 옮겨졌는지 알 수 없다
    if (!source) return { status: target.kind === 'block' ? 'missing' : 'gone' }
    if (target.kind === 'block') {
      const values = { date: next.startDate ?? source.date, startTime: next.startTime, endTime: next.endTime }
      return write(target, source, values, { date: source.date, startTime: source.startTime, endTime: source.endTime }, true)
    }
    const full = () => ({ startDate: source.startDate, endDate: source.endDate, ...next })
    if (needsAttendeeConfirm(source, full(), { userId: owner, nowWall: nowWall() })) {
      const when = () => JSON.stringify([source.startDate, source.endDate, timesOf(target)]), asked = when()
      if (!(await confirm())) return { status: 'cancelled' }
      confirmed = true
      if (userId() !== owner) return { status: 'stale' }
      source = find(target)
      if (!source) return { status: 'gone' }
      // 묻는 동안 다른 곳에서 바뀐 날짜·시각은 덮지 않는다
      if (when() !== asked) return { status: 'conflict', current: timesOf(target) }
    }
    let patch
    if (isRecurring(source)) {
      const made = occurrencePatch(source, target.date, next)
      if (made.gone) return { status: 'gone' }
      if (made.error) return { status: 'invalid', message: made.error }
      patch = made.patch
    } else patch = eventPatch(source, full())
    // 로그아웃 저장은 행을 제자리에서 바꾸므로 이전 값을 먼저 베낀다
    const previous = Object.fromEntries(Object.keys(patch).map((key) => [key, source[key]]))
    return write(target, source, patch, previous, !confirmed)
  }
  return { save }
}
