// 사용자 문의 화면의 유형 선택(radiogroup)·버그 제보 안내·내 문의 유형 이름표를 소스에서 잘라 실제로 그려 검사한다(DEC-29).
// 화면은 소스에서 잘라 낸 블록(유형 선택 radiogroup, 내용 칸+안내, 내 문의 행)만 그린다. 값(draft·ticket)만 시험이 setup으로 준다.
// 한계: 블록 추출은 시작 문자열부터 첫 닫는 태그까지라 그 안에 같은 태그가 중첩되면 시험을 고쳐야 한다. 라우터·서버 호출은 불러오지 않는다.
// 스크립트의 ref 연결(초안 초기값·보내기 성공 뒤 초기화·안내 대체값)은 SSR이 실행하지 못해 소스 줄이 정확히 한 번 있는지만 본다(클릭·초기화가 실제로 일어나는지는 브라우저 확인이 증거).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { radioKeys } from '../src/utils/radioKeys.mjs'
import { TICKET_CATEGORIES, categoryLabel, categoryOf, emptyDraft, stageLabel, statusLabel, statusOf } from '../src/features/support/tickets.mjs'

const VIEW = readFileSync(new URL('../src/views/settings/SettingsSupportView.vue', import.meta.url), 'utf8')
const tr = (text) => text
const ids = ['GENERAL', 'BUG', 'IMPROVEMENT']
const cut = (startRe, endTag) => {
  const from = VIEW.search(startRe)
  assert.ok(from >= 0, `SettingsSupportView에서 ${startRe} 블록을 못 찾음`)
  return VIEW.slice(from, VIEW.indexOf(endTag, from) + endTag.length)
}
const render = (template, setup) => renderToString(createSSRApp({ template: `<div class="wrap">${template}</div>`, setup: () => ({ tr, ...setup }) }))

// ---- 유형 선택 묶음 ----
const TYPE_START = /<div class="[^"]*type-row[^"]*" role="radiogroup"/
const renderTypes = async (category) => {
  const block = cut(TYPE_START, '</div>')
  const html = await render(block, { draft: { category }, TICKET_CATEGORIES })
  return {
    block,
    group: html.match(/<div class="(?!wrap)[^>]*>/)?.[0] ?? '',
    items: [...html.matchAll(/<button([^>]*)>([\s\S]*?)<\/button>/g)].map(([, attrs, text]) => ({
      text: text.replace(/<[^>]*>/g, '').trim(),
      role: attrs.match(/role="([^"]*)"/)?.[1],
      checked: attrs.match(/aria-checked="([^"]*)"/)?.[1],
      tabindex: attrs.match(/tabindex="([^"]*)"/)?.[1],
      selected: /class="[^"]*\bselected\b/.test(attrs),
      type: attrs.match(/type="([^"]*)"/)?.[1],
    })),
  }
}

test('유형 선택은 radiogroup+이름이고 선택에 따라 aria-checked·.selected·tabindex가 바뀐다', async () => {
  for (const [i, id] of ids.entries()) {
    const { block, group, items } = await renderTypes(id)
    assert.match(group, /role="radiogroup"/)
    assert.ok(group.includes('aria-label="문의 유형"'), group)
    assert.match(block.match(/^<div[^>]*>/)[0], /@keydown="radioKeys"/)
    assert.ok(block.includes('@click="draft.category = c.id"'), '클릭은 로컬 draft.category만 바꾼다')
    assert.deepEqual(items.map((b) => b.text), ['일반 문의', '버그 제보', '개선 요청'])
    items.forEach((b, j) => {
      assert.equal(b.type, 'button')
      assert.equal(b.role, 'radio')
      assert.equal(b.checked, j === i ? 'true' : 'false', `${id}: ${j}번 aria-checked`)
      assert.equal(b.selected, j === i, `${id}: ${j}번 .selected`)
      assert.equal(b.tabindex, j === i ? '0' : '-1', `${id}: ${j}번 tabindex`)
    })
  }
})

