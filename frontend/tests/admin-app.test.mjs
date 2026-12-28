// 관리자 앱의 진입점·라우터·빌드가 사용자 앱과 따로 서는지 확인한다.
import assert from 'node:assert/strict'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, relative, resolve } from 'node:path'
import { after, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { build, createServer, resolveConfig } from 'vite'
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { load, startSsr, stopSsr } from './helpers/ssr.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))

before(startSsr)
after(stopSsr)

test('관리자 라우터에는 메뉴의 모든 주소, 화면 상세, 로그인이 있다', async () => {
  const { router } = await load('admin/router.js')
  const { adminItems } = await load('admin/menu.js')
  assert.ok(adminItems.length >= 12)
  for (const path of [...adminItems.map((item) => item.path), '/screens/:id', '/auth/login']) {
    const { matched, redirectedFrom } = router.resolve(path.replace(':id', 'S-01'))
    assert.equal(matched.at(-1)?.path, path)
    assert.equal(redirectedFrom, undefined)
  }
  assert.equal(router.resolve('/auth/login').meta.bare, true)
  assert.ok(router.getRoutes().every((route) => route.meta.adminSite === true), '모든 경로가 meta.adminSite다')
  assert.deepEqual(router.resolve('/admin/cs').meta.adminRoles, ['ADMIN_OPS'])
})

/** 라우터가 로그인한 사람으로 보게 하고, 끝나면 돌려놓는다. */
async function signedIn(t) {
  const { session } = await load('features/auth/session.js')
  session.userId = 'admin1'
  t.after(() => { delete session.userId })
}

test('관리자 라우터는 스크롤 올림과 뒤로·앞으로 붙들기를 건다', () => {
  const source = readFileSync(resolve(root, 'src/admin/router.js'), 'utf8')
  assert.match(source, /^router\.afterEach\(scrollTopOnPathChange\)/m)
  assert.match(source, /^holdWhileAsking\(router\)$/m)
})

test("'/'와 모르는 주소는 /admin으로 간다", async (t) => {
  await signedIn(t)
  const { router } = await load('admin/router.js')
  for (const path of ['/', '/settings', '/nope']) {
    await router.push('/admin/cs')
    await router.push(path)
    assert.equal(router.currentRoute.value.path, '/admin', path)
  }
})

test('관리자 앱은 사용자 라우터(router/index.js)와 사용자 셸(App.vue)을 가져오지 않는다', () => {
  const seen = new Set()
  const follow = (file) => {
    if (seen.has(file)) return
    seen.add(file)
    if (!/\.(vue|m?js)$/.test(file)) return
    for (const [, spec] of readFileSync(file, 'utf8').matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*)['"](\.{1,2}\/[^'"?]+)/g)) {
      const base = resolve(dirname(file), spec)
      const found = ['', '.js', '.mjs', '.vue', '/index.js'].map((end) => base + end).find((path) => existsSync(path) && statSync(path).isFile())
      assert.ok(found, `${file}: ${spec}`)
      follow(found)
    }
  }
  follow(resolve(root, 'src/admin/main.js'))
  const files = [...seen].map((file) => relative(resolve(root, 'src'), file))
  for (const reached of ['AdminApp.vue', 'views/auth/LoginView.vue', 'views/admin/AdminCsView.vue']) assert.ok(files.includes(reached), reached)
  assert.deepEqual(files.filter((file) => file === 'router/index.js' || file === 'App.vue'), [])
})

test('로그인은 셸 없이, 관리자 화면은 관리자 셸로 그린다', async (t) => {
  await signedIn(t)
  const { router } = await load('admin/router.js')
  const { default: RootAdmin } = await load('admin/RootAdmin.vue')
  const draw = async (path) => {
    await router.push(path)
    return renderToString(createSSRApp(RootAdmin).use(router))
  }
  const login = await draw('/auth/login')
  assert.match(login, /class="bare-main"/)
  assert.doesNotMatch(login, /admin-shell/)
  const screen = await draw('/admin/cs')
  assert.match(screen, /class="app admin-shell"/)
  assert.doesNotMatch(screen, /bare-main/)
})

test('관리자 로그인 화면에는 회원가입과 비밀번호 찾기 링크가 없다', async (t) => {
  const { router } = await load('admin/router.js')
  const { default: RootAdmin } = await load('admin/RootAdmin.vue')
  const { sessionNotice } = await load('features/auth/session.js')
  sessionNotice.ended = true
  t.after(() => { sessionNotice.ended = false })
  await router.push('/auth/login')
  const html = await renderToString(createSSRApp(RootAdmin).use(router))
  assert.match(html, /id="login-email"/)
  assert.doesNotMatch(html, /\/auth\/signup|\/auth\/reset-password|auth-social|회원가입/)
  // 끝난 로그인의 안내도 사용자 앱의 것(이 브라우저의 기록)이 아니다
  assert.match(html, /로그인이 끝났어요\. 다시 로그인해 주세요\./)
  assert.doesNotMatch(html, /이 브라우저에 있는 것/)
})

test('화면 목록·상세에서 사용자 화면 주소는 링크가 아니라 글자다', async (t) => {
  await signedIn(t)
  const { router } = await load('admin/router.js')
  const draw = async (path, view) => {
    await router.push(path)
    return renderToString(createSSRApp((await load(view)).default).use(router))
  }
  const list = await draw('/sitemap', 'views/ScreenDirectory.vue')
  assert.match(list, /<a [^>]*href="\/admin\/cs"/)
  // '/auth/login'은 관리자 라우터에도 있지만 화면 목록의 것은 사용자 화면이다
  for (const path of ['/planner', '/auth/login']) {
    assert.doesNotMatch(list, new RegExp(`href="${path}"`), path)
    assert.match(list, new RegExp(`>${path}<`), path)
  }
  const detail = await draw('/screens/PLAN-001', 'views/ScreenDetail.vue')
  assert.doesNotMatch(detail, /href="\/planner/)
  assert.match(detail, />\/planner\/weekly</)
  assert.match(detail, /href="\/sitemap"/)
})

test('백엔드 허용 출처에 관리자 개발 주소가 있다', () => {
  for (const file of ['../backend/src/main/resources/application.yml', '../backend/src/main/resources/application-chat-local.yml', '../backend/.env.example']) {
    const line = readFileSync(resolve(root, file), 'utf8').split('\n').find((row) => /^\s*(allowed-origins:|APP_CORS_ALLOWED_ORIGINS=)/.test(row))
    for (const origin of ['http://localhost:5174', 'http://127.0.0.1:5174']) assert.ok(line.includes(origin), `${file}: ${origin}`)
  }
})

async function page(mode, path) {
  // Vite는 port 0을 기본값(5173)으로 읽어, 쓰고 있는 개발 서버를 피해 높은 번호를 준다
  const server = await createServer({ root, mode, logLevel: 'silent', optimizeDeps: { noDiscovery: true, include: [] }, server: { port: 15274, strictPort: false, hmr: false } })
  try {
    await server.listen()
    const answer = await fetch(`http://127.0.0.1:${server.httpServer.address().port}${path}`, { headers: { Accept: 'text/html' } })
    return await answer.text()
  } finally { await server.close() }
}

test('개발 서버는 모드마다 자기 화면만 답한다', async () => {
  for (const path of ['/', '/admin', '/admin/cs', '/auth/login']) assert.match(await page('admin', path), /src="\/src\/admin\/main\.js/, path)
  // admin.html이 있어도 사용자 개발 서버의 /admin은 그대로 사용자 앱이다
  for (const path of ['/', '/admin', '/admin/cs']) assert.match(await page('development', path), /src="\/src\/main\.js/, path)
})

test('관리자 개발 서버는 5174의 /api 프록시이고, 빌드는 dist-admin/index.html이다', async () => {
  const { server } = await resolveConfig({ root, mode: 'admin', logLevel: 'silent' }, 'serve')
  assert.deepEqual([server.host, server.port, server.strictPort, Object.keys(server.proxy)], ['127.0.0.1', 5174, true, ['/api']])
  const scripts = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8')).scripts
  // 두 개발 서버를 함께 켜도 미리 묶은 의존성을 서로 덮지 않는다
  assert.match((await resolveConfig({ root, mode: 'admin', logLevel: 'silent' }, 'serve')).cacheDir, /\.vite-admin$/)
  assert.deepEqual([scripts['dev:admin'], scripts['build:admin']], ['vite --mode admin', 'vite build --mode admin'])

  let outDir
  const { output } = await build({ root, mode: 'admin', logLevel: 'silent', build: { write: false }, plugins: [{ name: 'see-out-dir', configResolved: (config) => { outDir = config.build.outDir } }] })
  assert.equal(outDir, 'dist-admin')
  const pages = output.filter((file) => file.fileName.endsWith('.html'))
  assert.deepEqual(pages.map((file) => file.fileName), ['index.html'])
  assert.match(pages[0].source, /<script type="module" crossorigin src="\/assets\//)
})
