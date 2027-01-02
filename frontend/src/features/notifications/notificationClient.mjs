// 계정 알림함(/api/notifications)과 마감 알림 계산 요청(Q-32). 서버 알림 행을 알림함 화면 모양으로 바꾼다.

import { reactive } from 'vue'
import { skipDates } from '../../utils/recurrence.mjs'

const PATH = '/api/notifications'

/** "방금", "12분 전", "3시간 전", "어제", "11월 20일" 같은 표시. */
export function relativeTime(iso, now = Date.now()) {
  const at = Date.parse(iso ?? '')
  if (!Number.isFinite(at)) return ''
  const minutes = Math.floor((now - at) / 60000)
  if (minutes < 1) return '방금'
  if (minutes < 60) return `${minutes}분 전`
  if (minutes < 1440) return `${Math.floor(minutes / 60)}시간 전`
  if (minutes < 2880) return '어제'
  const d = new Date(at)
  return `${d.getMonth() + 1}월 ${d.getDate()}일`
}

/** 한국어가 아닌 표시 언어의 상대 시각. "{n}분 전"은 사전에서 '알림 n분 전' 뜻으로 쓰여, 사전 대신 Intl로 만든다(PR-32 16단계). */
export function relativeTimeIn(iso, locale, now = Date.now()) {
  const at = Date.parse(iso ?? '')
  if (!Number.isFinite(at)) return ''
  const minutes = Math.floor((now - at) / 60000)
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' })
  if (minutes < 1) return rtf.format(0, 'second')
  if (minutes < 60) return rtf.format(-minutes, 'minute')
  if (minutes < 1440) return rtf.format(-Math.floor(minutes / 60), 'hour')
  if (minutes < 2880) return rtf.format(-1, 'day')
  return new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric' }).format(new Date(at))
}

/** 저장해 둔 한국어 시각 문구("방금", "12분 전", "3시간 전", "어제")를 다른 언어로 바꾼다. 서버 시각이 없는 시연 알림용이며 모르는 문구는 그대로 둔다. */
export function relativeLabelIn(label, locale) {
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' })
  if (label === '방금') return rtf.format(0, 'second')
  if (label === '어제') return rtf.format(-1, 'day')
  const minutes = /^(\d+)분 전$/.exec(label ?? '')
  if (minutes) return rtf.format(-Number(minutes[1]), 'minute')
  const hours = /^(\d+)시간 전$/.exec(label ?? '')
  if (hours) return rtf.format(-Number(hours[1]), 'hour')
  return label ?? ''
}

export const fromServer = (row, now = Date.now()) => ({
  id: row.id, version: row.version, kind: row.kind ?? '알림', title: row.title ?? '', link: row.link || '/notifications', read: row.read === true,
  at: relativeTime(row.createdAt, now), createdAt: row.createdAt ?? '',
  // 알림에서 바로 처리(UF-126): 처리 대상·처리 결과·다시 보일 시각
  action: row.action && typeof row.action === 'object' ? row.action : null, handled: row.handled ?? null, showAfter: row.showAfter ?? null, expiresAt: row.expiresAt ?? null,
})

/** 지금 보일 알림인지. "10분 뒤"로 미룬 알림은 그 시각까지 숨긴다. */
export const isVisible = (n, now = Date.now()) => !n.showAfter || !(Date.parse(n.showAfter) > now)
/** 바로 처리 대상 종류: 할 일 또는 루틴, 그 밖은 null. */
export const actionKind = (n) => (n.action?.kind === 'task' || n.action?.kind === 'routine' ? n.action.kind : null)
/** 바로 처리 버튼을 보일지: 할 일·루틴 대상이 있고 아직 처리하지 않았고 기간이 남아 있을 때. */
export const canAct = (n, now = Date.now()) => actionKind(n) !== null && !n.handled && !isActionStale(n) && (!n.expiresAt || Date.parse(n.expiresAt) > now)

