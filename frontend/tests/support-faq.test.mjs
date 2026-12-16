// 고객지원 FAQ(DEC-32)의 데이터(근거·빈 답 없음)와 화면(열고 닫는 질문 목록)을 실제 SFC 블록을 잘라 그려 검사한다.
// 한계: SSR이라 클릭은 못 누른다. 그래서 열림 값별로 그려 aria-expanded·hidden이 따라가는지 보고, 클릭이 로컬 값만 바꾸는지는 소스 식으로 본다. 브라우저 확인은 따로 한다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { FAQ } from '../src/features/support/faq.mjs'
import { EN } from '../src/features/i18n/dictionary.mjs'

const VIEW = readFileSync(new URL('../src/views/settings/SettingsSupportView.vue', import.meta.url), 'utf8')
const tr = (text) => text
const render = (template, setup) => renderToString(createSSRApp({ template: `<div class="wrap">${template}</div>`, setup: () => ({ tr, ...setup }) }))
const faqBlock = () => {
  const from = VIEW.indexOf('<div class="faq-list"')
  assert.ok(from >= 0, 'SettingsSupportView에서 faq-list 블록을 못 찾음')
  const end = VIEW.indexOf('<div class="section-label" id="support-inquiry">', from)
  assert.ok(end > from, '1:1 문의 제목 앞에서 FAQ 블록이 끝나야 한다')
  return VIEW.slice(from, end)
}
const renderFaq = (openFaq) => render(faqBlock(), { FAQ, openFaq })
const buttons = (html) => [...html.matchAll(/<button([^>]*)>/g)].map(([, a]) => ({ type: a.match(/type="([^"]*)"/)?.[1], expanded: a.match(/aria-expanded="([^"]*)"/)?.[1], controls: a.match(/aria-controls="([^"]*)"/)?.[1], id: a.match(/\sid="([^"]*)"/)?.[1] }))
const panels = (html) => [...html.matchAll(/<div([^>]*role="region"[^>]*)>/g)].map(([, a]) => ({ id: a.match(/\sid="([^"]*)"/)?.[1], hidden: /\shidden(=|\s|$)/.test(a), labelledby: a.match(/aria-labelledby="([^"]*)"/)?.[1] }))

test('FAQ는 5~7개이고 id가 겹치지 않으며 질문·답·근거가 모두 비어 있지 않다', () => {
  assert.ok(FAQ.length >= 5 && FAQ.length <= 7, `개수 ${FAQ.length}`)
  assert.equal(new Set(FAQ.map((f) => f.id)).size, FAQ.length)
  for (const f of FAQ) {
    for (const key of ['id', 'question', 'answer', 'source']) assert.ok(typeof f[key] === 'string' && f[key].trim(), `${f.id}: ${key}`)
    assert.match(f.id, /^[a-z][a-z0-9-]*$/, `${f.id}는 요소 id에 쓰이므로 영문 소문자·숫자·하이픈`)
  }
})

test('FAQ 답은 지키지 못할 약속(기한·환불·유예 날짜)을 쓰지 않는다', () => {
  for (const f of FAQ) assert.doesNotMatch(f.answer, /30일|7일|즉시 삭제|환불|영업일|24시간|48시간/, f.id)
})

test('FAQ 글은 모두 영어 사전에 있다(tr에 변수로 넘겨 소스 검사가 못 잡는 글)', () => {
  const missing = FAQ.flatMap((f) => [f.question, f.answer]).filter((ko) => !(ko in EN))
  assert.deepEqual(missing, [])
})

test('질문은 button(type=button)이고 aria-expanded가 열림과 같이 바뀌며 aria-controls가 있는 패널 id를 가리킨다', async () => {
  for (const open of [{}, { [FAQ[0].id]: true }, { [FAQ[1].id]: true, [FAQ[3].id]: true }, Object.fromEntries(FAQ.map((f) => [f.id, true]))]) {
    const html = await renderFaq(open)
    const bs = buttons(html)
    const ps = panels(html)
    assert.equal(bs.length, FAQ.length)
    assert.equal(ps.length, FAQ.length)
    FAQ.forEach((f, i) => {
      const isOpen = Boolean(open[f.id])
      assert.equal(bs[i].type, 'button')
      assert.equal(bs[i].expanded, isOpen ? 'true' : 'false', `${f.id} aria-expanded`)
      const panel = ps.find((p) => p.id === bs[i].controls)
      assert.ok(panel, `${f.id}: aria-controls=${bs[i].controls}가 가리키는 패널이 없음`)
      assert.equal(panel.hidden, !isOpen, `${f.id} 패널 hidden`)
      assert.equal(panel.labelledby, bs[i].id, `${f.id} 패널은 질문 버튼 이름을 쓴다`)
    })
    assert.equal(new Set(ps.map((p) => p.id)).size, FAQ.length, '패널 id는 겹치지 않는다')
  }
})

test('닫힌 항목의 답은 hidden 패널 안에 있고 질문 글은 버튼 안에, 열림 표시는 색이 아닌 글자(+/−)로도 바뀐다', async () => {
  const closed = await renderFaq({})
  const opened = await renderFaq({ [FAQ[0].id]: true })
  for (const f of FAQ) assert.ok(closed.includes(f.question), f.id)
  assert.match(closed, /faq-mark[^>]*>\+</)
  assert.match(opened, /faq-mark[^>]*>−</)
  assert.equal([...opened.matchAll(/faq-mark[^>]*>−</g)].length, 1)
})

test('클릭은 화면 안 로컬 값(openFaq)만 바꾸고, 여러 항목이 동시에 열릴 수 있으며 저장·서버 호출이 없다', () => {
  const block = faqBlock()
  assert.ok(block.includes('@click="openFaq[item.id] = !openFaq[item.id]"'))
  assert.match(VIEW, /const openFaq = reactive\(\{\}\)/)
  assert.doesNotMatch(block, /client\.|apiRequest|localStorage/)
})

test('FAQ 블록에는 1:1 문의 영역이 들어 있지 않고, 로그인 여부와 상관없이 보인다(v-if 없음)', () => {
  const block = faqBlock()
  for (const word of ['support-inquiry', 'support-form', 'radiogroup', '문의하기', 'signedIn']) assert.ok(!block.includes(word), word)
  assert.doesNotMatch(block, /\sv-if=|\sv-else/)
  const faqAt = VIEW.indexOf('<div class="faq-list"')
  assert.ok(faqAt > VIEW.indexOf("tr('자주 묻는 질문')") && faqAt < VIEW.indexOf('id="support-inquiry"'))
})
