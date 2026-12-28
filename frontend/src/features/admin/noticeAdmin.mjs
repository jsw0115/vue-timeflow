// 관리자 공지 API(목록·만들기·고치기·지우기). 사용자 앱에 들어가지 않게 features/notices/notices.mjs와 나눴다.
import { noticeBody } from '../notices/notices.mjs'
import { readAllPages } from '../records/recordClient.mjs'

/** request는 apiRequest처럼 성공 응답의 data를 돌려주고 실패하면 status를 담아 던진다. */
export function createNoticeAdminClient({ request }) {
  const item = (notice) => `/api/admin/notices/${encodeURIComponent(notice.id)}`
  return {
    /** 관리자 목록. 서버는 한 쪽에 최대 100건이라 끝까지 이어 부른다(최대 maxPages쪽). */
    all: async ({ maxPages = 20 } = {}) => (await readAllPages(request, '/api/admin/notices', { maxPages })).items,
    create: (draft) => request('/api/admin/notices', { method: 'POST', body: JSON.stringify(noticeBody(draft)) }),
    update: (notice, draft) => request(item(notice), { method: 'PUT', body: JSON.stringify({ ...noticeBody(draft), version: notice.version }) }),
    remove: (notice) => request(`${item(notice)}?version=${encodeURIComponent(notice.version)}`, { method: 'DELETE' }),
  }
}