// 처리 요청이 409로 거부된 알림 ID. 서버는 쓰기 전에 거부해 행이 그대로라, 다시 읽어도 버튼이 남는다. 그래서 이 화면에서만 버튼을 숨기고 글자 배지를 보인다.
const staleIds = reactive(new Set())
/** 보일 제목. 서버가 정한 보안 알림만 사전을 거치고, 사용자가 쓴 글이 든 나머지는 그대로다. t는 화면의 tr이다. */
export const titleText = ({ kind, title }, t) => (kind === '보안' ? t(title) : title)
export const staleLabel = '이미 처리됐거나 처리할 수 없는 알림이에요'
/** 이 알림이 409를 받아 처리 버튼을 숨겨야 하는지. */
export const isActionStale = (n) => staleIds.has(n?.id)
export const clearActionStale = (id) => { staleIds.delete(id) }
/** 목록을 다시 읽은 뒤: 사라졌거나 이미 처리된 알림의 표시를 지운다. */
export const pruneActionStale = (rows) => {
  const open = new Set(rows.filter((r) => !r.handled).map((r) => r.id))
  for (const id of [...staleIds]) if (!open.has(id)) staleIds.delete(id)
}
/** 처리 실패를 안내 문구로 바꾸고, 409면 그 알림의 버튼을 숨긴다. 그 밖의 오류(네트워크 등)는 다시 시도할 수 있게 둔다. */
export function noteActionFailure(error, n) {
  if (error?.status === 409 && n?.id != null) staleIds.add(n.id)
  return actionErrorText(error, n)
}
/** 처리 결과(skipped·already·snoozed·completed)를 안내 문구로. already는 동작에 따라 문구가 다르다. */
export function actionNotice(result, action, n) {
  const routine = n?.action?.kind === 'routine'
  if (result === 'skipped') return '오늘은 건너뛰었어요. 루틴 화면의 쉬는 날 목록에서 되돌릴 수 있어요.'
  if (result === 'already') return action === 'skip' ? '이미 쉬는 날이었어요. 알림을 건너뜀으로 바꿨어요.' : routine ? '이미 처리된 루틴이었어요. 알림을 처리됨으로 바꿨어요.' : '이미 완료된 할 일이었어요. 알림을 처리됨으로 바꿨어요.'
  if (result === 'snoozed') return '10분 뒤에 다시 알려 드릴게요.'
  return routine ? '루틴을 완료했어요.' : '할 일을 완료했어요.'
}
/** 처리된 알림의 표시 문구. 오늘 건너뛴 루틴은 "건너뜀", 그 밖의 처리는 "처리됨". */
export const handledLabel = (n) => (n.handled === 'skipped' ? '건너뜀' : n.handled ? '처리됨' : '')

/** "쉬는 날 되돌리기" 링크를 보일지: 오늘 건너뛴 알림이고, 그 루틴의 쉬는 날 목록에 그 날짜가 아직 있을 때만. 루틴이 없거나(삭제·목록 미로드) 이미 되돌렸으면 링크만 숨긴다. */
export const canUndoSkip = (n, routines, today) => {
  if (n?.handled !== 'skipped' || !n.action?.date || n.action.date !== today) return false
  const routine = (routines ?? []).find((r) => String(r.id) === String(n.action.id))
  return skipDates(routine?.recurrence).has(n.action.date)
}

/** 되돌리기 링크를 판단하려고 루틴 한 건을 따로 읽어야 하는지: 오늘 건너뛴 알림인데 읽어 둔 루틴 목록에 그 루틴이 없을 때만(지워진 루틴이거나 목록을 읽은 뒤 다른 탭에서 만든 루틴). */
export const needsRoutineLookup = (n, routines, today) => (
  n?.handled === 'skipped' && n.action?.date === today && n.action.id != null
  && !(routines ?? []).some((r) => String(r.id) === String(n.action.id))
)
/** 건너뜀 안내("오늘은 건너뛰었어요…")를 지울지: 그 안내가 떠 있고 되돌릴 알림이 더는 없을 때만. 다른 안내(409·오류 등)는 그대로 둔다. */
export const shouldClearSkipNotice = (message, stillUndoable) => message === actionNotice('skipped') && !stillUndoable

export function actionErrorText(error, n) {
  // 시간 초과는 처리됐을 수 있어 못 했다고 하지 않는다
  if (error?.timeout) return error.message
  if (error?.status === 409) return error.message || '이미 처리했거나 기간이 지난 알림이에요.'
  if (error?.status === 400 && error.message) return error.message
  if (error?.status === 404) return actionKind(n ?? {}) === 'routine' ? '루틴이 지워져 처리하지 않았어요.' : '할 일이 지워져 처리하지 않았어요.'
  if (error?.status == null || error.status === 0) return '서버에 연결하지 못했어요. 연결을 확인하고 다시 시도해 주세요.'
  return '처리하지 못했어요. 잠시 뒤 다시 시도해 주세요.'
}

export function createNotificationClient(request) {
  return {
    /** 마감 알림을 먼저 계산하게 한 뒤(서버가 5분에 한 번만 계산) 최근 알림 100개를 읽는다. 계산이 실패해도 목록은 읽는다. */
    async load() {
      try { await request(`${PATH}/due-refresh`, { method: 'POST' }) } catch { /* 계산 실패는 목록 표시를 막지 않는다 */ }
      const page = await request(`${PATH}?page=0&size=100`)
      return (page?.items ?? []).map((row) => fromServer(row)).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    },
    read: (n) => request(`${PATH}/${encodeURIComponent(n.id)}/read`, { method: 'PUT' }),
    readAll: () => request(`${PATH}/read-all`, { method: 'PUT' }),
    remove: (n) => request(`${PATH}/${encodeURIComponent(n.id)}?version=${encodeURIComponent(n.version)}`, { method: 'DELETE' }),
    act: (n, action) => request(`${PATH}/${encodeURIComponent(n.id)}/actions/${action}`, { method: 'POST' }),
  }
}
