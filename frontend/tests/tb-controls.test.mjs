// 공통 조작 컴포넌트(TbButton·TbIconButton·TbField·TbTabs·TbSegmented)의 마크업·색 규칙·키보드·클릭 막기를 검사한다(COMPONENT_SPECIFICATION 3·4·7절).
// 한계: 가짜 DOM이 없어 키 처리는 컴포넌트가 내보내는 함수·setupState 핸들러를 가짜 이벤트로 직접 부른다. 템플릿 연결은 소스 검사와 브라우저 확인으로 본다.
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { h as vh } from 'vue'
import { parse } from '@vue/compiler-sfc'
import { startSsr, stopSsr, load, render, mount } from './helpers/ssr.mjs'

const source = name => readFileSync(new URL('../src/design-system/components/' + name, import.meta.url), 'utf8')
const style = name => parse(source(name)).descriptor.styles.map(s => s.content).join('\n')
const template = name => parse(source(name)).descriptor.template.content
before(startSsr)
after(stopSsr)

test('TbButton 변형·로딩·비활성', async () => {
  assert.match(await render('design-system/components/TbButton.vue', { variant: 'record' }), /class="tb-button"[^>]*data-variant="record"/)
  const busy = await render('design-system/components/TbButton.vue', { loading: true }); assert.match(busy, /aria-busy="true"/)
  const off = await render('design-system/components/TbButton.vue', { disabled: true, disabledReason: '로그인이 필요해요' })
  assert.match(off, /aria-disabled="true"/); assert.doesNotMatch(off, /\sdisabled(=|\s|>)/); assert.match(off, /aria-describedby="[^"]+"/); assert.match(off, /로그인이 필요해요/)
  assert.match(await render('design-system/components/TbButton.vue', { to: '/tasks' }), /<a [^>]*href="\/tasks"[^>]*class="tb-button/)
})
test('TbButton 색: primary=ink, record=signal, destructive=danger', () => {
  // T9: 변형 색은 옛 버튼 클래스와 한 블록을 나눠 쓰도록 components.css로 옮겼다. 기본(min-height)은 TbButton.vue에 남는다
  const css = style('TbButton.vue') + readFileSync(new URL('../src/design-system/components.css', import.meta.url), 'utf8')
  assert.match(css, /\[data-variant="primary"\][^}]*background:\s*var\(--c-ink\)/); assert.match(css, /\[data-variant="record"\][^}]*background:\s*var\(--c-signal\)/)
  assert.match(css, /\[data-variant="destructive"\][^}]*var\(--c-danger\)/); assert.match(css, /min-height:\s*var\(--hit-min\)/)
})
test('TbIconButton 이름·눌림·펼침', async () => {
  const h = await render('design-system/components/TbIconButton.vue', { icon: 'bell', label: '알림', variant: 'toggle', pressed: true, expanded: false, controls: 'p' })
  assert.match(h, /aria-label="알림"/); assert.match(h, /aria-pressed="true"/); assert.match(h, /aria-expanded="false"/); assert.match(h, /aria-controls="p"/)
})
test('TbField 오류 연결', async () => { const h = await render('design-system/components/TbField.vue', { label: '제목', error: '제목을 적어 주세요', id: 'f' }, '/', { default: ({ id, describedby, invalid }) => vh('input', { id, 'aria-describedby': describedby, 'aria-invalid': invalid }) }); assert.match(h, /<label for="f"/); assert.match(h, /aria-invalid="true"/); assert.match(h, /제목을 적어 주세요/) })
test('TbTabs 역할과 roving tabindex', async () => { const h = await render('design-system/components/TbTabs.vue', { tabs: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], modelValue: 'b', label: '보기' }); assert.match(h, /role="tablist"/); assert.match(h, /aria-selected="true"[^>]*tabindex="0"|tabindex="0"[^>]*aria-selected="true"/); assert.equal((h.match(/tabindex="-1"/g) || []).length, 1) })
test('TbSegmented link 모드는 nav·aria-current', async () => { const h = await render('design-system/components/TbSegmented.vue', { mode: 'link', label: '기록', options: [{ value: 't', label: '할 일', to: '/tasks' }, { value: 'r', label: '루틴', to: '/routines' }] }, '/tasks'); assert.match(h, /<nav aria-label="기록"/); assert.match(h, /aria-current="page"[^>]*>할 일|href="\/tasks"[^>]*aria-current="page"/) })

