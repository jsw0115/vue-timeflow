// 자동화 설정: 규칙 탭에는 안내와 규칙 목록이 함께, AI 연동 탭에는 AI 항목만 나오는지 검사한다.
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createSSRApp, h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { startSsr, stopSsr, load } from './helpers/ssr.mjs'

before(startSsr)
after(stopSsr)
async function openTab(tab) {
  const component = (await load('views/settings/SettingsAutomationView.vue')).default
  const app = createSSRApp({ render: () => h(component) })
  app.mixin({ created() { if (this.$.type === component) this.$.setupState.tab = tab } })
  const html = await renderToString(app)
  const { automationsByDomain } = await load('store/automations.js')
  const { AI_FEATURES } = await load('store/aiSettings.js')
  const groups = automationsByDomain()
  return { html, rules: Object.values(groups).flat(), domains: Object.keys(groups), features: AI_FEATURES }
}
const NOTE = '자동화 규칙은 켜고 끈 상태만 이 브라우저에 남아요'
const switches = (html) => [...html.matchAll(/role="switch"[^>]*aria-label="([^"]+)"/g)].map((m) => m[1])

test('규칙 탭: 안내와 모든 규칙 스위치가 함께 나온다', async () => {
  const { html, rules, domains } = await openTab('rules')
  assert.ok(html.includes(NOTE))
  assert.deepEqual(switches(html), rules.map((rule) => rule.title))
  for (const domain of domains) assert.ok(html.includes(`<div class="section-label">${domain}</div>`), domain)
})
test('AI 연동 탭: AI 항목만 나오고 규칙과 규칙 안내는 없다', async () => {
  const { html, features } = await openTab('ai')
  assert.ok(!html.includes(NOTE))
  assert.deepEqual(switches(html), features.map((feature) => feature.title))
})
