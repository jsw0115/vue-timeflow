// 프런트엔드 소스의 디자인 토큰·모드·아이콘·메뉴를 읽어 Figma 목업용 JSON을 만들고 플러그인 code.js에 넣는다.
// 실행: node docs/design/figma/generate-figma-data.mjs          (JSON 생성 + code.js 데이터 갱신)
//       node docs/design/figma/generate-figma-data.mjs --check  (소스와 어긋났으면 종료 코드 1)
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = join(HERE, '..', '..', '..')
const SRC = join(ROOT, 'frontend', 'src')
const OUT_TOKENS = join(HERE, 'timebar-tokens.json')
const SCREENS = join(HERE, 'timebar-screens.json')
const PLUGIN = join(HERE, 'plugin', 'code.js')
const START = '/* @generated-data:start — generate-figma-data.mjs가 덮어쓴다. 직접 고치지 않는다. */'
const END = '/* @generated-data:end */'

const read = path => readFileSync(path, 'utf8')
const rel = path => relative(ROOT, path).split('\\').join('/')

// 소스 모양이 바뀌면 빈 값을 내지 않고 무엇을 못 찾았는지 말하며 멈춘다
function must(value, message) {
  if (!value) throw new Error(message)
  return value
}
// `시작` 줄부터 닫는 `]`까지의 배열 리터럴 본문
function arrayBlock(source, start, file) {
  const a = source.indexOf(start)
  const b = source.indexOf('\n]', a)
  must(a >= 0 && b > a, `${file}에서 \`${start}\` 배열을 찾지 못했다`)
  return source.slice(a, b)
}

