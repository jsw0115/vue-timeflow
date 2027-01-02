// 로그인이 만료될 때 적던 입력을 같은 계정에만 1시간 보관한다(DEC-341~343). session.js가 부르므로 session.js·store·라우터를 import하지 않는다.
import { reactive } from 'vue'
import { onDesktop } from './appSession.js'

export const KEPT_KEY = 'timeflow.kept.v1', KEPT_MS = 3_600_000, KEPT_MAX = 200_000
/**
 * 화면 이름 → 담는 칸. 여기에 없는 칸은 담기지 않는다. 화면을 붙일 때 자기 줄을 더한다.
 * 비밀번호·인증 코드·토큰·전화번호·이메일·파일 칸은 넣지 않는다. 목록·객체로 든 값은 화면의 read()가 필요한 칸만 골라 넣는다.
 */
export const KEPT_FIELDS = {
  diary: ['title', 'date', 'body', 'tags', 'mood'],
  task: ['title', 'body', 'date', 'dueTime', 'category', 'priority', 'subtasks'],
  dday: ['title', 'body', 'date', 'category'],
  // inputs는 수정 범위마다의 입력이다. 안의 칸은 화면이 scheduleStore의 FIELDS로 고른다
  event: ['scope', 'occurrence', 'inputs'],
  memo: ['title', 'body'],
  routine: ['title', 'body', 'category', 'startDate', 'time', 'duration', 'days', 'goalCount', 'goalUnit', 'notify', 'reminderMinutes', 'recurrence'],
  // drafts는 종류마다의 입력이다. 안의 칸은 화면이 makePostDraft의 것과 업무 기록의 연결 작업 목록(projects)만 고른다
  composer: ['kind', 'drafts'],
  capture: ['kind', 'text', 'chosenTime', 'day'],
  profile: ['nickname'],
  worklog: ['date', 'startTime', 'endTime', 'items', 'split', 'shares', 'features'],
  // current부터는 기록마다의 { draft, version }이다. 고친 것만 담는다
  workreport: ['monday', 'text', 'own', 'current', 'next', 'template', 'rates', 'categories', 'defects'],
  workrecord: ['title', 'body', 'type', 'owner', 'projectId', 'status', 'startDate', 'endDate', 'startTime', 'endTime', 'half', 'leaveDays', 'location', 'partner', 'transport', 'expense', 'booking', 'approval', 'claim', 'fromCompany', 'toCompany', 'role', 'handover'],
  wbs: ['title', 'body', 'md', 'owner', 'progress', 'startDate', 'endDate', 'parentId'],
  wiki: ['title', 'body', 'space', 'parentId'],
  plannertemplate: ['title', 'color', 'blockText'],
  projectreport: ['projectId', 'period', 'range', 'text'],
  // adding은 추가 창에 적던 항목이다
  labor: ['items', 'adding'],
  // 연락처 칸은 담지 않는다
  handover: ['title', 'receiver', 'from', 'to', 'includeIds', 'pending', 'cautions'],
  // 이메일과 전화번호는 담지 않는다. 채울 때 불러온 값을 그대로 둔다
  resume: ['name', 'headline', 'years', 'skills', 'education', 'template', 'hiddenSections', 'careerIds', 'activityIds', 'portfolioIds', 'certificates', 'languages', 'awards', 'links', 'linksText'],
  coverletter: ['title', 'motivation', 'competency', 'problemSolving', 'collaboration', 'growth'],
  careerproject: ['title', 'period', 'role', 'company', 'stack', 'achievementsText', 'employmentType', 'department', 'startDate', 'endDate', 'employmentStatus', 'duties', 'achievements'],
  portfolioitem: ['title', 'body', 'kind', 'role', 'stack', 'problem', 'process', 'outcome', 'contribution', 'links', 'linksText', 'activityIds', 'experienceId'],
  portfoliobundle: ['title', 'purpose', 'itemIds'],
  docversion: ['document', 'label', 'note', 'language'],
  careeractivity: ['title', 'activityType', 'date', 'endDate', 'experienceId', 'role', 'skillsText', 'achievementsText', 'linksText', 'body'],
  // replies는 댓글을 쓰던 글마다의 { id, text }다
  communitypost: ['draft', 'replies'],
  challenge: ['title', 'desc', 'startDate', 'days', 'verify', 'minMinutes', 'useWindow', 'windowStart', 'windowEnd', 'openRecords'],
  joinrequest: ['message'],
  communitycreate: ['title', 'category', 'intro', 'capacity', 'deadline', 'visibility', 'joinPolicy'],
  sharegroup: ['title', 'description'],
  teamresult: ['title', 'kind', 'linksText', 'body', 'stack', 'problem', 'process', 'outcome'],
  support: ['title', 'body', 'category', 'includeInfo'],
  // 방마다 하나다. pending은 보냈는지 모르는 메시지의 { clientMessageId, body, mentionUserIds }다
  chat: ['roomId', 'draft', 'mentionIds', 'pending'],
  mentorpost: ['kind', 'title', 'body', 'topic', 'jobGroup', 'anonymous'],
  // editing은 고치던 답글의 { id, body, version }, lost는 쓸 자리가 없어져 화면에 옮겨 둔 글이다
  mentorreply: ['kind', 'body', 'editing', 'lost'],
  mentorprofile: ['employment', 'jobSub', 'industry', 'companySize', 'intro', 'topics', 'showCompany', 'showEmployment', 'status'],
  jobapplication: ['title', 'company', 'status', 'postingUrl', 'employmentType', 'workType', 'salaryRange', 'deadline', 'appliedDate', 'interviewDate', 'body'],
}

