// 화면 안내가 실제 동작과 맞는지 검사한다. 예시 값에는 예시라고 적고, 연결하지 않은 일을 한 것처럼 쓰지 않는다(IMP-101·103).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { FAQ } from '../src/features/support/faq.mjs'

const read = (path) => readFileSync(new URL('../src/' + path, import.meta.url), 'utf8')

test('고정 값을 보이는 통계 화면은 맨 위에 예시 안내가 있다', () => {
  for (const view of ['StatsGodlifeView', 'StatsCategoryView', 'StatsCompareView'])
    assert.match(read(`views/stats/${view}.vue`), /<template>\s*<TbBanner tone="demo"/, view)
})

test('열람 기록은 비어서 시작하고, 예전 판이 넣은 예시 줄은 저장된 값에서도 뺀다', async () => {
  const sample = { id: 1, at: '2026-09-05 21:04', what: '포트폴리오 미리보기', who: '나', from: '이 기기' }
  const mine = { id: 2, at: '2026-12-01 10:00', what: '이력서 PDF 내보내기', who: '나', from: '이 기기' }
  globalThis.localStorage = { getItem: () => JSON.stringify({ accessLog: [mine, sample] }), setItem() {} }
  try { assert.deepEqual((await import('../src/store/workPrivacy.js?saved')).workPrivacy.accessLog, [mine]) } finally { delete globalThis.localStorage }
  assert.match(read('store/workPrivacy.js'), /accessLog: \[\],/)
})

test('저장·결제·주소록 안내가 지금 동작과 맞다', () => {
  assert.doesNotMatch(FAQ.find((item) => item.id === 'storage').answer, /많은 화면은 아직/)
  assert.doesNotMatch(read('views/admin/AdminBillingView.vue'), /모두 감사 로그에 기록돼요/)
  assert.doesNotMatch(read('views/ScreenDirectory.vue'), /구현됨/)
  assert.doesNotMatch(read('views/routines/RoutineListView.vue'), /오늘 이후 날짜만 정할 수 있어요/)
  for (const path of ['components/PostComposer.vue', 'views/events/EventListView.vue', 'components/LocalMigrationPrompt.vue'])
    assert.doesNotMatch(read(path), /주소록은 아직 이 브라우저에만/, path)
})

test('계정 삭제 안내는 로그인 없이 열리고, 신청 방법과 남는 자료를 알린다', () => {
  assert.match(read('router/index.js'), /const bareRoutes = \[[\s\S]*?path: '\/legal\/delete-account'[\s\S]*?\n\]/)
  const page = read('views/legal/DeleteAccountView.vue')
  for (const text of ['타임바 다이어리 계정 삭제', '현재 비밀번호를 적고 탈퇴 신청을 눌러요.', '계정이 닫히면 5일 안에 계정과 기록, 파일, 커뮤니티에 쓴 글과 댓글을 지워요.', '백업에 남은 자료는']) assert.ok(page.includes(text), text)
})
