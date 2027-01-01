import { computed, watch } from 'vue'
import { localCollection } from './localCollection'
import { localDate } from '../utils/postValidation.mjs'
import { contacts, isBlocked } from './contacts'
import { session } from '../features/auth/session.js'
import { wbsStore } from './wbs'
import { isOfflineId } from '../features/offline/outbox.mjs'

/**
 * 해시태그 · 멘션 공통 엔진.
 * 메모·다이어리·게시글 등 글을 쓰는 모든 화면이 같은 규칙으로 파싱하고,
 * 여기 모인 인덱스를 태그 모아보기·멘션함이 함께 쓴다.
 */

/** #태그 — 한글/영문/숫자/밑줄, 2자 이상 */
const TAG_RE = /(?:^|\s)#([\p{L}\p{N}_-]{1,32})(?![\p{L}\p{N}_-])/gu
/** @멘션 — 주소록에 있는 이름과 대조한다 */
const MENTION_RE = /@([\w가-힣]{2,10})/g

export function parseTags(text) {
  const found = [...String(text ?? '').normalize('NFKC').matchAll(TAG_RE)].map((m) => m[1].toLowerCase())
  return [...new Set(found)]
}

/** 메모가 '할일 후보'인가. 표시를 켰거나 제목·본문에 #할일·#todo가 있다(서버 알림 조건과 같다). */
export const isTaskCandidate = (memo) => memo?.actionable === true
  || [memo?.title, memo?.body].some((text) => parseTags(text).some((tag) => tag === '할일' || tag === 'todo'))

/** 실제 존재하는(차단되지 않은) 사용자만 멘션으로 인정한다 */
export function parseMentions(text) {
  const names = [myName.value, ...contacts.value.filter((c) => !isBlocked(c.id)).map((c) => c.name)]
  const found = [...String(text ?? '').matchAll(MENTION_RE)]
    .map((m) => m[1])
    .filter((n) => names.includes(n))
  return [...new Set(found)]
}

/** 본문을 일반 텍스트 / 태그 / 멘션 조각으로 쪼갠다(하이라이트 렌더용) */
export function tokenize(text) {
  const src = String(text ?? '')
  const valid = [myName.value, ...contacts.value.filter((c) => !isBlocked(c.id)).map((c) => c.name)]
  const out = []
  let last = 0
  const re = /#([\w가-힣]+)|@([\w가-힣]{2,10})/g
  let m
  while ((m = re.exec(src)) !== null) {
    const isMention = Boolean(m[2])
    // 주소록에 없는 @이름은 평범한 글자로 둔다
    if (isMention && !valid.includes(m[2])) continue
    if (m.index > last) out.push({ type: 'text', value: src.slice(last, m.index) })
    out.push({ type: isMention ? 'mention' : 'tag', value: m[1] ?? m[2] })
    last = m.index + m[0].length
  }
  if (last < src.length) out.push({ type: 'text', value: src.slice(last) })
  return out
}

/* ---------------- 글 인덱스 ---------------- */
/** 앱 전체의 글을 한곳에 모은다. 태그 모아보기·멘션함·내 글 모아보기는 shownPosts로 읽는다. */
export const ME = '김지수'
/** 화면에 보이는 내 이름. 로그인 중에는 계정 이름이다 */
export const myName = computed(() => (session.userId && (session.nickname || session.email)) || ME)

/** 로그인 중이면 원본이 있는 글은 계정 기록의 사본이다. 원본 없는 글과 아직 보내지 않은 새 글은 이 브라우저에 있다. */
export const fromAccount = (post) => Boolean(session.userId && post.sourceKey && !isOfflineId(post.sourceKey.slice(post.sourceKey.indexOf(':') + 1)))
const localOnly = (rows) => rows.filter((post) => !post.sourceKey)
// 로컬 WBS는 WBS 화면이 떠 있을 때만 색인돼, 로그인하느라 빼면 로그아웃해도 돌아오지 않는다. 따로 두었다가 저장과 로그아웃 때 되돌린다
const localWbs = (rows) => rows.filter((post) => wbsStore.local.value.some((node) => 'wbs:' + node.id === post.sourceKey))
let aside = []
// 로그인 중에는 계정 기록의 제목·본문을 브라우저 저장소에 쓰지 않고 메모리에만 둔다(IMP-044)
export const posts = localCollection('post-index', [
  { id: 3, kind: '메모', title: '디자인 리뷰 아이디어', body: '색상 토큰을 카테고리별로 분리하면 좋을 듯 #디자인 #아이디어 @박민준 의견 주세요', author: ME, at: '2026-09-05', link: '/memos' },
  { id: 4, kind: '다이어리', title: '8월 24일 기록', body: '프로젝트 킥오프 준비로 바빴다 #회고 #업무', author: ME, at: '2026-08-24', link: '/diary' },
  { id: 6, kind: '메모', title: '회고 메모', body: '이번 주는 계획 대비 실행률이 낮았다 #회고', author: ME, at: '2026-08-18', link: '/memos' },
], (rows) => (session.userId ? [...localOnly(rows), ...localWbs(aside)] : rows))
// 계정이 바뀌는 순간 앞 상태의 사본을 뺀다. 원본 목록의 감시는 하나씩 늦게 돌고 WBS는 화면이 떠 있을 때만 돌아, 그사이 앞 계정 기록이 저장된다
function dropSynced(userId, before) {
  if (!before) aside = localWbs(posts.value)
  posts.value = userId ? localOnly(posts.value) : [...localOnly(posts.value), ...localWbs(aside)]
}
if (session.userId) dropSynced(session.userId)
watch(() => session.userId, dropSynced, { flush: 'sync' })
// 로그인 중에 로컬 WBS를 계정으로 옮기면 저장소의 사본도 바로 뺀다
watch(wbsStore.local, () => { if (session.userId && aside.length) posts.value = [...posts.value] }, { deep: true, flush: 'sync' })

