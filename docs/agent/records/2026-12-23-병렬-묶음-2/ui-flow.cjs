// 병렬 묶음 2 브라우저 확인. 사용: UI_PASSWORD=<8자 이상 시험용 비밀번호> node ui-flow.cjs <스크린샷 폴더> [이름 거르기]
// 백엔드(chat-local) 8080과 Vite 5173이 떠 있어야 한다. 격리 개발 DB에 시험 계정과 자료를 만든다. 13번은 관리자 API를 응답 대체로 확인한다.
const { execSync } = require('node:child_process')
const path = require('node:path')
const { chromium } = require(execSync('npm root -g').toString().trim() + '/@playwright/cli/node_modules/playwright-core')

const BASE = process.env.BASE || 'http://127.0.0.1:5173', API = process.env.API || 'http://127.0.0.1:8080'
const PASSWORD = process.env.UI_PASSWORD, SHOTS = process.argv[2]
if (!PASSWORD || PASSWORD.length < 8 || !SHOTS) { console.error('UI_PASSWORD(8자 이상)와 스크린샷 폴더가 필요해요.'); process.exit(2) }
const EXE = process.env.CHROMIUM || process.env.HOME + '/Library/Caches/ms-playwright/chromium-1234/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing'
const only = process.argv[3] ? new RegExp(process.argv[3]) : null
const run = Date.now().toString(36)
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const ymd = (date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(date)
const addDays = (day, n) => { const d = new Date(day + 'T12:00:00+09:00'); d.setUTCDate(d.getUTCDate() + n); return ymd(d) }
const TODAY = ymd(new Date())

let passed = 0, failed = 0, current = '', expected = [], problems = [], browser
const check = (ok, text) => { ok ? passed++ : failed++; console.log(`${ok ? 'PASS' : 'FAIL'} [${current}] ${text}`) }
const note = (text) => console.log(`INFO [${current}] ${text}`)

async function request(method, url, token, body) {
  const res = await fetch(API + url, { method, headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) }, body: body && JSON.stringify(body) })
  const json = await res.json().catch(() => null)
  return { status: res.status, data: json?.data, message: json?.message }
}
async function api(method, url, token, body) {
  const res = await request(method, url, token, body)
  if (res.status >= 300) throw new Error(`${method} ${url} ${res.status} ${res.message}`)
  return res.data
}
let serial = 0
async function account(tag, { nickname = '화면 확인', startHour, locale } = {}) {
  const email = `ui2-${tag}-${run}-${++serial}@example.test`
  await api('POST', '/api/auth/signup', null, { email, nickname, password: PASSWORD, agreeTerms: true, agreePrivacy: true })
  const data = await api('POST', '/api/auth/login', null, { email, password: PASSWORD })
  const me = { email, id: data.userId, token: data.accessToken, nickname }
  if (startHour !== undefined) await api('PUT', '/api/user/profile', me.token, { nickname, timeZone: 'Asia/Seoul', dayStartHour: startHour })
  if (locale) await api('POST', '/api/settings/general', me.token, { value: { locale } })
  return me
}
const block = (me, title, date, startTime, endTime) => api('POST', '/api/planner/items', me.token, { type: 'EVENT', title, date, startTime, endTime, status: 'SCHEDULED' })
const schedule = (me, title, date, startTime, endTime) => api('POST', '/api/schedules', me.token, { title, body: '', category: '', color: '', startDate: date, endDate: date, startTime, endTime, attendeeIds: [] })

async function open(width, me, { touch = false, scale = 1, init } = {}) {
  const context = await browser.newContext({ viewport: { width, height: width < 600 ? 780 : 900 }, timezoneId: 'Asia/Seoul', locale: 'ko-KR', deviceScaleFactor: scale, hasTouch: touch, isMobile: touch && width < 760 })
  if (init) await context.addInitScript(init.fn, init.arg)
  const page = await context.newPage()
  page.setDefaultTimeout(12000)
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push(`${m.type()} ${m.text().slice(0, 200)} ${m.location()?.url ?? ''}`) })
  page.on('pageerror', (e) => problems.push(`pageerror ${e.message.slice(0, 200)}`))
  if (me) await login(page, me.email)
  return page
}
const close = (page) => page.context().close()
async function login(page, email) {
  await page.goto(BASE + '/auth/login')
  await page.fill('#login-email', email)
  await page.fill('#login-password', PASSWORD)
  await page.press('#login-password', 'Enter')
  await page.waitForURL((u) => !u.pathname.startsWith('/auth/login'))
}
const shot = async (page, name, locator) => (locator ?? page).screenshot({ path: path.join(SHOTS, name.replace(/[^\p{L}\p{N}]+/gu, '-') + '.png') })
async function overflow(page, label) {
  const [doc, body] = await page.evaluate(() => [document.documentElement.scrollWidth, document.body.scrollWidth])
  const width = page.viewportSize().width
  check(Math.max(doc, body) <= width, `${label}: 가로 넘침 없음 (문서 ${Math.max(doc, body)} / 화면 ${width})`)
}
const active = (page) => page.evaluate(() => {
  const a = document.activeElement
  const r = a.getBoundingClientRect()
  return { tag: a.tagName, id: a.id, cls: String(a.className), label: a.getAttribute('aria-label'), text: a.textContent.trim().slice(0, 40), widget: a.closest('[data-widget]')?.dataset.widget ?? null, edit: a.dataset.edit ?? null, ring: a.matches(':focus-visible'), inView: r.bottom > 0 && r.top < innerHeight && r.width > 0 }
})
const where = (a) => `${a.tag}${a.id ? '#' + a.id : ''}${a.cls ? '.' + a.cls.split(' ')[0] : ''} "${a.label ?? a.text}"`
const focused = (locator) => locator.evaluate((el) => el === document.activeElement)
const enter = async (locator) => { await locator.focus(); await locator.press('Enter') }
const failJson = (status, message) => ({ status, contentType: 'application/json', body: JSON.stringify({ success: false, message }) })
/** pathname이 같은 GET을 state.fail이면 500으로 바꾼다. 늦춰서 '불러오는 중'을 볼 수 있게 한다. */
async function breakable(page, pathname) {
  const state = { fail: true, delay: 900, hits: 0 }
  await page.route((url) => url.pathname === pathname, async (route) => {
    if (route.request().method() !== 'GET') return route.continue()
    state.hits++
    await sleep(state.delay)
    return state.fail ? route.fulfill(failJson(500, '시험용 오류')) : route.continue()
  })
  return state
}
const planNotice = (page) => page.locator('.tb-state[data-state=error]').filter({ hasText: /계획을 불러오지 못했어요/ })

