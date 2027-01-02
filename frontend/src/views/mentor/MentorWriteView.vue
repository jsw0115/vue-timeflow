<script setup>
// 선배 질문·팁 쓰기와 고치기(/mentors/write, ?kind=tip, ?id=글). 입력은 이 화면에만 두고 계정이 바뀌면 비운다. 로그인이 만료될 때만 같은 계정에 보관한다.
import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { apiRequest } from '../../features/auth/apiRequest.js'
import { inApp, onDesktop, session } from '../../features/auth/session.js'
import { useRestriction } from '../../features/community/restriction.mjs'
import { JOB_GROUPS, TOPICS, createMentorClient, mentorErrorText, staleError } from '../../features/mentor/mentorClient.mjs'
import { confirmContact } from '../../features/mentor/mentorContent.mjs'
import { useKeptDraft } from '../../features/records/useKeptDraft.mjs'
import { tr } from '../../store/locale'
import { tbConfirm } from '../../design-system/components/tbConfirm.js'
import TbButton from '../../design-system/components/TbButton.vue'
import TbField from '../../design-system/components/TbField.vue'
import TbPageHeader from '../../design-system/components/TbPageHeader.vue'
import TbStateView from '../../design-system/components/TbStateView.vue'
import RestrictionBanner from '../../components/community/RestrictionBanner.vue'
import KeptNotice from '../../components/KeptNotice.vue'
import MentorRules from '../../components/mentor/MentorRules.vue'

const client = createMentorClient({ request: apiRequest })
const route = useRoute()
const router = useRouter()
const { restricted, blocked } = useRestriction()
let turn = 0 // 대상 글이나 계정이 바뀔 때마다 올려 늦은 응답을 버린다
let lookup = 0
let timer
const els = {} // 포커스를 보낼 입력 칸
// 새 탭은 웹에서만 연다. 데스크톱 껍데기는 앱 주소의 새 창을 막아, 같은 창에서 이탈 확인을 거친다
const newTab = !inApp && !onDesktop

const editId = computed(() => (route.path === '/mentors/write' && route.query.id ? String(route.query.id) : ''))
const blank = () => ({ kind: route.query.kind === 'tip' ? 'TIP' : 'QUESTION', title: '', body: '', topic: '', jobGroup: '', anonymous: false, version: 0 })
const draft = reactive(blank())
const saved = ref(JSON.stringify(draft))
const me = ref(null)
const state = ref('loading') // loading · ready · missing · error
const sending = ref(false)
const tried = ref(false)
const failure = ref('')
const conflict = ref(false)
const similar = ref([])

const tip = computed(() => draft.kind === 'TIP')
const refused = computed(() => tip.value && me.value?.state !== 'verified')
const dirty = computed(() => JSON.stringify(draft) !== saved.value)
const title = computed(() => (editId.value ? (tip.value ? tr('팁 고치기') : tr('질문 고치기')) : tip.value ? tr('팁 쓰기') : tr('질문하기')))
const problems = computed(() => ({
  title: draft.title.trim() ? '' : '제목을 써 주세요.',
  body: draft.body.trim() ? '' : '본문을 써 주세요.',
  topic: draft.topic ? '' : '주제를 골라 주세요.',
  jobGroup: draft.jobGroup ? '' : '직무를 골라 주세요.',
}))
const errorOf = (key) => (tried.value && problems.value[key] ? tr(problems.value[key]) : undefined)

