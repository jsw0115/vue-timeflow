// 웹 파비콘·홈 화면 아이콘이 BrandMark.vue와 같은 기하의 잉크 심볼이고, 신호색·녹색 없이 ink/canvas 두 색만 쓰며, 16·32·48·180px에서 식별되는지 검사한다(DESIGN.md 7장).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { inflateSync } from 'node:zlib'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { contrast } from '../src/utils/colorTheme.mjs'

const frontend = fileURLToPath(new URL('../', import.meta.url))
const text = file => readFileSync(path.join(frontend, file), 'utf8')
const bytes = file => readFileSync(path.join(frontend, file))
const tokens = text('src/design-system/tokens.css')
// 라이트 모드 값(파일 첫 --c-ink·--c-canvas·--c-signal이 라이트 블록이다)
const token = name => tokens.match(new RegExp(`--c-${name}:\\s*(#[0-9A-Fa-f]{6})`))[1].toUpperCase()
const INK = token('ink'), CANVAS = token('canvas'), SIGNAL = token('signal')
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))
const [INK_RGB, CANVAS_RGB] = [rgb(INK), rgb(CANVAS)]
const hex = ([r, g, b]) => '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase()

/** 최소 PNG 디코더: 8비트 비인터레이스 RGB/RGBA만. 라이브러리 없이 실제 픽셀을 읽어 그려진 결과를 검사한다. */
function decodePng(buf) {
  assert.equal(buf.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', 'PNG 시그니처')
  let pos = 8, width, height, depth, type, interlace; const idat = []
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos), name = buf.toString('ascii', pos + 4, pos + 8), data = buf.subarray(pos + 8, pos + 8 + len)
    if (name === 'IHDR') { width = data.readUInt32BE(0); height = data.readUInt32BE(4); depth = data[8]; type = data[9]; interlace = data[12] }
    if (name === 'IDAT') idat.push(data)
    pos += 12 + len
  }
  assert.equal(depth, 8); assert.equal(interlace, 0); assert.ok(type === 2 || type === 6, `색 유형 ${type}`)
  const bpp = type === 6 ? 4 : 3, stride = width * bpp, raw = inflateSync(Buffer.concat(idat)), out = Buffer.alloc(stride * height)
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)], line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1))
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? out[y * stride + x - bpp] : 0, b = y ? out[(y - 1) * stride + x] : 0, c = x >= bpp && y ? out[(y - 1) * stride + x - bpp] : 0
      const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c)
      const predictor = [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][filter]
      out[y * stride + x] = (line[x] + predictor) & 255
    }
  }
  const pixels = []
  for (let i = 0; i < width * height; i++) pixels.push({ rgb: [out[i * bpp], out[i * bpp + 1], out[i * bpp + 2]], alpha: type === 6 ? out[i * bpp + 3] : 255 })
  return { width, height, pixels }
}

/** RGB가 ink–canvas 두 색을 잇는 선분에서 떨어진 거리. 안티앨리어싱 색은 이 선분 위에 있고, 녹색·주황 같은 다른 색조는 멀다. */
function offSegment(color) {
  const d = INK_RGB.map((v, i) => CANVAS_RGB[i] - v), len2 = d.reduce((s, v) => s + v * v, 0)
  const t = Math.max(0, Math.min(1, color.reduce((s, v, i) => s + (v - INK_RGB[i]) * d[i], 0) / len2))
  return Math.hypot(...color.map((v, i) => v - (INK_RGB[i] + d[i] * t)))
}

