<!-- 새 커뮤니티를 서버에 만들고 커뮤니티 홈으로 이동한다. 로그아웃 상태에서는 로그인 안내만 보인다(PR-10 3단계). -->
<script setup>
import { bodyLocale, tr } from '../store/locale'
import { useId as modalUseId } from 'vue'
const modalFormId1 = modalUseId()

import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import TbButton from '../design-system/components/TbButton.vue'
import TbModal from '../design-system/components/TbModal.vue'
import TagMentionInput from './TagMentionInput.vue'
import KeptNotice from './KeptNotice.vue'
import { integerBetween } from '../utils/postValidation.mjs'
import { dayBoundary } from '../features/records/dayBoundary.mjs'
import { radioKeys } from '../utils/radioKeys.mjs'
import { session } from '../features/auth/session.js'
import { restriction, restrictionText, useRestriction } from '../features/community/restriction.mjs'
import { communityClient } from '../features/community/community.js'
import { COMMUNITY_CATEGORIES, communityErrorText } from '../features/community/communityClient.mjs'
import { useKeptDraft } from '../features/records/useKeptDraft.mjs'
const emit = defineEmits(['close'])

const router = useRouter()
// 창 뒤 화면에는 배너가 없을 수 있어 창 안의 안내를 가리킨다
const restrictedId = modalUseId()
const { restricted, blocked } = useRestriction(restrictedId)
const CATEGORIES = COMMUNITY_CATEGORIES
const VISIBILITY = [
  { id: 'public', label: '공개', desc: '누구나 찾고 둘러볼 수 있어요' },
  { id: 'private', label: '비공개', desc: '초대받은 사람만 들어올 수 있어요' },
]
const JOIN_POLICY = [
  { id: 'approval', label: '승인 후 가입', desc: '방장이 확인한 뒤 가입돼요' },
  { id: 'open', label: '자유 가입', desc: '신청하면 바로 가입돼요' },
]

const draft = ref({
  title: '',
  category: '운동',
  intro: '',
  capacity: 50,
  deadline: '',
  visibility: 'public',
  joinPolicy: 'approval',
})

// 화면이 바뀌면(뒤로 가기 포함) 입력한 것이 없을 때만 창을 닫는다(IMP-025)
const pristine = JSON.stringify(draft.value)
const route = useRoute()
watch(() => route.path, () => { if (JSON.stringify(draft.value) === pristine) emit('close') })

const error = computed(() => {
  if (!draft.value.title.trim()) return tr('커뮤니티 이름을 입력해주세요.')
  if (draft.value.title.trim().length < 2) return tr('이름은 2자 이상이어야 해요.')
  if (!integerBetween(draft.value.capacity, 2, 500)) return tr('정원은 2~500명 사이의 정수로 입력해주세요.')
  if (draft.value.deadline && draft.value.deadline < dayBoundary.today()) return tr('모집 마감은 오늘 이후로 선택해주세요.')
  return ''
})
// 로그인이 만료되면 적던 내용을 보관했다가 같은 계정으로 다시 로그인하면 채운다(DEC-341~343). 창은 앱 셸(App.vue)이 연다
const keptDraft = useKeptDraft('communitycreate', {
  id: () => null,
  path: () => route.fullPath,
  label: () => draft.value.title.trim() || tr('제목 없음'),
  read: () => (JSON.stringify(draft.value) !== pristine ? { data: { ...draft.value } } : null),
  fill({ data }) { Object.assign(draft.value, data); return true },
  clear: () => emit('close'),
  guard: 'unload',
})
const busy = ref(false)
const saveError = ref('')
async function create() {
  if (error.value || busy.value || restricted.value) return
  busy.value = true
  saveError.value = ''
  const owner = session.userId
  const { title, intro, category, capacity, deadline, visibility, joinPolicy } = draft.value
  try {
    const created = await keptDraft.send(() => communityClient.create({ title: title.trim(), desc: intro.trim(), category, capacity, visibility, joinPolicy, ...(deadline ? { deadline } : {}) }))
    emit('close')
    if (session.userId !== owner) return
    router.push({ path: '/community/home', query: { id: created.id } })
  } catch (e) { saveError.value = communityErrorText(e) } finally { busy.value = false }
}
// 만드는 중에는 닫지 않는다. 성공했을 때 create는 emit('close')를 직접 부른다
function close() {
  if (busy.value) return
  keptDraft.discard()
  emit('close')
}
</script>