// ── 브리프 밖 동작 검사 ──

// 가짜 클릭 이벤트. preventDefault 호출을 기록한다.
const clickEvent = () => ({ prevented: false, preventDefault() { this.prevented = true } })

test('TbButton: 비활성·로딩이면 클릭을 막고(기본 동작 취소, click을 내보내지 않음), 아니면 click을 한 번 내보낸다', async () => {
  for (const props of [{ disabled: true }, { loading: true }, { disabled: true, type: 'submit' }]) {
    const clicks = []
    const { vm } = await mount('design-system/components/TbButton.vue', { ...props, onClick: e => clicks.push(e) })
    const ev = clickEvent()
    vm.onClick(ev)
    assert.equal(ev.prevented, true, JSON.stringify(props)); assert.equal(clicks.length, 0, JSON.stringify(props))
  }
  const clicks = []
  const { vm } = await mount('design-system/components/TbButton.vue', { onClick: e => clicks.push(e) })
  const ev = clickEvent()
  vm.onClick(ev)
  assert.equal(ev.prevented, false); assert.deepEqual(clicks, [ev])
})
test('TbButton to: 비활성이면 이동(navigate)을 부르지 않고, 활성이면 click 뒤 이동한다', async () => {
  const navigated = []
  const off = await mount('design-system/components/TbButton.vue', { to: '/tasks', disabled: true })
  const ev = clickEvent(); off.vm.onClick(ev, () => navigated.push('off'))
  assert.equal(ev.prevented, true); assert.deepEqual(navigated, [])
  const order = []
  const on = await mount('design-system/components/TbButton.vue', { to: '/tasks', onClick: () => order.push('click') })
  on.vm.onClick(clickEvent(), () => order.push('navigate'))
  assert.deepEqual(order, ['click', 'navigate'])
  // 비활성 링크도 aria-disabled·이유 연결은 같다
  const html = await render('design-system/components/TbButton.vue', { to: '/tasks', disabled: true, disabledReason: '권한이 없어요' })
  assert.match(html, /<a [^>]*aria-disabled="true"/); assert.match(html, /aria-describedby="([^"]+)"[\s\S]*id="\1"[^>]*>권한이 없어요/)
  // 비활성 링크는 href가 없어 가운데 클릭·새 탭 열기로도 이동하지 않는다. 대신 role=link·tabindex=0으로 이름과 포커스를 지킨다
  const a = html.match(/<a [^>]*>/)[0]
  assert.doesNotMatch(a, /\shref=/); assert.match(a, /role="link"/); assert.match(a, /tabindex="0"/)
  // 활성 링크는 href가 있고 role·tabindex를 덧붙이지 않는다
  const live = (await render('design-system/components/TbButton.vue', { to: '/tasks' })).match(/<a [^>]*>/)[0]
  assert.match(live, /href="\/tasks"/); assert.doesNotMatch(live, /role=|tabindex=/)
})
// 템플릿 연결: 링크는 RouterLink custom slot으로 그리고, 두 갈래 모두 onClick을 거친다(링크는 navigate를 넘긴다)
test('TbButton 템플릿: RouterLink custom 갈래와 button 갈래가 모두 onClick을 거친다', () => {
  const t = template('TbButton.vue')
  assert.match(t, /<RouterLink v-if="to" v-slot="\{ href, navigate \}" :to="to" custom>/)
  assert.match(t, /<a[^>]*@click="onClick\(\$event, navigate\)"/)
  assert.match(t, /<button[^>]*@click="onClick\(\$event\)"/)
})
test('TbButton: 로딩이면 라벨·아이콘을 자리에 둔 채 안 보이게 하고(폭 고정) 진행 표시를 가운데 겹치며, 비활성 이유는 이름이 아닌 설명으로만 읽힌다', async () => {
  const busy = await render('design-system/components/TbButton.vue', { loading: true, icon: 'check' }, '/', { default: () => '저장하는 중' })
  // 라벨 묶음(앞 아이콘 + 글자)은 그대로 그려 폭을 지키고, 진행 표시는 그 밖에 따로 둔다
  assert.match(busy, /<span class="tb-button-label"><svg[\s\S]*저장하는 중[\s\S]*?<\/span><span class="tb-button-spinner" aria-hidden="true"><\/span>/)
  const css = style('TbButton.vue')
  // visibility:hidden·display:none은 접근 이름까지 지우므로 opacity로만 감춘다
  assert.match(css, /\.tb-button\[aria-busy="true"\] \.tb-button-label\s*\{[^}]*opacity:\s*0/)
  assert.doesNotMatch(css, /\.tb-button-label\s*\{[^}]*(visibility:\s*hidden|display:\s*none)/)
  assert.match(css, /\.tb-button-spinner\s*\{[^}]*position:\s*absolute/)
  const off = await render('design-system/components/TbButton.vue', { disabled: true, disabledReason: '로그인이 필요해요' })
  // 이유는 숨긴 요소(hidden)라서 버튼 이름에 섞이지 않고 aria-describedby로만 읽힌다
  assert.match(off, /aria-describedby="([^"]+)"[\s\S]*<span id="\1" hidden>로그인이 필요해요<\/span>/)
  // 이유가 없으면 aria-describedby도 없다
  assert.doesNotMatch(await render('design-system/components/TbButton.vue', { disabled: true }), /aria-describedby/)
  // 기본은 type=button(폼 안에서 뜻하지 않게 제출하지 않는다)
  assert.match(await render('design-system/components/TbButton.vue', {}), /<button type="button"/)
})
test('TbButton 상태 CSS: 포커스 링은 :focus-visible과 iOS 14 대체(data-pointer), hover는 hover 기기에서만, 모션 줄이기 존중', () => {
  const css = style('TbButton.vue')
  assert.match(css, /\.tb-button:focus-visible\s*\{[^}]*outline:\s*2px solid var\(--c-ink\)/)
  assert.match(css, /\[data-pointer="mouse"\] \.tb-button:focus\s*\{[^}]*outline:\s*none/)
  assert.match(css, /@media \(hover: hover\) and \(pointer: fine\)/)
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/)
  // T9: 비활성 색은 변형 뒤에 와야 이기므로 변형과 함께 components.css로 옮겼다
  assert.match(readFileSync(new URL('../src/design-system/components.css', import.meta.url), 'utf8'), /\.tb-button\[aria-disabled="true"\][^}]*var\(--c-disabled-bg\)/)
  assert.doesNotMatch(source('TbButton.vue'), /<style[^>]*scoped/)
})

