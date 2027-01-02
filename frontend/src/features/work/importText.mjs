// 업무일지 텍스트 가져오기의 디코드·해석·비교·합치기·요청 만들기(가져오기 설계 6·7·9절). 화면과 계정을 모르는 순수 함수다.
import { cents, norm, summarize, workedItems } from './workSummary.mjs'
import { isSecretLine } from './secrets.mjs'
import { uuid } from '../../utils/uuid.mjs'

const MAX_BYTES = 2 * 1024 * 1024, MAX_CHARS = 1_000_000, MAX_LINES = 20_000, MAX_DAYS = 800
/** 서버(FeatureInput·WorkLogService·nginx) 상한과 같다. */
const MAX_ITEMS = 50, MAX_DETAILS = 50, MAX_LINE = 500, MAX_TEXT = 200, MAX_DAY_BYTES = 131072, MAX_BODY_BYTES = 11 * 1024 * 1024, RANGE_DAYS = 400
const TOO_BIG = '2MiB, 2만 줄까지 읽어요. 나눠서 가져와 주세요.', TOO_MANY_DAYS = '한 번에 800일까지예요.', NOT_TEXT = '텍스트 파일이 아니에요.'

const HEAD_REPORT = /^ ?\[\s*업무\s*보고\s+(?:(\d{4})\.\s*)?(\d{1,2})\.\s*(\d{1,2})\.?\s*(?:\(\s*([일월화수목금토])(?:요일)?\s*\))?\s*\]/
const HEAD_DATE = /^(\d{4})\s*[.\-/]\s*(\d{1,2})\s*[.\-/]\s*(\d{1,2})(?!\d)\.?\s*(?:\(\s*([일월화수목금토])(?:요일)?\s*\)|([일월화수목금토])요일)?\s*(.*)$/
const WEEKLY = /^\s*\d{1,2}월\s*\d\s*주차/
const EFFORT_LINE = /^ ?공수\s*[:：]\s*(.*)$/, LEAVE_LINE = /^ ?연차\s*[:：]\s*(.*)$/
const SECTION = /^ ?<[^<>]*예정\s*>$/, NEXT_WEEK = /^ ?<\s*차주/
const PROJECT = /^ ?\[(.+)\]$/, SUB = /^ ?\((.+)\)$/
const ITEM = /^ ?(?:[-*•]|\d+[.)])\s+(\S.*)$/
// '.env'처럼 영문·숫자가 바로 붙은 점은 글머리가 아니라 내용이다
const DETAIL_MARK = /^(?:[·ㆍ└]|\.(?![A-Za-z0-9]))\s*/
const PLANNED = /(?:\s+예정|\s*\(\s*예정\s*\))$/, DOING = /(?:\s+진행\s?중|\s*\(\s*진행\s?중\s*\))$/
const LEAVE_WORD = /연차|반차|휴가|휴일/
const LEAVE_NAME = /^(?:연차|반차|휴가|(?:대체\s?)?휴일)$/

const spaced = (value) => String(value ?? '').normalize('NFC').trim().replace(/\s+/g, ' ')
/** 프로젝트 이름과 항목 제목을 견줄 때 쓴다. 공백을 정리하고 대소문자를 보지 않는다. */
export const nameKey = (value) => spaced(value).toLowerCase()
const bytes = (value) => new TextEncoder().encode(JSON.stringify(value)).length
const dayNumber = (date) => Date.parse(`${date}T00:00:00Z`) / 86_400_000

/** encoding을 주지 않으면 BOM, UTF-8, CP949 순으로 읽는다. 돌려주는 값은 { text, encoding } 또는 { error }다. */
export function decodeText(input, encoding) {
  if (input.byteLength > MAX_BYTES) return { error: TOO_BIG }
  const data = new Uint8Array(input)
  const bom = data[0] === 0xef && data[1] === 0xbb && data[2] === 0xbf ? 'utf-8' : data[0] === 0xff && data[1] === 0xfe ? 'utf-16le' : data[0] === 0xfe && data[1] === 0xff ? 'utf-16be' : ''
  let used = encoding || bom, text
  if (used) text = new TextDecoder(used).decode(data)
  else {
    try { used = 'utf-8'; text = new TextDecoder(used, { fatal: true }).decode(data) } catch { used = 'euc-kr'; text = new TextDecoder(used).decode(data) }
  }
  return text.includes('\0') ? { error: NOT_TEXT } : { text, encoding: used }
}