// ---------- 1. tokens.css의 :root와 모드 블록(data-theme) ----------
function cssBlocks(css) {
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@media[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '')
  return [...plain.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => ({
    selectors: m[1].split(',').map(s => s.trim().replace(/"/g, "'")),
    vars: Object.fromEntries([...m[2].matchAll(/(--[\w-]+)\s*:\s*([^;]+)/g)].map(d => [d[1], d[2].trim()])),
  }))
}
// 주어진 선택자가 하나라도 있는 블록을 적힌 순서대로 겹친다(뒤 값이 이긴다)
const cascade = (blocks, ...selectors) => Object.assign({}, ...blocks.filter(b => b.selectors.some(s => selectors.includes(s))).map(b => b.vars))

function modeColors(blocks, mode) {
  const own = `[data-theme='${mode}']`
  must(blocks.some(b => b.selectors.includes(own)), `tokens.css에서 ${own} 블록을 찾지 못했다`)
  // :root를 겹치지 않는다. 모드 블록에서 빠진 색이 라이트 값으로 조용히 채워지지 않게 한다
  const vars = cascade(blocks, '[data-theme]', own)
  const resolve = value => value.replace(/var\((--[\w-]+)\)/g, (_, name) => resolve(must(vars[name], `tokens.css에 ${name}가 없다`)))
  // scrim은 투명도가 있는 rgba라 색 변수로 옮기지 않는다
  const names = Object.keys(vars).filter(name => name.startsWith('--c-') && name !== '--c-scrim')
  must(names.includes('--c-canvas') && names.includes('--c-ink'), `tokens.css ${own}에서 --c-* 색을 찾지 못했다`)
  return Object.fromEntries(names.map(name => {
    const value = resolve(vars[name])
    must(/^#[0-9a-fA-F]{6}$/.test(value), `${mode} ${name} 값이 #rrggbb가 아니다: ${value}`)
    return [name.slice(4), value.toLowerCase()]
  }))
}

const px = value => {
  const v = String(value).trim()
  const n = v.endsWith('rem') ? parseFloat(v) * 16 : v.endsWith('px') ? parseFloat(v) : Number(v)
  must(Number.isFinite(n), '숫자로 읽을 수 없는 토큰 값: ' + value)
  return n
}
const rgbToHex = rgb => '#' + rgb.map(v => Math.round(v).toString(16).padStart(2, '0')).join('')

// ---------- 2. 모드 이름·설명(환경설정 > 화면 테마) ----------
function modeInfo(vue, ids) {
  const block = arrayBlock(vue, 'const MODES = [', 'SettingsThemeView.vue')
  const found = Object.fromEntries([...block.matchAll(/\{\s*id:\s*'([^']+)',\s*label:\s*'([^']+)',\s*desc:\s*'([^']+)'/g)].map(m => [m[1], { label: m[2], desc: m[3] }]))
  must(Object.keys(found).join() === ids.join(), `SettingsThemeView.vue의 MODES(${Object.keys(found).join()})가 THEME_MODES(${ids.join()})와 다르다`)
  return found
}

// ---------- 3. 라우터 메뉴 ----------
function navGroups(source) {
  const groups = []
  for (const line of arrayBlock(source, 'export const navGroups = [', 'router/index.js').split('\n')) {
    const label = line.match(/^\s*label:\s*'([^']+)'/)
    if (label) { groups.push({ label: label[1], items: [] }); continue }
    if (!/\{\s*path:/.test(line)) continue
    const item = line.match(/\{\s*path:\s*'([^']+)',\s*name:\s*'([^']+)'.*?title:\s*'([^']*)'/)
    must(item && groups.length, 'router/index.js navGroups의 메뉴 줄을 읽지 못했다: ' + line.trim())
    groups.at(-1).items.push({ path: item[1], name: item[2], title: item[3] })
  }
  must(groups.length, 'router/index.js에서 navGroups를 읽지 못했다')
  return groups
}
function settingsGroups(source) {
  const groups = []
  for (const line of arrayBlock(source, 'export const SETTINGS_GROUPS = [', 'settingsSections.js').split('\n')) {
    const label = line.match(/^\s*label:\s*'([^']+)',\s*$/)
    if (label) { groups.push({ label: label[1], items: [] }); continue }
    if (!/\{\s*id:/.test(line)) continue
    const item = line.match(/\{\s*id:\s*'([^']+)',\s*label:\s*'([^']+)',(\s*hidden:\s*true,)?\s*icon:\s*'[^']*',\s*desc:\s*'([^']*)'/)
    must(item && groups.length, 'settingsSections.js의 구역 줄을 읽지 못했다: ' + line.trim())
    // 숨긴 구역(hidden, D10)은 앱 메뉴처럼 뺀다
    if (!item[3]) groups.at(-1).items.push({ id: item[1], label: item[2], desc: item[4] })
  }
  const visible = groups.filter(g => g.items.length)
  must(visible.length, 'settingsSections.js에서 SETTINGS_GROUPS를 읽지 못했다')
  return visible
}

// ---------- 4. DESIGN.md 앞머리 YAML의 typography ----------
function designTypography(md) {
  const front = md.split('\n---')[0]
  const a = front.indexOf('\ntypography:'), b = front.indexOf('\nrounded:')
  must(a >= 0 && b > a, 'DESIGN.md 앞머리에서 typography를 찾지 못했다')
  const out = {}
  let current = null
  for (const line of front.slice(a, b).split('\n')) {
    const role = line.match(/^ {2}([\w-]+):\s*$/)
    if (role) { current = out[role[1]] = {}; continue }
    const prop = line.match(/^ {4}(\w+):\s*"?([^"]+)"?\s*$/)
    if (prop && current) current[prop[1]] = prop[2]
  }
  must(Object.keys(out).length, 'DESIGN.md typography에 역할이 없다')
  return Object.fromEntries(Object.entries(out).map(([name, t]) => {
    const size = px(t.fontSize)
    const em = String(t.letterSpacing).match(/^(-?[\d.]+)em$/)
    return [name, {
      family: must(t.fontFamily, `DESIGN.md typography.${name}에 fontFamily가 없다`).split(',')[0].trim(),
      fallbacks: t.fontFamily.split(',').slice(1).map(s => s.trim()),
      size,
      weight: px(t.fontWeight),
      // 행간은 px로 적혀 있고 플러그인은 비율을 쓴다. 자간 em은 px로 바꾼다
      lineHeight: Math.round(px(t.lineHeight) / (String(t.lineHeight).endsWith('px') ? size : 1) * 10000) / 10000,
      letterSpacing: em ? Math.round(em[1] * size * 1000) / 1000 : px(t.letterSpacing),
    }]
  }))
}

// ---------- 5. 브랜드 심볼 ----------
function brandSvg(vue) {
  const svg = must(vue.match(/<svg[\s\S]*?<\/svg>/), 'BrandMark.vue에서 <svg>를 찾지 못했다')[0]
  const shapes = [...svg.matchAll(/<(path|circle)\b([^>]*?)\/>/g)].map(m => `<${m[1]}${m[2].replace(/\s+$/, '')}/>`)
  must(shapes.length, 'BrandMark.vue에서 도형을 찾지 못했다')
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24">${shapes.join('')}</svg>`
}

async function build() {
  const tokensCss = join(SRC, 'design-system', 'tokens.css')
  const themeAccount = join(SRC, 'features', 'settings', 'themeAccount.mjs')
  const themeView = join(SRC, 'views', 'settings', 'SettingsThemeView.vue')
  const iconPaths = join(SRC, 'components', 'icons', 'iconPaths.mjs')
  const brandMark = join(SRC, 'components', 'brand', 'BrandMark.vue')
  const router = join(SRC, 'router', 'index.js')
  const settings = join(SRC, 'router', 'settingsSections.js')
  const personas = join(SRC, 'features', 'start', 'personas.mjs')
  const destinations = join(SRC, 'shell', 'destinations.mjs')
  const design = join(ROOT, 'DESIGN.md')

  // 없어진 export는 여기서 이름을 말하며 실패한다
  const load = async (path, ...names) => {
    const module = await import(pathToFileURL(path).href)
    for (const name of names) must(module[name], `${rel(path)}에서 ${name}를 찾지 못했다`)
    return module
  }
  const { THEME_MODES } = await load(themeAccount, 'THEME_MODES')
  const { ICONS, NAV_ICONS } = await load(iconPaths, 'ICONS', 'NAV_ICONS')
  const { visibleMenuGroups } = await load(personas, 'visibleMenuGroups')
  const { DESTINATIONS } = await load(destinations, 'DESTINATIONS')

  const blocks = cssBlocks(read(tokensCss))
  const base = cascade(blocks, ':root')
  const info = modeInfo(read(themeView), [...THEME_MODES])
  const modes = Object.fromEntries(THEME_MODES.map(id => [id, { ...info[id], color: modeColors(blocks, id) }]))
  const colorNames = Object.keys(modes[THEME_MODES[0]].color)
  for (const id of THEME_MODES) {
    const names = Object.keys(modes[id].color)
    const differ = [...colorNames.filter(n => !names.includes(n)), ...names.filter(n => !colorNames.includes(n))]
    must(!differ.length, `${id} 모드와 ${THEME_MODES[0]} 모드의 색 이름이 다르다: ${differ.join(', ')}`)
  }

  const dims = (pattern, label) => {
    const entries = Object.keys(base).flatMap(cssVar => {
      const m = cssVar.match(pattern)
      return m ? [[m[1], { value: px(base[cssVar]), cssVar }]] : []
    })
    must(entries.length, `tokens.css :root에서 ${label} 토큰을 찾지 못했다`)
    return Object.fromEntries(entries)
  }
  const size = Object.fromEntries(['hit-min', 'control-h', 'control-h-dense', 'row-h', 'tabbar-h', 'rail-w', 'sidebar-w', 'topbar-h', 'content-max'].map(name => {
    const raw = must(base['--' + name], `tokens.css :root에 --${name}가 없다`)
    const alias = raw.match(/^var\((--[\w-]+)\)$/)
    return [name, { value: px(alias ? base[alias[1]] : raw), cssVar: '--' + name }]
  }))

  const shadow = {}
  for (const name of ['overlay', 'modal']) {
    const m = String(base['--shadow-' + name]).match(/^(\d+)(?:px)? (\d+)px (\d+)px rgba\((\d+), (\d+), (\d+), ([\d.]+)\)$/)
    must(m, '그림자 토큰 형식을 읽지 못했다: --shadow-' + name)
    shadow[name] = { x: +m[1], y: +m[2], blur: +m[3], color: rgbToHex([+m[4], +m[5], +m[6]]), alpha: +m[7], cssVar: '--shadow-' + name, darkSurface: 'none' }
  }

  return {
    $description: 'Timebar Diary Figma 목업용 토큰. generate-figma-data.mjs가 frontend 소스에서 만든다. 직접 고치지 말고 소스를 고친 뒤 다시 생성한다.',
    meta: { generator: rel(fileURLToPath(import.meta.url)), sources: [tokensCss, themeAccount, themeView, iconPaths, brandMark, router, settings, personas, destinations, design].map(rel), defaultMode: THEME_MODES[0] },
    modes,
    spacing: dims(/^--sp-(\d+)$/, '간격(--sp-*)'),
    radius: dims(/^--r-(\d+|full)$/, '모서리(--r-*)'),
    size,
    shadow,
    typography: designTypography(read(design)),
    icons: ICONS,
    navIcons: NAV_ICONS,
    brandSvg: brandSvg(read(brandMark)),
    destinations: DESTINATIONS.map(({ label, path, icon }) => ({ label, path, icon })),
    // 앱의 '모든 메뉴'처럼 숨긴 화면(MENU_STATUS)을 뺀다
    nav: visibleMenuGroups(navGroups(read(router))),
    settingsNav: settingsGroups(read(settings)),
  }
}

function inject(code, tokens, screens) {
  const a = code.indexOf(START), b = code.indexOf(END)
  if (a < 0 || b < a) throw new Error('plugin/code.js에서 생성 데이터 표시(@generated-data)를 찾지 못했다')
  const data = `${START}\nconst TOKENS = ${JSON.stringify(tokens)};\nconst SCREENS = ${JSON.stringify(screens)};\n`
  return code.slice(0, a) + data + code.slice(b)
}

const tokens = await build()
const tokensText = JSON.stringify(tokens, null, 2) + '\n'
const screens = JSON.parse(read(SCREENS))
const code = read(PLUGIN)
const nextCode = inject(code, tokens, screens)

if (process.argv.includes('--check')) {
  const stale = []
  let current = ''
  try { current = read(OUT_TOKENS) } catch { /* 아직 생성하지 않았다 */ }
  if (current !== tokensText) stale.push(rel(OUT_TOKENS))
  if (code !== nextCode) stale.push(rel(PLUGIN))
  if (stale.length) {
    console.error('소스와 어긋난 파일: ' + stale.join(', ') + '\n다시 생성: node docs/design/figma/generate-figma-data.mjs')
    process.exit(1)
  }
  console.log('Figma 목업 데이터가 소스와 일치한다.')
} else {
  writeFileSync(OUT_TOKENS, tokensText)
  writeFileSync(PLUGIN, nextCode)
  const menus = tokens.nav.reduce((sum, g) => sum + g.items.length, 0)
  console.log(`생성: ${rel(OUT_TOKENS)} (색 모드 ${Object.keys(tokens.modes).length}개, 색 ${Object.keys(tokens.modes.light.color).length}개, 아이콘 ${Object.keys(tokens.icons).length}개, 메뉴 묶음 ${tokens.nav.length}개·항목 ${menus}개)`)
  console.log(`갱신: ${rel(PLUGIN)}`)
}
