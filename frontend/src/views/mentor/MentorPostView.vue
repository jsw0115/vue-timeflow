<script setup>
// 선배 질문·팁 상세(/mentors/questions/:id, /mentors/tips/:id): 답변·댓글 쓰기, 채택, 도움됐어요, 신고. 권한은 서버가 정한다.
import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { apiRequest } from '../../features/auth/apiRequest.js'
import { session } from '../../features/auth/session.js'
import { useRestriction } from '../../features/community/restriction.mjs'
import { createMentorClient, mentorErrorText, staleError } from '../../features/mentor/mentorClient.mjs'
import { LEGAL_NOTE, PERSONAL_NOTE, confirmContact } from '../../features/mentor/mentorContent.mjs'
import { relativeTimeIn } from '../../features/notifications/notificationClient.mjs'
import { useKeptDraft } from '../../features/records/useKeptDraft.mjs'
import { bodyLocale, tr } from '../../store/locale'
import { tbConfirm } from '../../design-system/components/tbConfirm.js'
import TbBadge from '../../design-system/components/TbBadge.vue'
import TbButton from '../../design-system/components/TbButton.vue'
import TbField from '../../design-system/components/TbField.vue'
import TbPageHeader from '../../design-system/components/TbPageHeader.vue'
import TbStateView from '../../design-system/components/TbStateView.vue'
import RestrictionBanner from '../../components/community/RestrictionBanner.vue'
import KeptNotice from '../../components/KeptNotice.vue'
import MentorAuthor from '../../components/mentor/MentorAuthor.vue'
import MentorReport from '../../components/mentor/MentorReport.vue'
import MentorRules from '../../components/mentor/MentorRules.vue'

const client = createMentorClient({ request: apiRequest })
const route = useRoute()
const router = useRouter()
const { restricted, blocked } = useRestriction()
let turn = 0 // 글이나 계정이 바뀔 때마다 올려 늦은 응답을 버린다

const postId = computed(() => (route.path.startsWith('/mentors/') ? route.params.id : undefined))
const post = ref(null)
const state = ref('loading') // loading · ready · missing · error
const me = ref(null)
const meFailed = ref(false)
const busy = ref(false)
const failure = reactive({ at: '', text: '' }) // 실패 안내는 누른 자리에 보인다
const draft = reactive({ kind: 'ANSWER', body: '' })
const editing = ref(null) // { id, body, original, version, kind }
const lost = ref([]) // 쓸 자리가 사라진 입력. 복사할 수 있게 화면에 남긴다
const lostReason = ref('') // 옮겨 둘 때의 서버 안내. 뒤의 실패와 섞지 않는다
const unseen = ref(false) // 저장은 됐는데 다시 읽지 못했다
const els = {} // 포커스를 보낼 요소. 템플릿에서 넣을 수 있게 객체에 담는다

const question = computed(() => post.value?.kind === 'QUESTION')
const verified = computed(() => me.value?.state === 'verified')
const canAnswer = computed(() => verified.value && question.value && !post.value.mine)
const replyKind = computed(() => (canAnswer.value ? draft.kind : 'COMMENT'))
const answers = computed(() => post.value.replies.filter((reply) => reply.kind === 'ANSWER'))
const comments = computed(() => post.value.replies.filter((reply) => reply.kind === 'COMMENT'))
const sections = computed(() => [
  ...(question.value ? [{ id: 'ANSWER', title: tr('답변 {n}', { n: answers.value.length }), list: answers.value, empty: tr('아직 답변이 없어요') }] : []),
  { id: 'COMMENT', title: tr('댓글 {n}', { n: comments.value.length }), list: comments.value, empty: tr('아직 댓글이 없어요') },
])
/** 채택했는데 그 답변이 차단·숨김으로 안 보인다. 질문자가 풀 수 있어야 한다. */
const hiddenAccepted = computed(() => post.value.mine && post.value.solved && !post.value.deleted && !answers.value.some((reply) => reply.accepted))
const title = computed(() => (!post.value ? (route.path.startsWith('/mentors/tips/') ? tr('선배 팁') : tr('선배 질문')) : post.value.deleted ? tr('작성자가 지운 질문') : post.value.title))
const when = (value) => relativeTimeIn(value, bodyLocale.value)
const canEdit = (reply) => reply.mine && !post.value.deleted && !!me.value?.rulesAgreed && (reply.kind === 'COMMENT' || verified.value)

