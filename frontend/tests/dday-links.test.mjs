// D-Day 상세의 목록 링크가 Tab으로 갈 수 있는 href 링크로 그려지는지 검사한다(IMP-080 ⑲). 떠날 때 묻는 동작은 conflict-save-delete.test.mjs가 본다.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { render, startSsr, stopSsr } from './helpers/ssr.mjs'

before(startSsr)
after(stopSsr)

const link = (text) => new RegExp(`<a[^>]*href="/dday"[^>]*>(<!--\\[-->)?${text}(<!--\\]-->)?</a>`)

test('D-Day 상세: 위 경로의 D-Day는 목록으로 가는 href 링크다', async () => {
  assert.match(await render('views/home/DdayDetailView.vue', {}, '/dday/1'), link('D-Day'))
})

test('D-Day 상세: 항목이 없을 때의 "목록으로 돌아가기"도 href 링크다', async () => {
  const html = await render('views/home/DdayDetailView.vue', {}, '/dday/none')
  assert.match(html, link('D-Day'))
  assert.match(html, link('목록으로 돌아가기'))
})