test('유형 선택 화살표 키: 다음·이전 항목을 고르고 양 끝에서 돌아가며 Tab 정지점이 따라간다', async () => {
  for (const [key, step] of [['ArrowRight', 1], ['ArrowDown', 1], ['ArrowLeft', -1], ['ArrowUp', -1]]) {
    for (let from = 0; from < ids.length; from++) {
      let current = ids[from]
      const log = []
      const items = ids.map((id, j) => ({ focus: () => log.push(`focus ${j}`), click: () => { current = id; log.push(`click ${j}`) } }))
      radioKeys({ key, target: items[from], currentTarget: { querySelectorAll: () => items }, preventDefault: () => log.push('prevent') })
      const to = (from + step + ids.length) % ids.length
      assert.deepEqual(log, ['prevent', `focus ${to}`, `click ${to}`], `${key} ${from}`)
      const { items: after } = await renderTypes(current)
      assert.deepEqual(after.map((b) => [b.checked, b.tabindex]), ids.map((_, j) => (j === to ? ['true', '0'] : ['false', '-1'])), `${key} ${from} 다시 그림`)
    }
  }
})

// ---- 내용 칸 안내 ----
const renderBody = async (category) => {
  const current = TICKET_CATEGORIES.find((c) => c.id === category)
  const html = await render(cut(/<label>\{\{ tr\('내용'\) \}\}/, '</p>'), { draft: { body: '', category }, current })
  return { placeholder: html.match(/<textarea[^>]*placeholder="([^"]*)"/)?.[1] ?? '', describedby: html.match(/<textarea[^>]*aria-describedby="([^"]*)"/)?.[1], hintId: html.match(/<p[^>]*id="([^"]*)"/)?.[1], hint: html.match(/<p[^>]*>([\s\S]*?)<\/p>/)?.[1] ?? '' }
}

test('버그 제보를 고르면 안내와 placeholder가 "무엇을 하다가 → 어떤 일이 생겼는지 → 기대한 결과" 순서이고, 다른 유형은 짧은 안내만 보인다', async () => {
  const ordered = (text) => { const at = ['무엇을 하다가', '어떤 일이 생겼는지', '기대한 결과'].map((word) => text.indexOf(word)); return at.every((n, i) => n >= 0 && (i === 0 || n > at[i - 1])) }
  const bug = await renderBody('BUG')
  assert.ok(ordered(bug.hint), bug.hint)
  assert.ok(ordered(bug.placeholder.replaceAll('&#10;', '\n')), bug.placeholder)
  for (const id of ['GENERAL', 'IMPROVEMENT']) {
    const other = await renderBody(id)
    assert.ok(other.hint.length > 0 && other.hint.length < bug.hint.length, `${id} 안내는 짧다: ${other.hint}`)
    assert.doesNotMatch(other.hint + other.placeholder, /무엇을 하다가|기대한 결과/)
    assert.notEqual(other.placeholder, bug.placeholder)
  }
  for (const id of ids) { const r = await renderBody(id); assert.ok(r.hintId && r.describedby === r.hintId, `${id}: textarea가 안내와 연결됨`) }
})

test('안내가 본문을 채우거나 전송 형식을 바꾸지 않는다: 본문은 body 한 칸이고 초안은 제목·내용·유형·정보 스위치뿐이다', () => {
  assert.equal([...VIEW.matchAll(/<textarea/g)].length, 1)
  assert.deepEqual(Object.keys(emptyDraft()).sort(), ['body', 'category', 'includeInfo', 'title'])
  assert.doesNotMatch(VIEW, /draft\.value\.body\s*=|draft\.body\s*=/)
  // 스크립트 쪽 연결(SSR이 그리지 못하는 부분)은 소스 줄이 정확히 한 번 있는지만 본다. 줄을 지우거나 바꾸면 여기서 실패한다.
  const once = (re) => assert.equal(VIEW.match(new RegExp(re.source, 'g'))?.length, 1, `SettingsSupportView 스크립트에 ${re} 줄이 정확히 한 번 있어야 함`)
  once(/const draft = ref\(emptyDraft\(\)\)/) // 처음 초안과 유형(일반 문의)
  once(/draft\.value = emptyDraft\(\)/) // 보내기 성공 뒤 초안·유형 초기화
  once(/const current = computed\(\(\) => TICKET_CATEGORIES\.find\(\(c\) => c\.id === draft\.value\.category\) \?\? TICKET_CATEGORIES\[0\]\)/) // 안내·placeholder의 대체값
})

