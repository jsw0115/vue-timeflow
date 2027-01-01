<!-- 내가 속한 공유 그룹과 받은 초대를 서버에서 불러온다. 그룹을 만들고 초대를 수락·거절한다(PR-10 2단계, UF-110·UT-190). -->
<script setup>
import { tr } from '../../store/locale'
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import TbModal from '../../design-system/components/TbModal.vue'
import TbButton from '../../design-system/components/TbButton.vue'
import { tbConfirm } from '../../design-system/components/tbConfirm.js'
import ShareSignIn from '../../components/share/ShareSignIn.vue'
import KeptNotice from '../../components/KeptNotice.vue'
import { session } from '../../features/auth/session.js'
import { shareClient } from '../../features/share/share.js'
import { levelLabel, shareErrorText } from '../../features/share/shareClient.mjs'
import PageActions from '../../components/PageActions.vue'
import { useKeptDraft } from '../../features/records/useKeptDraft.mjs'

const router = useRouter()
const groups = ref([])
const status = ref('idle')
const notice = ref('')
const error = ref('')
const busy = ref('')
const showModal = ref(false)
const draftTitle = ref('')
const draftDesc = ref('')
const createError = ref('')

const joined = computed(() => groups.value.filter((g) => g.membership === 'ACTIVE'))
const invites = computed(() => groups.value.filter((g) => g.membership === 'INVITED'))

async function load() {
  if (!session.userId) { groups.value = []; status.value = 'idle'; return }
  if (status.value !== 'ready') status.value = 'loading'
  try { groups.value = await shareClient.groups(); status.value = 'ready' } catch (e) { error.value = shareErrorText(e); status.value = 'error' }
}
watch(() => session.userId, load, { immediate: true })

function openCreate() {
  draftTitle.value = ''
  draftDesc.value = ''
  createError.value = ''
  showModal.value = true
}
function closeCreate() {
  if (!busy.value) showModal.value = false
}
// 로그인이 만료되면 적던 내용을 보관했다가 같은 계정으로 다시 로그인하면 창을 열어 채운다(DEC-341~343)
const keptDraft = useKeptDraft('sharegroup', {
  id: () => (showModal.value ? null : undefined),
  path: () => '/share/groups',
  label: () => draftTitle.value.trim() || tr('제목 없음'),
  read: () => (draftTitle.value || draftDesc.value ? { data: { title: draftTitle.value, description: draftDesc.value } } : null),
  fill({ data }) {
    openCreate()
    draftTitle.value = data.title; draftDesc.value = data.description
    return true
  },
  clear() { showModal.value = false },
  guard: true,
})
async function createGroup() {
  if (busy.value) return
  if (!draftTitle.value.trim()) { createError.value = tr('그룹 이름을 입력해 주세요.'); return }
  const owner = session.userId, title = draftTitle.value.trim(), description = draftDesc.value.trim()
  busy.value = 'create'
  createError.value = ''
  try {
    const created = await keptDraft.send(() => shareClient.createGroup({ title, description }))
    // 답을 기다리는 사이 계정이 바뀌었거나 다시 채워 더 고친 글은 남긴다
    if (session.userId !== owner || draftTitle.value.trim() !== title || draftDesc.value.trim() !== description) return void load()
    showModal.value = false
    router.push(`/share/groups/${encodeURIComponent(created.id)}`)
  } catch (e) { createError.value = shareErrorText(e) } finally { busy.value = '' }
}
async function accept(g) {
  if (busy.value) return
  busy.value = g.id
  error.value = ''
  try { await shareClient.join(g.id); router.push(`/share/groups/${encodeURIComponent(g.id)}`) } catch (e) { error.value = shareErrorText(e) } finally { busy.value = '' }
}
async function decline(g) {
  if (busy.value) return
  if (!(await tbConfirm({
    title: tr('‘{name}’ 그룹 초대를 거절할까요?', { name: g.title }),
    description: tr('받은 초대가 사라져요. 상대에게 알림은 가지 않고, 내가 되돌릴 수도 없어요. 다시 들어오려면 방장이 다시 초대해야 해요.'),
    confirmLabel: tr('거절'),
  }))) return
  busy.value = g.id
  error.value = ''
  notice.value = ''
  try { await shareClient.removeMember(g.id, session.userId); notice.value = tr('‘{name}’ 그룹 초대를 거절했어요.', { name: g.title }); await load() } catch (e) { error.value = shareErrorText(e) } finally { busy.value = '' }
}
function open(g) {
  router.push(`/share/groups/${encodeURIComponent(g.id)}`)
}
</script>

