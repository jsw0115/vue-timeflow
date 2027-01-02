// 타임라인과 계획 시트가 같이 쓰는 저장 한 길: 보내기 직전의 최신 원본에 시각만 덮고, 결과를 화면이 다룰 종류로 나눈다(DEC-376·377).
import { errorKind } from '../records/recordClient.mjs'
import { blockBody, eventPatch, isRecurring, needsAttendeeConfirm, occurrencePatch } from './timelineEdit.mjs'

/**
 * target은 { kind: 'event'|'block', id, date(회차 날짜) }, next는 { startDate, startTime, endDate, endTime }이다.
 * 결과의 status: saved(undo 함수 또는 null)·cancelled·stale·auth·conflict·unread·gone·invalid(message)·unconfirmed(reloaded).
 */
export function createTimelineSaver({ userId, findEvent, updateEvent, reloadEvents, findBlock, putBlock, applyBlock, reloadBlocks, confirm, nowWall }) {
  async function failed(error, kind, owner) {
    const why = error.kind ?? errorKind(error)
    if (why === 'stale' || userId() !== owner) return { status: 'stale' }
    if (error.status === 401) return { status: 'auth' }
    const reload = kind === 'block' ? reloadBlocks : reloadEvents
    let result
    // 일정 목록은 충돌의 최신 값을 이미 넣어 두었다
    if (why === 'conflict') result = { status: kind === 'block' && !(await reload()) ? 'unread' : 'conflict' }
    else if (why === 'unread') result = { status: 'unread' }
    else if (why === 'notFound') { await reload(); result = { status: 'gone' } }
    else if (why === 'offline' || why === 'busy' || (error.status >= 400 && error.status < 500)) return { status: 'invalid', message: error.message }
    else result = { status: 'unconfirmed', reloaded: await reload() }
    return userId() === owner ? result : { status: 'stale' }
  }
  async function write(kind, base, values, previous, undoable) {
    const owner = userId()
    try {
      const row = kind === 'event' ? await updateEvent(base, values) : await putBlock(blockBody(base, values))
      // 계획 블록 응답은 계정이 바뀌었으면 버린다. 일정 목록은 stale 오류로 알린다
      if (userId() !== owner) return { status: 'stale' }
      // 다시 읽기의 성패와 상관없이 저장 응답(새 version)을 먼저 반영한다
      if (kind === 'block') { applyBlock(row); await reloadBlocks() }
      return { status: 'saved', undo: undoable ? () => write(kind, row, previous, values, false) : null }
    } catch (error) {
      return failed(error, kind, owner)
    }
  }
  async function save(target, next) {
    const owner = userId()
    const latest = () => (target.kind === 'event' ? findEvent(target.id) : findBlock(target.id))
    let source = latest(), confirmed = false
    if (!source) return { status: 'gone' }
    if (target.kind === 'block') {
      return write('block', source, { date: next.startDate, startTime: next.startTime, endTime: next.endTime }, { date: source.date, startTime: source.startTime, endTime: source.endTime }, true)
    }
    if (needsAttendeeConfirm(source, next, { userId: owner, nowWall: nowWall() })) {
      if (!(await confirm())) return { status: 'cancelled' }
      confirmed = true
      if (userId() !== owner) return { status: 'stale' }
      source = latest()
      if (!source) return { status: 'gone' }
    }
    let patch
    if (isRecurring(source)) {
      const made = occurrencePatch(source, target.date, next)
      if (made.gone) return { status: 'gone' }
      if (made.error) return { status: 'invalid', message: made.error }
      patch = made.patch
    } else patch = eventPatch(source, next)
    // 로그아웃 저장은 행을 제자리에서 바꾸므로 이전 값을 먼저 베낀다
    const previous = Object.fromEntries(Object.keys(patch).map((key) => [key, source[key]]))
    return write('event', source, patch, previous, !confirmed)
  }
  return { save }
}
