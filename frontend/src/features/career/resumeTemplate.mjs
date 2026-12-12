// 이력서 템플릿(PR-25): 템플릿 순서·제목, 넣을 기록 선택, 항목 조립, 보유 기술 추천, 내보내기 모양을 한곳에서 정한다(설계 docs/superpowers/specs/2026-12-12-resume-template-design.md).
import { korean, periodLabel } from './careerPeriods.mjs'
import { activityTypeLabel } from './careerModel.mjs'

export const SECTION_IDS = ['profile', 'contact', 'education', 'career', 'activities', 'portfolio', 'skills', 'certificates', 'languages', 'awards']
/** 숨길 수 있는 항목. 서버 FeatureInput.RESUME_HIDEABLE과 같은 순서다. */
export const HIDEABLE_SECTIONS = ['contact', 'education', 'career', 'activities', 'portfolio', 'skills', 'certificates', 'languages', 'awards']
const HEADINGS = { contact: '연락처', education: '학력', career: '경력', activities: '활동', portfolio: '포트폴리오', skills: '보유 기술', certificates: '자격증', languages: '어학', awards: '수상' }

export const TEMPLATES = [
  { id: 'entry', label: '신입', summary: '학력과 활동을 먼저 보여요', order: ['profile', 'contact', 'education', 'activities', 'skills', 'certificates', 'languages', 'awards', 'career', 'portfolio'], headings: { ...HEADINGS, activities: '활동·프로젝트', career: '경력·인턴' } },
  { id: 'experienced', label: '경력', summary: '경력과 프로젝트를 먼저 보여요', order: ['profile', 'contact', 'career', 'activities', 'skills', 'certificates', 'languages', 'education', 'awards', 'portfolio'], headings: { ...HEADINGS, activities: '프로젝트' } },
  { id: 'skills', label: '기술 중심', summary: '보유 기술과 결과물을 먼저 보여요', order: ['profile', 'contact', 'skills', 'activities', 'portfolio', 'career', 'certificates', 'languages', 'education', 'awards'], headings: { ...HEADINGS, activities: '프로젝트·활동' } },
]
/** 템플릿이 없거나 모르는 값이면 경력 템플릿이다(지금 내보내기 순서와 가장 가깝다). */
export const templateOf = (id) => TEMPLATES.find((t) => t.id === id) ?? TEMPLATES[1]

const byDesc = (key) => (a, b) => String(b[key] ?? '').localeCompare(String(a[key] ?? ''))
const sortCareers = (list) => list.map((c) => ({ c, key: c.startDate || c.endDate || '' })).sort((a, b) => b.key.localeCompare(a.key)).map(({ c }) => c)
const pick = (ids, list) => { const set = new Set(ids); return list.filter((row) => set.has(row.id)) }

/** 이력서에 넣을 기록. 선택 배열이 없으면(예전 이력서) 경력 전체·활동 없음·포트폴리오 없음. 지워진 ID는 목록에 없어 저절로 빠진다. */
export function selectRecords(resume, { careers = [], activities = [], portfolio = [] }) {
  return {
    careers: sortCareers(Array.isArray(resume?.careerIds) ? pick(resume.careerIds, careers) : [...careers]),
    activities: (Array.isArray(resume?.activityIds) ? pick(resume.activityIds, activities) : []).sort(byDesc('date')),
    portfolio: (Array.isArray(resume?.portfolioIds) ? pick(resume.portfolioIds, portfolio) : []).sort(byDesc('updatedAt')),
  }
}

/** 화면의 처음 체크 상태이자 저장할 값. 저장하면 늘 배열로 보낸다(설계 5-3). */
export function initialSelection(resume, careers = []) {
  if (!Array.isArray(resume?.careerIds)) return { careerIds: careers.map((c) => c.id), activityIds: [], portfolioIds: [] }
  return { careerIds: [...resume.careerIds], activityIds: Array.isArray(resume.activityIds) ? [...resume.activityIds] : [], portfolioIds: Array.isArray(resume.portfolioIds) ? [...resume.portfolioIds] : [] }
}

/**
 * 넣을 기록 체크 한 번. 선택이 아직 없는 예전 이력서는 경력 목록을 다 불러온 뒤에만 고정한다
 * (빈 목록으로 고정하면 '경력 전체'가 사라진다). 고정할 수 없으면 null.
 */
export function toggleSelection(resume, careers, key, id, careersReady) {
  if (!Array.isArray(resume?.careerIds) && !careersReady) return null
  const selection = initialSelection(resume, careers)
  const ids = selection[key]
  return { ...selection, [key]: ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id] }
}

/** 선택을 저장한 이력서에서 아직 고르지 않은 기록 수. 한 번도 저장하지 않았으면 0이다. */
export function unselectedCount(resume, { careers = [], activities = [], portfolio = [] }) {
  if (!['careerIds', 'activityIds', 'portfolioIds'].every((key) => Array.isArray(resume?.[key]))) return 0
  const missing = (ids, list) => list.filter((row) => !ids.includes(row.id)).length
  return missing(resume.careerIds, careers) + missing(resume.activityIds, activities) + missing(resume.portfolioIds, portfolio)
}

