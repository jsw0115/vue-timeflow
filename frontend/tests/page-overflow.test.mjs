// 문서가 화면보다 길어지거나 화면이 옆으로 밀리게 하던 CSS와 근무 기록의 체크 줄을 정적으로 검사한다(IMP-074 (7)(8)(9)).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import postcss from 'postcss'
import { parse } from '@vue/compiler-sfc'

/** 선택자에 걸린 선언. 뒤에 온 값이 이긴다. media가 있으면 그 조건 안의 값도 겹쳐 읽는다. */
function style(file, selector, media) {
  const source = readFileSync(new URL('../src/' + file, import.meta.url), 'utf8')
  const css = file.endsWith('.vue') ? parse(source).descriptor.styles.map((s) => s.content).join('\n') : source
  const out = {}
  postcss.parse(css).walkRules((rule) => {
    const condition = rule.parent.type === 'atrule' ? rule.parent.params.replace(/\s/g, '') : ''
    if (rule.selectors.includes(selector) && (!condition || condition === media)) rule.walkDecls((d) => { out[d.prop] = d.value })
  })
  return out
}

test('스크롤하는 본문이 화면 읽기용 글자의 위치 기준이다', () => {
  // 위치 기준이 본문 밖이면 .sr-only(absolute)가 본문 스크롤에 잘리지 않고 문서를 그 자리까지 늘린다
  assert.equal(style('design-system/components.css', '.sr-only').position, 'absolute')
  assert.equal(style('design-system/layout.css', '.app-shell > main').position, 'relative')
})

test('글자 입력이 든 자리는 입력의 고유 폭만큼 벌어지지 않는다', () => {
  // Android 웹뷰는 글자 입력의 고유 폭이 332px이라, 열을 정하지 않은 grid(auto 트랙)가 화면보다 넓어진다
  for (const [file, selector] of [
    ['styles.css', '.list-filter'], ['views/planner/PlannerDailyView.vue', '.record-bar'], ['components/DocumentVersionPanel.vue', '.version-form label'],
    ['views/home/HomeView.vue', '.today-side'], ['components/AccountAddressBook.vue', '.address-search'],
  ]) {
    const rule = style(file, selector)
    assert.equal(rule.display, 'grid', selector)
    assert.match(rule['grid-template-columns'] ?? '(정하지 않음)', /^minmax\(0,\s*1fr\)$/, selector)
  }
  // grid가 아닌 두 곳은 입력이나 그 묶음이 줄어들 수 있어야 한다
  assert.equal(style('views/work/CareerDocsView.vue', '.cover-letter input')['max-width'], '100%')
  assert.equal(style('components/worklog/WorkLogDay.vue', '.worklog-times')['min-width'], '0')
})

test('근무 기록의 체크 줄은 좁은 화면에서 글자가 두 줄이 돼도 상자 하나로 그린다', () => {
  // display가 inline이면 테두리와 안쪽 여백이 줄마다 잘려 그려진다
  assert.equal(style('interaction.css', '.work-records > .check-field', '(max-width:839.98px)').display, 'inline-flex')
})