function dropLost() {
  lost.value = []
  lostReason.value = ''
}
async function focusOn(name) {
  await nextTick()
  els[name]?.focus?.()
}
/** 다시 읽은 글(볼 수 없으면 null)에 쓰던 칸이 없으면 입력을 옮겨 둔다. */
function rescue(next) {
  const kept = []
  const target = editing.value
  if (target && !next?.replies.some((reply) => reply.id === target.id)) {
    if (target.body !== target.original) kept.push(target.body)
    editing.value = null
  }
  if ((!next || next.deleted) && draft.body.trim()) {
    kept.push(draft.body)
    draft.body = ''
  }
  if (!kept.length) return
  lost.value = [...lost.value, ...kept]
  lostReason.value = failure.text || lostReason.value
  failure.at = failure.text = ''
  void focusOn('lost')
}
async function clearLost() {
  dropLost()
  await focusOn('head-COMMENT')
}
async function reload() {
  await load(true)
  await focusOn('head-COMMENT')
}
/** 누른 자리(글·답글)가 화면에 없는 실패는 아래 한 곳에 보인다. */
const looseFailure = computed(() => !!failure.text && !!post.value && failure.at !== 'post' && failure.at !== post.value.id && !post.value.replies.some((reply) => reply.id === failure.at))
/** silent 다시 읽기가 실패하면 false다. */
async function load(silent = false) {
  const mine = turn
  if (!silent) state.value = 'loading'
  try {
    const next = await client.post(postId.value)
    if (mine !== turn) return true
    rescue(next)
    post.value = next
    state.value = 'ready'
    unseen.value = false
  } catch (error) {
    if (mine !== turn) return true
    if (error.status === 404) {
      rescue(null)
      state.value = 'missing'
    } else if (!silent) state.value = 'error'
    // 쓰고 난 뒤의 조용한 다시 읽기가 실패하면 보던 글을 그대로 둔다
    else return false
  }
  return true
}
/** 쓰기에 성공한 뒤의 다시 읽기. 실패하면 반영됐다는 것을 따로 알린다. */
async function refresh() {
  if (!(await load(true))) unseen.value = true
}
async function loadMe() {
  const mine = turn
  meFailed.value = false
  try {
    const next = await client.me()
    if (mine === turn) me.value = next
  } catch {
    if (mine === turn) meFailed.value = true
  }
}

function fail(at, error) {
  failure.at = at
  failure.text = staleError(error) ? '다른 곳에서 먼저 바꿨어요. 입력한 글은 복사해 두고 다시 고쳐 주세요.' : mentorErrorText(error)
}
/** 쓰기 하나를 보내고 글을 다시 읽는다. 겹쳐 누르면 무시한다. */
async function act(at, run, done) {
  if (busy.value) return
  const mine = turn
  busy.value = true
  failure.at = failure.text = ''
  try {
    const result = await run()
    if (mine !== turn) return
    await done?.(result)
  } catch (error) {
    if (mine !== turn) return
    fail(at, error)
    // 자격·규칙·글이 그새 바뀌었을 수 있다. 입력은 남는다
    if ([403, 404, 409].includes(error.status)) await Promise.all([loadMe(), load(true)])
  } finally {
    if (mine === turn) busy.value = false
  }
}

