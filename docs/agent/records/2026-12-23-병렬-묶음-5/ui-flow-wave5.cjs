// 병렬 묶음 5 브라우저 확인. 사용: node ui-flow-wave5.cjs <스크린샷 폴더> [이름 거르기]
// 백엔드(chat-local, 격리 DB) 8080과 Vite 5173이 떠 있어야 한다. 시험 계정 ui5-*와 루틴을 만들고 그중 1개를 관리자로 바꾼다.
const { execSync, execFileSync } = require('node:child_process')
const path = require('node:path')
const { chromium } = require(execSync('npm root -g').toString().trim() + '/@playwright/cli/node_modules/playwright-core')

const BASE = process.env.BASE || 'http://127.0.0.1:5173', API = process.env.API || 'http://127.0.0.1:8080'
const DB = process.env.DB || 'timeflow_imp053_20261223'
const SHOTS = process.argv[2], PASSWORD = 'ui5-check-pass-1'
if (!SHOTS) { console.error('스크린샷 폴더가 필요해요.'); process.exit(2) }
const EXE = process.env.CHROMIUM || process.env.HOME + '/Library/Caches/ms-playwright/chromium-1234/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing'
const only = process.argv[3] ? new RegExp(process.argv[3]) : null
const run = Date.now().toString(36), WIDTHS = [320, 390, 768, 1440]
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const ymd = (date, zone = 'Asia/Seoul') => new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(date)
const sql = (query) => execFileSync('docker', ['exec', 'timeflow-chat-mysql-1', 'mysql', '-uroot',
  `-p${process.env.CHAT_DEV_ROOT_PASSWORD ?? 'local-root-only'}`, '-N', '-B', DB, '-e', query], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
let browser, passed = 0, failed = 0, serial = 0

async function api(method, url, token, body) {
  const res = await fetch(API + url, { method, headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) }, body: body && JSON.stringify(body) })
  const json = await res.json().catch(() => null)
  if (res.status >= 300) throw new Error(`${method} ${url} ${res.status} ${json?.message}`)
  return json?.data
}
async function account(tag, timeZone = 'Asia/Seoul') {
  const email = `ui5-${tag}-${run}-${++serial}@example.test`
  await api('POST', '/api/auth/signup', null, { email, nickname: '화면 확인', password: PASSWORD, agreeTerms: true, agreePrivacy: true })
  const data = await api('POST', '/api/auth/login', null, { email, password: PASSWORD })
  if (timeZone !== 'Asia/Seoul') await api('PUT', '/api/user/profile', data.accessToken, { nickname: '화면 확인', timeZone, dayStartHour: 0 })
  return { email, id: data.userId, token: data.accessToken }
}
const routine = (me, title) => api('POST', '/api/routine-records', me.token, {
  title, category: '개인', startDate: ymd(new Date(Date.now() - 3 * 86400000)), time: '07:00', duration: 30, goal: { count: 1, unit: '회' }, days: [0, 1, 2, 3, 4, 5, 6], notify: false, paused: false,
  recurrence: { frequency: 'weekly', interval: 1, weekdays: [0, 1, 2, 3, 4, 5, 6], endMode: 'never', until: '', count: 10 },
})
const failing = { status: 500, contentType: 'application/json', body: JSON.stringify({ success: false, message: '서버 오류(시험)' }) }
const HISTORY = /\/api\/routine-records\/[^/]+\/history/

function tools(name) {
  const lines = [], problems = [], contexts = []
  const t = {
    lines, problems, contexts, expected: [],
    check(good, text) { good ? passed++ : failed++; lines.push(`${good ? 'PASS' : 'FAIL'} [${name}] ${text}`) },
    note(text) { lines.push(`INFO [${name}] ${text}`) },
    watch(page) {
      page.setDefaultTimeout(15000)
      page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push(`${m.type()} ${m.text().slice(0, 160)} ${m.location()?.url ?? ''}`) })
      page.on('pageerror', (e) => problems.push(`pageerror ${e.message.slice(0, 160)}`))
    },
    async open(width, me) {
      const context = await browser.newContext({ viewport: { width, height: width < 600 ? 780 : 900 }, timezoneId: 'Asia/Seoul', locale: 'ko-KR' })
      contexts.push(context)
      const page = await context.newPage()
      t.watch(page)
      if (me) {
        await page.goto(BASE + '/auth/login')
        await page.fill('#login-email', me.email); await page.fill('#login-password', PASSWORD); await page.press('#login-password', 'Enter')
        await page.waitForURL((u) => !u.pathname.startsWith('/auth/login'))
      }
      return page
    },
    shot: (page, label) => page.screenshot({ path: path.join(SHOTS, `${name}-${label}.png`), fullPage: true }),
    async overflow(page, label) {
      const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      t.check(over <= 0, `${label} 가로 넘침 없음(${over}px)`)
    },
  }
  return t
}

const flows = {}

