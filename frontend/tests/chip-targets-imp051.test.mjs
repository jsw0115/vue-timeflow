// IMP-051 (6): 거르기 칩 묶음의 칩 사이 간격 8px과, 터치 기기의 .domain-tabs 단추 높이를 소스 문자열로 검사한다. 실제 크기는 브라우저에서 잰다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (file) => readFileSync(new URL('../src/' + file, import.meta.url), 'utf8')

test('거르기 칩·탭 묶음의 간격은 8px이다(DESIGN.md 4장, 밀도 설정이 바꾸지 않는 --sp-8)', () => {
  const group = read('design-system/components.css').match(/:is\(\.segmented-tab, \.tabs, \.filter, \.compose-tabs\) \{([^}]*)\}/)[1]
  assert.match(group, /(?:^|;)\s*gap: var\(--sp-8\);/)
})

test('.domain-tabs 단추: 터치 기기에서만 --hit-min(web·iOS 44, Android 48) 이상이고 typography.css의 32px보다 앞선다', () => {
  const css = read('styles.css')
  assert.match(css, /@media \(hover: none\), \(pointer: coarse\) \{\s*:root \.domain-tabs button \{ min-width: var\(--hit-min\); min-height: var\(--hit-min\); \}\s*\}/)
  // 뒤에 불러오는 typography.css가 (0,1,1)로 32px을 둬 :root를 붙여야 이긴다
  assert.match(read('typography.css'), /\.domain-tabs button \{ line-height: 1\.5; min-height: 32px; \}/)
  assert.ok(read('main.js').indexOf('./styles.css') < read('main.js').indexOf('./typography.css'))
  assert.doesNotMatch(css.match(/\.domain-tabs button\{[^}]*\}/)[0], /min-height/) // 마우스 화면의 크기는 그대로
  // 320px에서 단추를 글자 중간에서 끊지 않고 다음 줄로 내린다
  assert.match(css, /\.domain-tabs\{[^}]*flex-wrap:wrap/)
})

test('채팅 거르기·플래너 보기·태그 칩의 간격도 --sp-8이다', () => {
  const rule = (file, selector) => read(file).match(new RegExp('\\n' + selector + ' ?\\{([^}]*)\\}'))[1]
  for (const [file, selector] of [['features/chat/styles/chat.css', '\\.chat-filters'], ['components/PlannerViewSettings.vue', '\\.planner-mode-switch'], ['styles.css', '\\.tag-cloud']]) {
    assert.match(rule(file, selector), /(?:^|;)\s*gap: ?var\(--sp-8\);/, selector)
  }
})

test('.chat-filters 단추: 터치 기기에서 --hit-min 이상이고, 좁은 사이드바에서는 글자를 끊지 않고 다음 줄로 내린다', () => {
  const css = read('features/chat/styles/chat.css')
  assert.match(css, /@media \(hover: none\), \(pointer: coarse\) \{\s*\.chat-filters button \{ min-width: var\(--hit-min\); min-height: var\(--hit-min\); \}\s*\}/)
  assert.match(css, /\n\.chat-filters \{[^}]*flex-wrap: wrap/)
  assert.doesNotMatch(css.match(/\n\.chat-filters button \{[^}]*\}/)[0], /min-height/) // 마우스 화면의 크기는 그대로
})
