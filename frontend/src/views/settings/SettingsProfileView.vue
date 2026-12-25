<script setup>
import { tr } from '../../store/locale'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate } from 'vue-router'
import AccountProfile from '../../components/account/AccountProfile.vue'
import { ownSignOut, session } from '../../features/auth/session.js'
import { tbConfirm } from '../../design-system/components/tbConfirm.js'
import TbModal from '../../design-system/components/TbModal.vue'
import TbButton from '../../design-system/components/TbButton.vue'

/**
 * 프로필 — 로그인하면 실제 계정(AccountProfile)이고, 아래는 로그인 전의 시연 화면이다. 닉네임·사진·비밀번호 변경을 서버에 보내지 않고 이 화면 안에서만 값이 바뀐다.
 * 회원 탈퇴는 보안 · 계정 화면(WithdrawalSection)이 맡고 여기에는 링크만 둔다. 예전 문구("비밀번호를 변경했어요" 등)는 실제로 바뀐 것처럼 보여 사실대로 고쳤다(PR-32 12단계).
 */
const saved = ref({ nickname: '지수', email: 'jisu@timebar.app' })
const draft = ref({ ...saved.value })
const notice = ref('')

const isDirty = computed(() => draft.value.nickname.trim() !== saved.value.nickname)
const canSave = computed(() => Boolean(draft.value.nickname.trim()) && isDirty.value)

// 저장하지 않은 값이 있으면 떠나거나 새로 고치기 전에 묻는다. 이 창에서 로그아웃해 떠날 때만 묻지 않는다(ownSignOut은 계정이 바뀌는 순간에만 켜져 있다)
let signedOut = false
watch(() => session.userId, () => { signedOut = ownSignOut.active }, { flush: 'sync' })
const unsaved = () => isDirty.value && !signedOut
const mayLeave = async () => !unsaved() || await tbConfirm({ tone: 'destructive', title: tr('작성 중인 내용을 버릴까요?'), description: tr('지금까지 입력한 내용은 저장되지 않아요.'), confirmLabel: tr('버리기') })
onBeforeRouteLeave(mayLeave)
// 설정 구역을 옮기면 leave가 아니라 update다. /settings는 프로필을 그려 그 둘은 같은 화면이다(SettingsView)
onBeforeRouteUpdate((to, from) => (to.params.section || 'profile') === (from.params.section || 'profile') || mayLeave())
function guardUnload(event) {
  if (!unsaved()) return
  event.preventDefault()
  event.returnValue = true
}
onMounted(() => globalThis.window?.addEventListener('beforeunload', guardUnload))
onBeforeUnmount(() => globalThis.window?.removeEventListener('beforeunload', guardUnload))

function save() {
  if (!canSave.value) return
  saved.value = { ...saved.value, nickname: draft.value.nickname.trim() }
  flash(tr('이 화면에서만 바꿨어요. 계정에는 저장되지 않아요.'))
}
function flash(text) {
  notice.value = text
  setTimeout(() => (notice.value = ''), 2500)
}

/* 비밀번호 변경 */
const showPassword = ref(false)
const pw = ref({ current: '', next: '', confirm: '' })
const pwError = computed(() => {
  if (!pw.value.current) return tr('현재 비밀번호를 입력해주세요.')
  if (pw.value.next.length < 8) return tr('새 비밀번호는 8자 이상이어야 해요.')
  if (pw.value.next !== pw.value.confirm) return tr('새 비밀번호가 서로 달라요.')
  return ''
})
function openPassword() {
  pw.value = { current: '', next: '', confirm: '' }
  showPassword.value = true
}
function changePassword() {
  if (pwError.value) return
  showPassword.value = false
  flash(tr('시연 화면이라 실제 비밀번호는 바뀌지 않았어요.'))
}
</script>

<template>
  <AccountProfile v-if="session.userId" :key="session.userId" />
  <section v-else class="card setting-content">
    <div class="setting-head">
      <div>
        <h2>{{ tr('프로필') }}</h2>
        <p>{{ tr('다른 사용자에게 보이는 이름과 사진이에요') }}</p>
      </div>
      <span v-if="notice" class="badge ok" role="status">{{ notice }}</span>
    </div>
    <p class="sample-label">{{ tr('이 화면은 시연용이에요. 닉네임·사진·비밀번호 변경은 아직 계정에 반영되지 않아요.') }}</p>

    <div style="display: flex; align-items: center; gap: 14px; margin: 16px 0">
      <span class="profile-avatar" style="width: 56px; height: 56px; font-size: 1.125rem">{{ saved.nickname[0] }}</span>
      <button class="review" style="margin: 0" @click="flash(tr('사진 변경은 준비 중이에요.'))">{{ tr('사진 변경') }}</button>
    </div>

    <label>{{ tr('닉네임') }}<input v-model="draft.nickname" :placeholder="tr('표시할 이름')" /></label>
    <label>{{ tr('이메일') }}<input :value="saved.email" disabled /></label>
    <p class="form-note">{{ tr('이메일은 아직 바꿀 수 없어요.') }}</p>

    <div class="section-label" style="margin-top: 20px">{{ tr('비밀번호') }}</div>
    <button class="review" style="margin-top: 6px" @click="openPassword">{{ tr('비밀번호 변경하기') }}</button>

    <button class="primary" :disabled="!canSave" @click="save">{{ tr('저장하기') }}</button>
    <p v-if="isDirty" class="form-note">{{ tr('저장하지 않은 변경사항이 있어요.') }}</p>

    <div class="section-label" style="margin-top: 22px">{{ tr('계정') }}</div>
    <div><TbButton to="/settings/security">{{ tr('보안 · 계정에서 탈퇴 신청하기') }}</TbButton></div>
  </section>

  <TbModal v-if="showPassword" :title="tr('비밀번호 변경')" size="sm" :dirty="Object.values(pw).some(Boolean)" @close="showPassword = false">
    <label class="input-field">{{ tr('현재 비밀번호') }}<input type="password" v-model="pw.current" autocomplete="current-password" autofocus /></label>
    <label class="input-field">{{ tr('새 비밀번호') }}<input type="password" v-model="pw.next" autocomplete="new-password" :placeholder="tr('8자 이상')" /></label>
    <label class="input-field">{{ tr('새 비밀번호 확인') }}<input type="password" v-model="pw.confirm" autocomplete="new-password" @keyup.enter="changePassword" /></label>
    <p v-if="pwError" class="form-note">{{ pwError }}</p>

    <template #footer>
      <TbButton variant="secondary" @click="showPassword = false">{{ tr('취소') }}</TbButton>
      <TbButton variant="primary" :disabled="Boolean(pwError)" @click="changePassword">{{ tr('비밀번호 변경') }}</TbButton>
    </template>
  </TbModal>
</template>
