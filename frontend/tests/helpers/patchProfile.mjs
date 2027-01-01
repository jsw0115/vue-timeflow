// 가짜 서버가 PATCH /api/user/profile에 실제 서버처럼 항목마다 기준값을 견주어 답하게 한다.
const now = (row, key) => (key === 'dayStartHour' ? row.extra?.dayStartHour ?? 0 : row[key])

/** 고친 프로필을 돌려준다. 지금 값이 새 값도 기준값도 아닌 항목이 있으면 409를 던진다. */
export function patched(row, { changes, base }) {
  if (Object.keys(changes).some((key) => ![changes[key], base[key]].includes(now(row, key)))) throw Object.assign(new Error('다른 요청에서 변경되었습니다. 다시 조회해주세요.'), { status: 409 })
  const { dayStartHour, ...rest } = changes
  return { ...row, ...rest, extra: { ...row.extra, ...(dayStartHour == null ? {} : { dayStartHour }) } }
}