// 눌림 덧칠은 글자색(currentColor)이다. primary·destructive처럼 채움이 ink 계열이어도 on-ink 덧칠이라 보인다(채움과 같은 색을 다시 덮지 않는다)
test('눌림(:active)은 모든 변형에서 바탕과 다른 색 덧칠로 보인다(TbButton·TbIconButton)', () => {
  for (const [file, sel] of [['TbButton.vue', 'tb-button'], ['TbIconButton.vue', 'tb-icon-button']]) {
    const css = style(file)
    assert.match(css, new RegExp(`\\.${sel}::after\\s*\\{[^}]*background:\\s*currentColor`), `${file} 덧칠 색`)
    assert.match(css, new RegExp(`\\.${sel}[^{}]*:active::after\\s*\\{[^}]*opacity:\\s*0?\\.\\d`), `${file} :active 덧칠`)
    assert.doesNotMatch(css, new RegExp(`\\.${sel}::after\\s*\\{[^}]*background:\\s*var\\(--c-(ink|signal|danger)\\)`), `${file} 덧칠이 채움 색과 같으면 안 된다`)
  }
  // hover 덧칠(6%)은 누르는 동안 비켜서 pressed(10%)가 특이도에 밀리지 않는다
  assert.match(style('TbButton.vue'), /:hover:not\(:active\)::after\s*\{[^}]*opacity:\s*0\.06/)
})

