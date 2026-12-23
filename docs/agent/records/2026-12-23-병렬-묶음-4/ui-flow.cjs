// 병렬 묶음 4 브라우저 확인. 사용: UI_PASSWORD=<8자 이상 시험용 비밀번호> node ui-flow.cjs <스크린샷 폴더> [이름 거르기]
// 백엔드(chat-local) 8080과 Vite 5173이 떠 있어야 한다. 격리 개발 DB에 시험 계정과 자료를 만든다. 관리자 화면은 응답 대체로 확인한다.
const { execSync } = require('node:child_process')
const path = require('node:path')
const { chromium } = require(execSync('npm root -g').toString().trim() + '/@playwright/cli/node_modules/playwright-core')

const BASE = process.env.BASE || 'http://127.0.0.1:5173', API = process.env.API || 'http://127.0.0.1:8080'
const PASSWORD = process.env.UI_PASSWORD, SHOTS = process.argv[2]
if (!PASSWORD || PASSWORD.length < 8 || !SHOTS) { console.error('UI_PASSWORD(8자 이상)와 스크린샷 폴더가 필요해요.'); process.exit(2) }
const EXE = process.env.CHROMIUM || process.env.HOME + '/Library/Caches/ms-playwright/chromium-1234/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing'
const only = process.argv[3] ? new RegExp(process.argv[3]) : null
const run = Date.now().toString(36), WIDTHS = [320, 390, 768, 1440]
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const ymd = (date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(date)
const addDays = (day, n) => { const d = new Date(day + 'T12:00:00+09:00'); d.setUTCDate(d.getUTCDate() + n); return ymd(d) }
const TODAY = ymd(new Date()), YESTERDAY = addDays(TODAY, -1)
const monday = (day) => addDays(day, -((new Date(day + 'T12:00:00+09:00').getUTCDay() + 6) % 7))
let browser, passed = 0, failed = 0, serial = 0

async function api(method, url, token, body) {
  const res = await fetch(API + url, { method, headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) }, body: body && JSON.stringify(body) })
  const json = await res.json().catch(() => null)
  if (res.status >= 300) throw new Error(`${method} ${url} ${res.status} ${json?.message}`)
  return json?.data
}
async function account(tag, startHour) {
  const email = `ui4-${tag}-${run}-${++serial}@example.test`
  await api('POST', '/api/auth/signup', null, { email, nickname: '화면 확인', password: PASSWORD, agreeTerms: true, agreePrivacy: true })
  const data = await api('POST', '/api/auth/login', null, { email, password: PASSWORD })
  if (startHour !== undefined) await api('PUT', '/api/user/profile', data.accessToken, { nickname: '화면 확인', timeZone: 'Asia/Seoul', dayStartHour: startHour })
  return { email, id: data.userId, token: data.accessToken, nickname: '화면 확인' }
}
const block = (me, title, date, startTime, endTime, type = 'EVENT') => api('POST', '/api/planner/items', me.token, { type, title, date, startTime, endTime, status: type === 'ACTUAL' ? 'DONE' : 'SCHEDULED' })
const ok = (data) => ({ contentType: 'application/json', body: JSON.stringify({ success: true, data }) })
const fail = (status, message) => ({ status, contentType: 'application/json', body: JSON.stringify({ success: false, message }) })

/** 단계마다 따로 세어 함께 돌린다. */
function tools(name) {
  const lines = [], problems = [], contexts = []
  const t = {
    lines, problems, contexts, expected: [],
    check(good, text) { good ? passed++ : failed++; lines.push(`${good ? 'PASS' : 'FAIL'} [${name}] ${text}`) },
    note(text) { lines.push(`INFO [${name}] ${text}`) },
    async open(width, me, { at } = {}) {
      const context = await browser.newContext({ viewport: { width, height: width < 600 ? 780 : 900 }, timezoneId: 'Asia/Seoul', locale: 'ko-KR' })
      contexts.push(context)
      const page = await context.newPage()
      page.setDefaultTimeout(15000)
      if (at) await page.clock.install({ time: new Date(at) })
      page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push(`${m.type()} ${m.text().slice(0, 200)} ${m.location()?.url ?? ''}`) })
      page.on('pageerror', (e) => problems.push(`pageerror ${e.message.slice(0, 200)}`))
      if (me) {
        await page.goto(BASE + '/auth/login')
        await page.fill('#login-email', me.email); await page.fill('#login-password', PASSWORD); await page.press('#login-password', 'Enter')
        await page.waitForURL((u) => !u.pathname.startsWith('/auth/login'))
      }
      return page
    },
    shot: (page, label) => page.screenshot({ path: path.join(SHOTS, `${name}-${label}.png`) }),
    async overflow(page, label) {
      const wide = await page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth)), width = page.viewportSize().width
      t.check(wide <= width, `${label}: 가로 넘침 없음 (문서 ${wide} / 화면 ${width})`)
    },
  }
  return t
}
const active = (page) => page.evaluate(() => { const a = document.activeElement; return `${a.tagName}.${String(a.className).split(' ')[0]} "${(a.getAttribute('aria-label') ?? a.textContent).trim().slice(0, 30)}"` })

