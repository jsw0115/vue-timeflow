// 관리자 1:1 문의 API(목록·답변). 사용자 앱에 들어가지 않게 features/support/tickets.mjs와 나눴다.

const DETAILS = [['screen', '직전 화면'], ['appVersion', '앱 버전'], ['platform', '기기'], ['viewport', '화면 크기'], ['userAgent', '브라우저']]
/** 제보에 함께 온 정보 중 값이 있는 것만 [이름, 값]으로. */
export const ticketDetails = (ticket) => DETAILS.filter(([key]) => ticket?.[key]).map(([key, label]) => [label, String(ticket[key])])

/** request는 apiRequest처럼 성공 응답의 data를 돌려주고 실패하면 status를 담아 던진다. fetcher는 토큰을 붙인 fetch(authorizedFetch)다. */
export function createSupportAdminClient({ request, fetcher }) {
  return {
    /** 스크린샷 파일. 열 때마다 감사 기록이 남는다. */
    async screenshot(fileId) {
      const response = await fetcher(`/api/admin/tickets/screenshots/${encodeURIComponent(fileId)}`)
      if (response.ok) return response.blob()
      throw Object.assign(new Error('불러오지 못했어요'), { status: response.status })
    },
    /** 모든 계정의 문의(ownerId 포함). */
    all: () => request('/api/admin/tickets'),
    /** 답변·상태 저장. 문의 주인(userId)과 받은 version을 함께 보낸다. 답변 완료는 답변이 있어야 한다. */
    reply: (ticket, { reply, status }) => request(`/api/admin/tickets/${encodeURIComponent(ticket.id)}`, {
      method: 'PUT',
      body: JSON.stringify({ userId: ticket.ownerId, version: ticket.version, reply: String(reply ?? ''), status }),
    }),
  }
}
