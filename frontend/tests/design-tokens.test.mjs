// DESIGN.md 앞머리 토큰·CSS 매핑과 design-system CSS가 같은지, 공통 컴포넌트가 토큰만 쓰는지 검사한다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import postcss from 'postcss'

const repo = fileURLToPath(new URL('../../', import.meta.url))
const read = file => readFileSync(path.join(repo, file), 'utf8')
const design = read('DESIGN.md')
const tokensCss = read('frontend/src/design-system/tokens.css')
const componentsCss = read('frontend/src/design-system/components.css')

/**
 * DESIGN.md 앞머리 이름 → tokens.css 변수. 새 이름은 값 자체다(colors.<key> → --c-<key>, rounded.<key> → --r-<key>, spacing.<key> → --sp-<key>).
 * 색은 라이트(:root) 값이다. 다크·고대비 값은 tests/theme-modes.test.mjs가 검사한다.
 */
const COLOR_KEYS = ['canvas', 'surface', 'surface-sunken', 'surface-raised', 'line', 'line-strong', 'ink', 'ink-2', 'muted', 'plan', 'plan-fill', 'signal', 'signal-hover', 'signal-tint', 'on-ink', 'on-signal', 'success', 'warning', 'danger', 'info', 'scrim', 'cat-slate', 'cat-sage', 'cat-ochre', 'cat-rose', 'cat-violet', 'cat-teal']
export const MAP = {
  colors: Object.fromEntries(COLOR_KEYS.map(key => [key, '--c-' + key])),
  rounded: Object.fromEntries(['4', '6', '10', '16', 'full'].map(key => [key, '--r-' + key])),
  spacing: Object.fromEntries(['0', '2', '4', '8', '12', '16', '20', '24', '32', '40', '48', '64'].map(key => [key, '--sp-' + key])),
}

const section = (start, end) => {
  const from = design.indexOf(start)
  assert.ok(from >= 0, `DESIGN.md에 ${start} 절이 없다`)
  const to = end ? design.indexOf(end, from + start.length) : design.length
  return design.slice(from, to < 0 ? design.length : to)
}
const normalize = value => value.replace(/\s+/g, '').replace(/(^|[^\d])0\./g, '$1.').replace(/^"|"$/g, '').toLowerCase()

/** 앞머리 YAML에서 colors·rounded·spacing 묶음의 이름: 값을 읽는다(들여쓰기 2칸 한 줄 값만 쓴다). */
export function frontMatter(text) {
  const yaml = text.match(/^---\n([\s\S]*?)\n---/)?.[1] ?? ''
  const groups = {}
  let current = null
  for (const line of yaml.split('\n')) {
    const top = line.match(/^([\w-]+):\s*$/)
    if (top) { current = top[1]; groups[current] = {}; continue }
    const item = line.match(/^ {2}([\w-]+):\s*"?([^"\n]+?)"?\s*$/)
    if (item && current) groups[current][item[1]] = item[2]
    else if (/^\S/.test(line)) current = null
  }
  return groups
}
function designTokens() {
  const tokens = {}, groups = frontMatter(design.replace(/\r\n/g, '\n'))
  for (const [group, map] of Object.entries(MAP)) for (const [name, variable] of Object.entries(map)) {
    assert.ok(groups[group]?.[name], `DESIGN.md 앞머리에 ${group}.${name}이 없다`)
    tokens[variable] = groups[group][name]
  }
  // 2장 CSS token mapping 블록의 변수도 같은 값이어야 한다
  const block = section('### CSS token mapping', '## 3.').match(/```css([\s\S]*?)```/)[1]
  for (const [, name, value] of block.matchAll(/--([\w-]+):\s*([^;]+);/g)) tokens['--' + name] = value.trim()
  return tokens
}
/** :root에 걸리는 규칙(쉼표로 묶인 선택자 포함)의 변수. 같은 이름은 먼저 나온 값을 쓴다. */
function codeTokens(css) {
  const tokens = {}
  postcss.parse(css).walkRules(rule => { if (rule.selectors.includes(':root')) rule.walkDecls(/^--/, decl => { tokens[decl.prop] ??= decl.value }) })
  return tokens
}
function tokenErrors(expected, actual) {
  const errors = []
  for (const [name, value] of Object.entries(expected)) {
    if (!(name in actual)) errors.push(`${name} 없음`)
    else if (normalize(actual[name]) !== normalize(value)) errors.push(`${name}: DESIGN.md ${value}, 코드 ${actual[name]}`)
  }
  return errors
}

