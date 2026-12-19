import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'kr.timeflow.app',
  appName: 'Timebar Diary',
  webDir: 'dist',
  server: { androidScheme: 'https' }
}

export default config