flows.windows = async (t) => {
  const me = await account('admin')
  sql(`UPDATE users SET role='ADMIN' WHERE id='${me.id}'; INSERT INTO user_role(user_id, role, granted_at) VALUES ('${me.id}','SUPER_ADMIN', UTC_TIMESTAMP(6))`)
  const user = await t.open(1440, me)
  const cookie = (await user.context().cookies(BASE + '/api/auth/login')).find((c) => c.name === 'tb_device')
  t.check(Boolean(cookie) && cookie.httpOnly && cookie.sameSite === 'Strict' && cookie.path === '/api/auth/login', `tb_device 쿠키 HttpOnly·Strict·로그인 경로(${cookie ? [cookie.httpOnly, cookie.sameSite, cookie.path].join(',') : '없음'})`)

  await user.locator('.profile-button').click()
  const [admin] = await Promise.all([user.waitForEvent('popup'), user.getByRole('button', { name: /관리자/ }).click()])
  t.watch(admin)
  await admin.waitForLoadState('networkidle')
  t.check(admin.url().includes('/admin') && !admin.url().includes('login'), '관리자 창이 열림')

  const refreshes = []
  for (const page of [user, admin]) page.on('response', (res) => { if (res.url().endsWith('/api/auth/refresh')) refreshes.push(res.status()) })
  for (let round = 1; round <= 3; round++) {
    // 창마다 첫 API 요청 하나를 401로 바꿔 두 창이 함께 갱신하게 한다
    for (const page of [user, admin]) {
      let once = false
      await page.unrouteAll()
      await page.route((url) => url.pathname.startsWith('/api/') && !url.pathname.startsWith('/api/auth/refresh'), (route) => {
        if (once) return route.continue()
        once = true
        return route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ success: false, message: '만료(시험)' }) })
      })
    }
    t.expected.push(/status of 401/)
    await Promise.all([user.reload(), admin.reload()])
    await Promise.all([user.waitForLoadState('networkidle'), admin.waitForLoadState('networkidle')])
    await sleep(500)
    const stays = await Promise.all([user, admin].map((page) => page.evaluate(() => Boolean(JSON.parse(sessionStorage.getItem('timeflow.session.v1') || '{}').userId))))
    t.check(stays.every(Boolean) && !user.url().includes('login') && !admin.url().includes('login'), `동시 갱신 ${round}회차 뒤 두 창 모두 로그인 유지`)
  }
  t.check(refreshes.length >= 3 && refreshes.every((s) => s === 200), `갱신 응답 모두 200(${refreshes.join(',')})`)
  await user.unrouteAll(); await admin.unrouteAll()
  await t.shot(admin, 'admin-window')

  await user.goto(BASE + '/settings/security')
  await user.getByRole('button', { name: '이 기기에서 로그아웃' }).click()
  await user.waitForURL((u) => u.pathname.startsWith('/auth/login'))
  await sleep(2500)
  t.check(admin.isClosed(), '사용자 창에서 로그아웃하면 관리자 창이 닫힘')
  const left = Number(sql(`SELECT COUNT(*) FROM refresh_token WHERE user_id='${me.id}' AND rev_utc IS NULL AND device_id=(SELECT device_id FROM (SELECT device_id FROM refresh_token WHERE user_id='${me.id}' ORDER BY c_at DESC LIMIT 1) newest)`))
  t.check(left === 0, `로그아웃한 로그인의 남은 refresh 토큰 0(${left})`)
}

flows.routines = async (t) => {
  const me = await account('routine')
  await routine(me, '아침 스트레칭'); await routine(me, '물 마시기')
  t.expected.push(/status of 500/)
  for (const width of WIDTHS) {
    const page = await t.open(width, me)
    await page.route(HISTORY, (route) => (route.request().method() === 'GET' ? route.fulfill(failing) : route.continue()))
    for (const url of ['/routines', '/']) {
      await page.goto(BASE + url)
      const retry = page.getByRole('button', { name: '다시 시도' }).first()
      await retry.waitFor()
      const state = await page.evaluate(() => ({
        unread: document.querySelectorAll('.routine-unread').length,
        boxes: [...document.querySelectorAll('.routine-unread')].filter((el) => el.parentElement.querySelector('input[type=checkbox]')).length,
        said: [...document.querySelectorAll('.routine-unread .sr-only')].map((el) => el.textContent.trim()),
      }))
      t.check(state.unread >= 2 && state.boxes === 0 && state.said.every((s) => s === '확인하지 못함'), `${width} ${url} 못 읽은 루틴은 '–'이고 체크박스 없음(${state.unread}, ${state.boxes})`)
      await t.overflow(page, `${width} ${url}`)
      await t.shot(page, `${url === '/' ? 'home' : 'routines'}-unread-${width}`)
    }
    await page.unroute(HISTORY)
    await page.goto(BASE + '/routines')
    await page.locator('input[type=checkbox]').first().waitFor()
    await page.route(HISTORY, (route) => (route.request().method() === 'GET' ? route.fulfill(failing) : route.continue()))
    await page.reload()
    const retry = page.getByRole('button', { name: '다시 시도' }).first()
    await retry.waitFor()
    await page.unroute(HISTORY)
    await retry.focus(); await page.keyboard.press('Enter')
    await page.locator('.routine-unread').first().waitFor({ state: 'detached' })
    const focus = await page.evaluate(() => document.activeElement?.tagName)
    t.check(Boolean(focus) && focus !== 'BODY', `${width} 키보드로 다시 시도하면 체크박스가 돌아오고 포커스가 남음(${focus})`)
    // 저장은 되고 다시 읽기만 실패하면 체크는 저장한 대로 남는다
    const box = page.locator('input[type=checkbox]').first()
    const want = !(await box.isChecked())
    await page.route(HISTORY, (route) => (route.request().method() === 'GET' ? route.fulfill(failing) : route.continue()))
    await box.click()
    await page.getByText('바꾼 내용은 저장했어요').first().waitFor()
    t.check((await box.isChecked()) === want, `${width} 저장 뒤 다시 읽기 실패: 체크 유지(${want})와 안내`)
    await t.shot(page, `routines-saved-stale-${width}`)
    await page.unroute(HISTORY)
    await box.click()
    await sleep(600)
    await page.context().close()
  }
}

