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

test('DEC-143 루틴 완료 label: 쌓이는 폭에서 --hit-min 이상이고, 600px 이하의 여러 줄 행에서는 아래 줄 단추가 label을 덮지 않는다', () => {
  const interaction = read('interaction.css')
  assert.match(blocks('@media(max-width:1000px)', interaction).match(/\.routine-grid > label \{([^}]*)\}/)[1], /min-height: var\(--hit-min\)/)
  // 600px 이하는 components.css가 행을 flex-wrap으로 바꿔 줄 간격(--space-sm)이 아래 음수 여백보다 작다
  assert.match(read('design-system/components.css'), /@media \(max-width: 600px\) \{[\s\S]*?\.list \.row \{ display: flex; flex-wrap: wrap;/)
  assert.match(blocks('@media(max-width:600px)', interaction), /\.routine-grid > label, :root\[data-density='compact'\] \.routine-grid > label \{ margin-bottom: 0; \}/)
  assert.ok(interaction.indexOf('@media(max-width:1000px)') < interaction.indexOf('@media(max-width:600px)'), '같은 우선순위라 뒤에 있어야 이긴다')
})

// IMP-031: 포트폴리오 편집 창·묶음·링크 패널의 누르는 대상. 소스 문자열로 검사하며 실제 높이는 브라우저에서 잰다.
const sfc = (file) => read(file)
const rule = (source, selector) => source.match(new RegExp(selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ' \\{([^}]*)\\}'))?.[1] ?? ''

test('IMP-031 (2) 포트폴리오 항목 편집 창: 닫기 ×와 글 입력·선택 상자·버튼이 44px이다', () => {
  const view = sfc('views/work/CareerDocsView.vue')
  // 옛 창에 걸던 화면 전용 규칙은 TbModal이 대신한다. 닫기 ×는 TbIconButton(가로세로 --hit-min), 켜기 스위치는 제외한다
  assert.match(read('design-system/components/TbModal.vue'), /\.tb-modal \.tb-modal-body button:not\(\.toggle\) \{ min-width: var\(--hit-min\); min-height: var\(--hit-min\); \}/)
  assert.match(components, /\.input-field :is\(input, select, textarea\) \{[^}]*min-height: var\(--input-height\)/)
  const editor = view.slice(view.indexOf('<TbModal v-if="portfolioEditor"'))
  assert.match(editor.slice(0, editor.indexOf('</TbModal>')), /<label class="input-field">/)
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

// 최종 리뷰(I4·I3): 옛 글자 버튼(.button-text·button.review, 40px)과 단독 스위치(.toggle 40×24)의 눌림 영역
const components = read('design-system/components.css')
test('터치 기기에서는 옛 글자 버튼도 --hit-min 높이다(지역 규칙보다 앞서게 :root로 올린다)', () => {
  const touch = blocks('@media (hover: none), (pointer: coarse)', components)
  assert.match(touch, /:root :is\(\.button-text, button\.review, \.kanban-add\) \{ min-height: var\(--hit-min\); \}/)
})
test('개편 화면이 새로 쓰거나 고친 글자 버튼은 포인터와 상관없이 44px(TbButton ghost)이다', () => {
  const home = read('views/home/HomeView.vue'), daily = read('views/planner/PlannerDailyView.vue'), dday = read('views/home/DdayView.vue')
  assert.match(home, /<TbButton variant="ghost" size="dense" @click="dismissPersonaHint">\{\{ tr\('닫기'\) \}\}<\/TbButton>/)
  assert.match(home, /<TbButton variant="ghost" size="dense" :disabled="visibleWidgets\[0\]\?\.id === w\.id" :aria-label="tr\('\{name\} 앞으로 이동'[^"]*" @click="shiftWidget\(w\.id, -1\)">\{\{ tr\('앞으로'\) \}\}<\/TbButton>/)
  assert.match(home, /<TbButton variant="ghost" size="dense" :disabled="visibleWidgets\[visibleWidgets\.length - 1\]\?\.id === w\.id" :aria-label="tr\('\{name\} 뒤로 이동'[^"]*" @click="shiftWidget\(w\.id, 1\)">\{\{ tr\('뒤로'\) \}\}<\/TbButton>/)
  assert.match(daily, /<TbButton v-if="recordError" variant="ghost" size="dense" :disabled="recordBusy" @click="refreshRecords">\{\{ tr\('서버 기록 다시 확인'\) \}\}<\/TbButton>/)
  assert.match(daily, /<TbButton v-if="session\.userId" variant="ghost" size="dense" @click="rescheduling = true">\{\{ tr\('계획이 밀렸나요\?'\) \}\}<\/TbButton>/)
  assert.match(dday, /<TbButton variant="ghost" size="dense" to="\/events\/dday">\{\{ tr\('표로 관리'\) \}\}<\/TbButton>/)
  for (const [name, file] of [['home', home], ['daily', daily], ['dday', dday]]) assert.doesNotMatch(file, /class="(button-text|review)"[^>]*>\{\{ tr\('(닫기|앞으로|뒤로|서버 기록 다시 확인|계획이 밀렸나요\?|표로 관리)'\)/, name)
  // TbButton dense는 보이는 높이가 36이어도 눌림 영역은 --hit-min이다(정밀 포인터·840 이상에서만 dense)
  assert.match(read('design-system/components/TbButton.vue'), /\.tb-button\[data-size="dense"\]::before \{ content: ""; position: absolute; left: 0; right: 0; top: 50%; height: var\(--hit-min\)/)
})
test('단독 스위치(button.toggle)는 보이는 40×24를 두고 눌림 영역만 --hit-min으로 넓힌다', () => {
  assert.match(components, /button\.toggle \{ position: relative; \}/)
  assert.match(components, /button\.toggle::before \{ content: ""; position: absolute; left: 50%; top: 50%; width: max\(100%, var\(--hit-min\)\); height: max\(100%, var\(--hit-min\)\); transform: translate\(-50%, -50%\); \}/)
  // 넓힌 곳: 알림·메뉴·자동화·위젯 설정, 갓생 리포트, 포트폴리오 첨부, 경력 문서. 모두 <button role="switch" class="toggle">이다
  const sites = ['views/settings/SettingsNotificationsView.vue', 'views/settings/SettingsMenuView.vue', 'views/settings/SettingsAutomationView.vue', 'views/settings/SettingsWidgetsView.vue', 'views/stats/StatsGodlifeView.vue', 'components/PortfolioAttachmentPanel.vue', 'views/work/CareerDocsView.vue']
  for (const f of sites) assert.match(read(f), /<button[^>]*\brole="switch"[^>]*\bclass="toggle"|<button[\s\S]{0,200}?class="toggle"/, f)
})

test('IMP-046 (6) 공용 거르기 칩과 "사용법" 단추: 터치 기기에서만 --hit-min 높이로 키우고, 마우스에서는 36px·원래 높이 그대로다', () => {
  const tokens = read('design-system/tokens.css')
  // 칩 높이는 --tab-height 하나로 정한다. 보이지 않는 영역을 덧대면 이웃과 겹칠 수 있어 실제 높이를 키운다(묶음 안 간격은 IMP-051 (6)부터 8px)
  assert.match(blocks('@media (hover: none), (pointer: coarse)', tokens), /:root \{ --tab-height: var\(--hit-min\); \}/)
  assert.equal(tokens.match(/--tab-height: 36px;/g)?.length, 1)
  assert.match(components, /:is\(\.segmented-tab, \.tabs, \.filter, \.compose-tabs\) > button \{\s*min-height: var\(--tab-height\)/)
  const touch = blocks('@media (hover: none), (pointer: coarse)', components)
  assert.match(touch, /:is\(\.segmented-tab, \.tabs, \.filter, \.compose-tabs\) > button \{ min-width: var\(--hit-min\); \}/)
  assert.match(touch, /:root \.help-btn \{ min-height: var\(--hit-min\); \}/)
  assert.doesNotMatch(css.match(/\.help-btn\{[^}]*\}/)[0], /min-height/)
})

// DESIGN.md 입력 규칙(1px --c-line-strong·--r-6·44px·16px 이상). .input-field가 앞의 셋을 주므로 화면 CSS가 덮지 않아야 한다
test('IMP-064 (4) 채팅 검색과 공개 링크의 입력은 공용 .input-field 모양이고 글자는 16px이다', () => {
  const chat = sfc('features/chat/views/ChatWorkspace.vue'), chatCss = read('features/chat/styles/chat.css'), link = sfc('components/PortfolioLinkPanel.vue')
  for (const model of ['query', 'messageQuery']) assert.match(chat, new RegExp(`<label[^>]*class="[^"]*\\binput-field\\b[^"]*"[^>]*><span class="chat-sr">[^\\n]*?</span><input v-model="${model}"`), model)
  for (const name of ['chat-search', 'chat-message-search']) {
    for (const [, body] of chatCss.matchAll(new RegExp(`\\.${name} input\\s*\\{([^}]*)\\}`, 'g'))) assert.doesNotMatch(body, /border|background|padding|font-size/, name)
  }
  assert.match(rule(chatCss, '.chat-workspace :is(.chat-search, .chat-message-search) input'), /font-size: var\(--t-body-size\)/)
  // 초점 링은 전역과 같은 2px·간격 2px이다
  assert.match(chatCss, /:focus-visible \{ outline: 2px solid var\(--color-accent\); outline-offset: 2px; \}/)
  assert.match(link, /<label class="input-field">\{\{ tr\('묶음에서 고르기'\) \}\}\s*<select v-model="bundleId">/)
  assert.match(link, /class="input-field portfolio-days">\{\{ tr\('열어 둘 기간'\) \}\}<select/)
  assert.match(link, /class="input-field portfolio-days">\{\{ tr\('비밀번호\(선택\)'\) \}\}<input/)
  assert.match(link, /<span class="input-field"><input :value="created\.href"/)
  assert.match(rule(link, '.portfolio-links .input-field :is(input, select)'), /font-size: var\(--t-body-size\)/)
})

test('IMP-098 작은 단추는 보이는 크기를 두고 눌리는 범위만 넓힌다', () => {
  assert.match(css, /\.persona-hint \.inline-link\)::after\{[^}]*height:max\(100%,44px\)/)
  assert.match(css, /\.wbs-caret::after\{[^}]*width:max\(100%,24px\)/)
})

test('IMP-098 글자색은 흐리게 하지 않고 토큰으로 정하며, 접기 단추는 이름과 펼침 상태를 알린다', () => {
  assert.doesNotMatch(read('views/planner/PlannerMonthlyView.vue'), /heat-out[^{]*\{[^}]*opacity/)
  assert.match(css, /\.month-heat \.cell\.heat-l1\{[^}]*color:var\(--color-foreground\)/)
  assert.match(css, /\.month-heat \.cell\.heat-l2\{[^}]*color:var\(--color-on-data\)/)
  const caret = read('views/work/WbsView.vue').match(/<button[^\n]*class="wbs-caret"[^\n]*/)[0]
  assert.match(caret, /:aria-expanded=/)
  assert.match(caret, /하위 작업/)
})
