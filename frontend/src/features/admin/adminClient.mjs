// 관리자 셸의 서버 권한 확인과 사용자 관리·지표·역할 API를 한곳에 둔다. 권한은 서버 응답으로만 판단한다(PR-10 5단계, UF-117, S1 역할 구조).

export const ADMIN_ACCESS_TEXT = {
  signedOut: '관리자 화면은 관리자 계정으로 로그인해야 볼 수 있어요. 로그인해 주세요.',
  forbidden: '이 계정에는 관리자 권한이 없어요. 관리자 화면이 필요하면 운영 책임자에게 권한을 요청해 주세요.',
  // 운영 프록시는 바깥에서 들어온 /api/admin 요청을 404로 막는다(infra/deploy/nginx.conf, runbook)
  blocked: '이 주소에서는 관리자 화면을 열 수 없어요. 운영에서는 SSH 터널 주소로 접속해 주세요.',
  error: '관리자 권한을 확인하지 못했어요. 연결을 확인하고 다시 시도해 주세요.',
}

/**
 * 계정 역할(S1). 관리자 역할 다섯 가지와 선배·채용 파트너. '사용자'는 모든 계정의 기본이라 목록에 없다.
 * grantable은 지금 관리자 화면에서 최고 관리자가 줄 수 있는 역할이다(선배는 S2 인증, 채용 파트너는 S5).
 */
export const ACCOUNT_ROLES = [
  { id: 'SUPER_ADMIN', label: '최고 관리자', desc: '모든 관리자 기능과 역할 주고 빼기', admin: true, grantable: true },
  { id: 'ADMIN_OPS', label: '운영·CS', desc: '사용자 조회·정지·복구, 1:1 문의, 신고, 공지', admin: true, grantable: true },
  { id: 'ADMIN_MENTOR_REVIEW', label: '선배 심사', desc: '선배 인증 심사', admin: true, grantable: true },
  { id: 'ADMIN_CONTENT', label: '콘텐츠', desc: '콘텐츠·공지', admin: true, grantable: true },
  { id: 'ADMIN_SYSTEM', label: '시스템', desc: '모니터링, 관리자 설정, 감사 로그', admin: true, grantable: true },
  { id: 'MENTOR', label: '선배', desc: '선배 인증을 통과하면 받아요', admin: false, grantable: false },
  { id: 'RECRUITER', label: '채용 파트너', desc: '공고·스카우트를 열 때 정해요(보류)', admin: false, grantable: false },
]
const ROLE_BY_ID = Object.fromEntries(ACCOUNT_ROLES.map((role) => [role.id, role]))
export const roleLabel = (id) => ROLE_BY_ID[id]?.label ?? id

/** 내 역할 목록. 예전 서버(roles 없음)는 ADMIN을 최고 관리자로 본다(V14가 그렇게 옮긴다). */
export function rolesOf(me) {
  if (Array.isArray(me?.roles)) return me.roles.filter((id) => ROLE_BY_ID[id])
  return me?.role === 'ADMIN' ? ['SUPER_ADMIN'] : []
}
export const hasAdminRole = (roles) => (roles ?? []).some((id) => ROLE_BY_ID[id]?.admin)
/** 허용한 역할 가운데 하나가 있는지. 최고 관리자는 모두 쓸 수 있다. allowed가 비어 있으면 관리자 역할 아무거나다. */
export function canUse(roles, allowed) {
  const mine = roles ?? []
  if (mine.includes('SUPER_ADMIN')) return true
  if (!allowed?.length) return hasAdminRole(mine)
  return allowed.some((id) => mine.includes(id))
}

/**
 * 관리자 지표를 불러 권한을 확인하고, 메뉴를 거르려고 내 역할(GET /api/auth/me)을 함께 받는다. 로그인 정보에 적힌 역할은 쓰지 않는다.
 * 돌려주는 state는 allowed·signedOut·forbidden·blocked·code(인증 앱 코드를 확인한 지 8시간이 지남)·error 중 하나다(UT-199). 메뉴를 숨겨도 서버가 요청마다 역할을 다시 확인한다.
 */