test('눌림 영역은 높이뿐 아니라 폭도 --hit-min 이상이다(한 글자 탭·세그먼트 "주"도)', () => {
  for (const [file, sel] of [['TbButton.vue', 'tb-button'], ['TbTabs.vue', 'tb-tab'], ['TbSegmented.vue', 'tb-segment']]) {
    assert.match(style(file), new RegExp(`\\.${sel}\\s*\\{[^}]*min-width:\\s*var\\(--hit-min\\)`), file)
  }
})

test('TbIconButton: toggle이 아니면 aria-pressed가 없고, expanded를 주지 않으면 aria-expanded도 없다', async () => {
  const plain = await render('design-system/components/TbIconButton.vue', { icon: 'close', label: '닫기' })
  assert.match(plain, /<button type="button" class="tb-icon-button"[^>]*aria-label="닫기"/)
  assert.doesNotMatch(plain, /aria-pressed|aria-expanded|aria-controls/)
  const off = await render('design-system/components/TbIconButton.vue', { icon: 'bell', label: '알림', variant: 'toggle' })
  assert.match(off, /aria-pressed="false"/)
  // 배지는 장식이다. 숫자는 이름(label)에 넣어 읽힌다
  const badge = await render('design-system/components/TbIconButton.vue', { icon: 'bell', label: '알림, 새 알림 120개', badge: 120 })
  assert.match(badge, /class="tb-icon-button-badge" aria-hidden="true">99\+</)
  assert.match(await render('design-system/components/TbIconButton.vue', { icon: 'bell', label: '알림', badge: 'dot' }), /class="tb-icon-button-badge" data-dot="true" aria-hidden="true"><\/span>/)
  assert.match(style('TbIconButton.vue'), /width:\s*var\(--hit-min\)[^}]*height:\s*var\(--hit-min\)|height:\s*var\(--hit-min\)[^}]*width:\s*var\(--hit-min\)/)
})

test('TbField: 도움말·오류를 함께 aria-describedby로 잇고, 필수·선택 표시는 사전 문구다', async () => {
  const slot = { default: ({ id, describedby, invalid }) => vh('input', { id, 'aria-describedby': describedby, 'aria-invalid': invalid }) }
  const both = await render('design-system/components/TbField.vue', { label: '제목', help: '20자 안으로', error: '제목을 적어 주세요', id: 'f', required: true }, '/', slot)
  assert.match(both, /aria-describedby="f-help f-error"/)
  assert.match(both, /<p id="f-help" class="tb-field-help">20자 안으로<\/p>/)
  assert.match(both, /<p id="f-error" class="tb-field-error">[\s\S]*제목을 적어 주세요<\/p>/)
  assert.match(both, /\(필수\)/)
  const ok = await render('design-system/components/TbField.vue', { label: '메모', id: 'm', optional: true }, '/', slot)
  assert.match(ok, /aria-invalid="false"/); assert.doesNotMatch(ok, /aria-describedby|tb-field-error/); assert.match(ok, /\(선택\)/)
  // id를 주지 않으면 useId로 만든 id가 label for와 slot id에 같이 간다
  const auto = await render('design-system/components/TbField.vue', { label: '이름' }, '/', slot)
  const forId = auto.match(/<label for="([^"]+)"/)?.[1]
  assert.ok(forId); assert.match(auto, new RegExp(`<input id="${forId}"`))
  const dict = (await import('../src/features/i18n/dictionary.mjs')).EN
  assert.ok(dict['(필수)'] && dict['(선택)'], '필수·선택 표시는 사전에 있어야 한다')
})

