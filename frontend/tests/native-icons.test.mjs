// 네이티브(iOS·Android·Electron) 앱 아이콘·스플래시가 BrandMark.vue 기하의 잉크 심볼이고 신호색·이전 템플릿 색 없이 ink/canvas 두 색만 쓰며, 크기·대비·식별·Android 안전 영역을 지키는지 검사한다(DESIGN.md 7장).
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { contrast } from '../src/utils/colorTheme.mjs'
import { boxDownscale, decodePng } from './helpers/png.mjs'

const frontend = fileURLToPath(new URL('../', import.meta.url))
const file = rel => path.join(frontend, rel)
const text = rel => readFileSync(file(rel), 'utf8')
const tokens = text('src/design-system/tokens.css')
const token = name => tokens.match(new RegExp(`--c-${name}:\\s*(#[0-9A-Fa-f]{6})`))[1].toUpperCase()   // 첫 값이 라이트 블록
const INK = token('ink'), CANVAS = token('canvas')
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))
const hex = (r, g, b) => '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase()
const INK_RGB = rgb(INK), CANVAS_RGB = rgb(CANVAS)

const RES = 'android/app/src/main/res', XC = 'ios/App/App/Assets.xcassets'
const SYMBOL_W = 15.9, SYMBOL_H = 16.8     // 심볼 가로·세로(BrandMark 24 격자 단위, 선 굵기 포함)
/** [경로, 가로, 세로, 심볼 가로 픽셀]. 심볼 가로 픽셀은 만든 방식의 기대값이다. */
const IMAGES = [
  [`${XC}/AppIcon.appiconset/AppIcon-512@2x.png`, 1024, 1024, SYMBOL_W / 24 * 1024],
  ...['splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png'].map(n => [`${XC}/Splash.imageset/${n}`, 2732, 2732, 340]),
  ...Object.entries({ mdpi: [48, 108], hdpi: [72, 162], xhdpi: [96, 216], xxhdpi: [144, 324], xxxhdpi: [192, 432] }).flatMap(([d, [launcher, fg]]) => [
    [`${RES}/mipmap-${d}/ic_launcher.png`, launcher, launcher, SYMBOL_W / 24 * launcher],
    [`${RES}/mipmap-${d}/ic_launcher_round.png`, launcher, launcher, SYMBOL_W / 30 * launcher],
    [`${RES}/mipmap-${d}/ic_launcher_foreground.png`, fg, fg, 45 / 108 * fg]]),
  ...Object.entries({ 'drawable-port-mdpi': [320, 480], 'drawable-port-hdpi': [480, 800], 'drawable-port-xhdpi': [720, 1280], 'drawable-port-xxhdpi': [960, 1600], 'drawable-port-xxxhdpi': [1280, 1920],
    'drawable-land-mdpi': [480, 320], 'drawable-land-hdpi': [800, 480], 'drawable-land-xhdpi': [1280, 720], 'drawable-land-xxhdpi': [1600, 960], 'drawable-land-xxxhdpi': [1920, 1280], drawable: [480, 320] })
    .map(([dir, [w, h]]) => [`${RES}/${dir}/splash.png`, w, h, Math.min(w, h) * 0.28]),
  ['build/icon.png', 1024, 1024, SYMBOL_W / 24 * 1024],
]
/** 이미지를 읽는다. 없으면 실패한다. 큰 이미지는 메모리를 아끼려고 캐시하지 않는다. */
const cache = new Map()
function image(rel) {
  if (cache.has(rel)) return cache.get(rel)
  assert.ok(existsSync(file(rel)), `${rel} 파일이 없다`)
  const img = decodePng(readFileSync(file(rel)))
  if (img.width * img.height <= 2_000_000) cache.set(rel, img)
  return img
}
/** 색마다 한 번만 계산한다(한 이미지에 안티앨리어싱 색은 수백 가지뿐이다). */
const memo = fn => { const m = new Map(); return (r, g, b) => { const k = (r << 16) | (g << 8) | b; let v = m.get(k); if (v === undefined) m.set(k, v = fn(r, g, b)); return v } }
/** RGB가 ink–canvas 두 색을 잇는 선분에서 떨어진 거리. 안티앨리어싱 색은 선분 위에 있고, 파란·청록·주황 같은 다른 색조는 멀다. */
const offSegment = memo((r, g, b) => {
  const d = INK_RGB.map((v, i) => CANVAS_RGB[i] - v), len2 = d.reduce((s, v) => s + v * v, 0), c = [r, g, b]
  const t = Math.max(0, Math.min(1, c.reduce((s, v, i) => s + (v - INK_RGB[i]) * d[i], 0) / len2))
  return Math.hypot(...c.map((v, i) => v - (INK_RGB[i] + d[i] * t)))
})
const contrastToCanvas = memo((r, g, b) => contrast(hex(r, g, b), CANVAS))
/** 모든 픽셀을 돌며 fn(r, g, b, a, x, y)를 부른다. */
function scan(img, fn) { const { rgba, width } = img; for (let i = 0, n = rgba.length / 4; i < n; i++) fn(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2], rgba[i * 4 + 3], i % width, (i / width) | 0) }
/** 잉크로 읽히는 불투명 픽셀(알파 200 이상, canvas와 3:1 이상)의 경계 상자와 개수. */
function inkBox(img) {
  const box = { x0: img.width, x1: -1, y0: img.height, y1: -1, count: 0 }
  scan(img, (r, g, b, a, x, y) => { if (a >= 200 && contrastToCanvas(r, g, b) >= 3) { box.count++; box.x0 = Math.min(box.x0, x); box.x1 = Math.max(box.x1, x); box.y0 = Math.min(box.y0, y); box.y1 = Math.max(box.y1, y) } })
  return box
}

