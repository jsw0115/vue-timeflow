// 프런트엔드 소스의 디자인 토큰·테마·아이콘·메뉴를 읽어 Figma 목업용 JSON을 만들고 플러그인 code.js에 넣는다.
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

// ---------- 1. tokens.css의 :root 기본값 ----------
function rootVars(css) {
  const block = css.match(/:root\s*\{([\s\S]*?)\n\}/)
  if (!block) throw new Error('tokens.css에서 :root 블록을 찾지 못했다')
  const vars = {}
  for (const m of block[1].matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) vars[m[1]] = m[2].trim()
  return vars
}
function darkContent(css) {
  const block = css.match(/:root\[data-theme='dark'\]\{([^}]*)\}/)
  const vars = {}
  if (block) for (const m of block[1].matchAll(/(--[\w-]+)\s*:\s*([^;]+)/g)) vars[m[1]] = m[2].trim()
  return vars
}
const px = value => {
  const v = String(value).trim()
  if (v.endsWith('rem')) return parseFloat(v) * 16
  if (v.endsWith('px')) return parseFloat(v)
  const n = Number(v)
  if (Number.isFinite(n)) return n
  throw new Error('숫자로 읽을 수 없는 토큰 값: ' + value)
}

// ---------- 2. theme.js의 THEMES·ACCENTS (vue를 불러오지 않도록 객체 리터럴만 잘라 읽는다) ----------
function objectLiteral(source, name) {
  const at = source.indexOf(`export const ${name} = {`)
  if (at < 0) throw new Error(`theme.js에서 ${name}를 찾지 못했다`)
  let i = source.indexOf('{', at), depth = 0, quote = null
  const start = i
  for (; i < source.length; i++) {
    const ch = source[i]
    if (quote) { if (ch === '\\') i++; else if (ch === quote) quote = null; continue }
    if (ch === "'" || ch === '"' || ch === '`') quote = ch
    else if (ch === '/' && source[i + 1] === '/') i = source.indexOf('\n', i)
    else if (ch === '{') depth++
    else if (ch === '}' && --depth === 0) break
  }
  // 문자열·숫자만 있는 리터럴이라 Function으로 값만 만든다(외부 입력이 아닌 저장소 소스다)
  return new Function(`return (${source.slice(start, i + 1)})`)()
}

// ---------- 3. 색 계산 보조 ----------
const hexToRgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))
const rgbToHex = rgb => '#' + rgb.map(v => Math.round(v).toString(16).padStart(2, '0')).join('')
// tokens.css의 --color-accent-soft = color-mix(in srgb, accent 10%, card)
const mix = (a, b, weightA) => rgbToHex(hexToRgb(a).map((v, i) => v * weightA + hexToRgb(b)[i] * (1 - weightA)))

// ---------- 4. 라우터 메뉴 ----------
function navGroups(source) {
  const start = source.indexOf('export const navGroups = [')
  const end = source.indexOf('export const adminGroups', start)
  const block = source.slice(start, end)
  const groups = []
  for (const line of block.split('\n')) {
    const label = line.match(/^\s*label:\s*'([^']+)'/)
    if (label) { groups.push({ label: label[1], items: [] }); continue }
    const item = line.match(/\{\s*path:\s*'([^']+)',\s*name:\s*'([^']+)'.*?title:\s*'([^']*)'/)
    if (item && groups.length) groups.at(-1).items.push({ path: item[1], name: item[2], title: item[3] })
  }
  if (!groups.length) throw new Error('router/index.js에서 navGroups를 읽지 못했다')
  return groups
}
function settingsGroups(source) {
  const groups = []
  for (const line of source.split('\n')) {
    const label = line.match(/^\s*label:\s*'([^']+)',\s*$/)
    if (label) { groups.push({ label: label[1], items: [] }); continue }
    // icon은 선 아이콘(SETTINGS_ICONS)이 없을 때 AppIcon이 대신 그리는 글자 아이콘이다
    const item = line.match(/\{\s*id:\s*'([^']+)',\s*label:\s*'([^']+)',\s*icon:\s*'([^']*)'.*?desc:\s*'([^']*)'/)
    if (item && groups.length) groups.at(-1).items.push({ id: item[1], label: item[2], fallbackIcon: item[3], desc: item[4] })
  }
  return groups
}

