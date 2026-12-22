// 계정에 하나뿐인 문서(이력서 /api/work/resume, 자기소개서 /api/work/cover-letter, 프로젝트 캔버스 /api/planner/canvas)를 불러오고 version으로 저장한다(PR-07 7단계, PR-25 Q-41).
// 로그아웃 상태에서는 서버를 부르지 않는다.
import { effectScope, reactive, watch } from 'vue'
import { session } from '../auth/session.js'
import { apiRequest } from '../auth/apiRequest.js'
import { errorKind } from './recordClient.mjs'

// 이력서 템플릿(PR-25): 선택 ID가 null이면 한 번도 고르지 않은 예전 이력서다. 화면은 저장할 때 늘 배열로 보낸다
const RESUME_FIELDS = ['name', 'headline', 'years', 'skills', 'education', 'template', 'hiddenSections', 'careerIds', 'activityIds', 'portfolioIds', 'certificates', 'languages', 'awards', 'email', 'phone', 'links']
const RESUME = { path: '/api/work/resume', fields: RESUME_FIELDS, empty: () => ({ name: '', headline: '', years: 0, skills: '', education: '', template: '', hiddenSections: [], careerIds: null, activityIds: null, portfolioIds: null, certificates: [], languages: [], awards: [], email: '', phone: '', links: [] }), required: 'name' }
/** 자기소개서 칸(개편안 문서 유형 표: 지원 동기·직무 역량·문제 해결·협업·성장 경험). 제목은 서버 필수 값이다. */
export const COVER_LETTER_SECTIONS = [
  { key: 'motivation', label: '지원 동기' },
  { key: 'competency', label: '직무 역량' },
  { key: 'problemSolving', label: '문제 해결' },
  { key: 'collaboration', label: '협업' },
  { key: 'growth', label: '성장 경험' },
]
const COVER_LETTER = { path: '/api/work/cover-letter', fields: ['title', ...COVER_LETTER_SECTIONS.map((s) => s.key)], empty: () => ({ title: '', motivation: '', competency: '', problemSolving: '', collaboration: '', growth: '' }), required: 'title' }

export const createResumeStore = (options = {}) => createSingleDocStore({ ...RESUME, ...options })
export const createCoverLetterStore = (options = {}) => createSingleDocStore({ ...COVER_LETTER, ...options })

export function createSingleDocStore({ path, fields: FIELDS, empty, required, request = apiRequest, owner = () => session.userId }) {
  const pick = (row) => ({ ...empty(), ...Object.fromEntries(FIELDS.filter((key) => row?.[key] !== undefined).map((key) => [key, row[key]])) })
  const state = reactive({ value: empty(), version: 0, loaded: false, loading: false, error: null })
  const scope = effectScope(true)
  // unread: 409로 거절됐는데 최신 문서를 못 읽은 version. 다시 보내지 않고 최신 문서부터 읽는다(IMP-043)
  let generation = 0, unread = null
  const staleError = () => Object.assign(new Error('계정이 바뀌어 이전 요청의 결과를 반영하지 않았어요.'), { kind: 'stale' })
  scope.run(() => watch(owner, () => { generation++; unread = null; Object.assign(state, { value: empty(), version: 0, loaded: false, loading: false, error: null }) }, { flush: 'sync' }))

  async function load() {
    if (!owner()) return state
    const expected = generation
    Object.assign(state, { loading: true, error: null })
    try {
      const row = await request(path)
      if (expected !== generation) return state
      Object.assign(state, { value: pick(row), version: row?.version ?? 0, loaded: true })
    } catch (error) {
      error.kind ??= errorKind(error)
      if (expected === generation) state.error = error
    } finally {
      if (expected === generation) state.loading = false
    }
    return state
  }

  /** 처음 저장(version 0)은 version 없이 보낸다. 충돌이면 최신 문서를 error.latest로 준다. 자동으로 덮어쓰지 않는다. */
  async function save(fields) {
    const expected = generation
    const body = { ...pick(fields), ...(required ? { [required]: String(fields[required] ?? '').trim() } : {}), ...(state.version ? { version: state.version } : {}) }
    try {
      if (unread === state.version) throw Object.assign(new Error('다른 곳에서 먼저 고쳤어요.'), { status: 409 })
      const row = await request(path, { method: 'PUT', body: JSON.stringify(body) })
      if (expected !== generation) throw staleError()
      Object.assign(state, { value: pick(row), version: row.version })
      return state.value
    } catch (error) {
      error.kind ??= errorKind(error)
      if (error.kind === 'conflict' && expected === generation) {
        unread = null
        try {
          const latest = await request(path)
          error.latest = pick(latest)
          error.latestVersion = latest?.version ?? 0
        } catch { Object.assign(error, { latest: null, kind: 'unread' }) }
        if (expected !== generation) throw staleError()
        if (error.kind === 'unread') unread = state.version
      }
      throw error
    }
  }
  /** 비교 화면에서 고른 최신 값을 기준으로 삼는다. */
  function adopt(latest, version) { Object.assign(state, { value: pick(latest), version }) }

  return { state, load, save, adopt, stop: () => scope.stop() }
}
