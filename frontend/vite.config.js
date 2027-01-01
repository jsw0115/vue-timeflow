import { readFileSync } from 'node:fs'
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
  // unsafe-inline은 style 속성과 인쇄 문서의 <style>에 필요하다
  const policy = [
    "default-src 'self'", "script-src 'self'", `connect-src 'self' ${origin}`,
    "style-src 'self' 'unsafe-inline'", "font-src 'self'",
    "img-src 'self' data: blob:", "media-src 'self' blob:", "object-src 'none'", "base-uri 'none'", "form-action 'none'",
  ].join('; ')
  return {
    name: 'timeflow-desktop',
    config: () => ({ define: { 'import.meta.env.VITE_API_BASE_URL': JSON.stringify(apiBase) } }),
    transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: policy }, injectTo: 'head-prepend' }],
  }
}

// Vite는 /admin 요청에 루트의 admin.html을 답하므로 모드마다 자기 HTML만 답하게 하고, 관리자 빌드 결과는 index.html로 둔다
function htmlEntry(admin) {
  const [from, to] = admin ? ['/index.html', '/admin.html'] : ['/admin.html', '/index.html']
  return {
    name: 'timeflow-html-entry',
    enforce: 'post',
    configureServer: (server) => () => {
      server.middlewares.use((req, _, next) => {
        if (req.url?.split('?')[0] === from) req.url = to
        next()
      })
    },
    generateBundle(_, bundle) { if (admin) bundle['admin.html'].fileName = 'index.html' },
  }
}

export default defineConfig(({ mode }) => {
  const admin = mode === 'admin'
  // Server-only value. Client secrets must never use a VITE_ prefix.
  const env = loadEnv(mode, process.cwd(), '')
  const apiTarget = env.DEV_API_TARGET || 'http://127.0.0.1:8080'
  if (!/^https?:\/\//.test(apiTarget)) throw new Error('DEV_API_TARGET must be an HTTP(S) URL')
  const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'))
  return {
    // 버그 제보에 함께 보내는 앱 버전
    define: { 'import.meta.env.VITE_APP_VERSION': JSON.stringify(version) },
    plugins: [vue(), devicePreviewPlugin(), mode === 'desktop' && desktopApp(env.VITE_API_BASE_URL), htmlEntry(admin)],
    server: {
      host: '127.0.0.1',
      port: admin ? 5174 : 5173,
      strictPort: true,
      proxy: { '/api': { target: apiTarget, changeOrigin: true } },
    },
    // 상대 경로면 /auth/login 같은 하위 주소를 새로 고칠 때 자산을 /auth/assets/에서 찾아 빈 화면이 된다. Pages는 빌드할 때 --base로 덮는다
    base: '/',
    // 사용자 개발 서버와 함께 켜도 미리 묶은 의존성을 서로 덮지 않게 관리자 캐시를 따로 둔다
    ...(admin && { cacheDir: 'node_modules/.vite-admin' }),
    build: admin ? { outDir: 'dist-admin', rollupOptions: { input: 'admin.html' } } : {},
  }
})
