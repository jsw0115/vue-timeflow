// 커뮤니티 제재의 목록·만들기·해제 API 호출과 화면 이름, 지금 제재보다 센 기간을 정한다. 규칙은 서버가 다시 확인한다.
const DAY = 86400000
const SUSPEND_DAYS = [1, 7, 30]

/** 적용 중인 정지나 영구 정지인가. 경고는 제한이 아니다. */
export const isActiveSanction = (row, now = Date.now()) => row.kind !== 'WARN' && !row.liftedAt && (row.kind === 'BAN' || Date.parse(row.endsAt) > now)
/** 정지는 정한 기간으로 부른다('7일 정지'). */
export const sanctionName = (row, t) => row.kind === 'WARN' ? t('경고') : row.kind === 'BAN' ? t('영구 정지') : t('{n}일 정지', { n: Math.round((Date.parse(row.endsAt) - Date.parse(row.startsAt)) / DAY) })
/** 지금 제재보다 늦게 끝나는 기간. 영구 정지보다 센 것은 없다. */
export const strongerDays = (current, now = Date.now()) => !current ? SUSPEND_DAYS : current.kind === 'BAN' ? [] : SUSPEND_DAYS.filter((days) => now + days * DAY > Date.parse(current.endsAt))

/** request는 apiRequest처럼 성공 응답의 data를 돌려주고 실패하면 status를 담아 던진다. */
export function createSanctionClient({ request }) {
  return {
    /** { items, page, size, total } 20건씩, 새것부터. state는 active(적용 중)·all(경고와 끝난 것까지)이다. */
    list: (state, page = 0) => request(`/api/admin/sanctions?state=${state}&page=${page}`),
    /** 적용 중인 제재. 없으면 null이다. */
    current: async (userId) => (await request(`/api/admin/sanctions?state=active&userId=${encodeURIComponent(userId)}`)).items[0] ?? null,
    create: (body) => request('/api/admin/sanctions', { method: 'POST', body: JSON.stringify(body) }),
    lift: (id, reason) => request(`/api/admin/sanctions/${encodeURIComponent(id)}/lift`, { method: 'PUT', body: JSON.stringify({ reason }) }),
  }
}
