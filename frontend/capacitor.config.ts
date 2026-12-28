import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'kr.timeflow.app',
  appName: 'Timebar Diary',
  webDir: 'dist',
  // 기본값(debug)은 디버그 빌드에서 플러그인과 주고받는 값을 그대로 찍어 로그인 토큰이 로그에 남는다
  loggingBehavior: 'none',
  // 시스템 줄의 여백은 MainActivity가, 색은 화면이 정한다. 이 플러그인은 화면을 돌리거나 접을 때 색을 시스템 테마로 되돌려 앱 테마와 어긋난다
  plugins: { SystemBars: { disabled: true } },
  server: { androidScheme: 'https' }
}

export default config