const joined = (parts) => parts.map((p) => String(p ?? '').trim()).filter(Boolean).join(' · ')
const entryLines = (list, keys) => (Array.isArray(list) ? list : []).map((row) => joined(keys.map((k) => row?.[k]))).filter(Boolean)

/**
 * 이미 고른 기록으로 템플릿 순서의 항목 목록을 만든다. 빈 항목과 숨긴 항목은 뺀다.
 * 반환: profile은 { id, name, headline, years }, 나머지는 { id, heading, text? | lines? | table? | items? }
 */
export function composeResume(resume, { careers = [], activities = [], portfolio = [] }, { maskCompany = false, t = korean } = {}) {
  const r = resume ?? {}
  const template = templateOf(r.template)
  const hidden = new Set(Array.isArray(r.hiddenSections) ? r.hiddenSections : [])
  const build = {
    profile: () => ({ name: r.name ?? '', headline: r.headline ?? '', years: r.years }),
    contact: () => { const line = joined([r.email, r.phone, ...(Array.isArray(r.links) ? r.links : [])]); return line ? { lines: [line] } : null },
    education: () => (String(r.education ?? '').trim() ? { text: String(r.education).trim() } : null),
    skills: () => (String(r.skills ?? '').trim() ? { text: String(r.skills).trim() } : null),
    career: () => (careers.length ? { table: { head: [t('기간'), t('역할'), t('소속'), t('프로젝트')], rows: careers.map((c) => [periodLabel(c, t), c.role ?? '', maskCompany && c.company ? t('회사명 비공개') : c.company ?? '', c.title ?? '']) } } : null),
    activities: () => (activities.length ? { items: activities.map((a) => ({ title: a.title ?? '', meta: joined([a.endDate ? a.date + ' ~ ' + a.endDate : a.date, a.activityType ? t(activityTypeLabel(a.activityType)) : '', a.role]), bullets: Array.isArray(a.achievements) ? a.achievements.filter(Boolean) : [] })) } : null),
    portfolio: () => (portfolio.length ? { items: portfolio.map((p) => ({ title: p.title ?? '', meta: p.kind ?? '', bullets: Array.isArray(p.links) ? p.links : [] })) } : null),
    certificates: () => { const lines = entryLines(r.certificates, ['name', 'issuer', 'date']); return lines.length ? { lines } : null },
    languages: () => { const lines = entryLines(r.languages, ['test', 'score', 'date']); return lines.length ? { lines } : null },
    awards: () => { const lines = entryLines(r.awards, ['name', 'issuer', 'date']); return lines.length ? { lines } : null },
  }
  const out = []
  for (const id of template.order) {
    if (id !== 'profile' && hidden.has(id)) continue
    const body = build[id]()
    if (!body) continue
    out.push(id === 'profile' ? { id, ...body } : { id, heading: t(template.headings[id]), ...body })
  }
  return out
}

const words = (text) => String(text ?? '').split(/[,·/]/).map((w) => w.trim()).filter(Boolean)

/** 고른 경력의 기술 스택과 활동의 기술 태그 중 보유 기술에 없는 것(대소문자 무시). 최대 12개. */
export function skillSuggestions(skills, careers = [], activities = []) {
  const seen = new Set(words(skills).map((w) => w.toLowerCase()))
  const out = []
  for (const word of [...careers.flatMap((c) => words(c.stack)), ...activities.flatMap((a) => (Array.isArray(a.skillTags) ? a.skillTags : []))]) {
    const key = String(word).trim().toLowerCase()
    if (!key || seen.has(key)) continue
    seen.add(key)
    out.push(String(word).trim())
    if (out.length === 12) break
  }
  return out
}

/** 조립 결과를 docExport.sectionsToHtml 입력으로 바꾼다. */
export function toExportSections(sections, t = korean) {
  const out = []
  for (const s of sections) {
    if (s.id === 'profile') {
      out.push({ type: 'title', text: s.name })
      const meta = joined([s.headline, Number(s.years) > 0 ? t('경력 {n}년', { n: s.years }) : ''])
      if (meta) out.push({ type: 'meta', text: meta })
      continue
    }
    out.push({ type: 'h2', text: s.heading })
    if (s.text) out.push({ type: 'p', text: s.text })
    if (s.lines) out.push({ type: 'list', items: s.lines })
    if (s.table) out.push({ type: 'table', head: s.table.head, rows: s.table.rows })
    for (const item of s.items ?? []) {
      out.push({ type: 'h3', text: item.title })
      if (item.meta) out.push({ type: 'p', text: item.meta })
      if (item.bullets.length) out.push({ type: 'list', items: item.bullets })
    }
  }
  return out
}

/** 저장 본문: 템플릿은 늘 유효한 값, 세 선택은 늘 배열이다(설계 5-3, 저장하면 선택이 고정된다). */
export function resumeSaveBody(draft, careers = []) {
  return { ...draft, template: templateOf(draft?.template).id, ...initialSelection(draft, careers) }
}

/** 첫 칸(이름·시험)이 빈 자격증·어학·수상 줄 수. 서버가 거부하므로 화면에서 저장을 막는다. */
export function blankEntries(resume) {
  const blank = (list, key) => (Array.isArray(list) ? list : []).filter((row) => !String(row?.[key] ?? '').trim()).length
  return blank(resume?.certificates, 'name') + blank(resume?.awards, 'name') + blank(resume?.languages, 'test')
}
