// 테스트에서 Vite SSR로 Vue 컴포넌트·모듈을 불러오고 문자열로 그리는 공통 도구(writing-flows.test.mjs 방식).
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import vue from '@vitejs/plugin-vue'
import { compile, createRenderer, createSSRApp, h, markRaw, ssrContextKey } from 'vue'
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
async function build(path, props, url, slots) {
  const component = (await load(path)).default
  const router = createRouter({ history: createMemoryHistory(), routes: ['/dday/:id', '/:pathMatch(.*)*'].map((path) => ({ path, component: { render: () => null } })) })
  await router.push(url)
  await router.isReady()
  return { component, app: createSSRApp({ render: () => h(component, props, slots) }).use(router) }
}
export async function render(path, props = {}, url = '/', slots = {}) {
  const { app } = await build(path, props, url, slots)
  const ctx = {}
  return (await renderToString(app, ctx)) + (ctx.teleports?.body ?? '')
}
// 한 번 그린 뒤 컴포넌트의 setupState를 vm으로 돌려준다. dev 모드 <script setup>은 바인딩을 setupState에 두므로 핸들러를 직접 부를 수 있다(가짜 DOM이 없어서).
export async function mount(path, props = {}, url = '/', slots = {}) {
  const { component, app } = await build(path, props, url, slots)
  let vm
  app.mixin({ created() { if (this.$.type === component) vm = this.$.setupState } })
  const html = await renderToString(app)
  return { vm, html }
}
/** SFC의 실제 template을 브라우저용으로 엮어 흉내 낸 요소에 그린다. value는 Vue DOM처럼 다시 그릴 때마다 지금 값과 다르면 덮어쓴다. 누르기·포커스·감시를 시험할 때 쓴다. stubs는 비울 이름 목록이거나, slot을 그려야 하면 {이름: 컴포넌트}다. plugins는 router처럼 앱에 붙일 것이다. */
export async function drawn(file, props, stubs = [], plugins = []) {
  const sfc = (await load(file)).default, source = readFileSync(new URL('../../src/' + file, import.meta.url), 'utf8')
  const all = (el) => [el, ...el.kids.flatMap(all)]
  // 실제 DOM 요소처럼 ref에 넣어도 반응형으로 감싸지 않는다
  const node = (tag, text = '') => markRaw({ tag, text, on: {}, kids: [], up: null, get parentElement() { return this.up }, get options() { return all(this).filter((el) => el.tag === 'option') }, contains(el) { return all(this).includes(el) }, querySelector(selector) { const key = selector.match(/^\[data-key="(.*)"\]$/)?.[1]; return all(this).find((el) => key !== undefined && el['data-key'] === key) ?? null }, focus() { document.activeElement = this }, addEventListener(name, run) { this.on[name] = run }, removeEventListener(name, run) { if (this.on[name] === run) delete this.on[name] }, setPointerCapture() {}, releasePointerCapture() {}, hasPointerCapture() { return false }, getBoundingClientRect() { return { top: 0, left: 0, width: 0, height: 0, bottom: 0, right: 0 } }, scrollIntoView() {}, getRootNode() { return this } })
  const { createApp } = createRenderer({
    createElement: (tag) => node(tag), createText: (text) => node('#text', text), createComment: () => node('#comment'), setText(el, text) { el.text = text }, setElementText(el, text) { el.text = text }, setScopeId() {},
    insert(el, up, before) { if (el.up) el.up.kids.splice(el.up.kids.indexOf(el), 1); el.up = up; up.kids.splice(before ? up.kids.indexOf(before) : up.kids.length, 0, el) },
    // 브라우저처럼 포커스를 쥔 요소가 사라지면 포커스는 body로 풀린다
    remove(el) { if (globalThis.document?.body && all(el).includes(document.activeElement)) document.activeElement = document.body; if (el.up) { el.up.kids.splice(el.up.kids.indexOf(el), 1); el.up = null } },
    parentNode: (el) => el.up, nextSibling: (el) => el.up.kids[el.up.kids.indexOf(el) + 1] ?? null,
    patchProp(el, key, _, value) {
      if (/^on[A-Z]/.test(key)) el.on[key.slice(2).toLowerCase()] = value
      else if (key === 'value') { if (el.value !== String(value ?? '')) el.value = String(value ?? '') }
      else el[key] = value
    },
  })
  const template = source.slice(source.indexOf('<template>') + 10, source.lastIndexOf('</template>'))
  const stub = { render: () => null }
  // let 변수는 getter로 나온다. 값으로 베끼면 template이 처음 값(retryAction의 null 등)만 본다
  const setup = (own, context) => { const { __isScriptSetup, ...state } = Object.getOwnPropertyDescriptors(sfc.setup(own, context)); return Object.defineProperties({}, state) }
  const app = createApp({ ...sfc, ssrRender: undefined, setup, render: compile(template), components: Array.isArray(stubs) ? Object.fromEntries(stubs.map((name) => [name, stub])) : stubs }, props)
  const root = node('root')
  app.provide(ssrContextKey, {})
  for (const plugin of plugins) app.use(plugin)
  app.mount(root)
  return { app, root, find: (tag) => all(root).filter((el) => el.tag === tag), text: () => all(root).map((el) => el.text).join(''), inputs: () => all(root).filter((el) => el.tag === 'input') }
}
