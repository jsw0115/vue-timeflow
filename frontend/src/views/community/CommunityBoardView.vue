<!-- 커뮤니티 회원 전용 게시판. 인증 글·댓글·좋아요를 서버에 저장하고, 회원이 아니면 글 대신 가입 안내를 보인다(PR-10 3단계, UF-114). -->
<script setup>
import { tr } from '../../store/locale'
import { computed, reactive, ref, useId, watch } from 'vue'
import { useRouter } from 'vue-router'
import SubPageHeader from '../../components/SubPageHeader.vue'
import ReportModal from '../../components/ReportModal.vue'
import RichText from '../../components/RichText.vue'
import KeptNotice from '../../components/KeptNotice.vue'
import ShareSignIn from '../../components/share/ShareSignIn.vue'
import RestrictionBanner from '../../components/community/RestrictionBanner.vue'
import { session } from '../../features/auth/session.js'
import { useRestriction } from '../../features/community/restriction.mjs'
import { tbConfirm } from '../../design-system/components/tbConfirm.js'
import { communityClient } from '../../features/community/community.js'
import { communityErrorText, localTime } from '../../features/community/communityClient.mjs'
import { shareClient } from '../../features/share/share.js'
import { useCommunity } from '../../features/community/useCommunity.js'
import { useKeptDraft } from '../../features/records/useKeptDraft.mjs'

const router = useRouter()
const { restricted, blocked } = useRestriction()
const { id, community, status, isMember, isOwner, tabs, load } = useCommunity()
const posts = ref([])
const postStatus = ref('idle')
const draft = ref('')
const draftError = ref('')
const notice = ref('')
const error = ref('')
const busy = ref('')
const draftHelp = useId()
// 글마다 펼친 댓글과 쓰는 중인 댓글
const open = reactive({})
const replies = reactive({})

const sorted = computed(() => [...posts.value].sort((a, b) => String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? ''))))

async function loadPosts() {
  if (status.value !== 'ready' || !isMember.value) { posts.value = []; postStatus.value = 'idle'; return }
  if (postStatus.value !== 'ready') postStatus.value = 'loading'
  try { posts.value = await communityClient.posts(id.value); postStatus.value = 'ready' } catch (e) { error.value = communityErrorText(e); postStatus.value = 'error' }
}
watch(() => [status.value, isMember.value, id.value], loadPosts, { immediate: true })

// 로그인이 만료되면 쓰던 글과 댓글을 한 항목으로 보관했다가 같은 계정으로 다시 로그인하면 채운다(DEC-341~343)
const unsent = (data) => (data.draft.trim() || data.replies.length ? data : null)
const keptDraft = useKeptDraft('communitypost', {
  id: () => null,
  path: () => '/community/board?id=' + encodeURIComponent(id.value),
  label: () => [draft.value, ...Object.values(replies)].map((text) => text.trim()).find(Boolean).slice(0, 40),
  read() {
    const data = unsent({ draft: draft.value, replies: Object.entries(replies).filter(([, text]) => text.trim()).map(([post, text]) => ({ id: post, text })) })
    return data && { data }
  },
  ready: () => status.value === 'missing' || (status.value === 'ready' && (!isMember.value || postStatus.value === 'ready')),
  fill({ path, data }) {
    if (path !== keptDraft.path()) return false
    // 댓글을 쓰던 글이 없어졌으면 그 댓글을 보일 곳이 없어 모두 줄로 남긴다
    if (!isMember.value || data.replies.some((reply) => !posts.value.some((post) => post.id === reply.id))) return 'gone'
    draft.value = data.draft
    for (const reply of data.replies) {
      replies[reply.id] = reply.text
      if (!open[reply.id]) void toggleComments({ id: reply.id })
    }
    return true
  },
  clear() {
    draft.value = draftError.value = ''
    for (const post of Object.keys(replies)) delete replies[post]
  },
  guard: true,
})