// TbTabs 키 처리는 radioKeys처럼 DOM만 다루는 함수다. 다음 탭에 포커스를 주고 click()으로 고른다(자동 활성화: 포커스가 선택을 따라간다).
function fakeTabs(n) {
  const log = []
  const items = Array.from({ length: n }, (_, i) => ({ i, focus() { log.push(`focus:${i}`) }, click() { log.push(`click:${i}`) } }))
  const press = async (key, from, mods = {}) => {
    const { tabKeys } = await load('design-system/components/TbTabs.vue')
    const ev = { key, ...mods, target: items[from], currentTarget: { querySelectorAll: sel => (sel === '[role="tab"]' ? items : []) }, prevented: false, preventDefault() { this.prevented = true } }
    tabKeys(ev)
    return ev
  }
  return { log, press }
}
test('TbTabs 키: ←→는 끝에서 처음으로 돌고, Home·End는 처음·끝으로 가며 고른다(자동 활성화)', async () => {
  const cases = [['ArrowRight', 0, 1], ['ArrowRight', 2, 0], ['ArrowLeft', 0, 2], ['ArrowLeft', 2, 1], ['Home', 2, 0], ['End', 0, 2]]
  for (const [key, from, to] of cases) {
    const { log, press } = fakeTabs(3)
    const ev = await press(key, from)
    assert.deepEqual(log, [`focus:${to}`, `click:${to}`], `${key} from ${from}`); assert.equal(ev.prevented, true)
  }
})
test('TbTabs 키: 다른 키·조합키·위아래 화살표는 건드리지 않는다', async () => {
  for (const [key, mods] of [['Tab', {}], ['Enter', {}], ['ArrowUp', {}], ['ArrowDown', {}], ['ArrowRight', { altKey: true }], ['ArrowLeft', { metaKey: true }], ['Home', { ctrlKey: true }]]) {
    const { log, press } = fakeTabs(3)
    const ev = await press(key, 1, mods)
    assert.deepEqual(log, [], key); assert.equal(ev.prevented, false, key)
  }
})
test('TbTabs: 탭과 패널이 aria-controls·aria-labelledby로 서로 잇고, 고른 패널만 내용을 그린다. 클릭은 update:modelValue', async () => {
  const tabs = [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }]
  const slots = { 'panel-a': () => '가 내용', 'panel-b': () => '나 내용' }
  const html = await render('design-system/components/TbTabs.vue', { tabs, modelValue: 'b', label: '보기' }, '/', slots)
  assert.match(html, /<div role="tablist" aria-label="보기"/)
  for (const t of tabs) {
    const tab = html.match(new RegExp(`<button[^>]*role="tab"[^>]*id="([^"]+)"[^>]*aria-controls="([^"]+)"[^>]*>${t.label}<`))
    assert.ok(tab, t.id)
    const [, tabId, panelId] = tab
    assert.match(html, new RegExp(`<div role="tabpanel" id="${panelId}" aria-labelledby="${tabId}"`), `${t.id} 패널`)
  }
  assert.match(html, /나 내용/); assert.doesNotMatch(html, /가 내용/)
  assert.match(html, /role="tabpanel"[^>]*hidden[^>]*>(<!--[^>]*-->)?<\/div>/, '고르지 않은 패널은 hidden 빈 틀')
  assert.match(template('TbTabs.vue'), /@keydown="tabKeys"/)
  const picked = []
  const { vm } = await mount('design-system/components/TbTabs.vue', { tabs, modelValue: 'b', label: '보기', 'onUpdate:modelValue': v => picked.push(v) })
  vm.select('a'); vm.select('b')
  assert.deepEqual(picked, ['a'], '이미 고른 탭은 다시 내보내지 않는다')
  // 맞는 탭이 없으면 첫 탭이 Tab 정지점이다
  const none = await render('design-system/components/TbTabs.vue', { tabs, modelValue: 'x', label: '보기' })
  assert.match(none, /aria-selected="false" tabindex="0"[^>]*>A</)
})