async function load() {
  const mine = turn
  const id = editId.value
  state.value = 'loading'
  failure.value = ''
  conflict.value = false
  try {
    const [who, post] = await Promise.all([client.me(), id ? client.post(id) : null])
    if (mine !== turn) return
    me.value = who
    if (post && (!post.mine || post.deleted)) { state.value = 'missing'; return }
    if (post) Object.assign(draft, { kind: post.kind, title: post.title, body: post.body, topic: post.topic, jobGroup: post.jobGroup, version: post.version })
    saved.value = JSON.stringify(draft)
    state.value = 'ready'
  } catch (error) {
    if (mine === turn) state.value = error.status === 404 ? 'missing' : 'error'
  }
}
async function focusOn(name) {
  await nextTick()
  els[name]?.focus?.()
}
async function agreed() {
  me.value.rulesAgreed = true
  await focusOn('title')
}
async function submit() {
  if (sending.value || conflict.value || restricted.value) return
  tried.value = true
  failure.value = ''
  const invalid = ['title', 'topic', 'jobGroup', 'body'].find((key) => problems.value[key]) // 화면 순서
  if (invalid) return focusOn(invalid)
  const mine = turn
  const id = editId.value
  const sent = { ...draft, title: draft.title.trim(), body: draft.body.trim() }
  if (!(await confirmContact(tbConfirm, tr, sent.title, sent.body)) || mine !== turn || sending.value) return
  sending.value = true
  try {
    const post = await keptDraft.send(() => (id ? client.edit(id, sent) : client.write(sent)))
    if (mine !== turn) return
    // 이동하기 전에 저장된 것으로 두어야 이탈 확인이 뜨지 않는다
    saved.value = JSON.stringify(draft)
    await router.push(`/mentors/${sent.kind === 'TIP' ? 'tips' : 'questions'}/${post.id}`)
  } catch (error) {
    if (mine !== turn) return
    if (id && staleError(error)) conflict.value = true
    else failure.value = mentorErrorText(error)
  } finally {
    if (mine === turn) sending.value = false
  }
}

watch(() => draft.title, (value) => {
  clearTimeout(timer)
  const mine = ++lookup
  if (editId.value || tip.value || !value.trim()) { similar.value = []; return }
  timer = setTimeout(async () => {
    try {
      const found = await client.similar(value)
      if (mine === lookup) similar.value = found.slice(0, 5)
    } catch { /* 추천이 없어도 글은 쓸 수 있다 */ }
  }, 300)
})
watch([() => session.userId, () => (route.path === '/mentors/write' ? `${route.query.id ?? ''}|${route.query.kind ?? ''}` : null)], ([userId, key], old) => {
  if (key === null && userId === old?.[0]) return
  turn++
  Object.assign(draft, blank())
  saved.value = JSON.stringify(draft)
  me.value = null
  similar.value = []
  sending.value = tried.value = false
  failure.value = ''
  state.value = 'loading'
  if (userId && key !== null) void load()
}, { immediate: true })

// 로그인이 만료되면 쓰던 글을 보관했다가 같은 계정으로 다시 로그인하면 채운다(DEC-341~343)
const keptDraft = useKeptDraft('mentorpost', {
  id: () => editId.value || null,
  path: () => '/mentors/write' + (editId.value ? '?id=' + encodeURIComponent(editId.value) : tip.value ? '?kind=tip' : ''),
  label: () => draft.title.trim() || tr('제목 없음'),
  read() {
    const { version, ...data } = draft
    return dirty.value ? { data, base: editId.value ? { version } : null } : null
  },
  ready: () => ['missing', 'ready'].includes(state.value),
  fill({ path, data, base }) {
    if (path !== keptDraft.path()) return false
    if (state.value === 'missing' || refused.value) return 'gone'
    const latest = draft.version
    Object.assign(draft, data)
    if (!dirty.value) return 'saved'
    // 그사이 바뀐 글은 처음 본 version을 두고, 최신 내용을 불러올 때까지 저장을 막는다
    if (base) draft.version = base.version
    conflict.value = draft.version !== latest
    return true
  },
  guard: true,
})
onBeforeUnmount(() => {
  turn++ // 떠난 뒤의 늦은 응답이 화면을 옮기지 않게
  clearTimeout(timer)
})
</script>