// 따로 둔 로컬 WBS의 번호도 세어야 로그아웃해 되돌릴 때 겹치지 않는다
const nextPostId = () => [...posts.value, ...aside].reduce((max, post) => Math.max(max, Number(post.id) || 0), 0) + 1

export function addPost({ kind, title, body, author = ME, link = '/', at = localDate() }) {
  const post = {
    id: nextPostId(),
    kind,
    title: String(title ?? '').trim(),
    body: String(body ?? '').trim(),
    author,
    at,
    link,
  }
  posts.value.unshift(post)
  // 멘션함은 원본 인덱스에서 파생하므로 수정·삭제도 즉시 반영된다.
  return post
}

// 로그인 중에는 예시 글을 빼고 ME로 남긴 내 글을 계정 이름으로 보인다. 저장 내용은 두어야 로그아웃 시연에 예시가 남고 닉네임 변경도 따라온다
export const shownPosts = computed(() => (!session.userId ? posts.value : posts.value
  .filter((post) => post.sourceKey || post.author !== ME)
  .map((post) => (post.author === ME ? { ...post, author: myName.value } : post))))

/** 태그별 사용 횟수 — 많이 쓴 순 */
export const tagCounts = computed(() => {
  const map = new Map()
  shownPosts.value.forEach((p) => parseTags(p.title + ' ' + p.body).forEach((t) => map.set(t, (map.get(t) ?? 0) + 1)))
  return [...map.entries()].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag))
})

export function postsByTag(tag) {
  return shownPosts.value.filter((p) => parseTags(p.title + ' ' + p.body).includes(tag))
}
export const myPosts = computed(() => shownPosts.value.filter((p) => p.author === myName.value))

/* ---------------- 멘션함 ---------------- */
const mentionStates = localCollection('mention-states', [])
export const mentions = computed(() => shownPosts.value
  .filter(post => post.author !== myName.value && parseMentions(post.title + ' ' + post.body).includes(myName.value))
  .map(post => ({ id: post.sourceKey || String(post.id), postId: post.id, from: post.author, kind: post.kind, title: post.title, excerpt: post.body, at: post.at, link: post.link, sourceKey: post.sourceKey, read: !!mentionStates.value.find(state => state.id === (post.sourceKey || String(post.id)))?.read }))
  .filter(item => !mentionStates.value.find(state => state.id === item.id)?.hidden))
export const unreadMentions = computed(() => mentions.value.filter((m) => !m.read).length)

export function pushMention(post) {
  if (!posts.value.some(item => item.id === post.id)) posts.value.unshift(post)
}
export function markMentionRead(m) {
  let state = mentionStates.value.find(item => item.id === String(m.id))
  if (!state) { state = { id: String(m.id), read: true }; mentionStates.value.push(state) }
  else state.read = true
}
export function markAllMentionsRead() {
  mentions.value.forEach(markMentionRead)
}
export function removeMention(id) {
  const state = mentionStates.value.find(item => item.id === String(id))
  if (state) state.hidden = true
  else mentionStates.value.push({ id: String(id), hidden: true })
}

/** 입력 중 @ 뒤 글자로 후보를 좁힌다(자동완성용) */
export function mentionCandidates(keyword) {
  const k = String(keyword ?? '').trim()
  return contacts.value
    .filter((c) => !isBlocked(c.id) && (!k || c.name.includes(k)))
    .slice(0, 6)
}

// 동일 원본을 수정하면 인덱스를 갱신하고, 원본 삭제 시 검색 결과도 제거합니다.
export function syncPostCollection(source, items, kind, link) {
  const prefix = source + ':'
  const existing = new Map(posts.value.map(post => [post.sourceKey, post]))
  let nextId = nextPostId()
  const synchronized = items.map(item => {
    const sourceKey = prefix + item.id, found = existing.get(sourceKey)
    const payload = { kind, title: item.title ?? item.body?.split('\n')[0]?.slice(0, 60) ?? '', body: [item.body ?? item.desc ?? item.description ?? '', item.handover ?? '', ...(item.subtasks ?? []).map(entry => entry.title), ...(item.tags ?? []).map(tag => '#' + String(tag).replace(/^#/, ''))].filter(Boolean).join('\n'), author: item.author ?? item.name ?? ME, link: typeof link === 'function' ? link(item) : link }
    if (item.createdAt || item.at) payload.at = item.createdAt || item.at
    if (item.date) payload.date = item.date // 달력 칸에만 쓴다. 보이는 날짜와 정렬은 at이다
    if (found && Object.entries(payload).every(([key, value]) => found[key] === value)) return found
    return { id: found?.id ?? nextId++, at: found?.at ?? (item.date || localDate()), ...found, ...payload, sourceKey }
  })
  const previous = posts.value.filter(post => post.sourceKey?.startsWith(prefix))
  if (previous.length === synchronized.length && synchronized.every(post => existing.get(post.sourceKey) === post)) return
  posts.value = [...posts.value.filter(post => !post.sourceKey?.startsWith(prefix)), ...synchronized]
}