/** 못 읽은 계획 안내: 실패를 반복하면 단추에 포커스가 남고 성공하면 타임라인으로 옮긴다. */
async function retryFlow(page, route, label, title) {
  const notice = planNotice(page)
  await notice.waitFor()
  const button = notice.getByRole('button', { name: '다시 시도' })
  const before = route.hits
  await enter(button)
  await sleep(300)
  check(/불러오는 중/.test(await notice.innerText()) && await focused(button), `${label}: 다시 시도 중 '불러오는 중'이고 포커스는 단추`)
  await sleep(1600)
  const still = await active(page)
  check(route.hits > before && await notice.isVisible() && await focused(button), `${label}: 또 실패하면 안내가 남고 포커스는 단추 (지금 ${where(still)})`)
  route.fail = false
  await button.press('Enter')
  await notice.waitFor({ state: 'hidden' })
  await sleep(900)
  const after = await active(page)
  check(after.cls.includes('tl-scroll'), `${label}: 성공하면 안내가 사라지고 포커스는 타임라인 (지금 ${where(after)}, 링 ${after.ring})`)
  check((await page.locator('.tl-item').filter({ hasText: title }).count()) === 1, `${label}: 성공 뒤 타임라인에 계획 블록`)
}

async function daily(page, day, full) {
  await page.goto(`${BASE}/planner/daily?date=${day}`)
  await page.locator('.tl-scroll').waitFor()
  if (full) await enter(page.locator('.planner-range button').nth(1))
  await sleep(1200)
}

