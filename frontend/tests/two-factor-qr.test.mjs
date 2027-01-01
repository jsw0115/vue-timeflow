// 인증 앱에 등록할 QR: 테마와 상관없이 흰 바탕에 검은 점이고 둘레 네 칸이 비며, 그리는 동안 네트워크를 쓰지 않고, 그리지 못하면 숨는지 검사한다.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { nextTick } from 'vue'
import { drawn, startSsr, stopSsr } from './helpers/ssr.mjs'
import { drawQr } from '../src/features/auth/qr.mjs'

const URI = 'otpauth://totp/Timebar%20Diary:user%40example.test?secret=ABCDEFGHIJKLMNOPQRSTUVWXYZ234567&issuer=Timebar%20Diary'
/** 2D 그리기만 흉내 낸 canvas. dot(x, y)는 그 칸의 RGBA다. */
function canvas() {
  let image
  const context = { createImageData: (width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }), putImageData: (next) => { image = next } }
  return { getContext: (kind) => (kind === '2d' ? context : null), dot: (x, y) => [...image.data.slice((y * image.width + x) * 4, (y * image.width + x) * 4 + 4)] }
}
const WHITE = [255, 255, 255, 255], BLACK = [0, 0, 0, 255]

before(startSsr)
after(stopSsr)

test('QR은 정사각형이고 둘레 네 칸이 불투명한 흰색이며 찾기 무늬가 검은색이다. 네트워크를 쓰지 않는다', () => {
  const { fetch, Image } = globalThis, used = []
  globalThis.fetch = () => { used.push('fetch') }
  globalThis.Image = class { constructor() { used.push('Image') } }
  const made = canvas()
  try { drawQr(made, URI) } finally { Object.assign(globalThis, { fetch, Image }) }
  assert.deepEqual(used, [])
  const { width, height } = made
  assert.ok(width > 28 && width === height, `${width}×${height}`)
  for (let at = 0; at < width; at++) for (let edge = 0; edge < 4; edge++) {
    for (const [x, y] of [[at, edge], [at, width - 1 - edge], [edge, at], [width - 1 - edge, at]]) assert.deepEqual(made.dot(x, y), WHITE, `${x},${y}`)
  }
  for (const [x, y] of [[4, 4], [width - 5, 4], [4, width - 5]]) assert.deepEqual(made.dot(x, y), BLACK, `${x},${y}`)
  assert.deepEqual(made.dot(5, 5), WHITE)
})

test('QR 칸: 접근 이름이 있고, 그리지 못하면 안내와 함께 숨으며, 주소가 바뀌면 다시 그린다', async () => {
  const view = await drawn('features/auth/TwoFactorQr.vue', { uri: URI })
  const [el] = view.find('canvas')
  assert.deepEqual([el.role, el['aria-label']], ['img', '인증 앱에 등록할 QR 코드'])
  assert.match(view.text(), /인증 앱으로 QR 코드를 찍어 주세요\./)
  await nextTick()
  assert.equal(el.up.hidden, true, '그릴 수 없는 브라우저')
  const made = canvas()
  el.getContext = made.getContext
  view.app._instance.props.uri = URI + '&digits=6'
  await nextTick(); await nextTick()
  assert.deepEqual([el.up.hidden, el.width > 28, made.dot(4, 4)], [false, true, BLACK])
  view.app.unmount()
})

test('QR 칸의 크기는 토큰으로 정하고 좁은 화면에서는 폭에 맞춘다', () => {
  const source = readFileSync(new URL('../src/features/auth/TwoFactorQr.vue', import.meta.url), 'utf8')
  assert.match(source, /width: min\(100%, calc\(var\(--sp-48\) \* 5\)\);/)
  assert.match(source, /image-rendering: pixelated;/)
  assert.match(source, /\[hidden\] \{ display: none; \}/)
})