export async function checkAdminAccess(request, signedIn) {
  if (!signedIn) return { state: 'signedOut' }
  try {
    const metrics = await request('/api/admin/stats')
    return { state: 'allowed', metrics, roles: rolesOf(await request('/api/auth/me')) }
  } catch (error) {
    if (error?.status === 401) return { state: 'signedOut' }
    if (error?.status === 403) return { state: 'forbidden' }
    if (error?.status === 404) return { state: 'blocked' }
    if (error?.status === 428) return { state: 'code' }
    return { state: 'error' }
  }
}

// 삭제 상태는 '삭제됨'이다. '삭제'는 버튼 이름(영어 "Delete")과 겹친다(PR-32 14단계)
export const USER_STATUS = { ACTIVE: '활성', SUSPENDED: '정지', DELETED: '삭제됨' }
/** 본인이 탈퇴를 신청하고 30일이 지나 닫힌 계정. 서버의 status는 그대로라 closed 칸으로 안다(IMP-063) */
export const CLOSED_STATE = '탈퇴로 닫힘'
export const USER_ROLE = { USER: '일반', ADMIN: '관리자' }

/** 서버 사용자 행을 화면 행으로 바꾼다. roles는 계정이 가진 역할(사용자 기본 제외), roleLabels는 그 화면 이름이다. */
export function toUserRow(row) {
  const roles = rolesOf(row)
  return { ...row, roles, roleLabels: roles.map(roleLabel), state: row.closed && row.status !== 'DELETED' ? CLOSED_STATE : USER_STATUS[row.status] ?? row.status, roleLabel: USER_ROLE[row.role] ?? row.role, joined: String(row.createdAt ?? '').slice(0, 10) }
}

const BLOCKED_DELETE = {
  unread: '삭제하지 않았어요. 최신 내용을 불러오지 못했으니 다시 시도해 주세요.',
  changed: '다른 곳에서 먼저 고쳐서 삭제하지 않았어요. 최신 내용을 확인한 뒤 다시 삭제해 주세요.',
  gone: '다른 곳에서 이미 지웠어요.',
}
/** 노출·공개 전환용. 다른 관리자가 이미 같게 바꿨을 수 있어 "필요하면" 다시 누르라고 한다. */
export const BLOCKED_TOGGLE = {
  unread: '바꾸지 않았어요. 최신 내용을 불러오지 못했으니 다시 시도해 주세요.',
  changed: '다른 곳에서 먼저 고쳐서 바꾸지 않았어요. 최신 내용을 확인한 뒤 필요하면 다시 눌러 주세요.',
  gone: '다른 곳에서 이미 지워서 바꾸지 않았어요.',
}

/** 쓰기(삭제·전환)가 409(다른 곳에서 고침)·404(이미 없음)로 막히면 안내와 그 행의 최신 내용(이미 없으면 null, 못 읽었으면 undefined)을 돌려주고, 다른 실패면 빈 객체다. 다시 보내지 않아, 화면에서 확인하고 다시 눌러야 새 version이 간다. */
export async function afterBlockedWrite(error, readAll, id, texts = BLOCKED_DELETE) {
  if (error?.status !== 409 && error?.status !== 404) return {}
  let latest
  try { latest = (await readAll()).find((row) => row.id === id) ?? null } catch { return { message: texts.unread } }
  return { latest, message: latest ? texts.changed : texts.gone }
}

export function adminErrorText(error) {
  if (error?.status == null || error.status === 0) return '서버에 연결하지 못했어요. 연결을 확인하고 다시 시도해 주세요.'
  if (error.status === 403) return ADMIN_ACCESS_TEXT.forbidden
  return error.message || '요청을 처리하지 못했어요. 잠시 뒤 다시 시도해 주세요.'
}

