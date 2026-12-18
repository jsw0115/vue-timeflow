// 테스트에서 Vite SSR로 Vue 컴포넌트·모듈을 불러오고 문자열로 그리는 공통 도구(writing-flows.test.mjs 방식).
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import vue from '@vitejs/plugin-vue'
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { createRouter, createMemoryHistory } from 'vue-router'

const root = fileURLToPath(new URL('../../', import.meta.url))
const memoryStorage = () => { const cache = new Map(); return { getItem: k => cache.get(k) ?? null, setItem: (k, v) => cache.set(k, String(v)), removeItem: k => cache.delete(k), clear: () => cache.clear() } }
// 모듈을 읽는 순간 저장소를 건드리는 store가 있어 불러오기 전에 메모리 대체를 둔다
globalThis.localStorage = memoryStorage()
globalThis.sessionStorage = memoryStorage()

let server
export async function startSsr() {
  server = await createServer({ root, configFile: false, plugins: [vue()], server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' })
}
export async function stopSsr() { await server?.close(); server = undefined }
export const load = path => server.ssrLoadModule('/src/' + path)
export async function render(path, props = {}, url = '/') {
  const component = (await load(path)).default
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:pathMatch(.*)*', component: { render: () => null } }] })
  await router.push(url)
  await router.isReady()
  const app = createSSRApp(component, props).use(router)
  const ctx = {}
  return (await renderToString(app, ctx)) + (ctx.teleports?.body ?? '')
}
