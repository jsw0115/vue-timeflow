// Figma 목업 플러그인(docs/design/figma/plugin/code.js)을 Figma API 흉내 위에서 돌려 오류 없이 끝나는지, 화면 명세의 토큰·아이콘 이름이 있는지 검사한다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const code = readFileSync(new URL('../../docs/design/figma/plugin/code.js', import.meta.url), 'utf8')
const data = name => JSON.parse(code.match(new RegExp(`^const ${name} = (.*);$`, 'm'))[1])
const TOKENS = data('TOKENS')
const SCREENS = data('SCREENS')

// 노드에 넣는 값에 undefined·NaN이 섞이면 Figma가 거절한다
function finite(value, where) {
  assert.notEqual(value, undefined, where + ' = undefined')
  if (typeof value === 'number') assert.ok(Number.isFinite(value), where + ' = ' + value)
  else if (value && typeof value === 'object' && !value.isNode) for (const [key, v] of Object.entries(value)) finite(v, where + '.' + key)
}

function fakeFigma(command, { maxModes = 4, maxPages = 99 } = {}) {
  const loaded = new Set()
  const auto = node => node && node.layoutMode !== undefined && node.layoutMode !== 'NONE'
  function node(type, extra = {}) {
    const target = {
      isNode: true, type, name: '', children: [], parent: null, x: 0, y: 0, width: 100, height: 100, strokes: [], fills: [],
      ...(type === 'FRAME' || type === 'COMPONENT' || type === 'COMPONENT_SET' || type === 'INSTANCE' ? { layoutMode: 'NONE' } : {}),
      appendChild(child) { child.remove(); child.parent = proxy; target.children.push(child) },
      remove() { if (target.parent) target.parent.children.splice(target.parent.children.indexOf(proxy), 1); target.parent = null },
      resize(w, h) { finite([w, h], type + '.resize'); assert.ok(w > 0 && h > 0, `${type} ${target.name} resize ${w}x${h}`); target.width = w; target.height = h },
      resizeWithoutConstraints(w, h) { target.resize(w, h) },
      rescale(factor) { finite(factor, 'rescale'); target.width *= factor; target.height *= factor },
      findAll: test => target.children.flatMap(c => [...(test(c) ? [c] : []), ...c.findAll(test)]),
      findOne: test => proxy.findAll(test)[0] ?? null,
      clone: () => copy(proxy, type),
      createInstance: () => copy(proxy, 'INSTANCE'),
      setBoundVariable() {}, setExplicitVariableModeForCollection() {}, setRangeFontName() {},
      async setTextStyleIdAsync() {}, async setEffectStyleIdAsync() {},
      ...extra,
    }
    const proxy = new Proxy(target, {
      set(object, key, value) {
        if (key !== 'parent') finite(value, `${type} ${object.name}.${String(key)}`)
        if (key === 'characters') assert.ok(loaded.has(JSON.stringify(object.fontName)), '글꼴을 불러오기 전에 글자를 넣었다')
        if (key === 'layoutSizingHorizontal' || key === 'layoutSizingVertical') {
          if (value === 'FILL') assert.ok(auto(object.parent), `FILL은 오토 레이아웃 안에서만: ${object.name}`)
          if (value === 'HUG') assert.ok(auto(object) || type === 'TEXT', `HUG는 오토 레이아웃에만: ${object.name}`)
        }
        object[key] = value
        return true
      },
    })
    return proxy
  }
  function copy(source, type) {
    // 채움 크기는 부모가 생기기 전에 옮길 수 없어 뺀다(검사에 쓰지 않는다)
    const skip = new Set(['isNode', 'type', 'children', 'parent', 'layoutSizingHorizontal', 'layoutSizingVertical'])
    const clone = node(type)
    for (const [key, value] of Object.entries(source)) if (!skip.has(key) && typeof value !== 'function') clone[key] = value
    for (const child of source.children) clone.appendChild(copy(child, child.type))
    return clone
  }

  const pages = [node('PAGE', { name: 'Page 1' })]
  const collections = [], variables = [], textStyles = [], effectStyles = []
  const style = list => () => { const s = { id: 'S' + list.length, name: '' }; list.push(s); return s }
  let done
  const closed = new Promise(resolve => { done = resolve })
  const figma = {
    command, mixed: Symbol('mixed'), closePlugin: done,
    root: { children: pages },
    currentPage: pages[0],
    viewport: { scrollAndZoomIntoView() {} },
    async setCurrentPageAsync(page) { figma.currentPage = page },
    createPage() {
      if (pages.length >= maxPages) throw new Error('The Starter plan only comes with 3 pages')
      const page = node('PAGE'); pages.push(page); page.remove = () => pages.splice(pages.indexOf(page), 1); return page
    },
    createFrame: () => node('FRAME'), createComponent: () => node('COMPONENT'), createSection: () => node('SECTION'),
    createRectangle: () => node('RECTANGLE'), createEllipse: () => node('ELLIPSE'), createText: () => node('TEXT'),
    createNodeFromSvg(svg) {
      assert.match(svg, /^<svg[\s\S]*<\/svg>$/)
      const frame = node('FRAME', { width: 24, height: 24 })
      frame.appendChild(node('VECTOR', { strokes: [{}], fills: [] }))
      return frame
    },
    combineAsVariants(components, parent) {
      const set = node('COMPONENT_SET'); parent.appendChild(set); for (const c of components) set.appendChild(c); return set
    },
    async listAvailableFontsAsync() {
      return ['Regular', 'Medium', 'SemiBold', 'Bold'].map(s => ({ fontName: { family: 'Pretendard', style: s } }))
    },
    async loadFontAsync(font) { loaded.add(JSON.stringify(font)) },
    createTextStyle: style(textStyles), createEffectStyle: style(effectStyles),
    async getLocalTextStylesAsync() { return textStyles }, async getLocalEffectStylesAsync() { return effectStyles },
    variables: {
      async getLocalVariableCollectionsAsync() { return collections },
      async getLocalVariablesAsync() { return variables },
      createVariableCollection(name) {
        const c = {
          id: 'C' + collections.length, name, modes: [{ modeId: 'm0', name: 'Mode 1' }],
          renameMode(id, label) { c.modes.find(m => m.modeId === id).name = label },
          addMode(label) {
            if (c.modes.length >= maxModes) throw new Error('Limited to ' + maxModes + ' modes')
            c.modes.push({ modeId: 'm' + c.modes.length, name: label }); return 'm' + (c.modes.length - 1)
          },
        }
        collections.push(c); return c
      },
      createVariable(name, collection, type) {
        const v = { name, variableCollectionId: collection.id, resolvedType: type, setVariableCodeSyntax() {}, setValueForMode(mode, value) { finite(value, name) } }
        variables.push(v); return v
      },
      setBoundVariableForPaint: paint => paint,
    },
  }
  return { figma, closed, pages, collections, variables }
}

