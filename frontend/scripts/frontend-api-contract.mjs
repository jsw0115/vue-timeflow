// 실제 컨트롤러와 입력 규칙을 대조해 프런트엔드 API 목록·명세·OpenAPI를 생성한다.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { generateCurrent, splitTop } from './design-docs/current.mjs'

const root = fileURLToPath(new URL('../../', import.meta.url))
const destination = 'docs/api/frontend-backend-2026-10-10/'
const walk = directory => readdirSync(directory, { withFileTypes: true }).flatMap(entry => entry.isDirectory() ? walk(path.join(directory, entry.name)) : [path.join(directory, entry.name)])
const java = walk(path.join(root, 'backend/src/main/java/kr/timebar/diary')).filter(file => file.endsWith('.java')).map(file => readFileSync(file, 'utf8'))
let operations
generateCurrent(root, (name, value) => { if (name.endsWith('current-operations.json')) operations = JSON.parse(value) })
operations.sort((a, b) => a.route.localeCompare(b.route) || a.method.localeCompare(b.method))
const schemas = {}
const string = (maxLength = 200) => ({ type: 'string', maxLength })
const integer = (minimum, maximum) => ({ type: 'integer', ...(minimum == null ? {} : { minimum }), ...(maximum == null ? {} : { maximum }) })
const boolean = { type: 'boolean' }
const date = { type: 'string', format: 'date' }
const array = items => ({ type: 'array', items, maxItems: 500 })
const object = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false })
const ref = name => ({ $ref: '#/components/schemas/' + name })
const choice = (...values) => ({ type: 'string', enum: values })
const enumValues = {}
for (const source of java) for (const match of source.matchAll(/(?:public )?enum (\w+)\s*\{([^;{}]+)/g)) {
  const values = match[2].split(',').map(value => value.trim()).filter(value => /^[A-Za-z][A-Za-z_]*$/.test(value))
  if (values.length) enumValues[match[1]] = values
}
function javaType(type) {
  type = type.replaceAll(' ', '')
  if (enumValues[type.split('.').at(-1)]) return choice(...enumValues[type.split('.').at(-1)])
  if (type === 'Void' || type === 'void') return { type: 'null' }
  if (type === 'T') return {}
  const page = type.match(/^(Page|SearchPage)<(.+)>$/)
  if (page) return object({ items: array(javaType(page[2])), nextCursor: { type: ['string', 'null'] }, hasNext: boolean, ...(page[1] === 'SearchPage' ? { indexing: boolean } : {}) }, ['items', 'nextCursor', 'hasNext', ...(page[1] === 'SearchPage' ? ['indexing'] : [])])
  if (['long', 'Long', 'int', 'Integer'].includes(type)) return integer()
  if (['double', 'Double', 'float', 'Float'].includes(type)) return { type: 'number' }
  if (['boolean', 'Boolean'].includes(type)) return boolean
  if (type === 'LocalDate') return date
  if (type === 'Instant') return { type: 'string', format: 'date-time' }
  if (type.startsWith('List<')) return array(javaType(type.slice(5, -1)))
  if (type.startsWith('Map<') || type === '?') return { type: 'object', additionalProperties: true }
  if (type === 'String' || /Time/.test(type)) return { type: 'string' }
  return ref(type)
}
function argumentText(source, offset) {
  let depth = 0, quote = false
  for (let index = offset; index < source.length; index++) {
    const char = source[index]
    if (char === '"' && source[index - 1] !== '\\') quote = !quote
    if (!quote && char === '(') depth++
    if (!quote && char === ')' && --depth === 0) return source.slice(offset + 1, index)
  }
  throw Error('Unbalanced record')
}
for (const source of java) for (const match of source.matchAll(/public record (\w+)(?:<[^>]+>)?\s*\(/g)) {
  // Download는 첨부 내려받기의 서버 안쪽 값(byte[] 본문)이라 응답 schema가 아니다
  // Application은 선배 인증 저장소 안쪽 값(계정 ID 포함)이라 응답 schema가 아니다
  if (match[1] === 'ApiResponse' || match[1] === 'FeaturePage' || match[1] === 'Download' || match[1] === 'Application') continue
  const fields = splitTop(argumentText(source, match.index + match[0].length - 1))
  const properties = {}, required = []
  for (const field of fields) {
    const cleaned = field.replace(/@\w+(?:\((?:[^()"']|"(?:\\.|[^"\\])*"|'[^']*')*\))?\s*/g, '').trim()
    const parts = cleaned.match(/^(.+?)\s+(\w+)$/)
    if (!parts) throw Error('Unparsed DTO field: ' + cleaned)
    properties[parts[2]] = javaType(parts[1])
    const definition = properties[parts[2]]
    const min = field.match(/@Min\((\d+)\)/), max = field.match(/@Max\((\d+)\)/), size = field.match(/@Size\(([^)]*)\)/)
    if (min) definition.minimum = Number(min[1])
    if (max) definition.maximum = Number(max[1])
    if (/@Positive(?:\s|$)/.test(field)) definition.minimum = 1
    if (/@PositiveOrZero/.test(field)) definition.minimum = 0
    if (/@Email/.test(field)) definition.format = 'email'
    if (size) for (const bound of size[1].matchAll(/(min|max)\s*=\s*(\d+)/g)) definition[bound[1] + (definition.type === 'array' ? 'Items' : 'Length')] = Number(bound[2])
    if (/@NotBlank|@NotNull|@NotEmpty|@AssertTrue/.test(field)) required.push(parts[2])
    else if (!['int', 'long', 'boolean', 'double', 'float'].includes(parts[1])) properties[parts[2]] = { anyOf: [definition, { type: 'null' }] }
  }
  schemas[match[1]] = object(properties, required)
}
// 플래너 생성은 버전 생략/0, 변경은 조회한 공개 버전 1 이상을 요구한다.
schemas.PlannerItem.properties.version = integer(1)
schemas.PlannerItem.required.push('version')
schemas.PlannerItemCreate = object({ ...schemas.PlannerItem.properties, version: integer(0, 0) }, schemas.PlannerItem.required.filter(field => field !== 'version'))
schemas.PlannerItemUpdate = object({ ...schemas.PlannerItem.properties }, [...schemas.PlannerItem.required])
const clock = { type: 'string', pattern: '^(?:[01][0-9]|2[0-3]):[0-5][0-9]$' }
schemas.RecurrenceException = object({ date, action: choice('skip', 'override'), title: string(), startTime: clock, endTime: clock }, ['date', 'action'])
schemas.RecurrenceException.description = 'skip은 그 날짜의 회차를 뺀다. override는 일정에서만 쓰며 그 회차의 title·startTime·endTime 중 바꾼 필드만 담는다(하나 이상 필수, 날짜는 바꾸지 않는다). 종료는 시작 이후여야 하고 종료 시각은 회차 종료일에 적용된다. 루틴은 skip만 받는다.'
schemas.Recurrence = object({ frequency: choice('none', 'daily', 'weekly', 'monthly', 'yearly'), interval: integer(1, 99), weekdays: array(integer(0, 6)), endMode: choice('never', 'until', 'count'), until: { type: 'string', description: 'endMode=until이면 유효한 YYYY-MM-DD. 그 외 빈 문자열 허용.' }, count: integer(1, 999), exceptions: { type: 'array', maxItems: 366, items: ref('RecurrenceException') } }, ['frequency'])
schemas.Recurrence.description = 'frequency=none 외에는 interval/endMode가 필수. weekly는 weekdays 최소 1개. until 종료는 시작일 이상. count 종료는 count 필수. 존재하지 않는 월말·윤년 회차는 건너뛴다. exceptions는 회차 예외 목록(쉬는 날·회차 변경, 최대 366개, 한 날짜에 하나)이다. 쉬는 날은 그 날짜의 회차를 빼지만 count 종료의 회차 수에는 포함된다. 회차 변경은 그 회차의 제목·시각만 바꾼다.'
schemas.Goal = object({ count: integer(1, 9999), unit: string() }, ['count', 'unit'])
schemas.TemplateBlock = object({ time: { type: 'string', pattern: '^(?:[01][0-9]|2[0-3]):[0-5][0-9]$' }, title: string(), duration: integer(1, 1440) }, ['time', 'title'])
schemas.BoardColumn = object({ id: string(), title: string(), wip: integer(0, 500) }, ['id', 'title', 'wip'])
schemas.BoardCard = object({ id: string(), columnId: string(), title: string(), assignee: string(), due: { type: 'string' }, priority: choice('low', 'normal', 'high'), labels: array(string()), checklist: array(object({ text: string(), done: boolean }, ['text', 'done'])), plannerBlock: string(), order: integer(0, 10000) }, ['id', 'columnId', 'title', 'priority', 'order'])
// 업무일지(설계 4절). 프로젝트는 ID 형식만 본다(지운 프로젝트의 옛 기록도 다시 저장한다)
const workItem = { id: { ...string(100), minLength: 1 }, projectId: { ...string(100), minLength: 1 }, projectName: string(), sub: string(), title: { ...string(), minLength: 1 } }
schemas.WorkLogItem = object({ ...workItem, details: { ...array(string(500)), maxItems: 50 }, status: choice('done', 'doing', 'planned'), excluded: boolean }, ['id', 'projectId', 'title', 'status'])
schemas.WorkShare = object({ projectId: workItem.projectId, md: { type: 'number', exclusiveMinimum: 0, maximum: 1, multipleOf: 0.01 } }, ['projectId', 'md'])
schemas.WorkFeature = object({ projectId: workItem.projectId, sub: string(), md: { type: 'number', exclusiveMinimum: 0, maximum: 1, multipleOf: 0.01 } }, ['projectId', 'md'])
schemas.WorkWeekItem = object({ ...workItem, state: choice('todo', 'doing', 'done', 'hold'), carried: integer(0, 10000) }, ['id', 'projectId', 'title', 'state', 'carried'])
schemas.WorkRate = object({ projectId: workItem.projectId, rate: integer(0, 1e12) }, ['projectId', 'rate'])
const classWords = { ...array(string(200)), maxItems: 500 }
schemas.WorkCategory = object({ id: workItem.id, name: { ...string(200), minLength: 1 }, projectIds: classWords, keywords: classWords, names: classWords }, ['id', 'name'])
schemas.WorkMove = object({ key: { ...string(1200), minLength: 1 }, categoryId: workItem.id }, ['key', 'categoryId'])
schemas.WorkDefectPick = object({ number: { type: 'string', pattern: '^[0-9]{4,10}$' }, type: choice('defect', 'improve', 'spec') }, ['number', 'type'])
const optional = definition => ({ anyOf: [definition, { type: 'null' }] })
schemas.WorkLaborItem = object({ id: workItem.id, title: workItem.title, role: optional(string(100)), projectId: optional(string(100)), people: integer(1, 100), days: integer(1, 31), ratio: integer(1, 100), rate: optional(integer(0, 1e8)), actualMd: { type: 'number', minimum: 0, maximum: 3100, multipleOf: 0.01 } }, ['id', 'title', 'people', 'days', 'ratio', 'actualMd'])
schemas.WorkHandoverItem = object({ projectId: optional(string(100)), name: workItem.title, md: { type: 'number', minimum: 0, maximum: 400, multipleOf: 0.01 }, tasks: optional(string(1000)) }, ['name', 'md'])
const booleans = new Set('pinned actionable open favorite read live published popup paused notify completed openRecords enabled'.split(' '))
const numbers = { amount: integer(-1e12, 1e12), duration: integer(1, 1440), alarm: integer(0, 10080), leaveDays: { type: 'number', minimum: 0.5, maximum: 365, multipleOf: 0.5 }, expense: { type: 'number', minimum: 0, maximum: 1e8 }, md: { type: 'number', minimum: 0, maximum: 100000 }, progress: { type: 'number', minimum: 0, maximum: 100 }, years: integer(0, 100), days: integer(3, 100), capacity: integer(2, 500), reminderMinutes: integer(0, 1440), minMinutes: integer(1, 600) }
const arrays = { tags: array(string()), achievements: array(string()), skillTags: array(string()), links: { ...array(string(2000)), maxItems: 10 }, activityIds: { ...array(string(100)), maxItems: 20 }, notifyDays: array(integer(0, 365)), attendeeIds: array(string(36)), itemIds: array(string(100)), blocks: array(ref('TemplateBlock')), columns: array(ref('BoardColumn')), cards: array(ref('BoardCard')) }
const featureSource = java.find(source => source.includes('public enum FeatureType'))
for (const match of featureSource.matchAll(/(\w+)\("([^"]*)",\s*"([^"]*)"\)/g)) {
  const [_, name, fields] = match, required = match[3].split(' ').filter(Boolean)
  if (['ACTUAL_SESSION', 'BACKUP_JOB', 'DOC_VERSION', 'CAREER_HISTORY', 'WORK_LOG_HISTORY', 'WORK_IMPORT_UNDO', 'DISMISSED_REMINDER', 'TEAM_RESULT_APPROVAL', 'TICKET_TRIAGE'].includes(name)) continue // 서버 명령 전용 저장 종류는 일반 CRUD 입력을 노출하지 않는다.
  const properties = {}
  for (const field of fields.split(' ')) {
    properties[field] = booleans.has(field) ? boolean : numbers[field] ?? arrays[field] ?? (['date', 'startDate', 'endDate', 'from', 'to', 'deadline', 'appliedDate', 'interviewDate'].includes(field) ? date : ['startedAt', 'endedAt'].includes(field) ? { type: 'string', format: 'date-time' } : field === 'value' ? { oneOf: [{ type: 'object', additionalProperties: true }, { type: 'array', items: {} }] } : field === 'recurrence' ? ref('Recurrence') : field === 'goal' ? ref('Goal') : string(['body', 'handover', 'problem', 'process', 'outcome', 'contribution', 'duties', 'motivation', 'competency', 'problemSolving', 'collaboration', 'growth'].includes(field) ? 20000 : 200))
  }
  if (name === 'ROUTINE_RECORD') properties.days = { ...array(integer(0, 6)), minItems: 1 }
  if (name === 'FOCUS') properties.mode = choice('pomodoro', 'stopwatch', 'free')
  if (name === 'MONEY') properties.type = choice('in', 'out')
  if (name === 'WORK_RECORD') { properties.type = choice('연차', '반차', '외근', '출장', '이직', '휴무'); properties.half = choice('오전', '오후'); for (const key of ['booking', 'approval', 'claim']) properties[key] = choice('', 'todo', 'done') }
  if (name === 'WORK_LOG') { properties.items = { ...array(ref('WorkLogItem')), maxItems: 50 }; properties.shares = { ...array(ref('WorkShare')), maxItems: 50 }; properties.features = { ...array(ref('WorkFeature')), maxItems: 50 }; properties.startTime = clock; properties.endTime = clock }
  if (name === 'WORK_WEEK') properties.items = { ...array(ref('WorkWeekItem')), maxItems: 200 }
  if (name === 'WORK_RATE') properties.rates = { ...array(ref('WorkRate')), maxItems: 100 }
  if (name === 'WORK_CLASSIFY') { properties.categories = { ...array(ref('WorkCategory')), maxItems: 50 }; properties.moves = { ...array(ref('WorkMove')), maxItems: 500 }; properties.items = { ...array(ref('WorkDefectPick')), maxItems: 2000 } }
  if (name === 'WORK_LABOR') { properties.items = { ...array(ref('WorkLaborItem')), maxItems: 100 }; properties.confirmedAt = { type: 'string', format: 'date-time' } }
  if (name === 'WORK_HANDOVER') { properties.items = { ...array(ref('WorkHandoverItem')), minItems: 1, maxItems: 100 }; for (const key of ['receiver', 'author']) properties[key] = string(100); for (const key of ['pending', 'contacts', 'cautions']) properties[key] = string(5000) }
  if (name === 'COMMUNITY') { properties.joinPolicy = choice('open', 'approval'); properties.visibility = choice('public', 'private') }
  if (name === 'CHALLENGE') { properties.verify = choice('self', 'record'); properties.windowStart = clock; properties.windowEnd = clock }
  if (name === 'CAREER_ACTIVITY') { properties.activityType = choice('work', 'intern', 'part-time', 'freelance', 'project', 'study', 'community'); properties.visibility = choice('private') }
  if (name === 'CAREER') { properties.employmentType = choice('full-time', 'contract', 'intern', 'part-time', 'freelance', 'other'); properties.employmentStatus = choice('current', 'ended') }
  if (name === 'RESUME') {
    const picks = { ...array(string(100)), maxItems: 200 }
    const entry = (first, second, secondLength = 200) => ({ ...array(object({ [first]: { ...string(), minLength: 1 }, [second]: string(secondLength), date: { type: 'string', pattern: '^$|^\\d{4}-\\d{2}(-\\d{2})?$' } }, [first])), maxItems: 30 })
    Object.assign(properties, { template: choice('entry', 'experienced', 'skills'), hiddenSections: { ...array(choice('contact', 'education', 'career', 'activities', 'portfolio', 'skills', 'certificates', 'languages', 'awards')), maxItems: 9 }, careerIds: picks, activityIds: picks, portfolioIds: picks, certificates: entry('name', 'issuer'), awards: entry('name', 'issuer'), languages: entry('test', 'score', 100), email: { ...string(), format: 'email' }, phone: { ...string(40), pattern: '^[0-9 +()\\-]*$' }, education: string(2000) })
  }
  if (name === 'TICKET') Object.assign(properties, { category: choice('GENERAL', 'BUG', 'IMPROVEMENT'), screen: { ...string(), pattern: '^/$|^(/(:[A-Za-z]{1,30}|[a-z][a-z0-9-]{0,30})){1,6}$' }, appVersion: { ...string(20), pattern: '^[0-9A-Za-z.+-]{1,20}$' }, platform: choice('web', 'ios', 'android', 'desktop'), viewport: { ...string(), pattern: '^[0-9]{1,5}x[0-9]{1,5}$' }, userAgent: { ...string(), minLength: 1 } })
  if (name === 'PORTFOLIO_BUNDLE') properties.itemIds = { ...array(string(100)), minItems: 1, maxItems: 50 }
  if (name === 'JOB_APPLICATION') { properties.status = choice('interested', 'preparing', 'applied', 'screening-passed', 'interview', 'accepted', 'rejected', 'on-hold', 'withdrawn'); properties.postingUrl = string(2000) }
  for (const field of required) if (properties[field]?.type === 'string') properties[field] = { ...properties[field], minLength: 1 }
  for (const [field, definition] of Object.entries(properties)) if (!required.includes(field)) properties[field] = { anyOf: [definition, { type: 'null' }] }
  schemas[name + 'Create'] = object(properties, required)
  schemas[name + 'Update'] = object({ ...properties, version: integer(1) }, [...required, 'version'])
  schemas[name + 'Upsert'] = object({ ...properties, version: integer(1) }, required)
  schemas[name + 'Response'] = { type: 'object', properties: { ...properties, id: string(100), version: integer(1), createdAt: { type: 'string', format: 'date-time' }, updatedAt: { type: 'string', format: 'date-time' } }, additionalProperties: true }
}
// 공수 계산표의 날짜와 확정 시각은 서버가 정한다. 요청은 items와 version만 받는다
delete schemas.WORK_LABORCreate; delete schemas.WORK_LABORUpdate
schemas.WORK_LABORUpsert = object({ items: schemas.WORK_LABORUpsert.properties.items, version: integer(1) }, ['items'])
schemas.WORK_LABORUpsert.description = '한 달의 공수 계산표. items는 문서 전체를 바꾸며 빈 배열이면 비운 달이다. id는 문서 안에서 겹치지 않아야 한다. actualMd는 직접 적은 값이고 업무일지가 바뀌어도 따라가지 않는다. rate는 빈 값이면 보내지 않는다. 저장 크기는 최대 128 KiB다.'
schemas.WORK_HANDOVERCreate.description = '저장한 때의 프로젝트 이름·MD·작업 제목을 그대로 담는다. from~to는 최대 400일이다. 저장 크기는 최대 1 MiB다. 비밀번호로 보이는 줄은 화면이 저장 전에 묻고 내보낼 때 빼며 서버는 막지 않는다.'
schemas.MONEYCreate.description = 'KRW 정수. type=in은 양수, out은 음수. 0은 거부한다.'
schemas.WORK_RECORDCreate.description = '종료 일시는 시작 이후. 반차는 같은 날짜와 half 필수. 연차는 leaveDays 0.5일 단위. 외근·출장은 location, 출장은 expense, 외근의 transport·expense는 선택. booking·approval·claim(교통 예약·비용 결재·청구)은 외근·출장만 todo·done이고 빈 값이면 해당 없음. 이직은 toCompany/role 필수.'
const { date: _logDate, version: _logVersion, ...importLogProperties } = schemas.WORK_LOGUpsert.properties
const workImportSummary = object({ createdAt: { type: 'string', format: 'date-time' }, count: integer(1, 800) }, ['createdAt', 'count'])
schemas.WorkImportRequest = object({ days: { type: 'array', minItems: 1, maxItems: 800, items: object({ date: { type: 'string', format: 'date' }, version: integer(1), log: object(importLogProperties, ['items']) }, ['date', 'log']) } }, ['days'])
schemas.WORK_LOGUpsert.description = '하루 1건의 업무일지. items는 작업(상태 done·doing·planned, excluded면 보고에서 뺀다), shares는 직접 나눈 공수다. 덮어쓰면 바로 전 내용이 이력에 남고 날짜마다 최근 20개를 둔다. 비밀번호로 보이는 줄은 화면이 저장 전에 묻고 서버는 막지 않는다.'
schemas.WORK_WEEKUpsert.description = '그 주 월요일을 키로 하는 차주 계획. carried는 넘어온 주 수다.'
schemas.WORK_TEMPLATEUpsert.description = '주간보고 양식. project·sub·item·detail은 빈 값도 되고 앞 공백에 뜻이 있어 다듬지 않는다.'
schemas.WORK_CLASSIFYUpsert.description = '{kind}가 categories면 categories·moves를, defects면 items를 함께 보낸다. 다른 쪽 칸을 보내면 400이다. 결함 번호는 앞자리 0이 있을 수 있어 문자열이다.'
schemas.WORK_RATEUpsert.description = '프로젝트 단가. enabled가 false면 화면이 금액을 셈하지 않는다(기본). 금액 계산은 화면이 한다.'
schemas.CHALLENGECreate.description = 'verify는 self(직접 인증, 기본) 또는 record(실시간 실제 기록으로 확인). record이면 minMinutes(1~600) 필수. windowStart·windowEnd(HH:mm)는 record에서만 함께 정하며 끝이 시작보다 늦어야 한다(자정을 넘지 않음). openRecords=true(기록 공개 챌린지)는 record여야 한다. 만든 뒤에는 규칙을 바꾸지 않는다.'
schemas.CAREER_ACTIVITYCreate.description = 'activityType은 회사 업무(work)·인턴(intern)·아르바이트(part-time)·프리랜서(freelance)·개인 프로젝트(project)·학습(study)·커뮤니티 활동(community). endDate는 date 이후. experienceId는 본인 경력(/api/work/career/projects)의 ID만 받고, 없거나 다른 계정 경력이면 400. links는 http/https 절대 주소 최대 10개이며 서버가 호출하지 않는다. visibility는 private만 받고 빼면 private로 저장한다.'
schemas.JOB_APPLICATIONCreate.description = 'status는 관심(interested)·준비 중(preparing)·지원 완료(applied)·서류 통과(screening-passed)·면접 예정(interview)·최종 합격(accepted)·불합격(rejected)·보류(on-hold)·철회(withdrawn). 상태 전이 제한은 없다. postingUrl은 http/https 절대 주소(최대 2000자)이며 서버가 공고를 가져오지 않는다.'
schemas.CAREERCreate.description = '고용 형태 employmentType은 정규직(full-time)·계약직(contract)·인턴(intern)·아르바이트(part-time)·프리랜서(freelance)·기타(other). 재직 상태 employmentStatus는 재직 중(current)·종료(ended). endDate는 startDate 이후. current이면 endDate를 비우고, ended이면 endDate가 필요하다. 상세 필드는 모두 선택이며 예전 자유 기간(period)도 받는다. 담당 업무 duties는 20000자까지다(REQ-F25). 기간 겹침·공백은 서버가 막지 않는다.'
schemas.RESUMECreate.description = '이력서 템플릿(PR-25). template은 신입(entry)·경력(experienced)·기술 중심(skills), 없으면 화면이 경력으로 본다. careerIds·activityIds·portfolioIds는 이력서에 넣을 본인 경력·커리어 활동·포트폴리오 ID이며 없으면(예전 이력서) 경력 전체·활동 없음·포트폴리오 없음으로 본다. 저장 때 소유를 확인하지 않고, 버전·화면이 본인 기록에서만 찾는다. 자격증·어학·수상은 각 30건, 날짜는 빈 값·YYYY-MM·YYYY-MM-DD. 연락처(email·phone·links)는 이력서 화면·내보내기·버전에만 쓴다.'
schemas.PORTFOLIOCreate.description = '포트폴리오 항목(PR-26). body는 프로젝트 소개, problem·process·outcome·contribution은 문제·과정·성과·개인 기여(각 20000자), role·stack은 역할·기술(200자). links는 결과물 http/https 주소 최대 10개. activityIds(최대 20)와 experienceId는 본인 커리어 활동·경력만 남고, 지워졌거나 다른 계정의 ID는 오류 없이 저장에서 빠진다. 공개 링크에는 activityIds·experienceId가 나가지 않는다.'
schemas.PORTFOLIO_BUNDLECreate.description = '목적별 포트폴리오 묶음(PR-26). title은 묶음 이름, purpose는 메모, itemIds는 담을 본인 포트폴리오 항목 1~50개를 보일 순서대로 보낸다. 지워졌거나 다른 계정의 항목 ID는 오류 없이 저장에서 빠지고, 남는 항목이 없으면 400. 계정마다 20개까지(넘으면 409). 묶음 이름과 메모는 공개 화면에 나가지 않는다.'
schemas.TICKETCreate.description = '1:1 문의 유형 category는 일반 문의(GENERAL)·버그 제보(BUG)·개선 요청(IMPROVEMENT). 빼거나 null이면 서버가 GENERAL로 저장하고, 목록 밖 값(소문자·공백 포함)은 400이다. 예전 문의의 자유 글자는 그대로 두며 화면이 일반 문의로 읽는다. 관리자 답변 뒤에도 유형은 유지된다. screen(실제 ID가 없는 화면 주소 형태, 예 /tasks/:id)·appVersion·platform·viewport(가로x세로, 예 390x844)·userAgent(제어 문자 없음)는 BUG에만 보내는 선택 정보다. 다른 유형에 보내거나 형식이 다르면 400이고, 관리자 답변 뒤에도 남는다.'
schemas.SCHEDULECreate.description = '종료 일시는 시작 이후, 최대 366일. 참석자 ID는 메타데이터이며 공유 권한을 만들지 않는다.'
schemas.ROUTINE_RECORDCreate.description = '저장할 때 recurrence.exceptions에 새로 더한 쉬는 날(skip)이 이미 완료한 날이면 400 "이미 완료한 날은 쉬는 날로 정할 수 없어요."다. 이미 있던 쉬는 날은 다시 검사하지 않는다. 예외는 반복마다 최대 366개이며 넘으면 400 "쉬는 날·회차 변경은 반복마다 최대 366개입니다."다.'
schemas.SETTINGCreate.description = 'JSON 최대 깊이 8, 객체 100필드, 배열 500항목, 저장 크기 128 KiB. apiKey/password/secret/cardNumber/accessToken/refreshToken은 중첩 위치에서도 거부한다. AI 설정 저장은 실행을 의미하지 않는다. 자동화 설정은 켠 규칙만 POST /api/notifications/due-refresh 때 알림을 만들고 사용자의 기록은 바꾸지 않는다.'

// 응답은 예전 문의의 자유 글자 유형도 담을 수 있어 enum으로 좁히지 않는다.
schemas.TEAM_RESULTCreate.description = '캘린더 그룹의 팀 결과물(PR-26 ③). 그룹의 ACTIVE 멤버가 만든다. links는 http·https 최대 10개, 그룹당 20개까지(넘으면 409). 승인한 뒤에는 방장만 고친다.'
// 팀 결과물에서 가져온 포트폴리오 항목의 응답에만 있다. 서버만 쓰는 값이라 요청에 넣으면 400이다
Object.assign(schemas.PORTFOLIOResponse.properties, { teamResultId: string(100), teamGroupId: string(100), teamStatus: choice('approved', 'pending', 'gone') })
schemas.TeamResult = { ...schemas.TEAM_RESULTResponse, properties: { ...schemas.TEAM_RESULTResponse.properties, approved: boolean, copied: boolean } }
schemas.TICKETResponse.properties.category = { anyOf: [string(), { type: 'null' }], description: '새 문의는 GENERAL·BUG·IMPROVEMENT. 예전 문의는 자유 글자나 null일 수 있어 화면이 GENERAL로 읽는다.' }
for (const [name, schema] of Object.entries(schemas)) if (name.endsWith('Create') && schema.description) for (const suffix of ['Update', 'Upsert']) schemas[name.slice(0, -6) + suffix].description = schema.description
for (const name of ['DIARY', 'REVIEW']) { schemas[name + 'DateUpsert'] = object(schemas[name + 'Upsert'].properties, schemas[name + 'Upsert'].required.filter(field => field !== 'date')) }
const resources = { '/api/schedules': 'SCHEDULE', '/api/routine-records': 'ROUTINE_RECORD', '/api/diaries': 'DIARY', '/api/memos': 'MEMO', '/api/ddays': 'DDAY', '/api/money/entries': 'MONEY', '/api/focus/sessions': 'FOCUS', '/api/events/templates': 'EVENT_TEMPLATE', '/api/planner/templates': 'PLANNER_TEMPLATE', '/api/work/records': 'WORK_RECORD', '/api/work/wiki': 'WIKI', '/api/work/wbs/nodes': 'WBS', '/api/work/career/projects': 'CAREER', '/api/work/portfolio': 'PORTFOLIO', '/api/work/portfolio-bundles': 'PORTFOLIO_BUNDLE', '/api/career/activities': 'CAREER_ACTIVITY', '/api/career/applications': 'JOB_APPLICATION', '/api/contacts': 'CONTACT', '/api/share/groups': 'GROUP', '/api/communities': 'COMMUNITY', '/api/admin/content': 'CONTENT', '/api/admin/notices': 'NOTICE' }
const newPassword = { ...string(72), minLength: 8, description: '공백 없이 영문·숫자·특수문자 중 2종 이상. 앞뒤 공백도 잘라 내지 않고 400으로 거절한다. UTF-8로 72바이트까지다(한글은 한 글자가 3바이트).' }
schemas.SignupRequest.properties.password = newPassword
// 2단계 인증의 요청 본문. 확인표는 긴 서명 값이라 길이를 적지 않는다
const challenge = { type: 'string', minLength: 1 }
const password = { ...string(), minLength: 1 }
const oneCode = 'code(인증 앱의 6자리)와 recoveryCode(복구 코드) 중 하나만 보낸다. 둘 다 있거나 없으면 400이다.'
const needsCode = 'GET /api/user/2fa의 required가 true인 계정은 code(인증 앱의 6자리)나 recoveryCode(복구 코드) 중 하나를 함께 보낸다(DEC-270). 아니면 보내지 않아도 된다. 코드는 다른 확인이 모두 끝난 뒤에 보므로 그 앞에서 거절된 요청은 코드를 쓰지 않는다. 없거나 틀리면 400이고, 5번 틀리면 15분 403이다(맞는 복구 코드는 그동안에도 통한다). 앱 코드를 확인할 수 없는 서버면 503이다.'
const mentorJobGroup = choice('개발', '기획', '디자인', '마케팅', '영업', '경영지원', '연구', '기타')
// 선배 글의 제목·본문·주제·직무. 쓰기와 고치기가 함께 쓴다
const mentorPostInput = {
  title: { ...string(100), minLength: 1, description: '앞뒤 공백은 잘라 낸다. 제어·서식 문자나 줄 구분 문자가 있거나 보이는 글자가 없으면 400.' },
  body: { ...string(5000), minLength: 1, description: '줄바꿈·탭·U+200D(이모지 잇기)는 남기고 CRLF는 LF로 바꾼다. 그 밖의 검사는 title과 같다.' },
  topic: choice('면접', '포트폴리오', '이력서', '연봉 협상', '회사 생활', '직무 소개', '법률·세무', '기타'), jobGroup: mentorJobGroup
}
// 선배 본인 프로필의 칸. 요청과 응답이 함께 쓰고 비운 칸은 null이다
const mentorProfileFields = {
  employment: { type: ['string', 'null'], enum: ['재직 중', '퇴사', null] }, jobSub: { type: ['string', 'null'], maxLength: 40 }, industry: { type: ['string', 'null'], maxLength: 40 },
  companySize: { type: ['string', 'null'], enum: ['1~9', '10~99', '100~999', '1000+', null] }, intro: { type: ['string', 'null'], maxLength: 1000 },
  topics: { type: 'array', items: choice('면접', '포트폴리오', '이력서', '연봉 협상', '회사 생활', '직무 소개', '법률·세무', '기타'), maxItems: 8, uniqueItems: true },
  showCompany: boolean, showEmployment: boolean, version: integer(0)
}
const custom = {
  'POST /api/mentor/posts': object({ kind: choice('TIP', 'QUESTION'), ...mentorPostInput, anonymous: { type: 'boolean', description: '질문만 익명으로 쓸 수 있고 쓴 뒤 바꾸지 못한다. 팁에 true, 참·거짓이 아닌 값은 400.' } }, ['kind', 'title', 'body', 'topic', 'jobGroup']),
  'POST /api/mentor/posts/{id}/replies': object({ kind: choice('ANSWER', 'COMMENT'), body: { ...string(5000), minLength: 1, description: '답변 5000자, 댓글 1000자. 검사는 글 본문과 같다.' } }, ['kind', 'body']),
  'PUT /api/mentor/replies/{id}': object({ body: { ...string(5000), minLength: 1, description: '답변 5000자, 댓글 1000자. 종류는 바꿀 수 없다.' }, version: integer(1) }, ['body', 'version']),
  'PUT /api/mentor/posts/{id}/accepted': object({ replyId: { type: ['string', 'null'], maxLength: 26, description: '이 질문의 답변 ID. null이면 채택을 푼다. 칸을 빼면 400.' } }, ['replyId']),
  'PUT /api/mentor/posts/{id}': object({ ...mentorPostInput, version: integer(1) }, ['title', 'body', 'topic', 'jobGroup', 'version']),
  'POST /api/auth/2fa/setup': object({ challenge }, ['challenge']),
  'POST /api/auth/2fa/confirm': object({ challenge, code: string() }, ['challenge', 'code']),
  'POST /api/auth/2fa/verify': { ...object({ challenge, code: string(), recoveryCode: string() }, ['challenge']), description: oneCode },
  'POST /api/user/2fa/setup': { ...object({ currentPassword: string(72), code: string(), recoveryCode: string() }, ['currentPassword']), description: '등록 전이면 currentPassword만 보낸다. 등록한 앱을 바꿀 때는 code와 recoveryCode 가운데 하나를 함께 보낸다.' },
  'POST /api/user/2fa/confirm': object({ code: string() }, ['code']),
  'POST /api/user/2fa/recovery-codes': object({ currentPassword: string(72), code: string() }, ['currentPassword', 'code']),
  'POST /api/user/2fa/disable': { ...object({ currentPassword: string(72), code: string(), recoveryCode: string() }, ['currentPassword']), description: oneCode },
  'POST /api/user/password-reset-code': { ...object({ currentPassword: string(72), code: string(), recoveryCode: string() }, ['currentPassword']), description: needsCode },
  'POST /api/auth/password-reset': { ...object({ email: { ...string(255), format: 'email' }, resetCode: { ...string(), description: '공백·하이픈·대소문자는 무시한다.' }, newPassword, code: string(), recoveryCode: string() }, ['email', 'resetCode', 'newPassword']), description: '2단계 인증을 쓰는 계정만 code(인증 앱의 6자리)와 recoveryCode(복구 코드) 중 하나를 함께 보낸다.' },
  'POST /api/auth/password-reset/temporary': { ...object({ challenge: string(), newPassword, code: string(), recoveryCode: string() }, ['challenge', 'newPassword']), description: '2단계 인증을 쓰는 계정만 code(인증 앱의 6자리)와 recoveryCode(복구 코드) 중 하나를 함께 보낸다.' },
  'POST /api/admin/2fa/verify': { ...object({ code: string(), recoveryCode: string() }), description: oneCode },
  'POST /api/admin/2fa/setup': object({ password }, ['password']),
  'POST /api/admin/2fa/confirm': object({ code: string() }, ['code']),
  'POST /api/admin/2fa/recovery-codes': object({ password }, ['password']),
  'POST /api/planner/items': ref('PlannerItemCreate'),
  'PUT /api/planner/items/{id}': ref('PlannerItemUpdate'),
  'POST /api/planner/recordings/start': object({ requestId: { ...string(80), minLength: 16, pattern: '^[A-Za-z0-9_-]+$' }, title: { ...string(200), minLength: 1 }, timeZone: string(200), sourceKind: { ...choice('task', 'schedule'), description: '할 일·일정에서 시작할 때 원본 종류. sourceId와 함께 보낸다. 다른 계정의 원본이면 404.' }, sourceId: string(100), mode: { ...choice('pomodoro', 'countdown', 'stopwatch'), description: '집중 타이머 종류. 빼면 플래너의 실제 기록이다.' }, targetMinutes: { ...integer(1, 1440), description: '포모도로·카운트다운에만 필수. 스톱워치·모드 없는 기록에 보내면 400.' } }, ['requestId', 'title', 'timeZone']),
  'POST /api/schedules/{id}/split': object({ version: integer(1), date: { ...date, description: '나눌 회차의 날짜. 첫 회차 뒤의 회차여야 한다.' }, tail: { ...ref('SCHEDULECreate'), description: '이 회차부터의 새 일정. 일정 생성과 같게 검사한다.' } }, ['version', 'date', 'tail']),
  'POST /api/tasks/{taskId}/schedules': { ...object(schemas.SCHEDULECreate.properties, schemas.SCHEDULECreate.required.filter(field => field !== 'title')), description: '할 일을 일정으로 배치하고 할 일→일정 연결을 같은 트랜잭션에서 남긴다. title을 비우면 할 일 제목을 복사하며, 그 뒤 할 일 제목을 바꿔도 일정 제목은 바뀌지 않는다. Idempotency-Key를 받는다.' },
  'POST /api/planner/recordings/{id}/finish': object({ requestId: { ...string(80), minLength: 16, pattern: '^[A-Za-z0-9_-]+$' }, version: integer(1), endedAt: { type: 'string', format: 'date-time', description: '시작 이후·마지막 일시정지·재개 이후·서버 현재 시각+5초 이내. 일시정지 중이면 그 일시정지를 이 시각에서 닫는다(그 일시정지 시작과 같은 시각이면 길이 0이라 구간을 버리고 끝낸다). 응답 유실 시 같은 식별자와 시각으로 재전송.' } }, ['requestId', 'version', 'endedAt']),
  'POST /api/planner/recordings/{id}/pause': { ...object({ version: integer(1) }, ['version']), description: '진행 중(RUNNING) 기록을 서버 현재 시각으로 일시정지한다. 기록 하나에 100번까지. 상태나 version이 다르면 409.' },
  'POST /api/planner/recordings/{id}/resume': { ...object({ version: integer(1) }, ['version']), description: '일시정지(PAUSED) 기록의 마지막 일시정지를 서버 현재 시각으로 닫고 다시 시작한다. 상태나 version이 다르면 409.' },
  'POST /api/planner/recordings/{id}/reopen': { ...object({ version: integer(1) }, ['version']), description: '끝낸 기록을 60초 안에 다시 진행 중(또는 일시정지)으로 돌린다. 시간이 지났거나, 다른 기록이 진행 중이거나, 뒤에 끝낸 기록이 있거나, 다른 항목에 넣은 기록이면 409. 상태나 version이 달라도 409, 다른 계정 기록은 404.' },
  'POST /api/planner/recordings/{id}/cancel': { ...object({ version: integer(1) }, ['version']), description: '끝내지 않은 기록을 지우고 원본 연결도 지운다. 끝낸 기록은 409, 다른 계정 기록은 404.' },
  'POST /api/memos/{id}/convert-to-task': object({ version: integer(1), due: date, category: string() }, ['version']),
  'POST /api/planner/reschedule/preview': { ...object({ date, from: { ...clock, description: '이 시각 이후 시작하는 계획 블록과 이후 마감인 할 일만 옮긴다' }, delayMinutes: integer(5, 480) }, ['date', 'from', 'delayMinutes']), description: '재배치안(PR-19 UF-137, Q-36). 아무것도 바꾸지 않는다. 계획 블록은 (원래 시작+밀린 분)과 앞 블록 끝 중 늦은 때에 놓고, 일정·그 전에 시작한 블록과 겹치면 그 뒤로 민다. 마감 시각 있는 할 일은 마감을 밀린 분만큼 늦춘다. 자정을 넘으면 unplaced. 일정(SCHEDULE)은 옮기지 않는다.' },
  'POST /api/planner/reschedule/apply': { ...object({ moves: { ...array({ oneOf: [object({ kind: { const: 'block' }, id: string(100), version: integer(1), startTime: clock, endTime: clock }, ['kind', 'id', 'version', 'startTime', 'endTime']), object({ kind: { const: 'task' }, id: string(100), version: integer(1), dueTime: clock }, ['kind', 'id', 'version', 'dueTime'])] }), minItems: 1, maxItems: 50 } }, ['moves']), description: '고른 항목만 옮긴다. 항목마다 version이 지금 값과 다르면 옮기지 않고 conflicts(reason changed·missing)에 넣고, 나머지는 옮긴다. 되돌리기도 같은 경로로 원래 시각과 옮긴 뒤 version을 보낸다. 같은 순간의 동시 쓰기는 요청 전체가 409일 수 있다.' },
  'POST /api/work/projects/{projectId}/actuals': { ...object({ actualId: string(100) }, ['actualId']), description: '끝낸 실제 기록을 프로젝트(최상위 WBS 작업)에 잇는다(PR-19 UF-138, Q-35). 실제 기록 하나는 프로젝트 하나에만 속해, 다른 프로젝트에 이어져 있었으면 옮긴다. 하위 작업·진행 중 기록은 400, 없거나 다른 계정의 프로젝트·기록은 404.' },
  'POST /api/career/document-versions': { ...object({ document: choice('resume', 'career', 'portfolio', 'cover-letter'), label: string(100), note: string(500), language: choice('ko', 'en') }, ['document']), description: 'language는 버전 언어 표시다(PR-32, 09 Q-38 (3)). 빼면 ko다. 번역문이 원문을 덮어쓰지 않도록 언어별 내용을 새 버전으로 남긴다. 지금 저장된 이력서(resume)·경력기술서 항목(career)·포트폴리오 항목(portfolio)·자기소개서(cover-letter)를 서버가 복사해 고정 버전을 만든다(PR-25). 내용은 요청으로 받지 않는다. 번호는 문서마다 1부터 늘고 ID는 "문서-번호"다. 저장된 내용이 없거나 문서마다 100개를 넘으면 409. 이력서 버전이 128 KiB를 넘으면 409("고른 항목이 너무 많아 버전을 만들 수 없어요. 넣을 항목을 줄여 주세요."). 버전은 고치는 경로가 없다.' },
  'POST /api/career/applications/{id}/documents': { ...object({ versionId: string(100) }, ['versionId']), description: '지원 건에 문서 버전을 제출본으로 잇는다(PR-25). 지원마다 문서 종류별 하나이며 같은 종류의 다른 버전이 있으면 이 버전으로 바꾼다. 없거나 다른 계정의 지원·버전은 같은 404.' },
  'POST /api/career/activities/{id}/sources': { ...object({ kind: { type: 'string', enum: ['schedule', 'actual', 'wbs'] }, id: string(100) }, ['kind', 'id']), description: '커리어 활동에 근거 원본(일정·실제 기록·WBS 작업)을 잇는다(PR-24). 같은 계정의 기록만, 활동마다 50개까지(넘으면 409). 실제 기록은 끝낸 것만(아니면 400). 없는 원본·다른 계정 원본은 같은 404. 응답은 근거 목록이고, 지워진 원본은 title 없이 broken=true로 보인다.' },
  'POST /api/contacts/{id}/account': { ...object({ version: integer(1) }, ['version']), description: '연락처 이메일과 정확히 같은 활성 계정을 찾아 accountId·accountNickname을 넣는다(Q-21). 이메일이 없으면 400, 없는 계정·자기 자신·차단은 같은 404, 사람 찾기와 같은 1분 20번 제한(429). 일반 저장에서는 이 두 값을 받지 않고, 이메일이 바뀌면 연결을 끊는다.' },
  'POST /api/events/templates/{id}/apply': object({ date, startTime: string(5) }, ['date', 'startTime']),
  'POST /api/planner/templates/{id}/apply': object({ date }, ['date']),
  'PUT /api/planner/reviews/{date}': ref('REVIEWDateUpsert'), 'PUT /api/planner/canvas': ref('BOARDUpsert'), 'PUT /api/work/logs/{date}': ref('WORK_LOGUpsert'), 'PUT /api/work/weeks/{monday}': ref('WORK_WEEKUpsert'), 'PUT /api/work/report-template': ref('WORK_TEMPLATEUpsert'), 'PUT /api/work/daily-template': ref('WORK_TEMPLATEUpsert'), 'POST /api/work/imports': ref('WorkImportRequest'), 'PUT /api/work/rates': ref('WORK_RATEUpsert'), 'PUT /api/work/classify/{kind}': ref('WORK_CLASSIFYUpsert'), 'PUT /api/work/labor/{month}': ref('WORK_LABORUpsert'), 'POST /api/work/labor/{month}/confirm': object({ version: integer(1) }, ['version']), 'POST /api/work/labor/{month}/unlock': object({ version: integer(1) }, ['version']), 'POST /api/work/handovers': ref('WORK_HANDOVERCreate'), 'POST /api/user/withdrawal': { ...object({ password: { ...string(), minLength: 1 }, code: string(), recoveryCode: string() }, ['password']), description: needsCode }, 'PUT /api/work/resume': ref('RESUMEUpsert'), 'PUT /api/work/cover-letter': ref('COVER_LETTERUpsert'),
  'POST /api/work/portfolio-links': { ...object({ itemIds: array(string(100)), scope: { type: 'string', enum: ['public', 'link'] }, expiresInDays: { type: 'integer', enum: [1, 7, 30, 90] }, password: { type: 'string', minLength: 4, maxLength: 100 } }, ['itemIds']), description: '고른 포트폴리오 항목만 여는 링크(Q-22). scope 기본 link: 1·7·30·90일(기본 90, DEC-61) 뒤 만료, 검색 차단, 주소는 이 응답에서 한 번만 보인다. public: 만료 없음, 목록에서 주소를 다시 보인다. 열린 링크는 20개까지(넘으면 409). password(Q-39)는 link에만 선택으로 받고 해시만 저장한다. public에 보내면 400.' },
  'POST /api/public/portfolios/{token}/unlock': { ...object({ password: string(100) }, ['password']), description: '비밀번호가 걸린 링크 열기(Q-39). 맞으면 공개 항목, 틀리면 401, 틀린 횟수가 10번이 되면 403(잠김). 비밀번호가 없는 링크는 바로 내용을 준다. 만료·닫힘은 404.' },
  'PUT /api/work/portfolio-attachments/{id}': { ...object({ shared: boolean }, ['shared']), description: '내 첨부를 공개 링크에 포함할지 바꾼다(PR-26 ②). 기본값은 false(공개 링크에 포함 안 함). 켠 파일만 링크로 내려받을 수 있고, 링크를 만든 뒤에 바꿔도 읽는 때 바로 반영된다. 모르는 필드와 불리언이 아닌 값은 400, 내 첨부가 아니면 404.' },
  'POST /api/public/portfolios/{token}/attachments/{id}': { ...object({ password: string(100) }), description: '공개 첨부 내려받기. 비밀번호 링크는 unlock과 같은 확인·같은 틀린 횟수 세기(틀리면 401, 10번이면 403 잠김)이고, 비밀번호 없는 링크는 본문 없이 받는다. 링크가 열려 있고 파일이 링크 소유자의 공개로 켠 파일이며 링크 항목에 붙은 것일 때만 주고, 하나라도 어긋나면 같은 404다.' },
  'POST /api/share/friends/invite': object({ userId: string(36) }, ['userId']),
  'POST /api/share/groups/{id}/members': object({ userId: string(36), role: choice('viewer', 'editor') }, ['userId']),
  'POST /api/share/groups/{id}/team-results': ref('TEAM_RESULTCreate'),
  'PUT /api/share/groups/{id}/team-results/{resultId}': ref('TEAM_RESULTUpdate'),
  'PUT /api/share/groups/{id}/team-results/{resultId}/approval': { ...object({ version: integer(1) }, ['version']), description: '방장이 본 version을 승인한다. 그 사이 바뀌었으면 409, 이미 승인된 것은 알림 없이 200이다.' },
  'PUT /api/share/groups/{id}/share-level': { ...object({ level: choice('none', 'busy', 'title', 'detail') }, ['level']), description: '이 그룹에 내 일정을 보이는 범위. none 공유 안 함(철회), busy 바쁜 시간만, title 제목 포함, detail 상세 포함(내용·분류·색). 활성 멤버만 바꾼다. 처음 값은 none이다.' },
  'POST /api/communities/{id}/members': object({ userId: string(36), role: choice('viewer', 'editor') }, ['userId']),
  'POST /api/communities/{id}/join': object({ message: string(2000) }),
  'PUT /api/communities/{id}/join-requests/{userId}': object({ approved: boolean, reason: string(2000) }, ['approved']),
  'POST /api/communities/{id}/posts': ref('POSTCreate'), 'PUT /api/communities/{id}/posts/{postId}': ref('POSTUpdate'),
  'POST /api/communities/{id}/posts/{postId}/comments': ref('COMMENTCreate'),
  'PUT /api/communities/{id}/posts/{postId}/like': object({ liked: boolean }, ['liked']),
  'POST /api/communities/{id}/challenges': ref('CHALLENGECreate'),
  'POST /api/communities/{id}/challenges/{challengeId}/join': { ...object({ consent: boolean }), description: '기록 공개 챌린지(openRecords)는 consent=true여야 참여한다. 끝난 챌린지는 409.' },
  'PUT /api/communities/{id}/challenges/{challengeId}/checkins/{date}': { ...object({ sessionId: string(100) }), description: '본문 없이 보내면 직접 인증. sessionId는 내 실제 기록 중 실시간으로 시작·종료한 완료 기록(다른 계정·없는 기록은 404). 시간대가 없으면 기록 시작 날짜(사용자 하루 기준)가 인증 날짜와 같아야 하고, 시간대가 있으면 그 날짜의 시간대와 겹친 분이 minMinutes 이상이어야 한다. record 챌린지는 sessionId 필수. 같은 기록은 한 챌린지에서 한 번만 쓴다(409).' },
  'POST /api/communities/{id}/posts/{postId}/report': { ...object({ reason: string(200) }, ['reason']), description: '신고한 글은 신고한 사람의 목록에서 빠진다. 같은 글을 다시 신고하면 409.' },
  'POST /api/communities/{id}/posts/{postId}/comments/{commentId}/report': { ...object({ reason: string(200) }, ['reason']), description: '댓글 신고. 신고한 댓글은 신고한 사람의 목록에서 빠지고, 같은 댓글을 다시 신고하면 409.' },
  'POST /api/users/{userId}/report': { ...object({ reason: string(200) }, ['reason']), description: '이용자 신고. 운영자가 앞 신고를 처리하기 전에는 409, 자신을 신고하면 400.' },
  'PUT /api/admin/moderation/{id}': { ...object({ userId: string(36), version: integer(1), action: choice('REMOVE', 'HIDE', 'RESOLVE', 'IGNORE') }, ['userId', 'version', 'action']), description: 'REMOVE·HIDE는 글·댓글 신고, RESOLVE는 채팅·이용자 신고에만 쓴다. HIDE는 글을 30일까지 쓴 사람에게만 보이게 하고 신고는 대기로 둔다. 가린 적이 있으면 IGNORE로 풀기 전에는 409다. 나머지는 신고를 끝내고 신고한 사람에게 알린다.' },
  'POST /api/mentor/reports': object({ targetKind: choice('POST', 'REPLY', 'PROFILE'), targetId: { ...string(36), minLength: 1, description: 'POST·REPLY는 글·답글 ID, PROFILE은 계정 ID.' }, reason: choice('광고·영업', '개인정보 요구', '부적절한 조언', '회사 기밀', '욕설') }, ['targetKind', 'targetId', 'reason']),
  'POST /api/admin/sanctions': object({
    userId: string(36), kind: choice('WARN', 'SUSPEND', 'BAN'), days: { type: 'integer', enum: [1, 7, 30], description: 'SUSPEND에만 쓰고 그때는 필수다.' },
    reason: { ...string(200), minLength: 1, description: '대상에게 그대로 보인다.' }, replaceId: { ...string(26), description: '끝내고 바꿀 적용 중 제재. WARN에는 쓰지 않는다.' }
  }, ['userId', 'kind', 'reason']),
  'PUT /api/admin/sanctions/{id}/lift': object({ reason: { ...string(200), minLength: 1 } }, ['reason']),
  'PUT /api/admin/mentor/reports/{id}': object({ action: choice('TEMP_HIDE', 'HIDE', 'IGNORE', 'WARN', 'REVOKE') }, ['action']),
  'PUT /api/admin/mentor/applications/{id}': object({ action: choice('APPROVE', 'REJECT'), reason: { ...string(500), description: 'REJECT에서 필수. 앞뒤 공백은 잘라 낸다. 줄바꿈·제어·서식 문자가 있거나 보이는 글자가 없으면 400.' }, version: integer(0) }, ['action', 'version']),
  'PUT /api/routine-records/{id}/history/{date}': object({ completed: boolean, version: integer(1) }, ['completed']),
  'POST /api/settings': ref('SETTINGUpsert'), 'POST /api/settings/{section}': ref('SETTINGUpsert'), 'PUT /api/admin/settings': ref('SETTINGUpsert'),
  'PATCH /api/user/profile': object({
    changes: { ...object({ nickname: string(80), timeZone: string(64), dayStartHour: integer(0, 6) }, []), minProperties: 1, description: '바꾼 항목만 넣는다.' },
    base: { ...object({ nickname: string(), timeZone: string(), dayStartHour: integer() }, []), description: '바꾸기 시작할 때의 값. changes에 있는 항목은 여기에도 있어야 한다.' }
  }, ['changes', 'base']),
  'PUT /api/user/profile': object({ nickname: string(80), timeZone: string(64), intro: string(), mode: { type: 'string', deprecated: true, description: '없앤 하루 모드 값(설계 12 DEC-01). 예전 앱이 보내도 실패하지 않게 받지만 검사·저장하지 않는다.' }, dayStartHour: { ...integer(0, 6), description: '하루 경계 시각(정시). 기본 0. 통계·오늘의 날짜 배정에만 쓰고 저장된 시각은 바꾸지 않는다. intro·mode처럼 보내지 않으면 저장값에서 빠진다.' } }, ['nickname']),
  'PUT /api/user/password': { ...object({ currentPassword: string(72), newPassword, code: string(), recoveryCode: string() }, ['currentPassword', 'newPassword']), description: needsCode + ' 현재 비밀번호를 확인한 뒤 바꾸고 앞서 준 access·refresh 토큰을 모두 무효로 한다. 바꾼 기기에는 새 토큰 한 쌍을 돌려주고(DEC-174) tb_device 쿠키도 새로 준다. 다른 기기는 다음 요청부터 401이고 다시 로그인해야 한다. 오류 응답에는 토큰이 없고 앞의 로그인이 그대로 남는다. 현재 비밀번호는 로그인처럼 받은 그대로(앞뒤 공백도 자르지 않고) 비교하고, 틀리면 400이다(401이면 화면이 로그인을 다시 시도한다). 확인 실패는 로그인과 따로 계정별로 세어 5번 틀리면 15분 동안 403(잠김)이며, 이 잠금은 로그인을 막지 않는다. 앞 요청을 기다리는 사이 정지되거나 닫힌 계정도 403(비활성화된 계정)이고 바뀌지 않는다. 로그아웃한 로그인의 토큰은 401이며, 새 토큰은 앞의 2단계 확인 시각을 그대로 옮긴다.' },
  'POST /api/admin/users': { ...object({ email: { type: 'string', format: 'email', maxLength: 200 }, nickname: string(80), password: newPassword, currentPassword: string(72) }, ['email', 'nickname', 'password', 'currentPassword']), description: '최고 관리자만 만든다. 역할은 만든 뒤 PUT /api/admin/users/{id}/roles로 준다(S1). password는 새 계정의 비밀번호다. currentPassword(요청하는 관리자의 현재 비밀번호)가 필수다(DEC-191, 2단계 인증 설정과 무관). 받은 그대로(앞뒤 공백도 자르지 않고) 비교하고, 틀리면 400이며 아무것도 바뀌지 않는다. 확인 실패는 비밀번호 변경·탈퇴 신청·인증 앱 바꾸기·복구 코드 재발급·역할 바꾸기·계정 삭제·관리자 계정 복구·2단계 인증 초기화·임시 비밀번호 발급과 함께 계정별로 세어 5번이면 15분 403(잠김)이다. 로그아웃한 로그인의 토큰은 401이다.' },
  'PUT /api/admin/users/{id}': { ...object({ nickname: string(80), status: choice('ACTIVE', 'SUSPENDED', 'DELETED'), currentPassword: string(72) }), description: '정지·복구(ACTIVE·SUSPENDED)는 운영·CS도, 삭제(DELETED)와 닉네임 변경은 최고 관리자만 한다. 관리자 역할이 있는 계정은 최고 관리자만 바꾼다(S1). 관리자 역할이 있는 계정의 상태를 ACTIVE가 아닌 것에서 ACTIVE로 바꿀 때와 계정을 삭제할 때는 currentPassword(요청하는 관리자의 현재 비밀번호)가 필수이고(DEC-194, DEC-420, 2단계 인증 설정과 무관) 다른 때는 보지 않는다. 삭제한 계정은 최고 관리자가 자료를 지우기 전에 ACTIVE로만 바꾼다. 닉네임 변경·재삭제·정지는 409다. 탈퇴로 닫힌 계정은 저장된 상태와 상관없이 ACTIVE로 바꿀 수 없다(409). 되살린 계정은 일반 계정이며 역할은 다시 준다. 관리자 계정을 삭제하면 2단계 인증 등록과 재설정 코드를 지운다. status 없이 nickname만 보내면 상태와 로그인은 그대로다. 받은 그대로 비교하고, 틀리면 400이며 아무것도 바뀌지 않는다. 확인 실패는 계정 만들기 등 다른 비밀번호 확인과 함께 세어 5번이면 15분 403(잠김)이다.' },
  'POST /api/admin/users/{id}/2fa-reset': object({ currentPassword: string(72) }, ['currentPassword']),
  'POST /api/admin/users/{id}/temporary-password': object({ currentPassword: string(72), discardPassword: { ...boolean, description: '기존 비밀번호와 재설정 코드를 못 쓰게 한다. 기본은 false다.' }, unsuspend: { ...boolean, description: '정지한 계정에만, discardPassword와 함께만 true로 보낸다.' } }, ['currentPassword']),
  'PUT /api/mentor/profile': { ...object({ ...mentorProfileFields, status: choice('DRAFT', 'PUBLIC', 'RESTING') }, ['status', 'version']), description: '프로필 전체를 바꾼다. 보내지 않거나 빈 값인 칸은 비우고 showCompany·showEmployment는 false가 된다. 글 칸은 앞뒤 공백을 자르며 제어·서식 문자나 줄 구분 문자가 있거나 보이는 글자가 없으면 400. intro만 줄바꿈·탭·U+200D(이모지 잇기)를 남기며, 이 문자만 있거나 채움 문자와 섞인 값은 400이다. PUBLIC 저장에는 intro와 topics 1개 이상이 있어야 하고, 빠지면 빠진 항목을 알리는 400이다. version은 조회에서 받은 값이다(저장 전에는 0).' },
  'PUT /api/admin/users/{id}/roles': { ...object({ roles: { type: 'array', uniqueItems: true, items: choice('SUPER_ADMIN', 'ADMIN_OPS', 'ADMIN_MENTOR_REVIEW', 'ADMIN_CONTENT', 'ADMIN_SYSTEM') }, currentPassword: string(72) }, ['roles', 'currentPassword']), description: '최고 관리자만 바꾼다. 바꾼 뒤의 관리자 역할 전체를 보낸다. 선배·채용 파트너(MENTOR·RECRUITER)는 아직 줄 수 없다. 자기 최고 관리자는 뺄 수 없다. 바꾸면 그 계정의 로그인을 모두 끊는다(S1). 관리자 역할을 모두 빼도 인증 앱 등록은 남는다. 2단계 인증을 끈 서버에서는 인증 앱을 등록한 일반 사용자에게 관리자 역할을 줄 수 없다(409). 임시 비밀번호가 남아 있는 계정에도 만료와 관계없이 관리자 역할을 줄 수 없다(409). 관리자 역할이 있었거나 생기는 계정의 재설정 코드를 지운다. 역할을 더하든 빼든 currentPassword(요청하는 관리자의 현재 비밀번호)가 필수다(DEC-191, 2단계 인증 설정과 무관). 받은 그대로(앞뒤 공백도 자르지 않고) 비교하고, 틀리면 400이며 아무것도 바뀌지 않는다. 확인 실패는 비밀번호 변경·탈퇴 신청·인증 앱 바꾸기·복구 코드 재발급·계정 만들기·계정 삭제·관리자 계정 복구·2단계 인증 초기화·임시 비밀번호 발급과 함께 계정별로 세어 5번이면 15분 403(잠김)이다. 로그아웃한 로그인의 토큰은 401이다.' },
  'PUT /api/admin/tickets/{id}': object({ userId: string(36), version: integer(1), reply: string(20000), status: choice('OPEN', 'IN_PROGRESS', 'ANSWERED', 'HOLD'),
    stage: { type: 'string', enum: ['', 'REPRODUCED', 'FIXING', 'RELEASED', 'REVIEWING', 'PLANNED', 'APPLIED'], description: 'BUG는 REPRODUCED·FIXING·RELEASED, IMPROVEMENT는 REVIEWING·PLANNED·APPLIED만 받는다.' },
    severity: { type: 'string', enum: ['', 'BLOCKER', 'ERROR', 'ANNOYANCE', 'TEXT'], description: 'BUG만 받는다.' },
    duplicateOf: { ...string(26), description: '같은 건의 대표 문의 ID.' }, ref: { type: 'string', pattern: '^([A-Z]{2,5}-\\d{1,6})?$', description: '처리 번호.' },
    applyToDuplicates: { ...boolean, description: '묶인 문의에도 상태·단계·답변을 함께 적용한다. 이미 답변 완료인 문의는 단계만 바꾸고, 빈 답변은 적용하지 않는다.' } }, ['userId', 'version', 'status']),
  'POST /api/support/tickets': ref('TICKETCreate'), 'POST /api/reports/draft': object({ date, category: string() }, ['date']),
  'POST /api/reports/{reportKey}': ref('REPORTUpsert'), 'POST /api/diary/{date}': ref('DIARYDateUpsert'),
  'PUT /api/attachments/{id}/retention': object({ days: integer(0, 365) }, ['days']),
  'POST /api/insight/generate': object({ from: date, to: date, features: array(string()) }),
  'POST /api/billing/checkout': object({ planId: string(), returnUrl: string() }), 'POST /api/billing/cancel': object({ reason: string() }),
  'POST /api/settings/notifications/kakao/verify': object({ phone: string(), code: string(), consent: boolean }),
  'POST /api/cofocus/rooms': object({ title: string(), recordingConsent: boolean }),
  'PUT /api/focus/rooms/{roomId}': { ...object({ recordingId: { type: 'string', pattern: '^[a-zA-Z0-9_-]{16,80}$' }, join: boolean }, ['recordingId', 'join']), description: 'join true는 참여(12시간을 새로 센다). false는 자동 갱신으로, 같은 방에 참여 중일 때만 기록 번호를 바꾸고 만료는 그대로다. 다른 칸이 있으면 400이다.' },
}
// 문의 접수·내 문의 목록의 항목. 답변 상태(status·reply·answeredAt)는 답한 뒤에만 있다
const ticketProgress = { stage: { type: 'string', enum: ['', 'REPRODUCED', 'FIXING', 'RELEASED', 'REVIEWING', 'PLANNED', 'APPLIED'], description: '운영자가 적은 처리 단계. 없으면 빠지거나 빈 글자다.' }, answeredAt: { type: 'string', format: 'date-time', description: '답변 완료가 된 때. 답변 완료가 아니거나 시각을 남기기 전에 답한 문의에는 없다.' } }
schemas.SupportTicket = { ...schemas.TICKETResponse, additionalProperties: false, properties: { ...schemas.TICKETResponse.properties, status: choice('OPEN', 'IN_PROGRESS', 'ANSWERED', 'HOLD'), reply: string(20000), ...ticketProgress, screenshotCount: { ...integer(0, 3), description: '아직 볼 수 있는 스크린샷 장수. 지웠거나 만료된 것은 빠진다.' } } }
// 관리자가 보는 문의. 그림 내용은 싣지 않고 파일 경로로 하나씩 받는다
schemas.AdminTicket = { ...schemas.TICKETResponse, properties: { ...schemas.TICKETResponse.properties, ...ticketProgress, ownerId: string(36),
  severity: { type: 'string', enum: ['', 'BLOCKER', 'ERROR', 'ANNOYANCE', 'TEXT'] }, duplicateOf: { ...string(26), description: '대표 문의 ID. 묶이지 않았거나 대표가 없어졌으면 빈 글자다.' }, ref: string(12), duplicateCount: { ...integer(0), description: '이 문의에 묶인 문의 수.' },
  screenshots: { ...array(object({ id: string(36), width: integer(1, 10000), height: integer(1, 10000), sizeBytes: integer(1, 5242880), expiresAt: { type: 'string', format: 'date-time' } }, ['id', 'width', 'height', 'sizeBytes', 'expiresAt'])), maxItems: 3, description: '아직 볼 수 있는 스크린샷. 지웠거나 만료된 것은 빠진다.' } } }
const pageOf = items => object({ items: array(items), page: integer(0), size: integer(1, 100), total: integer(0) }, ['items', 'page', 'size', 'total'])
const flexible = properties => ({ type: 'object', properties, additionalProperties: true })
const instantOrNull = { anyOf: [{ type: 'string', format: 'date-time' }, { type: 'null' }] }
schemas.Withdrawal = object({ requestedAt: instantOrNull, closesAt: instantOrNull }, ['requestedAt', 'closesAt'])
const orNull = name => ({ anyOf: [ref(name), { type: 'null' }] })
// 같이 하기(DEC-268). 닉네임·상태·시간 말고는 싣지 않는다
schemas.Participant = object({ userId: string(36), nickname: string(80), state: choice('FOCUSING', 'RESTING'), elapsedSeconds: integer(0) }, ['userId', 'nickname', 'state', 'elapsedSeconds'])
schemas.FocusRoom = object({ joined: boolean, total: integer(0), participants: { type: 'array', items: ref('Participant'), maxItems: 100 } }, ['joined', 'total', 'participants'])
const instant = { type: 'string', format: 'date-time' }
const actualTimer = { mode: choice('pomodoro', 'countdown', 'stopwatch'), targetMinutes: integer(1, 1440), pauses: { type: 'array', maxItems: 100, items: object({ from: instant, to: instant }, ['from']), description: '서버 시각으로 찍은 일시정지 구간. 끝(to)이 없는 구간은 일시정지 중인 마지막 하나뿐이다. 기록 시간에서 뺀다.' } }
const actualFields = { title: string(200), startedAt: instant, endedAt: instant, timeZone: string(200), state: choice('RUNNING', 'PAUSED', 'COMPLETED'), elapsedSeconds: integer(0), finishKey: string(80), sourceKind: choice('task', 'schedule'), sourceId: string(100), ...actualTimer }
schemas.ActualRecording = object({ ...actualFields, id: string(100), version: integer(1), createdAt: instant, updatedAt: instant }, ['id', 'title', 'startedAt', 'timeZone', 'state', 'version', 'createdAt', 'updatedAt'])
schemas.ActualRecording.description = '서버가 시작·일시정지·재개 시각을 저장한다. 종료는 version·요청 식별자·시각으로 멱등 처리하고, 끝낸 뒤 60초 안에는 되돌릴 수 있으며 일시정지를 뺀 초 단위로 집계한다. FOCUS나 planner_item에 같은 시간을 중복 생성하지 않는다. mode가 있는 기록(집중 타이머)은 통계의 집중 시간에도 센다.'
const backupTypes = ['DIARY', 'MEMO', 'DDAY', 'MONEY', 'REVIEW', 'FOCUS', 'ACTUAL_SESSION']
const actualBackup = object({ title: string(200), startedAt: instant, endedAt: instant, timeZone: string(200), state: { const: 'COMPLETED' }, elapsedSeconds: { ...integer(0, 3155760000), description: '일시정지를 뺀 초.' }, ...actualTimer }, ['title', 'startedAt', 'endedAt', 'timeZone', 'state', 'elapsedSeconds'])
schemas.BackupRecord = { oneOf: backupTypes.map(kind => object({ kind: { const: kind }, id: { ...string(100), pattern: '^[A-Za-z0-9_@-]+$' }, version: integer(1), data: kind === 'ACTUAL_SESSION' ? actualBackup : ref(kind + 'Create') }, ['kind', 'id', 'version', 'data'])) }
schemas.LoginSession = object({ id: string(26), client: choice('CHROME', 'SAFARI', 'EDGE', 'FIREFOX', 'SAMSUNG', 'OPERA', 'APP', 'DESKTOP', 'OTHER'), platform: choice('MACOS', 'WINDOWS', 'LINUX', 'ANDROID', 'IOS', 'IPADOS', 'CHROMEOS', 'OTHER'), signedInAt: { ...instantOrNull, description: '로그인 기록이 생기기 전부터 있던 로그인은 null이다.' }, lastSeenAt: { ...instantOrNull, description: '마지막으로 토큰을 받은 시각이다. access 토큰의 수명만큼 늦을 수 있다. 갱신한 적이 없는 옛 로그인은 null이다.' }, current: { ...boolean, description: '이 요청의 로그인인지.' } }, ['id', 'client', 'platform', 'signedInAt', 'lastSeenAt', 'current'])
schemas.BackupAttachment = object({ id: string(100), name: string(200), sizeBytes: integer(1, 5242880), expiresAt: { type: ['string', 'null'], format: 'date-time' }, contentBase64: { type: 'string', maxLength: 8388608 }, sha256: { type: 'string', pattern: '^[a-f0-9]{64}$' } }, ['id', 'name', 'sizeBytes', 'expiresAt', 'contentBase64', 'sha256'])
schemas.BackupFile = object({ schemaVersion: { const: 1 }, backupId: string(80), exportedAt: instant, timeZone: { const: 'UTC' }, includedTypes: { type: 'array', items: choice(...backupTypes) }, excluded: array(string()), records: array(ref('BackupRecord')), attachments: { type: 'array', maxItems: 50, items: ref('BackupAttachment') }, checksum: { type: 'string', pattern: '^[a-f0-9]{64}$' } }, ['schemaVersion', 'backupId', 'exportedAt', 'timeZone', 'includedTypes', 'excluded', 'records', 'attachments', 'checksum'])
schemas.BackupFile.description = '전체 계정 백업이 아닌 7종 서버 기록·개인 첨부의 수동 백업. 최대 JSON 8 MiB, 기록 500개, 첨부 50개·총 5 MiB. checksum 제외 키를 재귀 정렬한 UTF-8 JSON의 SHA-256. 토큰·설정·공유 권한·진행 중 기록·만료/그룹 첨부·포트폴리오 첨부 파일 제외. 서명이나 파일 작성자 인증이 아니므로 입력·소유권 검사를 별도로 수행한다.'
schemas.BackupJob = flexible({ id: string(100), operation: choice('EXPORT', 'RESTORE'), state: choice('FILE_READY', 'PREVIEWED', 'COMPLETED'), recordCount: integer(0,500), attachmentCount: integer(0,50), finishedAt: instant, items: { type: 'array', maxItems: 550, items: flexible({ kind: string(), sourceId: string(100), targetId: string(100), action: choice('CREATE','SKIP'), title: string(), reason: string(), result: choice('CREATED','PRESERVED') }) } })
schemas.BackupJob.description = '인증 계정별 저장 작업. 미리보기 후 같은 파일로 복원하며 전체 트랜잭션 또는 롤백. 같은 파일의 완료 재시도는 저장된 결과를 반환한다. 기존 ID/회고 날짜는 건너뛰고 새 첨부 ID를 본문 링크에 반영한다.'
schemas.CategoryStats = object({ category: string(), plannedMinutes: integer(0), actualMinutes: integer(0) }, ['category', 'plannedMinutes', 'actualMinutes'])
schemas.TimeBlock = object({ id: { type: ['integer', 'string'] }, title: string(), date, minutes: integer(0), type: choice('EVENT', 'TASK', 'ROUTINE', 'DIARY', 'MEMO', 'ACTUAL') }, ['id', 'title', 'date', 'minutes', 'type'])
// 통계 수치마다 그 수치를 만든 원본 행. 목록의 분 합계가 수치와 같다(PR-10 6단계, UF-118)
schemas.StatSource = { ...object({ kind: choice('schedule', 'planner', 'recording', 'focus'), id: string(), recordId: string(), title: string(), date, minutes: integer(0), category: string() }, ['kind', 'id', 'recordId', 'title', 'date', 'minutes', 'category']), description: '실제 기록(플래너 실제 기록·recording·focus)의 id는 언제나 원래ID@날짜이고 recordId는 원래 ID다. 사용자 하루 경계를 넘으면 날짜마다 한 행이다. 나눈 분의 합은 나누기 전과 같다. 기록 수는 kind와 recordId로 센다.' }
schemas.StatTaskSource = object({ kind: { const: 'task' }, id: string(), recordId: string(), title: string(), date: { type: ['string', 'null'], format: 'date' }, done: boolean }, ['kind', 'id', 'recordId', 'title', 'date', 'done'])
schemas.StatSources = object({ planned: array(ref('StatSource')), actual: array(ref('StatSource')), focus: array(ref('StatSource')), tasks: array(ref('StatTaskSource')) }, ['planned', 'actual', 'focus', 'tasks'])
schemas.RescheduleMove = object({ kind: choice('block', 'task'), id: string(100), version: integer(1), title: string(200), before: flexible({ startTime: clock, endTime: clock, dueTime: clock }), after: flexible({ startTime: clock, endTime: clock, dueTime: clock }) }, ['kind', 'id', 'version', 'title', 'before', 'after'])
schemas.ProjectActual = object({ id: string(100), title: string(200), startedAt: instant, endedAt: instant, minutes: integer(0), linked: boolean, linkedProjectId: { type: ['string', 'null'] }, linkedProjectTitle: string(200) }, ['id', 'title', 'startedAt', 'endedAt', 'minutes'])
schemas.ProjectReportDraft = { ...object({ projectId: string(100), projectTitle: string(200), from: date, to: date, actualMinutes: integer(0), sessions: array(ref('ProjectActual')), done: array(object({ id: string(100), title: string(200), progress: integer(0, 100) }, ['id', 'title', 'progress'])), remaining: array(object({ id: string(100), title: string(200), progress: integer(0, 100) }, ['id', 'title', 'progress'])) }, ['projectId', 'from', 'to', 'actualMinutes', 'sessions', 'done', 'remaining']), description: '이 프로젝트에 이은 기간 안 끝낸 실제 기록의 분(기간 밖·일시정지 제외, 사용자 하루 기준)과 합계, 프로젝트 아래 진척 100% 작업(done)과 미만 작업(remaining). 아무것도 저장하지 않는다. 기간은 366일까지.' }
schemas.PublicPortfolioItem = { ...object({ title: string(200), kind: string(200), body: string(20000), role: string(200), stack: string(200), problem: string(20000), process: string(20000), outcome: string(20000), contribution: string(20000), links: { ...array(string(2000)), maxItems: 10 }, attachments: { ...array(object({ id: string(26), name: string(200), mediaType: choice('application/pdf', 'image/png', 'image/jpeg', 'image/webp'), sizeBytes: integer(1, 5242880) }, ['id', 'name', 'mediaType', 'sizeBytes'])), maxItems: 5 } }, ['title', 'kind']), description: '공개 화면에 나가는 필드만 있다(PR-26). 근거 연결 ID와 기록 ID는 없다. attachments는 공개로 켠 첨부가 있는 항목에만 있고 없으면 키가 없다(PR-26 ②). 파일 본문은 /api/public/portfolios/{token}/attachments/{id}로 받는다.' }
schemas.PortfolioAttachment = { ...object({ id: string(26), itemId: string(100), name: string(200), mediaType: choice('application/pdf', 'image/png', 'image/jpeg', 'image/webp'), sizeBytes: integer(1, 5242880), shared: boolean, createdAt: instant }, ['id', 'itemId', 'name', 'mediaType', 'sizeBytes', 'shared', 'createdAt']), description: '포트폴리오 항목에 붙인 PDF·이미지 메타(PR-26 ②). 본문은 내려받기로만 준다. mediaType은 확장자나 요청의 Content-Type이 아니라 파일 내용(앞 바이트)으로 정한 값이다.' }
schemas.DocumentVersion = object({ id: string(100), document: choice('resume', 'career', 'portfolio', 'cover-letter'), number: integer(1), label: string(100), note: string(500), language: choice('ko', 'en'), title: string(), createdAt: instant, applicationCount: integer(0) }, ['id', 'document', 'number', 'title'])
schemas.DocumentVersionDetail = { ...object({ ...schemas.DocumentVersion.properties, content: flexible({ resume: flexible({}), coverLetter: flexible({}), items: array(flexible({ id: string(100), sourceVersion: integer(1) })), sourceVersion: integer(1) }) }, ['id', 'document', 'number', 'title', 'content']), description: 'content.resume(이력서)와 이력서에 고른 기록의 그리는 칸 content.careers·activities·portfolio(PR-25 템플릿, 원본 id·version 포함. 예전 버전에는 없다), content.coverLetter(자기소개서) 또는 content.items(경력기술서·포트폴리오 항목, 원본 id와 그때의 version 포함). 원본을 고쳐도 바뀌지 않는다.' }
schemas.AttachedDocument = { ...object({ ...schemas.DocumentVersion.properties, broken: boolean }, ['id']), description: '보통은 버전 정보다. 연결된 버전은 지울 수 없어 broken=true는 예외 상황에서만 보인다.' }
schemas.CareerHistoryGroup = object({ careerId: string(100), current: { anyOf: [flexible({}), { type: 'null' }], description: '지금 경력의 내용(snapshot처럼 id·version·시각 없음). 지워진 경력은 null이다.' }, entries: { ...array(object({ version: integer(1), action: choice('updated', 'deleted'), changedAt: instant, snapshot: flexible({}) }, ['version', 'action', 'changedAt', 'snapshot'])), maxItems: 20 } }, ['careerId', 'current', 'entries'])
schemas.CareerHistoryGroup.description = 'DELETE /api/work/career/history/{careerId}는 그 경력의 이력만 지우고 경력은 그대로 둔다. 본인 이력이 없으면 404.'
schemas.Stats = object({ from: date, to: date, timeZone: string(64), dayStartHour: integer(0, 6), plannedMinutes: integer(0), actualMinutes: integer(0), focusMinutes: { ...integer(0), description: '집중 세션(FOCUS)과 집중 타이머(mode가 있는 실제 기록)의 분. 타이머 기록은 actualMinutes에도 들어가고, sources.focus에는 kind recording 행으로 온다.' }, completedTasks: integer(0), totalTasks: integer(0), categories: array(ref('CategoryStats')), timeBlocks: { ...array(ref('TimeBlock')), description: '기간과 겹치는 부분. 하루 경계를 넘은 기록은 같은 id가 날짜만 달리 여러 번 나온다.' }, focusSessions: { ...array(ref('FOCUSResponse')), description: '끝난 세션은 시각이 기간과 겹치면 나온다. 하루 경계를 넘은 세션은 이어진 두 기간에 모두 나온다. 끝나지 않은 세션은 date로 고른다.' }, sources: ref('StatSources') }, ['from', 'to', 'timeZone', 'dayStartHour', 'plannedMinutes', 'actualMinutes', 'focusMinutes', 'completedTasks', 'totalTasks', 'categories', 'timeBlocks', 'focusSessions', 'sources'])
// ownerName은 목록에만 있다(PR-10 5단계)
schemas.Attachment = object({ id: string(), ownerId: string(), ownerName: string(), groupId: { type: ['string', 'null'] }, name: string(), sizeBytes: integer(1, 10485760), expiresAt: { type: ['string', 'null'], format: 'date-time' }, createdAt: { type: 'string', format: 'date-time' } }, ['id', 'ownerId', 'groupId', 'name', 'sizeBytes', 'expiresAt', 'createdAt'])
schemas.RoutineHistory = object({ routineId: string(), items: array(object({ date, completed: boolean, status: choice('done', 'missed', 'skipped', 'pending') }, ['date', 'completed', 'status'])), done: integer(0), total: integer(0), skipped: integer(0), rate: integer(0, 100), streak: integer(0), best: integer(0) }, ['routineId', 'items', 'done', 'total', 'skipped', 'rate', 'streak', 'best'])
schemas.RoutineHistory.description = 'total은 done과 missed 회차 수다. 쉬는 날(skipped)과 오늘·미래의 미완료 회차(pending)는 rate 분모에 넣지 않고 연속 기록을 끊지 않는다. 지난 미완료 회차(missed)만 연속 기록을 끊는다.'
schemas.POSTResponse.properties = { ...schemas.POSTResponse.properties, authorId: string(), name: string(), likes: integer(0), comments: integer(0), liked: boolean }
schemas.Profile = object({ id: string(), nickname: string(80), email: { type: 'string', format: 'email' }, timeZone: string(64), extra: flexible({ intro: string(), dayStartHour: integer(0, 6) }) }, ['id', 'nickname', 'email', 'timeZone', 'extra'])
schemas.SharedOccurrence = { ...object({ ownerId: string(36), ownerName: string(80), level: choice('busy', 'title', 'detail'), startDate: date, endDate: date, startTime: string(5), endTime: string(5), title: string(200), body: string(20000), category: string(200), color: string(200) }, ['ownerId', 'ownerName', 'level', 'startDate', 'endDate', 'startTime', 'endTime']), description: '그룹 멤버가 고른 범위만큼만 담는다. busy는 시간만, title은 제목까지, detail은 내용·분류·색까지. 일정 ID는 어느 범위에도 없다.' }
schemas.LoginResponse.properties.twoFactor = { anyOf: [choice('code', 'setup', 'newPassword'), { type: 'null' }] }
schemas.AdminUser = object({ id: string(36), name: string(80), nickname: string(80), email: { type: 'string', format: 'email' }, role: choice('USER', 'ADMIN'), roles: array(string()), twoFactor: { ...boolean, description: '인증 앱을 등록했는지. 관리자(role=ADMIN)는 true나 false, 일반 사용자는 등록했을 때만 true로 있다.' }, status: choice(...enumValues.UserStatus), closed: boolean, createdAt: string() }, ['id', 'name', 'nickname', 'email', 'role', 'roles', 'status', 'closed', 'createdAt'])
// 2단계 인증의 응답은 한 record를 함께 쓰고 null인 칸을 보내지 않아, 경로마다 실제로 오는 칸을 적는다
const filled = properties => object(properties, Object.keys(properties))
const tokens = { accessToken: { type: 'string' }, refreshToken: { type: 'string' } }
const signedIn = { userId: string(36), email: { type: 'string', format: 'email' }, nickname: string(80), role: choice('ADMIN'), ...tokens }
const recoveryCodes = { type: 'array', items: { type: 'string' }, minItems: 10, maxItems: 10 }
const checked = { failedBefore: integer(0), recoveryLeft: integer(0, 10) }
const mentorState = object({
  state: choice('none', 'pending', 'verified', 'expired', 'rejected', 'revoked', 'timedOut'),
  rejectReason: string(500),
  approval: object({ company: string(80), jobGroup: string(10), yearsBand: string(10), expiresAt: instant }, ['company', 'jobGroup', 'yearsBand', 'expiresAt']),
  pending: object({ createdAt: instant }, ['createdAt']),
  rulesAgreed: boolean
}, ['state', 'rulesAgreed'])
const mentorPending = object({
  id: string(26), userId: string(36), nickname: string(80), company: string(80), jobGroup: string(10), yearsBand: string(10), createdAt: instant,
  files: { type: 'array', items: object({ id: string(26), name: string(200), sizeBytes: integer(1, 5242880) }, ['id', 'name', 'sizeBytes']), maxItems: 3 },
  revokedBefore: integer(0), version: integer(0)
}, ['id', 'userId', 'nickname', 'company', 'jobGroup', 'yearsBand', 'createdAt', 'files', 'revokedBefore', 'version'])
const mentorRow = object({ userId: string(36), nickname: string(80), company: string(80), expiresAt: instant, reportCount: { ...integer(0), description: '이름이 보이는 글·답글·프로필이 받은 신고 수(상태와 상관없이). 익명 글은 세지 않는다.' }, withdrawing: boolean }, ['userId', 'nickname', 'company', 'expiresAt', 'reportCount', 'withdrawing'])
const mentorReport = object({
  id: string(26), targetKind: choice('POST', 'REPLY', 'PROFILE'), targetId: string(36), reason: choice('광고·영업', '개인정보 요구', '부적절한 조언', '회사 기밀', '욕설'),
  title: string(100), body: { type: ['string', 'null'], description: '대상 행이 없으면 null, 자료를 지운 글이면 빈 문자열.' }, reportedTitle: { type: ['string', 'null'], description: '신고를 받은 때의 제목. 글(POST) 신고에만 있다.' }, reportedBody: { type: ['string', 'null'], description: '신고를 받은 때의 본문. 프로필 신고에는 없다. 처리를 마치거나 작성자의 자료를 지울 때 비운다.' },
  anonymous: boolean, authorChecked: boolean, purged: { ...boolean, description: '자료를 지운 계정의 글이거나 대상이 없다. 작성자 확인·TEMP_HIDE·WARN·REVOKE를 할 수 없다.' }, hiddenAt: { ...instantOrNull, description: '30일 가리기를 한 때. 가리지 않았거나 30일이 지났으면 null.' },
  author: { ...object({ userId: string(36), nickname: string(80) }, ['userId', 'nickname']), description: '익명이 아닐 때만 있다.' }, createdAt: instant
}, ['id', 'targetKind', 'targetId', 'reason', 'body', 'reportedTitle', 'reportedBody', 'anonymous', 'authorChecked', 'purged', 'hiddenAt', 'createdAt'])
const mentorProfile = object({
  ...mentorProfileFields, status: choice('DRAFT', 'PUBLIC', 'RESTING', 'HIDDEN'),
  badge: object({ company: string(80), jobGroup: string(10), yearsBand: string(10), expiresAt: instant }, ['company', 'jobGroup', 'yearsBand', 'expiresAt'])
}, [...Object.keys(mentorProfileFields), 'status'])
// 선배 글. 닫힌 작성자와 익명은 kind만 주고 ID·닉네임이 없다
const mentorAuthor = object({
  kind: choice('member', 'anonymous', 'asker', 'closed'), userId: string(36), nickname: string(80),
  badge: object({ state: choice('verified', 'expired'), jobGroup: string(10), yearsBand: string(10), company: string(80) }, ['state', 'jobGroup', 'yearsBand'])
}, ['kind'])
const mentorPostItem = {
  id: string(26), kind: choice('TIP', 'QUESTION'), title: string(100), topic: mentorProfileFields.topics.items, jobGroup: mentorJobGroup,
  author: mentorAuthor, createdAt: instant, edited: boolean, mine: boolean, answerCount: integer(0), helpfulCount: integer(0), solved: boolean
}
const mentorHiddenAt = { ...instant, description: '신고로 가린 때. 30일 동안 작성자 본인에게만 있다.' }
// 커뮤니티 글·댓글, 이용자, 채팅 신고가 한 목록에 온다. 이용자·채팅 신고에는 각자의 칸이 더 있다
const moderationReport = { ...flexible({
  id: string(200), ownerId: { ...string(36), description: '신고자.' }, version: integer(1), createdAt: instant, reason: string(200), decision: { ...choice('REMOVE', 'RESOLVE', 'IGNORE'), description: '처리한 신고에만 있다.' },
  communityId: string(200), communityTitle: { type: ['string', 'null'] }, postId: string(200), commentId: string(200), authorId: { type: ['string', 'null'] },
  postTitle: { type: ['string', 'null'], description: '지금 글의 제목.' }, postBody: { type: ['string', 'null'], description: '지금 글의 본문. 지워졌으면 null.' }, hiddenAt: { ...instantOrNull, description: '30일 가리기를 한 때. 가리지 않았거나 30일이 지났으면 null.' },
  reportedTitle: { type: 'string', description: '신고를 받은 때의 제목. 처리를 마치면 없다.' }, reportedBody: { type: 'string', description: '신고를 받은 때의 본문. 처리를 마치면 없다.' },
  targetUserId: { ...string(36), description: '이용자 신고의 대상.' }, messageId: { type: 'string', description: '채팅 신고의 메시지.' }, messageBody: { type: 'string', description: '신고를 받은 때의 채팅 원문.' }, senderId: { type: 'string', description: '채팅을 보낸 사람.' }
}), required: ['id', 'ownerId', 'version', 'createdAt', 'reason'] }
// 남이 보는 프로필. 활동에는 작성자 칸이 없고 팁과 답변만 넣는다
const mentorActivity = { id: string(26), title: string(100), topic: mentorProfileFields.topics.items, jobGroup: mentorJobGroup, createdAt: instant, helpfulCount: integer(0) }
const mentorAnswerActivity = { ...mentorActivity, postId: string(26), accepted: boolean }
const mentorPublicProfile = object({
  userId: string(36), nickname: string(80),
  badge: object({ state: choice('verified', 'expired'), jobGroup: string(10), yearsBand: string(10), company: { ...string(80), description: '회사 이름을 공개했을 때만 있다.' } }, ['state', 'jobGroup', 'yearsBand']),
  intro: mentorProfileFields.intro, jobSub: mentorProfileFields.jobSub, industry: mentorProfileFields.industry, companySize: mentorProfileFields.companySize, topics: mentorProfileFields.topics,
  employment: { type: 'string', enum: ['재직 중', '퇴사'], description: '재직 상태를 공개했을 때만 있다.' },
  tips: { ...array(object(mentorActivity, Object.keys(mentorActivity))), maxItems: 20 },
  answers: { ...array(object(mentorAnswerActivity, Object.keys(mentorAnswerActivity))), maxItems: 20, description: 'title·topic·jobGroup·postId는 답변이 달린 질문의 값이다.' }
}, ['userId', 'nickname', 'badge', 'intro', 'jobSub', 'industry', 'companySize', 'topics', 'tips', 'answers'])
const mentorPostList = object({ items: { ...array(object({ ...mentorPostItem, hiddenAt: mentorHiddenAt }, Object.keys(mentorPostItem))), maxItems: 20 }, page: integer(0), hasNext: boolean }, ['items', 'page', 'hasNext'])
const mentorReply = object({
  id: string(26), kind: choice('ANSWER', 'COMMENT'), body: string(5000), author: mentorAuthor, createdAt: instant, edited: boolean, mine: boolean,
  accepted: boolean, helpfulCount: integer(0), helped: boolean, hiddenAt: mentorHiddenAt, version: integer(1)
}, ['id', 'kind', 'body', 'author', 'createdAt', 'edited', 'mine', 'accepted', 'helpfulCount', 'helped', 'version'])
const mentorPost = object({ ...mentorPostItem, hiddenAt: mentorHiddenAt, body: string(5000), version: integer(1), helped: boolean, replies: { type: 'array', items: mentorReply, description: '채택한 답변이 맨 앞, 나머지는 쓴 순서.' } }, [...Object.keys(mentorPostItem), 'body', 'version', 'helped', 'replies'])
const mentorHelpful = object({ helpfulCount: integer(0), helped: boolean }, ['helpfulCount', 'helped'])
// 관리자의 새 글 목록. 익명 선배 글에는 작성자 칸이 없다
const adminPostCommon = { id: string(100), title: string(), body: string(5000), createdAt: instant, pendingReports: integer(0), version: integer(1) }
const adminCommunityPost = object({ ...adminPostCommon, title: { type: ['string', 'null'], maxLength: 200, description: '제목 없이 쓴 글이면 null.' }, body: string(20000), communityId: string(100), communityTitle: string(), visibility: choice('public', 'private'), authorId: string(36), authorName: string(80), hiddenAt: instantOrNull, commentCount: integer(0) }, [...Object.keys(adminPostCommon), 'communityId', 'communityTitle', 'visibility', 'authorId', 'authorName', 'hiddenAt', 'commentCount'])
const adminMentorPost = object({ ...adminPostCommon, kind: choice('TIP', 'QUESTION'), status: choice('VISIBLE', 'HIDDEN'), hiddenAt: { ...instantOrNull, description: '30일 가리기를 한 때. 가리지 않았거나 30일이 지났거나 숨긴 글이면 null.' }, anonymous: boolean, authorId: string(36), authorName: string(80) }, [...Object.keys(adminPostCommon), 'kind', 'status', 'hiddenAt', 'anonymous'])
const sanction = object({
  id: string(26), userId: string(36), nickname: string(80), kind: choice('WARN', 'SUSPEND', 'BAN'), reason: string(200), startsAt: instant,
  endsAt: { ...instantOrNull, description: 'SUSPEND에만 있다.' }, liftedAt: instantOrNull, liftReason: { type: ['string', 'null'], maxLength: 200 }
}, ['id', 'userId', 'nickname', 'kind', 'reason', 'startsAt', 'endsAt', 'liftedAt', 'liftReason'])
// 관리자 첫 화면. 역할에 없는 칸은 응답에 없다
const adminHome = object({
  todo: object(Object.fromEntries(['mentorApplications', 'reports', 'overdueTickets', 'openBugs', 'newPosts'].map((key) => [key, integer(0)]))),
  weekly: filled({ communityPosts: integer(0), mentorPosts: integer(0), mentorAnswers: integer(0) }),
  members: filled({ total: integer(0), active: integer(0) }),
  recentAudit: { ...array(filled({ action: string(100), actor: string(36), createdAt: instant })), maxItems: 5 }
}, ['todo', 'members'])
const responseOverrides = {
  'GET /api/admin/home': adminHome,
  'GET /api/admin/sanctions': pageOf(sanction), 'POST /api/admin/sanctions': sanction, 'PUT /api/admin/sanctions/{id}/lift': sanction,
  'GET /api/user/community-restriction': { anyOf: [object({ kind: choice('SUSPEND', 'BAN'), endsAt: { ...instantOrNull, description: '영구 정지면 null.' }, reason: string(200) }, ['kind', 'endsAt', 'reason']), { type: 'null' }] },
  'GET /api/admin/posts/community': pageOf(adminCommunityPost), 'GET /api/admin/posts/mentor': pageOf(adminMentorPost),
  'GET /api/admin/tickets': array(ref('AdminTicket')), 'PUT /api/admin/tickets/{id}': ref('AdminTicket'),
  'GET /api/support/tickets': pageOf(ref('SupportTicket')), 'POST /api/support/tickets': ref('SupportTicket'),
  'PUT /api/mentor/helpful/{kind}/{id}': mentorHelpful, 'DELETE /api/mentor/helpful/{kind}/{id}': mentorHelpful,
  'GET /api/mentor/questions/similar': { ...array(object({ id: string(26), title: string(100), answerCount: integer(0) }, ['id', 'title', 'answerCount'])), maxItems: 5 },
  'GET /api/mentor/posts': mentorPostList, 'GET /api/mentor/posts/{id}': mentorPost, 'POST /api/mentor/posts': mentorPost, 'PUT /api/mentor/posts/{id}': mentorPost,
  'PUT /api/mentor/posts/{id}/accepted': mentorPost, 'POST /api/mentor/posts/{id}/replies': mentorReply, 'PUT /api/mentor/replies/{id}': mentorReply,
  'GET /api/mentor/profile': mentorProfile, 'PUT /api/mentor/profile': mentorProfile,
  'GET /api/mentor/users/{userId}': mentorPublicProfile,
  'GET /api/mentor/me': mentorState, 'POST /api/mentor/applications': mentorState,
  'GET /api/admin/mentor/applications': array(mentorPending), 'GET /api/admin/mentor/mentors': array(mentorRow),
  'PUT /api/admin/mentor/applications/{id}': object({ id: string(26), status: choice('APPROVED', 'REJECTED') }, ['id', 'status']),
  'POST /api/mentor/reports': object({ id: string(26) }, ['id']), 'GET /api/admin/mentor/reports': pageOf(mentorReport), 'GET /api/admin/moderation': pageOf(moderationReport),
  'POST /api/admin/mentor/reports/{id}/author': object({ userId: string(36), nickname: string(80) }, ['userId', 'nickname']),
  'PUT /api/admin/mentor/reports/{id}': object({ id: string(26), action: choice('TEMP_HIDE', 'HIDE', 'IGNORE', 'WARN', 'REVOKE'), hiddenAt: { ...instant, description: 'TEMP_HIDE에만 있다.' } }, ['id', 'action']),
  'GET /api/admin/monitoring': flexible({ requests: filled({ count: integer(0), serverErrors: integer(0), unavailable: integer(0), averageMs: integer(0), maxMs: integer(0), recentCount: integer(0), medianMs: integer(0), p95Ms: integer(0) }) }),
  'POST /api/auth/2fa/setup': filled({ key: { type: 'string' }, otpauthUri: { type: 'string' } }), 'POST /api/admin/2fa/setup': filled({ key: { type: 'string' }, otpauthUri: { type: 'string' } }),
  'POST /api/auth/2fa/confirm': filled({ ...signedIn, recoveryCodes }),
  'POST /api/auth/2fa/verify': filled({ ...signedIn, ...checked }),
  'GET /api/user/2fa': filled({ enrolled: boolean, required: boolean, available: boolean, managedByAdmin: boolean, recoveryLeft: integer(0, 10), locked: boolean }),
  'POST /api/user/2fa/setup': filled({ key: { type: 'string' }, otpauthUri: { type: 'string' } }),
  'POST /api/user/2fa/confirm': filled({ ...tokens, recoveryCodes }),
  'POST /api/user/2fa/recovery-codes': filled({ recoveryCodes }),
  'POST /api/user/2fa/disable': filled(tokens),
  'GET /api/admin/2fa': filled({ enabled: boolean, locked: boolean, recoveryLeft: integer(0, 10) }),
  'POST /api/admin/2fa/verify': filled({ ...tokens, ...checked }),
  'POST /api/admin/2fa/confirm': filled({ ...tokens, recoveryCodes }),
  'POST /api/admin/2fa/recovery-codes': filled({ recoveryCodes }),
  'GET /api/admin/users': pageOf(ref('AdminUser')), 'POST /api/admin/users': ref('AdminUser'), 'GET /api/admin/users/{id}': ref('AdminUser'), 'PUT /api/admin/users/{id}': ref('AdminUser'), 'PUT /api/admin/users/{id}/roles': ref('AdminUser'), 'POST /api/admin/users/{id}/2fa-reset': ref('AdminUser'),
  'GET /api/admin/policy': flexible({ adminTwoFactor: { ...boolean, description: '이 서버가 관리자 2단계 인증을 적용하는지.' }, unsupported: array(string()) }),
  'GET /api/share/groups/{id}/team-results': array(ref('TeamResult')), 'POST /api/share/groups/{id}/team-results': ref('TeamResult'),
  'PUT /api/share/groups/{id}/team-results/{resultId}': ref('TeamResult'), 'PUT /api/share/groups/{id}/team-results/{resultId}/approval': ref('TeamResult'),
  'POST /api/share/groups/{id}/team-results/{resultId}/copy': ref('PORTFOLIOResponse'),
  'POST /api/notifications/{id}/actions/{action}': { ...object({ result: choice('completed', 'already', 'snoozed', 'skipped'), notification: ref('NOTIFICATIONResponse') }, ['result', 'notification']), description: '알림에서 바로 처리한다(UF-126·UF-127, PR-09). action은 complete(완료)·snooze(10분 뒤 다시 보이기)·skip(오늘 건너뛰기, 루틴 알림만)이며 그 밖은 400이다. 알림의 action.kind가 task면 할 일, routine이면 루틴(action.id·action.date)이 대상이다. result는 completed(완료함)·already(이미 끝나 있어 알림만 닫음, skip은 이미 쉬는 날)·snoozed·skipped이고, 처리한 알림은 handled(completed·skipped)·read=true가 된다. 루틴 skip은 오늘을 쉬는 날(recurrence.exceptions의 skip)로 한 번만 추가하며 지난 날짜 쉬는 날(retro) 한도를 쓰지 않고 완료 기록은 바꾸지 않는다. 이미 처리했거나 기간이 지났거나 알림 날짜가 사용자의 오늘이 아니거나 오늘 회차가 아니거나(중지·쉬는 날 포함) 이미 완료한 날을 건너뛰려 하면 409, 지운 할 일·루틴은 404이며 자료를 바꾸지 않는다. 할 일 알림에 skip은 409다.' },
  'GET /api/stat/execution': { ...object({ from: date, to: date, days: array(object({ date, plannedMinutes: integer(0), executedMinutes: integer(0), actualMinutes: integer(0), rate: { type: ['integer', 'null'], minimum: 0, maximum: 100 } }, ['date', 'plannedMinutes', 'executedMinutes', 'actualMinutes', 'rate'])), totals: object({ plannedMinutes: integer(0), executedMinutes: integer(0), actualMinutes: integer(0), rate: { type: ['integer', 'null'], minimum: 0, maximum: 100 } }, ['plannedMinutes', 'executedMinutes', 'actualMinutes', 'rate']) }, ['from', 'to', 'days', 'totals']), description: '계획 실행률(PR-19 UF-136, Q-40). plannedMinutes는 그날 일정·계획 블록(취소 제외)을 합친 시간, executedMinutes는 그중 실제 기록(일시정지 제외)이 겹친 시간, actualMinutes는 계획 밖을 포함한 실제 기록 총량, rate는 executed÷planned 반올림 %. 계획이 없는 날은 rate가 null이다. 날짜는 사용자 시간대·하루 시작 시각 기준, 기간은 366일까지.' },
  'POST /api/planner/reschedule/preview': object({ date, from: clock, delayMinutes: integer(5, 480), fixed: array(object({ title: string(200), startTime: string(5), endTime: string(5) }, ['title', 'startTime', 'endTime'])), moves: array(ref('RescheduleMove')), unplaced: array(object({ kind: choice('block', 'task'), id: string(100), title: string(200), reason: { const: 'day-end' } }, ['kind', 'id', 'title', 'reason'])) }, ['date', 'from', 'delayMinutes', 'fixed', 'moves', 'unplaced']),
  'POST /api/planner/reschedule/apply': object({ moved: array(ref('RescheduleMove')), conflicts: array(object({ kind: choice('block', 'task'), id: string(100), title: string(200), reason: choice('changed', 'missing') }, ['kind', 'id', 'reason'])) }, ['moved', 'conflicts']),
  'GET /api/work/projects/{projectId}/actuals': array(ref('ProjectActual')), 'POST /api/work/projects/{projectId}/actuals': object({ actualId: string(100), projectId: string(100) }, ['actualId', 'projectId']), 'GET /api/work/projects/{projectId}/report-draft': ref('ProjectReportDraft'),
  'GET /api/work/career/history': { ...array(ref('CareerHistoryGroup')), description: '내 경력을 고치거나 지우기 직전 내용. 최근에 바뀐 경력이 먼저이고 경력마다 최신순 20건만 남는다. 지워진 경력은 current가 null이다.' },
  'GET /api/career/document-versions': array(ref('DocumentVersion')), 'POST /api/career/document-versions': ref('DocumentVersionDetail'), 'GET /api/career/document-versions/{id}': ref('DocumentVersionDetail'),
  'GET /api/career/applications/{id}/documents': array(ref('AttachedDocument')), 'POST /api/career/applications/{id}/documents': array(ref('AttachedDocument')), 'DELETE /api/career/applications/{id}/documents/{versionId}': array(ref('AttachedDocument')),
  'PUT /api/share/groups/{id}/share-level': object({ groupId: string(100), level: choice('none', 'busy', 'title', 'detail') }, ['groupId', 'level']),
  'GET /api/share/groups/{id}/schedules': array(ref('SharedOccurrence')),
  'GET /api/share/groups/{id}/preview': array(ref('SharedOccurrence')),
  'GET /api/share/people': object({ id: string(36), nickname: string(80) }, ['id', 'nickname']),
  'GET /api/share/friends': array(object({ id: string(100), senderId: string(36), recipientId: string(36), status: choice('PENDING', 'ACCEPTED'), createdAt: instant, friendId: string(36), friendName: string(80) }, ['id', 'senderId', 'recipientId', 'status', 'createdAt', 'friendId', 'friendName'])),
  'GET /api/communities/{id}/members': array(object({ userId: string(36), role: choice('owner', 'editor', 'viewer'), status: { const: 'ACTIVE' }, nickname: string(80) }, ['userId', 'role', 'status', 'nickname'])),
  'GET /api/communities/{id}/join-requests': { ...array(object({ userId: string(36), role: choice('viewer'), status: { const: 'PENDING' }, message: string(2000), nickname: string(80) }, ['userId', 'role', 'status', 'nickname'])), description: '승인을 기다리는 가입 신청. 방장만 부른다. 신청자는 DELETE /members/{자기 ID}로 승인 전에 신청을 취소할 수 있다.' },
  'GET /api/share/blocks': array(object({ userId: string(36), nickname: string(80) }, ['userId', 'nickname'])),
  'GET /api/share/groups/{id}/members': { ...array(object({ userId: string(36), role: choice('owner', 'editor', 'viewer'), status: choice('ACTIVE', 'INVITED'), nickname: string(80) }, ['userId', 'role', 'status', 'nickname'])), description: '기본은 활성 멤버. status=invited면 아직 수락하지 않은 초대이고 방장만 부를 수 있다.' },
  'GET /api/record-links': array(object({ kind: choice('task', 'schedule', 'actual'), id: string(100), title: string(200), direction: choice('source', 'target') }, ['kind', 'id', 'title', 'direction'])),
  'POST /api/tasks/{taskId}/schedules': ref('SCHEDULEResponse'),
  'GET /api/planner/recordings': { type: 'array', items: ref('ActualRecording') },
  'GET /api/planner/recordings/current': object({ active: { anyOf: [ref('ActualRecording'), { type: 'null' }] }, serverTime: instant }, ['active', 'serverTime']),
  'GET /api/planner/recordings/{id}': ref('ActualRecording'), 'POST /api/planner/recordings/start': ref('ActualRecording'), 'POST /api/planner/recordings/{id}/finish': ref('ActualRecording'),
  'POST /api/planner/recordings/{id}/pause': ref('ActualRecording'), 'POST /api/planner/recordings/{id}/resume': ref('ActualRecording'), 'POST /api/planner/recordings/{id}/reopen': ref('ActualRecording'),
  'GET /api/user/data/backup': ref('BackupFile'),
  'GET /api/user/data/backup/status': object({ lastExport: { anyOf: [ref('BackupJob'), { type: 'null' }] }, lastRestore: { anyOf: [ref('BackupJob'), { type: 'null' }] }, includedTypes: array(string()), excluded: array(string()) }, ['lastExport', 'lastRestore', 'includedTypes', 'excluded']),
  'POST /api/user/data/backup/preview': ref('BackupJob'), 'POST /api/user/data/backup/{jobId}/restore': ref('BackupJob'),
  'GET /api/diary/calendar': array(object({ date, count: integer(0) }, ['date', 'count'])),
  'GET /api/diary/{date}': pageOf(ref('DIARYResponse')), 'POST /api/diary/{date}': ref('DIARYResponse'),
  'POST /api/schedules/{id}/split': object({ original: { anyOf: [ref('SCHEDULEResponse'), { type: 'null' }] }, tail: { anyOf: [ref('SCHEDULEResponse'), { type: 'null' }] } }, ['original', 'tail']),
  'GET /api/schedules/occurrences': array(flexible({ ...schemas.SCHEDULEResponse.properties, sourceId: string(), occurrenceKey: string(), overridden: boolean })),
  'GET /api/routine-records/{id}/history': ref('RoutineHistory'), 'PUT /api/routine-records/{id}/history/{date}': ref('ROUTINE_COMPLETIONResponse'),
  'GET /api/money/summary': object({ income: integer(0), expense: integer(0), balance: integer(), categories: { type: 'object', additionalProperties: integer(0) }, count: integer(0) }, ['income', 'expense', 'balance', 'categories', 'count']),
  'GET /api/stat/dashboard': ref('Stats'), 'GET /api/stat/plan-actual': ref('Stats'), 'GET /api/stat/focus': ref('Stats'), 'GET /api/stat/category': array(ref('CategoryStats')),
  'GET /api/home/summary': object({ date, planner: ref('PlannerViewResponse'), items: array(ref('PlannerItem')), stats: ref('Stats'), unreadNotifications: integer(0), schedules: array(ref('SCHEDULEResponse')), routineRecords: array(ref('ROUTINE_RECORDResponse')) }, ['date', 'planner', 'items', 'stats', 'unreadNotifications', 'schedules', 'routineRecords']),
  'GET /api/planner/reviews': pageOf(ref('REVIEWResponse')), 'GET /api/planner/reviews/{date}': ref('REVIEWResponse'), 'PUT /api/planner/reviews/{date}': ref('REVIEWResponse'),
  'GET /api/planner/canvas': flexible(schemas.BOARDResponse.properties), 'PUT /api/planner/canvas': ref('BOARDResponse'),
  'GET /api/work/wbs': object({ items: array(flexible({ ...schemas.WBSResponse.properties, rollupMd: { type: 'number' }, rollupProgress: integer(0,100) })), totalMd: { type: 'number' }, totalProgress: integer(0,100) }, ['items', 'totalMd', 'totalProgress']),
  'GET /api/work/days': object({ logs: array(ref('WORK_LOGResponse')), leaves: array(ref('WORK_RECORDResponse')), holidays: array(object({ date, name: string() }, ['date', 'name'])), holidayYears: array(integer()) }, ['logs', 'leaves', 'holidays', 'holidayYears']),
  'PUT /api/work/logs/{date}': ref('WORK_LOGResponse'), 'GET /api/work/logs/{date}/history': array(object({ savedAt: { type: 'string', format: 'date-time' }, log: ref('WORK_LOGUpsert') }, ['savedAt', 'log'])),
  'GET /api/work/weeks/{monday}': object({ plan: orNull('WORK_WEEKResponse'), previous: orNull('WORK_WEEKResponse') }, ['plan', 'previous']), 'PUT /api/work/weeks/{monday}': ref('WORK_WEEKResponse'),
  'GET /api/work/report-template': orNull('WORK_TEMPLATEResponse'), 'PUT /api/work/report-template': ref('WORK_TEMPLATEResponse'),
  'GET /api/work/daily-template': orNull('WORK_TEMPLATEResponse'), 'PUT /api/work/daily-template': ref('WORK_TEMPLATEResponse'),
  'POST /api/work/imports': workImportSummary, 'GET /api/work/imports/last': { anyOf: [workImportSummary, { type: 'null' }] },
  'POST /api/work/imports/last/undo': object({ restored: integer(0), removed: integer(0), kept: array({ type: 'string', format: 'date' }) }, ['restored', 'removed', 'kept']),
  'GET /api/work/rates': orNull('WORK_RATEResponse'), 'PUT /api/work/rates': ref('WORK_RATEResponse'),
  'GET /api/work/classify/{kind}': orNull('WORK_CLASSIFYResponse'), 'PUT /api/work/classify/{kind}': ref('WORK_CLASSIFYResponse'),
  'GET /api/work/labor/{month}': orNull('WORK_LABORResponse'), 'PUT /api/work/labor/{month}': ref('WORK_LABORResponse'), 'POST /api/work/labor/{month}/confirm': ref('WORK_LABORResponse'), 'POST /api/work/labor/{month}/unlock': ref('WORK_LABORResponse'),
  'GET /api/work/handovers': pageOf(ref('WORK_HANDOVERResponse')), 'POST /api/work/handovers': ref('WORK_HANDOVERResponse'),
  'GET /api/user/sessions': array(ref('LoginSession')),
  'GET /api/user/password-reset-code': object({ issued: boolean, changedAt: { type: ['string', 'null'], format: 'date-time' } }, ['issued', 'changedAt']),
  'POST /api/user/password-reset-code': object({ resetCode: { type: 'string', pattern: '^[A-Z2-7]{4}(-[A-Z2-7]{4}){3}$' } }, ['resetCode']),
  'GET /api/admin/users/{id}/recovery-check': object({ lastLoginAt: { type: ['string', 'null'], format: 'date-time' }, sessions: array(object({ client: string(), platform: string(), signedInAt: { type: ['string', 'null'], format: 'date-time' }, lastSeenAt: { type: ['string', 'null'], format: 'date-time' } }, ['client', 'platform', 'signedInAt', 'lastSeenAt'])), blockedUntil: { type: ['string', 'null'], format: 'date-time' } }, ['lastLoginAt', 'sessions', 'blockedUntil']),
  'POST /api/admin/users/{id}/temporary-password': object({ temporaryPassword: { type: 'string', pattern: '^[A-Z2-7]{4}(-[A-Z2-7]{4}){3}$' }, expiresAt: { type: 'string', format: 'date-time' } }, ['temporaryPassword', 'expiresAt']),
  'GET /api/user/withdrawal': ref('Withdrawal'), 'POST /api/user/withdrawal': ref('Withdrawal'), 'DELETE /api/user/withdrawal': ref('Withdrawal'),
  'GET /api/work/wiki/{id}/history': array(ref('WIKIResponse')),
  'GET /api/work/resume': flexible({ ...schemas.RESUMEResponse.properties, version: integer(0) }), 'PUT /api/work/resume': ref('RESUMEResponse'),
  'GET /api/work/cover-letter': flexible({ ...schemas.COVER_LETTERResponse.properties, version: integer(0) }), 'PUT /api/work/cover-letter': ref('COVER_LETTERResponse'),
  'POST /api/work/portfolio-links': object({ id: string(64), scope: { type: 'string', enum: ['public', 'link'] }, itemIds: array(string(100)), token: string(43), url: string(), protected: boolean, expiresAt: { type: 'string', format: 'date-time' }, createdAt: { type: 'string', format: 'date-time' } }, ['id', 'scope', 'itemIds', 'token', 'url']),
  'GET /api/work/portfolio-links': { ...array(object({ id: string(64), scope: { type: 'string', enum: ['public', 'link'] }, itemIds: array(string(100)), token: string(43), protected: boolean, expiresAt: { type: 'string', format: 'date-time' }, createdAt: { type: 'string', format: 'date-time' } }, ['id', 'scope', 'itemIds'])), description: '내가 만든 링크 중 열려 있는 것. token은 전체 공개(public)에만 있다.' },
  'GET /api/public/portfolios/{token}': { ...object({ items: array(ref('PublicPortfolioItem')), scope: { type: 'string', enum: ['public', 'link'] }, expiresAt: { type: 'string', format: 'date-time' }, protected: boolean }, ['items', 'scope']), description: '비밀번호가 걸린 링크는 items를 비우고 protected=true만 준다. 내용은 unlock으로 연다.' },
  'POST /api/public/portfolios/{token}/unlock': object({ items: array(ref('PublicPortfolioItem')), scope: { type: 'string', enum: ['public', 'link'] }, expiresAt: { type: 'string', format: 'date-time' }, protected: boolean }, ['items', 'scope']),
  // 첨부 내려받기는 ResponseEntity<byte[]>라 파서가 형식을 알 수 없다. 본문은 바이너리라 binary 처리가 덮어쓴다
  'GET /api/work/portfolio-attachments/{id}/download': {}, 'GET /api/public/portfolios/{token}/attachments/{id}': {}, 'POST /api/public/portfolios/{token}/attachments/{id}': {},
  'GET /api/admin/mentor/applications/{id}/evidence/{fileId}': {},
  'GET /api/work/portfolio-attachments': { ...array(ref('PortfolioAttachment')), description: '내 포트폴리오 첨부 메타. itemId가 없으면 내 것 전체, 있으면 그 항목만이다(남의 항목이면 빈 목록). 본문은 없고 올린 순서다.' },
  'POST /api/work/portfolio-attachments': ref('PortfolioAttachment'), 'PUT /api/work/portfolio-attachments/{id}': ref('PortfolioAttachment'),
  'GET /api/user/profile': ref('Profile'), 'PUT /api/user/profile': ref('Profile'), 'PATCH /api/user/profile': ref('Profile'),
  'GET /api/attachments': array(ref('Attachment')), 'POST /api/attachments': ref('Attachment'), 'PUT /api/attachments/{id}/retention': ref('Attachment'), 'POST /api/attachments/purge-expired': object({ deleted: integer(0) }, ['deleted']),
  'GET /api/search': pageOf(flexible({ id: string(), domain: string(), title: string(), body: string(20000), date })), 'GET /api/search/tags': array(object({ tag: string(), count: integer(0) }, ['tag', 'count'])),
  'GET /api/communities/{id}/posts': pageOf(ref('POSTResponse')), 'POST /api/communities/{id}/posts': ref('POSTResponse'), 'PUT /api/communities/{id}/posts/{postId}': ref('POSTResponse'),
  'GET /api/communities/{id}/posts/{postId}/comments': array(ref('COMMENTResponse')), 'POST /api/communities/{id}/posts/{postId}/comments': ref('COMMENTResponse'),
  'GET /api/communities/{id}/challenges': array(flexible({ ...schemas.CHALLENGEResponse.properties, members: integer(0), joined: boolean, myDays: integer(0), myLastDate: { anyOf: [date, { type: 'null' }] } })), 'POST /api/communities/{id}/challenges': ref('CHALLENGEResponse'),
  'GET /api/communities/{id}/challenges/{challengeId}/ranking': { ...array(object({ userId: string(), nickname: string(), doneDays: integer(0), verifiedDays: integer(0), rankingHidden: boolean }, ['userId', 'nickname', 'doneDays', 'verifiedDays'])), description: '참여 중이면서 커뮤니티 활성 회원인 사람. 인증 일수와 그중 실제 기록으로 확인한 일수만 집계하고 개인 기록은 집계하지 않는다. 서로 차단한 사람은 빠진다. 계정 설정 share-visibility의 rankingVisible이 false인 회원은 다른 회원의 응답에서 빠지고, 본인 응답에는 rankingHidden: true로 남는다(PR-19 UF-136).' },
  'GET /api/communities/{id}/challenges/{challengeId}/checkins': { ...array(ref('ChallengeCheckin')), description: 'userId로 한 사람만 고를 수 있다. 다른 참여자에게는 날짜·인증 방식만 보이고, 기록 제목·시각·분은 본인 것과 기록 공개 챌린지에 동의한 참여자 것만 담는다.' },
  'PUT /api/communities/{id}/challenges/{challengeId}/checkins/{date}': ref('ChallengeCheckin'),
  'GET /api/notifications': pageOf(ref('NOTIFICATIONResponse')), 'PUT /api/notifications/{id}/read': ref('NOTIFICATIONResponse'),
  'GET /api/focus/room': object({ roomId: { type: ['string', 'null'] } }, ['roomId']),
  'GET /api/focus/rooms/{roomId}': ref('FocusRoom'), 'PUT /api/focus/rooms/{roomId}': ref('FocusRoom'),
  'GET /api/integrations/capabilities': array(object({ feature: string(), available: { const: false }, status: { const: 'PROVIDER_REQUIRED' } }, ['feature', 'available', 'status'])),
  'GET /api/sync/status': object({ providers: array({}), conflicts: array({}), logs: array({}), available: { const: false } }, ['providers', 'conflicts', 'logs', 'available']),
  'GET /api/user/social-accounts': { type: 'array', maxItems: 0, items: {} },
}
schemas.ChallengeCheckin = object({ userId: string(36), nickname: string(), date, method: choice('self', 'record'), minutes: integer(0), startedAt: { type: 'string', format: 'date-time' }, endedAt: { type: 'string', format: 'date-time' }, title: string() }, ['userId', 'nickname', 'date', 'method'])
schemas.Error = object({ success: { const: false }, data: { type: 'null' }, message: { type: 'string' } }, ['success', 'data', 'message'])
const downloadNote = '파일 본문. Content-Type은 항상 application/octet-stream이고 Content-Disposition: attachment, X-Content-Type-Options: nosniff, Content-Security-Policy: default-src \'none\'; sandbox, Cache-Control: no-store를 붙인다. 서버는 PDF 안의 스크립트를 해석하지 않으며, 받은 파일을 여는 것은 사용자 기기의 뷰어다.'
const successNotes = {
  'GET /api/admin/mentor/applications/{id}/evidence/{fileId}': '선배 심사 증빙. ' + downloadNote,
  'POST /api/work/portfolio-attachments': '올림 성공. 본문 없는 메타 201.',
  'DELETE /api/work/portfolio-attachments/{id}': '지움 성공. 본문 없음.',
  'GET /api/work/portfolio-attachments/{id}/download': '내 첨부만. ' + downloadNote,
  'GET /api/public/portfolios/{token}/attachments/{id}': '비밀번호 없는 링크만. 비밀번호가 걸린 링크는 파일 존재를 알리지 않으려 없는 링크와 같은 404이고, 이때는 POST로 비밀번호를 보낸다. ' + downloadNote,
  'POST /api/public/portfolios/{token}/attachments/{id}': '비밀번호 링크는 unlock과 같은 틀린 횟수를 공유한다(틀리면 401, 10번이면 403). 비밀번호 없는 링크는 본문 없이 받는다. ' + downloadNote
}
// 요청 schema와 별도로 operation에 붙이는 설명 칸(OpenAPI operation.description과 specification.md 본문)
const singleDocNote = 'version은 처음 저장할 때만 생략한다. 이미 저장된 문서가 있는데 생략하면 다른 기기가 먼저 만든 것으로 보고 409를 준다.'
const operationNotes = {
  'PUT /api/routine-records/{id}/history/{date}': '그날 기록이 없으면 version 없이 만든다. 이미 같은 값이면 그 기록을 그대로 준다. 다른 값인데 version이 없거나 지금 version과 다르면 409이고, 화면은 이력을 다시 읽는다.',
  'PUT /api/communities/{id}': '커뮤니티 이용이 제한된 방장은 공개를 비공개로만 바꿀 수 있다. 다른 값은 저장된 것과 같아야 하고 아니면 403이다.',
  'POST /api/communities/{id}/join': '커뮤니티 이용이 제한된 동안에는 승인 없이 바로 들어가는 가입과 초대 수락만, 메시지 없이 된다. 아니면 403이다.',
  'PUT /api/communities/{id}/join-requests/{userId}': '커뮤니티 이용이 제한된 방장의 처리에는 reason을 저장하지 않는다.',
  'PUT /api/communities/{id}/challenges/{challengeId}/checkins/{date}': '커뮤니티 이용이 제한된 동안에는 기록 공개 챌린지(openRecords)만 403이다.',
  'GET /api/chat/rooms/{id}/messages': '커뮤니티 채팅방에서는 어느 쪽이든 차단한 사이의 메시지를 서로에게 주지 않는다. 방의 마지막 메시지와 읽지 않음 수, 검색, 나를 부른 메시지, 태그도 같다. 구성원 목록은 그대로이고 sequence는 건너뛸 수 있다.',
  'POST /api/chat/rooms/{id}/messages': '커뮤니티 이용이 제한된 동안에는 커뮤니티 채팅방만 403이다. 같은 clientMessageId의 재전송은 처음 결과를 준다.',
  'DELETE /api/support/tickets/{id}/screenshots': '내 문의에 붙인 스크린샷을 모두 지운다. 문의는 남는다. 이미 지웠어도 204이고, 없거나 다른 계정의 문의는 404다. 지운 그림도 24시간 10장 한도에 센다.',
  'GET /api/admin/tickets/screenshots/{fileId}': '제보에 붙은 스크린샷 파일(운영 관리자). 열 때마다 감사 로그에 TICKET_SCREENSHOT_VIEW를 남긴다. 첨부 파일로 내려주고 저장하지 않게 한다(no-store). 없거나 지웠거나 만료된 그림은 404다.',
  'PUT /api/admin/tickets/{id}': '문의 답변과 상태 변경. stage·severity·duplicateOf·ref는 보낸 것만 바꾸고 빈 글자면 지운다. 단계와 묶기는 버그 제보와 개선 요청에만, 심각도는 버그 제보에만 쓴다. 대표는 같은 유형이고 다른 문의에 묶이지 않아야 하며, 묶인 문의가 있는 문의는 다른 문의에 묶을 수 없다(400). applyToDuplicates면 묶인 문의에도 상태·단계·답변을 한 번에 적용하고, 이미 답변 완료인 문의는 상태와 답변을 그대로 두고 단계만 바꾼다. reply가 비어 있으면 묶인 문의의 답변은 그대로 둔다. 새로 답변 완료가 되거나 단계가 RELEASED·APPLIED가 되면 문의한 사람에게 알림을 한 번 보낸다. 낡은 version은 409이고 아무것도 바뀌지 않는다. ANSWERED로 바꾸면 남은 스크린샷의 지우는 날을 90일 뒤로 앞당기고(원래 날이 더 빠르면 그대로), 다시 열면 올린 때부터 180일로 되돌린다. 지웠거나 만료된 그림은 되살아나지 않는다.',
  'POST /api/support/tickets': '문의 접수. 그림이 있든 없든 계정마다 24시간에 20건까지 받고 넘으면 429다. 버그 제보(BUG)는 스크린샷 1~3장을 multipart/form-data로 함께 보낼 수 있다(ticket은 application/json, files는 파일마다 반복). 모두 검사한 뒤 문의와 그림을 함께 저장하며 하나라도 틀리면 400이고 아무것도 남지 않는다. PNG·JPEG만, 한 장 3 MiB, 한 변 10000px, 2000만 화소까지다. 펼친 크기가 80 MB를 넘는 그림(색마다 16비트인 큰 PNG)과 여러 스캔으로 나눈 JPEG(progressive)도 400이다. 이름과 보낸 형식은 보지 않고 내용으로 판단한다. 서버가 그림을 다시 만들어 촬영 정보를 지운다. 24시간에 10장을 넘으면 429이고 지운 그림도 센다. 거절된 것까지(503은 빼고) 10분에 20번을 넘게 보내도, 같은 계정이 앞서 보낸 그림을 처리하는 중이어도 429다. 로그인·문의 내용·한도를 먼저 본 뒤 그림을 읽으며, 서버가 다른 그림을 처리하느라 5초 넘게 기다리면 503이다. 그림은 올린 뒤 180일 안에 지운다.',
  'GET /api/admin/mentor/applications': '대기 중인 선배 인증 신청(오래된 순). 선배 심사 관리자와 최고 관리자만. revokedBefore는 그 계정의 지난 자격 해제 횟수다. 증빙은 이름과 크기만 준다.',
  'PUT /api/admin/mentor/applications/{id}': '승인·반려. 반려에는 reason이 필요하고 승인에서는 쓰지 않는다. 승인하면 선배 역할과 결정 1년 뒤의 만료일을 주고, 두 경우 모두 증빙을 지우고 신청자에게 알린다. 대상의 로그인은 끊지 않는다. 자기 신청, 이미 결정·취소된 신청, 다른 version, 정지·삭제·탈퇴 신청 계정의 승인은 409다.',
  'GET /api/admin/mentor/applications/{id}/evidence/{fileId}': '선배 심사 증빙. 열 때마다 감사 로그(MENTOR_EVIDENCE_VIEW)에 남는다. 결정·취소로 지운 파일은 404다.',
  'GET /api/admin/mentor/mentors': '승인이 있는 계정의 현재 승인(만료 포함). reportCount는 신고 기능이 생기기 전까지 0이다.',
  'DELETE /api/admin/mentor/mentors/{userId}': '선배 자격 해제. 모든 승인을 해제하고 대기 신청을 취소해 증빙을 지우며 선배 역할을 뺀다. 대상의 로그인은 끊지 않는다. 승인이 없으면 404이고 아무것도 바꾸지 않는다.',
  'GET /api/mentor/me': '내 선배 인증 상태. 승인이 있으면 verified 또는 expired이고 대기 신청은 pending에 함께 담는다. 없으면 none·pending·rejected·revoked·timedOut(30일 동안 심사 없음). rejectReason은 마지막 신청이 반려일 때(승인이 있으면 그 승인 뒤의 반려일 때)만 준다.',
  'POST /api/mentor/applications': '선배 인증 신청. 모두 검사한 뒤 저장하며 하나라도 틀리면 400이고 아무것도 남지 않는다. 대기 신청이 있으면 409, 정지·탈퇴 신청 계정은 403. 요청 11 MiB·파일 하나 10 MiB의 서버 상한을 넘으면 검사 전에 413이다. 본문이 더 크면 서버가 연결을 끊어 413 응답을 읽지 못할 수 있다. 기존 승인은 새 신청과 상관없이 그대로다.',
  'GET /api/mentor/profile': '내 선배 프로필. 저장 전에는 DRAFT·version 0이다. 승인받은 적이 없으면 403. badge는 현재 승인의 값이고(만료 포함) 해제돼 승인이 없으면 빠진다.',
  'PUT /api/mentor/profile': '내 선배 프로필 저장. 승인받은 적이 없거나, 관리자가 숨긴(HIDDEN) 프로필이거나, 이용이 중지된 계정이면 403. PUBLIC은 선배 역할이 있고 인증이 만료 전이며 탈퇴 신청 중이 아닐 때만 되고 아니면 403(DRAFT·RESTING은 된다). version이 다르면 409. 모르는 칸(회사 이름 등 badge 값 포함)과 HIDDEN은 400. 커뮤니티 이용이 제한된 동안에는 본문이 저장된 것과 같고 status가 DRAFT·RESTING인 저장만 된다.',
  'POST /api/mentor/rules/agreement': '선배 글쓰기 규칙에 동의한다. 이미 동의했어도 204다. 정지 계정은 403이고, 탈퇴 신청 중에도 질문·댓글을 쓰려면 동의할 수 있다. 동의 여부는 GET /api/mentor/me의 rulesAgreed다.',
  'GET /api/mentor/users/{userId}': '남이 보는 선배 프로필. 승인이 있고(만료면 badge.state=expired) 계정이 열려 있으며 소개·답변 주제가 있는 PUBLIC 프로필만 준다. 작성 중·쉬는 중·숨김·해제·닫힌 계정·차단 관계는 404. tips·answers는 보이는 것만 최신순 20개씩이고, 익명 질문과 댓글은 넣지 않는다(남의 익명 질문에 단 답변은 넣는다).',
  'GET /api/mentor/posts': '보이는 팁·질문을 20개씩 준다. kind는 TIP·QUESTION, sort는 latest(기본)·helpful이고 모르는 값이나 음수 page는 400. q는 제목·본문의 부분 일치이며 %와 _도 글자로 찾는다. 정지·삭제·탈퇴 신청 작성자의 팁은 나오지 않는다. helpfulCount는 팁은 받은 수, 질문은 답변들이 받은 수의 합이다.',
  'GET /api/mentor/posts/{id}': '글 하나와 답변·댓글. 지웠거나 숨겼거나 작성자 계정이 닫힌 팁은 404. 신고로 가린 글·답변·댓글은 30일 동안 작성자에게만 보이고, 가린 채택 답변은 채택·해결 표시에서 빠진다. 익명 질문의 작성자는 author.kind=anonymous, 그가 단 답글은 asker이고 둘 다 userId·nickname이 없다.',
  'POST /api/mentor/posts': '팁·질문 쓰기. 팁은 선배 인증이 만료 전인 계정만 되고 아니면 403. 질문은 로그인한 사용자(탈퇴 신청 중 포함)가 쓰며 지난 24시간에 10개까지(지우거나 숨긴 것도 센다, 넘으면 429). 글쓰기 규칙에 동의하지 않았으면 409. 정지 계정은 403. 모르는 칸·금칙어는 400.',
  'POST /api/mentor/posts/{id}/replies': '답변·댓글 달기. 답변은 질문에만(팁이면 400) 선배 인증이 만료 전인 계정이 달고, 자기 질문에는 403. 댓글은 팁·질문에 로그인한 사용자(탈퇴 신청 중 포함)가 단다. 규칙에 동의하지 않았으면 409, 없거나 보이지 않는 글은 404.',
  'PUT /api/mentor/replies/{id}': '내 답변·댓글 고치기. 남의 것은 403, 지웠거나 숨겼거나 글이 보이지 않으면 404, version이 다르면 409. 답변은 선배 인증이 만료 전일 때만 고친다.',
  'DELETE /api/mentor/replies/{id}': '내 답변·댓글 지우기. 행은 남기고 본문을 비우며 채택한 답변이면 채택을 푼다. 선배 인증이 끝났거나 탈퇴 신청 중이거나 글이 지워졌어도 된다. 남의 것은 403, 이미 지웠거나 숨긴 것은 404.',
  'PUT /api/mentor/helpful/{kind}/{id}': '남의 팁·답변에 도움됐어요를 남긴다. kind는 TIP·ANSWER이고 다른 값은 400. 다시 보내도 한 사람은 한 번만 센다. 내 글은 400, 없거나 보이지 않는(숨김·지움·차단·닫힌 계정의 팁) 대상은 404, 정지 계정은 403. 지운 질문의 답변은 상세에서 보이므로 된다.',
  'DELETE /api/mentor/helpful/{kind}/{id}': '내 도움됐어요를 되돌린다. 남긴 적이 없어도 200이고 대상 검사는 PUT과 같다.',
  'GET /api/mentor/questions/similar': 'title에 든 2자 이상 낱말(서로 다른 앞의 다섯 개)이 제목에 많이 들어간 순, 같으면 최신순으로 다섯 건까지. 보이는 질문만 나오고 지운 질문은 빠진다. 맞는 낱말이 없으면 빈 목록이다.',
  'POST /api/mentor/reports': '선배 팁·질문(POST)·답변·댓글(REPLY)·프로필(PROFILE) 신고. 보이지 않는 대상은 404, 내 글은 400, 같은 대상을 다시 신고하면 409, 다른 신고와 합쳐 24시간에 20건을 넘으면 429, 모르는 사유·종류는 400, 정지 계정은 403.',
  'GET /api/admin/moderation': '커뮤니티 글·댓글, 이용자, 채팅 신고 한 쪽. ADMIN_OPS만. state는 pending(처리 대기, 오래된 순, 기본)·done(처리함, 새것부터), 다른 값은 400. size는 1~100, 기본 20. total은 그 상태의 전체 수다.',
  'GET /api/user/data/export': '내 자료 전체(JSON). 기록이 있는 항목만 담는다. mentor는 프로필·신청(증빙 파일 제외)·글(익명·숨김 포함, 지운 글 제외)·답변·도움이 돼요·신고·운영 규칙 동의 시각, communityPosts·communityComments는 내가 쓴 것, communitySanctions는 종류·사유·시각·해제 사유다. moderation은 id·reason·createdAt·decision과 신고한 글·메시지의 번호만 담는다. 다른 사람의 번호와 글, 처리한 운영자는 담지 않는다.',
  'GET /api/admin/home': '관리자 첫 화면의 수. 관리자 역할이면 누구나 부르고, 역할에 없는 칸은 응답에 없다. mentorApplications는 ADMIN_MENTOR_REVIEW, reports·overdueTickets·openBugs·newPosts와 weekly(7일)는 ADMIN_OPS, recentAudit(최근 5건, 본인이 한 RESET_CODE_ISSUE·PASSWORD_RESET 제외)는 ADMIN_SYSTEM이고 SUPER_ADMIN은 모두 받는다. reports는 커뮤니티·채팅·이용자 신고와 선배 신고의 대기 합, overdueTickets는 답변 완료가 아닌 48시간 넘은 문의다.',
  'GET /api/admin/posts/community': '새 커뮤니티 글(비공개 포함, 새것부터). ADMIN_OPS만. size는 1~100, 기본 20.',
  'DELETE /api/admin/posts/community/{communityId}/{postId}': '글과 댓글·좋아요를 지운다. ADMIN_OPS만. 그 글의 대기 신고(댓글 신고 포함)를 함께 닫고 신고자, 글 작성자, 신고된 댓글의 작성자에게 알린다. 되돌릴 수 없다. 이미 지운 글은 404, 그 사이 바뀐 글은 409. 감사 로그 POST_REMOVE를 남긴다.',
  'GET /api/admin/posts/mentor': '새 선배 팁·질문(새것부터, 작성자가 지운 글 제외). ADMIN_OPS만. 익명 글에는 작성자 칸이 없다. size는 1~100, 기본 20.',
  'DELETE /api/admin/posts/mentor/{id}': '선배 글을 숨긴다. ADMIN_OPS만. 글의 대기 신고를 함께 닫고 작성자와 신고자에게 알린다. 없으면 404, 이미 숨긴 글·그 사이 바뀐 글·신고된 내 글은 409. 감사 로그 POST_REMOVE를 남긴다.',
  'GET /api/admin/mentor/reports': '대기 중인 선배 신고 한 쪽(오래된 순). ADMIN_OPS만. size는 1~100, 기본 20. total은 대기 신고 전체 수다. 신고자는 주지 않고 익명 글의 작성자도 주지 않는다. authorChecked는 요청한 관리자가 작성자를 확인했는지다.',
  'POST /api/admin/mentor/reports/{id}/author': '익명 글의 작성자 확인. ADMIN_OPS만. 감사 로그 MENTOR_ANON_AUTHOR_VIEW(대상은 글·답글 ID)를 남긴다. 익명이 아니거나 처리한 신고, 자료를 지운 글은 409.',
  'PUT /api/admin/mentor/reports/{id}': '신고 처리. ADMIN_OPS만. TEMP_HIDE(글·답변·댓글을 30일 동안 작성자에게만 보이고 신고는 대기로 둔다. 작성자에게 알린다. 프로필은 400, 이미 가린 적이 있거나 숨기거나 지운 대상은 409)·HIDE(채택한 답변이면 채택을 푼다. 작성자가 지운 글도 숨겨 답변·댓글까지 안 보인다. 지운 답글은 그대로)·IGNORE·WARN(작성자에게 알림. 둘 다 30일 가리기를 푼다)·REVOKE(숨기고 선배 자격 해제). HIDE로 숨겼거나 REVOKE하면 작성자에게 알린다. 같은 대상의 대기 신고를 함께 닫고 신고자에게 알린다(대상이 지워졌으면 이미 지워졌다고 알린다). 내 글, 확인 전의 익명 글 REVOKE, 선배가 아닌 작성자의 REVOKE, 작성자 자료가 없는 WARN·REVOKE, 처리한 신고는 409.',
  'PUT /api/mentor/posts/{id}/accepted': '질문자가 답변 하나를 채택하거나 바꾸거나(replyId) 푼다(null). 질문자가 아니면 403, 팁이거나 이 질문의 보이는 답변이 아니면 400.',
  'PUT /api/mentor/posts/{id}': '내 글 고치기. 남의 글은 403, 없거나 보이지 않는 글은 404, version이 다르면 409. 팁은 선배 인증이 만료 전이고 탈퇴 신청 중이 아닐 때만 고친다. kind·anonymous는 바꿀 수 없고 보내면 400. 정지 계정은 403.',
  'DELETE /api/mentor/posts/{id}': '내 글 지우기. 행은 남기고 제목·본문을 비운다. 선배 인증이 끝났거나 탈퇴 신청 중이어도 된다. 남의 글은 403, 이미 지웠거나 숨긴 글은 404.',
  'DELETE /api/mentor/applications/pending': '대기 신청을 취소하고 증빙 파일을 지운다. 기존 승인은 그대로다. 대기 신청이 없으면 404, 정지·탈퇴 신청 계정은 403.',
  'GET /api/work/days': 'from~to는 최대 400일. leaves는 기간과 겹치는 연차·반차·휴무 업무 기록이며 취소·다른 담당자 것도 준다(화면이 거른다). holidayYears는 서버가 공휴일 목록을 가진 연도 전부다.',
  'PUT /api/work/logs/{date}': singleDocNote + ' 내용이 같으면 이력을 남기지 않는다.',
  'DELETE /api/work/logs/{date}': '그 날의 이력과 가져오기 되돌리기 자료도 함께 지운다.',
  'GET /api/work/logs/{date}/history': '최신이 먼저다. savedAt은 그 내용을 저장했던 시각이다. 되돌리기는 log를 지금 version으로 다시 PUT한다.',
  'GET /api/work/weeks/{monday}': 'plan은 그 주에 저장한 계획, previous는 그 앞 주들 가운데 마지막으로 저장한 계획이다. 월요일이 아니면 400이다.',
  'PUT /api/work/weeks/{monday}': singleDocNote,
  'PUT /api/work/report-template': singleDocNote,
  'DELETE /api/work/report-template': '기본 양식으로 돌린다. version을 빼면 지금 있는 것을 지우고, 없어도 204다.',
  'PUT /api/work/daily-template': `일일 보고 양식(계정당 하나). ${singleDocNote}`,
  'DELETE /api/work/daily-template': '기본 양식으로 돌린다. version을 빼면 지금 있는 것을 지우고, 없어도 204다.',
  'POST /api/work/imports': '날짜별 일지를 한 번에 저장한다. log는 PUT /api/work/logs/{date} 본문에서 date·version을 뺀 것이고, 그 날 일지가 있으면 version을 보낸다. 일지가 있는데 version이 없거나 다르면, 일지가 없는데 version을 보내면 409이고 어느 날도 바뀌지 않는다. 날짜 중복·801일 이상·모르는 칸·일지 검증 실패는 400이다. 같은 Idempotency-Key와 같은 본문으로 다시 보내면 다시 쓰지 않고 지금의 가져오기 요약을 준다(되돌리기 자료가 없으면 404).',
  'GET /api/work/imports/last': '되돌릴 수 있는 마지막 가져오기의 시각과 남은 날 수. 없으면 null이다.',
  'POST /api/work/imports/last/undo': '마지막 가져오기를 되돌린다. 새로 생긴 날은 지우고 겹친 날은 앞 내용으로 저장한다. 가져온 뒤 고친 날은 두고 kept에 날짜를 준다. 되돌릴 것이 없으면 404다.',
  'PUT /api/work/rates': singleDocNote,
  'GET /api/work/classify/{kind}': 'kind는 categories(실적 분류와 옮긴 작업) 또는 defects(결함·개선 유형)다. 다른 값은 404다.',
  'PUT /api/work/classify/{kind}': singleDocNote,
  'GET /api/work/labor/{month}': 'month는 YYYY-MM이다. 저장한 적이 없으면 null이다.',
  'PUT /api/work/labor/{month}': singleDocNote + ' 확정한 달이면 409다.',
  'POST /api/work/labor/{month}/confirm': '저장한 계산표를 확정해 저장을 막는다. 항목이 없으면 400, 문서가 없으면 404, version이 다르면 409. 이미 확정했으면 version과 관계없이 지금 문서를 200으로 준다.',
  'POST /api/work/labor/{month}/unlock': '확정을 풀어 다시 저장할 수 있게 한다. 문서가 없으면 404, version이 다르면 409. 이미 풀려 있으면 version과 관계없이 지금 문서를 200으로 준다.',
  'GET /api/work/handovers': '최신이 먼저다. 목록이 문서 전체를 주며 단건 조회와 수정은 없다. size는 1~100(기본 20)이다.',
  'POST /api/schedules/{id}/split': '원본 반복을 date 전날에서 끝내고 tail을 새 일정으로 만든다. 한 트랜잭션이라 거절되면 아무것도 바뀌지 않는다. 원본은 앞부분의 예외만 남긴다. version이 다르면 409, 반복이 아니거나 date가 첫 회차 뒤의 회차가 아니면 400이다. 같은 Idempotency-Key와 같은 본문으로 다시 보내면 version을 보지 않고 처음 결과를 지금 값으로 준다. 그 뒤에 지운 쪽은 null이다. 같은 키의 다른 본문이나 다른 일정은 409다.',
  'PATCH /api/user/profile': '바꾼 항목만 저장한다. 항목마다 지금 값이 새 값과 같으면 통과, 기준값(base)과 같으면 적용한다. 그 밖의 항목이 하나라도 있으면 409이고 아무것도 바뀌지 않는다. 저장값이 없는 dayStartHour는 0으로 비교한다. 바뀌는 항목만 PUT과 같은 규칙으로 검사하고, 소개 같은 다른 추가 정보는 그대로 둔다. 응답은 GET과 같다.',
  'POST /api/work/handovers': '같은 Idempotency-Key로 다시 보내면 처음 만든 문서를 준다. 같은 키의 다른 본문과 101번째 문서는 409, 같은 키로 만든 문서를 지웠으면 404다. 재전송은 100건에 세지 않는다.',
  'GET /api/user/sessions': '살아 있는 로그인마다 한 줄이다(한 브라우저에 여러 줄이 있을 수 있다). 지금 로그인, 최근에 쓴 순서, 시각을 모르는 것 순이다. client와 platform은 로그인할 때의 User-Agent에서 고른 이름이고 모르면 OTHER다. 접속 주소와 User-Agent 원문은 저장하지도 주지도 않는다.',
  'DELETE /api/user/sessions/{id}': '로그인 하나를 끝낸다. 그 로그인의 access 토큰은 다음 요청부터 401이고 다른 로그인은 그대로다. 갱신으로 바뀐 옛 id도 받는다. 남의 것과 없는 것은 404다.',
  'DELETE /api/user/sessions': '지금 기기를 포함해 이 계정의 모든 로그인을 끝낸다. 앞서 준 access·refresh 토큰이 모두 무효가 되어, 어느 기기든 다음 요청부터 401이고 다시 로그인해야 한다. 이 브라우저에는 새 tb_device 쿠키를 준다. 로그인 제한의 횟수와 시간은 바꾸지 않는다. 화면은 204를 받은 뒤에만 이 기기를 로그아웃한다.',
  'GET /api/admin/sanctions': '커뮤니티 제재 한 쪽(새것부터). ADMIN_OPS만. state는 active(적용 중인 정지와 영구 정지, 기본)·all(경고와 끝난 것까지), userId로 한 계정만 거른다. size는 1~100, 기본 20. 누가 처리했는지는 넣지 않는다.',
  'POST /api/admin/sanctions': '커뮤니티 이용을 경고하거나 제한한다. ADMIN_OPS만, 관리자 역할이 있는 계정은 최고 관리자만. 자기 자신은 400, 없는 계정과 자료를 지운 계정은 404다. 적용 중인 정지나 영구 정지가 있으면 replaceId로 그것을 가리켜야 하고(아니면 409), 영구 정지이거나 더 늦게 끝나는 것으로만 바꾼다(아니면 400). 바꾸면 지금 제재는 끝난다. 경고는 제한 중에도 된다. 대상에게 사유나 끝나는 날을 한 번 알리고 감사 로그 SANCTION_CREATE를 남긴다.',
  'PUT /api/admin/sanctions/{id}/lift': '적용 중인 정지나 영구 정지를 해제한다. ADMIN_OPS만, 관리자 역할이 있는 계정은 최고 관리자만. 경고와 이미 끝난 것은 409다. 대상에게 알리고 감사 로그 SANCTION_LIFT를 남긴다.',
  'GET /api/user/community-restriction': '지금 내 커뮤니티 이용 제한. 없으면 null이다. 경고는 제한이 아니라 넣지 않는다.',
  'GET /api/user/withdrawal': '신청하지 않았으면 두 값이 null이다. closesAt은 신청 30일 뒤다.',
  'POST /api/user/withdrawal': '비밀번호는 로그인처럼 받은 그대로(앞뒤 공백도 자르지 않고) 비교하고, 틀리면 400이고 실패 횟수를 센다. 이미 신청했으면 코드를 보지 않고 처음 시각을 그대로 돌려준다. 남는 최고 관리자가 없으면 409다. 30일이 지나면 로그인과 토큰을 막고 공개 링크를 닫지만 자료는 지우지 않는다.',
  'DELETE /api/user/withdrawal': '유예 기간에만 취소할 수 있다. 신청하지 않은 계정에도 200이다.',
  'POST /api/share/groups/{id}/team-results/{resultId}/copy': '팀 결과물을 내 포트폴리오로 복사한다. 역할·개인 기여는 옮기지 않고, 원본을 고쳐도 복사본은 그대로다. 이미 가져갔으면 409다.',
  'DELETE /api/share/groups/{id}/team-results/{resultId}': '방장만. 승인 기록은 남아 가져간 항목의 공개가 유지된다.',
  'DELETE /api/share/groups/{id}/team-results/{resultId}/approval': '방장만. 가져간 항목이 공개 링크에서 바로 빠진다. 승인이 없어도 204다.',
  'POST /api/work/portfolio-links': '방장이 승인하지 않은 팀 결과물에서 가져온 항목이 있으면 그 제목을 담아 409다(PR-26 ③).',
  'GET /api/admin/users': '회원마다 closed(본인이 탈퇴해 닫힌 계정인지)를 준다. status는 저장된 값 그대로라 닫힌 계정도 ACTIVE일 수 있다. status=ACTIVE로 거른 목록에도 나온다. 관리자 역할이 있는 행에만 twoFactor(인증 앱 등록 여부)가 있다.', 'GET /api/admin/users/{id}': '회원마다 closed(본인이 탈퇴해 닫힌 계정인지)를 준다. status는 저장된 값 그대로라 닫힌 계정도 ACTIVE일 수 있다. 관리자 역할이 있으면 twoFactor(인증 앱 등록 여부)가 있다.',
  'POST /api/auth/login': '성공 응답은 세 모양이고 null인 칸은 보내지 않는다. 토큰을 받는 답은 userId·email·nickname·role·accessToken·refreshToken과 tb_device 쿠키다. 2단계 인증을 켠 서버의 관리자와, 서버 설정에 상관없이 인증 앱을 등록한 일반 사용자는 비밀번호가 맞아도 토큰과 쿠키가 없고 twoFactor(code는 등록한 계정, setup은 등록 전 관리자)와 challenge(10분 확인표)만 받는다. 이어서 /api/auth/2fa/* 를 부른다. 관리자가 발급한 임시 비밀번호가 맞으면 twoFactor가 newPassword이고 challenge(10분 확인표)만 받아 /api/auth/password-reset/temporary를 부른다. 임시 비밀번호는 로그인 시도 제한이 잠긴 동안에도 받고 그 제한을 푼다. 확인표는 access·refresh 토큰이 아니며 다른 API를 열지 못한다. 같은 접속 주소에서 10분에 50번 실패하면 429이고, 성공한 로그인과 서버 오류는 세지 않는다.',
  'POST /api/auth/refresh': '토큰에 실린 2단계 확인 시각은 그대로 옮긴다(시간이 늘지 않는다). 2단계 인증을 켠 서버에서 관리자 계정의 refresh 토큰에 확인 시각이 없으면 401이고 토큰은 소비되지 않는다. 이미 교체된 토큰은 교체 뒤 120초 안에 한 번만 같은 후속 토큰을 다시 받는다. 120초가 지나 다시 오면 401이고 그 로그인에서 나온 토큰을 모두 폐기한다.',
  'POST /api/auth/2fa/setup': '등록 전 관리자가 확인표로 인증 앱의 키(Base32)와 otpauth 주소를 받는다. 이미 등록했으면 409다. 확인표가 끝났거나 틀리거나 일반 사용자의 것이면 401이다.',
  'POST /api/auth/2fa/confirm': '첫 등록을 마치고 로그인한다. 복구 코드 10개는 이 응답에서만 보인다. tb_device 쿠키를 준다. 코드가 틀리면 400(횟수를 셈), 5번 틀리면 15분 403, 이미 등록했거나 시작한 등록이 없으면 409, 일반 사용자의 확인표면 401이다.',
  'POST /api/auth/2fa/verify': '등록한 일반 사용자도 쓴다. 코드나 복구 코드로 로그인을 마친다. tb_device 쿠키를 준다. 틀리면 400(횟수를 셈. 401이 아니다), 이미 쓴 앱 코드도 400(세지 않음), 5번 틀리면 15분 403(그동안에도 맞는 복구 코드는 통하고 제한을 푼다), 등록 전이면 409, 저장한 비밀 값을 풀 수 없거나 서버에 키가 없으면 앱 코드만 503이다(복구 코드는 통한다). 2단계 인증을 끈 서버에서도 등록한 일반 사용자는 확인하고, 관리자의 확인표는 401이다. failedBefore는 지난 확인 뒤에 틀린 횟수다.',
  'GET /api/user/2fa': 'enrolled는 인증 앱을 등록했는지, required는 로그인·비밀번호 변경·탈퇴 신청에 코드가 필요한지, available은 서버가 새 앱을 등록할 수 있는지다. managedByAdmin이면 이 경로로 바꿀 수 없다. locked는 로그인한 뒤의 코드 확인 제한이다.',
  'GET /api/user/password-reset-code': '재설정 코드를 받아 두었는지(issued)와 마지막으로 받거나 지운 때(changedAt, UTC)다. 받은 적이 없으면 changedAt은 null이다. 코드 값은 주지 않는다.',
  'POST /api/user/password-reset-code': '비밀번호를 잊었을 때 쓸 재설정 코드를 새로 만든다(앞의 코드는 무효). 원문은 이 응답에만 있고 Cache-Control은 no-store다. 계정마다 하나이고 기한이 없으며, 재설정에 쓰거나 비밀번호를 바꾸면 지워진다. 비밀번호가 틀리면 400이고 5번이면 15분 403이다. 관리자 계정은 409다. 로그인은 그대로 둔다.',
  'POST /api/auth/password-reset': '로그인하지 않은 사람이 재설정 코드로 새 비밀번호를 정한다. 성공하면 204이고 모든 로그인이 끊기며 코드는 지워진다. 로그인 시도 제한도 풀린다. 토큰과 쿠키는 주지 않으므로 이어서 로그인한다. 계정이 없거나 코드가 다르거나 쓸 수 없는 계정이면 모두 같은 400이다. 재설정 코드까지 맞은 2단계 인증 계정만 코드가 없을 때 428, 틀리면 400(횟수는 로그인의 코드 단계와 함께 셈), 5번 틀리면 15분 403이다(그동안에도 맞는 복구 코드는 통한다). 거절하면 재설정 코드는 남는다.',
  'POST /api/auth/password-reset/temporary': '임시 비밀번호로 로그인해 받은 확인표(twoFactor가 newPassword인 답의 challenge, 10분)로 새 비밀번호를 정한다. 성공하면 204이고 임시 비밀번호와 재설정 코드가 지워지며 로그인 시도 제한도 풀린다. 토큰과 쿠키는 주지 않으므로 이어서 로그인한다. 확인표나 임시 비밀번호가 통하지 않으면 401이라 비밀번호부터 다시 한다. 임시 비밀번호와 같은 값은 400이다. 확인표까지 맞은 2단계 인증 계정만 코드가 없을 때 428, 틀리면 400(횟수는 로그인의 코드 단계와 함께 셈), 5번 틀리면 15분 403이다(그동안에도 맞는 복구 코드는 통한다). 거절하면 임시 비밀번호는 남는다.',
  'POST /api/user/2fa/setup': '켜기나 앱 바꾸기의 시작. 새 앱의 코드를 확인할 때까지 예전 앱이 통하고, 다시 부르면 앞의 키는 통하지 않는다. 비밀번호나 코드가 틀리면 400이고 각각 따로 세어 5번 틀리면 15분 403이다. 코드가 잠긴 동안에도 맞는 복구 코드는 통한다. 관리자 계정은 409, 서버에 키가 없으면 503이다.',
  'POST /api/user/2fa/confirm': '켜기나 앱 바꾸기의 끝. 이 계정의 모든 로그인을 끊고 이 응답의 토큰 한 쌍과 tb_device 쿠키, 새 복구 코드 10개를 준다(예전 복구 코드는 무효). 코드가 틀리면 400, 5번이면 15분 403, 시작한 등록이 없거나 관리자 계정이면 409, 서버에 키가 없으면 503이다. 같은 요청을 다시 보내면 앞의 토큰이 끝나 401이다.',
  'POST /api/user/2fa/recovery-codes': '복구 코드 10개를 새로 만든다(예전 것은 모두 무효). 현재 비밀번호와 앱 코드가 필요하고 복구 코드는 받지 않는다. 등록 전이거나 관리자 계정이면 409, 앱 코드를 확인할 수 없는 서버면 503이다. 토큰과 쿠키는 주지 않는다.',
  'POST /api/user/2fa/disable': '인증 앱과 복구 코드를 지우고 이 계정의 모든 로그인을 끊은 뒤 이 응답의 토큰 한 쌍과 tb_device 쿠키를 준다. 현재 비밀번호와 앱 코드(또는 복구 코드)가 필요하다. 등록 전이거나 관리자 계정이면 409, 서버에 키가 없으면 앱 코드만 503이다(복구 코드는 통한다).',
  'GET /api/admin/2fa': '확인한 지 오래돼도 부른다(428 없음). locked는 관리자 화면의 코드 확인 제한이다(로그인의 코드 단계 제한은 넣지 않는다). 끈 서버는 enabled=false, locked=false, recoveryLeft=0이다.',
  'POST /api/admin/2fa/verify': '코드를 다시 확인한다. 같은 로그인의 앞 토큰을 끝내고 새 확인 시각의 한 쌍을 준다(교체된 토큰에 120초 유예는 없다). 틀리면 400, 5번 틀리면 15분 403이다(그동안에도 맞는 복구 코드는 통하고 제한을 푼다). 횟수는 로그인의 코드 단계와 따로 세고 POST /api/admin/2fa/confirm과 함께 센다.',
  'POST /api/admin/2fa/setup': '인증 앱 바꾸기의 시작. 10분 안에 코드를 확인했고 현재 비밀번호가 맞아야 한다. 비밀번호가 틀리면 400, 5번이면 15분 403이며 비밀번호 변경·탈퇴 신청·복구 코드 재발급·계정 만들기·역할 바꾸기·계정 삭제·관리자 계정 복구·2단계 인증 초기화·임시 비밀번호 발급과 횟수를 함께 센다. 새 앱의 코드를 확인할 때까지 예전 앱이 통한다.',
  'POST /api/admin/2fa/confirm': '인증 앱 바꾸기의 끝. 이 계정의 모든 로그인을 끊고 이 응답의 토큰 한 쌍과 tb_device 쿠키, 새 복구 코드 10개를 준다(예전 복구 코드는 무효). 코드가 틀리면 400, 시작한 등록이 없으면 409다.',
  'POST /api/admin/2fa/recovery-codes': '복구 코드 10개를 새로 만든다(예전 것은 모두 무효). 10분 안에 코드를 확인했고 현재 비밀번호가 맞아야 한다(DEC-187). 비밀번호가 틀리면 400, 5번이면 15분 403이며 횟수는 앱 바꾸기와 같다. 등록 전이면 409다. 토큰과 쿠키는 주지 않는다.',
  'POST /api/admin/users/{id}/2fa-reset': '최고 관리자가 다른 관리자나 인증 앱을 등록한 일반 사용자의 인증 앱과 복구 코드를 지우고 모든 로그인을 끊는다. 로그인 단계와 로그인한 뒤의 코드 제한도 모두 푼다. 자기 계정과 등록하지 않은 일반 사용자, 임시 비밀번호를 발급한 지 72시간이 지나지 않은 계정은 409다. 초기화한 뒤 72시간 동안은 임시 비밀번호를 발급할 수 없다. 2단계 인증을 끈 서버에서도 되고, 켠 서버면 확인은 10분 안의 것이어야 한다. 초기화한 일반 사용자는 비밀번호만으로 로그인한다. currentPassword(요청하는 관리자의 현재 비밀번호)가 필수다(DEC-195). 받은 그대로 비교하고, 틀리면 400이며 아무것도 바뀌지 않는다. 확인 실패는 다른 비밀번호 확인과 함께 세어 5번이면 15분 403(잠김)이다.',
  'GET /api/admin/users/{id}/recovery-check': '비밀번호를 잃은 사람이 본인인지 견줄 자료다. 최고 관리자만 보고, 볼 때마다 감사 로그(RECOVERY_CHECK)에 남는다. 마지막 로그인(lastLoginAt)과 로그인 목록(sessions, 끝난 로그인도 정리 전까지 있음, 최근에 쓴 순서)이며 접속 주소는 없다. 2단계 인증을 초기화한 지 72시간이 지나지 않았으면 blockedUntil에 발급할 수 있는 시각이 있고, 아니면 null이다. 자기 계정, 관리자, 삭제했거나 탈퇴로 닫힌 계정은 409다. 정지한 계정은 볼 수 있다. 2단계 인증을 켠 서버면 확인은 8시간 안의 것이어야 한다.',
  'POST /api/admin/users/{id}/temporary-password': '최고 관리자가 한 번 쓰는 임시 비밀번호를 발급한다. 원문은 이 응답에만 있고 Cache-Control은 no-store다. 24시간 동안 쓸 수 있고(expiresAt), 다시 발급하면 앞의 것은 통하지 않는다. 그 계정의 모든 로그인을 끊고 알림함에 알린다. 원래 비밀번호는 그대로 통하고, 원래 비밀번호로 로그인하면 임시 비밀번호가 지워진다. discardPassword가 true면 기존 비밀번호와 재설정 코드를 못 쓰게 한다. 정지한 계정은 unsuspend와 discardPassword를 함께 true로 보내야 하고, 다른 조합은 400이다. 자기 계정, 관리자, 삭제했거나 탈퇴로 닫힌 계정, unsuspend 없는 정지 계정, 2단계 인증을 초기화한 지 72시간이 지나지 않은 계정은 409다. 2단계 인증을 켠 서버면 확인은 10분 안의 것이어야 한다. currentPassword는 요청하는 관리자의 현재 비밀번호다. 틀리면 400이고 다른 비밀번호 확인과 함께 세어 5번이면 15분 403(잠김)이다.',
  'GET /api/chat/events': '열린 채팅 창이 사용자당 5개를 넘으면 429다. 한도에 닿으면 서버가 먼저 이미 닫힌 창을 정리하고 다시 센다. 정지되거나 탈퇴로 닫힌 계정의 연결은 다음 신호나 하트비트에서 끊는다. Accept가 text/event-stream이어도 오류 본문은 JSON이다. 화면은 429에 토큰을 갱신하지 않고 간격을 두고 다시 연결한다. 토큰이 없거나 만료되면 401이다.',
  'PUT /api/work/resume': singleDocNote,
  'PUT /api/work/cover-letter': singleDocNote,
  'GET /api/planner/reviews': '내 플래너 회고를 최근에 만든 순서로 준다. id는 날짜다. 검색·내 글처럼 지난 회고를 모아 보일 때 쓴다.',
  'POST /api/settings/{section}': 'automation 구역의 value는 객체이고 routineStreakAlert·overdueTaskAlert·eventReviewAlert·memoTodoAlert(true·false)와 routineStreakDays(1~14 정수)만 받는다. 모두 생략할 수 있고 다른 키나 형식은 400이다(DEC-262). 두 번째 저장부터 version이 필요하고 다르면 409다.',
  'POST /api/notifications/due-refresh': '마감·루틴 알림, 선배 인증 만료 알림, 켜 둔 자동화 규칙의 알림(kind 자동화, id 머리말 auto:)을 만들고 새로 만든 수를 created로 준다. 마감·루틴과 자동화는 같은 사용자에게 각각 5분에 한 번만 계산한다. 자동화는 규칙마다 최근 5개까지만 본다(DEC-262).',
  'DELETE /api/notifications/{id}': '사용자가 지운 마감(due:)·루틴(routine:) 알림은 그 알림이 유효한 동안(루틴은 그날, 지원 마감은 최대 8일 안) 다시 만들지 않는다(DEC-79). 지운 자동화(auto:) 알림은 같은 ID로 다시 만들지 않는다(DEC-263).',
}
// 선배 인증 신청은 파일과 글 칸이 모두 multipart 본문이라 쿼리 매개변수로 적지 않는다
const mentorApply = object({
  files: { type: 'array', items: { type: 'string', format: 'binary' }, minItems: 1, maxItems: 3, description: 'PDF·PNG·JPEG·WebP 1~3개. 한 개 1바이트~5 MiB, 합계 10 MiB. 확장자와 파일 내용의 형식이 모두 맞아야 한다.' },
  company: { ...string(80), minLength: 1, description: '앞뒤 공백은 잘라 낸다. 제어·서식 문자(폭 없는 문자, 글자 방향 문자)나 줄 구분 문자가 있거나 보이는 글자가 없으면(공백·채움 문자·결합 표시뿐) 400.' }, jobGroup: mentorJobGroup, yearsBand: choice('1~3년', '4~6년', '7~9년', '10년+'),
  consent: { type: 'boolean', const: true, description: '증빙 파일 수집·이용 동의.' }
}, ['files', 'company', 'jobGroup', 'yearsBand', 'consent'])
const ticketForm = object({
  ticket: ref('TICKETCreate'),
  files: { type: 'array', items: { type: 'string', format: 'binary' }, minItems: 1, maxItems: 3, description: 'PNG·JPEG 1~3장. 한 장 1바이트~3 MiB. category가 BUG일 때만 받는다.' }
}, ['ticket', 'files'])
// 커뮤니티 이용이 제한된 계정은 403이다. 문구에 끝나는 날이 들어 있다
const restrictedRoutes = new Set(['POST /api/communities', 'PUT /api/communities/{id}', 'POST /api/communities/{id}/join', 'POST /api/communities/{id}/members', 'POST /api/communities/{id}/posts',
  'PUT /api/communities/{id}/posts/{postId}', 'POST /api/communities/{id}/posts/{postId}/comments', 'POST /api/communities/{id}/challenges', 'PUT /api/communities/{id}/challenges/{challengeId}/checkins/{date}',
  'POST /api/mentor/posts', 'PUT /api/mentor/posts/{id}', 'POST /api/mentor/posts/{id}/replies', 'PUT /api/mentor/replies/{id}', 'PUT /api/mentor/profile', 'POST /api/chat/rooms/{id}/messages'])
for (const key of restrictedRoutes) if (!operations.some(operation => operation.method + ' ' + operation.route === key)) throw Error('Unknown restricted route: ' + key)
const paths = {}, contract = []
const envelope = data => object({ success: { const: true }, data, message: { type: ['string', 'null'] } }, ['success', 'data', 'message'])
for (const operation of operations) {
  const key = operation.method + ' ' + operation.route
  const publicRoute = operation.public || operation.route.startsWith('/api/public/portfolios/')
  // 비밀번호를 받는 공개 POST(unlock·첨부 내려받기)는 틀리면 401, 틀린 횟수가 10번이면 403이다
  const passwordRoute = operation.method === 'POST' && operation.route.startsWith('/api/public/portfolios/')
  const external = operation.controller === 'IntegrationController'
  // 2단계 인증: 로그인 단계 셋은 토큰이 없어도 확인표의 401·403이 있다. 끈 서버는 상태 조회 말고 503이다
  const challengeRoute = operation.route.startsWith('/api/auth/2fa/')
  // refresh는 공개지만 끝난 토큰은 401, 정지 계정은 403이다
  const refreshRoute = key === 'POST /api/auth/refresh'
  const twoFactorRoute = challengeRoute || operation.route.startsWith('/api/user/2fa/') || operation.route.startsWith('/api/admin/2fa/')
  // 초기화는 스위치와 키를 보지 않아 503이 없다
  const resetRoute = operation.route === '/api/admin/users/{id}/2fa-reset'
  // 2단계 인증을 쓰는 계정만 코드를 본다
  const codeRoute = ['PUT /api/user/password', 'POST /api/user/withdrawal', 'POST /api/user/password-reset-code', 'POST /api/auth/password-reset', 'POST /api/auth/password-reset/temporary'].includes(key)
  // 로그인하지 않은 사람의 비밀번호 재설정. 2단계 인증 계정만 403·428·503이 있다
  const temporaryReset = key === 'POST /api/auth/password-reset/temporary'
  const passwordReset = key === 'POST /api/auth/password-reset' || temporaryReset
  const loginRoute = key === 'POST /api/auth/login'
  // 확인 시각이 오래되면 428이다. SecurityConfig가 역할만 보는 두 요청은 뺀다
  const checkedRoute = operation.route.startsWith('/api/admin/') && !['GET /api/admin/2fa', 'POST /api/admin/2fa/verify'].includes(key)
  const parameters = operation.parameters.filter(parameter => !['body', 'multipart'].includes(parameter.location)).map(parameter => ({ name: parameter.name, in: parameter.location, required: parameter.required, schema: { ...javaType(parameter.type), ...(parameter.default == null ? {} : { default: parameter.type === 'int' ? Number(parameter.default) : parameter.default }) } }))
  if (operation.controller === 'PlannerController') for (const parameter of parameters) if (parameter.name === 'version') parameter.schema.minimum = 1
  const mentorForm = key === 'POST /api/mentor/applications'
  if (mentorForm) parameters.length = 0
  let request = mentorForm ? mentorApply : custom[key]
  const resource = Object.entries(resources).find(([base]) => operation.route === base || operation.route === base + '/{id}')?.[1]
  if (!request && resource && ['POST', 'PUT'].includes(operation.method)) request = ref(resource + (operation.method === 'PUT' ? 'Update' : 'Create'))
  const body = operation.parameters.find(parameter => parameter.location === 'body')
  if (body && !request) {
    if (body.type.startsWith('Map')) throw Error('Map request lacks a contract: ' + key)
    request = javaType(body.type)
  }
  const multipart = operation.parameters.some(parameter => parameter.location === 'multipart')
  const requestBody = request ? { required: key !== 'POST /api/public/portfolios/{token}/attachments/{id}', content: { [mentorForm ? 'multipart/form-data' : 'application/json']: { schema: request } } } : multipart ? { required: true, content: { 'multipart/form-data': { schema: object({ file: { type: 'string', format: 'binary', description: operation.controller === 'BackupController' ? 'schemaVersion=1인 백업 JSON. 최대 8 MiB. 미리보기와 같은 파일로만 복원.' : operation.controller === 'PortfolioAttachmentController' ? 'PDF·PNG·JPEG·WebP만, 1바이트~5 MiB. 항목(itemId)마다 5개, 계정 합계 50 MiB. 확장자(pdf·png·jpg·jpeg·webp)와 파일 내용의 형식(매직 넘버)이 다르면 400이고 클라이언트가 보낸 Content-Type은 보지 않는다. 이름은 200자 이하이며 경로 구분자·제어 문자는 _로 바꾸고 빈 이름·점만 있는 이름은 400. 내 포트폴리오 항목이 아니면 404, 개수·합계를 넘으면 409. 올린 파일은 기본으로 공개 링크에 포함하지 않는다. itemId는 쿼리나 폼 필드로 보낸다.' : '첨부 최대 10 MiB. STT는 제공자 미설정.' } }, ['file']) } } } : undefined
  const ticketRoute = key === 'POST /api/support/tickets'
  if (ticketRoute) requestBody.content['multipart/form-data'] = { schema: ticketForm }
  let data = operation.responseType === 'void' ? {} : javaType(operation.responseType)
  if (resource && operation.responseType === '?') data = operation.method === 'GET' && operation.route === Object.keys(resources).find(base => resources[base] === resource) ? object({ items: array(ref(resource + 'Response')), page: integer(0), size: integer(1, 100), total: integer(0) }, ['items', 'page', 'size', 'total']) : ref(resource + 'Response')
  data = responseOverrides[key] ?? data
  if (operation.controller === 'SettingsController' && operation.method !== 'DELETE') data = flexible({ ...schemas.SETTINGResponse.properties, version: integer(0) })
  const binary = ['GET /api/attachments/{id}/download', 'GET /api/work/portfolio-attachments/{id}/download', 'GET /api/public/portfolios/{token}/attachments/{id}', 'POST /api/public/portfolios/{token}/attachments/{id}', 'GET /api/admin/mentor/applications/{id}/evidence/{fileId}', 'GET /api/admin/tickets/screenshots/{fileId}'].includes(key)
  const sse = operation.responseType === 'SseEmitter'
  const unavailable = external && operation.method !== 'GET'
  const responses = {}
  if (!unavailable) responses[operation.status] = operation.status === 204 ? { description: '본문 없음.' } : { description: external ? '미연결 상태. 연동 성공이 아님.' : successNotes[key] ?? '성공. 세부 정책은 README와 기능 규약을 따른다.', content: { [binary ? 'application/octet-stream' : sse ? 'text/event-stream' : 'application/json']: { schema: binary || sse ? { type: 'string', ...(binary ? { format: 'binary' } : {}) } : envelope(data) } } }
  const dailyRoute = key === 'POST /api/mentor/posts'
  const focusRoute = operation.controller === 'FocusRoomController'
  const reportRoute = key === 'POST /api/mentor/reports' || operation.method === 'POST' && operation.route.endsWith('/report')
  const descriptions = { 400: '입력 검증 오류.', 401: '인증 필요 또는 폐기된 토큰.', 403: '역할·회원 권한 부족.', 404: '없음·타인 리소스·만료.', 409: '버전·현재 상태 충돌.', 428: '2단계 코드를 확인한 지 오래됨. POST /api/admin/2fa/verify로 다시 확인한다.', 413: '파일이나 요청 전체가 서버 상한(11 MiB)을 넘음. 앞단 프록시가 답하면 본문이 JSON이 아닐 수 있어 상태 코드로 판단한다.', 429: focusRoute ? '계정당 분당 한도 초과(읽기 60, PUT 30, DELETE 30).' : ticketRoute ? '스크린샷 24시간 10장 또는 10분 20번 한도 초과, 또는 같은 계정의 앞 요청을 처리하는 중.' : dailyRoute ? '하루 질문 한도 초과.' : reportRoute ? '최근 24시간 신고 20건(커뮤니티 글·댓글, 이용자, 채팅, 선배를 합침) 초과.' + (operation.route.startsWith('/api/chat/') ? ' 채팅은 1분 10번 제한도 있다.' : '') : '열린 채팅 창 한도 초과.', 503: ticketRoute ? '그림을 처리하는 요청이 몰림. 잠시 뒤 다시 보낸다.' : '외부 제공자 및 어댑터 미설정.',
    ...(restrictedRoutes.has(key) ? { 403: '역할·회원 권한 부족, 또는 커뮤니티 이용 제한(문구에 끝나는 날).' } : {}),
    ...(key === 'PUT /api/focus/rooms/{roomId}' ? { 403: '사용할 수 없는 계정, 또는 커뮤니티 이용 제한 중 커뮤니티 방 참여(문구에 끝나는 날). 그 방의 참여도 끝난다.' } : {}),
    ...(challengeRoute ? { 401: '확인표가 끝났거나 무효(10분, 비밀번호·역할 변경 등). 비밀번호부터 다시 로그인한다.' } : {}),
    ...(temporaryReset ? { 401: '확인표나 임시 비밀번호가 끝났거나 무효. 비밀번호부터 다시 로그인한다.' } : {}),
    ...(loginRoute ? { 429: '같은 접속 주소의 로그인 실패가 10분 50번을 넘음.' } : {}),
    ...(passwordReset ? { 403: '2단계 코드를 여러 번 틀려 잠김.', 428: '2단계 인증을 쓰는 계정인데 코드가 없음. code나 recoveryCode를 함께 보낸다.', 429: '같은 접속 주소의 요청이 10분 20번을 넘음.' } : {}),
    ...(codeRoute ? { 503: '앱 코드를 확인할 수 없는 서버(키 없음, 저장한 비밀 값을 풀 수 없음). 복구 코드는 통한다.' } : {}),
    ...(key === 'POST /api/admin/users/{id}/temporary-password' ? { 403: '역할 부족 또는 비밀번호를 여러 번 틀려 잠김.' } : {}),
    ...(twoFactorRoute || resetRoute ? { 403: '역할 부족, 정지 계정, 또는 코드·비밀번호를 여러 번 틀려 잠김.', 503: ['POST /api/user/2fa/setup', 'POST /api/user/2fa/confirm'].includes(key) ? '새 앱을 등록할 수 없는 서버(키 없음).' : key === 'POST /api/auth/2fa/verify' || operation.route.startsWith('/api/user/2fa/') ? '앱 코드를 확인할 수 없는 서버(키 없음, 저장한 비밀 값을 풀 수 없음). 복구 코드는 통한다.' : '2단계 인증을 끈 서버. 코드 확인은 저장한 비밀 값을 풀 수 없을 때도 같다.' } : {}) }
  for (const status of ['400', ...(publicRoute && !passwordRoute && !challengeRoute && !refreshRoute ? (passwordReset ? [...(temporaryReset ? ['401'] : []), '403'] : []) : ['401', '403']), '404', '409', ...(checkedRoute || passwordReset ? ['428'] : []), ...(external || operation.controller === 'SettingsController' || twoFactorRoute || codeRoute || ticketRoute || focusRoute ? ['503'] : []), ...(ticketRoute ? ['413'] : []), ...(sse || dailyRoute || reportRoute || ticketRoute || focusRoute || (passwordReset && !temporaryReset) || loginRoute ? ['429'] : [])]) responses[status] = { description: descriptions[status], content: { 'application/json': { schema: ref('Error') } } }
  const specification = { operationId: operation.controller + '_' + operation.method.toLowerCase() + '_' + operation.route.replace(/[^A-Za-z0-9]/g, '_'), tags: [operation.controller], summary: key, ...(operationNotes[key] ? { description: operationNotes[key] } : {}), security: publicRoute ? [] : [{ bearerAuth: [] }], parameters, ...(requestBody ? { requestBody } : {}), responses, 'x-implementation-status': operation.implementationStatus, 'x-source': operation.controller + '.java', 'x-admin-required': operation.route.startsWith('/api/admin/'), 'x-test-evidence': 'verification.md' }
  ;(paths[operation.route] ??= {})[operation.method.toLowerCase()] = specification
  contract.push({ ...operation, ...(mentorForm ? { parameters: [] } : {}), public: publicRoute, requestSchema: request, responseSchema: data, externalBoundary: external })
}
const openapi = { openapi: '3.1.0', info: { title: 'Timeflow 프런트엔드 기능 API', version: '2026-10-10', description: '실제 /api 컨트롤러 기준. 서비스 연결은 모든 경로의 실 DB 검증을 뜻하지 않는다. 외부 제공자 실행은 503. 설정 wildcard는 허용된 섹션만 사용한다.' }, servers: [{ url: 'http://localhost:8080' }], paths, components: { securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } }, schemas } }
const rows = contract.map(operation => `| ${operation.method} | \`${operation.route}\` | ${operation.public ? '공개' : operation.route.startsWith('/api/admin/') ? 'JWT + ADMIN' : 'JWT'} | ${operation.externalBoundary ? '외부 연동 경계' : '실제 처리 소스 있음'} | ${operation.controller} |`).join('\n')
const catalog = `# API 목록\n\n기준 2026-10-10. 총 ${contract.length}개 매핑이며 wildcard 경로는 허용된 값을 선택한다. 채팅은 CHAT_ENABLED=true 조건부 등록이다. 구현·검증 범위는 [검증 기록](verification.md)을 확인한다.\n\n| 메서드 | 경로 | 인증 | 처리 | 소스 |\n|---|---|---|---|---|\n${rows}\n`
function resolve(schema) { return schema?.$ref ? schemas[schema.$ref.split('/').at(-1)] : schema }
function typeLabel(schema) { if (schema?.anyOf) return schema.anyOf.map(typeLabel).join(' 또는 '); return schema?.$ref?.split('/').at(-1) ?? schema?.type ?? (schema?.oneOf ? 'object 또는 array' : 'JSON') }
let specification = '# API 상세 명세\n\n공통 응답·동시성·시간·기능별 동작은 [기능 규약](README.md)을 따른다. 아래 요청 필드는 실제 컨트롤러·FeatureInput·Java DTO에서 생성하며 조건부 검증은 각 schema 설명과 규약을 함께 적용한다. 예전 /api/v1 목표 계약과 혼용하지 않는다.\n'
for (const operation of contract) {
  const schema = resolve(operation.requestSchema)
  specification += `\n## ${operation.method} ${operation.route}\n\n인증은 ${operation.public ? '공개' : operation.route.startsWith('/api/admin/') ? 'JWT + ADMIN' : 'JWT'}이며 소스는 ${operation.controller}.java다. ${operation.externalBoundary ? '제공자 연동 경계. 실행 요청은 503이며 조회는 미연결 상태를 반환한다.' : `성공 HTTP는 ${operation.status}다.`}\n`
  if (operation.parameters.filter(parameter => !['body', 'multipart'].includes(parameter.location)).length) specification += '\n| 위치 | 이름 | 타입 | 필수 | 기본값 |\n|---|---|---|---|---|\n' + operation.parameters.filter(parameter => !['body', 'multipart'].includes(parameter.location)).map(parameter => `| ${parameter.location} | ${parameter.name} | ${parameter.type} | ${parameter.required ? '예' : '아니오'} | ${parameter.default ?? '없음'} |`).join('\n') + '\n'
  if (schema?.properties) specification += '\n| 본문 필드 | 타입 | 필수 | 제약 |\n|---|---|---|---|\n' + Object.entries(schema.properties).map(([field, definition]) => `| ${field} | ${typeLabel(definition)} | ${schema.required?.includes(field) ? '예' : '아니오'} | ${[definition.format, definition.enum?.join('/'), definition.minimum != null ? '최소 ' + definition.minimum : '', definition.maximum != null ? '최대 ' + definition.maximum : '', definition.maxLength ? '길이 ≤ ' + definition.maxLength : '', definition.description].filter(Boolean).join(' · ') || '기능 규약 참조'} |`).join('\n') + '\n'
  if (schema?.description) specification += '\n' + schema.description + '\n'
  const note = operationNotes[operation.method + ' ' + operation.route]
  if (note) specification += '\n' + note + '\n'
  if (operation.controller === 'MentorController' && operation.method === 'POST') specification += '\n모든 칸을 multipart/form-data로 전달한다(files는 파일마다 반복). boundary는 HTTP 클라이언트가 지정한다.\n'
  else if (operation.parameters.some(parameter => parameter.location === 'multipart')) specification += '\nfile을 multipart/form-data로 전달한다. boundary는 HTTP 클라이언트가 지정한다.\n'
  specification += '\n응답 schema는 OpenAPI의 해당 operation을 확인한다. 오류는 HTTP 상태와 `{success:false,data:null,message}`로 구분한다. 내부 ErrorCode 이름은 JSON에 포함되지 않는다.\n'
}
const missing = new Set()
function validateReferences(value) { if (value && typeof value === 'object') { if (value.$ref && !schemas[value.$ref.split('/').at(-1)]) missing.add(value.$ref); Object.values(value).forEach(validateReferences) } }
validateReferences(openapi)
if (missing.size) throw Error('Unresolved OpenAPI schemas: ' + [...missing].join(', '))
const outputs = { 'catalog.md': catalog, 'specification.md': specification, 'openapi.json': JSON.stringify(openapi, null, 2) + '\n', 'operations.json': JSON.stringify(contract, null, 2) + '\n' }
for (const [name, value] of Object.entries(outputs)) {
  const target = path.join(root, destination, name)
  if (process.argv.includes('--check')) { if (readFileSync(target, 'utf8') !== value) throw Error('Contract differs from source: ' + name) }
  else writeFileSync(target, value, 'utf8')
}
console.log(`${process.argv.includes('--check') ? 'Verified' : 'Generated'} ${contract.length} operations and ${Object.keys(schemas).length} schemas`)
