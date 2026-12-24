// 앱(Capacitor)의 Android 뒤로 가기 순서: 열린 창 → 앞 화면 → 탭의 첫 화면 → 오늘 → 앱 내려두기(PLATFORM_DESIGN_GUIDE 5-4). 웹에서는 아무 일도 하지 않는다.
import { onScopeDispose, toValue, watch } from 'vue'
import { isNavigationFailure, NavigationFailureType } from 'vue-router'
import { closeTopOverlay, registerOverlay } from '../composables/useOverlayFocus.js'
import { inApp, session } from '../features/auth/session.js'
import { dayBoundary } from '../features/records/dayBoundary.mjs'
import { plannerLanding } from '../store/plannerPreferences'
import { activeDestination, DESTINATIONS, isDestinationRoot } from './destinations.mjs'

// 탭이 없는 화면(라우터의 meta.bare·meta.admin). 앞 화면이 없으면 더보기가 아니라 오늘로 간다
const OUTSIDE_TABS = /^\/(auth|system|legal|p|admin|sitemap|screens)(\/|$)/

/** 뒤로 가기 한 번이 할 일을 골라 하나만 한다. */
export function handleBack({ path, date, canGoBack, closeOverlay, back, go, minimize }) {
  if (closeOverlay()) return 'overlay'
  if (path === '/') { minimize(); return 'minimized' }
  // /planner는 고른 보기로 바로 넘어가서, 플래너 탭의 첫 화면은 그 보기다. 날짜가 붙었으면 다른 화면에서 그날을 연 것이다
  const root = isDestinationRoot(path) || (path === plannerLanding() && !date)
  if (!root && canGoBack) { back(); return 'back' }
  const to = root || OUTSIDE_TABS.test(path) ? '/' : DESTINATIONS.find((d) => d.id === activeDestination(path, { date, today: dayBoundary.today() })).path
  go(to)
  return to === '/' ? 'today' : 'root'
}

/** 앱의 뒤로 가기를 듣는다. 돌려준 함수는 그만 듣는다. plugins는 시험에서만 준다. */
export function installBackButton(router, plugins) {
  if (!inApp) return () => {}
  // 이동은 나중에 끝나고 떠나도 되는지 묻기도 한다. 끝날 때까지 다시 누른 것은 열린 창만 닫는다(두 화면을 건너뛰거나 물음을 지나치지 않게)
  let moving = ''
  const settle = () => { moving = '' }
  const move = (kind, run) => { if (!moving) { moving = kind; run() } }
  const stops = [
    router.afterEach((_to, _from, failure) => {
      // 뒤로 가다 떠나지 않기로 하면 라우터가 주소를 조금 뒤에 되돌린다. 그전의 history.state는 떠나려던 화면 것이다
      if (moving === 'back' && isNavigationFailure(failure, NavigationFailureType.aborted)) window.addEventListener('popstate', settle, { once: true })
      else settle()
    }),
    // 듣는 곳이 생기면 라우터가 오류를 콘솔에 남기지 않는다
    router.onError((error) => { settle(); console.error(error) }),
  ]
  /** 웹뷰의 기록(canGoBack)에는 새로 열기 전 문서도 있다. 라우터가 남긴 앞 화면만 보고, 로그인한 뒤에는 로그인·가입 화면으로 돌아가지 않는다. */
  const hasPrevious = () => {
    const previous = window.history.state?.back
    return Boolean(previous) && !(session.userId && previous.startsWith('/auth/'))
  }
  // 플러그인은 앱에서만 내려받는다. 플러그인 자체를 Promise로 넘기면 then을 네이티브 함수로 부르므로 모음째 넘긴다
  const listening = (plugins ? Promise.resolve(plugins) : import('@capacitor/app')).then(({ App }) => App.addListener('backButton', ({ canGoBack }) => handleBack({
    path: router.currentRoute.value.path,
    date: router.currentRoute.value.query.date,
    canGoBack: canGoBack && hasPrevious(),
    closeOverlay: closeTopOverlay,
    back: () => move('back', () => router.back()),
    go: (to) => move('go', () => router.push(to)),
    minimize: () => App.minimizeApp(),
  }))).catch(console.error)
  return () => {
    for (const stop of stops) stop()
    listening.then((handle) => handle?.remove())
  }
}

/**
 * 창이 아닌 메뉴·펼침 목록·옆 패널도 Android의 뒤로 가기가 먼저 닫게 한다.
 * 뒤로 가기가 없는 iOS와 웹에서는 등록하지 않는다. 겹침 목록에 오르면 전역 단축키가 꺼지고 아래 창의 Tab·Esc가 멈춘다.
 */
export function useBackClose(open, close) {
  if (globalThis.Capacitor?.getPlatform?.() !== 'android') return
  let unregister = null
  const release = () => { unregister?.(); unregister = null }
  watch(() => Boolean(toValue(open)), (isOpen) => {
    release()
    if (isOpen) unregister = registerOverlay(close)
  }, { immediate: true })
  onScopeDispose(release)
}