const steps = {
  /** 하루가 04:00에 시작하는 사람의 새벽 2시. 달력은 오늘이지만 계정의 오늘은 어제다. */
  async '1-플래너-오늘'(t) {
    const me = await account('today', 4)
    await block(me, '어제 저녁 계획', YESTERDAY, '20:00', '21:00'); await block(me, '오늘 아침 계획', TODAY, '08:00', '09:00')
    await Promise.all(WIDTHS.map(async (w) => {
      const page = await t.open(w, me, { at: `${TODAY}T02:00:00+09:00` })
      await page.goto(BASE + '/planner/daily'); await page.locator('.tl-item').first().waitFor()
      const seen = await page.locator('.tl-item').allInnerTexts()
      t.check(seen.some((s) => s.includes('어제 저녁 계획')) && !seen.some((s) => s.includes('오늘 아침 계획')), `${w}: 새벽 2시의 일간 플래너는 ${YESTERDAY}(하루 04:00 시작)을 연다`)
      const nav = await page.locator('nav [aria-current="page"]').allInnerTexts()
      t.check(nav.some((s) => s.includes('오늘')), `${w}: 메뉴의 현재 위치는 '오늘' (${nav.join(',').replace(/\s+/g, ' ')})`)
      await t.overflow(page, `${w}`); await t.shot(page, w)
      for (const view of ['weekly', 'monthly', 'yearly']) { await page.goto(`${BASE}/planner/${view}`); await page.waitForTimeout(700); await t.overflow(page, `${w} ${view}`) }
    }))
  },
  async '2-홈-다시시도'(t) {
    t.expected = [/status of 500/]
    const me = await account('home')
    await api('POST', '/api/tasks', me.token, { title: '남은 일 하나' })
    await Promise.all(WIDTHS.map(async (w) => {
      const page = await t.open(w, me); let broken = true
      await page.route((url) => url.pathname === '/api/tasks', async (route) => { if (route.request().method() !== 'GET') return route.continue(); await sleep(700); return broken ? route.fulfill(fail(500, '시험용 오류')) : route.continue() })
      await page.goto(BASE + '/')
      const box = page.locator('.empty-state[role=status]').filter({ hasText: /할 일을 (불러오지 못했어요|불러오는 중)/ }).first()
      await box.waitFor()
      t.check(!/^\s*0\s*$/.test(await page.locator('.today-glance dd').nth(1).innerText()), `${w}: 못 읽은 '남은 할 일'을 0이라고 하지 않는다 (${(await page.locator('.today-glance dd').nth(1).innerText()).trim()})`)
      await t.overflow(page, `${w} 실패`); await box.scrollIntoViewIfNeeded(); await t.shot(page, `${w}-실패`)
      const button = box.getByRole('button', { name: '다시 시도' })
      const size = await button.boundingBox()
      t.note(`${w}: 단추 ${Math.round(size.width)}×${Math.round(size.height)}`)
      await button.focus(); await page.keyboard.press('Enter'); await sleep(250)
      t.check(/불러오는 중/.test(await box.innerText()) && await button.evaluate((el) => el === document.activeElement), `${w}: 다시 읽는 동안 안내와 포커스가 남는다`)
      await sleep(1200)
      t.check(/불러오지 못했어요/.test(await box.innerText()) && await button.evaluate((el) => el === document.activeElement), `${w}: 또 실패해도 포커스는 단추`)
      broken = false; await page.keyboard.press('Enter'); await box.waitFor({ state: 'hidden' }); await sleep(200)
      const where = await active(page)
      t.check(!where.startsWith('BODY'), `${w}: 성공하면 포커스가 body로 떨어지지 않는다 (${where})`)
      t.check((await page.locator('.today-glance dd').nth(1).innerText()).trim() === '1', `${w}: 성공 뒤 남은 할 일 1`)
    }))
  },
  async '3-템플릿-두번누르기'(t) {
    const me = await account('template')
    await api('POST', '/api/planner/templates', me.token, { title: '확인용 하루', color: 'blue', blocks: [{ time: '09:00', title: '집중' }] }).catch((e) => t.note(e.message))
    await Promise.all(WIDTHS.map(async (w) => {
      const page = await t.open(w, me); let sent = 0
      await page.route((url) => url.pathname.endsWith('/apply'), async (route) => { sent++; await sleep(900); return route.fulfill(ok([{ id: 1 }])) })
      await page.goto(BASE + '/planner/templates')
      const button = page.getByRole('button', { name: '적용', exact: true }).first()
      await button.waitFor(); await button.click(); await sleep(100)
      const busy = page.getByRole('button', { name: '적용하는 중' }).first()
      t.check(await busy.count() === 1 || await busy.isVisible(), `${w}: 넣는 동안 '적용하는 중'으로 알린다`)
      await busy.click({ force: true }); await t.overflow(page, `${w} 넣는 중`); await t.shot(page, `${w}-넣는중`)
      await page.getByText('오늘 플래너에 넣었어요').waitFor()
      t.check(sent === 1, `${w}: 두 번 눌러도 요청은 한 번 (${sent})`)
    }))
  },
  async '4-업무-리포트'(t) {
    const me = await account('report'), W = monday(TODAY)
    const item = (id, title, over = {}) => ({ id, projectId: 'p1', projectName: '예약', sub: '', title, details: [], status: 'done', excluded: false, ...over })
    await api('PUT', `/api/work/logs/${addDays(W, -7)}`, me.token, { items: [item('i1', '회의', { sub: '화면', status: 'doing' }), item('i2', '#1234 결함 수정', { status: 'planned' })], shares: [] })
    await api('PUT', `/api/work/logs/${W}`, me.token, { items: [item('i3', '회의', { status: 'doing' }), item('i4', '#5678 결함 수정')], shares: [] })
    await Promise.all(WIDTHS.map(async (w) => {
      const page = await t.open(w, me)
      await page.goto(BASE + '/work')
      const date = page.locator('input[type=date]').first(); await date.waitFor(); await sleep(900)
      await t.overflow(page, `${w} 주간보고`); await t.shot(page, `${w}-주간보고`)
      const plans = (await page.locator('.plan-list li').allInnerTexts()).filter((s) => s.includes('회의'))
      t.check(plans.length === 2, `${w}: 하위 구분만 다른 '회의'는 이번 주와 차주 계획에 한 줄씩 (${plans.length}줄)`)
      await page.getByRole('tab', { name: '실적' }).click(); await sleep(900)
      await t.overflow(page, `${w} 실적`)
      await t.shot(page, `${w}-실적`)
      t.note(`${w}: 탭 ${await page.getByRole('tab', { selected: true }).innerText()}`)
      await page.getByRole('tab', { name: '주간보고' }).click(); await sleep(300)
      // 날짜를 키보드로 쳐도 친 값 그대로 옮긴다
      const target = addDays(W, -7), heading = page.getByText(`${target} ~ ${addDays(W, -1)}`)
      await date.focus(); await page.keyboard.type(target.replaceAll('-', '').slice(0, 6), { delay: 60 })
      t.check(await heading.count() === 0, `${w}: 치는 동안에는 주를 옮기지 않는다 (${await date.inputValue()})`)
      await page.keyboard.type(target.slice(8), { delay: 60 }); await page.keyboard.press('Enter'); await heading.first().waitFor()
      t.check(await date.inputValue() === target, `${w}: 키보드로 친 ${target}의 주로 옮긴다`)
      await date.focus(); await page.keyboard.type(W.replaceAll('-', ''), { delay: 60 }); await page.getByRole('tab', { name: '공수' }).focus()
      await page.getByText(`${W} ~ ${addDays(W, 6)}`).first().waitFor()
      t.check(await date.inputValue() === W, `${w}: 치고 칸을 떠나도 옮긴다 (${W})`)
    }))
  },
  async '4b-분류-순서'(t) {
    await Promise.all(WIDTHS.map(async (w) => {
      const me = await account('category'), page = await t.open(w, me)
      await page.goto(BASE + '/work'); await page.getByRole('tab', { name: '실적' }).click()
      await page.getByRole('button', { name: '분류 편집' }).click()
      const names = page.getByLabel('분류 이름'), add = page.getByRole('button', { name: '분류 더하기' })
      for (const [i, name] of ['가 회사', '나 회사', '다 회사'].entries()) { await add.click(); await names.nth(i).fill(name) }
      const order = () => names.evaluateAll((els) => els.map((el) => el.value).join(','))
      const up = page.getByRole('button', { name: '다 회사 위로 옮기기' }), size = await up.boundingBox()
      t.check(size.width >= 44 && size.height >= 44, `${w}: 옮기기 단추 ${Math.round(size.width)}×${Math.round(size.height)}`)
      await up.focus(); await page.keyboard.press('Enter'); await sleep(150)
      t.check(await order() === '가 회사,다 회사,나 회사' && (await active(page)).includes('다 회사 위로'), `${w}: Enter로 한 칸 위로, 포커스가 따라간다 (${await active(page)})`)
      await page.keyboard.press('Enter'); await sleep(150)
      t.check(await order() === '다 회사,가 회사,나 회사' && (await active(page)).includes('다 회사 아래로'), `${w}: 맨 위에 닿으면 포커스는 아래로 단추 (${await active(page)})`)
      await t.overflow(page, `${w} 분류`); await t.shot(page, w)
      const saved = page.waitForResponse((r) => r.url().includes('/api/work/classify/') && r.request().method() === 'PUT')
      await page.getByRole('button', { name: /분류.*저장|^저장$/ }).first().click()
      t.check((await saved).ok(), `${w}: 분류를 저장한다`)
      await page.reload(); await page.getByRole('tab', { name: '실적' }).click(); await page.getByRole('button', { name: '분류 편집' }).click(); await names.nth(2).waitFor()
      t.check(await order() === '다 회사,가 회사,나 회사', `${w}: 새로 고쳐도 바꾼 순서 그대로 (${await order()})`)
    }))
  },
  async '5-입력-테두리'(t) {
    const me = await account('border')
    await Promise.all(WIDTHS.map(async (w) => {
      const page = await t.open(w, me)
      const look = (locator) => locator.evaluate((el) => { const s = getComputedStyle(el); return { border: `${s.borderTopWidth} ${s.borderTopStyle} ${s.borderTopColor}`, radius: s.borderTopLeftRadius, font: s.fontSize, height: Math.round(el.getBoundingClientRect().height) } })
      await page.goto(BASE + '/chat'); const search = page.getByPlaceholder('대화 이름 검색'); await search.waitFor(); await sleep(400)
      const chat = await look(search)
      t.check(!/rgba\(0, 0, 0, 0\)|transparent/.test(chat.border) && !chat.border.startsWith('0px') && chat.font === '16px' && chat.height >= 44, `${w}: 채팅 검색 테두리·16px·44px (${JSON.stringify(chat)})`)
      await t.overflow(page, `${w} 채팅`); await search.focus(); await t.shot(page, `${w}-채팅`)
      await page.goto(BASE + '/settings/profile'); await page.getByText('이메일은 아직 바꿀 수 없어요.').waitFor()
      t.check(true, `${w}: 프로필의 이메일 안내가 사실과 같다`); await t.overflow(page, `${w} 프로필`)
    }))
  },
  async '6-관리자-회원(응답 대체)'(t) {
    const me = await account('admin')
    const row = (id, name, over = {}) => ({ id, name, nickname: name, email: `${id}@example.test`, role: 'USER', roles: [], status: 'ACTIVE', closed: false, createdAt: `${TODAY}T01:00:00`, ...over })
    const users = [row('u1', '활성 회원'), row('u2', '닫힌 회원', { closed: true }), row('u3', '정지 회원', { status: 'SUSPENDED' }), row('u4', '삭제 회원', { status: 'DELETED', closed: true })]
    await Promise.all(WIDTHS.map(async (w) => {
      const page = await t.open(w, me)
      await page.route((url) => url.pathname.startsWith('/api/admin/') || url.pathname === '/api/auth/me', (route) => {
        const { pathname } = new URL(route.request().url())
        if (pathname === '/api/auth/me') return route.fulfill(ok({ id: me.id, email: me.email, nickname: me.nickname, role: 'ADMIN', roles: ['SUPER_ADMIN'] }))
        return route.fulfill(ok(pathname === '/api/admin/users' ? { items: users, total: users.length } : { items: [], total: 0 }))
      })
      await page.goto(BASE + '/admin'); await page.getByText('본인이 탈퇴해 닫힌 계정').waitFor()
      t.check(await page.getByText('본인이 탈퇴해 닫힌 계정').count() === 1 && await page.getByText('삭제된 계정', { exact: true }).count() === 1, `${w}: 닫힌 계정과 삭제된 계정을 따로 알린다`)
      t.note(`${w}: 숫자 ${(await page.locator('.metrics').innerText()).replace(/\s+/g, ' ')}`)
      await t.overflow(page, `${w}`); await t.shot(page, w)
    }))
  },
  async '7-통계-원본'(t) {
    const me = await account('stats', 4), day = addDays(monday(TODAY), 1)
    if (day > TODAY) return t.note('월요일이라 건너뜀')
    await block(me, '새벽 작업', day, '03:00', '05:00', 'ACTUAL')
    await Promise.all(WIDTHS.map(async (w) => {
      const page = await t.open(w, me)
      await page.goto(BASE + '/stats/sources?figure=actual&range=week'); await page.locator('.source-figures').waitFor(); await sleep(300)
      const text = (await page.locator('.source-figures').innerText()).replace(/\s+/g, ' '), rows = await page.locator('.row.source-grid').allInnerTexts()
      t.check(/2시간/.test(text) && /기록 수 1건/.test(text) && rows.length === 2, `${w}: 04:00을 넘긴 두 시간은 날짜별 두 줄, 기록 수는 한 건 (${text} / ${rows.map((r) => r.replace(/\s+/g, ' ')).join(' | ')})`)
      await t.overflow(page, `${w}`); await t.shot(page, w)
    }))
  },
  /** 로그아웃 상태에서 고른 메뉴를 올리지 못한 채 다시 고치고, 연결이 돌아오면 저절로 저장된다(IMP-062). 메뉴는 화면이 쓰는 저장소 함수로 고친다. */
  async '9-설정-재전송'(t) {
    t.expected = [/ERR_FAILED|Failed to load resource/]
    const me = await account('resend'), page = await t.open(1440); let broken = false, reads = 0
    await page.route((url) => url.pathname === '/api/settings/start', (route) => (route.request().method() === 'GET' && ++reads === 1 || !broken ? route.continue() : route.abort()))
    const star = (path) => page.evaluate(async (to) => { (await import('/src/store/navFavorites.js')).toggleMenuFavorite(to) }, path)
    await page.goto(BASE + '/auth/login'); await star('/memos'); broken = true
    await page.fill('#login-email', me.email); await page.fill('#login-password', PASSWORD); await page.press('#login-password', 'Enter')
    await page.waitForURL((u) => !u.pathname.startsWith('/auth/login')); await sleep(1000)
    await star('/tasks'); await sleep(1500)
    await page.evaluate(async () => { await (await import('/src/router/index.js')).router.push('/settings/menu') }); await sleep(500)
    const note = page.getByText('바뀐 값은 지금 화면에만 있고').first()
    t.check(await note.count() === 1, '저장하지 못했고 지금 화면에만 있다고 알린다'); await t.shot(page, '1440-실패'); await t.overflow(page, '1440')
    broken = false; await page.evaluate(() => window.dispatchEvent(new Event('online'))); await sleep(1500)
    const saved = await api('GET', '/api/settings/start', me.token)
    t.check(JSON.stringify(saved.value?.menu) === '["/memos","/tasks"]', `연결이 돌아오면 저절로 저장한다 (${JSON.stringify(saved.value?.menu)})`)
    t.check(await note.count() === 0, '저장한 뒤 안내가 사라진다')
  },
  async '8-방침'(t) {
    await Promise.all(WIDTHS.map(async (w) => {
      const page = await t.open(w); await page.goto(BASE + '/legal'); await sleep(800)
      const text = await page.locator('body').innerText()
      t.check(text.includes('v2.4') && text.includes('2027.01.01'), `${w}: 개인정보처리방침 v2.4 · 2027.01.01 (${new URL(page.url()).pathname})`)
      await t.overflow(page, `${w}`); if (w === 390) await t.shot(page, w)
    }))
  },
}
;(async () => {
  browser = await chromium.launch({ executablePath: EXE, headless: true })
  const queue = Object.entries(steps).filter(([name]) => !only || only.test(name))
  // 두 단계씩 함께 돌린다(단계마다 창 네 개)
  const worker = async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const [name, fn] = next, t = tools(name)
      try { await fn(t) } catch (e) { t.check(false, `중단: ${e.message.split('\n').slice(0, 4).join(' | ')}`) }
      await Promise.all(t.contexts.map((c) => c.close().catch(() => {})))
      const unexpected = [...new Set(t.problems.filter((p) => !t.expected.some((re) => re.test(p))))]
      t.check(unexpected.length === 0, `콘솔 오류·경고 없음(의도한 응답 실패 제외)${unexpected.length ? ' → ' + unexpected.slice(0, 5).join(' || ') : ''}`)
      console.log(t.lines.join('\n'))
    }
  }
  try { await Promise.all([worker(), worker()]) } finally { await browser.close() }
  console.log(`\n${passed} PASS, ${failed} FAIL`)
})()
