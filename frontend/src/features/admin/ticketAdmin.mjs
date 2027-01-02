// 관리자 1:1 문의의 API(목록·답변), 유형별 수치, 심각도·묶기·처리 번호. 사용자 앱에 들어가지 않게 features/support/tickets.mjs와 나눴다.
import { TICKET_CATEGORIES, categoryOf, isOverdue, statusOf } from '../support/tickets.mjs'

/** 버그 제보에만 적는 심각도(TicketTriage.java의 SEVERITIES와 같다). */
export const SEVERITIES = [{ id: 'BLOCKER', label: '서비스 중단' }, { id: 'ERROR', label: '기능 오류' }, { id: 'ANNOYANCE', label: '불편' }, { id: 'TEXT', label: '문구' }]
export const TICKET_REF = /^[A-Z]{2,5}-\d{1,6}$/
const TRIAGE = ['stage', 'severity', 'duplicateOf', 'ref']
/** 받은 문의와 달라진 칸만. 지운 칸은 빈 글자로 보낸다. */
export const ticketChanges = (ticket, form) => Object.fromEntries(TRIAGE.filter((key) => form[key] !== (ticket[key] ?? '')).map((key) => [key, form[key]]))
/** 대표로 고를 수 있는 문의: 같은 유형이고 다른 문의에 묶이지 않은 것. */
export const mainOptions = (ticket, tickets) => tickets.filter((each) => each.id !== ticket.id && categoryOf(each) === categoryOf(ticket) && !each.duplicateOf)

const HOUR = 3600000, DAY = 24 * HOUR, SEOUL = 9 * HOUR
/** now가 든 주의 서울 시간 월요일 0시. */
export function weekStart(now = Date.now()) {
  const today = Math.floor((now + SEOUL) / DAY) // 1970-01-01은 목요일이다
  return (today - (today + 3) % 7) * DAY - SEOUL
}
/** 유형마다 미처리(답변 완료가 아닌 것), 48시간 초과, 이번 주 접수·처리 건수. */
export function typeMetrics(tickets, now = Date.now()) {
  const since = weekStart(now), answered = (ticket) => statusOf(ticket) === 'ANSWERED'
  return TICKET_CATEGORIES.map(({ id, label }) => {
    const mine = tickets.filter((ticket) => categoryOf(ticket) === id), count = (test) => mine.filter(test).length
    return {
      id, label, open: count((ticket) => !answered(ticket)), overdue: count((ticket) => isOverdue(ticket, now)),
      received: count((ticket) => Date.parse(ticket.createdAt) >= since),
      handled: count((ticket) => answered(ticket) && Date.parse(ticket.answeredAt ?? ticket.updatedAt) >= since),
    }
  })
}

const DETAILS = [['screen', '직전 화면'], ['appVersion', '앱 버전'], ['platform', '기기'], ['viewport', '화면 크기'], ['userAgent', '브라우저']]
/** 제보에 함께 온 정보 중 값이 있는 것만 [이름, 값]으로. */
export const ticketDetails = (ticket) => DETAILS.filter(([key]) => ticket?.[key]).map(([key, label]) => [label, String(ticket[key])])

/** request는 apiRequest처럼 성공 응답의 data를 돌려주고 실패하면 status를 담아 던진다. fetcher는 토큰을 붙인 fetch(authorizedFetch)다. */
const IMAGE_MAGIC = [['image/png', [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]], ['image/jpeg', [0xff, 0xd8, 0xff]]]
/** 앞 바이트로 가린 형식을 붙인다. 일부 브라우저는 형식 없는 파일을 그림으로 보이지 않는다. PNG·JPEG가 아니면 받기 실패다. */
async function asImage(blob) {
  const head = new Uint8Array(await blob.slice(0, 8).arrayBuffer())
  const type = IMAGE_MAGIC.find(([, magic]) => magic.every((byte, at) => head[at] === byte))?.[0]
  if (!type) throw new Error('불러오지 못했어요')
  return new Blob([blob], { type })
}

export function createSupportAdminClient({ request, fetcher }) {
  return {
    /** 스크린샷 파일. 열 때마다 감사 기록이 남는다. */
    async screenshot(fileId) {
      const response = await fetcher(`/api/admin/tickets/screenshots/${encodeURIComponent(fileId)}`)
      if (response.ok) return asImage(await response.blob())
      throw Object.assign(new Error('불러오지 못했어요'), { status: response.status })
    },
    /** 모든 계정의 문의(ownerId 포함). */
    all: () => request('/api/admin/tickets'),
    /** 답변·상태 저장. 문의 주인(userId)과 받은 version을 함께 보낸다. 답변 완료는 답변이 있어야 한다. 그 밖의 칸은 보낸 것만 바뀐다. */
    reply: (ticket, { reply, status, ...changes }) => request(`/api/admin/tickets/${encodeURIComponent(ticket.id)}`, {
      method: 'PUT',
      body: JSON.stringify({ userId: ticket.ownerId, version: ticket.version, reply: String(reply ?? ''), status, ...changes }),
    }),
  }
}
