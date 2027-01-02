// 감사 로그의 동작 이름·분류, CSV 수식 주입 방지, 서버 연결을 검사한다(PR-10 UF-117 7-4).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { AUDIT_ACTIONS, auditCsv, createAuditClient, csvCell, describeAudit } from '../src/features/admin/auditLog.mjs'
import { EN } from '../src/features/i18n/dictionary.mjs'

test('화면 동작 이름은 서버가 실제로 남기는 감사 코드와 같다', () => {
  const service = ['AdminService', 'AdminPostService', 'SanctionAdminService', 'AdminTwoFactorService', 'TwoFactorCodes', 'UserTwoFactorService', 'PasswordRecoveryService'].map((name) => readFileSync(new URL(`../../backend/src/main/java/kr/timebar/diary/operations/${name}.java`, import.meta.url), 'utf8')).join('\n')
  const fixed = [...service.matchAll(/audit\("([A-Z_]+)"/g)].map((m) => m[1])
  // create/update/delete는 공지·콘텐츠 종류에 _CREATE·_UPDATE·_DELETE를 붙여 남긴다(AdminController가 부르는 종류만)
  const typed = ['NOTICE', 'CONTENT'].flatMap((type) => ['CREATE', 'UPDATE', 'DELETE'].map((verb) => `${type}_${verb}`))
  // 선배 심사는 승인·반려를 한 호출에서 골라 남겨, 따옴표 안의 코드를 모두 읽는다
  const review = ['MentorReviewService', 'MentorReportService'].map((name) => readFileSync(new URL(`../../backend/src/main/java/kr/timebar/diary/mentor/${name}.java`, import.meta.url), 'utf8')).join('\n')
  const mentor = new Set([...review.matchAll(/"(MENTOR_[A-Z_]+)"/g)].map((m) => m[1]))
  assert.equal(mentor.size, 6)
  // 탈퇴 계정 자료 삭제는 관리자가 아니라 정리 작업이 남긴다
  const purge = readFileSync(new URL('../../backend/src/main/java/kr/timebar/diary/operations/AccountPurge.java', import.meta.url), 'utf8').match(/"action", "([A-Z_]+)"/)[1]
  assert.deepEqual(Object.keys(AUDIT_ACTIONS).sort(), [...new Set([...fixed, ...typed, ...mentor, purge])].sort())
})

test('행을 화면 값으로 바꾸고 모르는 코드는 그대로 보인다', () => {
  assert.deepEqual(describeAudit({ action: 'USER_UPDATE', detail: { role: 'ADMIN', status: 'SUSPENDED' }, createdAt: '2026-11-21T01:02:03.456Z' }),
    { category: '계정', label: '계정 역할·상태 변경', detail: '역할: 관리자, 상태: 정지', at: '2026-11-21 01:02:03' })
  assert.equal(describeAudit({ action: 'TWO_FACTOR_VERIFY', detail: { method: 'RECOVERY', recoveryLeft: 4 } }).detail, '확인 방법: 복구 코드, 남은 복구 코드: 4')
  assert.equal(describeAudit({ action: 'TWO_FACTOR_VERIFY', detail: { method: 'APP' } }).detail, '확인 방법: 인증 앱')
  assert.deepEqual(describeAudit({ action: 'MENTOR_EVIDENCE_VIEW', detail: { userId: 'u1', fileId: 'f1' } }),
    { category: '선배', label: '증빙 파일 열람', detail: '대상 계정: u1, 파일 ID: f1', at: '' })
  assert.deepEqual(describeAudit({ action: 'TEMP_PASSWORD_ISSUE', detail: { discardPassword: true, unsuspend: false } }), { category: '계정', label: '임시 비밀번호 발급', detail: '기존 비밀번호 폐기: 예, 정지 해제: 아니요', at: '' })
  assert.deepEqual(['CODE', 'TEMP'].map((method) => describeAudit({ action: 'PASSWORD_RESET', detail: { method } })).map(({ category, label, detail }) => [category, label, detail]), [['계정', '비밀번호 재설정', '확인 방법: 재설정 코드'], ['계정', '비밀번호 재설정', '확인 방법: 임시 비밀번호']])
  assert.deepEqual(describeAudit({ action: 'RESET_CODE_ISSUE', detail: {} }), { category: '계정', label: '재설정 코드 받기', detail: '', at: '' })
  for (const ko of ['기존 비밀번호 폐기', '정지 해제', '예', '아니요', '재설정 코드', '임시 비밀번호', '비밀번호 재설정', '재설정 코드 받기']) assert.ok(ko in EN, ko)
  for (const ko of ['선배', '선배 인증 승인', '선배 인증 반려', '증빙 파일 열람', '선배 자격 해제', '대상 계정', '파일 ID']) assert.ok(ko in EN, ko)
  assert.equal(describeAudit({ action: 'NEW_THING' }).label, 'NEW_THING')
  assert.equal(describeAudit({ action: 'NEW_THING' }).category, '기타')
})

test('CSV는 수식으로 읽힐 수 있는 첫 글자를 막고 따옴표를 이스케이프한다', () => {
  assert.equal(csvCell('=HYPERLINK("x")'), '"\'=HYPERLINK(""x"")"')
  for (const risky of ['+1', '-2', '@SUM', '\tx']) assert.match(csvCell(risky), /^"'/)
  assert.equal(csvCell('안전한 값'), '"안전한 값"')
  const csv = auditCsv([{ action: 'TICKET_REPLY', actor: 'u1', target: '=cmd', detail: { status: 'ANSWERED' }, createdAt: '2026-11-21T00:00:00Z' }], () => '운영자')
  assert.equal(csv.split('\n')[1], '"2026-11-21 00:00:00","운영자","CS","문의 처리","\'=cmd","상태: 답변 완료"')
})

test('목록은 끝 쪽까지 이어 부르고 감사 화면은 서버를 쓴다', async () => {
  const paths = []
  const pages = [{ items: Array.from({ length: 100 }, (_, i) => ({ id: i })), total: 150 }, { items: Array.from({ length: 50 }, (_, i) => ({ id: 100 + i })), total: 150 }]
  const result = await createAuditClient({ request: async (path) => { paths.push(path); return pages[Number(new URL(path, 'http://x').searchParams.get('page'))] } }).all()
  assert.equal(result.items.length, 150)
  assert.deepEqual(paths, ['/api/admin/audit?page=0&size=100', '/api/admin/audit?page=1&size=100', '/api/admin/audit?page=0&size=100']) // 끝은 첫 쪽 확인
  const view = readFileSync(new URL('../src/views/admin/AdminAuditView.vue', import.meta.url), 'utf8')
  assert.match(view, /createAuditClient/)
  assert.doesNotMatch(view, /store\/adminOps/)
})

test('잘렸다는 안내는 쪽 수 한도에 걸렸을 때만이다. 읽는 중 겹쳐 몇 건 모자란 것은 한도가 아니다(IMP-058 (1))', async () => {
  // 서버는 최신 순으로 100건씩 준다. grow면 요청마다 새 기록이 앞에 붙어 다시 읽어도 겹친다
  const serve = (count, grow = false) => {
    let rows = Array.from({ length: count }, (_, i) => ({ id: 'a' + i })), added = 0
    return async (path) => {
      const page = Number(new URL(path, 'http://x').searchParams.get('page'))
      if (grow) rows = [{ id: 'n' + added++ }, ...rows]
      return { items: rows.slice(page * 100, page * 100 + 100), total: rows.length }
    }
  }
  const overlapped = await createAuditClient({ request: serve(250, true) }).all()
  assert.ok(overlapped.items.length < overlapped.total, `겹쳐 읽혀 모자란 상태여야 한다: ${overlapped.items.length}/${overlapped.total}`)
  assert.equal(overlapped.capped, false, '겹침')
  assert.equal((await createAuditClient({ request: serve(250) }).all({ maxPages: 2 })).capped, true, '한도 초과')
  assert.equal((await createAuditClient({ request: serve(200) }).all({ maxPages: 2 })).capped, false, '한도에 딱 맞음')
  const view = readFileSync(new URL('../src/views/admin/AdminAuditView.vue', import.meta.url), 'utf8')
  assert.match(view, /capped\.value = page\.capped/)
  assert.match(view, /<p v-if="capped"[^>]*>\{\{ tr\('기록이 많아 최근 \{n\}건만 불러왔어요\.'/)
})
