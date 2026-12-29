// 선배 인증·프로필·팁·질문·신고 API를 부르고 증빙 파일을 보내기 전에 확인한다. 서버 검사가 기준이며, 너무 큰 요청은 서버가 안내 없이 끊을 수 있다.
import { ALLOWED_EXTENSIONS, MAX_BYTES } from '../career/portfolioAttachments.mjs'

const MAX_FILES = 3
const MAX_TOTAL_BYTES = 10 * 1024 * 1024
const TOTAL_TEXT = '증빙 파일은 합계 10 MiB까지 올릴 수 있어요.'

/** 서버 선택지(mentor/MentorValues). 저장값이 한국어라 화면은 tr로 옮겨 보인다. */
export const JOB_GROUPS = ['개발', '기획', '디자인', '마케팅', '영업', '경영지원', '연구', '기타']
export const YEARS_BANDS = ['1~3년', '4~6년', '7~9년', '10년+']
export const TOPICS = ['면접', '포트폴리오', '이력서', '연봉 협상', '회사 생활', '직무 소개', '법률·세무', '기타']
export const EMPLOYMENTS = ['재직 중', '퇴사']
export const COMPANY_SIZES = ['1~9', '10~99', '100~999', '1000+']
export const PROFILE_STATUSES = [{ id: 'DRAFT', label: '작성 중' }, { id: 'PUBLIC', label: '공개' }, { id: 'RESTING', label: '쉬는 중' }]
const PROFILE_FIELDS = ['employment', 'jobSub', 'industry', 'companySize', 'intro', 'topics', 'showCompany', 'showEmployment', 'status', 'version']

/** 보내기 전 확인. 문제가 없으면 빈 문자열이다. */
export function evidenceProblem(files) {
  const list = Array.from(files ?? [])
  if (!list.length || list.length > MAX_FILES) return '증빙 파일은 1~3개를 올려 주세요.'
  if (list.some(({ name }) => !name.includes('.') || !ALLOWED_EXTENSIONS.includes(name.slice(name.lastIndexOf('.') + 1).toLowerCase()))) return 'PDF·PNG·JPG·WEBP 파일만 올릴 수 있어요.'
  if (list.some(({ size }) => !(size >= 1) || size > MAX_BYTES)) return '증빙 파일 한 개는 1바이트~5 MiB까지 올릴 수 있어요.'
  return list.reduce((sum, { size }) => sum + size, 0) > MAX_TOTAL_BYTES ? TOTAL_TEXT : ''
}

export function mentorErrorText(error) {
  if (!error?.status) return '서버에 연결하지 못했어요. 연결을 확인하고 다시 시도해 주세요.'
  if (error.status === 413) return TOTAL_TEXT
  return error.message || '요청을 처리하지 못했어요. 잠시 뒤 다시 시도해 주세요.'
}

/** 버전이 어긋난 409는 서버가 기본 문구를 준다. 이유를 말하는 409(지운 질문 등)는 그 문구를 그대로 보인다. */
export const staleError = (error) => error.status === 409 && error.message === '요청이 현재 상태와 충돌합니다.'

const query = (values) => Object.entries(values).filter(([, value]) => value !== undefined && value !== null && String(value).trim() !== '' && value !== 0)
  .map(([key, value]) => `${key}=${encodeURIComponent(String(value).trim())}`).join('&')
const only = (source, keys) => Object.fromEntries(keys.map((key) => [key, source[key]]))
const at = encodeURIComponent
const send = (method, body) => ({ method, ...(body ? { body: JSON.stringify(body) } : {}) })

/** request는 성공 응답의 data를 돌려주고 실패면 status를 담아 던지는 함수(apiRequest)다. */
export function createMentorClient({ request }) {
  return {
    me: () => request('/api/mentor/me'),
    async apply({ company, jobGroup, yearsBand, consent, files }) {
      const problem = evidenceProblem(files)
      if (problem) throw Object.assign(new Error(problem), { status: 400 })
      const form = new FormData()
      for (const file of files) form.append('files', file)
      form.append('company', company)
      form.append('jobGroup', jobGroup)
      form.append('yearsBand', yearsBand)
      form.append('consent', String(consent))
      return request('/api/mentor/applications', { method: 'POST', body: form })
    },
    cancel: () => request('/api/mentor/applications/pending', { method: 'DELETE' }),
    profile: () => request('/api/mentor/profile'),
    saveProfile: (draft) => request('/api/mentor/profile', { method: 'PUT', body: JSON.stringify(only(draft, PROFILE_FIELDS)) }),

    // 팁·질문. 서버는 모르는 칸을 거절하므로 받는 칸만 보낸다
    list: ({ kind, topic, jobGroup, q, sort, page }) => request(`/api/mentor/posts?${query({ kind, topic, jobGroup, q, sort, page })}`),
    post: (id) => request(`/api/mentor/posts/${at(id)}`),
    write: (draft) => request('/api/mentor/posts', send('POST', { ...only(draft, ['kind', 'title', 'body', 'topic', 'jobGroup']), anonymous: draft.kind === 'QUESTION' && draft.anonymous === true })),
    edit: (id, draft) => request(`/api/mentor/posts/${at(id)}`, send('PUT', only(draft, ['title', 'body', 'topic', 'jobGroup', 'version']))),
    remove: (id) => request(`/api/mentor/posts/${at(id)}`, send('DELETE')),
    reply: (postId, draft) => request(`/api/mentor/posts/${at(postId)}/replies`, send('POST', only(draft, ['kind', 'body']))),
    editReply: (id, draft) => request(`/api/mentor/replies/${at(id)}`, send('PUT', only(draft, ['body', 'version']))),
    removeReply: (id) => request(`/api/mentor/replies/${at(id)}`, send('DELETE')),
    accept: (postId, replyId) => request(`/api/mentor/posts/${at(postId)}/accepted`, send('PUT', { replyId: replyId ?? null })),
    helpful: (kind, id, on) => request(`/api/mentor/helpful/${at(kind)}/${at(id)}`, send(on ? 'PUT' : 'DELETE')),
    similar: (title) => request(`/api/mentor/questions/similar?${query({ title })}`),
    report: (draft) => request('/api/mentor/reports', send('POST', only(draft, ['targetKind', 'targetId', 'reason']))),
    publicProfile: (userId) => request(`/api/mentor/users/${at(userId)}`),
    agreeRules: () => request('/api/mentor/rules/agreement', send('POST')),
  }
}
