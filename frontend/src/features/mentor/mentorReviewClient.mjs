// 선배 심사 관리자 API를 부른다. 권한과 심사 규칙은 서버가 정하고, 증빙은 파일(Blob)로만 받는다.
const BASE = '/api/admin/mentor'
const q = encodeURIComponent

/** request는 성공 응답의 data를 돌려주고 실패면 status를 담아 던지는 함수(adminRequest), fetcher는 토큰을 붙인 fetch(authorizedFetch)다. */
export function createMentorReviewClient({ request, fetcher }) {
  return {
    applications: () => request(`${BASE}/applications`),
    async decide(id, { action, reason, version }) {
      if (action === 'REJECT' && !reason?.trim()) throw Object.assign(new Error('반려 사유를 써 주세요.'), { status: 400 })
      return request(`${BASE}/applications/${q(id)}`, { method: 'PUT', body: JSON.stringify(action === 'REJECT' ? { action, reason, version } : { action, version }) })
    },
    async evidence(id, fileId) {
      const response = await fetcher(`${BASE}/applications/${q(id)}/evidence/${q(fileId)}`)
      if (response.ok) return response.blob()
      const payload = await response.json().catch(() => null)
      throw Object.assign(new Error(payload?.message || '파일을 내려받지 못했어요.'), { status: response.status })
    },
    mentors: () => request(`${BASE}/mentors`),
    revoke: (userId) => request(`${BASE}/mentors/${q(userId)}`, { method: 'DELETE' }),
  }
}
