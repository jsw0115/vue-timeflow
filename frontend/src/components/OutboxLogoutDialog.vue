<!-- 보내지 않은 기록이 있을 때 로그아웃하면 보낸 뒤 로그아웃·기기에 남기기·지우기 중에서 고르게 한다(PR-12, UF-105). -->
<script setup>
import { tr, bodyLocale } from '../store/locale'
import { ref } from 'vue'
import TbModal from '../design-system/components/TbModal.vue'
import TbButton from '../design-system/components/TbButton.vue'
import { outbox, sendPending } from '../features/offline/offlineQueue.js'

// 실패할 수 있는 로그아웃(모든 기기)은 clearLater로 연다. 여기서 지우지 않고 지우는 함수를 logout에 실어, 끝난 뒤에 지우게 한다
const props = defineProps({ clearLater: Boolean })
const emit = defineEmits(['logout', 'close'])
const busy = ref('')
const notice = ref('')

// 보내거나 지우는 중에 닫히면 emit이 버려져 지우기만 끝나고 로그아웃되지 않는다
function close() {
  if (!busy.value) emit('close')
}
async function sendThenLogout() {
  if (busy.value) return
  busy.value = 'send'
  notice.value = ''
  try {
    await sendPending()
    if (outbox.state.items.length) { notice.value = tr('아직 {n}건을 보내지 못했어요. 연결을 확인하거나 다른 방법을 골라 주세요.', { n: outbox.state.items.length }); return }
    emit('logout')
  } finally { busy.value = '' }
}
async function clearThenLogout() {
  if (busy.value) return
  if (props.clearLater) { emit('logout', outbox.clear); return }
  busy.value = 'clear'
  notice.value = ''
  try {
    try { await outbox.clear() } catch { notice.value = '보내지 않은 기록을 지우지 못해 로그아웃하지 않았어요. 잠시 뒤 다시 눌러 주세요.'; return }
    emit('logout')
  } finally { busy.value = '' }
}
</script>

<template>
  <TbModal :title="tr('보내지 않은 기록이 있어요')" size="sm" @close="close">
    <p><template v-if="bodyLocale === 'ko'">보내지 않은 기록이 <span class="figure">{{ outbox.state.items.length }}</span>건 있어요. 로그아웃하기 전에 어떻게 할지 골라 주세요.</template><template v-else>{{ tr('보내지 않은 기록이 {n}건 있어요. 로그아웃하기 전에 어떻게 할지 골라 주세요.', { n: outbox.state.items.length }) }}</template></p>
    <p class="form-note">{{ tr('기기에 남기면 이 계정으로 다시 로그인했을 때 보내요. 다른 계정으로 로그인해도 보내지 않아요.') }}</p>
    <p v-if="notice" class="input-field-help" data-state="error" role="status">{{ tr(notice) }}</p>
    <template #footer>
      <TbButton variant="secondary" :disabled="!!busy" :loading="busy === 'clear'" @click="clearThenLogout">{{ busy === 'clear' ? tr('지우는 중') : tr('지우고 로그아웃') }}</TbButton>
      <TbButton variant="secondary" :disabled="!!busy" @click="emit('logout')">{{ tr('기기에 남기고 로그아웃') }}</TbButton>
      <TbButton variant="primary" :disabled="!!busy" :loading="busy === 'send'" @click="sendThenLogout">{{ busy === 'send' ? tr('보내는 중') : tr('보낸 뒤 로그아웃') }}</TbButton>
    </template>
  </TbModal>
</template>
