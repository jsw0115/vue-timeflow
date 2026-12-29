// 선배 팁·질문 화면의 순수 규칙: 작성자 표시, 연락처 모양 확인, 고정 문구와 선택지.

export const PERSONAL_NOTE = '개인 경험이며 회사의 공식 입장이 아니에요'
export const LEGAL_NOTE = '전문가 상담을 권해요'
export const RULES = ['개인 연락처 요구', '유료 상담 유도', '회사 기밀 공유', '차별 발언']
/** 서버 선택지(mentor/MentorValues.REPORT_REASONS). 관리자 모듈은 사용자 빌드에 넣지 않으려고 따로 둔다. */
export const REPORT_REASONS = ['광고·영업', '개인정보 요구', '부적절한 조언', '회사 기밀', '욕설']

export function authorLabel(author, tr) {
  if (author?.kind === 'anonymous') return tr('익명')
  if (author?.kind === 'asker') return tr('질문자')
  if (author?.kind === 'member') return author.nickname
  return tr('(이용하지 않는 계정)')
}

// 뒤돌아보기 정규식은 옛 Safari에서 문법 오류라 (^|\D)로 앞을 본다
const PHONE = /(^|\D)(?:\+82[-. ()]*(?:0\)?[-. ]*)?|\(?0)1[016789][-. )]*\d{3,4}[-. ]*\d{4}(?!\d)/
const EMAIL = /[^\s@]+@[^\s@]+\.[A-Za-z]{2,}/
const DATE = /(19|20)\d{2} ?[-.] ?\d{1,2} ?[-.] ?\d{1,2}(?!\d)/g
const HYPHENATED = /\d+(?:-\d+){2,}/g
const SPACED = /\d{2,}(?: \d{2,}){2,}/g

/** 막지 않고 경고만 하는 데 쓴다. 계좌번호는 '-'나 빈칸으로 이은 세 덩어리 이상, 숫자 10자리 이상이다.
 * 빈칸으로만 이은 것은 연도 나열과 가리려고 5자리 넘는 덩어리가 있어야 한다. */
export function looksLikeContact(text) {
  const value = String(text ?? '').replace(/[‐-―−]/g, '-')
  if (PHONE.test(value) || EMAIL.test(value)) return true
  const rest = value.replace(DATE, ' / ').replace(/ *- */g, '-')
  const long = (run) => run.replace(/\D/g, '').length >= 10
  return (rest.match(HYPHENATED) ?? []).some(long) || (rest.match(SPACED) ?? []).some((run) => long(run) && /\d{5}/.test(run))
}

/** 연락처 모양이면 물어본다. ask는 tbConfirm이다. */
export async function confirmContact(ask, tr, ...texts) {
  if (!texts.some(looksLikeContact)) return true
  // destructive여야 첫 포커스가 '고치기'다. Enter 한 번으로 개인정보가 올라가지 않게 한다
  return ask({ tone: 'destructive', title: tr('연락처나 계좌번호가 들어 있는 것 같아요'), description: tr('개인정보는 다른 사람에게 보여요. 그래도 올릴까요?'), confirmLabel: tr('그대로 올리기'), cancelLabel: tr('고치기') })
}