test('대상 31개가 모두 있고 크기가 기대와 같다', () => {
  assert.equal(IMAGES.length, 31)
  for (const [rel, w, h] of IMAGES) { const img = image(rel); assert.equal(img.width, w, `${rel} 가로`); assert.equal(img.height, h, `${rel} 세로`) }
})

test('그려진 색은 ink–canvas 선분 위뿐이다(신호색·이전 템플릿의 파란 마크·청록이 없다)', () => {
  for (const [rel] of IMAGES) {
    let stray = 0, example = ''
    scan(image(rel), (r, g, b, a) => { if (a > 0 && offSegment(r, g, b) > 8) { stray++; example ||= hex(r, g, b) } })
    assert.equal(stray, 0, `${rel}: ink·canvas 밖 색조 픽셀 ${stray}개(예: ${example})`)
  }
})

test('가장 어두운 불투명 픽셀이 canvas와 3:1 이상이고 전면 사각 이미지의 모서리는 canvas다', () => {
  for (const [rel] of IMAGES) {
    let darkest = null, sum = 1e9
    scan(image(rel), (r, g, b, a) => { if (a === 255 && r + g + b < sum) { sum = r + g + b; darkest = [r, g, b] } })
    assert.ok(darkest, `${rel}: 불투명 픽셀이 있어야 한다`)
    assert.ok(contrastToCanvas(...darkest) >= 3, `${rel}: 가장 어두운 ${hex(...darkest)}이 canvas와 3:1 미만`)
  }
  // 전면 사각 이미지(iOS 아이콘·스플래시)의 두 모서리는 canvas 색 그대로다
  for (const rel of [`${XC}/AppIcon.appiconset/AppIcon-512@2x.png`, `${XC}/Splash.imageset/splash-2732x2732.png`, `${RES}/drawable/splash.png`]) {
    const { rgba } = image(rel), last = rgba.length - 4
    assert.equal(hex(rgba[0], rgba[1], rgba[2]), CANVAS, `${rel}: 모서리 색`)
    assert.equal(hex(rgba[last], rgba[last + 1], rgba[last + 2]), CANVAS, `${rel}: 반대 모서리 색`)
  }
})

test('심볼은 기대한 크기로 가운데에 있다(가로 ±6%+2px, 중심 ±2%)', () => {
  for (const [rel, w, h, symbolPx] of IMAGES) {
    const { x0, x1, y0, y1, count } = inkBox(image(rel))
    assert.ok(count > 0, `${rel}: 잉크 픽셀이 없다`)
    const width = x1 - x0 + 1, tolerance = symbolPx * 0.06 + 2
    assert.ok(Math.abs(width - symbolPx) <= tolerance, `${rel}: 심볼 가로 ${width}px, 기대 ${symbolPx.toFixed(1)}px`)
    assert.ok(Math.abs((x0 + x1 + 1) / 2 - w / 2) <= w * 0.02 + 1, `${rel}: 가로 중심 ${(x0 + x1 + 1) / 2}, 기대 ${w / 2}`)
    assert.ok(Math.abs((y0 + y1 + 1) / 2 - h / 2) <= h * 0.02 + 1, `${rel}: 세로 중심 ${(y0 + y1 + 1) / 2}, 기대 ${h / 2}`)
    assert.ok(Math.abs((y1 - y0 + 1) - symbolPx * SYMBOL_H / SYMBOL_W) <= tolerance, `${rel}: 심볼 세로 비율`)
  }
})

