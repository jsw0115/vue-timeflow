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
  const phone = blocks('@media (max-width:839.98px)')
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
  // T7: 체크는 TbListRow 앞 슬롯(행 링크 밖 형제)이라 클릭이 상세로 번지지 않는다. 앞 슬롯 안에서는 음수 여백 없이 44(--hit-min) 영역 그대로다
  assert.match(list, /<template #leading>\s*<label class="task-check"><span class="check-hit"><input type="checkbox"/)
  assert.match(list, /\.task-check \.check-hit \{[^}]*width: var\(--hit-min\); height: var\(--hit-min\); margin: 0;/)
  assert.match(read('design-system/components/TbListRow.vue'), /<div v-if="\$slots\.leading" class="tb-row-leading"><slot name="leading" \/><\/div>\s*<RouterLink/)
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

// IMP-031: 포트폴리오 편집 창·묶음·링크 패널의 누르는 대상. 소스 문자열로 검사하며 실제 높이는 브라우저에서 잰다.
const sfc = (file) => read(file)
const rule = (source, selector) => source.match(new RegExp(selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ' \\{([^}]*)\\}'))?.[1] ?? ''

test('IMP-031 (2) 포트폴리오 항목 편집 창: 닫기 ×와 글 입력·선택 상자·버튼이 44px이다', () => {
  const view = sfc('views/work/CareerDocsView.vue')
  const scope = ".app-dialog:has(.portfolio-evidence-pick)"
  // 체크박스·파일 선택(숨김)·켜기 스위치는 제외하고, 닫기 ×는 가로도 44px로 받친다
  assert.match(rule(view, scope + " :is(button:not(.toggle), input:not([type='checkbox'], [type='file']), select)"), /min-height: var\(--input-height\)/)
  assert.match(rule(view, scope + ' .modal-head button'), /min-width: var\(--input-height\)/)
  assert.match(view, /<fieldset class="portfolio-evidence-pick">/)
})

test('IMP-031 (3) 내보낼 범위 상자는 긴 묶음 이름이어도 한 줄을 다 쓰지 않는다', () => {
  const view = sfc('views/work/CareerDocsView.vue')
  // min(100%, 16rem)는 라벨의 고유 폭을 잴 때 % 상한이 무시되어(옵션 가장 긴 글 폭 그대로) 라벨이 한 줄을 다 써 PDF·Word 버튼이 다음 줄로 갔다(브라우저 실측). 고정 상한만 쓴다
  const select = rule(view, '.export-scope select')
  assert.match(select, /max-width: 16rem;/)
  assert.doesNotMatch(select, /min\(/)
})

test('IMP-031 (4) 체크 줄은 글리프가 작아도 줄 전체(라벨)가 44px 누름 영역이다(DESIGN.md 4·8장)', () => {
  const bundle = sfc('components/PortfolioBundlePanel.vue')
  const link = sfc('components/PortfolioLinkPanel.vue')
  const view = sfc('views/work/CareerDocsView.vue')
  for (const css of [rule(bundle, '.bundle-check'), rule(link, '.portfolio-check'), rule(view, '.portfolio-activity-list .menu-check')]) {
    assert.match(css, /min-height: var\(--input-height\)/)
    assert.match(css, /display: flex/)
  }
  // 글리프를 키우거나 라벨 밖으로 빼지 않는다: 체크박스는 라벨 안에 있다
  assert.match(bundle, /<label v-for="item in items" :key="item\.id" class="bundle-check"><input type="checkbox"/)
  assert.match(link, /<label v-for="item in items" :key="item\.id" class="portfolio-check"><input type="checkbox"/)
})

test('IMP-031 브라우저 확인: 링크 패널의 버튼·선택 상자·글 입력도 44px이다(실측 전 22~42px)', () => {
  const link = sfc('components/PortfolioLinkPanel.vue')
  const css = rule(link, ".portfolio-links :is(button, select, input:not([type='checkbox'], [type='radio']))")
  assert.match(css, /min-height: var\(--input-height\)/)
})

test('T3 테마 설정: "시스템 설정 따르기"는 행 전체가 role=switch 버튼이고 높이 --hit-min 이상이다(스위치 그림은 aria-hidden)', () => {
  const view = sfc('views/settings/SettingsThemeView.vue')
  const row = view.match(/<button[^>]*class="follow-system"[^>]*>([\s\S]*?)<\/button>/)
  assert.ok(row, '.follow-system 행이 버튼이어야 한다')
  assert.match(row[0], /role="switch"/)
  assert.match(row[0], /:aria-checked="draft\.followSystem"/)
  assert.match(row[0], /aria-labelledby="follow-system-label"/)
  assert.match(row[0], /type="button"/)
  assert.match(row[1], /<span class="toggle"[^>]*aria-hidden="true"/)
  assert.match(row[1], /id="follow-system-label"/)
  assert.doesNotMatch(row[1], /<button/, '안쪽에 두 번째 버튼이 없어야 한다')
  assert.match(rule(view, '.follow-system'), /min-height: var\(--hit-min\)/)
  assert.match(rule(view, '.follow-system'), /width: 100%/)
})