<template>
  <div class="mnt">
    <TbPageHeader :title="title" />
    <RestrictionBanner />

    <TbStateView v-if="!session.userId" state="login" :title="tr('로그인하면 질문을 쓸 수 있어요')" :action="{ label: tr('로그인'), to: '/auth/login' }" />
    <TbStateView v-else-if="state === 'loading'" state="loading" :title="tr('글쓰기 상태를 불러오는 중이에요')" />
    <TbStateView v-else-if="state === 'missing'" state="empty" :title="tr('고칠 수 없는 글이에요')" :action="{ label: tr('목록으로'), to: '/mentors' }" />
    <TbStateView v-else-if="state === 'error'" state="error" :title="tr('글쓰기 상태를 불러오지 못했어요')" :action="{ label: tr('다시 시도'), onClick: load }" />
    <TbStateView v-else-if="refused" state="forbidden" :title="tr('팁은 인증 선배만 쓸 수 있어요')" :action="{ label: tr('선배 되기'), to: '/mentors/me' }" />
    <MentorRules v-else-if="!me.rulesAgreed" @agreed="agreed" />
    <form v-else class="mnt-form" novalidate @submit.prevent="submit">
      <KeptNotice :draft="keptDraft" />
      <TbField v-slot="{ id, describedby, invalid }" :label="tr('제목')" :error="errorOf('title')" required>
        <input :id="id" :ref="(el) => { els.title = el }" v-model="draft.title" :readonly="sending" type="text" maxlength="100" :aria-describedby="describedby" :aria-invalid="invalid ? 'true' : undefined" />
      </TbField>
      <div v-if="similar.length" class="mnt-card" role="status">
        <p>{{ newTab ? tr('비슷한 질문이 있어요. 새 탭에서 열려요.') : tr('비슷한 질문이 있어요') }}</p>
        <ul class="mnt-list">
          <li v-for="item in similar" :key="item.id"><RouterLink class="mnt-link" :to="`/mentors/questions/${item.id}`" :target="newTab ? '_blank' : undefined" :rel="newTab ? 'opener' : undefined">{{ item.title }} · {{ tr('답변 {n}', { n: item.answerCount }) }}</RouterLink></li>
        </ul>
      </div>
      <TbField v-slot="{ id, describedby, invalid }" :label="tr('주제')" :error="errorOf('topic')" required>
        <select :id="id" :ref="(el) => { els.topic = el }" v-model="draft.topic" :disabled="sending" :aria-describedby="describedby" :aria-invalid="invalid ? 'true' : undefined">
          <option value="" disabled>{{ tr('골라 주세요') }}</option>
          <option v-for="value in TOPICS" :key="value" :value="value">{{ tr(value) }}</option>
        </select>
      </TbField>
      <TbField v-slot="{ id, describedby, invalid }" :label="tr('직무')" :error="errorOf('jobGroup')" required>
        <select :id="id" :ref="(el) => { els.jobGroup = el }" v-model="draft.jobGroup" :disabled="sending" :aria-describedby="describedby" :aria-invalid="invalid ? 'true' : undefined">
          <option value="" disabled>{{ tr('골라 주세요') }}</option>
          <option v-for="value in JOB_GROUPS" :key="value" :value="value">{{ tr(value) }}</option>
        </select>
      </TbField>
      <TbField v-slot="{ id, describedby, invalid }" :label="tr('본문')" :help="tr('5,000자까지 쓸 수 있어요. 연락처와 회사 기밀은 쓰지 마세요.')" :error="errorOf('body')" required>
        <textarea :id="id" :ref="(el) => { els.body = el }" v-model="draft.body" :readonly="sending" rows="10" maxlength="5000" :aria-describedby="describedby" :aria-invalid="invalid ? 'true' : undefined"></textarea>
      </TbField>
      <label v-if="!tip && !editId" class="mnt-check"><input v-model="draft.anonymous" type="checkbox" :disabled="sending" />{{ tr('익명으로 묻기') }}</label>
      <div v-if="conflict" class="mnt-card" role="alert">
        <p class="mnt-error">{{ tr('다른 곳에서 글이 바뀌어 저장하지 않았어요. 불러오면 지금 입력은 지워지니 필요한 글은 먼저 복사해 두세요.') }}</p>
        <TbButton @click="load">{{ tr('최신 내용 불러오기') }}</TbButton>
      </div>
      <p v-if="failure" class="mnt-error" role="alert">{{ tr(failure) }}</p>
      <TbButton type="submit" variant="primary" :loading="sending" :disabled="conflict || restricted" :disabled-reason="tr('최신 내용을 불러온 뒤 저장할 수 있어요.')" v-bind="blocked">{{ editId ? tr('저장') : tr('글 올리기') }}</TbButton>
    </form>
  </div>
</template>

<style src="../../features/mentor/mentor.css"></style>
