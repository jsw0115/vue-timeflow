// 업무 히스토리의 프로젝트 이름과 인수인계 문서에 담을 값, 내보낼 본문을 만든다(DEC-258·DEC-260).
import { isSecretLine } from './secrets.mjs'
import { mdText } from './workSummary.mjs'

/** 일지에 남은 이름, WBS 제목, '이름 없는 프로젝트' 순이다. summarize는 이름이 없으면 name에 projectId를 준다. */
export function projectName(project, titles, untitled = '이름 없는 프로젝트') {
  const name = String(project.name ?? '').trim()
  return (name !== project.projectId && name) || titles.get(project.projectId) || untitled
}

// 1000자에서 자른 자리가 글자 한가운데(surrogate pair)면 남은 반쪽을 버린다
const clip = (text) => text.slice(0, 1000).replace(/[\uD800-\uDBFF]$/, '')
export const handoverItems = (projects, titles) => projects.map((project) => ({
  projectId: project.projectId, name: projectName(project, titles), md: project.md, tasks: clip((project.titles ?? []).join(', ')),
}))

const TEXTS = [['pending', '진행중 · 미완료 업무'], ['contacts', '관련 담당자 · 연락처'], ['cautions', '주의사항']]
const linesOf = (value) => String(value ?? '').split('\n').map((line) => line.trim()).filter(Boolean)
export const secretCount = (doc) => TEXTS.reduce((count, [key]) => count + linesOf(doc[key]).filter(isSecretLine).length, 0)

/** 문서 본문(한국어). 비밀번호로 보이는 줄은 뺀다. writtenOn은 문서를 만든 날(계정 기준)이다. */
export function handoverSections(doc, writtenOn) {
  const people = doc.author ? `인계자 ${doc.author} → 인수자 ${doc.receiver}` : `인수자 ${doc.receiver}`
  const sections = [
    { type: 'title', text: doc.title },
    { type: 'meta', text: `기간 ${doc.from} ~ ${doc.to} · ${people} · 작성일 ${writtenOn}` },
    { type: 'h2', text: '업무 범위 및 누적 MD' },
    { type: 'table', head: ['프로젝트', '누적 MD', '주요 작업'], rows: doc.items.map((item) => [item.name, mdText(item.md), item.tasks ?? '']) },
  ]
  for (const [key, heading] of TEXTS) {
    const items = linesOf(doc[key]).filter((line) => !isSecretLine(line))
    if (items.length) sections.push({ type: 'h2', text: heading }, { type: 'list', items })
  }
  return sections
}