test('비교 도우미는 값 차이·누락을 찾고 앞머리 YAML을 읽는다', () => {
  assert.deepEqual(tokenErrors({ '--a': '#000', '--b': '1px' }, { '--a': '#000', '--b': '1px' }), [])
  assert.equal(tokenErrors({ '--a': '#000' }, { '--a': '#111' }).length, 1)
  assert.equal(tokenErrors({ '--a': '#000' }, {}).length, 1)
  assert.equal(normalize('"#2F5D46"'), normalize('#2f5d46'))
  assert.deepEqual(frontMatter('---\ncolors:\n  ink: "#18191A"\nrounded:\n  6: 6px\n---\n'), { colors: { ink: '#18191A' }, rounded: { 6: '6px' } })
})

test('tokens.css의 색·간격·모서리 값이 DESIGN.md 앞머리·CSS 매핑과 같다', () => {
  const expected = designTokens()
  assert.ok(Object.keys(expected).length >= 30, '파싱한 DESIGN.md 토큰 수가 너무 적다')
  assert.deepEqual(tokenErrors(expected, codeTokens(tokensCss)), [])
})

test('공유 이미지는 토큰을 읽지 못할 때 지금 라이트 값을 쓴다(IMP-064 (5))', () => {
  const fallback = Object.fromEntries([...read('frontend/src/views/share/SharePreviewView.vue').matchAll(/getPropertyValue\('(--[\w-]+)'\)\.trim\(\) \|\| '(#\w+)'/g)].map(([, name, value]) => [name, value]))
  const light = codeTokens(tokensCss)
  assert.deepEqual(tokenErrors({ '--color-accent': light['--c-ink'], '--color-on-accent': light['--c-on-ink'] }, fallback), [])
})

test('토큰은 tokens.css 한 곳에서만 정의한다', () => {
  for (const file of ['frontend/src/styles.css', 'frontend/src/interaction.css', 'frontend/src/typography.css', 'frontend/src/design-system/components.css']) {
    assert.doesNotMatch(read(file), /--(?:color|space|radius|shadow|type|font|c|sp|r|t|dur|z|hit|control|row|tabbar|rail|sidebar|topbar|content)-[\w-]+\s*:/, file)
  }
})

