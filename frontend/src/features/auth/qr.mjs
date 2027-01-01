// 인증 앱에 등록할 QR을 canvas에 그린다. 네트워크를 쓰지 않는다. 테마와 상관없이 흰 바탕에 검은 점이고 둘레 네 칸을 비운다.
import { generate } from 'lean-qr'

export function drawQr(canvas, text) {
  generate(text).toCanvas(canvas, { on: [0, 0, 0, 255], off: [255, 255, 255, 255], pad: 4 })
}