async function runPlugin(command, options) {
  const fake = fakeFigma(command, options)
  vm.runInNewContext(code, { figma: fake.figma })
  return { ...fake, message: await fake.closed }
}

test('전체 목업: 페이지·색 모드·화면을 오류 없이 만든다', async () => {
  const { message, pages, collections } = await runPlugin('all')
  assert.match(message, /^목업을 만들었습니다\(페이지 5개\)/, message)
  assert.deepEqual(collections[0].modes.map(m => m.name), Object.values(TOKENS.modes).map(m => m.label))
  const web = pages.find(p => p.name.startsWith('03')).children.map(f => f.name)
  assert.ok(web.some(name => name.endsWith('· 파스텔')), web.join())
})

test('변수·텍스트 스타일만 만든다', async () => {
  const { message, variables } = await runPlugin('tokens')
  assert.match(message, /^변수 컬렉션/, message)
  assert.ok(variables.some(v => v.name === 'color/signal') && variables.some(v => v.name === 'space/16'))
})

test('요금제 제한(모드 1개·페이지 3개)에서도 끝까지 만든다', async () => {
  const { message } = await runPlugin('all', { maxModes: 1, maxPages: 3 })
  assert.match(message, /^목업을 만들었습니다\(현재 페이지에 섹션 5개\)/, message)
})

test('화면 명세의 토큰·아이콘·조각 이름이 모두 있다(그리지 않는 조각 포함)', () => {
  const colors = TOKENS.modes.light.color
  const components = SCREENS.components.map(c => c.set + '/' + c.variant)
  const colorKeys = new Set(['color', 'fill', 'stroke', 'strokeTop', 'strokeBottom', 'strokeLeftOnly', 'strokeRightOnly', 'progressColor', 'titleColor'])
  const known = {
    style: v => v in TOKENS.typography,
    radius: v => v in TOKENS.radius,
    gap: v => v in TOKENS.spacing,
    icon: v => v in TOKENS.icons,
    component: v => components.includes(v),
    ref: v => v in SCREENS.templates || v in SCREENS.fragments,
  }
  const walk = (value, key) => {
    if (Array.isArray(value)) return value.forEach(v => walk(v, key))
    if (value && typeof value === 'object') return Object.entries(value).forEach(([k, v]) => walk(v, k))
    if (typeof value !== 'string' || value.includes('{{') || value === '') return
    if (colorKeys.has(key)) assert.ok(value.startsWith('#') || value in colors, `${key}: ${value}`)
    else if (key === 'pad' || key === 'recordPad') assert.ok(value in TOKENS.spacing, `${key}: ${value}`)
    else if (known[key]) assert.ok(known[key](value), `${key}: ${value}`)
  }
  walk(SCREENS)
})

test('목업 데이터가 지금 토큰·메뉴로 만든 것과 같다', () => {
  execFileSync(process.execPath, [fileURLToPath(new URL('../../docs/design/figma/generate-figma-data.mjs', import.meta.url)), '--check'], { stdio: 'pipe' })
})
