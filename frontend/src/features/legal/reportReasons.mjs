// 신고 사유. 운영 정책(docs/policy/community-policy.md)의 구분과 같다. 서버에는 "구분: 설명" 한 줄(200자까지)로 보낸다.
export const REPORT_REASONS = ['욕설·괴롭힘·차별', '개인정보 노출', '불법·위험한 내용', '사칭·거짓 정보', '광고·도배', '기타']
export const DETAIL_LIMIT = 180
/** 기타는 무엇이 문제인지 알 수 없어 설명이 있어야 한다. */
export const canReport = (kind, detail) => REPORT_REASONS.includes(kind) && (kind !== '기타' || Boolean(detail.trim()))
export const reportText = (kind, detail) => [kind, detail.trim()].filter(Boolean).join(': ')