/**
 * account는 지금 로그인한 계정(없으면 ''), userId는 보관분의 계정이다. persistent는 새로 고쳐도 남는 웹인가, filled는 화면에 채운 항목의 key,
 * opening은 `열기`로 고른 항목의 key, moving은 그 항목의 화면으로 옮기는 중인가다. entries는 [{ key, path, label, at, data, base, sent, maybeSaved, gone }]다.
 */
export const kept = reactive({ account: '', userId: '', entries: [], persistent: false, filled: [], opening: '', moving: false, notices: { missed: false, otherAccount: false, expired: false } })
const sources = new Set()
let storage = null, now = Date.now, timer, collected = new Set()

const copy = (value) => (value == null ? null : JSON.parse(JSON.stringify(value)))
const isText = (value) => typeof value === 'string'
const isEntry = (entry) => Boolean(entry) && [entry.key, entry.path, entry.label].every(isText) && Number.isFinite(entry.at) && Boolean(entry.data) && typeof entry.data === 'object'
const BANNED = /password|passwd|token|phone|mobile|email|secret|code$|^(file|otp|tel)$/
/** 담지 않는 칸이 값 어디에라도 있는가. phoneNumber·fileIds처럼 낱말로 든 것도 본다. */
export function hasBanned(value) {
  if (!value || typeof value !== 'object') return false
  return Object.entries(value).some(([key, inner]) => (!Array.isArray(value) && key.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/([A-Z])([A-Z][a-z])/g, '$1 $2').split(/[^A-Za-z]+/).some((word) => BANNED.test(word.toLowerCase().replace(/s$/, '')))) || hasBanned(inner))
}
/** 허용한 칸과 기록의 id·version만 남긴다. */
function allowed(name, value) {
  if (value == null) return null
  const fields = [...(KEPT_FIELDS[name] ?? []), 'id', 'version']
  return copy(Object.fromEntries(Object.entries(value).filter(([key]) => fields.includes(key))))
}

