// 다국어 1단계(PR-32): 메뉴·설정 목록·공통 문구의 영어 누락이 없고, 한국어가 기본·대체 문구이며, 표시 언어 저장이 다른 설정을 지우지 않는지 검사한다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { GROUPS_EN, NAV_EN, SETTINGS_EN, SETTINGS_GROUPS_EN, SHELL } from '../src/features/i18n/messages.mjs'
import { DEFAULT_LOCALE, LOCALES, cleanLocale, formatDate, formatWon, groupLabel, navName, navTitle, settingLabel, shellText } from '../src/features/i18n/locale.mjs'
import { createLocaleAccount } from '../src/features/i18n/localeAccount.mjs'
import { DESTINATIONS } from '../src/shell/destinations.mjs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const router = read('src/router/index.js')
const navBlock = router.slice(router.indexOf('export const navGroups'), router.indexOf('\n]\n', router.indexOf('export const navGroups')))
const navPaths = [...navBlock.matchAll(/\{ path: '([^']+)', name: '/g)].map((m) => m[1])
const navGroupLabels = [...navBlock.matchAll(/^ {4}label: '([^']+)'/gm)].map((m) => m[1])
const settings = read('src/router/settingsSections.js')
const settingIds = [...settings.matchAll(/\{ id: '([^']+)', label: '/g)].map((m) => m[1])
const settingGroups = [...settings.matchAll(/^ {4}label: '([^']+)'/gm)].map((m) => m[1])
const hangul = /[가-힣]/

test('메뉴·묶음·설정 구역의 영어가 모두 있고 한글이 섞이지 않는다', () => {
  assert.ok(navPaths.length > 40)
  assert.deepEqual(navPaths.filter((p) => !NAV_EN[p]), [])
  // 메뉴 묶음 밖 목적지(/more)도 이름표가 있다. 그 밖의 남는 이름표는 없다
  assert.deepEqual(DESTINATIONS.map((d) => d.path).filter((p) => !NAV_EN[p] && !navPaths.includes(p)), [])
  assert.deepEqual(Object.keys(NAV_EN).filter((p) => !navPaths.includes(p) && !DESTINATIONS.some((d) => d.path === p)), [])
  assert.deepEqual(navGroupLabels.filter((l) => !GROUPS_EN[l]), [])
  assert.deepEqual(settingIds.filter((id) => !SETTINGS_EN[id]), [])
  assert.deepEqual(settingGroups.filter((l) => !SETTINGS_GROUPS_EN[l]), [])
  const english = [...Object.values(NAV_EN).flat(), ...Object.values(GROUPS_EN), ...Object.values(SETTINGS_EN).flat(), ...Object.values(SETTINGS_GROUPS_EN), ...Object.values(SHELL).map((e) => e.en)]
  assert.deepEqual(english.filter((text) => !text || hangul.test(text)), [])
})

test('한국어가 기본이고, 영어가 없으면 한국어 원문을 보인다. 자리표시를 채운다', () => {
  assert.equal(DEFAULT_LOCALE, 'ko')
  assert.deepEqual(LOCALES.map((l) => l.id), JSON.parse('[' + read('../backend/src/main/java/kr/timebar/diary/operations/SettingsService.java').match(/LOCALES = List\.of\(([^)]*)\)/)[1] + ']'))
  assert.equal(cleanLocale('ja'), null)
  assert.equal(shellText('newPost', 'ko'), '새 글 작성')
  assert.equal(shellText('newPost', 'en'), 'New post')
  assert.equal(shellText('unreadNotifications', 'en', { n: 3 }), 'Notifications, 3 unread')
  assert.equal(shellText('unreadNotifications', 'ko', { n: 3 }), '알림, 안 읽은 알림 3개')
  const item = { path: '/tasks', name: '할 일', title: '오늘 해야 할 일' }
  assert.deepEqual([navName(item, 'ko'), navTitle(item, 'ko'), navName(item, 'en'), navTitle(item, 'en')], ['할 일', '오늘 해야 할 일', 'Tasks', 'What to do today'])
  assert.equal(navName({ path: '/no-such', name: '상세' }, 'en'), '상세')
  assert.equal(groupLabel('없는 묶음', 'en'), '없는 묶음')
  assert.equal(settingLabel({ id: 'env', label: '환경 설정' }, 'en'), 'Preferences')
  // 빈 상태 문구 규칙(empty-states 시험): 두 문장 이상, 느낌표 없음
  for (const text of Object.values(SHELL.noSettingResult)) { assert.ok(text.split(/(?<=[.?])\s+/).filter(Boolean).length >= 2, text); assert.doesNotMatch(text, /!/) }
})

test('날짜는 언어 형식을 따르고, 금액은 언어를 바꿔도 원화 그대로다', () => {
  const day = new Date(2026, 10, 25)
  assert.equal(formatDate(day, 'ko'), '2026년 11월 25일 수요일')
  assert.equal(formatDate(day, 'en'), 'Wednesday, November 25, 2026')
  assert.equal(formatDate('bad', 'en'), '')
  assert.equal(formatWon(12000, 'ko'), '₩12,000')
  assert.equal(formatWon(12000, 'en'), '₩12,000')
})

