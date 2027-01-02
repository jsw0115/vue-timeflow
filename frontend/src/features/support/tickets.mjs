// 1:1 문의의 서버 상태 이름, 경과·48시간 초과 계산, 사용자·관리자 문의 API 호출을 정한다(PR-10 UF-117).

import { localDate } from '../../utils/postValidation.mjs'

/** 서버 시각(UTC)을 이 기기의 날짜로. 값이 없으면 빈 글자다. */
export const dayOf = (at) => (at ? localDate(new Date(at)) : '')

/** 서버 상태(AdminService.reply)와 화면 이름. 사용자가 막 남긴 문의는 상태가 없어 접수(OPEN)로 본다. */
export const TICKET_STATUSES = [
  { id: 'OPEN', label: '접수' },
  { id: 'IN_PROGRESS', label: '처리 중' },
  { id: 'ANSWERED', label: '답변 완료' },
  { id: 'HOLD', label: '보류' },
]
export const statusOf = (ticket) => (TICKET_STATUSES.some((status) => status.id === ticket?.status) ? ticket.status : 'OPEN')
export const statusLabel = (ticket) => TICKET_STATUSES.find((status) => status.id === statusOf(ticket)).label

/**
 * 문의 유형. id는 서버가 받는 값(GENERAL·BUG·IMPROVEMENT, 그 밖은 400)이고 label은 화면 이름이다.
 * hint·placeholder는 내용 칸 안내이며 본문을 채우거나 전송 형식을 바꾸지 않는다(본문은 body 한 칸).
 */
export const TICKET_CATEGORIES = [
  { id: 'GENERAL', label: '일반 문의', hint: '궁금한 점이나 불편한 점을 적어 주세요.', placeholder: '궁금한 점을 적어 주세요' },
  { id: 'BUG', label: '버그 제보', hint: '무엇을 하다가 → 어떤 일이 생겼는지 → 기대한 결과 순서로 적어 주세요. 화면 주소와 기기 정보는 아래에 보이는 값만 함께 보내요.', placeholder: '무엇을 하다가: 예) 일정을 저장하려고 했어요\n어떤 일이 생겼는지: 예) 저장 버튼이 반응하지 않았어요\n기대한 결과: 예) 일정이 목록에 나타나야 해요' },
  { id: 'IMPROVEMENT', label: '개선 요청', hint: '바라는 기능과 그것이 필요한 상황을 적어 주세요.', placeholder: '예) 이런 화면에서 이런 기능이 있으면 좋겠어요' },
]
export const DEFAULT_CATEGORY = 'GENERAL'
/** 목록에 없는 값(옛 문의의 자유 글자·없음)은 일반 문의로 읽는다. 저장값은 바꾸지 않는다. */
export const categoryOf = (ticket) => (TICKET_CATEGORIES.some((category) => category.id === ticket?.category) ? ticket.category : DEFAULT_CATEGORY)
export const categoryLabel = (ticket) => TICKET_CATEGORIES.find((category) => category.id === categoryOf(ticket)).label
/** 문의 쓰기 초안. 보내거나 처음 열 때 이 값으로 돌아간다. includeInfo는 버그 제보의 '함께 보내는 정보' 스위치다. */
export const emptyDraft = () => ({ title: '', body: '', category: DEFAULT_CATEGORY, includeInfo: true })

/** 버그 제보에 함께 보낼 값. 빈 값은 넣지 않고 브라우저 이름은 서버 상한인 200자로 자른다. */
export function bugInfo({ screen, appVersion, platform, viewport, userAgent } = {}) {
  const info = { screen, appVersion, platform, viewport, userAgent: String(userAgent ?? '').slice(0, 200) }
  return Object.fromEntries(Object.entries(info).filter(([, value]) => value))
}

/** 운영자가 적는 처리 단계. 유형마다 다르고 일반 문의에는 없다(TicketTriage.java의 STAGES와 같다). */
export const TICKET_STAGES = {
  BUG: [{ id: 'REPRODUCED', label: '재현 확인' }, { id: 'FIXING', label: '수정 중' }, { id: 'RELEASED', label: '배포 완료' }],
  IMPROVEMENT: [{ id: 'REVIEWING', label: '검토 중' }, { id: 'PLANNED', label: '계획됨' }, { id: 'APPLIED', label: '반영함' }],
}
/** 단계 이름. 단계가 없으면 빈 글자다. */
export const stageLabel = (ticket) => TICKET_STAGES[categoryOf(ticket)]?.find((stage) => stage.id === ticket?.stage)?.label ?? ''

