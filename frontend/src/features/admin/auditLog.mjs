// 서버 감사 로그(FeatureType.AUDIT: action·target·actor·detail)의 화면 이름·분류, 조회, CSV 내보내기를 정한다(PR-10 UF-117 7-4).
// 동작 이름은 AdminService·SanctionAdminService·AdminTwoFactorService·PasswordRecoveryService·MentorReviewService·AccountPurge가 실제로 남기는 코드만 적는다. 모르는 코드는 원래 코드 그대로 보인다.
import { korean } from '../i18n/translate.mjs'
import { readAllPages } from '../records/recordClient.mjs'
import { roleLabel } from './adminClient.mjs'

export const AUDIT_ACTIONS = {
  USER_CREATE: { category: '계정', label: '계정 만들기' },
  USER_UPDATE: { category: '계정', label: '계정 역할·상태 변경' },
  ACCOUNT_PURGE: { category: '계정', label: '탈퇴 계정 자료 삭제' },
  FORCE_LOGOUT: { category: '계정', label: '강제 로그아웃' },
  USER_ROLES: { category: '계정', label: '역할 변경' },
  TWO_FACTOR_REGISTER: { category: '계정', label: '인증 앱 등록' },
  TWO_FACTOR_VERIFY: { category: '계정', label: '2단계 인증 확인' },
  TWO_FACTOR_LOCK: { category: '계정', label: '2단계 인증 잠김' },
  TWO_FACTOR_RECOVERY_CODES: { category: '계정', label: '복구 코드 다시 받기' },
  TWO_FACTOR_RESET: { category: '계정', label: '2단계 인증 초기화' },
  TWO_FACTOR_DISABLE: { category: '계정', label: '2단계 인증 끄기' },
  RECOVERY_CHECK: { category: '계정', label: '본인 확인 자료 열람' },
  TEMP_PASSWORD_ISSUE: { category: '계정', label: '임시 비밀번호 발급' },
  RESET_CODE_ISSUE: { category: '계정', label: '재설정 코드 받기' },
  PASSWORD_RESET: { category: '계정', label: '비밀번호 재설정' },
  TICKET_REPLY: { category: 'CS', label: '문의 처리' },
  TICKET_SCREENSHOT_VIEW: { category: 'CS', label: '스크린샷 열람' },
  MODERATION: { category: '신고', label: '신고 처리' },
  POST_REMOVE: { category: '신고', label: '새 글 지우기' },
  SANCTION_CREATE: { category: '신고', label: '커뮤니티 제재' },
  SANCTION_LIFT: { category: '신고', label: '커뮤니티 제재 해제' },
  NOTICE_CREATE: { category: '공지', label: '공지 등록' },
  NOTICE_UPDATE: { category: '공지', label: '공지 수정' },
  NOTICE_DELETE: { category: '공지', label: '공지 삭제' },
  CONTENT_CREATE: { category: '콘텐츠', label: '콘텐츠 추가' },
  CONTENT_UPDATE: { category: '콘텐츠', label: '콘텐츠 수정' },
  CONTENT_DELETE: { category: '콘텐츠', label: '콘텐츠 삭제' },
  SETTINGS_SAVE: { category: '설정', label: '관리자 설정 저장' },
  MENTOR_APPROVE: { category: '선배', label: '선배 인증 승인' },
  MENTOR_REJECT: { category: '선배', label: '선배 인증 반려' },
  MENTOR_EVIDENCE_VIEW: { category: '선배', label: '증빙 파일 열람' },
  MENTOR_REVOKE: { category: '선배', label: '선배 자격 해제' },
  MENTOR_ANON_AUTHOR_VIEW: { category: '선배', label: '익명 작성자 확인' },
  MENTOR_REPORT: { category: '선배', label: '선배 신고 처리' },
}
export const AUDIT_CATEGORIES = [...new Set(Object.values(AUDIT_ACTIONS).map((action) => action.category))]

