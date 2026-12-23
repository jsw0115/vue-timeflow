// 병렬 묶음 1 브라우저 확인: node ui-flow.cjs <스크린샷 폴더> [이름 거르기] (백엔드 8080·Vite 5173이 떠 있어야 한다). 격리 개발 DB에 시험 계정을 만든다.
const { chromium } = require(require('node:child_process').execSync('npm root -g').toString().trim() + '/@playwright/cli/node_modules/playwright-core')
const path = require('node:path')
const BASE = 'http://127.0.0.1:5173', API = 'http://127.0.0.1:8080', PASSWORD = 'wave1-pass-123', run = Date.now().toString(36)
const EXE = process.env.HOME + '/Library/Caches/ms-playwright/chromium-1234/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing'
const SHOTS = process.argv[2] || __dirname
const only = process.argv[3] ? new RegExp(process.argv[3]) : null
let failed = 0, passed = 0
const check = (ok, text) => { ok ? passed++ : failed++; console.log(`${ok ? 'PASS' : 'FAIL'} ${text}`) }
const errors = []
const api = async (method, url, token, body) => {
  const res = await fetch(API + url, { method, headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) }, body: body && JSON.stringify(body) })
  const json = await res.json().catch(() => null)
  if (res.status >= 300) throw new Error(`${method} ${url} ${res.status} ${json?.message}`)
  return json?.data
}
const account = async (tag, nickname) => {
  const email = `ui-${tag}-${run}@example.test`
  await api('POST', '/api/auth/signup', null, { email, nickname, password: PASSWORD, agreeTerms: true, agreePrivacy: true })
  const data = await api('POST', '/api/auth/login', null, { email, password: PASSWORD })
  return { email, id: data.userId, token: data.accessToken }
}

async function open(browser, width, email, extra = {}) {
  const context = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, ...extra })
  const page = await context.newPage()
  page.setDefaultTimeout(15000)
  page.on('pageerror', (e) => errors.push(`${width}: ${e.message}`))
  if (email) await login(page, email)
  return page
}
async function login(page, email) {
  await page.goto(BASE + '/auth/login')
  await page.fill('#login-email', email)
  await page.fill('#login-password', PASSWORD)
  await page.click('button[type=submit]')
  await page.waitForURL((u) => !u.pathname.startsWith('/auth/login'))
}
// 보내지 못한 변경은 IndexedDB 'timebar-outbox'에 있다
const outboxHas = (page, text) => page.evaluate((needle) => new Promise((resolve) => {
  const open = indexedDB.open('timebar-outbox')
  open.onsuccess = () => { const all = open.result.transaction('items').objectStore('items').getAll(); all.onsuccess = () => resolve(JSON.stringify(all.result).includes(needle)) }
}), text)
const spa = (page, url) => page.evaluate((u) => { history.pushState({}, '', u); dispatchEvent(new PopStateEvent('popstate')) }, url)
const settle = (page) => page.waitForTimeout(350)
const askDiscard = (page) => page.locator('[role=dialog], [role=alertdialog]').filter({ hasText: '작성 중인 내용을 버릴까요?' }).last()

// 창이 화면 안에 있고 페이지가 옆으로 넘치지 않는지
async function fits(page, dialog, label) {
  const box = await dialog.boundingBox()
  const vw = page.viewportSize().width, vh = page.viewportSize().height
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  const inner = await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)
  check(box && box.x >= -0.5 && box.x + box.width <= vw + 0.5 && box.y >= -0.5 && box.y + box.height <= vh + 0.5 && overflow <= 0 && inner <= 0,
    `${label}: 창이 화면 안, 가로 넘침 없음 (폭 ${box && Math.round(box.width)}, 페이지 ${overflow}, 창 ${inner})`)
}
const focused = (locator) => locator.evaluate((el) => el === document.activeElement)
const shot = (page, label) => page.screenshot({ path: path.join(SHOTS, label.replace(/[^\p{L}\p{N}]+/gu, '-') + '.png') })