// ---------- 5. DESIGN.md 앞머리 YAML의 typography ----------
function designTypography(md) {
  const front = md.split('\n---')[0]
  const section = front.slice(front.indexOf('\ntypography:'), front.indexOf('\nrounded:'))
  const out = {}
  let current = null
  for (const line of section.split('\n')) {
    const role = line.match(/^ {2}([\w-]+):\s*$/)
    if (role) { current = out[role[1]] = {}; continue }
    const prop = line.match(/^ {4}(\w+):\s*"?([^"]+)"?\s*$/)
    if (prop && current) current[prop[1]] = prop[2]
  }
  return Object.fromEntries(Object.entries(out).map(([name, t]) => [name, {
    family: t.fontFamily.split(',')[0].trim(),
    fallbacks: t.fontFamily.split(',').slice(1).map(s => s.trim()),
    size: px(t.fontSize),
    weight: Number(t.fontWeight),
    lineHeight: Number(t.lineHeight),
    letterSpacing: px(t.letterSpacing),
  }]))
}

// ---------- 6. 브랜드 심볼 ----------
function brandSvg(vue) {
  const svg = vue.match(/<svg[\s\S]*?<\/svg>/)[0]
  const shapes = [...svg.matchAll(/<(path|circle)\b([^>]*?)\/>/g)].map(m => `<${m[1]}${m[2].replace(/\s+$/, '')}/>`)
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24">${shapes.join('')}</svg>`
}

