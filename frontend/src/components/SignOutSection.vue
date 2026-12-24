<!-- 이 기기에서 계정 로그아웃한다. 보내지 않은 기록이 있으면 먼저 어떻게 할지 묻는다(PR-12, UF-105). -->
<script setup>
import { tr } from '../store/locale'
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { logout, session } from '../features/auth/session.js'
import { logoutEverywhere } from '../features/auth/logoutEverywhere.js'
import { outbox } from '../features/offline/offlineQueue.js'
import { confirmBoardSignOut } from '../store/canvas'
import { tbConfirm } from '../design-system/components/tbConfirm.js'
import TbButton from '../design-system/components/TbButton.vue'
import OutboxLogoutDialog from './OutboxLogoutDialog.vue'

const router = useRouter()
const asking = ref(false)
const busy = ref(false)
const everywhere = ref(false)
const failure = ref('')
async function signOut() { if (!(await confirmBoardSignOut())) return; if (outbox.state.items.length) asking.value = true; else void finish() }
function signOutHere() { everywhere.value = false; return signOut() }
async function signOutEverywhere() {
  if (!(await tbConfirm({ tone: 'destructive', title: tr('모든 기기에서 로그아웃할까요?'), description: tr('지금 쓰는 이 기기도 함께 로그아웃돼요. 다시 쓰려면 기기마다 로그인해야 해요.'), confirmLabel: tr('로그아웃') }))) return
  everywhere.value = true
  await signOut()
}
async function finish() {
  asking.value = false
  failure.value = ''
  busy.value = true
  let left = true
  try {
    if (everywhere.value) left = await logoutEverywhere()
    // 연결이 없어 서버에 알리지 못해도 이 기기의 로그인 정보는 지운다(logout의 finally)
    else await logout().catch(() => { /* 서버 토큰은 만료되면 끝난다 */ })
  } catch (error) { left = false; failure.value = error.message } finally { busy.value = false }
  if (left) await router.push('/auth/login')
}
</script>

<template>
  <section v-if="session.userId" class="sign-out" aria-labelledby="sign-out-title">
    <div id="sign-out-title" class="section-label">{{ tr('이 기기의 로그인') }}</div>
    <p class="form-note">{{ tr('{email} 계정으로 로그인했어요.', { email: session.email }) }}</p>
    <div class="sign-out-actions">
      <TbButton :loading="busy && !everywhere" :disabled="busy && everywhere" @click="signOutHere">{{ busy && !everywhere ? tr('로그아웃하는 중') : tr('이 기기에서 로그아웃') }}</TbButton>
      <TbButton :loading="busy && everywhere" :disabled="busy && !everywhere" @click="signOutEverywhere">{{ busy && everywhere ? tr('로그아웃하는 중') : tr('모든 기기에서 로그아웃') }}</TbButton>
    </div>
    <p v-if="failure" class="input-field-help sign-out-error" data-state="error" role="alert">{{ tr(failure) }}</p>
    <OutboxLogoutDialog v-if="asking" @logout="finish" @close="asking = false" />
  </section>
</template>

<style scoped>
.sign-out { margin-bottom: var(--space-xxl); }
.sign-out-actions { display: flex; flex-wrap: wrap; gap: var(--sp-8); margin-top: var(--sp-8); }
/* 보내는 동안 라벨이 짧아져도 단추가 다른 줄로 튀지 않게 좁은 화면에서는 늘 세로로 쌓는다 */
@media (max-width: 599.98px) { .sign-out-actions { flex-direction: column; align-items: flex-start; } }
.sign-out-error { margin: var(--sp-8) 0 0; }
</style>
