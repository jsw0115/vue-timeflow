<script setup>
// 선배 팁·질문 목록(/mentors): 탭, 검색, 주제·직무·정렬, 더 보기. 거르기와 정렬은 서버가 한다.
import { computed, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { apiRequest } from '../../features/auth/apiRequest.js'
import { session } from '../../features/auth/session.js'
import { useRestriction } from '../../features/community/restriction.mjs'
import { JOB_GROUPS, TOPICS, createMentorClient } from '../../features/mentor/mentorClient.mjs'
import { authorLabel } from '../../features/mentor/mentorContent.mjs'
import { tr } from '../../store/locale'
import TbButton from '../../design-system/components/TbButton.vue'
import TbField from '../../design-system/components/TbField.vue'
import TbListRow from '../../design-system/components/TbListRow.vue'
import TbPageHeader from '../../design-system/components/TbPageHeader.vue'
import TbStateView from '../../design-system/components/TbStateView.vue'
import RestrictionBanner from '../../components/community/RestrictionBanner.vue'
import TbTabs from '../../design-system/components/TbTabs.vue'

const client = createMentorClient({ request: apiRequest })
const route = useRoute()
const router = useRouter()
const { restricted, blocked } = useRestriction()
let turn = 0 // 조건이 바뀔 때마다 올려 앞 요청의 늦은 응답을 버린다

const tab = computed({
  get: () => (route.query.tab === 'tip' ? 'tip' : 'question'),
  set: (value) => router.replace({ query: value === 'tip' ? { tab: 'tip' } : {} }),
})
const search = ref('')
const searchEl = ref(null)
const filters = reactive({ q: '', topic: '', jobGroup: '', sort: 'latest' })
const filtered = computed(() => !!(filters.q || filters.topic || filters.jobGroup))
const items = ref([])
const page = ref(0)
const hasNext = ref(false)
const state = ref('loading')
const loadingMore = ref(false)
const moreFailed = ref(false)
const verified = ref(false)

const tabs = computed(() => [{ id: 'question', label: tr('질문') }, { id: 'tip', label: tr('팁') }])
const action = computed(() => (tab.value === 'question' ? { to: '/mentors/write', label: tr('질문하기') } : verified.value ? { to: '/mentors/write?kind=tip', label: tr('팁 쓰기') } : null))

const linkOf = (item) => `/mentors/${item.kind === 'TIP' ? 'tips' : 'questions'}/${item.id}`
const titleOf = (item) => (item.deleted ? tr('작성자가 지운 질문') : item.title)
function metaOf(item) {
  const badge = item.author.badge
  const parts = [authorLabel(item.author, tr), badge && (badge.state === 'verified' ? tr('인증 선배') : tr('인증 만료')), tr(item.topic)]
  if (item.mine && item.author.kind === 'anonymous') parts.push(tr('내 질문'))
  if (item.kind === 'TIP') parts.push(tr('도움됐어요 {n}', { n: item.helpfulCount }))
  // 채택한 답변이 가려지면 '해결'인데 답변 0일 수 있어 개수를 빼고 '해결'만 보인다
  else parts.push(item.answerCount ? tr('답변 {n}', { n: item.answerCount }) : !item.solved && tr('답변 대기'), item.solved && tr('해결'))
  return parts.filter(Boolean).join(' · ')
}

function request(number) {
  return client.list({ ...filters, kind: tab.value === 'tip' ? 'TIP' : 'QUESTION', page: number })
}
async function load() {
  const mine = ++turn
  items.value = []
  state.value = 'loading'
  loadingMore.value = moreFailed.value = hasNext.value = false
  try {
    const result = await request(0)
    if (mine !== turn) return
    items.value = result.items
    page.value = 0
    hasNext.value = result.hasNext
    state.value = 'ready'
  } catch {
    if (mine === turn) state.value = 'error'
  }
}
async function more() {
  if (loadingMore.value) return
  const mine = turn
  loadingMore.value = true
  moreFailed.value = false
  try {
    const result = await request(page.value + 1)
    if (mine !== turn) return
    // 쪽을 넘기는 사이 새 글이 생기면 같은 줄이 다시 온다
    const known = new Set(items.value.map((item) => item.id))
    items.value = [...items.value, ...result.items.filter((item) => !known.has(item.id))]
    page.value += 1
    hasNext.value = result.hasNext
  } catch {
    if (mine === turn) moreFailed.value = true
  } finally {
    if (mine === turn) loadingMore.value = false
  }
}
function clearFilters() {
  // 누른 단추가 사라지므로 검색어 칸으로 옮긴다
  searchEl.value?.focus()
  search.value = ''
  Object.assign(filters, { q: '', topic: '', jobGroup: '' })
}

watch(() => session.userId, async (userId) => {
  verified.value = false
  if (!userId) return
  try {
    const me = await client.me()
    if (session.userId === userId) verified.value = me.state === 'verified'
  } catch { /* 팁 쓰기 단추만 감춘다. 목록은 읽을 수 있다 */ }
}, { immediate: true })
watch([() => session.userId, tab, () => filters.q, () => filters.topic, () => filters.jobGroup, () => filters.sort], () => {
  // 다른 화면으로 떠나며 바뀐 query에는 다시 읽지 않는다
  if (route.path !== '/mentors') return
  if (session.userId) void load()
  else { turn++; items.value = [] }
}, { immediate: true })
</script>

<template>
  <div class="mnt">
    <TbPageHeader :title="tr('선배')" :description="tr('먼저 겪은 사람의 팁을 읽고 궁금한 것을 물어봐요')">
      <template v-if="session.userId && action" #primary><TbButton variant="primary" :to="action.to" :disabled="restricted" v-bind="blocked">{{ action.label }}</TbButton></template>
    </TbPageHeader>
    <RestrictionBanner />

    <TbStateView v-if="!session.userId" state="login" :title="tr('로그인하면 선배의 팁과 질문을 볼 수 있어요')" :action="{ label: tr('로그인'), to: '/auth/login' }" />
    <template v-else>
      <TbTabs v-model="tab" :tabs="tabs" :label="tr('글 종류')">
        <template #[`panel-${tab}`]>
          <div class="mnt-section">
            <form class="mnt-form mnt-filters" role="search" @submit.prevent="filters.q = search.trim()">
              <TbField v-slot="{ id }" :label="tr('검색어')">
                <input :id="id" ref="searchEl" v-model="search" type="search" maxlength="100" />
              </TbField>
              <TbField v-slot="{ id }" :label="tr('주제')">
                <select :id="id" v-model="filters.topic">
                  <option value="">{{ tr('전체') }}</option>
                  <option v-for="value in TOPICS" :key="value" :value="value">{{ tr(value) }}</option>
                </select>
              </TbField>
              <TbField v-slot="{ id }" :label="tr('직무')">
                <select :id="id" v-model="filters.jobGroup">
                  <option value="">{{ tr('전체') }}</option>
                  <option v-for="value in JOB_GROUPS" :key="value" :value="value">{{ tr(value) }}</option>
                </select>
              </TbField>
              <TbField v-slot="{ id }" :label="tr('정렬')">
                <select :id="id" v-model="filters.sort">
                  <option value="latest">{{ tr('최신순') }}</option>
                  <option value="helpful">{{ tr('도움순') }}</option>
                </select>
              </TbField>
              <TbButton type="submit">{{ tr('검색') }}</TbButton>
            </form>

            <TbStateView v-if="state === 'loading'" state="loading" :title="tr('글을 불러오는 중이에요')" />
            <TbStateView v-else-if="state === 'error'" state="error" :title="tr('글을 불러오지 못했어요')" :action="{ label: tr('다시 시도'), onClick: load }" />
            <TbStateView v-else-if="!items.length && filtered" state="empty" :title="tr('조건에 맞는 글이 없어요')" :action="{ label: tr('필터 지우기'), onClick: clearFilters }" />
            <TbStateView v-else-if="!items.length" state="empty" :title="tab === 'tip' ? tr('아직 올라온 팁이 없어요') : tr('아직 올라온 질문이 없어요')" />
            <template v-else>
              <ul class="mnt-list">
                <TbListRow v-for="item in items" :key="item.id" :title="titleOf(item)" :meta="metaOf(item)" :to="linkOf(item)" />
              </ul>
              <p v-if="moreFailed" class="mnt-error" role="alert">{{ tr('더 불러오지 못했어요. 다시 시도해 주세요.') }}</p>
              <div v-if="hasNext" class="mnt-row">
                <TbButton variant="ghost" :loading="loadingMore" @click="more">{{ tr('더 보기') }}</TbButton>
              </div>
            </template>
          </div>
        </template>
      </TbTabs>
      <div class="mnt-row">
        <TbButton variant="ghost" to="/mentors/me">{{ verified ? tr('내 선배 프로필') : tr('선배 되기') }}</TbButton>
      </div>
    </template>
  </div>
</template>

<style src="../../features/mentor/mentor.css"></style>
