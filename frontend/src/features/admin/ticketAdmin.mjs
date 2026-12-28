// 관리자 1:1 문의 API(목록·답변). 사용자 앱에 들어가지 않게 features/support/tickets.mjs와 나눴다.

/** request는 apiRequest처럼 성공 응답의 data를 돌려주고 실패하면 status를 담아 던진다. */
export function createSupportAdminClient({ request }) {
  return {
    /** 모든 계정의 문의(ownerId 포함). */
    all: () => request('/api/admin/tickets'),
    /** 답변·상태 저장. 문의 주인(userId)과 받은 version을 함께 보낸다. 답변 완료는 답변이 있어야 한다. */
    reply: (ticket, { reply, status }) => request(`/api/admin/tickets/${encodeURIComponent(ticket.id)}`, {
      method: 'PUT',
      body: JSON.stringify({ userId: ticket.ownerId, version: ticket.version, reply: String(reply ?? ''), status }),
    }),
  }
}