/** 색 코드·rgb()·1px·2px 밖의 px·정의되지 않은 토큰을 막는다. only가 있으면 그 이름 규칙의 토큰만 허용한다. */
function assertTokenOnly(css, where, only) {
  const defined = new Set(Object.keys(codeTokens(tokensCss)))
  postcss.parse(css).walkDecls(decl => {
    const at = `${where} ${decl.prop}: ${decl.value}`
    assert.doesNotMatch(decl.value, /#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i, at)
    for (const [px] of decl.value.matchAll(/\d*\.?\d+px/g)) assert.ok(['1px', '2px'].includes(px), at)
    for (const [, name] of decl.value.matchAll(/var\((--[\w-]+)/g)) {
      // --vh는 디자인 토큰이 아니라 shell/viewport.js가 실행 중에 정하는 보이는 화면 높이의 1%다(D13 dvh 대체). --tb-sheet-drag는 TbBottomSheet가 끄는 동안 정하는 거리다. 이 두 이름만 뺀다
      if (name === '--vh' || name === '--tb-sheet-drag') continue
      assert.ok(defined.has(name), `${where} 정의되지 않은 토큰 ${name}`)
      if (only) assert.match(name, only, `${where} 옛 이름 토큰 ${name}`)
    }
  })
}
test('공통 컴포넌트는 색 코드·임의 px 없이 정의된 토큰만 쓴다', () => assertTokenOnly(componentsCss, 'components.css'))

// T5a 공통 컴포넌트(design-system/components/*.vue)의 <style>도 같은 규칙이고, 옛 이름(--color-*·--space-* 등) 대신 새 토큰만 쓴다.
// 새 토큰: --c-·--sp-·--r-·--t-·--dur-·--ease-·--z- 묶음과 이름을 하나씩 적은 치수·글꼴·그림자. --control-height·--row-height·--shadow-card·--font-mono 같은 옛 별칭은 막는다.
// --row-h(목록 행 56px, DESIGN.md 5장 치수 토큰)는 T5c TbListRow가 처음 쓴다. --tabbar-h(하단 탭 높이, 같은 표)는 탭 위에 뜨는 TbToast가 쓴다.
const NEW_TOKEN = /^--(?:(?:c|sp|r|t|dur|ease|z)-[\w-]+|hit-min|control-h|control-h-dense|row-h|tabbar-h|font-sans|shadow-overlay|shadow-modal)$/
test('design-system/components/*.vue의 <style>은 색 코드·임의 px 없이 새 토큰만 쓴다', async () => {
  const { parse } = await import('@vue/compiler-sfc')
  const dir = path.join(repo, 'frontend/src/design-system/components')
  const files = readdirSync(dir).filter(f => f.endsWith('.vue'))
  assert.ok(files.length >= 5, `컴포넌트 파일이 ${files.length}개뿐이다`)
  // TbConfirmHost는 상태를 TbDialog에 넘기기만 하고 스스로 그리는 요소가 없어 <style>이 없다
  for (const file of files) {
    const styles = parse(readFileSync(path.join(dir, file), 'utf8')).descriptor.styles
    if (file === 'TbConfirmHost.vue') { assert.equal(styles.length, 0); continue }
    assert.ok(styles.length, `${file}에 <style>이 없다`)
    for (const s of styles) assertTokenOnly(s.content, file, NEW_TOKEN)
  }
})

test('DESIGN.md 4장 호환 클래스 표의 공통 클래스가 실제로 정의되어 있다', () => {
  const css = componentsCss + read('frontend/src/styles.css') + read('frontend/src/typography.css')
  const table = section('### Existing class compatibility', '### Navigation')
  const classes = [...table.matchAll(/`\.([\w-]+)`/g)].map(match => match[1])
  assert.ok(classes.length >= 12)
  for (const name of classes) assert.match(css, new RegExp(`\\.${name}\\b`), name)
})

test('토큰은 가장 먼저, 공통 컴포넌트는 가장 나중에 불러온다', () => {
  const main = read('frontend/src/main.js')
  const order = ['./design-system/tokens.css', './styles.css', './interaction.css', './typography.css', './design-system/components.css'].map(file => main.indexOf(`'${file}'`))
  assert.ok(order.every(index => index >= 0))
  assert.deepEqual([...order].sort((a, b) => a - b), order)
})

const walk = dir => readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)])
const src = path.join(repo, 'frontend/src')

// DESIGN.md 2장 상태 색. 상태 표시는 --c-success·warning·danger·info 변수로만 쓰고, 세 모드의 hex는 tokens.css에만 둔다.
test('상태 색 hex는 tokens.css에만 있다', () => {
  const hexes = new Set()
  postcss.parse(tokensCss).walkDecls(/^--c-(success|warning|danger|info)$/, decl => hexes.add(decl.value.toLowerCase()))
  assert.equal(hexes.size, 12, '세 모드 × 상태 넷')
  const found = []
  for (const file of walk(src).filter(f => /\.(vue|css|js|mjs)$/.test(f))) {
    const name = path.relative(src, file).split(path.sep).join('/')
    if (name === 'design-system/tokens.css') continue
    const text = readFileSync(file, 'utf8').toLowerCase()
    for (const hex of hexes) if (new RegExp(hex + '\\b').test(text)) found.push(`${name} ${hex}`)
  }
  assert.deepEqual(found, [])
})

// DESIGN.md 4장 Buttons·Navigation. accent 채움은 주 버튼, 현재 위치·선택 표식, 상태 점, 사용자 콘텐츠 색에만 쓴다. 넓은 장식 배경에는 쓰지 않는다.
const ACCENT_FILL_ALLOWED = new Set([
  'design-system/components.css :: .primary',
  'design-system/components.css :: nav button.active::before',
  // 대화의 주 행동(새 대화·보내기)은 앱 주 버튼과 같은 accent 채움이다(2026-11-20 리뉴얼)
  'features/chat/styles/chat.css :: .chat-primary',
  'features/chat/styles/chat.css :: .chat-status-dot.connected',
  'features/chat/styles/chat.css :: .chat-presence-dot',
  'styles.css :: .tpl-dot.mint',
  'styles.css :: .tpl-bar.mint',
  'styles.css :: .cat>strong',
  'views/share/FriendsView.vue :: template',
  // 스위치 켜짐은 accent 채움이다. 손잡이 위치가 색 외 신호다(Q-33, 2026-12-12)
  'styles.css :: .switch.on',
  'styles.css :: .toggle.on',
])
test('accent 채움은 주 버튼·현재 위치·선택 표식·상태 점·콘텐츠 색에만 쓴다', async () => {
  const { parse } = await import('@vue/compiler-sfc')
  const found = []
  for (const file of walk(src).filter(f => /\.(css|vue)$/.test(f))) {
    const name = path.relative(src, file).split(path.sep).join('/')
    const source = readFileSync(file, 'utf8')
    const styles = file.endsWith('.vue') ? parse(source).descriptor.styles.map(s => s.content) : [source]
    for (const css of styles) postcss.parse(css).walkDecls(/^(background(-color)?|fill|stroke)$/, decl => {
      if (decl.value.includes('var(--color-accent)')) found.push(`${name} :: ${decl.parent.selector}`)
    })
    const template = file.endsWith('.vue') ? parse(source).descriptor.template?.content ?? '' : ''
    if (/(background|fill|stroke)\s*[:=]\s*[^>]*?var\(--color-accent\)/.test(template)) found.push(`${name} :: template`)
  }
  assert.deepEqual(found.filter(entry => !ACCENT_FILL_ALLOWED.has(entry)), [])
})