function isoDate(year, month, day) {
  const at = new Date(Date.UTC(year, month - 1, day))
  return at.getUTCMonth() === month - 1 && at.getUTCDate() === day ? at.toISOString().slice(0, 10) : ''
}

/** 'A 0.25, B: 0.75'를 이름·공수로 읽는다. leave는 쉬는 낱말이 있었는지, rest는 읽지 못한 조각이 있었는지다. */
function effortList(text) {
  const values = []
  let leave = false, rest = false
  for (const part of text.split(',').map((one) => one.trim()).filter(Boolean)) {
    const found = /^(.+?)(?:\s*[:：]\s*|\s+)(\d+(?:\.\d+)?|\.\d+)$/.exec(part)
    // 쉬는 낱말에 붙은 수는 공수가 아니고, 숫자뿐인 이름은 시각(18:30)이라 읽지 못한 조각으로 둔다
    if (found && LEAVE_NAME.test(found[1].trim())) leave = true
    else if (found && !/^\d+$/.test(found[1].trim())) values.push({ name: found[1].trim(), md: Number(found[2]) })
    else if (LEAVE_WORD.test(part)) leave = true
    else rest = true
  }
  return { values, leave, rest }
}

/** 날짜 머리면 { date, weekday, tail }, 머리 모양이지만 없는 날짜면 date가 빈 글자다. */
function head(text, year) {
  const report = HEAD_REPORT.exec(text)
  if (report) return { date: isoDate(Number(report[1] ?? year), Number(report[2]), Number(report[3])), written: report[1] !== undefined, weekday: report[4], tail: '' }
  const found = HEAD_DATE.exec(text)
  return found && { date: isoDate(Number(found[1]), Number(found[2]), Number(found[3])), written: true, weekday: found[4] ?? found[5], tail: found[6] }
}

/** 한 날짜 머리 아래의 줄들을 day에 담는다. */
function readSection(day, effort, rows, headNames, skipped) {
  let projectName = headNames.length === 1 ? headNames[0] : '', sub = '', subLine = 0, item = null, planned = false
  for (let at = 0; at < rows.length; at++) {
    const { line, text } = rows[at]
    let found
    if ((found = EFFORT_LINE.exec(text))) {
      const { values, rest } = effortList(found[1])
      effort.meta.push(...values)
      if (rest) skipped.push({ line, text })
    } else if ((found = LEAVE_LINE.exec(text))) {
      if (found[1].trim()) day.leave = true
    } else if (SECTION.test(text)) {
      if (NEXT_WEEK.test(text)) { skipped.push(...rows.slice(at)); return }
      planned = true; item = null
    } else if ((found = PROJECT.exec(text))) {
      projectName = found[1].trim(); sub = ''; item = null
    } else if ((found = SUB.exec(text))) {
      sub = found[1].trim(); subLine = line; item = null
    } else if ((found = ITEM.exec(text))) {
      let title = found[1].trim()
      const suffix = PLANNED.test(title) ? PLANNED : DOING.test(title) ? DOING : null
      const status = planned || suffix === PLANNED ? 'planned' : suffix === DOING ? 'doing' : 'done'
      if (suffix) title = title.replace(suffix, '').trim() || title
      item = { line, projectName, sub, subLine, title, details: [], status }
      day.items.push(item)
    } else {
      const indented = text.startsWith('  ')
      let detail = text.trim()
      if (!item || !(indented || /^[.·ㆍ└]/.test(detail))) { skipped.push({ line, text }); continue }
      detail = DETAIL_MARK.test(detail) ? detail.replace(DETAIL_MARK, '') : detail.replace(/^[-*•]\s+/, '')
      if (detail) item.details.push(detail)
    }
  }
}

