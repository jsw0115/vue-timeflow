// 로그인 화면의 유지 안내가 사실과 맞는지 검사한다: 앱은 꺼도 로그인이 남고, 웹은 탭을 닫으면 끝난다.
import test, { afterEach, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { render, startSsr, stopSsr } from './helpers/ssr.mjs'
import { EN } from '../src/features/i18n/dictionary.mjs'

const WEB = '이 탭을 사용하는 동안 로그인 상태를 유지해요.'
const APP = '앱을 닫아도 로그인 상태를 유지해요. 함께 쓰는 기기라면 쓴 뒤 로그아웃해 주세요.'

// 앱인지는 모듈을 불러올 때 정해지므로 시험마다 새로 불러온다
beforeEach(startSsr)
afterEach(async () => { await stopSsr(); delete globalThis.Capacitor })
const help = async () => (await render('views/auth/LoginView.vue', {}, '/auth/login')).match(/<p id="login-help"[^>]*>([^<]*)</)[1]

test('웹: 지금 문구 그대로다', async () => {
  assert.equal(await help(), WEB)
})

test('앱: 닫아도 로그인이 남는다는 것과 함께 쓰는 기기에서 할 일을 알리고, 영어도 있다', async () => {
  globalThis.Capacitor = { isNativePlatform: () => true }
  assert.equal(await help(), APP)
  assert.ok(EN[APP])
})