const RECOVERY_WAIT = /^2단계 인증 초기화나 임시 비밀번호 발급 뒤 72시간이 지나야 해요\. (\d+)월 (\d+)일 (\d{2}):(\d{2})부터 할 수 있어요\.$/
/** 오류 문구를 화면 언어로. 72시간 거절은 문구 안의 시각(서버가 관리자 시간대로 적은 것)을 떼어 틀의 {time}에 넣는다. */
export function adminErrorLine(message, tr, locale) {
  const found = RECOVERY_WAIT.exec(message)
  if (!found) return tr(message)
  const [, month, day, hour, minute] = found
  // 적힌 월·일·시·분을 옮기지 않게 UTC로 만들어 UTC로 읽는다
  const time = locale === 'ko' ? `${month}월 ${day}일 ${hour}:${minute}`
    : new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(Date.UTC(2000, month - 1, day, hour, minute))
  return tr('2단계 인증 초기화나 임시 비밀번호 발급 뒤 72시간이 지나야 해요. {time}부터 할 수 있어요.', { time })
}

/** 비밀번호 칸에 보일 서버의 거절(틀림·잠김). 서버가 오류 코드를 주지 않아 문구로 가린다 */
export const PASSWORD_REFUSALS = [
  '비밀번호가 맞지 않아요.',
  '현재 비밀번호를 여러 번 틀려 역할 변경을 잠시 막았어요. 15분 뒤에 다시 시도해 주세요.',
  '현재 비밀번호를 여러 번 틀려 상태 변경을 잠시 막았어요. 15분 뒤에 다시 시도해 주세요.',
  '현재 비밀번호를 여러 번 틀려 2단계 인증 초기화 작업을 잠시 막았어요. 15분 뒤에 다시 시도해 주세요.',
  '현재 비밀번호를 여러 번 틀려 임시 비밀번호 발급을 잠시 막았어요. 15분 뒤에 다시 시도해 주세요.',
]

/** request는 apiRequest처럼 성공 응답의 data를 돌려주고 실패면 status를 담아 던지는 함수다. */
export function createAdminClient({ request }) {
  const q = encodeURIComponent
  return {
    metrics: () => request('/api/admin/stats'),
    /** 서버는 한 번에 100명까지 준다. 검색이 모든 계정에 닿도록 끝 쪽까지 이어 부른다(최대 maxPages쪽). */
    async allUsers({ maxPages = 50 } = {}) {
      const items = []
      let total = 0
      for (let page = 0; page < maxPages; page += 1) {
        const chunk = await request(`/api/admin/users?page=${page}&size=100`)
        total = chunk?.total ?? 0
        items.push(...(chunk?.items ?? []))
        if (!chunk?.items?.length || items.length >= total) break
      }
      return { items, total }
    },
    /** currentPassword는 관리자 역할이 있는 계정을 다시 ACTIVE로 바꿀 때만 넣는다(DEC-194). 없으면 본문에서 빠진다. */
    setStatus: (user, status, currentPassword) => request(`/api/admin/users/${q(user.id)}`, { method: 'PUT', body: JSON.stringify({ status, currentPassword }) }),
    forceLogout: (user) => request(`/api/admin/users/${q(user.id)}/force-logout`, { method: 'POST' }),
    /** 역할 바꾸기(최고 관리자만). roles는 바꾼 뒤의 관리자 역할 전체고, currentPassword는 요청하는 관리자의 비밀번호다(DEC-191). */
    setRoles: (user, roles, currentPassword) => request(`/api/admin/users/${q(user.id)}/roles`, { method: 'PUT', body: JSON.stringify({ roles, currentPassword }) }),
    /** 다른 관리자의 인증 앱과 복구 코드를 지우고 모두 로그아웃시킨다(최고 관리자만). currentPassword는 요청하는 관리자의 비밀번호다(DEC-195). */
    resetTwoFactor: (user, currentPassword) => request(`/api/admin/users/${q(user.id)}/2fa-reset`, { method: 'POST', body: JSON.stringify({ currentPassword }) }),
    /** 임시 비밀번호를 발급하기 전에 본인인지 견줄 자료(최고 관리자만, DEC-345). 볼 때마다 감사 로그에 남는다. */
    recoveryCheck: (user) => request(`/api/admin/users/${q(user.id)}/recovery-check`),
    /** 한 번 쓰는 임시 비밀번호 발급(최고 관리자만, DEC-344). body는 { currentPassword, discardPassword, unsuspend }이고, 값은 이 답에만 있다. */
    issueTemporaryPassword: (user, body) => request(`/api/admin/users/${q(user.id)}/temporary-password`, { method: 'POST', body: JSON.stringify(body) }),
  }
}
