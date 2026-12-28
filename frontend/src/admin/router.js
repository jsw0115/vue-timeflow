// 관리자 앱의 라우터. 관리자 화면, 화면 상세, 로그인만 두고 나머지 주소는 /admin으로 보낸다.
import { createRouter, createWebHistory, createWebHashHistory, createMemoryHistory } from 'vue-router'
import { adminItems } from './menu.js'
import { scrollTopOnPathChange } from '../router/scrollTop.mjs'
import { holdWhileAsking } from '../router/holdWhileAsking.mjs'
import ScreenDetail from '../views/ScreenDetail.vue'
import LoginView from '../views/auth/LoginView.vue'
import { session } from '../features/auth/session.js'

export const adminRoutes = [
  ...adminItems.map((item) => ({
    path: item.path,
    name: item.name,
    component: item.component,
    meta: { label: item.name, title: item.title, admin: true, adminRoles: item.roles ?? [] },
  })),
  { path: '/screens/:id', name: '화면 상세', component: ScreenDetail, meta: { label: '전체 화면', title: '화면 상세', admin: true, adminRoles: [] } },
  { path: '/auth/login', name: '로그인', component: LoginView, meta: { label: '로그인', title: '로그인', bare: true } },
  { path: '/:pathMatch(.*)*', redirect: '/admin' },
// adminSite: 로그인 화면처럼 사용자 앱과 함께 쓰는 화면이 관리자 앱인지 안다
].map((route) => ({ ...route, meta: { ...route.meta, adminSite: true } }))

export const router = createRouter({
  // Node(테스트의 SSR 불러오기)에는 window가 없어 메모리 기록을 쓴다
  history: typeof window === 'undefined' ? createMemoryHistory() : import.meta.env.VITE_ROUTER_MODE === 'hash' ? createWebHashHistory() : createWebHistory(),
  routes: adminRoutes,
})
// 로그인하지 않았으면 관리자 화면을 그리기 전에 로그인으로 보낸다. 권한은 서버가 따로 확인한다
router.beforeEach((to) => to.meta.bare || session.userId ? true : { path: '/auth/login', query: { redirect: to.fullPath } })
router.afterEach(scrollTopOnPathChange)
holdWhileAsking(router)
