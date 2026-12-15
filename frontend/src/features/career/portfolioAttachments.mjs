// 포트폴리오 항목 첨부(PR-26 ②)의 브라우저 확인·서버 요청·화면 문구를 한곳에 둔다. 서버 검사가 기준이고 이 확인은 요청을 아끼는 편의다.

import { apiEndpoint } from '../auth/apiEndpoint.mjs'
import { korean } from '../i18n/translate.mjs'

/** 서버 한도와 같다(work/PortfolioAttachmentService). */
export const MAX_BYTES = 5 * 1024 * 1024
export const MAX_PER_ITEM = 5
export const MAX_TOTAL_BYTES = 50 * 1024 * 1024
export const ALLOWED_EXTENSIONS = ['pdf', 'png', 'jpg', 'jpeg', 'webp']
/** <input accept>에 넣는 값. 고르기 창을 거를 뿐이라 내려받은 파일은 서버가 내용으로 다시 확인한다. */
export const ACCEPT = '.pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp'

/** 올리기 전 확인. 문제가 없으면 빈 문자열이다. existing은 이 항목의 첨부 수, totalBytes는 내 첨부의 현재 합계다. t는 화면 표시용 번역(기본 한국어)이다. */
export function attachmentProblem(file, { existing = 0, totalBytes = 0 } = {}, t = korean) {
  if (!file) return t('올릴 파일을 골라 주세요.')
  const name = String(file.name ?? '')
  const dot = name.lastIndexOf('.')
  if (dot < 0 || !ALLOWED_EXTENSIONS.includes(name.slice(dot + 1).toLowerCase())) return t('PDF·PNG·JPEG·WebP 파일만 올릴 수 있어요.')
  if (!(file.size >= 1) || file.size > MAX_BYTES) return t('파일은 1바이트~5 MiB까지 올릴 수 있어요.')
  if (existing >= MAX_PER_ITEM) return t('항목마다 파일을 5개까지 붙일 수 있어요. 쓰지 않는 파일을 먼저 지워 주세요.')
  if (totalBytes + file.size > MAX_TOTAL_BYTES) return t('첨부 파일은 합계 50 MiB까지예요. 쓰지 않는 파일을 먼저 지워 주세요.')
  return ''
}

const LABELS = { 'application/pdf': 'PDF', 'image/png': 'PNG', 'image/jpeg': 'JPEG', 'image/webp': 'WebP' }
export const attachmentLabel = (mediaType, t = korean) => LABELS[mediaType] ?? t('파일')

/** 실패를 화면 문구로 바꾼다. 400·403·409의 서버 문구가 우선하고, 프록시가 본문 없이 413을 돌려줘도 한도 문구를 보인다. */
export function portfolioAttachmentErrorText(error, t = korean) {
  if (error?.status == null || error.status === 0) return t('서버에 연결하지 못했어요. 연결을 확인하고 다시 시도해 주세요.')
  if (error.status === 413) return t('파일은 1바이트~5 MiB까지 올릴 수 있어요.')
  if (error.status === 404) return t('파일을 찾지 못했어요. 이미 지워졌을 수 있어요.')
  // 서버 문구(400·403 잠금·409)는 사전에 있으면 번역하고 없으면 그대로 보인다
  return (error.message && t(error.message)) || t('요청을 처리하지 못했어요. 잠시 뒤 다시 시도해 주세요.')
}

/** 공개 화면의 내려받기 실패 문구. 404는 닫힌 링크·바뀐 파일, 401은 열린 뒤 비밀번호가 바뀐 경우(다시 넣을 곳이 없어 새로 열도록 안내), 403은 서버의 잠금 문구, 그 밖은 첨부 공통 문구다. */
export function publicDownloadErrorText(error, t = korean) {
  if (error?.status === 404) return t('파일을 받을 수 없어요. 링크가 닫혔거나 파일이 바뀌었을 수 있어요.')
  if (error?.status === 401) return t('비밀번호가 바뀌었을 수 있어요. 페이지를 새로 고쳐 다시 열어 주세요.')
  if (error?.status === 403) return t(error.message || '비밀번호를 여러 번 틀려 이 링크를 잠갔어요. 링크를 보낸 사람에게 새 링크를 받아 주세요.')
  return portfolioAttachmentErrorText(error, t)
}

/** 한 항목 첨부 목록의 전체·공개 건수. */
export function publicCounts(list) {
  const rows = Array.isArray(list) ? list : []
  return { total: rows.length, shared: rows.filter((row) => row.shared).length }
}
/** 항목 줄의 "첨부 N건 · 공개 M건". 첨부가 없으면 빈 문자열이다. */
export function attachmentCountText({ total, shared }, t = korean) {
  if (!total) return ''
  return shared ? t('첨부 {n}건 · 공개 {m}건', { n: total, m: shared }) : t('첨부 {n}건', { n: total })
}

async function failure(response, fallback) {
  const payload = await response.json().catch(() => null)
  return Object.assign(new Error(payload?.message || fallback), { status: response.status })
}

/**
 * request는 성공 응답의 data를 돌려주고 실패면 status를 담아 던지는 함수(apiRequest), fetcher는 토큰을 붙인 fetch(authorizedFetch)다.
 * publicFetcher는 로그인 토큰 없이 부르는 fetch이고 주소는 로그인 요청과 같은 API 기준 주소를 쓴다(공개 화면 전용).
 * 올리기는 확장자·크기를 먼저 확인하고 어기면 요청을 보내지 않는다. 개수·합계는 화면이 attachmentProblem에 넘겨 확인한다.
 */
export function createPortfolioAttachmentClient({ request, fetcher, publicFetcher = (path, options) => fetch(apiEndpoint(path), options) } = {}) {
  const q = encodeURIComponent
  const base = '/api/work/portfolio-attachments'
  return {
    list: (itemId) => request(itemId ? `${base}?itemId=${q(itemId)}` : base),
    async upload(itemId, picked) {
      const problem = attachmentProblem(picked)
      if (problem) throw Object.assign(new Error(problem), { status: 400, local: true })
      const form = new FormData()
      form.append('file', picked)
      form.append('itemId', itemId)
      return request(base, { method: 'POST', body: form })
    },
    setShared: (id, shared) => request(`${base}/${q(id)}`, { method: 'PUT', body: JSON.stringify({ shared }) }),
    remove: (id) => request(`${base}/${q(id)}`, { method: 'DELETE' }),
    async download(id) {
      const response = await fetcher(`${base}/${q(id)}/download`)
      if (!response.ok) throw await failure(response, '파일을 내려받지 못했어요.')
      return response.blob()
    },
    /** 비밀번호가 있으면 POST 본문으로 보낸다. 주소에는 넣지 않는다. */
    async downloadPublic(token, id, password = '') {
      const path = `/api/public/portfolios/${q(token)}/attachments/${q(id)}`
      const response = password
        ? await publicFetcher(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }) })
        : await publicFetcher(path)
      if (!response.ok) throw await failure(response, '파일을 내려받지 못했어요.')
      return response.blob()
    },
  }
}
