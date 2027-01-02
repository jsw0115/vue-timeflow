// 로그인 화면의 유지 안내가 사실과 맞는지 검사한다: 앱은 꺼도 로그인이 남고, 웹은 탭을 닫으면 끝난다. 데스크톱은 암호화를 쓸 수 있을 때만 남는다.
import test, { afterEach, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { load, render, startSsr, stopSsr } from './helpers/ssr.mjs'
import { EN } from '../src/features/i18n/dictionary.mjs'

const WEB = '이 탭을 사용하는 동안 로그인 상태를 유지해요.'
const APP = '앱을 닫아도 로그인 상태를 유지해요. 함께 쓰는 기기라면 쓴 뒤 로그아웃해 주세요.'
const LOST = '앱을 닫으면 다시 로그인해야 해요.'

// 앱인지는 모듈을 불러올 때 정해지므로 시험마다 새로 불러온다
beforeEach(startSsr)
afterEach(async () => { await stopSsr(); delete globalThis.Capacitor; delete globalThis.timeflowDesktop })
const help = async () => (await render('views/auth/LoginView.vue', {}, '/auth/login')).match(/<p id="login-help"[^>]*>([^<]*)</)[1]

test('웹: 지금 문구 그대로다', async () => {
  assert.equal(await help(), WEB)
})

test('앱: 닫아도 로그인이 남는다는 것과 함께 쓰는 기기에서 할 일을 알리고, 영어도 있다', async () => {
  globalThis.Capacitor = { isNativePlatform: () => true }
  assert.equal(await help(), APP)
  assert.ok(EN[APP])
})

test('데스크톱: 로그인이 남으면 휴대폰 앱과 같은 문구를, 남기지 못하면 닫을 때 끝난다고 알리고, 영어도 있다', async () => {
  for (const [answer, note] of [[{ value: null, keeps: true }, APP], [{ value: null, keeps: false }, LOST]]) {
    globalThis.timeflowDesktop = { isDesktop: true, readLogin: async () => answer }
    // main.js처럼 저장된 로그인을 읽은 뒤에 그린다
    const { drawSignedIn } = await load('features/auth/session.js')
    await new Promise((drawn) => drawSignedIn(drawn))
    assert.equal(await help(), note)
    await stopSsr(); await startSsr()
  }
  assert.ok(EN[LOST])
})

test('로그인하지 않고 홈을 둘러보는 링크가 있다', async () => {
  assert.match(await render('views/auth/LoginView.vue', {}, '/auth/login'), /<a href="\/"[^>]*>로그인하지 않고 둘러보기<\/a>/)
})
