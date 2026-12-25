import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'kr.timeflow.app',
  appName: 'Timebar Diary',
  webDir: 'dist',
  // 기본값(debug)은 디버그 빌드에서 플러그인과 주고받는 값을 그대로 찍어 로그인 토큰이 로그에 남는다
  loggingBehavior: 'none',
  // Android 15부터 화면이 시스템 줄 뒤까지 그려진다. 웹뷰를 그 안쪽에 놓는다
  android: { adjustMarginsForEdgeToEdge: 'auto' },
  server: { androidScheme: 'https' }
}

export default config