const DETAIL_VALUES = {
  role: { USER: '일반', ADMIN: '관리자' },
  status: { ACTIVE: '사용 중', SUSPENDED: '정지', DELETED: '삭제됨', OPEN: '접수', IN_PROGRESS: '처리 중', ANSWERED: '답변 완료', HOLD: '보류' },
  action: { REMOVE: '글 삭제', HIDE: '가리기', TEMP_HIDE: '30일 가리기', RESOLVE: '조치함', IGNORE: '문제없음', WARN: '경고', REVOKE: '자격 해제' },
  method: { APP: '인증 앱', RECOVERY: '복구 코드', CODE: '재설정 코드', TEMP: '임시 비밀번호' },
  kind: { COMMUNITY: '커뮤니티', MENTOR: '선배', WARN: '경고', SUSPEND: '기간 정지', BAN: '영구 정지' },
  discardPassword: { true: '예', false: '아니요' },
  unsuspend: { true: '예', false: '아니요' },
}
// 선배 신고의 결정은 그 화면의 버튼 이름으로 보인다(커뮤니티의 같은 코드는 그대로)
const MENTOR_DECISIONS = { HIDE: '숨김', IGNORE: '무시' }
const DETAIL_NAMES = { role: '역할', status: '상태', action: '처리', added: '준 역할', removed: '뺀 역할', method: '확인 방법', recoveryLeft: '남은 복구 코드', discardPassword: '기존 비밀번호 폐기', unsuspend: '정지 해제', userId: '대상 계정', fileId: '파일 ID', kind: '종류', id: '대상 ID', replaceId: '바꾼 제재' }
// 역할 변경(S1)의 added·removed는 역할 목록이다. 화면 이름으로 잇고, 비었으면 '없음'이다
const listText = (values, t) => (values.length ? values.map((id) => t(roleLabel(id))).join(' · ') : t('없음'))

/** 한 행을 화면 값으로 바꾼다. t는 상세(detail) 문구의 번역(기본 한국어)이다. 분류·동작 이름은 필터·CSV가 쓰는 한국어 값 그대로 두고 화면에서 옮긴다. */
export function describeAudit(row, t = korean) {
  const known = AUDIT_ACTIONS[row?.action]
  const word = (key, value) => (row.action === 'MENTOR_REPORT' && key === 'action' && MENTOR_DECISIONS[value]) || DETAIL_VALUES[key]?.[value] || String(value)
  const detail = row?.detail && typeof row.detail === 'object' && !Array.isArray(row.detail)
    ? Object.entries(row.detail).map(([key, value]) => `${t(DETAIL_NAMES[key] ?? key)}: ${Array.isArray(value) ? listText(value, t) : t(word(key, value))}`).join(', ')
    : ''
  return { category: known?.category ?? '기타', label: known?.label ?? String(row?.action ?? ''), detail, at: String(row?.createdAt ?? '').replace('T', ' ').slice(0, 19) }
}

/** 스프레드시트가 수식으로 읽는 첫 글자(=, +, -, @, 탭, CR)를 막고 따옴표를 이스케이프한다. */
export function csvCell(value) {
  let text = String(value ?? '')
  if (/^[=+\-@\t\r]/.test(text)) text = "'" + text
  return '"' + text.replace(/"/g, '""') + '"'
}

export function auditCsv(rows, nameOf = (id) => id) {
  const header = ['시각(UTC)', '관리자', '분류', '동작', '대상 ID', '내용'].map(csvCell).join(',')
  const lines = rows.map((row) => {
    const view = describeAudit(row)
    return [view.at, nameOf(row.actor), view.category, view.label, row.target, view.detail].map(csvCell).join(',')
  })
  return [header, ...lines].join('\n')
}

/** request는 apiRequest처럼 성공 응답의 data를 돌려주고 실패하면 status를 담아 던진다. 서버는 최신 순으로 준다. */
export function createAuditClient({ request }) {
  return {
    // capped는 쪽 수 한도(쪽당 100건)에 걸렸는지다. 읽는 중 겹쳐 몇 건 모자란 것과 구분한다
    all: async ({ maxPages = 50 } = {}) => {
      const result = await readAllPages(request, '/api/admin/audit', { maxPages })
      return { ...result, capped: result.total > maxPages * 100 }
    },
  }
}
