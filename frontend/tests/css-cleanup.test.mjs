// 전역 CSS 정리(T9): 중복 선언, 옛 버튼 클래스와 TbButton 변형 공유, 미디어 쿼리 폭, --font-mono 제거를 검사한다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import postcss from 'postcss'

const src = fileURLToPath(new URL('../src/', import.meta.url))
const read = file => readFileSync(path.join(src, file), 'utf8')
const norm = s => s.replace(/\s+/g, '')
// main.js가 불러오는 순서(styles → interaction → typography → components). 앞선 것이 cascade에서 먼저다.
const GLOBAL = ['styles.css', 'interaction.css', 'typography.css', 'design-system/components.css']

function walkSrc(dir = src, out = []) {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name)
    if (statSync(full).isDirectory()) walkSrc(full, out)
    else if (/\.(css|vue|js|mjs)$/.test(name)) out.push(full)
  }
  return out
}
const grepSrc = (re, only) => walkSrc().filter(f => !only || only.some(o => f.endsWith(path.sep + o) || f.endsWith('/' + o))).filter(f => re.test(readFileSync(f, 'utf8')))
const context = node => { const at = []; for (let p = node.parent; p && p.type !== 'root'; p = p.parent) if (p.type === 'atrule') at.unshift(`@${p.name}${norm(p.params)}`); return at.join(' ') }
// 관리자 창 셸(AdminApp, D15) 규칙만 담은 미디어 블록은 사용자 화면 개편 대상이 아니라 옛 폭을 그대로 둔다.
const adminOnly = at => { const sels = []; at.walkRules(r => { sels.push(...r.selectors) }); return sels.length > 0 && sels.every(s => s.trim().startsWith(':where(.admin-shell)')) }
const mediaWidths = (css, { skipAdmin = true } = {}) => {
  const out = []
  postcss.parse(css).walkAtRules('media', at => { if (skipAdmin && adminOnly(at)) return; for (const m of at.params.matchAll(/max-width:\s*([\d.]+)px/g)) out.push(m[1]) })
  return out
}

test('같은 미디어 안에서 같은 선택자·속성·값이 두 번 정의되지 않는다', () => {
  const seen = new Map()
  const duplicates = []
  for (const file of GLOBAL) {
    postcss.parse(read(file)).walkDecls(d => {
      if (d.parent.type !== 'rule') return
      for (const sel of d.parent.selectors) {
        const key = `${context(d.parent)}|${norm(sel)}|${d.prop}|${norm(d.value)}${d.important ? '!important' : ''}`
        const at = `${file}:${d.source.start.line}`
        if (seen.has(key)) duplicates.push(`${key}  (${seen.get(key)} → ${at})`)
        else seen.set(key, at)
      }
    })
  }
  assert.deepEqual(duplicates, [])
})

test('셸 밖 미디어 쿼리 폭은 839.98·1199.98만', () => {
  assert.deepEqual([...new Set(mediaWidths(read('styles.css')))].sort(), ['1199.98', '839.98'])
  // styles.css와 같은 블록을 나눠 쓰는 interaction.css·typography.css도 옛 760·1150을 쓰지 않는다.
  // tokens.css의 760·1150은 페이지 여백(--page-padding-*) 경계라 옮기지 않는다(768은 medium 여백 24가 맞다). components.css의 600은 compact 경계다.
  for (const file of ['interaction.css', 'typography.css']) {
    assert.deepEqual(mediaWidths(read(file)).filter(w => ['760', '1150'].includes(w)), [], file)
  }
  // 관리자 셸 블록은 옛 760을 지키되 사용자 화면 규칙을 섞지 않는다(adminOnly로 빠진 블록만 760이다)
  const admin = mediaWidths(read('styles.css'), { skipAdmin: false }).filter(w => !['1199.98', '839.98'].includes(w))
  assert.ok(admin.every(w => w === '760'), admin.join(','))
})

