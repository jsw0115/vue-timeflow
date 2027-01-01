<!-- 이 기기에서 계정 로그아웃한다. 보내지 않은 기록이 있으면 먼저 어떻게 할지 묻는다(PR-12, UF-105). -->
<script setup>
import { tr } from '../store/locale'
import { ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { logout, session } from '../features/auth/session.js'
import { discardKept } from '../features/auth/keptDrafts.mjs'
import { everywhere, logoutEverywhere } from '../features/auth/logoutEverywhere.js'
import { outbox } from '../features/offline/offlineQueue.js'
import { confirmBoardSignOut } from '../store/canvas'
import { tbConfirm } from '../design-system/components/tbConfirm.js'
import TbButton from '../design-system/components/TbButton.vue'
import OutboxLogoutDialog from './OutboxLogoutDialog.vue'

const router = useRouter()
const asking = ref(false)
const leaving = ref(false)
// 지금 고른 것이 모든 기기에서 로그아웃인가. 보내는 중인지와 실패는 화면을 떠나도 남게 everywhere에 있다
const all = ref(false)
// 단추를 누른 계정. 고르는 사이 로그인이 끝나도 그 계정으로 끝낸다
let pressed = ''
async function signOut() { if (!(await confirmBoardSignOut())) return; if (outbox.state.items.length) asking.value = true; else void finish() }
function signOutHere() { pressed = session.userId; all.value = false; return signOut() }
async function signOutEverywhere() {
  pressed = session.userId
  if (!(await tbConfirm({ tone: 'destructive', title: tr('모든 기기에서 로그아웃할까요?'), description: tr('지금 쓰는 이 기기도 함께 로그아웃돼요. 다시 쓰려면 기기마다 로그인해야 해요.'), confirmLabel: tr('로그아웃') }))) return
  all.value = true
  await signOut()
}
async function finish(clear) {
  asking.value = false
  if (all.value) { if (!(await logoutEverywhere(clear, session.userId || pressed))) return }
  else {
    leaving.value = true
    // 연결이 없어 서버에 알리지 못해도 이 기기의 로그인 정보는 지운다(logout의 finally)
    await logout().catch(() => { /* 서버 토큰은 만료되면 끝난다 */ })
    leaving.value = false
    // 고르는 사이 로그인이 끝났으면 logout이 계정을 몰라 지우지 못한다(DEC-343)
    if (!session.userId) discardKept(pressed)
  }
  await router.push('/auth/login')
}
// 기록 창은 로그인이 끝나면 고르기 전에 사라진다. 로그아웃하려던 사람의 글은 남기지 않고(DEC-343), 모든 기기에서 로그아웃하려던 사람에게는 끊지 못했다고 알린다
watch(() => session.userId, (userId) => {
  if (!asking.value) return
  asking.value = false
  if (userId) return
  if (all.value) void finish()
  else discardKept(pressed)
})
</script>

<template>
  <section v-if="session.userId" class="sign-out" aria-labelledby="sign-out-title">
    <div id="sign-out-title" class="section-label">{{ tr('이 기기의 로그인') }}</div>
    <p class="form-note">{{ tr('{email} 계정으로 로그인했어요.', { email: session.email }) }}</p>
    <div class="sign-out-actions">
      <TbButton :loading="leaving" :disabled="everywhere.busy" @click="signOutHere">{{ leaving ? tr('로그아웃하는 중') : tr('이 기기에서 로그아웃') }}</TbButton>
      <TbButton :loading="everywhere.busy" :disabled="leaving" @click="signOutEverywhere">{{ everywhere.busy ? tr('로그아웃하는 중') : tr('모든 기기에서 로그아웃') }}</TbButton>
    </div>
    <p v-if="everywhere.failure" class="input-field-help sign-out-error" data-state="error" role="alert">{{ tr(everywhere.failure) }}</p>
    <OutboxLogoutDialog v-if="asking" :clear-later="all" @logout="finish" @close="asking = false" />
  </section>
</template>

<style scoped>
.sign-out { margin-bottom: var(--space-xxl); }
.sign-out-actions { display: flex; flex-wrap: wrap; gap: var(--sp-8); margin-top: var(--sp-8); }
/* 보내는 동안 라벨이 짧아져도 단추가 다른 줄로 튀지 않게 좁은 화면에서는 늘 세로로 쌓는다 */
@media (max-width: 599.98px) { .sign-out-actions { flex-direction: column; align-items: flex-start; } }
.sign-out-error { margin: var(--sp-8) 0 0; }
</style>