async function run(key, task, done) {
  if (busy.value) return false
  busy.value = key
  notice.value = ''
  error.value = ''
  try { await task(); if (done) notice.value = done; return true } catch (e) { error.value = communityErrorText(e); return false } finally { busy.value = '' }
}
async function write() {
  if (restricted.value) return
  if (!draft.value.trim()) { draftError.value = tr('인증 내용을 입력해 주세요.'); return }
  draftError.value = ''
  const body = draft.value.trim()
  const left = (data) => unsent({ ...data, draft: data.draft.trim() === body ? '' : data.draft })
  if (!(await run('post', () => keptDraft.send(() => communityClient.createPost(id.value, body), left), tr('인증 글을 남겼어요.')))) return
  // 보내는 동안 더 적은 글은 남긴다
  if (draft.value.trim() === body) draft.value = ''
  await loadPosts()
}
async function toggleLike(post) {
  if (await run('like:' + post.id, () => communityClient.like(id.value, post.id, !post.liked))) await loadPosts()
}
async function remove(post) {
  if (!(await tbConfirm({
    tone: 'destructive',
    title: tr('이 글을 삭제할까요?'),
    description: tr('글과 댓글, 좋아요가 모두 지워지고 되돌릴 수 없어요.'),
    confirmLabel: tr('글 삭제'),
  }))) return
  if (await run('delete:' + post.id, () => communityClient.deletePost(id.value, post), tr('글을 삭제했어요.'))) await loadPosts()
}
/* 다른 사람의 글·댓글 신고. 서버가 신고한 글을 나에게는 더 보이지 않게 하므로 다시 불러온다 */
const reporting = ref(null)
const SENT = '신고했어요. 이 글은 나에게 더 보이지 않고, 운영자가 확인하면 알림으로 결과를 알려 드려요.'
function openReport(post, comment = null) { reporting.value = { post, comment } }
const sendReport = (reason) => (reporting.value.comment
  ? communityClient.reportComment(id.value, reporting.value.post.id, reporting.value.comment.id, reason)
  : communityClient.report(id.value, reporting.value.post.id, reason))
async function reportSent() {
  const { post, comment } = reporting.value
  reporting.value = null
  error.value = ''
  notice.value = tr(SENT)
  if (comment && open[post.id]) open[post.id] = { ...open[post.id], items: open[post.id].items.filter((item) => item.id !== comment.id) }
  await loadPosts()
}
async function block(author) {
  if (!(await tbConfirm({
    tone: 'destructive',
    title: tr('{name}님을 차단할까요?', { name: author.name || tr('이름 없음') }),
    description: tr('서로의 글과 댓글이 보이지 않고 친구 관계가 끊겨요. 내가 만든 그룹에서도 상대가 빠져요. 차단은 친구 화면에서 풀 수 있지만 끊긴 관계는 돌아오지 않아요.'),
    confirmLabel: tr('차단하기'),
  }))) return
  if (await run('block:' + author.id, () => shareClient.block(author.authorId), tr('{name}님을 차단했어요.', { name: author.name || tr('이름 없음') }))) await loadPosts()
}
async function toggleComments(post) {
  if (open[post.id]) { delete open[post.id]; return }
  open[post.id] = { status: 'loading', items: [] }
  await loadComments(post)
}
async function loadComments(post) {
  try { open[post.id] = { status: 'ready', items: await communityClient.comments(id.value, post.id) } } catch { open[post.id] = { status: 'error', items: [] } }
}
async function reply(post) {
  const text = (replies[post.id] ?? '').trim()
  if (!text || restricted.value) return
  const left = (data) => unsent({ ...data, replies: data.replies.filter((each) => each.id !== post.id || each.text.trim() !== text) })
  if (await run('comment:' + post.id, () => keptDraft.send(() => communityClient.comment(id.value, post.id, text), left))) {
    if (replies[post.id]?.trim() === text) replies[post.id] = ''
    await loadComments(post)
    await loadPosts()
  }
}
const canDelete = (post) => post.authorId === session.userId || isOwner.value
</script>