<template>
  <ShareSignIn v-if="!session.userId" />
  <template v-else>
    <div class="page-tools">
      <span class="input-field-help" style="margin: 0">{{ tr('그룹마다 내 일정을 보일 범위를 따로 정해요. 처음에는 공유 안 함이에요') }}</span>
      <PageActions><button type="button" class="primary" :disabled="!!busy" @click="openCreate">{{ tr('+ 그룹 만들기') }}</button></PageActions>
    </div>
    <p v-if="notice" class="input-field-help group-message" data-state="success" role="status">{{ tr(notice) }}</p>
    <p v-if="error && status === 'ready'" class="input-field-help group-message" data-state="error" role="alert">{{ tr(error) }}</p>

    <p v-if="status === 'loading'" class="input-field-help" role="status">{{ tr('그룹을 불러오는 중이에요.') }}</p>
    <section v-else-if="status === 'error'" class="card">
      <div class="empty-state" role="status"><p>{{ tr('그룹을 불러오지 못했어요. 연결을 확인하고 다시 시도해 주세요.') }}</p><button type="button" class="button-secondary" @click="load">{{ tr('다시 시도') }}</button></div>
    </section>
    <template v-else>
      <section v-if="invites.length" class="card invite-card" aria-labelledby="invite-title">
        <div id="invite-title" class="section-label">{{ tr('받은 초대') }}</div>
        <div class="event" v-for="g in invites" :key="g.id">
          <span class="group-name"><b>{{ g.title }}</b><small>{{ g.description || tr('설명이 없어요') }} · {{ tr('멤버 {n}명', { n: g.members }) }}</small></span>
          <button type="button" class="button-secondary" :disabled="!!busy" @click="decline(g)">{{ tr('거절') }}</button>
          <button type="button" class="button-secondary" :disabled="!!busy" :aria-busy="busy === g.id ? 'true' : undefined" @click="accept(g)">{{ tr('수락') }}</button>
        </div>
      </section>

      <div class="comm-grid">
        <section class="card group-card" v-for="g in joined" :key="g.id" role="button" tabindex="0" :aria-label="tr('{name} 그룹 열기', { name: g.title })" @click="open(g)" @keyup.enter="open(g)">
          <div class="head">
            <b>{{ g.title }}</b>
            <span class="badge">{{ g.role === 'owner' ? tr('방장') : tr('멤버') }}</span>
          </div>
          <p>{{ g.description || tr('설명이 없어요') }}</p>
          <p class="input-field-help">{{ tr('멤버 {n}명 · 내 공개 범위 {level}', { n: g.members, level: tr(levelLabel(g.shareLevel)) }) }}</p>
        </section>
      </div>
      <section v-if="!joined.length" class="card">
        <p class="empty-state">{{ tr('아직 들어간 캘린더 그룹이 없어요. \'+ 그룹 만들기\'로 그룹을 만들고 이메일로 멤버를 초대해 보세요.') }}</p>
      </section>
    </template>

    <TbModal v-if="showModal" size="sm" :title="tr('그룹 만들기')" :dirty="!busy && !!(draftTitle || draftDesc)" @close="closeCreate">
      <KeptNotice :draft="keptDraft" />
      <form id="group-create" @submit.prevent="createGroup">
        <label class="input-field">{{ tr('그룹 이름') }}<input v-model="draftTitle" :placeholder="tr('예: 갓생 크루')" maxlength="200" autofocus /></label>
        <label class="input-field">{{ tr('설명(선택)') }}<textarea v-model="draftDesc" :placeholder="tr('어떤 그룹인지 한 줄로 소개해 보세요')"></textarea></label>
        <p class="input-field-help">{{ tr('멤버는 그룹을 만든 뒤 그룹 화면에서 이메일로 초대해요.') }}</p>
        <p v-if="createError" class="input-field-help" data-state="error" role="alert">{{ tr(createError) }}</p>
      </form>
      <template #footer>
        <TbButton variant="secondary" :disabled="!!busy" @click="closeCreate">{{ tr('취소') }}</TbButton>
        <TbButton variant="primary" type="submit" form="group-create" :loading="busy === 'create'">{{ busy === 'create' ? tr('만드는 중') : tr('그룹 만들기') }}</TbButton>
      </template>
    </TbModal>
  </template>
</template>

<style scoped>
.group-name { flex: 1; min-width: 0; }
.group-message { margin: 0 0 var(--space-lg); }
.invite-card { margin-bottom: var(--space-xl); }
.invite-card .event { flex-wrap: wrap; }
</style>