test('16·48px에서도 심볼이 식별된다(잉크로 읽히는 픽셀이 4% 이상)', () => {
  // 16px는 1024px 앱 아이콘을 상자 평균으로 줄여(64배) 본다. 48px는 실제 mdpi 런처 파일이다(1024는 48의 정수배가 아니다)
  const { count } = inkBox(boxDownscale(image(`${XC}/AppIcon.appiconset/AppIcon-512@2x.png`), 16))
  assert.ok(count >= 16 * 16 * 0.04, `16px: 잉크로 읽히는 픽셀 ${count}개 < ${Math.round(16 * 16 * 0.04)}개`)
  assert.ok(inkBox(image(`${RES}/mipmap-mdpi/ic_launcher.png`)).count >= 48 * 48 * 0.04, '실제 48px 런처 아이콘에서 잉크로 읽히는 픽셀이 부족하다')
})

test('Android 적응형 전경은 심볼이 모두 66dp 안전 원 안에 있다', () => {
  for (const [d, fg] of Object.entries({ mdpi: 108, hdpi: 162, xhdpi: 216, xxhdpi: 324, xxxhdpi: 432 })) {
    const rel = `${RES}/mipmap-${d}/ic_launcher_foreground.png`, radius = 33 * fg / 108 + 1.5, c = fg / 2
    let outside = 0, transparent = 0
    scan(image(rel), (r, g, b, a, x, y) => { if (a === 0) transparent++; if (a > 16 && Math.hypot(x + 0.5 - c, y + 0.5 - c) > radius) outside++ })
    assert.equal(outside, 0, `${rel}: 안전 원 밖 픽셀 ${outside}개`)
    assert.ok(transparent > 0, `${rel}: 투명 배경이어야 한다(배경은 ic_launcher_background)`)
  }
})

test('Android 적응형 아이콘은 배경 canvas·전경·monochrome(테마 아이콘)을 모두 가리킨다', () => {
  for (const name of ['ic_launcher', 'ic_launcher_round']) {
    const xml = text(`${RES}/mipmap-anydpi-v26/${name}.xml`)
    assert.match(xml, /<background android:drawable="@color\/ic_launcher_background"\/>/)
    assert.match(xml, /<foreground android:drawable="@mipmap\/ic_launcher_foreground"\/>/)
    assert.match(xml, /<monochrome android:drawable="@mipmap\/ic_launcher_foreground"\/>/, `${name}: 테마 아이콘 레이어`)
  }
  assert.equal(text(`${RES}/values/ic_launcher_background.xml`).match(/name="ic_launcher_background">(#[0-9A-Fa-f]{6})</)[1].toUpperCase(), CANVAS)
})

test('쓰지 않던 기본 템플릿(청록 격자 배경·로봇 전경)이 남아 있지 않다', () => {
  for (const rel of [`${RES}/drawable/ic_launcher_background.xml`, `${RES}/drawable-v24/ic_launcher_foreground.xml`]) assert.equal(existsSync(file(rel)), false, `${rel}를 지운다`)
  const walk = dir => readdirSync(dir).flatMap(n => { const p = path.join(dir, n); return statSync(p).isDirectory() ? walk(p) : p.endsWith('.xml') ? [p] : [] })
  for (const p of walk(file(RES))) assert.doesNotMatch(readFileSync(p, 'utf8'), /26A69A/i, `${path.relative(frontend, p)}에 이전 청록이 남아 있다`)
})

test('iOS 앱 아이콘은 알파 없이 불투명하고, Electron 아이콘은 기본 경로(build/)에 있다', () => {
  let translucent = 0
  scan(image(`${XC}/AppIcon.appiconset/AppIcon-512@2x.png`), (r, g, b, a) => { if (a !== 255) translucent++ })
  assert.equal(translucent, 0, 'App Store 아이콘은 투명 픽셀이 없어야 한다')
  assert.ok(!/buildResources/.test(text('electron-builder.yml')), 'electron-builder 기본 buildResources(build/)를 쓴다')
  assert.ok(existsSync(file('build/icon.png')))
})