<template>
  <ShareSignIn v-if="!session.userId" message="커뮤니티는 로그인한 계정끼리 함께해요. 로그인하면 커뮤니티를 찾고 가입할 수 있어요." />
  <p v-else-if="status === 'loading'" class="input-field-help" role="status">{{ tr('커뮤니티를 불러오는 중이에요.') }}</p>
  <section v-else-if="status === 'missing'" class="card">
    <div class="empty-state" role="status"><p>{{ tr('커뮤니티를 찾을 수 없어요. 비공개이거나 없어진 커뮤니티일 수 있어요.') }}</p><button type="button" class="button-secondary" @click="router.push('/community')">{{ tr('커뮤니티 목록으로') }}</button></div>
  </section>
  <section v-else-if="status === 'error'" class="card">
    <div class="empty-state" role="status"><p>{{ tr('커뮤니티를 불러오지 못했어요. 연결을 확인하고 다시 시도해 주세요.') }}</p><button type="button" class="button-secondary" @click="load">{{ tr('다시 시도') }}</button></div>
  </section>
  <template v-else-if="community">
    <RestrictionBanner />
    <SubPageHeader :title="tr('인증 게시판')" :parent="community.title" fallback="/community" :tabs="tabs" />
    <section v-if="!isMember" class="card">
      <div class="empty-state" role="status"><p>{{ tr('게시판 글은 회원만 볼 수 있어요. 커뮤니티 홈에서 가입하면 글을 보고 남길 수 있어요.') }}</p><button type="button" class="button-secondary" @click="router.push({ path: '/community/home', query: { id } })">{{ tr('커뮤니티 홈으로') }}</button></div>
    </section>
    <template v-else>
      <KeptNotice :draft="keptDraft" />
      <form class="card board-compose" @submit.prevent="write">
        <label class="input-field">{{ tr('오늘의 인증') }}<textarea v-model="draft" maxlength="20000" rows="3" :placeholder="tr('오늘 한 일을 남겨 보세요')" :aria-invalid="draftError ? 'true' : undefined" :aria-describedby="draftHelp"></textarea><span :id="draftHelp" class="input-field-help" :data-state="draftError ? 'error' : undefined">{{ draftError || tr('회원에게만 보여요.') }}</span></label>
        <button type="submit" class="primary" v-bind="blocked" :disabled="busy === 'post'" :aria-busy="busy === 'post' ? 'true' : undefined">{{ busy === 'post' ? tr('남기는 중') : tr('인증 남기기') }}</button>
      </form>
      <p v-if="notice" class="input-field-help board-message" data-state="success" role="status">{{ tr(notice) }}</p>
      <p v-if="error" class="input-field-help board-message" data-state="error" role="alert">{{ tr(error) }}</p>

      <p v-if="postStatus === 'loading'" class="input-field-help" role="status">{{ tr('글을 불러오는 중이에요.') }}</p>
      <section v-else-if="postStatus === 'error'" class="card">
        <div class="empty-state" role="status"><p>{{ tr('글을 불러오지 못했어요. 연결을 확인하고 다시 시도해 주세요.') }}</p><button type="button" class="button-secondary" @click="loadPosts">{{ tr('다시 시도') }}</button></div>
      </section>
      <template v-else>
        <section v-for="p in sorted" :id="`post-${p.id}`" :key="p.id" class="card feed-post board-post">
          <div class="board-author"><b>{{ p.name || tr('이름 없음') }}</b><time class="figure">{{ localTime(p.createdAt) }}</time></div>
          <p><RichText :text="p.body" /></p>
          <div class="board-actions">
            <button type="button" class="button-secondary" :disabled="!!busy" @click="toggleLike(p)">{{ p.liked ? tr('좋아요 취소') : tr('좋아요') }} <span class="figure">{{ p.likes }}</span></button>
            <button type="button" class="button-secondary" :aria-expanded="!!open[p.id]" @click="toggleComments(p)">{{ tr('댓글') }} <span class="figure">{{ p.comments }}</span></button>
            <button v-if="canDelete(p)" type="button" class="button-secondary" :disabled="!!busy" @click="remove(p)">{{ tr('삭제') }}</button>
            <button v-if="p.authorId !== session.userId" type="button" class="button-text" :disabled="!!busy" @click="openReport(p)">{{ tr('신고') }}</button>
            <button v-if="p.authorId !== session.userId" type="button" class="button-text" :disabled="!!busy" @click="block(p)">{{ tr('차단') }}</button>
          </div>
          <p v-if="p.hiddenAt" class="input-field-help">{{ tr('신고가 들어와 운영자가 확인하는 동안 다른 사람에게 보이지 않아요. 길어도 30일이에요.') }}</p>
          <div v-if="open[p.id]" class="board-comments">
            <p v-if="open[p.id].status === 'loading'" class="input-field-help" role="status">{{ tr('댓글을 불러오는 중이에요.') }}</p>
            <p v-else-if="open[p.id].status === 'error'" class="input-field-help" data-state="error" role="alert">{{ tr('댓글을 불러오지 못했어요. 댓글 버튼을 다시 눌러 주세요.') }}</p>
            <div v-for="c in open[p.id].items" :key="c.id" class="event"><span class="board-name"><b>{{ c.name || tr('이름 없음') }}</b><small>{{ c.body }}</small></span><button v-if="c.authorId !== session.userId" type="button" class="button-text" :aria-label="tr('{name}님의 댓글 신고', { name: c.name || tr('이름 없음') })" @click="openReport(p, c)">{{ tr('신고') }}</button></div>
            <p v-if="open[p.id].status === 'ready' && !open[p.id].items.length" class="input-field-help">{{ tr('아직 댓글이 없어요.') }}</p>
            <form class="board-reply" @submit.prevent="reply(p)">
              <label class="input-field">{{ tr('댓글') }}<input v-model="replies[p.id]" maxlength="20000" :placeholder="tr('응원 한마디를 남겨 보세요')" /></label>
              <button type="submit" class="button-secondary" v-bind="blocked" :disabled="!!busy">{{ tr('댓글 남기기') }}</button>
            </form>
          </div>
        </section>
        <p v-if="!sorted.length" class="empty-state">{{ tr('아직 남긴 인증 글이 없어요. 위에서 첫 인증을 남겨 보세요.') }}</p>
      </template>
    </template>
    <ReportModal v-if="reporting" :title="reporting.comment ? tr('댓글 신고') : tr('글 신고')" :quote="(reporting.comment ?? reporting.post).body" :note="tr('이 글과 쓴 사람, 신고 사유를 운영자에게 보내요. 쓴 사람에게는 누가 신고했는지 알리지 않아요.')" :submit="sendReport" @close="reporting = null" @sent="reportSent" />
  </template>
</template>

<style scoped>
.board-compose { display: grid; gap: var(--space-lg); margin-bottom: var(--space-xl); }
.board-compose .primary { justify-self: start; }
.board-message { margin: 0 0 var(--space-lg); }
.board-post { margin-bottom: var(--space-xl); }
.board-author { display: flex; flex-wrap: wrap; gap: var(--space-md); align-items: baseline; }
.board-author time { font-size: var(--type-caption-size); color: var(--color-muted); }
.board-actions { display: flex; flex-wrap: wrap; gap: var(--space-md); }
.board-comments { margin-top: var(--space-lg); }
.board-name { flex: 1; min-width: 0; }
.board-reply { display: flex; flex-wrap: wrap; gap: var(--space-md); align-items: flex-end; margin-top: var(--space-lg); }
.board-reply .input-field { flex: 1 1 200px; min-width: 0; }
</style>