// DESIGN_SYSTEM 15-3: 옛 accent가 ink·signal로 나뉠 때 기록 버튼만 먼저 신호색으로 옮긴다. 켜짐·꺼짐 모두 신호색 채움 + on-signal 글자다.
test('기록 버튼(.record, .record.record-on)은 --c-signal 채움 + --c-on-signal 글자다', () => {
  const styles = postcss.parse(read('frontend/src/styles.css'))
  const body = selector => { let found; styles.walkRules(selector, r => { found = r }); assert.ok(found, selector); return Object.fromEntries(found.nodes.filter(n => n.type === 'decl').map(n => [n.prop, n.value])) }
  for (const selector of ['.record', '.record.record-on']) {
    const d = body(selector)
    assert.equal(d.background, 'var(--c-signal)', selector)
    assert.equal(d.color, 'var(--c-on-signal)', selector)
    assert.doesNotMatch(JSON.stringify(d), /--color-accent/, selector)
  }
  assert.equal(body('.record:hover:not(:disabled)').background, 'var(--c-signal-hover)')
})

test('hero 카드 안 주 버튼도 주 버튼 글자색(on-accent)을 쓴다. styles.css의 .hero button(accent 글자색)이 .primary보다 우선해 글자가 배경과 같아지던 문제(같이 집중 화면)', () => {
  const components = postcss.parse(read('frontend/src/design-system/components.css'))
  let rule
  components.walkRules('.hero .primary', (r) => { rule = r })
  assert.ok(rule, '.hero .primary 규칙이 있어야 한다')
  const color = rule.nodes.find((n) => n.prop === 'color')
  assert.equal(color?.value, 'var(--color-on-accent)')
  assert.match(read('frontend/src/styles.css'), /\.hero button,\.head button,\.dday button\{[^}]*color:var\(--color-accent\)/)
})

test('보조 버튼의 hover는 aria-disabled로 막힌 버튼의 바탕·테두리를 바꾸지 않는다. :not 하나에 함께 적어 우선순위는 그대로다', () => {
  const hover = postcss.parse(componentsCss).nodes.find((node) => node.selector?.startsWith(':is(.button-secondary, button.button-secondary):hover'))
  assert.equal(hover?.selector, ":is(.button-secondary, button.button-secondary):hover:not(:disabled, [aria-disabled='true']):not([aria-busy='true'])")
})

test('공용 입력과 채팅 태그 입력의 글자는 DESIGN.md 본문 16px이고 모양이 같다(IMP-066 (5))', () => {
  const rule = (css, selector) => postcss.parse(css).nodes.find((node) => node.type === 'rule' && node.selector.replace(/\s+/g, ' ') === selector)
  const values = (node) => Object.fromEntries(node.nodes.filter((d) => d.type === 'decl').map((d) => [d.prop, d.value]))
  const shared = values(rule(componentsCss, '.input-field :is(input, select, textarea)'))
  assert.equal(shared['font-size'], 'var(--t-body-size)')
  assert.match(tokensCss, /--t-body-size:\s*1rem;/)
  const tag = values(rule(read('frontend/src/features/chat/styles/chat.css'), '.chat-tag-filter input'))
  for (const prop of ['font-size', 'min-height', 'border', 'border-radius']) assert.equal(tag[prop], shared[prop], prop)
  assert.equal(tag.padding, '0 var(--input-padding)')
})