function write() {
  if (!storage) return
  try {
    if (kept.entries.length) storage.setItem(KEPT_KEY, JSON.stringify({ userId: kept.userId, entries: kept.entries }))
    else if (storage.getItem(KEPT_KEY) != null) storage.removeItem(KEPT_KEY)
  } catch {
    // 쓰지 못하면 메모리에만 둔다. 저장소에 옛 내용이 남지 않게 지워 본다
    const broken = storage
    storage = null
    kept.persistent = false
    try { broken.removeItem(KEPT_KEY) } catch { /* 지울 수도 없는 저장소다 */ }
  }
}
function put(entries) {
  kept.entries = entries
  if (!entries.length) kept.userId = ''
  const has = (key) => entries.some((entry) => entry.key === key)
  kept.filled = kept.filled.filter(has)
  if (!has(kept.opening)) kept.opening = ''
  write()
  watchClock()
}
function watchClock() {
  clearTimeout(timer)
  if (!kept.entries.length) return
  timer = setTimeout(expire, Math.max(0, Math.min(...kept.entries.map((entry) => entry.at)) + KEPT_MS - now()))
  timer.unref?.()
}
/** 기한이 지난 항목을 지운다. 기기 시각이 크게 바뀐 항목도 지난 것으로 본다. */
function expire() {
  const live = kept.entries.filter((entry) => Math.abs(now() - entry.at) < KEPT_MS)
  if (live.length === kept.entries.length) return watchClock()
  // 화면에 채운 글은 화면에 남아 있다
  if (kept.entries.some((entry) => !live.includes(entry) && !kept.filled.includes(entry.key))) kept.notices.expired = true
  put(live)
}

const webStorage = () => { try { return globalThis.Capacitor?.isNativePlatform?.() || onDesktop ? null : globalThis.sessionStorage ?? null } catch { return null } }
/** 저장소와 시계를 정하고 남은 보관분을 읽는다. 앱·데스크톱은 메모리에만 둔다. 인자는 시험용이다. */
export function setupKept({ storage: given = webStorage(), now: clock = Date.now, persistent = Boolean(given) } = {}) {
  storage = persistent ? given : null
  now = clock
  collected = new Set()
  let saved = null
  try { saved = JSON.parse(storage?.getItem(KEPT_KEY) ?? 'null') } catch { /* 깨졌거나 읽을 수 없는 값이다 */ }
  const entries = isText(saved?.userId) && saved.userId && Array.isArray(saved.entries) ? saved.entries.filter(isEntry) : []
  Object.assign(kept, { account: '', userId: entries.length ? saved.userId : '', persistent, filled: [], opening: '', moving: false, notices: { missed: false, otherAccount: false, expired: false } })
  put(entries)
  expire()
}

/** 로그인한 계정이 정해지거나 끝날 때 부른다. 다른 계정의 보관분은 그 계정이 보이기 전에 지운다. 빈 userId는 로그인 끝이라 보관분을 둔다. */
export function keptAccount(userId) {
  expire()
  if (userId && kept.userId && kept.userId !== userId) {
    kept.notices = { missed: false, expired: false, otherAccount: kept.entries.length > 0 }
    put([])
    kept.userId = ''
  }
  if (kept.account !== (userId || '')) kept.filled = []
  kept.account = userId || ''
}

/** 적던 입력을 내놓을 화면을 등록한다. { key(), path(), label(), read() }이고, read()는 손대지 않았으면 null이다. 여러 입력을 쥔 곳은 그 목록을 돌려주는 함수를 등록한다. */
export function registerKept(source) {
  sources.add(source)
  return () => { sources.delete(source) }
}
/** 만료로 로그인을 끝내기 바로 앞에 부른다. 등록된 화면의 입력을 동기로 모으고 던지지 않는다. */
export function collectKept(userId) {
  collected = new Set()
  if (!userId) return
  let entries = kept.userId === userId ? [...kept.entries] : [], missed = false
  const each = [...sources].flatMap((source) => {
    if (typeof source !== 'function') return source
    try { return source() } catch { missed = true; return [] }
  })
  for (const source of each) {
    try {
      const found = source.read()
      if (!found) continue
      // 일부러 담지 않는 칸에도 적은 글이 있었다
      if (found.missed) missed = true
      const key = source.key(), name = key.split(':')[0]
      const entry = { key, path: source.path(), label: source.label(), at: now(), data: allowed(name, found.data), base: allowed(name, found.base), sent: copy(found.sent), maybeSaved: Boolean(found.maybeSaved), ...(found.gone && { gone: true }) }
      const next = [...entries.filter((item) => item.key !== key), entry]
      // 담을 칸이 없으면 보관한 것이 아니다
      const empty = Object.keys(entry.data).every((field) => field === 'id' || field === 'version')
      if (!isEntry(entry) || empty || hasBanned([entry.data, entry.base, entry.sent?.body, entry.sent?.tried]) || JSON.stringify(next).length > KEPT_MAX) { missed = true; continue }
      entries = next
      collected.add(key)
    } catch { missed = true }
  }
  if (missed) kept.notices.missed = true
  if (!collected.size && !missed) return
  kept.userId = userId
  put(entries)
  // 보관하지 못했다는 안내도 이 계정의 것이다
  kept.userId = userId
}
/** 이 화면의 입력이 방금 끝난 로그인에서 보관됐는가. 다시 로그인하면 저장 전 입력이므로 아니다. */
export const keptAtEnd = (key) => !kept.account && collected.has(key) && kept.entries.some((entry) => entry.key === key)

