// 신고 처리 상태 이름과 관리자 신고 API 호출을 정한다(PR-10 UF-117 7-7). 서버 결정 값은 REMOVE(글·댓글 삭제)·RESOLVE(채팅·이용자 신고를 조치함)·IGNORE(문제없음)다. HIDE는 결정이 아니라 30일까지 가려 두는 임시 조치다.
export const DECISIONS = { REMOVE: '글 삭제', RESOLVE: '조치함', IGNORE: '문제없음' }
/** 채팅 메시지 신고인가. 신고할 때 복사한 원문(messageBody)이 들어 있다. */
export const isChatReport = (report) => Boolean(report?.messageId)
/** 이용자 신고인가. 글이 없고 계정 번호(targetUserId)만 있다. */
export const isUserReport = (report) => Boolean(report?.targetUserId)
export const isPostReport = (report) => !isChatReport(report) && !isUserReport(report)
/** 신고된 사람의 계정 번호 */
export const reportedUser = (report) => report?.senderId ?? report?.targetUserId ?? report?.authorId ?? ''
/** 신고 시점의 글이 지금 글과 다른가. 제목 없는 커뮤니티 글의 신고에는 제목이 없어 빈 제목과 견준다. 답글·댓글 신고에는 제목이 없고, 처리를 마친 신고에는 둘 다 없다. */
export const wordingChanged = (report, title, body) => report?.reportedBody != null
  && (report.reportedBody !== body || ((report.reportedTitle != null || Boolean(report.postId && !report.commentId)) && (report.reportedTitle ?? '') !== (title ?? '')))
export const isPending = (report) => !report?.decision
export const decisionLabel = (report) => DECISIONS[report?.decision] ?? '처리 대기'

/** request는 apiRequest처럼 성공 응답의 data를 돌려주고 실패하면 status를 담아 던진다. */
export function createModerationClient({ request }) {
  return {
    /** 신고 한 쪽. state는 pending(오래된 것부터)·done(새것부터), ownerId는 신고자다. 지금 글(postTitle·postBody, 지워졌으면 null)과 처리 전 신고의 신고 시점 글(reportedTitle·reportedBody), 커뮤니티 이름이 온다. */
    list: (state, page = 0) => request(`/api/admin/moderation?state=${state}&page=${page}`),
    decide: (report, action) => request(`/api/admin/moderation/${encodeURIComponent(report.id)}`, {
      method: 'PUT', body: JSON.stringify({ userId: report.ownerId, version: report.version, action }),
    }),
  }
}