async function send() {
  const body = draft.body.trim()
  const kind = replyKind.value
  const mine = turn
  if (!body || busy.value || restricted.value || !(await confirmContact(tbConfirm, tr, body)) || mine !== turn) return
  await act('form', () => keptDraft.send(() => client.reply(post.value.id, { kind, body }), (data) => unsent({ ...data, body: data.body.trim() === body ? '' : data.body })), () => { draft.body = ''; return refresh() })
}
async function startEdit(reply) {
  editing.value = { id: reply.id, kind: reply.kind, body: reply.body, original: reply.body, version: reply.version }
  await focusOn('edit')
}
async function cancelEdit() {
  const { id } = editing.value
  editing.value = null
  await focusOn(`reply-${id}`)
}
async function agreed() {
  me.value.rulesAgreed = true
  await focusOn('body')
}
async function saveEdit() {
  const target = editing.value
  const body = target.body.trim()
  const mine = turn
  if (!body || busy.value || restricted.value || !(await confirmContact(tbConfirm, tr, body)) || mine !== turn) return
  const left = (data) => unsent({ ...data, editing: data.editing?.id === target.id && data.editing.body.trim() === body ? null : data.editing })
  await act(target.id, () => keptDraft.send(() => client.editReply(target.id, { body, version: target.version }), left), async () => {
    editing.value = null
    await refresh()
    await focusOn(`reply-${target.id}`)
  })
}
async function removeReply(reply) {
  const mine = turn
  const agreed = await tbConfirm({ tone: 'destructive', title: reply.kind === 'ANSWER' ? tr('답변을 지울까요?') : tr('댓글을 지울까요?'), description: reply.accepted ? tr('채택도 풀려요. 되돌릴 수 없어요.') : tr('되돌릴 수 없어요.'), confirmLabel: tr('삭제') })
  if (!agreed || mine !== turn) return
  await act(reply.id, () => client.removeReply(reply.id), async () => {
    if (editing.value?.id === reply.id) editing.value = null
    await refresh()
    await focusOn(`head-${reply.kind}`)
  })
}
async function removePost() {
  const mine = turn
  const tip = !question.value
  const agreed = await tbConfirm({ tone: 'destructive', title: tip ? tr('팁을 지울까요?') : tr('질문을 지울까요?'), description: !tip && answers.value.length ? tr('제목과 본문이 지워지고 답변은 남아요. 되돌릴 수 없어요.') : tr('되돌릴 수 없어요.'), confirmLabel: tr('삭제') })
  if (!agreed || mine !== turn) return
  await act('post', () => client.remove(post.value.id), () => {
    draft.body = ''
    editing.value = null
    dropLost()
    return router.push(tip ? '/mentors?tab=tip' : '/mentors')
  })
}
const accept = (replyId) => act(replyId ?? 'post', () => client.accept(post.value.id, replyId), (next) => { rescue(next); post.value = next })
/** target은 팁(글) 또는 답변이다. */
const helpful = (kind, target) => act(target.id, () => client.helpful(kind, target.id, !target.helped), (result) => Object.assign(target, result))

watch([() => session.userId, postId], ([userId, id], old) => {
  // 다른 화면으로 떠날 때는 비우지 않는다
  if (!id && userId === old?.[0]) return
  turn++
  post.value = me.value = editing.value = null
  state.value = 'loading'
  busy.value = meFailed.value = unseen.value = false
  dropLost()
  failure.at = failure.text = draft.body = ''
  draft.kind = 'ANSWER'
  if (userId && id) { void load(); void loadMe() }
}, { immediate: true })

// 로그인이 만료되면 새 답글과 고치던 답글을 한 항목으로 보관했다가 같은 계정으로 다시 로그인하면 채운다(DEC-341~343)
const unsent = (data) => (data.body.trim() || data.editing || data.lost.length ? data : null)
const keptDraft = useKeptDraft('mentorreply', {
  id: () => null,
  path: () => route.path,
  label: () => [draft.body, editing.value?.body ?? '', ...lost.value].map((text) => text.trim()).find(Boolean)?.slice(0, 40) ?? tr('제목 없음'),
  read() {
    const edit = editing.value
    const data = unsent({ kind: replyKind.value, body: draft.body, editing: edit && edit.body !== edit.original ? { id: edit.id, body: edit.body, version: edit.version } : null, lost: lost.value })
    return data && { data }
  },
  ready: () => state.value === 'missing' || (state.value === 'ready' && !!me.value),
  fill({ path, data }) {
    if (path !== route.path) return false
    if (state.value === 'missing' || post.value.deleted) return 'gone'
    const { editing: edit } = data, reply = edit && post.value.replies.find((each) => each.id === edit.id)
    Object.assign(draft, { kind: data.kind, body: data.body })
    lost.value = edit && !reply ? [...data.lost, edit.body] : data.lost
    // 그사이 바뀐 답글은 처음 본 version으로 보내 서버가 겹침을 알린다
    editing.value = reply && reply.body !== edit.body ? { ...edit, kind: reply.kind, original: reply.body } : null
    return keptDraft.typed() ? true : 'saved'
  },
  guard: true,
})
onBeforeUnmount(() => {
  turn++ // 떠난 뒤의 늦은 응답이 화면을 옮기지 않게
})
</script>