/**
 * 원문을 날짜별로 읽는다. 프로젝트는 이름 그대로이고 공수는 머리 줄(head)과 '공수 :' 줄(meta)의 적힌 값이다.
 * year는 연도 없는 머리에 쓸 기본 연도다. skipped는 넣지 않은 줄, weekly는 넣지 않은 주간보고 구간이다.
 */
export function parseImport(source, { year, today }) {
  const empty = { days: [], skipped: [], weekly: [] }
  const text = String(source ?? '').replace(/^\uFEFF/, '')
  if (text.length > MAX_CHARS) return { ...empty, error: TOO_BIG }
  if (text.includes('\0')) return { ...empty, error: NOT_TEXT }
  const lines = text.replace(/\r\n?/g, '\n').replace(/\n$/, '').replace(/\t/g, '  ').normalize('NFC').split('\n')
  if (lines.length > MAX_LINES) return { ...empty, error: TOO_BIG }

  const sections = [], skipped = [], weekly = [], days = new Map()
  let current = null, lastYear = year
  lines.forEach((raw, index) => {
    const row = { line: index + 1, text: raw.trimEnd() }
    if (!row.text) return
    const found = head(row.text, lastYear)
    if (found) {
      if (found.date && found.written) lastYear = Number(found.date.slice(0, 4))
      current = { ...found, ...row, rows: [] }
      sections.push(current)
    } else if (current) current.rows.push(row)
    else skipped.push(row)
  })

  let previous = ''
  for (const section of sections) {
    const { date, line, rows } = section
    // 없는 날짜의 머리 아래 줄은 앞 날에 붙이지 않는다
    if (!date) { skipped.push({ line, text: section.text }, ...rows); continue }
    const backwards = !section.written && previous !== '' && date < previous
    previous = date
    if (WEEKLY.test(rows[0]?.text ?? '')) { weekly.push({ line, date, count: rows.length }); continue }
    const day = days.get(date) ?? { date, line, items: [], effort: [], leave: false, duplicate: false, weekdayMismatch: false, backwards: false, future: date > today }
    if (days.has(date)) day.duplicate = true
    days.set(date, day)
    if (backwards) day.backwards = true
    if (section.weekday && section.weekday !== '일월화수목금토'[new Date(`${date}T00:00:00Z`).getUTCDay()]) day.weekdayMismatch = true
    const tail = effortList(section.tail)
    const effort = { head: tail.values, meta: [] }
    if (tail.leave) day.leave = true
    if (tail.rest) skipped.push({ line, text: section.text })
    readSection(day, effort, rows, [...new Set(tail.values.map((value) => value.name))], skipped)
    day.effort.push(effort)
  }
  if (days.size > MAX_DAYS) return { ...empty, error: TOO_MANY_DAYS }
  for (const day of days.values()) day.selected = day.items.length > 0 && !day.future && !day.backwards
  return { days: [...days.values()], skipped: skipped.sort((a, b) => a.line - b.line), weekly }
}

/** 날짜 → 하루 몫. ranges는 읽은 구간마다 { from, to, leaves, holidays }다. */
export function capacities(ranges) {
  return new Map(ranges.flatMap(({ from, to, leaves, holidays }) => summarize({ from, to, today: from, logs: [], leaves, holidays }).days.map((day) => [day.date, day.capacity])))
}

// 예정 항목과 한 일 항목은 제목이 같아도 다른 항목이다
export const itemKey = (item) => JSON.stringify([item.status === 'planned', item.projectId || `?${nameKey(item.projectName)}`, nameKey(item.sub), nameKey(item.title)])
/** 항목 키 → 그 키의 항목들에 있는 세부 줄 */
export function linesByKey(items) {
  const found = new Map()
  for (const item of items) {
    const lines = found.get(itemKey(item)) ?? found.set(itemKey(item), new Set()).get(itemKey(item))
    for (const line of item.details ?? []) lines.add(spaced(line))
  }
  return found
}

