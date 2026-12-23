// 캘린더 그룹의 팀 결과물(PR-26 ③): 권한별로 보일 행동, 편집 창 값, 삭제 확인 문구.
import { PORTFOLIO_KINDS, PORTFOLIO_SECTIONS, linksFromText } from '../career/portfolioItems.mjs'

/** 팀 결과물의 글 칸. 포트폴리오 칸에서 각자 덧붙이는 역할·기여를 뺀 것이다(서버가 받지 않는다). */
export const TEAM_RESULT_SECTIONS = PORTFOLIO_SECTIONS.filter((s) => s.key !== 'role' && s.key !== 'contribution')

/** 보일 행동. 수정은 승인 전 멤버·승인 뒤 방장, 삭제·승인·취소는 방장만이다(서버도 같은 규칙). */
export function teamResultActions(row, role) {
  const owner = role === 'owner'
  return { edit: owner || !row.approved, remove: owner, approve: owner && !row.approved, revoke: owner && row.approved, copy: !row.copied }
}

export function teamResultDraft(row = null) {
  const draft = { title: row?.title ?? '', kind: row?.kind ?? PORTFOLIO_KINDS[0], linksText: (row?.links ?? []).join('\n') }
  for (const s of TEAM_RESULT_SECTIONS) draft[s.key] = row?.[s.key] ?? ''
  return draft
}

/** 저장 본문. 수정은 본문 전체를 바꾸므로 비운 칸도 보낸다. 링크는 화면이 먼저 잘못된 줄을 막는다. */
export function teamResultValues(draft) {
  const out = { title: draft.title.trim(), kind: draft.kind, links: linksFromText(draft.linksText).links }
  for (const s of TEAM_RESULT_SECTIONS) out[s.key] = String(draft[s.key] ?? '')
  return out
}

export const teamResultDeleteText = (row) => (row.approved
  ? '가져간 항목은 계속 공개돼요. 내리려면 먼저 승인을 취소해 주세요.'
  : '가져간 항목은 앞으로 공개할 수 없어요. 비공개 항목은 남아요.')