<template>
  <div class="mnt">
    <TbPageHeader :title="title" />
    <RestrictionBanner />

    <KeptNotice :draft="keptDraft" />
    <div v-if="session.userId && lost.length" :ref="(el) => { els.lost = el }" class="card mnt-form" role="alert" tabindex="-1">
      <p v-if="lostReason" class="mnt-error">{{ tr(lostReason) }}</p>
      <p>{{ tr('글을 쓸 자리가 없어졌어요. 필요하면 아래 글을 복사해 두세요.') }}</p>
      <TbField v-for="(text, n) in lost" :key="n" v-slot="{ id }" :label="tr('쓰던 글')">
        <textarea :id="id" :value="text" rows="4" readonly></textarea>
      </TbField>
      <TbButton variant="ghost" @click="clearLost">{{ tr('지우기') }}</TbButton>
    </div>

    <TbStateView v-if="!session.userId" state="login" :title="tr('로그인하면 선배의 팁과 질문을 볼 수 있어요')" :action="{ label: tr('로그인'), to: '/auth/login' }" />
    <TbStateView v-else-if="state === 'loading'" state="loading" :title="tr('글을 불러오는 중이에요')" />
    <TbStateView v-else-if="state === 'missing'" state="empty" :title="tr('지워졌거나 볼 수 없는 글이에요')" :action="{ label: tr('목록으로'), to: '/mentors' }" />
    <TbStateView v-else-if="state === 'error'" state="error" :title="tr('글을 불러오지 못했어요')" :action="{ label: tr('다시 시도'), onClick: () => load() }" />
    <template v-else>
      <article class="mnt-card">
        <div class="mnt-row mnt-meta">
          <MentorAuthor :author="post.author" />
          <span>· {{ tr(post.topic) }} · {{ tr(post.jobGroup) }} · {{ when(post.createdAt) }}</span>
          <span v-if="post.edited">· {{ tr('수정됨') }}</span>
          <span v-if="post.mine && post.author.kind === 'anonymous'">· {{ tr('내 질문') }}</span>
        </div>
        <p v-if="post.hiddenAt" class="mnt-meta">{{ tr('운영자가 확인하는 동안 다른 사람에게 보이지 않아요.') }}</p>
        <p v-if="!post.deleted" class="mnt-body">{{ post.body }}</p>
        <div class="mnt-row">
          <template v-if="!question">
            <span v-if="post.mine">{{ tr('도움됐어요 {n}', { n: post.helpfulCount }) }}</span>
            <TbButton v-else :icon="post.helped ? 'success' : undefined" :aria-pressed="String(post.helped)" @click="helpful('TIP', post)">{{ tr('도움됐어요 {n}', { n: post.helpfulCount }) }}</TbButton>
          </template>
          <template v-if="post.mine && !post.deleted">
            <TbButton v-if="question || verified" variant="ghost" :to="`/mentors/write?id=${post.id}`" :disabled="restricted" v-bind="blocked">{{ tr('수정') }}</TbButton>
            <TbButton variant="ghost" icon="trash" @click="removePost">{{ tr('삭제') }}</TbButton>
          </template>
          <MentorReport v-if="!post.mine && !post.deleted" :key="post.id" target-kind="POST" :target-id="post.id" />
        </div>
        <p v-if="failure.at === 'post' || failure.at === post.id" class="mnt-error" role="alert">{{ tr(failure.text) }}</p>
      </article>

      <div v-if="hiddenAccepted" class="mnt-card">
        <p>{{ tr('채택한 답변이 지금은 보이지 않아요. 채택을 풀거나 다른 답변을 고를 수 있어요.') }}</p>
        <TbButton :loading="busy" @click="accept(null)">{{ tr('채택 풀기') }}</TbButton>
      </div>

      <section v-for="section in sections" :key="section.id" class="mnt-section">
        <h2 :ref="(el) => { els[`head-${section.id}`] = el }" tabindex="-1">{{ section.title }}</h2>
        <p v-if="!section.list.length" class="mnt-meta">{{ section.empty }}</p>
        <ul v-else class="mnt-cards">
          <li v-for="reply in section.list" :key="reply.id" :ref="(el) => { els[`reply-${reply.id}`] = el }" class="card mnt-card" tabindex="-1">
            <TbBadge v-if="reply.accepted" variant="status" tone="success" :label="tr('채택')" />
            <div class="mnt-row mnt-meta">
              <MentorAuthor :author="reply.author" />
              <span>· {{ when(reply.createdAt) }}</span>
              <span v-if="reply.edited">· {{ tr('수정됨') }}</span>
            </div>
            <p v-if="reply.hiddenAt" class="mnt-meta">{{ tr('운영자가 확인하는 동안 다른 사람에게 보이지 않아요.') }}</p>
            <form v-if="editing && editing.id === reply.id" class="mnt-form" @submit.prevent="saveEdit">
              <TbField v-slot="{ id }" :label="tr('고칠 내용')">
                <textarea :id="id" :ref="(el) => { els.edit = el }" v-model="editing.body" rows="5" :maxlength="reply.kind === 'ANSWER' ? 5000 : 1000" :readonly="busy"></textarea>
              </TbField>
              <div class="mnt-row">
                <TbButton type="submit" :loading="busy" :disabled="restricted" v-bind="blocked">{{ tr('저장') }}</TbButton>
                <TbButton variant="ghost" @click="cancelEdit">{{ tr('그만두기') }}</TbButton>
              </div>
            </form>
            <p v-else class="mnt-body">{{ reply.body }}</p>
            <template v-if="reply.kind === 'ANSWER'">
              <p class="mnt-meta">{{ tr(PERSONAL_NOTE) }}</p>
              <p v-if="post.topic === '법률·세무'" class="mnt-meta">{{ tr(LEGAL_NOTE) }}</p>
            </template>
            <div class="mnt-row">
              <template v-if="reply.kind === 'ANSWER'">
                <span v-if="reply.mine">{{ tr('도움됐어요 {n}', { n: reply.helpfulCount }) }}</span>
                <TbButton v-else :icon="reply.helped ? 'success' : undefined" :aria-pressed="String(reply.helped)" @click="helpful('ANSWER', reply)">{{ tr('도움됐어요 {n}', { n: reply.helpfulCount }) }}</TbButton>
                <template v-if="post.mine && !post.deleted">
                  <TbButton variant="ghost" @click="accept(reply.accepted ? null : reply.id)">{{ reply.accepted ? tr('채택 풀기') : tr('채택하기') }}</TbButton>
                </template>
              </template>
              <TbButton v-if="canEdit(reply) && !editing" variant="ghost" :disabled="restricted" v-bind="blocked" @click="startEdit(reply)">{{ tr('수정') }}</TbButton>
              <TbButton v-if="reply.mine" variant="ghost" icon="trash" @click="removeReply(reply)">{{ tr('삭제') }}</TbButton>
              <MentorReport v-else :key="reply.id" target-kind="REPLY" :target-id="reply.id" />
            </div>
            <p v-if="failure.at === reply.id" class="mnt-error" role="alert">{{ tr(failure.text) }}</p>
          </li>
        </ul>
      </section>

      <template v-if="!post.deleted">
        <TbStateView v-if="meFailed && !me" state="error" :title="tr('글쓰기 상태를 불러오지 못했어요')" :action="{ label: tr('다시 시도'), onClick: loadMe }" />
        <TbStateView v-else-if="!me" state="loading" :title="tr('글쓰기 상태를 불러오는 중이에요')" />
        <MentorRules v-else-if="!me.rulesAgreed" @agreed="agreed" />
        <form v-else class="mnt-form" @submit.prevent="send">
          <fieldset v-if="canAnswer" class="mnt-group">
            <legend>{{ tr('쓸 글') }}</legend>
            <label class="mnt-check"><input v-model="draft.kind" type="radio" name="mentor-reply-kind" value="ANSWER" />{{ tr('답변 쓰기') }}</label>
            <label class="mnt-check"><input v-model="draft.kind" type="radio" name="mentor-reply-kind" value="COMMENT" />{{ tr('댓글 쓰기') }}</label>
          </fieldset>
          <p v-else-if="question && !post.mine" class="mnt-meta">{{ tr('답변은 인증 선배가 쓸 수 있어요.') }}</p>
          <TbField v-slot="{ id }" :label="replyKind === 'ANSWER' ? tr('답변 본문') : tr('댓글 내용')">
            <textarea :id="id" :ref="(el) => { els.body = el }" v-model="draft.body" :rows="replyKind === 'ANSWER' ? 6 : 3" :maxlength="replyKind === 'ANSWER' ? 5000 : 1000" :readonly="busy"></textarea>
          </TbField>
          <TbButton type="submit" variant="primary" :loading="busy" :disabled="!draft.body.trim() || restricted" :disabled-reason="tr('내용을 써 주세요.')" v-bind="blocked">{{ replyKind === 'ANSWER' ? tr('답변 올리기') : tr('댓글 올리기') }}</TbButton>
        </form>
      </template>
      <!-- 폼이 사라져도 보이도록 폼 바깥에 둔다 -->
      <p v-if="looseFailure" class="mnt-error" role="alert">{{ tr(failure.text) }}</p>
      <div v-if="unseen" class="mnt-row" role="status">
        <span>{{ tr('반영했어요. 글을 다시 불러오지 못해 화면에는 아직 보이지 않아요.') }}</span>
        <TbButton variant="ghost" @click="reload">{{ tr('다시 불러오기') }}</TbButton>
      </div>
    </template>
  </div>
</template>

<style src="../../features/mentor/mentor.css"></style>