<template>
  <TbModal :title="tr('커뮤니티 만들기')" :dirty="!busy && JSON.stringify(draft) !== pristine" :locked="busy" @close="close">
    <div v-if="!session.userId" class="empty-state" role="status"><p>{{ tr('커뮤니티는 로그인한 계정끼리 함께해요. 로그인하면 커뮤니티를 만들 수 있어요.') }}</p></div>
    <form v-else @submit.prevent="create" :id="modalFormId1">
        <p v-if="restriction" :id="restrictedId" class="input-field-help" data-state="error">{{ restrictionText(restriction, tr, bodyLocale) }}</p>
        <KeptNotice :draft="keptDraft" />
        <label class="input-field">{{ tr('커뮤니티 이름') }}<input v-model="draft.title" :placeholder="tr('예: 주말 러닝 크루')" autofocus /></label>
        <label class="input-field">{{ tr('카테고리') }}<select v-model="draft.category"><option v-for="c in CATEGORIES" :key="c" :value="c">{{ tr(c) }}</option></select></label>
        <label class="input-field">{{ tr('소개 · 태그 · 멘션') }}<TagMentionInput v-model="draft.intro" :placeholder="tr('함께할 활동을 소개해주세요. #태그 @이름')" /></label>
        <div class="form-row">
          <label class="input-field">{{ tr('정원(명)') }}<input type="number" min="2" max="500" v-model.number="draft.capacity" /></label>
          <label class="input-field">{{ tr('모집 마감') }}<input type="date" v-model="draft.deadline" /></label>
        </div>

        <div class="section-label">{{ tr('공개 설정') }}</div>
        <div class="policy-row" role="radiogroup" :aria-label="tr('공개 설정')" @keydown="radioKeys">
          <button
            v-for="v in VISIBILITY"
            :key="v.id"
            type="button"
            role="radio"
            :aria-checked="draft.visibility === v.id"
            :tabindex="draft.visibility === v.id ? 0 : -1"
            :class="{ selected: draft.visibility === v.id }"
            @click="draft.visibility = v.id"
          >
            <b>{{ tr(v.label) }}</b><small>{{ tr(v.desc) }}</small>
          </button>
        </div>

        <div class="section-label">{{ tr('가입 정책') }}</div>
        <div class="policy-row" role="radiogroup" :aria-label="tr('가입 정책')" @keydown="radioKeys">
          <button
            v-for="j in JOIN_POLICY"
            :key="j.id"
            type="button"
            role="radio"
            :aria-checked="draft.joinPolicy === j.id"
            :tabindex="draft.joinPolicy === j.id ? 0 : -1"
            :class="{ selected: draft.joinPolicy === j.id }"
            @click="draft.joinPolicy = j.id"
          >
            <b>{{ tr(j.label) }}</b><small>{{ tr(j.desc) }}</small>
          </button>
        </div>

        <p v-if="error" class="input-field-help">{{ tr(error) }}</p>
        <p v-if="saveError" class="input-field-help" data-state="error" role="alert">{{ tr(saveError) }}</p>

    </form>

    <template #footer>
      <TbButton variant="secondary" :disabled="busy" @click="close">{{ tr('취소') }}</TbButton>
      <TbButton v-if="session.userId" variant="primary" type="submit" :form="modalFormId1" :disabled="Boolean(error) || restricted" v-bind="blocked" :loading="busy">{{ busy ? tr('만드는 중') : tr('커뮤니티 만들기') }}</TbButton>
    </template>
  </TbModal>
</template>
<style scoped>
/* 창 본문의 폼 간격(16px)보다 묶음 이름과 선택지를 가깝게 둔다 */
.section-label + .policy-row { margin-top: var(--sp-8); }
</style>
