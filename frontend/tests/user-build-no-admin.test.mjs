// 사용자 앱(src/main.js)에 관리자 화면·관리자 API 호출·관리자 주소가 없는지 확인한다.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, before, test } from 'node:test'
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { importsOf, reachable } from './helpers/imports.mjs'
import { load, startSsr, stopSsr } from './helpers/ssr.mjs'

before(startSsr)
after(stopSsr)

const ADMIN_FILE = /^(views\/admin\/|features\/admin\/|admin\/|AdminApp\.vue$)/

test('import를 따라가는 시험 도구는 정적·부수 효과·동적·다시 내보내기·워커 경로를 모두 읽는다', () => {
  const source = `import a from './a.js'
import {
  b,
} from "./b.mjs"
import './c.css'
const d = () => import('./d.vue')
export * from './e.js'
export { f } from '../f.js'
new Worker(new URL('./g.js', import.meta.url))
import 'vue'`
  assert.deepEqual(importsOf(source), ['./a.js', './b.mjs', './c.css', './d.vue', './e.js', '../f.js', './g.js'])
})

test('사용자 앱이 가져오는 파일에 views/admin, AdminApp, features/admin이 없다', () => {
  const files = reachable('main.js')
  // 따라가기가 끊기면 통과해 버리므로, 반드시 닿아야 하는 화면을 함께 본다
  for (const reached of ['App.vue', 'views/auth/LoginView.vue', 'components/NoticeBanner.vue', 'views/settings/SettingsSupportView.vue', 'workers/search.worker.js']) assert.ok(files.includes(reached), reached)
  assert.deepEqual(files.filter((file) => ADMIN_FILE.test(file)), [])
})

test('사용자 앱이 가져오는 파일에 관리자 API 주소가 없다', () => {
  const files = reachable('main.js').filter((file) => /\.(vue|m?js|json|css)$/.test(file)).map((file) => [file, readFileSync(new URL(file, new URL('../src/', import.meta.url)), 'utf8')])
  for (const word of ['/api/admin', 'recovery-check', 'temporary-password']) assert.deepEqual(files.filter(([, text]) => text.includes(word)).map(([file]) => file), [], word)
})

test("사용자 라우터의 '/admin'과 '/sitemap'은 '찾을 수 없음'이다", async () => {
  const { router } = await load('router/index.js')
  for (const path of ['/admin', '/admin/cs', '/admin/notices', '/sitemap', '/screens/S-01']) assert.equal(router.resolve(path).name, '찾을 수 없음', path)
  assert.deepEqual(router.getRoutes().filter((route) => route.meta.admin).map((route) => route.path), [])
})

test('사용자 앱의 로그인 화면에는 회원가입과 비밀번호 찾기 링크가 있다', async () => {
  const { router } = await load('router/index.js')
  const { default: LoginView } = await load('views/auth/LoginView.vue')
  await router.push('/auth/login')
  const html = await renderToString(createSSRApp(LoginView).use(router))
  assert.match(html, /href="\/auth\/signup"/)
  assert.match(html, /href="\/auth\/reset-password"/)
})
