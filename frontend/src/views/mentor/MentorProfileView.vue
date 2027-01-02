<script setup>
// 남이 보는 선배 프로필(/mentors/:userId): 소개, 직무·연차, 공개한 회사, 쓴 팁과 답변, 신고. 공개가 아니면 서버가 404다.
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { apiRequest } from '../../features/auth/apiRequest.js'
import { session } from '../../features/auth/session.js'
import { useRestriction } from '../../features/community/restriction.mjs'
import { createMentorClient } from '../../features/mentor/mentorClient.mjs'
import { tr } from '../../store/locale'
import TbBadge from '../../design-system/components/TbBadge.vue'
import TbListRow from '../../design-system/components/TbListRow.vue'
import TbPageHeader from '../../design-system/components/TbPageHeader.vue'
import TbStateView from '../../design-system/components/TbStateView.vue'
import RestrictionBanner from '../../components/community/RestrictionBanner.vue'
import MentorReport from '../../components/mentor/MentorReport.vue'

const client = createMentorClient({ request: apiRequest })
const route = useRoute()
useRestriction()
let turn = 0 // 대상이나 계정이 바뀔 때마다 올려 늦은 응답을 버린다

const userId = computed(() => (route.path.startsWith('/mentors/') ? route.params.userId : undefined))
const profile = ref(null)
const state = ref('loading') // loading · ready · missing · error

const facts = computed(() => {
  const { badge, jobSub, industry, companySize, employment, topics } = profile.value
  return [
    [tr('회사'), badge?.company],
    [tr('직무'), [badge && tr(badge.jobGroup), jobSub].filter(Boolean).join(' · ')],
    [tr('경력 연차'), badge && tr(badge.yearsBand)],
    [tr('재직 상태'), employment && tr(employment)],
    [tr('업종'), industry],
    [tr('회사 규모'), companySize && tr('{range}명', { range: companySize })],
    [tr('답변 주제'), topics.map((topic) => tr(topic)).join(', ')],
  ].filter(([, value]) => value)
})
const metaOf = (item) => [tr(item.topic), tr(item.jobGroup), item.accepted && tr('채택'), tr('도움됐어요 {n}', { n: item.helpfulCount })].filter(Boolean).join(' · ')
const tipLink = (item) => `/mentors/tips/${item.id}`
const answerLink = (item) => `/mentors/questions/${item.postId}`

async function load() {
  const mine = turn
  state.value = 'loading'
  try {
    const next = await client.publicProfile(userId.value)
    if (mine !== turn) return
    profile.value = next
    state.value = 'ready'
  } catch (error) {
    if (mine === turn) state.value = error.status === 404 ? 'missing' : 'error'
  }
}
watch([() => session.userId, userId], ([viewer, id], old) => {
  if (!id && viewer === old?.[0]) return
  turn++
  profile.value = null
  state.value = 'loading'
  if (viewer && id) void load()
}, { immediate: true })
</script>

<template>
  <div class="mnt">
    <TbPageHeader :title="profile ? profile.nickname : tr('선배 프로필')" />
    <RestrictionBanner />

    <TbStateView v-if="!session.userId" state="login" :title="tr('로그인하면 선배 프로필을 볼 수 있어요')" :action="{ label: tr('로그인'), to: '/auth/login' }" />
    <TbStateView v-else-if="state === 'loading'" state="loading" :title="tr('프로필을 불러오는 중이에요')" />
    <TbStateView v-else-if="state === 'missing'" state="empty" :title="tr('공개한 프로필이 없어요')" :action="{ label: tr('목록으로'), to: '/mentors' }" />
    <TbStateView v-else-if="state === 'error'" state="error" :title="tr('프로필을 불러오지 못했어요')" :action="{ label: tr('다시 시도'), onClick: load }" />
    <template v-else>
      <section class="card mnt-card">
        <TbBadge v-if="profile.badge" variant="status" :tone="profile.badge.state === 'verified' ? 'success' : 'neutral'" :label="profile.badge.state === 'verified' ? tr('인증 선배') : tr('인증 만료')" />
        <p class="mnt-body">{{ profile.intro }}</p>
        <dl>
          <div v-for="[name, value] in facts" :key="name" class="mnt-row"><dt class="mnt-meta">{{ name }}</dt><dd>{{ value }}</dd></div>
        </dl>
        <MentorReport v-if="profile.userId !== session.userId" :key="profile.userId" target-kind="PROFILE" :target-id="profile.userId" />
      </section>

      <section class="mnt-section">
        <h2>{{ tr('쓴 팁') }}</h2>
        <p v-if="!profile.tips.length" class="mnt-meta">{{ tr('아직 쓴 팁이 없어요') }}</p>
        <ul v-else class="mnt-list">
          <TbListRow v-for="item in profile.tips" :key="item.id" :title="item.title" :meta="metaOf(item)" :to="tipLink(item)" />
        </ul>
      </section>
      <section class="mnt-section">
        <h2>{{ tr('쓴 답변') }}</h2>
        <p v-if="!profile.answers.length" class="mnt-meta">{{ tr('아직 쓴 답변이 없어요') }}</p>
        <ul v-else class="mnt-list">
          <TbListRow v-for="item in profile.answers" :key="item.id" :title="item.title || tr('작성자가 지운 질문')" :meta="metaOf(item)" :to="answerLink(item)" />
        </ul>
      </section>
    </template>
  </div>
</template>

<style src="../../features/mentor/mentor.css"></style>