// ---- 내 문의 목록 ----
const renderRow = async (ticket) => {
  const html = await render(cut(/<div class="support-row">/, '</div>'), { ticket, stageLabel, statusLabel, statusOf, categoryLabel, categoryOf })
  return [...html.matchAll(/<span([^>]*class="[^"]*\btag\b[^"]*"[^>]*)>([\s\S]*?)<\/span>/g)].map(([, attrs, text]) => ({ attrs, text: text.trim() }))
}

test('내 문의 행은 유형 이름표(categoryLabel)와 상태 이름표를 둘 다 보이고, 유형 이름표만 윤곽 클래스로 구분한다', async () => {
  const cases = [[{ category: 'BUG', status: 'ANSWERED' }, '버그 제보', '답변 완료'], [{ category: 'IMPROVEMENT' }, '개선 요청', '접수'], [{ category: 'GENERAL', status: 'HOLD' }, '일반 문의', '보류'], [{ category: 'legacy' }, '일반 문의', '접수'], [{}, '일반 문의', '접수']]
  for (const [ticket, type, status] of cases) {
    const tags = await renderRow({ id: 't', title: '제목', ...ticket })
    assert.equal(tags.length, 2, JSON.stringify(ticket))
    const typeTag = tags.find((t) => /tag-type/.test(t.attrs))
    const statusTag = tags.find((t) => /data-status/.test(t.attrs))
    assert.equal(typeTag?.text, type, JSON.stringify(ticket))
    assert.equal(statusTag?.text, status, JSON.stringify(ticket))
    assert.notEqual(typeTag, statusTag)
  }
  // 단계가 있으면 상태 옆에 이름을 보인다
  assert.deepEqual((await renderRow({ id: 't', title: '제목', category: 'BUG', status: 'IN_PROGRESS', stage: 'FIXING' })).map((tag) => tag.text), ['버그 제보', '처리 중', '수정 중'])
  assert.match(VIEW, /\.tag-type\s*\{[^}]*border:\s*1px solid var\(--color-control-border\)/, '색만이 아니라 테두리 모양으로도 구분')
})

test('로그인 안내·실패 문구는 그대로다(FAQ 자리 세 줄은 Task 3에서 support-faq 목록으로 바뀜)', () => {
  assert.ok(VIEW.includes('문의를 보내지 못했어요. 쓴 내용은 그대로 두었으니 다시 시도해 주세요.'))
})

// 브라우저 확인(Task 5)에서 영어 화면 390·320px에 세 열이 좁아 "Improvement"가 단어 중간에서 끊겼다.
// scoped CSS는 SSR로 그릴 수 없어 소스로 본다: 세 열 덮어쓰기는 공용 .policy-row가 한 열로 접히는 839.98px(T9 전 760px) 위에만 건다.
test('유형 선택 세 열은 839.98px 이하에서 공용 한 열 규칙을 덮어쓰지 않는다', () => {
  const style = VIEW.slice(VIEW.indexOf('<style scoped>'))
  const threeCols = [...style.matchAll(/\.type-row\s*\{[^}]*grid-template-columns:\s*repeat\(3/g)]
  assert.equal(threeCols.length, 1)
  const before = style.slice(0, threeCols[0].index)
  assert.match(before, /@media\s*\(min-width:\s*840px\)\s*\{[^}]*$/, '세 열 규칙이 min-width 840px 미디어 쿼리 안에 있어야 함')
  // 공용 한 열 규칙과 경계가 맞물린다(839.98 이하 한 열, 840 이상 세 열)
  assert.match(readFileSync(new URL('../src/interaction.css', import.meta.url), 'utf8'), /@media\(max-width:839\.98px\) \{(?:(?!@media)[\s\S])*?\.policy-row, \.memo-grid \{ grid-template-columns: minmax\(0,1fr\); \}/)
})
