// 앱(Capacitor)에서 상태 표시줄을 화면 테마에 맞추고, 키보드가 열리면 하단 탭을 숨기고 고른 칸을 보이는 자리로 옮긴다(DESIGN.md Mobile and platform interaction). 웹에서는 아무 일도 하지 않는다.
import { watch } from 'vue'
import { inApp } from '../features/auth/session.js'
import { shownTheme } from '../store/theme.js'

// 플러그인은 앱에서만 내려받는다
async function load() {
  const [{ Capacitor, registerPlugin }, { Keyboard }, { StatusBar }] = await Promise.all([import('@capacitor/core'), import('@capacitor/keyboard'), import('@capacitor/status-bar')])
  return { platform: Capacitor.getPlatform(), Keyboard, StatusBar, WindowBackground: registerPlugin('WindowBackground') }
}

export async function installNativeShell({ plugins, doc = document, theme = shownTheme } = {}) {
  if (!inApp) return
  const { platform, Keyboard, StatusBar, WindowBackground } = plugins ?? await load()
  const root = doc.documentElement, view = doc.defaultView, android = platform === 'android'

  const reveal = () => { if (root.dataset.keyboard) doc.activeElement?.scrollIntoView({ block: 'nearest' }) }
  Keyboard.addListener('keyboardWillShow', () => { root.dataset.keyboard = 'open' })
  Keyboard.addListener('keyboardWillHide', () => { delete root.dataset.keyboard })
  // 웹뷰는 알림보다 늦게 줄어들 때가 많다. 줄어든 뒤에 옮겨야 칸이 키보드 위에 온다
  Keyboard.addListener('keyboardDidShow', reveal)
  view.addEventListener('resize', reveal)

  // Android 14까지는 플러그인이 화면을 상태 표시줄 아래로 넣고 표시줄을 검게 칠한다
  if (android) StatusBar.setOverlaysWebView({ overlay: false })
  // iOS는 플러그인이 키보드 위의 다음 칸·완료 줄을 없앤다. 숫자 칸과 여러 줄 칸은 그 줄이 있어야 키보드를 닫는다
  else Keyboard.setAccessoryBarVisible({ isVisible: true })
  // 'LIGHT'는 밝은 바탕에 쓰는 어두운 글자다
  const setStyle = () => StatusBar.setStyle({ style: theme.value === 'dark' ? 'DARK' : 'LIGHT' })
  // iOS 플러그인은 화면을 다 덮는 창(카메라 등)이 닫히면 글자색을 시스템 값으로 되돌리고 알리지 않는다. 되돌린 뒤(iOS 27.3 실측 0.5초)에 다시 맞춘다
  if (!android) doc.addEventListener('visibilitychange', () => { if (doc.visibilityState === 'visible') setTimeout(setStyle, 1000) })
  watch(theme, () => {
    setStyle()
    const color = view.getComputedStyle(root).getPropertyValue('--c-canvas').trim()
    if (!android || !color) return
    StatusBar.setBackgroundColor({ color })
    // Android 15부터 위 호출이 듣지 않고, 표시줄 자리에 창 배경이 보인다
    WindowBackground.setColor({ color })
  }, { immediate: true })
}
