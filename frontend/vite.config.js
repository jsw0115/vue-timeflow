import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'
import { devicePreviewPlugin } from './dev-preview/plugin.mjs'

export default defineConfig(({ mode }) => {
  // Server-only value. Client secrets must never use a VITE_ prefix.
  const env = loadEnv(mode, process.cwd(), '')
  const apiTarget = env.DEV_API_TARGET || 'http://127.0.0.1:8080'
  if (!/^https?:\/\//.test(apiTarget)) throw new Error('DEV_API_TARGET must be an HTTP(S) URL')
  return {
    plugins: [vue(), devicePreviewPlugin()],
    server: {
      host: '127.0.0.1',
      port: 5173,
      strictPort: true,
      proxy: { '/api': { target: apiTarget, changeOrigin: true } },
    },
    // 상대 경로면 /auth/login 같은 하위 주소를 새로 고칠 때 자산을 /auth/assets/에서 찾아 빈 화면이 된다. 데스크톱(file://로 연다)과 Pages는 빌드할 때 --base로 덮는다
    base: '/',
  }
})