flows.zone = async (t) => {
  const me = await account('zone', 'America/Los_Angeles')
  const accountDay = ymd(new Date(), 'America/Los_Angeles'), browserDay = ymd(new Date())
  t.note(`브라우저(서울) ${browserDay}, 계정(LA) ${accountDay}`)
  const label = `${Number(accountDay.slice(5, 7))}월 ${Number(accountDay.slice(8))}일`
  for (const width of [390, 1440]) {
    const page = await t.open(width, me)
    await page.goto(BASE + '/')
    await page.getByText(label).first().waitFor().catch(() => {})
    t.check((await page.locator('body').innerText()).includes(label), `${width} 오늘 화면이 계정 날짜(${label})`)
    await t.overflow(page, `${width} /`)
    await t.shot(page, `home-${width}`)
    await page.goto(BASE + '/planner/daily')
    await page.getByText('시각과 날짜는 계정 시간대').first().waitFor()
    t.check((await page.locator('body').innerText()).includes(label), `${width} 일간 플래너가 계정 날짜와 시간대 안내`)
    await t.shot(page, `planner-daily-${width}`)
    await page.goto(BASE + '/planner/weekly?date=2026-12-10')
    await page.waitForLoadState('networkidle')
    await t.overflow(page, `${width} /planner/weekly`)
    await t.shot(page, `planner-weekly-${width}`)
  }
}

flows.donut = async (t) => {
  const me = await account('donut')
  for (const width of WIDTHS) {
    const page = await t.open(width, me)
    for (const url of ['/stats/daily', '/planner/monthly', '/stats']) {
      await page.goto(BASE + url)
      await page.waitForLoadState('networkidle')
      const stripes = await page.evaluate(() => [...document.querySelectorAll('*')].filter((el) => getComputedStyle(el).backgroundImage.includes('repeating-linear-gradient') && el.offsetWidth > 0).length)
      if (stripes || url !== '/stats') t.check(stripes >= 1, `${width} ${url} '휴식' 줄무늬(${stripes}곳)`)
      else t.note(`${width} /stats 기본 배치에 도넛 없음`)
      await t.overflow(page, `${width} ${url}`)
      await t.shot(page, `${url.replaceAll('/', '')}-donut-${width}`)
    }
    await page.context().close()
  }
}

flows.inputs = async (t) => {
  const me = await account('input')
  for (const width of [320, 390]) {
    const page = await t.open(width, me)
    for (const url of ['/planner/daily', '/routines?new=1', '/settings/profile']) {
      await page.goto(BASE + url)
      await page.waitForLoadState('networkidle')
      const small = await page.evaluate(() => [...document.querySelectorAll('input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=color]):not([type=file]), select, textarea')]
        .filter((el) => el.offsetWidth > 0 && parseFloat(getComputedStyle(el).fontSize) < 16)
        .map((el) => `${el.tagName}.${el.className}:${getComputedStyle(el).fontSize}`))
      t.note(`${width} ${url} 16px 미만 입력 ${small.length}개 ${[...new Set(small)].slice(0, 4).join(' ')}`)
      await t.overflow(page, `${width} ${url}`)
    }
    await page.context().close()
  }
}

;(async () => {
  browser = await chromium.launch({ executablePath: EXE })
  for (const [name, flow] of Object.entries(flows)) {
    if (only && !only.test(name)) continue
    const t = tools(name)
    try { await flow(t) } catch (error) { t.check(false, `중단: ${error.message.split('\n')[0]}`) }
    const unexpected = t.problems.filter((p) => !t.expected.some((re) => re.test(p)))
    t.check(unexpected.length === 0, `뜻하지 않은 콘솔 오류·경고 0(${unexpected.length}) ${[...new Set(unexpected)].slice(0, 3).join(' | ')}`)
    console.log(t.lines.join('\n'))
    for (const context of t.contexts) await context.close().catch(() => {})
  }
  console.log(`\nPASS ${passed} / FAIL ${failed}`)
  await browser.close()
  process.exit(failed ? 1 : 0)
})()
