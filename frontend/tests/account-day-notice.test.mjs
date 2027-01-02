// 계정 정보(프로필)를 못 불러왔을 때의 안내와 다시 불러오기 버튼이 세 화면에 붙었는지 검사한다(PR-09 후속 6, IMP-041 (a)(c-5), DEC-95·DEC-96).
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import vue from '@vitejs/plugin-vue'
import { EN } from '../src/features/i18n/dictionary.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const read = (path) => readFileSync(new URL('../src/' + path, import.meta.url), 'utf8')
const cache = new Map()
const originalStorage = globalThis.localStorage
globalThis.localStorage = { getItem: k => cache.get(k) ?? null, setItem: (k, v) => cache.set(k, String(v)), removeItem: k => cache.delete(k) }
let server
before(async () => { server = await createServer({ root, configFile: false, plugins: [vue()], server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' }) })
after(async () => { await server?.close(); if (originalStorage === undefined) delete globalThis.localStorage; else globalThis.localStorage = originalStorage })

async function atInstant(iso, run) {
  const RealDate = Date
  globalThis.Date = class extends RealDate { constructor(...args) { super(...(args.length ? args : [iso])) } }
  try { return await run() } finally { globalThis.Date = RealDate }
}

test('AccountDayNotice는 로그인했고 계정 정보가 실패했을 때만 원인과 다시 불러오기를 보이고, 성공하면 포커스를 안내로 옮긴다', () => {
  assert.ok(existsSync(new URL('../src/components/AccountDayNotice.vue', import.meta.url)), '컴포넌트 파일이 있다')
  const source = read('components/AccountDayNotice.vue')
  assert.match(source, /session\.userId/, '로그아웃(시연) 화면에는 보이지 않는다')
  assert.match(source, /dayBoundary\.state\.status === 'error'/)
  assert.match(source, /dayBoundary\.load\(\)/, '다시 불러오기는 dayBoundary.load()를 부른다')
  assert.match(source, /class="input-field-help"[^>]*:data-state="done \? undefined : 'error'"/, 'DayBoundarySettings와 같은 오류 표시')
  assert.match(source, /class="button-secondary"/)
  assert.match(source, /aria-busy/, '불러오는 동안 aria-busy')
  assert.match(source, /aria-disabled/, '비활성화는 포커스를 잃지 않게 aria-disabled로 한다')
  assert.match(source, /role="status"/)
  assert.match(source, /tabindex="-1"/, '버튼이 사라져도 포커스를 받을 감싼 요소')
  assert.match(source, /\.focus\(\)/, '성공 뒤 안내 요소로 포커스를 옮긴다')
  assert.match(source, /document\.activeElement/, '불러오는 사이 다른 곳으로 옮긴 포커스는 빼앗지 않는다')
  assert.match(source, /root\.value\??\.contains\(active\)|root\.value\.contains\(document\.activeElement\)/)
  assert.match(source, /document\.body/, '포커스가 body로 떨어질 때만 옮긴다')
  assert.doesNotMatch(source, /#[0-9a-fA-F]{3,8}\b/, '임의 색을 쓰지 않는다')
})

test('세 화면에 안내가 붙는다: 루틴 목록, 홈 오늘의 루틴, 새 글 작성의 루틴 시작일', () => {
  const routines = read('views/routines/RoutineListView.vue')
  assert.match(routines, /import AccountDayNotice/)
  assert.ok(routines.indexOf('<AccountDayNotice') > 0 && routines.indexOf('<AccountDayNotice') < routines.indexOf('routineStore.notice.message || actionMessage'), '기존 안내 줄 위에 둔다')
  const home = read('views/home/HomeView.vue')
  assert.match(home, /import AccountDayNotice/)
  assert.match(home, /<AccountDayNotice[^>]*\/>[\s\S]{0,400}routineStore\.notice\.message/, '홈도 차단 문구를 보인다')
  assert.ok(home.indexOf('<AccountDayNotice') < home.indexOf('v-for="item in todayRoutines"'), '오늘 루틴 체크 목록 위에 둔다')
  const composer = read('components/PostComposer.vue')
  assert.match(composer, /import AccountDayNotice/)
  assert.match(composer, /<AccountDayNotice[^>]*:id=/, '시작일 입력과 aria-describedby로 잇는다')
  assert.match(composer, /:aria-describedby="startNotice\?\.shown \? startNoticeId : undefined"/, '안내가 보일 때만 잇는다')
  assert.match(composer, /계정 기준 오늘을 확인하지 못해 이 기기의 날짜를 넣었어요\. 시작일이 맞는지 확인해 주세요\./)
})

test('IMP-041 (e-2): 낭독 영역에는 글만 두고 다시 불러오기 단추는 밖에 둔다', async () => {
  const { session } = await server.ssrLoadModule('/src/features/auth/session.js')
  const { dayBoundary } = await server.ssrLoadModule('/src/features/records/dayBoundary.mjs')
  const { renderToString } = await import('vue/server-renderer')
  const { createSSRApp } = await import('vue')
  const Notice = (await server.ssrLoadModule('/src/components/AccountDayNotice.vue')).default
  session.userId = 'u-notice'
  Object.assign(dayBoundary.state, { status: 'error' })
  try {
    const html = await renderToString(createSSRApp(Notice))
    assert.equal(html.match(/role="status"/g).length, 1)
    assert.match(html, /<p[^>]*role="status"[^>]*>[^<]*계정 정보\(시간대·하루 시작 시각\)를 불러오지 못해[^<]*<\/p>/)
    assert.match(html, /^<div[^>]*tabindex="-1"/)
  } finally { session.userId = ''; Object.assign(dayBoundary.state, { status: 'idle' }) }
})

test('PostComposer는 계정 정보 상태가 ready가 되면 손대지 않은 시작일만 계정 오늘로 다시 맞춘다', () => {
  const composer = read('components/PostComposer.vue')
  assert.match(composer, /watch\(\(\) => dayBoundary\.state\.status, status => \{ if \(status === 'ready'\) pristine = syncPristine\(drafts, pristine, routineStart, kept\) \}\)/)
})

test('새 문구는 영어 사전에 있다', () => {
  for (const ko of [
    '계정 정보(시간대·하루 시작 시각)를 불러오지 못해 계정 기준 오늘을 확인할 수 없어요.',
    '계정 정보를 불러왔어요.',
    '불러오는 중',
    '다시 불러오기',
    '계정 기준 오늘을 확인하지 못해 이 기기의 날짜를 넣었어요. 시작일이 맞는지 확인해 주세요.',
    '계정 정보를 불러오지 못해 오늘 완료를 저장하지 않았어요. 다시 불러온 뒤 눌러 주세요.',
  ]) assert.ok(EN[ko], ko)
})

test('실패 → 성공 뒤 손대지 않은 루틴 시작일은 계정이 브라우저보다 뒤(로스앤젤레스)든 앞(오클랜드)이든 계정 오늘로 맞춰지고, 손댄 값은 그대로다', async () => {
  const { makePostDraft, syncPristine, postKinds } = await server.ssrLoadModule('/src/store/postComposer.js')
  const { dayBoundary } = await server.ssrLoadModule('/src/features/records/dayBoundary.mjs')
  // 실패 상태에서 열린 창의 시작일 = 브라우저 날짜. 이 컴퓨터의 시간대에 기대지 않게 날짜를 직접 넣는다
  const open = (browser) => { const drafts = Object.fromEntries(postKinds.map((kind) => [kind, makePostDraft(kind)])); Object.assign(drafts['루틴'], { date: browser, startDate: browser, endDate: browser }); return { drafts, pristine: JSON.stringify(drafts), initial: browser } }
  const cases = [
    { name: 'LA(뒤)', iso: '2026-12-16T02:00:00Z', timeZone: 'America/Los_Angeles', browser: '2026-12-16', account: '2026-12-15' },
    { name: '오클랜드(앞)', iso: '2026-12-16T12:00:00Z', timeZone: 'Pacific/Auckland', browser: '2026-12-16', account: '2026-12-17' },
  ]
  for (const c of cases) {
    await atInstant(c.iso, async () => {
      const untouched = open(c.browser), edited = open(c.browser)
      edited.drafts['루틴'].startDate = '2026-12-25'
      Object.assign(dayBoundary.state, { status: 'ready', timeZone: c.timeZone, startHour: 0 })
      try {
        const next = syncPristine(untouched.drafts, untouched.pristine, untouched.initial)
        assert.equal(untouched.drafts['루틴'].startDate, c.account, c.name + ': 손대지 않은 시작일은 계정 오늘')
        assert.equal(next, JSON.stringify(untouched.drafts), c.name + ': 여전히 손대지 않은 창이다')
        assert.equal(syncPristine(edited.drafts, edited.pristine, edited.initial), edited.pristine)
        assert.equal(edited.drafts['루틴'].startDate, '2026-12-25', c.name + ': 직접 바꾼 시작일은 유지')
      } finally { Object.assign(dayBoundary.state, { status: 'idle', timeZone: '', startHour: 0 }) }
    })
  }
})