// 열기 → 배치 → Esc(쓴 내용이 있으면 확인) → 닫힘 → 연 버튼으로 포커스
async function cycle(page, label, trigger, name, type) {
  await trigger.click()
  const dialog = page.getByRole('dialog', { name, exact: true }).first()
  await dialog.waitFor()
  await settle(page)
  await fits(page, dialog, label)
  await shot(page, label)
  if (type) {
    await type.fill(dialog)
    await page.keyboard.press('Escape')
    await settle(page)
    const ask = askDiscard(page)
    check(await ask.isVisible(), `${label}: 쓰던 창에서 Esc → 버릴지 확인`)
    await ask.getByRole('button', { name: '취소', exact: true }).click()
    await settle(page)
    check(await type.kept(dialog), `${label}: 확인을 취소하면 입력이 남음`)
    await page.keyboard.press('Escape')
    await settle(page)
    await askDiscard(page).getByRole('button').last().click()
  } else {
    await page.keyboard.press('Escape')
  }
  await dialog.waitFor({ state: 'hidden' }).catch(() => {})
  await settle(page)
  check(!(await dialog.isVisible()), `${label}: Esc로 닫힘`)
  check(await focused(trigger), `${label}: 연 버튼으로 포커스가 돌아옴`)
}
const textInput = (locate, value) => ({ fill: (d) => locate(d).fill(value), kept: async (d) => (await locate(d).inputValue()) === value })
const TEXTS = 'input:not([type]), input[type=text], textarea'
async function writeMemo(page, text) {
  await page.locator('.header-create').click()
  const composer = page.getByRole('dialog', { name: '새 글 작성' })
  await composer.waitFor()
  for (const field of await composer.locator(TEXTS).all()) if (await field.isVisible()) await field.fill(text)
  await composer.locator('button[type=submit]').last().click()
  await composer.waitFor({ state: 'hidden' })
}
const closeAll = async (page) => { for (let i = 0; i < 3 && await page.getByRole('dialog').count(); i++) { await page.keyboard.press('Escape'); await settle(page) } }

