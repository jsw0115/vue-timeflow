// 휴대폰·데스크톱 앱에서 만든 공개 포트폴리오 링크가 앱 밖에서 열리는 주소인지 검사한다(IMP-080 ⑧).
import test from 'node:test'
import assert from 'node:assert/strict'
import { nextTick } from 'vue'
import { createRouter, createMemoryHistory } from 'vue-router'
import { startSsr, stopSsr, drawn } from './helpers/ssr.mjs'
import { appPublicUrl } from '../src/features/career/portfolioLinks.mjs'

// inApp·onDesktop과 빌드 설정은 모듈을 읽을 때 정해지므로 경우마다 Vite 서버를 새로 띄운다
const KINDS = {
  ios: { href: 'capacitor://localhost/work/career', globals: { Capacitor: { isNativePlatform: () => true } } },
  android: { href: 'https://localhost/work/career', globals: { Capacitor: { isNativePlatform: () => true } } },
  desktop: { href: 'timebar://app/work/career', globals: { timeflowDesktop: { readLogin: async () => null, writeLogin: async () => {} } } },
  web: { href: 'https://web.example.com/work/career', globals: {} },
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 20))

async function panel(t, kind, webUrl = '') {
  const { href, globals } = KINDS[kind]
  // 빈 값도 넣어 개발자의 .env.local이 끼어들지 않게 한다
  process.env.VITE_PUBLIC_WEB_URL = webUrl
  Object.assign(globalThis, globals, { window: { location: { href } } })
  const originalFetch = globalThis.fetch
  const calls = []
  const open = { id: 'l0', scope: 'public', itemIds: ['p1'], token: 'old' }
  globalThis.fetch = async (url, options = {}) => {
    const method = options.method ?? 'GET'
    calls.push(method)
    const data = method === 'POST' ? { id: 'l1', scope: 'link', token: 'tok', itemIds: ['p1'] } : method === 'GET' ? [open] : null
    return new Response(JSON.stringify({ success: true, data }))
  }
  await startSsr()
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:p(.*)*', component: { render: () => null } }] })
  await router.push('/work/career'); await router.isReady()
  const view = await drawn('components/PortfolioLinkPanel.vue', { items: [{ id: 'p1', title: '항목' }], bundles: [] }, [], [router])
  t.after(async () => {
    view.app.unmount()
    await stopSsr()
    globalThis.fetch = originalFetch
    delete process.env.VITE_PUBLIC_WEB_URL
    for (const name of ['window', ...Object.keys(globals)]) delete globalThis[name]
  })
  await settle()
  const textOf = (el) => el.text + el.kids.map(textOf).join('')
  const button = (label) => view.find('button').find((el) => textOf(el).trim() === label)
  const checkbox = () => view.inputs().find((el) => el.type === 'checkbox')
  const create = async () => { checkbox().on.change(); await nextTick(); await button('링크 만들기').on.click(); await settle() }
  const address = () => view.find('input').find((el) => el['aria-label'] === '공개 링크 주소')?.value
  const openLink = () => view.find('a').find((el) => textOf(el) === '공개 화면 열기')
  return { ...view, calls, button, checkbox, create, address, openLink }
}

const APPS = Object.keys(KINDS).filter((kind) => kind !== 'web')
const NOTICE = '이 앱에서는 열 수 있는 공개 링크 주소를 만들 수 없어요. 웹에서 만들어 주세요.'

test('appPublicUrl: http(s) 주소만 받고 끝 빗금을 뗀다. 해시 라우터는 #까지 적은 값이다', () => {
  assert.equal(appPublicUrl('https://example.com/app/', 't'), 'https://example.com/app/p/t')
  assert.equal(appPublicUrl('https://example.com', 't'), 'https://example.com/p/t')
  assert.equal(appPublicUrl('https://example.com/app/#', 't'), 'https://example.com/app/#/p/t')
  assert.equal(appPublicUrl('https://example.com/app/#/', 't'), 'https://example.com/app/#/p/t')
  assert.equal(appPublicUrl(' http://example.com//\n', 't'), 'http://example.com/p/t')
  for (const base of ['', undefined, 'capacitor://localhost', 'timebar://app', 'example.com/app', '/app/', 'https://', 'https:///p', 'https://exa mple.com', 'https://:80', 'https://example.com/?a=1', 'https://example.com/#/?a=1']) assert.equal(appPublicUrl(base, 't'), null, String(base))
})

test('앱 + 공개 웹 주소: 복사하는 주소와 "공개 화면 열기"가 그 주소다', async (t) => {
  for (const kind of APPS) {
    await t.test(kind, async (sub) => {
      const view = await panel(sub, kind, 'https://example.com/app/#')
      assert.equal(view.openLink().href, 'https://example.com/app/#/p/old')
      assert.equal(view.button('링크 만들기')['aria-disabled'], undefined)
      await view.create()
      assert.equal(view.address(), 'https://example.com/app/#/p/tok')
      assert.ok(!view.text().includes(NOTICE))
    })
  }
})

test('앱 + 설정 없음: 만들기 요청을 보내지 않고 알리며 주소를 보이지 않는다. 목록 보기와 끄기는 된다', async (t) => {
  for (const kind of APPS) {
    await t.test(kind, async (sub) => {
      const view = await panel(sub, kind)
      assert.ok(view.text().includes(NOTICE))
      assert.ok(!view.text().includes("'링크 만들기'를 눌러"))
      // 주소를 만들 수 없어 막힌 단추는 포커스를 받고 까닭이 읽혀야 한다(고르기 전과 뒤)
      const blocked = () => { const el = view.button('링크 만들기'); return [el['aria-disabled'], el.disabled, el['aria-describedby']] }
      assert.deepEqual(blocked(), ['true', false, 'portfolio-no-address'])
      await view.create()
      assert.deepEqual(blocked(), ['true', false, 'portfolio-no-address'])
      assert.deepEqual(view.calls, ['GET'])
      assert.equal(view.checkbox().checked, true) // 고른 항목은 그대로 둔다
      assert.equal(view.address(), undefined)
      assert.equal(view.openLink(), undefined)
      await view.button('닫기').on.click()
      await settle()
      assert.deepEqual(view.calls, ['GET', 'DELETE', 'GET'])
    })
  }
})

test('웹: 주소는 지금 화면의 출처로 만든 그대로다(설정이 있어도 쓰지 않는다)', async (t) => {
  for (const webUrl of ['', 'https://example.com']) {
    await t.test(webUrl || '설정 없음', async (sub) => {
      const view = await panel(sub, 'web', webUrl)
      assert.equal(view.openLink().href, 'https://web.example.com/p/old')
      assert.equal(view.button('링크 만들기')['aria-disabled'], undefined)
      await view.create()
      assert.equal(view.address(), 'https://web.example.com/p/tok')
      assert.ok(!view.text().includes(NOTICE))
    })
  }
})