const mine = () => Boolean(kept.account) && kept.account === kept.userId
/** 보관한 항목의 사본. 같은 계정으로 로그인했을 때만 주고, 지우지 않는다. */
export function takeKept(key) {
  expire()
  return mine() ? copy(kept.entries.find((entry) => entry.key === key)) : null
}
/** 지금 계정이 채울 수 있는 항목. 로그인 전이거나 다른 계정이면 빈 목록이다. */
export const keptEntries = () => (mine() ? kept.entries : [])
/** 줄의 `열기`. 이 항목을 채우라고 적어 두고 옮겨 갈 주소를 준다. */
export function openKept(key) {
  const entry = takeKept(key)
  kept.opening = entry ? key : ''
  return entry?.path ?? ''
}
export const dropKept = (key) => { if (kept.entries.some((entry) => entry.key === key)) put(kept.entries.filter((entry) => entry.key !== key)) }
/** 항목의 표시(sent·maybeSaved·gone)를 고친다. */
export function changeKept(key, change) {
  const entry = kept.entries.find((item) => item.key === key)
  if (entry) { Object.assign(entry, change); write() }
}
/** 채울 기록이나 자리가 없어졌다. 글은 줄로 남긴다. */
export function goneKept(key) {
  changeKept(key, { gone: true })
  if (kept.opening === key) kept.opening = ''
}
/** 로그아웃·탈퇴처럼 이 계정의 보관분을 남기지 않을 때 부른다. */
export function discardKept(userId) {
  if (!userId || kept.userId !== userId) return
  Object.assign(kept.notices, { missed: false, expired: false })
  put([])
  kept.userId = ''
}
/** 멱등 키로 보낸 생성이 성공했다. 보낸 뒤에 보관됐고 그 뒤에 고친 글이 없을 때만 지운다. */
export function settleKept(idempotencyKey, startedAt) {
  const entry = kept.entries.find((item) => item.sent?.key === idempotencyKey && item.at >= startedAt && !item.sent.edited)
  if (entry) dropKept(entry.key)
}
/** 가장 최근 항목의 주소. 없으면 빈 글자다. */
export const keptPath = () => kept.entries.reduce((last, entry) => (entry.at >= (last?.at ?? 0) ? entry : last), null)?.path ?? ''

/** 로그인이 끝났거나 계정이 바뀐 뒤 한 줄에 보일 안내의 문구 이름(messages.mjs). 잃은 것부터 적는다. */
export function endNotices(signedIn, { ended, lostBoard, lostDraft, changeUnknown }) {
  const { missed, otherAccount, expired } = kept.notices
  return [
    lostBoard && (signedIn ? 'boardLostSwitched' : 'boardLost'),
    lostDraft && (signedIn ? 'draftLostSwitched' : 'draftLost'),
    missed && 'keptMissed',
    otherAccount && 'keptOther',
    expired && 'keptExpired',
    changeUnknown && !signedIn && 'changeUnknown',
    ended && !signedIn && endedKey(),
  ].filter(Boolean)
}
export const endedKey = () => (!kept.entries.length ? 'sessionEnded' : kept.persistent ? 'sessionKept' : 'sessionKeptApp')
export const closeKeptNotices = () => Object.assign(kept.notices, { missed: false, otherAccount: false, expired: false })

setupKept()