const HOUR = 3600000
/** 접수 뒤 지난 날수(내림). 접수 시각을 읽지 못하면 null이다. */
export function daysOpen(ticket, now = Date.now()) {
  const created = Date.parse(ticket?.createdAt ?? '')
  return Number.isFinite(created) ? Math.max(0, Math.floor((now - created) / (24 * HOUR))) : null
}
/** 답변 완료가 아닌 문의가 접수 뒤 48시간을 넘었는지. */
export function isOverdue(ticket, now = Date.now()) {
  const created = Date.parse(ticket?.createdAt ?? '')
  return statusOf(ticket) !== 'ANSWERED' && Number.isFinite(created) && now - created > 48 * HOUR
}

/** 관리자 화면 수치. 분모(전체)를 함께 돌려준다. */
export function ticketMetrics(tickets, now = Date.now()) {
  return {
    total: tickets.length,
    open: tickets.filter((ticket) => statusOf(ticket) !== 'ANSWERED').length,
    overdue: tickets.filter((ticket) => isOverdue(ticket, now)).length,
  }
}

/** 관리자 보기 거르기. status·category가 'ALL'(기본)이면 그 기준은 거르지 않고, 둘을 함께 주면 모두 맞는 문의만 남긴다. 입력은 바꾸지 않고 순서를 지킨다. */
export const filterTickets = (tickets, { status = 'ALL', category = 'ALL' } = {}) =>
  tickets.filter((ticket) => (status === 'ALL' || statusOf(ticket) === status) && (category === 'ALL' || categoryOf(ticket) === category))

/** 오래된 미답변이 위로 오도록: 답변 완료가 아닌 문의 먼저, 그다음 접수 시각 오래된 순. */
export function sortForTriage(tickets) {
  return [...tickets].sort((a, b) => Number(statusOf(a) === 'ANSWERED') - Number(statusOf(b) === 'ANSWERED') || String(a.createdAt ?? '').localeCompare(String(b.createdAt ?? '')))
}

/**
 * 답변 템플릿. 실제로 구현·확인되지 않은 처리(환불 기한, 계정 삭제 유예 등)를 약속하는 문구는 넣지 않는다.
 */
export const REPLY_TEMPLATES = [
  { id: 'received', label: '확인 중', body: '안녕하세요. 문의 내용을 확인하고 있습니다. 확인이 끝나면 이 문의에 다시 답변드리겠습니다.' },
  { id: 'bug', label: '오류 제보', body: '안녕하세요. 알려 주신 내용을 개발 담당자에게 전달했습니다. 확인 후 이 문의에 다시 안내드리겠습니다.' },
]

/** request는 apiRequest처럼 성공 응답의 data를 돌려주고 실패하면 status를 담아 던진다. */
export function createSupportClient({ request }) {
  return {
    /** 내 문의. 서버는 한 쪽에 최대 100건을 준다. */
    async mine() {
      const page = await request('/api/support/tickets?page=0&size=100')
      return page?.items ?? []
    },
    /** 함께 보내는 정보(info)와 스크린샷(files)은 버그 제보에만 붙인다. 파일이 있으면 multipart다. */
    create({ title, body, category }, { info = {}, files = [] } = {}) {
      const kind = categoryOf({ category }), bug = kind === 'BUG'
      const ticket = JSON.stringify({ title: String(title ?? '').trim(), body: String(body ?? '').trim(), category: kind, ...(bug && info) })
      if (!bug || !files.length) return request('/api/support/tickets', { method: 'POST', body: ticket })
      const form = new FormData()
      form.append('ticket', new Blob([ticket], { type: 'application/json' }))
      files.forEach((blob, index) => form.append('files', blob, `screenshot-${index + 1}.${blob.type === 'image/png' ? 'png' : 'jpg'}`))
      return request('/api/support/tickets', { method: 'POST', body: form })
    },
    removeScreenshots: (id) => request(`/api/support/tickets/${encodeURIComponent(id)}/screenshots`, { method: 'DELETE' }),
  }
}
