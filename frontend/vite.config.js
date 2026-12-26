import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'
import { devicePreviewPlugin } from './dev-preview/plugin.mjs'
import { normalizeApiBase } from './src/features/auth/apiEndpoint.mjs'

// 데스크톱 앱(timebar://app)에는 같은 출처의 서버가 없어 API 주소를 빌드할 때 정하고, CSP로 요청이 그 서버로만 나가게 한다
function desktopApp(address) {
  const apiBase = address?.trim() || 'http://localhost:8080'
  const { protocol, hostname, origin } = new URL(normalizeApiBase(apiBase))
  // * 는 CSP connect-src에서 와일드카드가 되어 요청이 한 서버로만 나가지 않는다
  if (hostname.includes('*') || (protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(hostname))) {
    throw new Error('Desktop builds need one HTTPS API host (no wildcard), or HTTP on this computer (localhost, 127.0.0.1).')
  }
  // jsdelivr는 styles.css의 글꼴, unsafe-inline은 style 속성과 인쇄 문서의 <style>에 필요하다
  const policy = [
    "default-src 'self'", "script-src 'self'", `connect-src 'self' ${origin}`,
    "style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net", "font-src 'self' https://cdn.jsdelivr.net",
    "img-src 'self' data: blob:", "media-src 'self' blob:", "object-src 'none'", "base-uri 'none'", "form-action 'none'",
  ].join('; ')
  return {
    name: 'timeflow-desktop',
    config: () => ({ define: { 'import.meta.env.VITE_API_BASE_URL': JSON.stringify(apiBase) } }),
    transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: policy }, injectTo: 'head-prepend' }],
  }
}

export default defineConfig(({ mode }) => {
  // Server-only value. Client secrets must never use a VITE_ prefix.
  const env = loadEnv(mode, process.cwd(), '')
  const apiTarget = env.DEV_API_TARGET || 'http://127.0.0.1:8080'
  if (!/^https?:\/\//.test(apiTarget)) throw new Error('DEV_API_TARGET must be an HTTP(S) URL')
  return {
    plugins: [vue(), devicePreviewPlugin(), mode === 'desktop' && desktopApp(env.VITE_API_BASE_URL)],
    server: {
      host: '127.0.0.1',
      port: 5173,
      strictPort: true,
      proxy: { '/api': { target: apiTarget, changeOrigin: true } },
    },
    // 상대 경로면 /auth/login 같은 하위 주소를 새로 고칠 때 자산을 /auth/assets/에서 찾아 빈 화면이 된다. Pages는 빌드할 때 --base로 덮는다
    base: '/',
  }
})
