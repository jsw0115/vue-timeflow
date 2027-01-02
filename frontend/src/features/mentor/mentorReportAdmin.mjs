// 선배 신고의 관리자 API를 부른다. 권한과 처리 규칙은 서버가 정한다. 관리자 앱에서만 import한다.
const BASE = '/api/admin/mentor/reports'
const q = encodeURIComponent

export const KINDS = { POST: '팁·질문', REPLY: '답변·댓글', PROFILE: '프로필' }

/** request는 성공 응답의 data를 돌려주고 실패면 status를 담아 던지는 함수(adminRequest)다. */
export function createMentorReportClient({ request }) {
  return {
    list: (page = 0) => request(`${BASE}?page=${page}`),
    author: (id) => request(`${BASE}/${q(id)}/author`, { method: 'POST' }),
    handle: (id, action) => request(`${BASE}/${q(id)}`, { method: 'PUT', body: JSON.stringify({ action }) }),
  }
}
