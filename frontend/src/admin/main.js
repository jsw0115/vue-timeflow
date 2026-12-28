// 관리자 앱의 진입점. 네이티브 셸·내보내기 정리·뒤로 버튼은 사용자 앱에만 있다.
import { createApp } from 'vue'
import RootAdmin from './RootAdmin.vue'
import { router } from './router.js'
// 불러오는 순서는 사용자 앱(src/main.js)과 같다
import '../design-system/tokens.css'
import '../design-system/layout.css'
import '../styles.css'
import '../interaction.css'
import '../typography.css'
import '../design-system/components.css'
import { applyAppearance } from '../store/appearance'
import { applyTheme, watchSystemTheme } from '../store/theme'
import { installViewportHeight } from '../shell/viewport.js'
import { drawSignedIn } from '../features/auth/session.js'
applyAppearance()
applyTheme()
installViewportHeight()
watchSystemTheme()
drawSignedIn(() => createApp(RootAdmin).use(router).mount('#app'), () => { router.push('/auth/login') })