test('TbSegmented radio: radiogroup·aria-checked·roving tabindex이고 화살표는 radioKeys가 맡는다', async () => {
  const options = [{ value: 'w', label: '주' }, { value: 'm', label: '월' }, { value: 'y', label: '연' }]
  const html = await render('design-system/components/TbSegmented.vue', { options, modelValue: 'm', label: '기간' })
  assert.match(html, /<div role="radiogroup" aria-label="기간"/)
  const radios = [...html.matchAll(/<button type="button" role="radio" aria-checked="(true|false)" tabindex="(0|-1)"[^>]*>(.)</g)].map(m => m.slice(1))
  assert.deepEqual(radios, [['false', '-1', '주'], ['true', '0', '월'], ['false', '-1', '연']])
  const none = await render('design-system/components/TbSegmented.vue', { options, label: '기간' })
  assert.match(none, /aria-checked="false" tabindex="0"[^>]*>주</)
  assert.match(template('TbSegmented.vue'), /role="radiogroup"[^>]*@keydown="radioKeys"/)
  const picked = []
  const { vm } = await mount('design-system/components/TbSegmented.vue', { options, modelValue: 'm', label: '기간', 'onUpdate:modelValue': v => picked.push(v) })
  // 템플릿이 부르는 radioKeys가 공용 함수 그 자체다(같은 Vite 모듈)
  assert.equal(vm.radioKeys, (await load('utils/radioKeys.mjs')).radioKeys)
  vm.select('y'); vm.select('m')
  assert.deepEqual(picked, ['y'])
})
test('TbSegmented link: 하위 경로도 앞부분이 맞으면 현재로 보고, 가장 긴 경로 하나만 aria-current다', async () => {
  const options = [{ value: 'p', label: '플래너', to: '/planner' }, { value: 'tpl', label: '템플릿', to: '/planner/templates' }, { value: 't', label: '할 일', to: '/tasks' }]
  const current = html => [...html.matchAll(/<a [^>]*aria-current="page"[^>]*>([^<]+)</g)].map(m => m[1])
  assert.deepEqual(current(await render('design-system/components/TbSegmented.vue', { mode: 'link', label: '기록', options }, '/tasks/123')), ['할 일'])
  assert.deepEqual(current(await render('design-system/components/TbSegmented.vue', { mode: 'link', label: '기록', options }, '/planner/templates')), ['템플릿'])
  assert.deepEqual(current(await render('design-system/components/TbSegmented.vue', { mode: 'link', label: '기록', options }, '/planner')), ['플래너'])
  assert.deepEqual(current(await render('design-system/components/TbSegmented.vue', { mode: 'link', label: '기록', options }, '/tasksx')), [], '경로 조각 경계에서만 앞부분 일치')
  assert.deepEqual(current(await render('design-system/components/TbSegmented.vue', { mode: 'link', label: '기록', options }, '/memos')), [])
  // 루트('/')는 정확히 같을 때만 현재다(모든 경로의 앞부분이 되지 않게)
  const withRoot = [{ value: 'home', label: '오늘', to: '/' }, ...options]
  assert.deepEqual(current(await render('design-system/components/TbSegmented.vue', { mode: 'link', label: '기록', options: withRoot }, '/memos')), [])
  assert.deepEqual(current(await render('design-system/components/TbSegmented.vue', { mode: 'link', label: '기록', options: withRoot }, '/')), ['오늘'])
  // to가 없는 항목은 그리다 멈추지 않고 이동 없는 비활성 항목으로 남는다
  const broken = await render('design-system/components/TbSegmented.vue', { mode: 'link', label: '기록', options: [{ value: 'x', label: '빠진 링크' }, ...options] }, '/tasks')
  assert.match(broken, /<span class="tb-segment" aria-disabled="true">빠진 링크<\/span>/)
  assert.deepEqual(current(broken), ['할 일'])
})