const steps = {
  async '01-login'() {
    expected = [/status of 401/, /status of 403/]
    const ok = await account('login')
    for (const w of [390, 1440]) {
      const page = await open(w)
      await login(page, ok.email)
      await sleep(600)
      check(new URL(page.url()).pathname === '/', `${w}: 맞는 비밀번호로 로그인하면 오늘 화면`)
      await overflow(page, `${w} 로그인 뒤`)
      await close(page)

      const locked = await account('lock')
      const bad = await open(w)
      await bad.goto(BASE + '/auth/login')
      await bad.fill('#login-email', locked.email)
      const send = async (password) => {
        await bad.fill('#login-password', password)
        const [res] = await Promise.all([bad.waitForResponse((r) => new URL(r.url()).pathname === '/api/auth/login'), bad.press('#login-password', 'Enter')])
        await sleep(250)
        return res.status()
      }
      const statuses = []
      for (let i = 0; i < 5; i++) statuses.push(await send(PASSWORD + '-wrong'))
      check(statuses.every((s) => s === 401), `${w}: 틀린 비밀번호 5번 응답 ${statuses.join(',')}`)
      const alert = bad.getByRole('alert')
      check(/이메일 또는 비밀번호가 올바르지 않습니다/.test(await alert.innerText()), `${w}: 401 안내 "${await alert.innerText()}"`)
      const sixth = await send(PASSWORD + '-wrong')
      check(sixth === 403 && /로그인 시도가 너무 많아/.test(await alert.innerText()), `${w}: 6번째는 ${sixth}, 안내 "${await alert.innerText()}"`)
      const right = await send(PASSWORD)
      check(right === 403 && new URL(bad.url()).pathname === '/auth/login', `${w}: 잠긴 동안 맞는 비밀번호도 ${right}, 로그인 화면에 남음`)
      await overflow(bad, `${w} 잠금 안내`)
      await shot(bad, `01-잠금-${w}`)
      await close(bad)
    }
  },

  async '02-daily-items-500'() {
    expected = [/status of 500.*\/api\/planner\/items/]
    for (const w of [390, 1440]) {
      const me = await account('daily')
      await block(me, '기획 회의 블록', TODAY, '10:00', '11:00')
      const page = await open(w, me)
      const route = await breakable(page, '/api/planner/items')
      await page.goto(BASE + '/planner/daily')
      const notice = planNotice(page)
      await notice.waitFor()
      await sleep(600)
      check((await notice.count()) === 1 && (await page.locator('.tl-empty').count()) === 0, `${w}: 안내 하나, 타임라인은 '계획이 없다'고 말하지 않음`)
      const size = await notice.evaluate((el) => { const r = el.getBoundingClientRect(), s = getComputedStyle(el); return { h: Math.round(r.height), pt: s.paddingTop, pb: s.paddingBottom, vh: innerHeight, gapAbove: Math.round(r.top - el.previousElementSibling.getBoundingClientRect().bottom), gapBelow: Math.round(el.nextElementSibling.getBoundingClientRect().top - r.bottom) } })
      note(`${w}: 안내 높이 ${size.h}px(화면 ${size.vh}px), 위아래 padding ${size.pt}/${size.pb}, 앞 요소와 ${size.gapAbove}px, 타임라인과 ${size.gapBelow}px`)
      await notice.scrollIntoViewIfNeeded()
      await shot(page, `02-안내-${w}`)
      await overflow(page, `${w} 오류 상태`)
      await retryFlow(page, route, `${w}`, '기획 회의 블록')
      await shot(page, `02-성공-${w}`)
      await overflow(page, `${w} 성공 상태`)
      await close(page)
    }
  },

  async '03-daily-profile-500'() {
    expected = [/status of 500.*\/api\/user\/profile/]
    const ko = '하루 시작 시각을 불러오지 못해 타임바를 0시 기준으로 그려요.'
    for (const locale of ['ko', 'en']) {
      for (const w of [390, 1440]) {
        const me = await account('profile', { startHour: 4, locale: locale === 'en' ? 'en' : undefined })
        await block(me, '기획 회의 블록', TODAY, '10:00', '11:00')
        const page = await open(w)
        const route = await breakable(page, '/api/user/profile')
        route.delay = 700
        await login(page, me.email)
        await page.goto(BASE + '/planner/daily')
        const notice = page.locator('.account-day-notice')
        await notice.waitFor()
        await sleep(1500)
        const text = await notice.innerText()
        const button = notice.getByRole('button')
        const label = `${locale} ${w}`
        if (locale === 'ko') {
          check((await notice.count()) === 1 && text.includes(ko) && (await button.innerText()) === '다시 불러오기', `${label}: 안내 "${text.replace(/\n/g, ' / ')}"`)
        } else {
          check(text.includes("Couldn't load your day start time, so the timeline is drawn from 00:00.") && !/[가-힣]/.test(text), `${label}: 안내 "${text.replace(/\n/g, ' / ')}"`)
        }
        check((await page.locator('.tl-item').filter({ hasText: '기획 회의 블록' }).count()) === 1 && (await page.locator('.tl-empty').count()) === 0, `${label}: 타임바는 그려지고 '없다'는 문구 없음`)
        await notice.evaluate((el) => el.scrollIntoView({ block: 'center' }))
        await shot(page, `03-안내-${locale}-${w}`)
        await overflow(page, `${label} 안내`)
        await enter(button)
        await sleep(2000)
        check(await focused(button), `${label}: 또 실패해도 포커스는 단추`)
        route.fail = false
        await button.press('Enter')
        await sleep(2000)
        const after = await active(page)
        check(after.cls.includes('account-day-notice'), `${label}: 성공하면 포커스는 안내 상자 (지금 ${where(after)})`)
        note(`${label}: 성공 뒤 문구 "${(await notice.innerText()).trim()}"`)
        await overflow(page, `${label} 성공`)
        await close(page)
      }
    }
  },

  async '04-home-widget-off'() {
    expected = [/status of 500.*\/api\/planner\/items/]
    for (const w of [390, 1440]) {
      const me = await account('home')
      await block(me, '기획 회의 블록', TODAY, '10:00', '11:00')
      const page = await open(w, me)
      await page.goto(BASE + '/')
      const widget = page.locator('article[data-widget=planActual]')
      await widget.waitFor()
      await enter(page.getByRole('button', { name: '화면 편집', exact: true }))
      await enter(widget.getByRole('button', { name: '숨기기' }))
      await sleep(2500)
      const saved = await api('GET', '/api/settings/dashboard', me.token)
      note(`${w}: 서버에 저장된 배치에서 planActual = ${JSON.stringify(saved?.value).match(/\{[^{}]*planActual[^{}]*\}/)?.[0]}`)

      const route = await breakable(page, '/api/planner/items')
      await page.goto(BASE + '/')
      const notice = planNotice(page)
      await notice.waitFor()
      await sleep(600)
      const order = await page.evaluate(() => { const n = document.querySelector('.tb-state[data-state=error]'), t = document.querySelector('.tl'); return { same: n.parentElement === t.parentElement, above: n.getBoundingClientRect().bottom <= t.getBoundingClientRect().top + 0.5 } })
      check((await widget.count()) === 0 && (await notice.count()) === 1 && order.same && order.above, `${w}: 위젯을 끄면 타임라인 위에 안내 하나`)
      check((await page.locator('.tl-empty').count()) === 0, `${w}: 타임라인은 '계획이 없다'고 말하지 않음`)
      await notice.scrollIntoViewIfNeeded()
      await shot(page, `04-위젯-끔-${w}`)
      await overflow(page, `${w} 위젯 끔`)
      await retryFlow(page, route, `${w}`, '기획 회의 블록')

      route.fail = true
      await page.goto(BASE + '/')
      await notice.waitFor()
      await enter(page.getByRole('button', { name: '화면 편집', exact: true }))
      await enter(page.getByRole('button', { name: '레이아웃 초기화' }))
      await widget.waitFor()
      await sleep(800)
      const inSection = () => page.evaluate(() => [...document.querySelector('.tl').parentElement.children].filter((el) => el.matches('.tb-state') && el.textContent.includes('계획을 불러오지 못했어요')).length)
      check((await inSection()) === 0, `${w}: 위젯을 켜면 타임라인 위 안내가 없어짐`)
      await page.goto(BASE + '/')
      await widget.waitFor()
      await sleep(2000)
      const inside = (await widget.innerText()).replace(/\n/g, ' / ')
      check((await inSection()) === 0 && /못/.test(inside), `${w}: 다시 열어도 타임라인 위에는 없고 위젯이 알림 ("${inside.slice(0, 120)}")`)
      await shot(page, `04-위젯-켬-${w}`)
      await overflow(page, `${w} 위젯 켬`)
      await close(page)
    }
  },

  async '05-home-edit-focus'() {
    for (const w of [390, 1440]) {
      const me = await account('edit')
      const page = await open(w, me)
      await page.goto(BASE + '/')
      await page.locator('article[data-widget]').first().waitFor()
      await enter(page.getByRole('button', { name: '화면 편집', exact: true }))
      const ids = () => page.$$eval('article[data-widget]', (els) => els.map((el) => el.dataset.widget))
      const BUTTON = { '앞으로': 0, '뒤로': 1 }
      const target = (id, name) => name === '숨기기'
        ? page.locator(`[data-widget="${id}"]`).getByRole('button', { name: '숨기기' })
        : page.locator(`[data-widget="${id}"] .widget-editbar button`).nth(BUTTON[name])
      const act = async (id, name) => { await enter(target(id, name)); await sleep(700); return active(page) }
      const expectAt = async (a, id, name, label) => {
        const ok = a.widget === id && (await focused(target(id, name))) && a.inView
        check(ok, `${w}: ${label} → ${id}의 "${name}" (지금 ${a.widget ?? '-'} ${where(a)}, 화면 안 ${a.inView}, 링 ${a.ring})`)
      }
      let list = await ids()
      note(`${w}: 처음 위젯 ${list.join(',')}`)
      let id = list[1]
      let a = await act(id, '앞으로')
      check((await ids())[0] === id, `${w}: 둘째 위젯 앞으로 → 첫째`)
      await expectAt(a, id, '앞으로', '첫 자리로 옮김(단추는 aria-disabled)')
      list = await ids(); id = list.at(-2)
      a = await act(id, '뒤로')
      check((await ids()).at(-1) === id, `${w}: 끝에서 둘째 뒤로 → 마지막`)
      await expectAt(a, id, '뒤로', '마지막 자리로 옮김')
      list = await ids(); id = list[2]
      a = await act(id, '앞으로')
      await expectAt(a, id, '앞으로', '가운데에서 앞으로')
      list = await ids(); id = list[1]
      a = await act(id, '뒤로')
      await expectAt(a, id, '뒤로', '가운데에서 뒤로')

      list = await ids()
      a = await act(list[0], '숨기기')
      await expectAt(a, list[1], '앞으로', '첫 위젯 숨기기')
      list = await ids()
      a = await act(list[1], '숨기기')
      await expectAt(a, list[2], '앞으로', '가운데 위젯 숨기기')
      list = await ids()
      a = await act(list.at(-1), '숨기기')
      await expectAt(a, list.at(-2), '앞으로', '마지막 위젯 숨기기')
      while ((list = await ids()).length > 1) {
        a = await act(list[0], '숨기기')
        await expectAt(a, list[1], '앞으로', `남은 ${list.length}개에서 숨기기`)
      }
      a = await act(list[0], '숨기기')
      check((await ids()).length === 0 && a.edit === 'manage' && a.label === '위젯 관리', `${w}: 전부 숨기면 "위젯 관리" (지금 ${where(a)}, 화면 안 ${a.inView})`)
      await shot(page, `05-전부-숨김-${w}`)
      await overflow(page, `${w} 전부 숨김`)
      await close(page)
    }
  },

  async '06-day-start-4'() {
    const me = await account('dawn', { startHour: 4 })
    const next = addDays(TODAY, 1)
    const item = await block(me, '새벽 블록', next, '01:30', '02:30')
    const blockItems = (page) => page.locator('.tl-item').filter({ hasText: '새벽 블록' })
    const see = async (label) => {
      for (const w of [390, 1440]) {
        const page = await open(w, me)
        await page.goto(BASE + '/')
        const widget = page.locator('article[data-widget=planActual]')
        await widget.waitFor()
        await sleep(2000)
        const text = (await widget.innerText()).replace(/\s+/g, ' ')
        check((await blockItems(page).count()) === 1, `${label} ${w}: D(${TODAY}) 오늘 화면에 D+1 01:30 블록`)
        check(/계획\s*1시간(?!\s*\d)/.test(text), `${label} ${w}: 위젯 계획 합계 1시간 ("${text.slice(0, 90)}")`)
        await blockItems(page).first().scrollIntoViewIfNeeded().catch(() => {})
        await shot(page, `06-오늘-${label}-${w}`)
        await overflow(page, `${label} ${w} 오늘`)
        await enter(page.getByRole('link', { name: '다음 날' }))
        await page.waitForURL((u) => u.searchParams.get('date') === next)
        await sleep(1500)
        check((await blockItems(page).count()) === 0, `${label} ${w}: 오늘 화면에서 D+1로 옮기면 블록 없음`)
        await daily(page, TODAY, true)
        check((await blockItems(page).count()) === 1, `${label} ${w}: D 일간에 블록`)
        await overflow(page, `${label} ${w} 일간`)
        await daily(page, next, true)
        check((await blockItems(page).count()) === 0, `${label} ${w}: D+1 일간에는 없음`)
        await close(page)
      }
    }
    await see('SCHEDULED')
    await api('PATCH', `/api/planner/items/${item.id}/status?status=DONE&version=${item.version}`, me.token)
    await see('DONE')

    const [year, month] = TODAY.split('-').map(Number)
    const first = `${month === 12 ? year + 1 : year}-${String(month === 12 ? 1 : month + 1).padStart(2, '0')}-01`
    const last = addDays(first, -1)
    const planned = async (from, to) => (await api('GET', `/api/stat/execution?from=${from}&to=${to}`, me.token)).totals.plannedMinutes
    const monthStart = TODAY.slice(0, 8) + '01'
    const before = [await planned(last, last), await planned(monthStart, last), await planned(first, first)]
    await schedule(me, '다음 달 새벽 일정', first, '02:00', '03:00')
    const after = [await planned(last, last), await planned(monthStart, last), await planned(first, first)]
    check(after[0] === before[0] + 60, `${first} 02:00 일정 → 말일(${last}) 계획 ${before[0]} → ${after[0]}분`)
    check(after[1] === before[1] + 60, `이번 달(${monthStart}~${last}) 계획 ${before[1]} → ${after[1]}분`)
    check(after[2] === before[2], `다음 달 1일 하루의 계획은 그대로 ${before[2]} → ${after[2]}분`)
  },

  async '07-chat'() {
    const other = await account('peer', { nickname: '상대 하늘' })
    const create = async (page, opener, label, expectHeading) => {
      await enter(opener)
      const dialog = page.getByRole('dialog', { name: '새 대화' })
      await dialog.waitFor()
      await dialog.locator('#chat-person-email').fill(other.email)
      await dialog.locator('#chat-person-email').press('Enter')
      await dialog.locator('.chat-picked li').waitFor()
      await enter(dialog.getByRole('button', { name: '대화 시작하기' }))
      await dialog.waitFor({ state: 'hidden' })
      await sleep(1800)
      const a = await active(page)
      const ok = expectHeading ? a.tag === 'H2' && a.text === '상대 하늘' && a.inView : a.cls.includes('chat-primary')
      check(ok, `${label}: 포커스 ${expectHeading ? '대화 제목' : '연 단추(남아 있음)'} (지금 ${where(a)}, 링 ${a.ring})`)
    }
    for (const [w, how] of [[760, 'empty'], [1440, 'empty'], [390, 'head'], [759, 'head'], [1440, 'head']]) {
      const me = await account('chat')
      const page = await open(w, me)
      await page.goto(BASE + '/chat')
      await page.locator('.chat-list-empty').waitFor()
      const opener = how === 'empty' ? page.getByRole('button', { name: '새 대화 시작하기' }) : page.locator('button.chat-primary')
      await create(page, opener, `${w} ${how === 'empty' ? '"새 대화 시작하기"' : '머리글 "새 대화"'}`, how === 'empty' || w < 760)
      await shot(page, `07-대화-${how}-${w}`)
      await overflow(page, `${w} ${how} 대화`)
      await close(page)
    }
    // 계정당 실시간 연결은 5개까지(닫은 창도 서버가 늦게 알아챈다)라 폭마다 새 계정을 쓴다
    for (const [w, touch] of [[320, true], [390, true], [760, true], [880, true], [1000, true], [760, false], [1000, false]]) {
      const en = await account('chaten', { locale: 'en' })
      await api('POST', '/api/chat/rooms', en.token, { kind: 'DM', name: null, memberIds: [other.id] }).catch((e) => note(`영어 계정 대화 만들기 생략: ${e.message}`))
      const page = await open(w, en, { touch })
      await page.goto(BASE + '/chat')
      await page.locator('.chat-filters button').first().waitFor()
      await sleep(1200)
      const chips = await page.locator('.chat-filters').evaluate((box) => {
        const b = box.getBoundingClientRect()
        const all = [...box.querySelectorAll('button')].map((el) => { const r = el.getBoundingClientRect(); return { text: el.textContent.trim(), h: Math.round(r.height), w: Math.round(r.width), top: Math.round(r.top), inside: r.left >= b.left - 0.5 && r.right <= b.right + 0.5, clipped: el.scrollWidth > el.clientWidth } })
        return { all, gap: getComputedStyle(box).columnGap, rowGap: getComputedStyle(box).rowGap, over: box.scrollWidth - box.clientWidth, width: Math.round(b.width) }
      })
      const rows = new Set(chips.all.map((c) => c.top)).size
      const label = `en ${w}${touch ? ' 터치' : ' 마우스'}`
      note(`${label}: 칩 ${chips.all.map((c) => `${c.text} ${c.w}x${c.h}`).join(', ')} / ${rows}줄, 상자 ${chips.width}px, 간격 ${chips.gap}`)
      check(chips.all.every((c) => c.inside && !c.clipped) && chips.over <= 0 && chips.gap === '8px', `${label}: 칩이 상자 안, 잘림 없음, 간격 8px`)
      if (touch) check(chips.all.every((c) => c.h >= 44 && c.w >= 44), `${label}: 터치 크기 44px 이상 (최소 ${Math.min(...chips.all.map((c) => c.h))}px)`)
      await overflow(page, label)
      await shot(page, `07-칩-${w}-${touch ? 't' : 'm'}`)
      await close(page)
    }
  },

  async '08-quick-detail'() {
    const me = await account('quick')
    for (const [w, mode] of [[390, 'touch'], [390, 'keyboard'], [1440, 'keyboard'], [1440, 'mouse']]) {
      const page = await open(w, me, { touch: mode === 'touch' })
      await page.goto(BASE + '/')
      const input = page.locator('#quick-capture-input')
      await input.waitFor()
      await sleep(800)
      for (const how of ['Esc', '×']) {
        await input.fill('자세히 쓸 내용')
        const detail = page.getByRole('button', { name: '자세히 쓰기' })
        if (mode === 'touch') await detail.tap(); else if (mode === 'mouse') await detail.click(); else await enter(detail)
        const dialog = page.getByRole('dialog').first()
        await dialog.waitFor()
        await sleep(600)
        const shut = dialog.getByRole('button', { name: '닫기' }).first()
        if (how === 'Esc') await page.keyboard.press('Escape')
        else if (mode === 'touch') await shut.tap(); else if (mode === 'mouse') await shut.click(); else await enter(shut)
        await sleep(500)
        const ask = page.getByRole('alertdialog')
        if (await ask.isVisible()) {
          note(`${w} ${mode} ${how}: 버릴지 확인이 뜸 → 버림`)
          const discard = ask.getByRole('button').last()
          if (mode === 'touch') await discard.tap(); else if (mode === 'mouse') await discard.click(); else await enter(discard)
        }
        await page.getByRole('dialog').waitFor({ state: 'hidden' })
        await sleep(800)
        const a = await active(page)
        check(a.id === 'quick-capture-input', `${w} ${mode} ${how}로 닫으면 포커스가 입력란 (지금 ${where(a)}, 링 ${a.ring})`)
      }
      await overflow(page, `${w} ${mode}`)
      await close(page)
    }
  },

  async '09-finder'() {
    expected = [/status of 404.*\/api\/share\/people/] // 결과 없음은 404 응답이다
    const owner = await account('owner', { nickname: '방장 지수' })
    const group = await api('POST', '/api/share/groups', owner.token, { title: '해커톤 팀', description: '화면 확인용' })
    const club = await api('POST', '/api/communities', owner.token, { title: `아침 모임 ${run}`, desc: '화면 확인용', joinPolicy: 'open', visibility: 'private', capacity: 10 })
    const places = [
      ['친구 찾기', '/share', /친구 찾기/],
      ['커뮤니티 초대', `/community/members?id=${club.id}`, /^이메일로 초대$/],
      ['그룹 초대', `/share/groups/${group.id}`, /^이메일로 초대$/],
    ]
    for (const w of [320, 390, 1440]) {
      const page = await open(w, owner)
      for (const [name, url, opener] of places) {
        const label = `${name} ${w}`
        await page.goto(BASE + url)
        await enter(page.getByRole('button', { name: opener }).first())
        const dialog = page.getByRole('dialog').first()
        await dialog.waitFor()
        await sleep(700)
        const input = dialog.getByRole('textbox', { name: '이메일', exact: true })
        check((await input.count()) === 1, `${label}: 입력란의 접근 가능한 이름은 "이메일"뿐`)
        const described = await input.evaluate((el) => document.getElementById(el.getAttribute('aria-describedby'))?.textContent ?? '')
        check(described.includes('가입할 때 쓴 이메일'), `${label}: aria-describedby → "${described}"`)
        const layout = () => dialog.locator('.person-finder').evaluate((form) => {
          const box = (el) => el.getBoundingClientRect()
          const i = box(form.querySelector('input')), b = box(form.querySelector('button')), h = box(form.querySelector('.input-field-help'))
          const d = box(form.closest('[role=dialog]'))
          const inner = [...form.closest('[role=dialog]').querySelectorAll('*')].filter((el) => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX !== 'visible' && el.clientWidth > 0 && el.tagName !== 'INPUT').length
          return { sameRow: b.top < i.bottom && b.bottom > i.top, bottom: Math.round((b.bottom - i.bottom) * 10) / 10, top: Math.round((b.top - i.top) * 10) / 10, below: h.top >= i.bottom - 0.5 && h.top >= b.bottom - 0.5, inside: [i, b, h].every((r) => r.left >= d.left - 0.5 && r.right <= d.right + 0.5) && d.left >= -0.5 && d.right <= innerWidth + 0.5, inner, ih: Math.round(i.height), bh: Math.round(b.height) }
        })
        const verify = async (state) => {
          const l = await layout()
          check(l.below, `${label} ${state}: 도움말이 입력란·단추 아래`)
          check(l.sameRow ? Math.abs(l.bottom) <= 1 : true, `${label} ${state}: 단추 ${l.sameRow ? '같은 줄, 아래선 차이 ' + l.bottom + 'px(입력 ' + l.ih + ' / 단추 ' + l.bh + ')' : '다음 줄로 내려감'}`)
          check(l.inside && l.inner === 0, `${label} ${state}: 창 안에 들어오고 안쪽 가로 넘침 없음`)
          await overflow(page, `${label} ${state}`)
        }
        await verify('처음')
        await shot(page, `09-${label}-처음`)
        await input.fill(`nobody-${run}@example.test`)
        await input.press('Enter')
        await dialog.locator('.input-field-help[data-state=error]').waitFor()
        await sleep(500)
        note(`${label}: 결과 없음 문구 "${await dialog.locator('.input-field-help[data-state=error]').innerText()}", aria-invalid ${await input.getAttribute('aria-invalid')}`)
        check((await input.getAttribute('aria-invalid')) === 'true', `${label}: 결과 없음이면 aria-invalid`)
        await verify('결과 없음')
        await shot(page, `09-${label}-없음`)
        await page.keyboard.press('Escape')
        await sleep(400)
        const ask = page.getByRole('alertdialog')
        if (await ask.isVisible()) await ask.getByRole('button').last().click()
      }
      await close(page)
    }
  },

  async '10-calendar'() {
    const me = await account('cal')
    await schedule(me, '달력 일정', TODAY, '09:00', '10:00')
    await api('POST', '/api/ddays', me.token, { title: '달력 디데이', date: TODAY })
    await api('POST', '/api/tasks', me.token, { title: '달력 할 일', due: TODAY, priority: 'MEDIUM' })
    const init = { fn: ([day]) => { if (!localStorage.getItem('timeflow.demo.v1.post-index')) localStorage.setItem('timeflow.demo.v1.post-index', JSON.stringify([{ id: 901, kind: '메모', title: '달력 기록', body: '', author: '김지수', at: day, link: '/memos' }])) }, arg: [TODAY] }
    for (const w of [390, 760, 1440]) {
      const page = await open(w, me, { scale: 3, init })
      await page.goto(BASE + '/calendar')
      const cell = page.locator('.cal-cell.today')
      await cell.waitFor()
      await sleep(1500)
      const marks = await page.evaluate((narrow) => [...document.querySelectorAll(`.cal-cell.today ${narrow ? '.cal-dots' : '.cal-items'} .kind-mark`)].map((el) => { const s = getComputedStyle(el), r = el.getBoundingClientRect(); return { kind: el.className.replace('kind-mark kind-', ''), radius: s.borderTopLeftRadius, rotate: s.transform !== 'none', hollow: s.backgroundColor === 'rgba(0, 0, 0, 0)', seen: r.width > 0 } }), w <= 760)
      const side = await page.$$eval('.cal-day-list .kind-mark, .cal-toolbar ~ * .kind-mark, [aria-pressed] > .kind-mark', (els) => [...new Set(els.map((el) => el.className.replace('kind-mark kind-', '') + ':' + getComputedStyle(el).borderTopLeftRadius))])
      note(`${w}: 오늘 칸 ${marks.map((m) => `${m.kind}(radius ${m.radius}${m.rotate ? ', 회전' : ''}${m.hollow ? ', 고리' : ''}${m.seen ? '' : ', 안 보임'})`).join(' ')}; 범례·목록 ${side.join(' ')}`)
      const need = w <= 760 ? 4 : 2
      const task = marks.find((m) => m.kind === 'task')
      check(marks.length === need && marks.every((m) => m.seen), `${w}: 오늘 칸 표식 ${marks.length}개가 보임`)
      check(side.includes('task:0px') && side.filter((s) => s.startsWith('task:')).length === 1, `${w}: 범례·그날 목록의 할 일 표식은 각짐`)
      if (w <= 760) check(task?.radius === '0px' && marks.find((m) => m.kind === 'event').radius !== '0px' && marks.find((m) => m.kind === 'dday').rotate && marks.find((m) => m.kind === 'post').hollow, `${w}: 점 네 종류(원·마름모·사각·고리)가 구분됨`)
      await overflow(page, `${w}`)
      await shot(page, `10-달력-${w}`)
      await shot(page, `10-오늘칸-${w}`, cell)
      await shot(page, `10-범례-${w}`, page.locator('.cal-toolbar'))
      await shot(page, `10-그날-${w}`, page.locator('.cal-side'))
      await close(page)
    }
  },

  // 고치기 전(2026-12-23)에는 고대비에서 공부=휴식(#000), 범례 비율 합 113%로 FAIL이었다
  async '11-donut'() {
    const me = await account('stats')
    for (const w of [390, 1440]) {
      const page = await open(w, me, { scale: 3 })
      await page.goto(BASE + '/stats')
      const wrap = page.locator('.donut-wrap')
      await wrap.waitFor()
      await sleep(1000)
      for (const theme of ['light', 'dark', 'contrast', 'pastel']) {
        await page.evaluate((t) => { document.documentElement.dataset.theme = t }, theme)
        await sleep(500)
        const seen = await wrap.evaluate((el) => {
          const gradient = getComputedStyle(el.querySelector('.donut')).backgroundImage
          const card = getComputedStyle(el.closest('.card')).backgroundColor
          const legend = [...el.querySelectorAll('.donut-legend i')].map((i) => getComputedStyle(i).backgroundColor)
          return { gradient, card, legend }
        })
        // 조각 하나는 같은 색 정지점 둘이라 이어지는 같은 색을 하나로 접는다(조각, 틈, 조각, 틈 …)
        const colors = (seen.gradient.match(/rgba?\([^)]*\)|color\([^)]*\)/g) ?? []).filter((c, i, all) => c !== all[i - 1])
        const slices = colors.filter((c, i) => i % 2 === 0), gaps = colors.filter((c, i) => i % 2 === 1)
        const lum = (c) => { const [r, g, b] = c.match(/[\d.]+/g).slice(0, 3).map((v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4 }); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
        const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return ((x + 0.05) / (y + 0.05)).toFixed(2) }
        check(slices.length === 4 && slices.every((c, i) => c === seen.legend[i]), `${theme} ${w}: 범례 4색 = 조각 색 (${seen.legend.join(' | ')})`)
        check(gaps.length === 4 && gaps.every((c) => c === seen.card), `${theme} ${w}: 조각 사이 틈 4개 = 카드 바탕 ${seen.card}`)
        check(new Set(seen.legend).size === 4, `${theme} ${w}: 네 범례 색이 서로 다름 (${seen.legend.join(' | ')})`)
        note(`${theme} ${w}: 바탕 대비 업무 ${ratio(slices[0], seen.card)} 공부 ${ratio(slices[1], seen.card)} 건강 ${ratio(slices[2], seen.card)} 휴식 ${ratio(slices[3], seen.card)}; 업무:공부 ${ratio(slices[0], slices[1])}, 공부:건강 ${ratio(slices[1], slices[2])}, 공부:휴식 ${ratio(slices[1], slices[3])}, 업무:휴식 ${ratio(slices[0], slices[3])}, 건강:휴식 ${ratio(slices[2], slices[3])}`)
        await shot(page, `11-도넛-${theme}-${w}`, page.locator('.card').filter({ has: page.locator('.donut-wrap') }))
      }
      const shares = await wrap.locator('.donut-legend b').allInnerTexts()
      const sum = shares.reduce((total, text) => total + parseInt(text, 10), 0)
      check(sum === 100, `${w}: 범례 비율 합 ${sum}% (${shares.join(' + ')})`)
      await overflow(page, `${w}`)
      await close(page)
    }
  },

  async '12-monthly-tags'() {
    const en = await account('month', { locale: 'en' })
    for (const w of [320, 390]) {
      const page = await open(w, en, { touch: true })
      await page.goto(BASE + '/planner/monthly')
      await page.locator('.planner-mode-switch a').first().waitFor()
      await sleep(1500)
      const links = await page.locator('.planner-mode-switch a').evaluateAll((els) => els.map((el) => {
        const range = document.createRange(); range.selectNodeContents(el)
        const t = range.getBoundingClientRect(), r = el.getBoundingClientRect(), box = el.parentElement.getBoundingClientRect()
        return { text: el.textContent.trim(), textW: Math.round(t.width * 10) / 10, linkW: Math.round(r.width * 10) / 10, fits: t.left >= r.left - 0.5 && t.right <= r.right + 0.5, inBox: r.left >= box.left - 0.5 && r.right <= box.right + 0.5 && box.right <= innerWidth + 0.5 && box.left >= -0.5 }
      }))
      note(`en ${w}: ${links.map((l) => `${l.text} 글자 ${l.textW}/칸 ${l.linkW}`).join(', ')}`)
      check(links.some((l) => l.text === 'Monthly') && links.every((l) => l.fits && l.inBox), `en ${w}: 네 보기 이름이 잘리지 않고 화면 안`)
      await overflow(page, `en ${w} 월간`)
      await shot(page, `12-월간-${w}`)
      await close(page)
    }
    const me = await account('tags')
    const tags = ['업무', '회고', '디자인', '아이디어', '독서', '운동', '가족', '여행', '공부', '건강', '기획', '정리']
    const init = { fn: ([day, body]) => { if (!localStorage.getItem('timeflow.demo.v1.post-index')) localStorage.setItem('timeflow.demo.v1.post-index', JSON.stringify([{ id: 902, kind: '메모', title: '태그 확인', body, author: '김지수', at: day, link: '/memos' }])) }, arg: [TODAY, tags.map((t) => '#' + t).join(' ')] }
    for (const w of [320, 390, 1440]) {
      const page = await open(w, me, { init, touch: w < 600 })
      await page.goto(BASE + '/my-posts')
      await page.locator('.tag-cloud .tag-chip').first().waitFor()
      await sleep(800)
      const cloud = await page.locator('.tag-cloud').first().evaluate((el) => {
        const rects = [...el.querySelectorAll('.tag-chip')].map((c) => c.getBoundingClientRect())
        const across = [], down = []
        for (let i = 1; i < rects.length; i++) {
          if (Math.abs(rects[i].top - rects[i - 1].top) < 2) across.push(Math.round((rects[i].left - rects[i - 1].right) * 10) / 10)
          else down.push(Math.round((rects[i].top - rects[i - 1].bottom) * 10) / 10)
        }
        return { n: rects.length, across: [...new Set(across)], down: [...new Set(down)] }
      })
      check(cloud.across.length > 0 && cloud.across.every((g) => g === 8) && cloud.down.every((g) => g === 8), `${w}: 태그 칩 ${cloud.n}개, 가로 간격 ${cloud.across.join(',')} 세로 간격 ${cloud.down.join(',') || '(한 줄)'}`)
      await overflow(page, `${w} 내 글`)
      await shot(page, `12-태그-${w}`)
      await close(page)
    }
  },

  // A의 응답을 늦춰 B로 옮긴 뒤에 도착하게 해도 B의 제목·회원이 남아야 한다
  async '12b-community-switch'() {
    const owner = await account('switch', { nickname: '방장 지수' }), guest = await account('guest', { nickname: '손님 가람' })
    const make = (title) => api('POST', '/api/communities', owner.token, { title, desc: '화면 확인용', joinPolicy: 'open', visibility: 'public', capacity: 10 })
    const a = await make(`가 모임 ${run}`), b = await make(`나 모임 ${run}`)
    await api('POST', `/api/communities/${a.id}/join`, guest.token, {})
    for (const w of [390, 1440]) {
      for (const slow of [`/api/communities/${a.id}`, `/api/communities/${a.id}/members`]) {
        const what = slow.endsWith('members') ? 'A 회원 목록' : 'A 커뮤니티'
        const page = await open(w, owner)
        const arrived = []
        page.on('response', (r) => { const p = new URL(r.url()).pathname; if (p.startsWith('/api/communities/')) arrived.push(p) })
        await page.route((url) => url.pathname === slow, async (route) => { await sleep(3000); await route.continue() })
        await page.goto(`${BASE}/community/members?id=${a.id}`)
        await sleep(1200)
        await page.evaluate((u) => { history.pushState({}, '', u); dispatchEvent(new PopStateEvent('popstate')) }, `/community/members?id=${b.id}`)
        await sleep(4500)
        const text = await page.locator('body').innerText()
        const late = arrived.lastIndexOf(slow) > arrived.indexOf(`/api/communities/${b.id}`)
        check(late, `${w} ${what} 지연: A 응답이 B 응답보다 뒤에 도착`)
        check(text.includes(b.title) && !text.includes(a.title) && !text.includes('손님 가람') && /전체 1명/.test(text), `${w} ${what} 지연: B의 제목·회원만 보임`)
        await overflow(page, `${w} ${what} 지연`)
        await shot(page, `14-전환-${what}-${w}`)
        await close(page)
      }
    }
  },

  async '13-admin-audit-stub'() {
    const me = await account('audit')
    const rows = [
      { id: 'a1', actor: me.id, action: 'USER_ROLES', target: 'user-0000000001', detail: { added: ['ADMIN_SYSTEM'], removed: [] }, createdAt: `${TODAY}T01:00:00` },
      { id: 'a2', actor: me.id, action: 'NOTICE_CREATE', target: 'notice-very-long-identifier-0000000000000000000000000002', detail: {}, createdAt: `${TODAY}T02:00:00` },
    ]
    const ok = (data) => ({ contentType: 'application/json', body: JSON.stringify({ success: true, data }) })
    for (const [state, total, wantNotice] of [['쪽 수 한도 초과', 6000, true], ['읽는 중 겹쳐 1건 모자람', 3, false]]) {
      for (const w of [390, 1440]) {
        const page = await open(w, me)
        await page.route((url) => url.pathname.startsWith('/api/admin/') || url.pathname === '/api/auth/me', (route) => {
          const url = new URL(route.request().url())
          if (url.pathname === '/api/auth/me') return route.fulfill(ok({ id: me.id, email: me.email, nickname: me.nickname, role: 'ADMIN', roles: ['SUPER_ADMIN'] }))
          if (url.pathname === '/api/admin/audit') {
            const n = Number(url.searchParams.get('page'))
            return route.fulfill(ok({ items: wantNotice ? [{ ...rows[n % 2], id: 'p' + n }] : n === 0 ? rows : [], total }))
          }
          return route.fulfill(ok({ items: [], total: 0 }))
        })
        await page.goto(BASE + '/admin/audit')
        await page.locator('.audit-row').nth(1).waitFor()
        await sleep(1000)
        const shown = await page.getByText('건만 불러왔어요').count()
        check((shown === 1) === wantNotice, `${state} ${w}(응답 대체): 안내 ${shown ? await page.getByText('건만 불러왔어요').innerText() : '없음'}`)
        await overflow(page, `${state} ${w}`)
        await shot(page, `13-감사-${total}-${w}`)
        await close(page)
      }
    }
  },
}

;(async () => {
  browser = await chromium.launch({ executablePath: EXE, headless: true })
  try {
    for (const [name, fn] of Object.entries(steps)) {
      if (only && !only.test(name)) continue
      current = name; expected = []; problems = []
      try { await fn() } catch (e) { check(false, `중단: ${e.message.split('\n').slice(0, 4).join(' | ')}`) }
      for (const context of browser.contexts()) await context.close()
      const unexpected = [...new Set(problems.filter((p) => !expected.some((re) => re.test(p))))]
      check(unexpected.length === 0, `콘솔 오류·경고 없음(의도한 응답 실패 제외)${unexpected.length ? ' → ' + unexpected.slice(0, 5).join(' || ') : ''}`)
    }
  } finally {
    await browser.close()
  }
  console.log(`\n${passed} PASS, ${failed} FAIL`)
})()
