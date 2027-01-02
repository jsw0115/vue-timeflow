// 관리자 콘솔의 메뉴와 화면. 관리자 앱의 라우터와 셸이 함께 읽는다.
import AdminHomeView from '../views/admin/AdminHomeView.vue'
import AdminUsersView from '../views/admin/AdminUsersView.vue'
import AdminMonitoringView from '../views/admin/AdminMonitoringView.vue'
import AdminNoticesView from '../views/admin/AdminNoticesView.vue'
import AdminStatsView from '../views/admin/AdminStatsView.vue'
import AdminContentView from '../views/admin/AdminContentView.vue'
import AdminCsView from '../views/admin/AdminCsView.vue'
import AdminBillingView from '../views/admin/AdminBillingView.vue'
import AdminModerationView from '../views/admin/AdminModerationView.vue'
import AdminPostsView from '../views/admin/AdminPostsView.vue'
import AdminMentorReviewView from '../views/admin/AdminMentorReviewView.vue'
import AdminAuditView from '../views/admin/AdminAuditView.vue'
import AdminSettingsView from '../views/admin/AdminSettingsView.vue'
import ScreenDirectory from '../views/ScreenDirectory.vue'

/**
 * 관리자 메뉴 — 사용자 LNB(navGroups)와 완전히 분리한다.
 * 관리자 화면은 AdminApp 셸에서만 렌더되므로 사용자 화면에 섞이지 않는다.
 * roles는 메뉴를 보일 관리자 역할이다(S1, 설계 17 3-1절). 비어 있으면 관리자 역할 아무거나, 최고 관리자는 모두 본다. 서버가 같은 규칙으로 다시 막는다.
 */
export const adminGroups = [
  {
    label: '운영',
    items: [
      // 관리자 앱 첫 화면. 역할마다 볼 수 있는 수만 서버가 보낸다
      { path: '/admin', name: '관리자 홈', icon: '⌂', component: AdminHomeView, title: '오늘 처리할 일을 확인해요', roles: [] },
      { path: '/admin/users', name: '사용자 관리', icon: '⌘', component: AdminUsersView, title: '사용자 계정을 관리해요', roles: ['ADMIN_OPS'] },
      { path: '/admin/cs', name: 'CS 관리', icon: '✉', component: AdminCsView, title: '1:1 문의를 처리해요', roles: ['ADMIN_OPS'] },
      { path: '/admin/posts', name: '새 글 확인', icon: '☰', component: AdminPostsView, title: '새 글을 확인하고 지워요', roles: ['ADMIN_OPS'] },
      // 결제는 아직 연결 전이라 메뉴에 두지 않는다. 주소는 남긴다
      { path: '/admin/billing', name: '구독/결제 관리', icon: '₩', component: AdminBillingView, title: '결제와 구독을 관리해요', roles: ['ADMIN_OPS'], hidden: true },
      { path: '/admin/moderation', name: '커뮤니티 관리', icon: '⊘', component: AdminModerationView, title: '신고와 제재를 처리해요', roles: ['ADMIN_OPS'] },
      { path: '/admin/mentor-review', name: '선배 심사', icon: '✓', component: AdminMentorReviewView, title: '선배 인증을 심사해요', roles: ['ADMIN_MENTOR_REVIEW'] },
    ],
  },
  {
    label: '콘텐츠',
    items: [
      { path: '/admin/content', name: '콘텐츠 관리', icon: '▦', component: AdminContentView, title: '명언·템플릿·스티커팩 관리', roles: ['ADMIN_CONTENT'] },
      { path: '/admin/notices', name: '공지/팝업', icon: '◈', component: AdminNoticesView, title: '공지와 팝업을 관리해요', roles: ['ADMIN_OPS', 'ADMIN_CONTENT'] },
    ],
  },
  {
    label: '시스템',
    items: [
      { path: '/admin/stats', name: '관리자 통계', icon: '◔', component: AdminStatsView, title: '서비스 지표를 확인해요', roles: [] },
      { path: '/admin/logs', name: '로그/모니터링', icon: '▧', component: AdminMonitoringView, title: '시스템 상태를 모니터링해요', roles: ['ADMIN_SYSTEM'] },
      { path: '/admin/audit', name: '감사 로그', icon: '◑', component: AdminAuditView, title: '관리자 조치 이력', roles: ['ADMIN_SYSTEM'] },
      { path: '/admin/settings', name: '관리자 설정', icon: '⚙', component: AdminSettingsView, title: '서비스 정책과 권한을 설정해요', roles: ['ADMIN_SYSTEM'] },
      { path: '/sitemap', name: '전체 화면', icon: '▥', component: ScreenDirectory, title: '기획된 화면을 모두 둘러봐요', roles: [] },
    ],
  },
]
export const adminItems = adminGroups.flatMap((g) => g.items)