/** base의 순서를 지키고, 같은 항목에는 새 세부 줄만, 없는 항목은 뒤에 붙인다. */
function mergeItems(base, incoming) {
  const out = base.map((item) => ({ ...item, details: [...(item.details ?? [])] }))
  const lines = linesByKey(out)
  const byKey = new Map()
  for (const item of out) if (!byKey.has(itemKey(item))) byKey.set(itemKey(item), item)
  for (const item of incoming) {
    const key = itemKey(item)
    let target = byKey.get(key), seen = lines.get(key)
    if (!target) {
      target = { ...item, details: [] }
      out.push(target)
      byKey.set(key, target)
      lines.set(key, (seen = new Set()))
    }
    for (const line of item.details) {
      if (seen.has(spaced(line))) continue
      seen.add(spaced(line))
      target.details.push(line)
    }
  }
  return out
}

const countedProjects = (items) => [...new Set(workedItems({ items }).map((item) => item.projectId).filter(Boolean))]

/** 일반 저장(toLog)이 남기는 모양으로 맞춘다. 공수로 세는 프로젝트·하위 구분의 값만 두고 그 순서를 따른다. */
function settle({ startTime = '', endTime = '', items, shares, features }) {
  shares ||= []; features ||= []
  const counted = countedProjects(items)
  const subsOf = (projectId) => new Set(workedItems({ items }).filter((item) => item.projectId === projectId).map((item) => norm(item.sub)))
  const log = {
    // 서버는 빈 시각 글자를 받지 않는다. 적지 않은 시각은 칸을 두지 않는다
    ...(startTime ? { startTime } : {}), ...(endTime ? { endTime } : {}),
    items: items.map(({ id, projectId, projectName, sub, title, details, status, excluded }) => ({ id, projectId, projectName: projectName ?? '', sub: sub ?? '', title, details: details ?? [], status, excluded: excluded === true })),
    shares: counted.flatMap((projectId) => shares.filter((share) => share.projectId === projectId)),
  }
  const kept = features.filter((row) => counted.includes(row.projectId) && subsOf(row.projectId).size > 1 && subsOf(row.projectId).has(norm(row.sub)))
  return kept.length ? { ...log, features: kept } : log
}

/** 공수로 세는 프로젝트가 하나이고 그 값이 하루 몫과 같으면 자동 계산에 맡긴다. */
function collapse(items, shares, capacity) {
  const counted = countedProjects(items)
  return counted.length === 1 && shares.length === 1 && shares[0].projectId === counted[0] && cents(shares[0].md) === cents(capacity) ? [] : shares
}

/** 하루의 한도. 넘으면 true다. */
function over(date, log) {
  return log.items.length > MAX_ITEMS
    || log.items.some((item) => item.details.length > MAX_DETAILS || item.details.some((line) => line.length > MAX_LINE) || [item.title, item.sub, item.projectName].some((value) => value.length > MAX_TEXT))
    || bytes({ date, ...log }) > MAX_DAY_BYTES
}

/** 비밀번호로 보이는 줄을 거른다. 제목이 걸리면 항목 전체, 하위 구분은 그 칸, 세부는 그 줄이다. found에 걸린 줄을 센다. */
function screen(items, includeSecrets, found) {
  return items.flatMap((item) => {
    if (isSecretLine(item.title)) {
      found.add(`t${item.line}`)
      item.details.forEach((_, index) => found.add(`d${item.line}.${index}`))
      return includeSecrets ? [item] : []
    }
    const sub = isSecretLine(item.sub)
    if (sub) found.add(`s${item.subLine}`)
    const details = item.details.filter((line, index) => {
      if (!isSecretLine(line)) return true
      found.add(`d${item.line}.${index}`)
      return false
    })
    return [includeSecrets ? item : { ...item, sub: sub ? '' : item.sub, details }]
  })
}

/**
 * 해석한 하루를 저장할 일지 모양으로 만든다. projectOf(이름)은 맞춘 { id, title } 또는 null이다('프로젝트 없음'은 빈 글자).
 * dropped는 넣지 않은 공수(why: unmatched·uncounted·invalid·duplicate), conflict는 두 곳의 값이 다름, mismatch는 '공수 불일치'다.
 * 항목 ID는 부를 때마다 새로 만들므로 요청은 한 번 만들어 다시 보낼 때도 그대로 써야 한다.
 */
