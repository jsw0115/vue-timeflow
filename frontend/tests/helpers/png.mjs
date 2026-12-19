// 테스트 전용 최소 PNG 해석기: 8비트 비인터레이스 RGB/RGBA를 라이브러리 없이 읽어 실제 그려진 픽셀을 검사한다. 큰 이미지를 위해 픽셀을 객체로 만들지 않고 RGBA 바이트 배열로 돌려준다.
import assert from 'node:assert/strict'
import { inflateSync } from 'node:zlib'

/** @returns {{width:number,height:number,hasAlpha:boolean,rgba:Uint8Array}} rgba는 픽셀마다 R,G,B,A 4바이트 */
export function decodePng(buf) {
  assert.equal(buf.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', 'PNG 시그니처')
  let pos = 8, width, height, depth, type, interlace; const idat = []
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos), name = buf.toString('ascii', pos + 4, pos + 8), data = buf.subarray(pos + 8, pos + 8 + len)
    if (name === 'IHDR') { width = data.readUInt32BE(0); height = data.readUInt32BE(4); depth = data[8]; type = data[9]; interlace = data[12] }
    if (name === 'IDAT') idat.push(data)
    pos += 12 + len
  }
  assert.equal(depth, 8, '8비트 PNG'); assert.equal(interlace, 0, '비인터레이스'); assert.ok(type === 2 || type === 6, `색 유형 ${type}(RGB 또는 RGBA)`)
  const bpp = type === 6 ? 4 : 3, stride = width * bpp, raw = inflateSync(Buffer.concat(idat)), out = new Uint8Array(stride * height)
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)], line = y * (stride + 1) + 1
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? out[y * stride + x - bpp] : 0, b = y ? out[(y - 1) * stride + x] : 0, c = x >= bpp && y ? out[(y - 1) * stride + x - bpp] : 0
      const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c)
      out[y * stride + x] = (raw[line + x] + [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][filter]) & 255
    }
  }
  if (type === 6) return { width, height, hasAlpha: true, rgba: out }
  const rgba = new Uint8Array(width * height * 4)
  for (let i = 0; i < width * height; i++) { rgba[i * 4] = out[i * 3]; rgba[i * 4 + 1] = out[i * 3 + 1]; rgba[i * 4 + 2] = out[i * 3 + 2]; rgba[i * 4 + 3] = 255 }
  return { width, height, hasAlpha: false, rgba }
}

/** 정사각 이미지를 size×size로 상자 평균해 줄인다(16·48px에서 식별되는지 볼 때 쓴다). 알파는 무시하고 RGB만 평균한다. */
export function boxDownscale(image, size) {
  const k = image.width / size; assert.ok(Number.isInteger(k), `${image.width}는 ${size}의 정수배여야 한다`)
  const rgba = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let r = 0, g = 0, b = 0
    for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) { const o = ((y * k + j) * image.width + x * k + i) * 4; r += image.rgba[o]; g += image.rgba[o + 1]; b += image.rgba[o + 2] }
    const o = (y * size + x) * 4; rgba[o] = Math.round(r / (k * k)); rgba[o + 1] = Math.round(g / (k * k)); rgba[o + 2] = Math.round(b / (k * k)); rgba[o + 3] = 255
  }
  return { width: size, height: size, hasAlpha: false, rgba }
}