;(async () => {
  const owner = await account('owner', '방장 지수'), member = await account('member', '멤버 하늘')
  const group = await api('POST', '/api/share/groups', owner.token, { title: '해커톤 팀', description: '화면 확인용' })
  await api('POST', `/api/share/groups/${group.id}/members`, owner.token, { userId: member.id })
  await api('POST', `/api/share/groups/${group.id}/join`, member.token, {})
  const browser = await chromium.launch({ executablePath: EXE, headless: true })
  const step = async (name, fn) => {
    if (only && !only.test(name)) return
    try { await fn() } catch (e) { check(false, `${name}: ${e.message.split('\n').slice(0, 3).join(' | ')}`) }
  }
  try {
    for (const w of [390, 1440]) {
      const page = await open(browser, w, owner.email)
      await step(`friends-${w}`, async () => {
        await page.goto(BASE + '/share')
        await cycle(page, `친구 찾기 ${w}`, page.getByRole('button', { name: '+ 친구 찾기' }), '친구 찾기')
      })
      await step(`groupinvite-${w}`, async () => {
        await page.goto(`${BASE}/share/groups/${group.id}`)
        await cycle(page, `그룹 초대 ${w}`, page.getByRole('button', { name: '이메일로 초대' }), '이메일로 초대')
      })
      await step(`community-${w}`, async () => {
        await page.goto(BASE + '/community')
        const trigger = page.getByRole('button', { name: '+ 커뮤니티 만들기' }).first()
        const title = `아침 모임 ${w} ${run}`
        await cycle(page, `커뮤니티 만들기 ${w}`, trigger, '커뮤니티 만들기', textInput((d) => d.locator(TEXTS).first(), title))
        await trigger.click()
        const dialog = page.getByRole('dialog', { name: '커뮤니티 만들기' })
        for (const field of await dialog.locator(TEXTS).all()) await field.fill(title)
        await dialog.getByRole('button', { name: '커뮤니티 만들기', exact: true }).click()
        await dialog.waitFor({ state: 'hidden' })
        const list = await api('GET', '/api/communities?page=0&size=100', owner.token)
        const rows = Array.isArray(list) ? list : (list.items ?? list.content ?? [])
        const made = rows.find((c) => (c.name ?? c.title) === title)
        check(Boolean(made), `커뮤니티 만들기 ${w}: 저장하면 닫히고 서버에 남음`)
        await page.goto(`${BASE}/community/members?id=${made.id}`)
        await cycle(page, `커뮤니티 초대 ${w}`, page.getByRole('button', { name: '이메일로 초대' }), '이메일로 초대')
      })
      await step(`composer-${w}`, async () => {
        await page.goto(BASE + '/memos')
        await cycle(page, `새 글 작성 ${w}`, page.locator('.header-create'), '새 글 작성', textInput((d) => d.locator(TEXTS).first(), '버리기 전에 묻는지 확인'))
      })
      await step(`notif-${w}`, async () => {
        await page.goto(BASE + '/share')
        const bell = page.locator('button.icon-badge').first()
        await bell.click()
        const dialog = page.getByRole('dialog').first()
        await dialog.waitFor(); await settle(page)
        await fits(page, dialog, `알림 ${w}`)
        await shot(page, `알림 ${w}`)
        await page.keyboard.press('Escape'); await settle(page)
        check(!(await dialog.isVisible()), `알림 ${w}: Esc로 닫힘`)
        check(await focused(bell), `알림 ${w}: 종 버튼으로 포커스가 돌아옴`)
      })
      await step(`profile-${w}`, async () => {
        await page.goto(BASE + '/address/profile')
        const dialog = page.getByRole('dialog').first()
        await dialog.waitFor(); await settle(page)
        await fits(page, dialog, `프로필 ${w}`)
        await shot(page, `프로필 ${w}`)
        await page.keyboard.press('Escape'); await settle(page)
        check(!(await dialog.isVisible()), `프로필 ${w}: Esc로 닫힘`)
      })
      await step(`chat-${w}`, async () => {
        await page.goto(BASE + '/chat')
        const trigger = page.locator('button.chat-primary', { hasText: '새 대화' }).first()
        await cycle(page, `새 대화 ${w}`, trigger, '새 대화', textInput((d) => d.locator('input[type=email]').first(), member.email))
      })
      await step(`notice-${w}`, async () => {
        const fresh = await open(browser, w, owner.email)
        await fresh.route('**/api/notices', (route) => route.fulfill({ contentType: 'application/json', body: JSON.stringify({ success: true, data: [{ id: `n-${run}`, title: '점검 안내', body: '오늘 밤 점검이 있어요.\n'.repeat(3), popup: true, published: true }] }) }))
        await fresh.goto(BASE + '/share')
        const dialog = fresh.getByRole('dialog', { name: '점검 안내' })
        await dialog.waitFor(); await settle(fresh)
        await fits(fresh, dialog, `팝업 공지 ${w}(응답 대체)`)
        await shot(fresh, `팝업 공지 ${w}`)
        await fresh.keyboard.press('Escape'); await settle(fresh)
        check(!(await dialog.isVisible()), `팝업 공지 ${w}: Esc로 닫힘`)
        await fresh.reload(); await fresh.waitForTimeout(1200)
        check(!(await dialog.isVisible()), `팝업 공지 ${w}: 닫은 공지는 다시 뜨지 않음`)
        await fresh.context().close()
      })
      await step(`migrate-${w}`, async () => {
        const fresh = await open(browser, w)
        await fresh.goto(BASE + '/memos')
        await writeMemo(fresh, `로그인 전 메모 ${w}`)
        await login(fresh, member.email)
        const dialog = fresh.getByRole('dialog').first()
        await dialog.waitFor(); await settle(fresh)
        await fits(fresh, dialog, `브라우저 기록 옮기기 ${w}`)
        await shot(fresh, `옮기기 ${w}`)
        const has = () => fresh.evaluate(() => JSON.stringify(localStorage).includes('로그인 전 메모'))
        const before = await has()
        await fresh.keyboard.press('Escape'); await settle(fresh)
        check(!(await dialog.isVisible()) && before && await has(), `브라우저 기록 옮기기 ${w}: Esc로 닫아도 기록이 남음`)
        await fresh.context().close()
      })
      await step(`logout-${w}`, async () => {
        const fresh = await open(browser, w, member.email)
        await fresh.goto(BASE + '/memos')
        await fresh.waitForTimeout(1200)
        await closeAll(fresh)
        await fresh.route('**/api/**', (route) => route.abort('internetdisconnected'))
        await writeMemo(fresh, `연결 없이 쓴 메모 ${w}`)
        await spa(fresh, '/settings/security')
        const trigger = fresh.getByRole('button', { name: /이 기기에서 로그아웃/ }).first()
        await trigger.click()
        const dialog = fresh.getByRole('dialog').last()
        await dialog.waitFor(); await settle(fresh)
        await fits(fresh, dialog, `로그아웃 전 보내기 ${w}`)
        await shot(fresh, `로그아웃 ${w}`)
        await fresh.keyboard.press('Escape'); await settle(fresh)
        check(!(await dialog.isVisible()), `로그아웃 전 보내기 ${w}: Esc로 닫힘`)
        check(await focused(trigger), `로그아웃 전 보내기 ${w}: 연 버튼으로 포커스가 돌아옴`)
        check(await outboxHas(fresh, '연결 없이 쓴 메모'), `로그아웃 전 보내기 ${w}: 닫아도 보내지 못한 기록이 남음`)
        await fresh.context().close()
      })
      await page.context().close()
    }

    await step('teamtitle-390', async () => {
      const page = await open(browser, 390, member.email)
      await page.goto(`${BASE}/share/groups/${group.id}`)
      await page.getByRole('button', { name: '팀 결과물 추가' }).click()
      const dialog = page.getByRole('dialog').first()
      await dialog.getByRole('button', { name: '추가하기' }).click()
      await page.waitForTimeout(600)
      const error = dialog.getByText('제목을 입력해 주세요.')
      const seen = await error.evaluate((el) => { const r = el.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + 4, r.top + r.height / 2); return Boolean(hit) && (hit === el || el.contains(hit)) })
      check(seen, '팀 결과물 390: 제목 없이 저장하면 안내가 화면 안에 보임')
      await shot(page, '팀 제목 390')
      await page.context().close()
    })

    await step('revoke-link', async () => {
      const result = await api('POST', `/api/share/groups/${group.id}/team-results`, owner.token, { title: '예약 시스템', kind: '케이스 스터디', links: [] })
      await api('PUT', `/api/share/groups/${group.id}/team-results/${result.id}/approval`, owner.token, { version: result.version })
      await api('POST', `/api/share/groups/${group.id}/team-results/${result.id}/copy`, member.token)
      const page = await open(browser, 390, member.email)
      await page.goto(`${BASE}/work/career?tab=portfolio`)
      await page.waitForTimeout(1200)
      await closeAll(page)
      const box = page.locator('.portfolio-check', { hasText: '예약 시스템' }).locator('input')
      await box.check()
      await api('DELETE', `/api/share/groups/${group.id}/team-results/${result.id}/approval`, owner.token)
      await page.getByRole('button', { name: '링크 만들기' }).click()
      await page.getByText('공개 승인이 안 된 팀 결과물 항목은 링크에 실을 수 없어요').first().waitFor()
      await page.waitForTimeout(800)
      check(!(await box.isChecked()) && (await box.isDisabled()), '링크 409: 승인이 취소된 항목의 체크가 꺼지고 비활성')
      await shot(page, '링크 409 390')
      await page.locator('button.icon-badge').first().click()
      const panel = page.getByRole('dialog', { name: '알림' })
      await panel.waitFor(); await page.waitForTimeout(900)
      const removes = await panel.locator('button[aria-label="삭제"]').evaluateAll((els) => els.map((el) => { const r = el.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)] }))
      check(removes.length > 0, `알림 있음 390: 알림 ${removes.length}건, 삭제 단추 ${removes[0]?.join('×')}px`)
      await fits(page, panel, '알림 있음 390')
      await shot(page, '알림 있음 390')
      await page.context().close()
    })

    for (const w of [390, 1440]) await step(`kinds-${w}`, async () => {
      const page = await open(browser, w, owner.email)
      await page.goto(BASE + '/memos')
      await page.locator('.header-create').click()
      const composer = page.getByRole('dialog', { name: '새 글 작성' })
      await composer.waitFor(); await settle(page)
      const kind = composer.locator('select').first()
      for (const [value, label] of await kind.locator('option').evaluateAll((els) => els.map((el) => [el.value, el.textContent.trim()]))) {
        await kind.selectOption(value)
        await page.waitForTimeout(500)
        await fits(page, composer, `작성 ${label} ${w}`)
        const small = await composer.locator('input[type=color], input[type=checkbox], input[type=radio]').evaluateAll((els) => els.filter((el) => el.offsetParent).map((el) => [el.type, Math.round(el.getBoundingClientRect().width)]).filter(([, width]) => width > 60))
        check(small.length === 0, `작성 ${label} ${w}: 색·체크 칸이 늘어나지 않음 ${JSON.stringify(small)}`)
        await shot(page, `작성 ${label} ${w}`)
      }
      await page.context().close()
    })

    for (const w of [390, 1440]) await step(`attendee-${w}`, async () => {
      const page = await open(browser, w)
      await page.goto(BASE + '/events')
      await page.locator('.event-row').first().click()
      const detail = page.getByRole('dialog').first()
      await detail.waitFor(); await settle(page)
      const infos = detail.locator('.person-info')
      const count = await infos.count()
      check(count >= 2, `참석자 ${w}: ⓘ ${count}개`)
      await infos.first().click()
      const profile = page.getByRole('dialog', { name: '프로필' })
      await profile.waitFor(); await settle(page)
      await page.keyboard.press('Escape'); await settle(page)
      check(!(await profile.isVisible()) && await detail.isVisible(), `프로필 ${w}: Esc는 위의 프로필 창만 닫음`)
      check(await focused(infos.first()), `프로필 ${w}: 누른 ⓘ로 포커스가 돌아옴`)
      await infos.first().click()
      await profile.waitFor(); await settle(page)
      await profile.getByRole('button', { name: '차단', exact: true }).click()
      await page.getByRole('alertdialog').getByRole('button', { name: '차단하기' }).click()
      await profile.getByRole('button', { name: '차단 해제' }).waitFor()
      await page.keyboard.press('Escape')
      await profile.waitFor({ state: 'hidden' }); await page.waitForTimeout(600)
      check((await infos.count()) === count - 1, `프로필 ${w}: 차단한 사람의 참석자 줄이 빠짐`)
      const where = await page.evaluate(() => `${document.activeElement?.tagName}.${document.activeElement?.className}`)
      check(where.includes('person-info'), `프로필 ${w}: 차단 뒤 다음 ⓘ로 포커스 (지금 ${where})`)
      await page.context().close()
    })

    await step('denied', async () => {
      const page = await open(browser, 390, member.email)
      await page.route('**/api/share/groups/*/team-results', (route) => route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ success: false, message: '권한이 없어요' }) }))
      await page.goto(`${BASE}/share/groups/${group.id}`)
      await page.getByText('팀 결과물을 볼 수 없어요').waitFor()
      check((await page.getByRole('button', { name: '다시 시도' }).count()) === 0, '팀 결과물 403(응답 대체): 권한 안내만, 다시 시도 없음')
      await page.context().close()
    })

    await step('chips', async () => {
      const page = await open(browser, 390, owner.email, { hasTouch: true, isMobile: true })
      await page.goto(BASE + '/settings/forms')
      await page.locator('.domain-tabs button').first().waitFor()
      const heights = await page.locator('.domain-tabs button').evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height))
      check(heights.length > 0 && Math.min(...heights) >= 44, `.domain-tabs 터치 390: 가장 낮은 높이 ${Math.round(Math.min(...heights))}px`)
      check((await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)) <= 0, '.domain-tabs 터치 390: 가로 넘침 없음')
      await shot(page, '칩 설정 390')
      await page.goto(BASE + '/share')
      await page.waitForTimeout(800)
      const gaps = await page.evaluate(() => [...document.querySelectorAll('.tabs, .filter, .segmented-tab, .compose-tabs')].filter((el) => el.offsetParent).map((el) => getComputedStyle(el).columnGap))
      check(gaps.length > 0 && gaps.every((g) => g === '8px'), `공유 화면 거르기 칩 간격 ${[...new Set(gaps)].join(',') || '(없음)'}`)
      await page.context().close()
    })
  } finally {
    await browser.close()
  }
  console.log(`\n${passed} PASS, ${failed} FAIL, page errors ${errors.length}`)
  errors.slice(0, 10).forEach((e) => console.log('  ' + e))
})()