test('표시 언어 저장은 general 구역의 다른 값을 지우지 않고 version을 보낸다', async () => {
  const calls = []
  const request = async (path, options = {}) => {
    calls.push([path, options.method ?? 'GET', options.body ?? null])
    return options.method === 'POST' ? { value: JSON.parse(options.body).value, version: 4 } : { value: { weekStart: 'mon', locale: 'ko' }, version: 3 }
  }
  const account = createLocaleAccount({ request })
  assert.equal(await account.save('en'), 'en')
  assert.deepEqual(calls[1], ['/api/settings/general', 'POST', JSON.stringify({ value: { weekStart: 'mon', locale: 'en' }, version: 3 })])
  await assert.rejects(account.save('ja'))
})

test('앱 셸은 문구를 언어별로 고르고, 바뀐 부분에만 lang을 붙이며, 문서 기본 언어는 한국어로 둔다', () => {
  // 셸 문구는 App.vue와 상단 바(AppHeader)·내비게이션(AppNav)에 나뉘어 있다(T4b). 셋 모두 한국어 고정 문구를 쓰지 않는다
  const [app, header, nav] = ['src/App.vue', 'src/shell/AppHeader.vue', 'src/shell/AppNav.vue'].map(read)
  for (const [file, source] of [['App.vue', app], ['AppHeader.vue', header], ['AppNav.vue', nav]]) {
    for (const old of ['>새 글 작성<', '>환경설정<', '<b>하루 모드</b>', '>즐겨찾기<router-link', 'aria-label="통합 검색"', '<b>로그인</b>']) assert.ok(!source.includes(old), `${file}: ${old}`)
  }
  assert.match(nav, /<aside class="sidebar" :lang="locale">/)
  assert.match(header, /<div class="page-heading" :lang="headingLang">/)
  assert.match(nav, /\{\{ navName\(item, locale\) \}\}/)
  assert.match(read('index.html'), /<html lang="ko">/)
  const env = read('src/views/settings/SettingsEnvView.vue')
  // PR-32 12단계: 본문 번역 범위가 넓어져 안내를 바꿨다
  assert.match(env, /내가 쓴 기록, 내보내는 문서는 그대로예요/)
  assert.match(env, /@change="chooseLocale\(l\.id\)"/)
  assert.match(read('src/views/settings/SettingsView.vue'), /settingLabel\(item, locale\)/)
})

// T8: <select> 대신 /settings 자체가 구역 목록이고(좁은 화면에서 구역 열을 뺀다), 구역 화면 머리에 목록으로 돌아가는 링크가 있다.
// 13구역 링크가 실제로 그려지는지는 settings-groups.test.mjs가 라우트 모양 그대로 그려 본다
test('좁은 화면(840px 미만)에서도 설정 구역을 고를 수 있다', () => {
  const view = read('src/views/settings/SettingsView.vue')
  assert.match(view, /<nav ref="listEl" class="settings-list" :aria-label="t\('settingsSection'\)"/)
  assert.match(view, /<TbListRow v-for="item in g\.items"[^>]*:to="'\/settings\/' \+ item\.id"/)
  assert.match(view, /<TbButton class="settings-back"[^>]*to="\/settings">\{\{ t\('settings'\) \}\}<\/TbButton>/)
  assert.match(view, /\.settings-layout\[data-section="false"\] \.settings-pane \{ display: none; \}/)
  assert.doesNotMatch(view, /\.settings-layout\[data-section="false"\] \.settings-list \{ display: none/)
  assert.equal(shellText('settingsSection', 'en'), 'Settings section')
})

test('Q-38 2단계: 커리어 대시보드 본문 문구는 영어가 모두 있고 한글이 섞이지 않으며, 예전 "준비 중" 문구는 없다', async () => {
  const m = await import('../src/features/i18n/careerMessages.mjs')
  const { CAREER_GOALS, ACTIVITY_TYPES, APPLICATION_STATUSES, RESUME_FIELDS } = await import('../src/features/career/careerModel.mjs')
  const english = [...Object.values(m.CAREER_TEXT).map((e) => e.en), ...Object.values(m.GOALS_EN).flatMap((g) => [g.label, g.desc]), ...Object.values(m.ACTIVITY_TYPES_EN), ...Object.values(m.STATUSES_EN), ...Object.values(m.UPCOMING_EN), ...Object.values(m.RESUME_FIELDS_EN)]
  assert.deepEqual(english.filter((text) => !text || /[가-힣]/.test(text)), [])
  assert.deepEqual(CAREER_GOALS.map((g) => g.id).filter((id) => !m.GOALS_EN[id]), [])
  assert.deepEqual(ACTIVITY_TYPES.map((a) => a.id).filter((id) => !m.ACTIVITY_TYPES_EN[id]), [])
  assert.deepEqual(APPLICATION_STATUSES.map((s) => s.id).filter((id) => !m.STATUSES_EN[id]), [])
  assert.deepEqual(RESUME_FIELDS.map((f) => f.label).filter((label) => !m.RESUME_FIELDS_EN[label]), [])
  assert.equal(m.careerText('pipelineBasis', 'en', { all: 1, open: 1 }), 'Applications: 1 · Open: 1')
  assert.equal(m.careerText('pipelineBasis', 'ko', { all: 3, open: 2 }), '전체 지원 3건 · 진행 중 2건')
  assert.deepEqual([m.dueText(0, 'en', '오늘'), m.dueText(1, 'en', ''), m.dueText(-3, 'en', ''), m.dueText(2, 'ko', '2일 남음')], ['Today', '1 day left', '3 days ago', '2일 남음'])
  const view = read('src/views/career/CareerDashboardView.vue')
  assert.doesNotMatch(view, /아직 준비 중이에요|을\(를\)/)
  assert.match(view, /<div v-else class="career-sections" :lang="locale">/)
})
