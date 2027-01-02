// 관리자 새 글 목록과 지우기 API 호출. kind는 'community' 또는 'mentor'다.

/** request는 apiRequest처럼 성공 응답의 data를 돌려주고 실패하면 status를 담아 던진다. */
export function createPostsClient({ request }) {
  const id = encodeURIComponent
  return {
    /** { items, page, size, total } 20건씩, 새것부터. */
    list: (kind, page) => request(`/api/admin/posts/${kind}?page=${page}`),
    remove: (kind, row) => request(`/api/admin/posts/${kind}/${kind === 'community' ? `${id(row.communityId)}/` : ''}${id(row.id)}?version=${row.version}`, { method: 'DELETE' }),
  }
}
