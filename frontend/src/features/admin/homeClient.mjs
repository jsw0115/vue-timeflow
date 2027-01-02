// 관리자 첫 화면의 수를 읽고, 칸의 이름과 이어지는 목록을 정한다. 역할에 없는 수는 서버가 보내지 않는다(관리자 운영 설계 5-6).
const TODO = [
  { key: 'mentorApplications', label: '선배 심사 대기', to: '/admin/mentor-review' },
  { key: 'reports', label: '신고 대기', to: '/admin/moderation' },
  { key: 'overdueTickets', label: '48시간 넘은 문의', to: '/admin/cs' },
  { key: 'openBugs', label: '버그 미처리', to: '/admin/cs' },
  { key: 'newPosts', label: '24시간 새 글', to: '/admin/posts' },
]
/** 받은 수만 정한 순서로. 0도 보인다. */
export const todoTiles = (home) => TODO.filter(({ key }) => home?.todo?.[key] != null).map((tile) => ({ ...tile, count: home.todo[tile.key] }))
/** 운영 지표 [이름, 수]. */
export const homeMetrics = ({ members, weekly } = {}) => [
  ...(members ? [['전체 계정', members.total], ['활성 계정', members.active]] : []),
  ...(weekly ? [['7일 새 커뮤니티 글', weekly.communityPosts], ['7일 새 선배 글', weekly.mentorPosts], ['7일 선배 답변', weekly.mentorAnswers]] : []),
]
export const loadHome = (request) => request('/api/admin/home')
