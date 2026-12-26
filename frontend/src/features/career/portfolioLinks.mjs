// 포트폴리오 공개 링크(Q-22): 만들기·목록·닫기 요청과 화면 문구. 링크 공개는 주소가 만들 때 한 번만 보이고, 전체 공개는 목록에 남는다.

import { korean } from './careerPeriods.mjs'
import { publishable } from './portfolioItems.mjs'

export const LINK_PATH = '/api/work/portfolio-links'
export const SCOPES = [
  { id: 'link', label: '링크 공개', desc: '링크를 받은 사람만 볼 수 있어요. 기간이 지나면 닫히고, 검색에 나오지 않게 해요.' },
  { id: 'public', label: '전체 공개', desc: '링크를 아는 누구나 볼 수 있고 닫을 때까지 열려 있어요. 검색에 나올 수 있어요.' },
]
/** 링크 공개 기간(서버 PortfolioLinkController와 같음). 기본 90일(DEC-61). */
export const LINK_DAYS = [1, 7, 30, 90]
export const DEFAULT_LINK_DAYS = 90
/** 링크 공개의 선택 비밀번호 길이(Q-39, 서버 PortfolioLinkController와 같음). */
export const PASSWORD_MIN = 4
export const PASSWORD_MAX = 100

export function createPortfolioLinkClient(request) {
  return {
    list: () => request(LINK_PATH),
    create: ({ itemIds, scope, expiresInDays, password = '' }) => request(LINK_PATH, { method: 'POST', body: JSON.stringify(scope === 'public' ? { itemIds, scope } : { itemIds, scope: 'link', expiresInDays, ...(password ? { password } : {}) }) }),
    revoke: (id) => request(`${LINK_PATH}/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  }
}

/** 고른 ID 중 지금 있고 공개할 수 있는 항목만. 지운 항목은 서버가 404, 승인 전 팀 결과물 항목은 409로 링크 만들기를 거절한다. */
export const liveItemIds = (ids, items) => ids.filter((id) => items.some((item) => item.id === id && publishable(item)))

/** 앱 안의 공개 화면 경로. 실제 주소는 화면이 router.resolve로 만든다(해시·기본 경로 차이를 router가 처리). */
export const publicPagePath = (token) => `/p/${token}`
/** 앱에서 보이고 복사할 주소. 앱 화면 주소(capacitor://·timebar://)는 밖에서 열리지 않아 빌드에 넣은 공개 웹 주소(해시 라우터면 #까지)를 쓴다. 그 값이 쿼리 없는 http(s) 주소가 아니면 null이다. */
export function appPublicUrl(base, token) {
  const web = String(base ?? '').trim()
  // 공백과 ?는 글자로 거른다. Chromium의 new URL은 호스트의 공백을 받고, search는 끝의 ?나 # 뒤의 ?를 놓친다
  if (!/^https?:\/\/[^/?#\s][^?\s]*$/i.test(web)) return null
  try { new URL(web) } catch { return null }
  return web.replace(/\/+$/, '') + publicPagePath(token)
}
export const scopeLabel = (scope) => SCOPES.find((s) => s.id === scope)?.label ?? '링크 공개'

/** 만료 문구. 전체 공개는 만료가 없다. t는 화면 표시용 번역(기본 한국어)이다. */
export function expiryText(link, now = Date.now(), t = korean) {
  if (!link?.expiresAt) return t('닫을 때까지 열려 있어요')
  const left = Date.parse(link.expiresAt) - now
  if (!(left > 0)) return t('기간이 지났어요')
  const days = Math.ceil(left / 86400000)
  return days === 1 ? t('1일 뒤 닫혀요') : t('{n}일 뒤 닫혀요', { n: days })
}

/** 공개 화면: 비밀번호가 걸린 링크 열기(Q-39). 비밀번호는 주소에 넣지 않고 본문으로 보낸다. */
export const unlockPublic = (request, token, password) => request(`/api/public/portfolios/${token}/unlock`, { method: 'POST', body: JSON.stringify({ password }) })
export function unlockErrorText(error) {
  if (error?.status === 401) return '비밀번호가 맞지 않아요. 다시 넣어 주세요.'
  if (error?.status === 403) return error.message || '비밀번호를 여러 번 틀려 이 링크를 잠갔어요. 링크를 보낸 사람에게 새 링크를 받아 주세요.'
  if (error?.status === 404) return '이 링크는 닫혔거나 기간이 지났어요. 링크를 보낸 사람에게 새 링크를 받아 주세요.'
  return '포트폴리오를 열지 못했어요. 잠시 뒤 다시 시도해 주세요.'
}

// 서버의 이 409는 제목이 붙어 사전에서 찾을 수 없다. 고정 문구만 번역하고 제목은 그대로 붙인다
const UNAPPROVED_PREFIX = '공개 승인이 안 된 팀 결과물 항목은 링크에 실을 수 없어요: '

export function linkErrorText(error, t = korean) {
  // 시간 초과는 서버에 반영됐을 수 있어 못 했다고 하지 않는다(IMP-062 (4))
  if (error?.timeout) return error.message
  if (error?.status === 409 && error.message?.startsWith(UNAPPROVED_PREFIX)) return t('공개 승인이 안 된 팀 결과물 항목은 링크에 실을 수 없어요: {names}', { names: error.message.slice(UNAPPROVED_PREFIX.length) })
  if (error?.status === 409) return error.message || '열어 둔 공개 링크가 너무 많아요. 쓰지 않는 링크를 먼저 닫아 주세요.'
  if (error?.status === 404) return '항목이나 링크를 찾지 못했어요. 목록을 새로 불러와 주세요.'
  if (error?.status === 400) return error.message || '공개할 항목과 범위를 확인해 주세요.'
  if (error?.status == null || error.status === 0) return '서버에 연결하지 못했어요. 연결을 확인하고 다시 시도해 주세요.'
  return '공개 링크를 바꾸지 못했어요. 잠시 뒤 다시 시도해 주세요.'
}
