// IMP-026 남은 작은 터치 대상(공수 숫자 칸·할 일 완료 체크·캔버스 열 이동 버튼)이 44px로 유지되는지 소스 문자열로 검사한다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (file) => readFileSync(new URL('../src/' + file, import.meta.url), 'utf8')
const css = read('styles.css')
// 미디어 쿼리 블록 안의 본문을 괄호 균형으로 잘라 낸다.
const blocks = (query, source = css) => {
  const found = []
  let at = source.indexOf(query)
  while (at !== -1) {
    let depth = 0
    let start = source.indexOf('{', at)
    for (let i = start; i < source.length; i += 1) {
      if (source[i] === '{') depth += 1
      if (source[i] === '}' && (depth -= 1) === 0) { found.push(source.slice(start + 1, i)); break }
    }
    at = source.indexOf(query, at + 1)
  }
  return found.join('\n')
}

test('DEC-41 공수 숫자 칸: 휴대폰 폭에서만 높이 44px', () => {
  const phone = blocks('@media (max-width: 600px)')
  // 폭·모양은 모든 폭에서 `.row input`(완료 체크 17px 원)을 이겨야 하고, 44px 높이는 휴대폰에만 둔다.
  const shape = css.replace(/@media[^{]*\{(?:[^{}]*\{[^}]*\})*\s*\}/g, '').match(/\.row \.labor-input\{([^}]*)\}/)[1]
  assert.ok(Number(shape.match(/(?:^|;)width:(\d+)px/)[1]) >= 56)
  assert.match(shape, /height:auto/)
  assert.match(shape, /border-width:1px/)
  assert.doesNotMatch(shape, /border-radius/)
  assert.doesNotMatch(shape, /min-height/)
  assert.match(phone, /\.row \.labor-input\{[^}]*min-height:\s*44px/)
  assert.doesNotMatch(css.match(/\.labor-input\{[^}]*\}/)[0], /min-height/)
})

test('DEC-42 할 일 완료 체크: 보이는 원은 17px, 감싼 영역만 44px이고 클릭이 줄 상세로 번지지 않는다', () => {
  assert.match(css, /\.row input\{[^}]*width:17px;height:17px/)
  assert.match(css, /\.check-hit\{[^}]*width:44px;height:44px/)
  const list = read('views/tasks/TaskListView.vue')
  assert.match(list, /<label @click\.stop>\s*<span class="check-hit"><input type="checkbox"/)
})

test('DEC-43 캔버스 열 이동 버튼: 터치 기기에서는 항상 보이고 44px, 키보드 포커스에서도 보인다', () => {
  assert.match(css, /\.kanban-card:focus-within \.kanban-card-move\{opacity:1\}/)
  const touch = blocks('@media (hover: none), (pointer: coarse)')
  assert.match(touch, /\.kanban-card-move\{[^}]*opacity:1/)
  assert.match(touch, /\.kanban-card-move button\{[^}]*width:44px;height:44px/)
  assert.match(touch, /\.kanban-card-top\{[^}]*padding-right/)
})

test('DEC-42 루틴 목록 완료 체크: 라벨이 줄 높이를 채워 옆 줄을 넘지 않고, 여러 단으로 쌓이는 폭에서만 줄 여백 안에서 늘린다', () => {
  const desktop = css.match(/\.routine-grid > label\{([^}]*)\}/)[1]
  assert.match(desktop, /align-self:stretch/)
  assert.doesNotMatch(desktop, /margin-block|padding-block|min-height/)
  const narrow = blocks('@media(max-width:1000px)', read('interaction.css'))
  const stacked = narrow.match(/\.routine-grid > label \{([^}]*)\}/)[1]
  assert.match(stacked, /padding-block: 11px/)
  assert.match(stacked, /margin-block: -11px/)
  // 휴대폰 폭에서 메타 글자가 label 아래쪽을 덮지 않고, 뒤에 오는 버튼은 label에 가려지지 않는다.
  assert.match(stacked, /position: relative/)
  assert.match(narrow.match(/\.routine-grid > span:last-child \{([^}]*)\}/)[1], /position: relative/)
  assert.match(narrow, /:root\[data-density='compact'\] \.routine-grid > label \{ padding-block: 9px 13px; margin-block: -9px -13px; \}/)
})
