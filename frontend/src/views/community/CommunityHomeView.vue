<!-- 커뮤니티 하나의 공개 정보(소개·정원·공개 범위·가입 방식)를 서버에서 보이고 가입 상태를 바꾼다. 볼 수 없는 커뮤니티는 없는 것과 같게 안내한다(PR-10 3단계, UF-114·UT-196). -->
<script setup>
import { bodyLocale, tr } from '../../store/locale'
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import SubPageHeader from '../../components/SubPageHeader.vue'
import RichText from '../../components/RichText.vue'
import ShareSignIn from '../../components/share/ShareSignIn.vue'
import RestrictionBanner from '../../components/community/RestrictionBanner.vue'
import { session } from '../../features/auth/session.js'
import { useRestriction } from '../../features/community/restriction.mjs'
import { tbConfirm } from '../../design-system/components/tbConfirm.js'
import { communityClient } from '../../features/community/community.js'
import { communityErrorText, membershipAction } from '../../features/community/communityClient.mjs'
import { useCommunity } from '../../features/community/useCommunity.js'

const router = useRouter()
const { restricted, blocked } = useRestriction()
const { community, status, isMember, tabs, load } = useCommunity()
const notice = ref('')
const error = ref('')
const busy = ref(false)

// 승인이 필요한 신청만 막힌다. 바로 가입과 초대 수락은 된다
const locked = (action) => action === 'apply' && restricted.value
async function act() {
  const c = community.value
  const { action } = membershipAction(c)
  if (busy.value || action === 'none' || locked(action)) return
  if (action === 'apply') { router.push({ path: '/community/join', query: { id: c.id } }); return }
  if (action === 'leave' && !(await tbConfirm({
    tone: 'destructive',
    title: tr('‘{name}’ 커뮤니티에서 나갈까요?', { name: c.title }),
    description: tr('회원 자격이 사라져 게시판과 챌린지에 들어갈 수 없어요. 쓴 글은 남고, 방장에게 알림은 가지 않아요. 다시 들어오려면 가입 절차(승인제는 승인, 비공개는 초대)를 거쳐야 해요.'),
    confirmLabel: tr('커뮤니티 나가기'),
  }))) return
  if (action === 'cancel' && !(await tbConfirm({
    title: tr('‘{name}’ 가입 신청을 취소할까요?', { name: c.title }),
    description: tr('신청이 사라져요. 방장에게 알림은 가지 않아요. 모집이 마감되거나 정원이 차기 전에는 다시 신청할 수 있어요.'),
    confirmLabel: tr('신청 취소'),
  }))) return
  busy.value = true
  notice.value = ''
  error.value = ''
  try {
    if (action === 'join') await communityClient.join(c.id)
    else await communityClient.removeMember(c.id, session.userId)
    notice.value = tr({ join: '커뮤니티에 들어갔어요. 게시판에서 인증 글을 남겨 보세요.', leave: '커뮤니티에서 나왔어요.', cancel: '가입 신청을 취소했어요.' }[action])
    await load()
  } catch (e) { error.value = communityErrorText(e) } finally { busy.value = false }
}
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
    <SubPageHeader :title="community.title" parent="커뮤니티" :meta="tr('멤버 {n}명', { n: community.members })" fallback="/community" :tabs="tabs">
      <template #actions>
        <button v-if="membershipAction(community).action !== 'none'" type="button" class="primary" v-bind="locked(membershipAction(community).action) ? blocked : {}" :disabled="busy" :aria-busy="busy ? 'true' : undefined" @click="act">{{ tr(membershipAction(community).label) }}</button>
      </template>
    </SubPageHeader>
    <p v-if="notice" class="input-field-help home-message" data-state="success" role="status">{{ tr(notice) }}</p>
    <p v-if="error" class="input-field-help home-message" data-state="error" role="alert">{{ tr(error) }}</p>
    <section class="card">
      <div class="comm-meta">
        <span v-if="community.category" class="tag">{{ tr(community.category) }}</span>
        <span v-if="membershipAction(community).state" class="tag">{{ tr(membershipAction(community).state) }}</span>
      </div>
      <h3 class="home-heading">{{ tr('커뮤니티 소개') }}</h3>
      <p><RichText :text="community.desc || tr('소개가 없어요.')" /></p>
      <dl class="home-facts">
        <dt>{{ tr('정원') }}</dt><dd><span class="figure">{{ community.members }}/{{ community.capacity }}</span><template v-if="bodyLocale === 'ko'">명</template></dd>
        <dt>{{ tr('공개 범위') }}</dt><dd>{{ community.visibility === 'private' ? tr('비공개. 초대받은 사람만 찾고 들어올 수 있어요') : tr('공개. 누구나 찾고 소개를 볼 수 있어요') }}</dd>
        <dt>{{ tr('가입 방식') }}</dt><dd>{{ community.joinPolicy === 'approval' ? tr('방장이 승인하면 가입돼요') : tr('가입하면 바로 들어가요') }}</dd>
        <template v-if="community.deadline"><dt>{{ tr('모집 마감') }}</dt><dd class="figure">{{ community.deadline }}</dd></template>
      </dl>
      <p v-if="!isMember" class="input-field-help">{{ tr('게시판 글은 회원만 볼 수 있어요. 가입하면 다른 회원의 인증 글을 보고 남길 수 있어요.') }}</p>
    </section>
  </template>
</template>

<style scoped>
.home-message { margin: 0 0 var(--space-lg); }
.home-heading { margin: var(--space-xl) 0 var(--space-md); }
.home-facts { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: var(--space-sm) var(--space-lg); margin: var(--space-xl) 0; font-size: var(--type-body-size); }
.home-facts dt { font-weight: 600; }
.home-facts dd { margin: 0; }
@media (max-width: 600px) { .home-facts { grid-template-columns: minmax(0, 1fr); } }
</style>