async function build() {
  const tokensCss = read(join(SRC, 'design-system', 'tokens.css'))
  const themeSource = read(join(SRC, 'store', 'theme.js'))
  const { themeTokens } = await import(pathToFileURL(join(SRC, 'utils', 'colorTheme.mjs')).href)
  const { ICONS, NAV_ICONS, SETTINGS_ICONS } = await import(pathToFileURL(join(SRC, 'components', 'icons', 'iconPaths.mjs')).href)
  const { MENU_STATUS, MENU_STATUS_LABEL } = await import(pathToFileURL(join(SRC, 'features', 'start', 'personas.mjs')).href)
  const vars = rootVars(tokensCss)
  const dark = darkContent(tokensCss)
  const THEMES = objectLiteral(themeSource, 'THEMES')
  const ACCENTS = objectLiteral(themeSource, 'ACCENTS')

  // 표면 × 색상 분위기 조합마다 앱과 같은 함수(themeTokens)로 최종 색을 계산한다
  const colorNames = ['canvas', 'surface', 'card', 'foreground', 'body', 'muted', 'hairline', 'control-border',
    'accent', 'accent-hover', 'on-accent', 'data', 'on-data', 'status-success', 'status-warning', 'status-danger', 'status-info']
  const contentNames = ['sage', 'slate', 'steel', 'ochre', 'rose']
  const themes = {}
  for (const [accentKey, preset] of Object.entries(ACCENTS)) {
    themes[accentKey] = {}
    for (const [surfaceKey, surface] of Object.entries(THEMES)) {
      const { tokens, adjusted } = themeTokens(surface.tokens, { accent: preset.value, data: preset.data, hover: preset.hover })
      const color = Object.fromEntries(colorNames.map(name => [name, tokens['--color-' + name].toLowerCase()]))
      color['accent-soft'] = mix(color.accent, color.card, 0.1)
      color.divider = color.hairline
      color['text-disabled'] = color.muted
      for (const name of contentNames) {
        const key = '--color-content-' + name
        color['content-' + name] = (surfaceKey === 'dark' && dark[key] ? dark[key] : vars[key]).toLowerCase()
      }
      themes[accentKey][surfaceKey] = { adjusted, color }
    }
  }

  const spacingMap = { xxs: '--space-xs', xs: '--space-sm', sm: '--space-lg', md: '--space-xl', lg: '--space-xxl', xl: '--space-block', xxl: '--space-gutter', section: '--space-section' }
  const radiusMap = { xs: '--radius-xs', sm: '--radius-sm', md: '--radius-md', lg: '--radius-lg', xl: '--radius-xl', full: '--radius-full' }
  const sizeVars = ['--control-height', '--input-height', '--icon-button-size', '--tab-height', '--row-height', '--nav-item-height', '--sidebar-width', '--content-max', '--page-padding-x', '--page-padding-y']
  const dims = (map) => Object.fromEntries(Object.entries(map).map(([name, cssVar]) => [name, { value: px(vars[cssVar]), cssVar }]))

  const shadow = {}
  for (const name of ['popover', 'overlay']) {
    const m = vars['--shadow-' + name].match(/^(\d+)(?:px)? (\d+)px (\d+)px rgba\((\d+), (\d+), (\d+), ([\d.]+)\)$/)
    if (!m) throw new Error('그림자 토큰 형식을 읽지 못했다: ' + name)
    shadow[name] = { x: +m[1], y: +m[2], blur: +m[3], color: rgbToHex([+m[4], +m[5], +m[6]]), alpha: +m[7], cssVar: '--shadow-' + name, darkSurface: 'none' }
  }

  const sources = [
    join(SRC, 'design-system', 'tokens.css'), join(SRC, 'store', 'theme.js'), join(SRC, 'utils', 'colorTheme.mjs'),
    join(SRC, 'components', 'icons', 'iconPaths.mjs'), join(SRC, 'components', 'brand', 'BrandMark.vue'),
    join(SRC, 'router', 'index.js'), join(SRC, 'router', 'settingsSections.js'), join(SRC, 'features', 'start', 'personas.mjs'), join(ROOT, 'DESIGN.md'),
  ].map(rel)

  return {
    $description: 'Timebar Diary Figma 목업용 토큰. generate-figma-data.mjs가 frontend 소스에서 만든다. 직접 고치지 말고 소스를 고친 뒤 다시 생성한다.',
    meta: { generator: rel(fileURLToPath(import.meta.url)), sources, defaultSurface: 'light', defaultAccent: 'forest' },
    surfaces: Object.fromEntries(Object.entries(THEMES).map(([k, t]) => [k, { label: t.label, desc: t.desc }])),
    accents: Object.fromEntries(Object.entries(ACCENTS).map(([k, a]) => [k, { label: a.label, desc: a.desc, seed: a.value }])),
    themes,
    spacing: dims(spacingMap),
    radius: dims(radiusMap),
    size: Object.fromEntries(sizeVars.map(cssVar => [cssVar.slice(2), { value: px(vars[cssVar]), cssVar }])),
    shadow,
    typography: designTypography(read(join(ROOT, 'DESIGN.md'))),
    icons: ICONS,
    navIcons: NAV_ICONS,
    settingsIcons: SETTINGS_ICONS,
    brandSvg: brandSvg(read(join(SRC, 'components', 'brand', 'BrandMark.vue'))),
    nav: navGroups(read(join(SRC, 'router', 'index.js'))),
    settingsNav: settingsGroups(read(join(SRC, 'router', 'settingsSections.js'))),
    // 사이드바 메뉴 옆 상태 표시(준비 중·연결 전). 경로 → 표시 글자
    menuStatus: Object.fromEntries(Object.entries(MENU_STATUS).map(([path, kind]) => [path, MENU_STATUS_LABEL[kind]])),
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
  const combos = Object.values(tokens.themes).flatMap(t => Object.values(t))
  console.log(`생성: ${rel(OUT_TOKENS)} (색 조합 ${combos.length}개, 아이콘 ${Object.keys(tokens.icons).length}개, 메뉴 묶음 ${tokens.nav.length}개)`)
  console.log(`갱신: ${rel(PLUGIN)}`)
}