export function buildDay(day, { projectOf, capacity, includeSecrets = false, newId = uuid }) {
  const found = new Set(), unmatched = new Set()
  const mapped = screen(day.items, includeSecrets, found).map(({ line, projectName, sub, title, details, status }) => {
    const project = projectOf(projectName)
    if (!project) unmatched.add(projectName)
    return { line, projectId: project ? String(project.id) : '', projectName: project?.title ?? projectName, sub, title, details, status, excluded: false }
  })
  const items = mergeItems([], mapped).map((item) => ({ ...item, id: newId() }))

  const dropped = [], counted = countedProjects(items)
  const sum = (source) => {
    const out = new Map()
    for (const { name, md } of source) {
      const id = projectOf(name)?.id
      const key = id === undefined ? `?${nameKey(name)}` : String(id)
      const row = out.get(key) ?? out.set(key, { name, projectId: id === undefined ? '' : key, hundredths: 0, valid: true }).get(key)
      row.hundredths += cents(md)
      if (Math.abs(md * 100 - cents(md)) > 1e-9 || md <= 0) row.valid = false
    }
    return out
  }
  // 같은 날짜의 블록끼리는 더하지 않는다. 프로젝트마다 먼저 적은 값을 쓴다
  const used = new Map()
  let conflict = false
  for (const block of day.effort) {
    const headSum = sum(block.head), metaSum = sum(block.meta)
    conflict ||= headSum.size > 0 && metaSum.size > 0 && (headSum.size !== metaSum.size || [...metaSum].some(([key, row]) => headSum.get(key)?.hundredths !== row.hundredths))
    for (const [key, row] of metaSum.size ? metaSum : headSum) {
      if (!used.has(key)) used.set(key, row)
      else if (used.get(key).hundredths !== row.hundredths) dropped.push({ name: row.name, md: row.hundredths / 100, why: 'duplicate' })
    }
  }
  const shares = []
  for (const row of used.values()) {
    const why = !row.valid || row.hundredths > 100 ? 'invalid' : !row.projectId ? 'unmatched' : !counted.includes(row.projectId) ? 'uncounted' : ''
    if (why) dropped.push({ name: row.name, md: row.hundredths / 100, why })
    else shares.push({ projectId: row.projectId, md: row.hundredths / 100 })
  }
  const total = shares.reduce((all, share) => all + cents(share.md), 0)
  const mismatch = shares.length > 0 && ((capacity > 0 && total !== cents(capacity)) || counted.some((id) => !shares.some((share) => share.projectId === id)))
  const log = settle({ items, shares: collapse(items, shares, capacity) })
  const tooBig = over(day.date, log)
  const long = tooBig && items.find((item) => item.details.length > MAX_DETAILS || [item.title, item.sub].some((value) => value.length > MAX_TEXT) || item.details.some((line) => line.length > MAX_LINE))
  return { log, secretCount: found.size, unmatched: [...unmatched], dropped, conflict, mismatch, over: tooBig, overLine: tooBig ? long?.line ?? day.line : 0 }
}

/** 하루 공수: 적은 값, 없으면 프로젝트가 하나일 때의 자동 계산. 정해지지 않으면 null이다. */
function effective(log, capacity) {
  const counted = countedProjects(log.items ?? [])
  const shares = (log.shares ?? []).filter((share) => counted.includes(share.projectId))
  if (shares.length) return new Map(shares.map((share) => [share.projectId, cents(share.md)]))
  return counted.length === 1 && capacity > 0 ? new Map([[counted[0], cents(capacity)]]) : null
}

/** 바꾸면 사라지는 것. 항목은 ID로, 세부는 공백을 정리한 글로 본다. */
function lostBy(existing, replaced) {
  const kept = new Map(replaced.items.map((item) => [item.id, item]))
  const lost = { items: [], details: [], status: [], features: [], shares: [] }
  for (const item of existing.items ?? []) {
    const next = kept.get(item.id)
    if (!next) { lost.items.push(item); continue }
    const lines = new Set(next.details.map(spaced))
    for (const line of item.details ?? []) if (!lines.has(spaced(line))) lost.details.push({ title: item.title, line })
    if (item.status !== next.status) lost.status.push({ title: item.title, from: item.status, to: next.status })
  }
  lost.features = (existing.features ?? []).filter((row) => !(replaced.features ?? []).some((one) => one.projectId === row.projectId && norm(one.sub) === norm(row.sub)))
  lost.shares = (existing.shares ?? []).filter((share) => !replaced.shares.some((one) => one.projectId === share.projectId && cents(one.md) === cents(share.md)))
  return lost
}