/** 이미지 하나를 검사한다. 불투명 픽셀은 ink–canvas 선분 위에 있고, 가장 어두운 픽셀이 canvas와 3:1 이상이며, 잉크로 읽히는 면적이 기대(심볼 면적 약 10%)의 40% 이상이다. */
function checkImage(name, image, size) {
  assert.equal(image.width, size, `${name} 폭`); assert.equal(image.height, size, `${name} 높이`)
  const solid = image.pixels.filter(p => p.alpha === 255)
  assert.ok(solid.length > size * size * 0.5, `${name}: 불투명 픽셀이 면적의 절반 이상`)
  const stray = solid.filter(p => offSegment(p.rgb) > 8)
  assert.equal(stray.length, 0, `${name}: ink·canvas 밖 색조 픽셀 ${stray.length}개(예: ${stray[0] && hex(stray[0].rgb)})`)
  const darkest = solid.reduce((min, p) => (p.rgb[0] + p.rgb[1] + p.rgb[2] < min.rgb[0] + min.rgb[1] + min.rgb[2] ? p : min))
  assert.ok(contrast(hex(darkest.rgb), CANVAS) >= 3, `${name}: 가장 어두운 픽셀 ${hex(darkest.rgb)}이 canvas와 3:1 미만(${contrast(hex(darkest.rgb), CANVAS).toFixed(2)})`)
  const inkLike = solid.filter(p => contrast(hex(p.rgb), CANVAS) >= 3).length
  assert.ok(inkLike >= size * size * 0.04, `${name}: 잉크로 읽히는 픽셀 ${inkLike}개 < 기대 하한 ${Math.round(size * size * 0.04)}개`)
}

/** ICO 디렉터리를 읽어 PNG로 담긴 이미지를 돌려준다. */
function readIco(buf) {
  assert.equal(buf.readUInt16LE(0), 0, '예약'); assert.equal(buf.readUInt16LE(2), 1, '아이콘 유형')
  return Array.from({ length: buf.readUInt16LE(4) }, (_, i) => {
    const e = 6 + i * 16, size = buf[e] || 256, length = buf.readUInt32LE(e + 8), offset = buf.readUInt32LE(e + 12)
    return { size, png: buf.subarray(offset, offset + length) }
  })
}

test('favicon.svg는 BrandMark.vue와 같은 기하다(세로 축, 점선 계획, 실선 실제, 끝 점)', () => {
  const svg = text('public/favicon.svg'), mark = text('src/components/brand/BrandMark.vue')
  const geometry = source => [...source.matchAll(/<path[^>]*\sd="([^"]+)"/g)].map(m => m[1]).concat([...source.matchAll(/<circle[^>]*\bcx="([^"]+)"[^>]*\bcy="([^"]+)"[^>]*\br="([^"]+)"/g)].map(m => m.slice(1).join(',')))
  assert.deepEqual(geometry(svg), geometry(mark))
  assert.deepEqual(geometry(svg), ['M5 4.5v15', 'M9 8h10', 'M9 16h6.5', '18,16,2'])
  for (const part of ['stroke-width="1.8"', 'stroke-linecap="round"', 'stroke-dasharray="2.2 2.2"']) assert.ok(svg.includes(part), part)
})

test('favicon.svg 색은 라이트 ink와 canvas 둘뿐이고 신호색·이전 판 녹색이 없다', () => {
  const svg = text('public/favicon.svg')
  const colors = [...new Set((svg.match(/#[0-9A-Fa-f]{6}\b/g) ?? []).map(c => c.toUpperCase()))].sort()
  assert.deepEqual(colors, [CANVAS, INK].sort())
  assert.ok(!svg.toUpperCase().includes(SIGNAL), '신호색은 아이콘에 쓰지 않는다(DESIGN.md P2, 2026-12-19 결정)')
  assert.ok(!/2F5D46/i.test(svg), '이전 판 포레스트 녹색 제거')
  assert.ok(contrast(INK, CANVAS) >= 3, `심볼/바탕 대비 ${contrast(INK, CANVAS).toFixed(2)}`)
})

test('favicon.ico는 16·32·48 PNG이고 각각 ink 심볼로 식별된다', () => {
  const images = readIco(bytes('public/favicon.ico'))
  assert.deepEqual(images.map(i => i.size), [16, 32, 48])
  for (const { size, png } of images) checkImage(`favicon.ico ${size}px`, decodePng(png), size)
})

test('apple-touch-icon.png는 180px 불투명 이미지이고 ink 심볼로 식별된다(iOS는 투명을 검게 채운다)', () => {
  const image = decodePng(bytes('public/apple-touch-icon.png'))
  assert.ok(image.pixels.every(p => p.alpha === 255), '모든 픽셀이 불투명')
  checkImage('apple-touch-icon 180px', image, 180)
})

test('index.html은 favicon.ico·favicon.svg·apple-touch-icon을 가리킨다', () => {
  const html = text('index.html')
  for (const href of ['/favicon.ico', '/favicon.svg', '/apple-touch-icon.png']) assert.ok(html.includes(`href="${href}"`), href)
})