test('--font-mono 없음, 숫자는 tabular-nums', () => {
  assert.deepEqual(grepSrc(/--font-mono/).map(f => path.relative(src, f)), [])
  assert.match(read('typography.css'), /:where\(time, \.num, \.num-cell\)\s*\{\s*font-variant-numeric:\s*tabular-nums/)
})

test('버튼 변형은 한 곳', () => {
  const c = read('design-system/components.css')
  assert.match(c, /\.primary,\s*\.tb-button\[data-variant="primary"\]\s*\{[^}]*background:\s*var\(--c-ink\);[^}]*color:\s*var\(--c-on-ink\)/)
  assert.match(c, /\.button-secondary,\s*\.tb-button\[data-variant="secondary"\]\s*\{[^}]*border-color:\s*var\(--c-line-strong\)/)
  assert.match(c, /\.button-text,\s*button\.review,\s*\.tb-button\[data-variant="ghost"\]\s*\{/)
  assert.equal(grepSrc(/^\.primary\s*\{/m, ['styles.css', 'interaction.css', 'typography.css']).length, 0)
  // 옛 클래스 하나만 고른 규칙(선택자 목록이 그 클래스 하나뿐)이 색을 따로 정하지 않는다
  const legacy = new Set(['.primary', '.button-secondary', '.button-text', 'button.review'])
  const own = []
  for (const file of GLOBAL) {
    postcss.parse(read(file)).walkRules(r => {
      if (r.selectors.every(s => legacy.has(s.trim())) && r.nodes.some(d => d.type === 'decl' && /^(background|background-color|color|border-color)$/.test(d.prop))) own.push(`${file}:${r.source.start.line} ${r.selector}`)
    })
  }
  assert.deepEqual(own, [])
})

test('전역 CSS의 dvh는 --vh 대체 뒤 @supports 안에서만 쓴다(iOS 14, D13)', () => {
  for (const file of ['typography.css', 'interaction.css']) {
    const css = read(file)
    const outside = []
    postcss.parse(css).walkDecls(d => { if (/dvh/.test(d.value) && !context(d.parent).includes('@supports')) outside.push(`${d.parent.selector} ${d.prop}`) })
    assert.deepEqual(outside, [], file)
    // dvh를 쓰는 선택자는 @supports 밖에 --vh 대체를 먼저 둔다
    postcss.parse(css).walkDecls(d => {
      if (!/dvh/.test(d.value)) return
      for (const sel of d.parent.selectors) {
        const fallback = []
        postcss.parse(css).walkDecls(d.prop, f => { if (f.parent.selectors.includes(sel) && !context(f.parent).includes('@supports') && /var\(--vh,\s*1vh\)/.test(f.value)) fallback.push(f) })
        assert.ok(fallback.length > 0, `${file} ${sel} ${d.prop} 대체 없음`)
      }
    })
  }
})

test('레이아웃 셸의 굵기는 글자 토큰을 쓴다', () => {
  assert.doesNotMatch(read('design-system/layout.css'), /font-weight:\s*\d/)
})

test('렌더하지 않는 채팅 메신저(.chat-messenger) 규칙이 남지 않는다', () => {
  assert.doesNotMatch(read('features/chat/styles/chat.css'), /\.chat-messenger/)
  assert.doesNotMatch(read('features/chat/styles/chat.css'), /\.floating-chat/)
})

test('지운 Modal.vue와 옛 오른쪽 패널에만 쓰던 선택자가 남지 않는다', () => {
  const dead = /\.(modal-(card|head|body|footer|toolbar|secondary)|side-panel(-scrim|-close)?)(?![\w-])|\.message-modal \.(chat-input|bubble)|\.(search-modal(-input)?|modal-search-result)(?![\w-])/
  const found = []
  for (const full of walkSrc().filter(f => /\.(css|vue)$/.test(f))) {
    const source = readFileSync(full, 'utf8')
    for (const css of full.endsWith('.vue') ? [...source.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(m => m[1]) : [source]) {
      const root = postcss.parse(css)
      root.walkRules(r => { for (const s of r.selectors) if (dead.test(s)) found.push(`${path.relative(src, full)} ${s}`) })
      root.walkAtRules('keyframes', a => { if (a.params === 'panel-in') found.push(`${path.relative(src, full)} @keyframes panel-in`) })
    }
  }
  assert.deepEqual(found, [])
})

test('IMP-039 (1)(2): 할 일 표식은 둥글림 없는 사각형이고 통계 도넛의 ochre는 토큰이다', () => {
  const calendar = read('views/home/CalendarView.vue')
  // 8px 표식에는 radius 표의 가장 작은 값(--r-4)도 원이 되어 일정(원)과 구분되지 않는다
  assert.match(calendar, /\.kind-mark \{[^}]*width: 8px; height: 8px; border-radius: var\(--radius-full\)/)
  assert.match(calendar, /\.kind-mark\.kind-task \{ border-radius: 0; \}/)
  assert.doesNotMatch(read('views/stats/StatsBoardView.vue'), /#8a6a3c/i)
  // 도넛 조각 색은 세 화면이 함께 쓰는 곳에 있다(IMP-059 (11))
  assert.match(read('design-system/donut.mjs'), /건강: 'var\(--color-content-ochre\)'/)
})

test('옛 단추의 hover는 aria-disabled로 막은 단추에는 걸리지 않고, 작은 단추도 막힌 모양이 있다', () => {
  const hovers = []
  postcss.parse(read('design-system/components.css')).walkRules((rule) => {
    hovers.push(...rule.selectors.filter((selector) => /^(\.primary|\.button-text|button\.review):hover/.test(selector.trim())))
  })
  assert.equal(hovers.length, 3)
  for (const selector of hovers) assert.match(selector, /:not\(:disabled, \[aria-disabled='true'\]\)/, selector)
  assert.match(read('design-system/components.css'), /button\.review:is\(:disabled, \[aria-disabled='true'\]\) \{ opacity: var\(--opacity-disabled\); cursor: not-allowed; \}/)
})