/**
 * 계정의 일지(없으면 null)와 가져온 일지를 견준다. incoming은 buildDay의 log다.
 * kind는 new·same·added·different, choice는 처음 선택(merge·keep, 다름은 null)이다. merged와 replaced가 선택별 저장 내용이다.
 */
export function mergeDay(existing, incoming, { date, capacity }) {
  if (!existing) return { kind: 'new', choice: 'merge', diffs: [], merged: incoming, replaced: incoming, lost: null, over: { merge: over(date, incoming), replace: over(date, incoming) }, needsSplit: false }
  const before = linesByKey(existing.items ?? []), after = linesByKey(incoming.items)
  const missing = (from, to) => [...from].some(([key, lines]) => !to.has(key) || [...lines].some((line) => !to.get(key).has(line)))
  const added = missing(after, before), extra = missing(before, after)
  const was = new Map((existing.items ?? []).map((item) => [itemKey(item), item]))
  const diffs = []
  if (incoming.items.some((item) => was.has(itemKey(item)) && was.get(itemKey(item)).status !== item.status)) diffs.push('status')
  const mine = effective(existing, capacity), theirs = effective(incoming, capacity)
  if (mine && theirs && (mine.size !== theirs.size || [...mine].some(([id, value]) => theirs.get(id) !== value))) diffs.push('shares')
  // '나누기 필요'인 날에 값이 생기면 늘어난 것이다
  const gained = !mine && incoming.shares.length > 0
  const kind = diffs.length || (added && extra) ? 'different' : added || gained ? 'added' : 'same'

  const merged = settle({ ...existing, items: mergeItems(existing.items ?? [], incoming.items), shares: mine ? existing.shares : incoming.shares })
  const used = new Set(), matched = new Set()
  const items = incoming.items.map((item) => {
    const old = (existing.items ?? []).find((one) => !used.has(one.id) && itemKey(one) === itemKey(item))
    if (!old) return item
    used.add(old.id)
    matched.add(JSON.stringify([item.projectId, norm(item.sub)]))
    return { ...item, id: old.id, excluded: old.excluded === true }
  })
  const replaced = settle({
    startTime: existing.startTime, endTime: existing.endTime, items, shares: collapse(items, incoming.shares.filter((share) => countedProjects(items).includes(share.projectId)), capacity),
    features: (existing.features ?? []).filter((row) => matched.has(JSON.stringify([row.projectId, norm(row.sub)]))),
  })
  return {
    kind, choice: { same: 'keep', added: 'merge', different: null }[kind], diffs, merged, replaced, lost: lostBy(existing, replaced),
    over: { merge: over(date, merged), replace: over(date, replaced) },
    needsSplit: (capacity > 0 || merged.shares.length > 0) && countedProjects(merged.items).length > 1 && countedProjects(merged.items).some((id) => !merged.shares.some((share) => share.projectId === id)),
  }
}

/** GET /api/work/days로 읽을 구간. 날짜가 있는 곳만 400일 이하로 나눈다. */
export function ranges(dates) {
  const out = []
  for (const date of [...dates].sort()) {
    const last = out[out.length - 1]
    if (last && dayNumber(date) - dayNumber(last.from) < RANGE_DAYS) last.to = date
    else out.push({ from: date, to: date })
  }
  return out
}

/** POST /api/work/imports 본문. entries는 쓰기로 고른 날의 { date, existing, log }다. tooLarge면 보내지 않는다. */
export function buildRequest(entries) {
  const body = { days: entries.map(({ date, existing, log }) => ({ date, ...(existing ? { version: existing.version } : {}), log: settle(log) })) }
  return { body, tooLarge: bytes(body) > MAX_BODY_BYTES }
}
