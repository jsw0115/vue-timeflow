<script setup>
// 내 메뉴·위젯 설정에서 계정에 저장하지 못한 값이 어디에 있는지 알리고, 이 기기에 남겨 둔 값을 바로 보내게 한다(DEC-62).
import { computed, nextTick, ref } from 'vue'
import { tr } from '../../store/locale'
import { personaStart, resendStart } from '../../store/personaStart'
import { session } from '../auth/session.js'
import { WAITING_NOTE } from '../start/startAccount.mjs'

const note = ref(null)
// 단추로 보내기를 마친 계정. 포커스가 안내를 떠나면 비워, 이어서 고친 값이나 다음 계정의 값까지 저장했다고 알리지 않는다
const sentBy = ref(null)
const sending = computed(() => personaStart.resend === 'sending')
const saved = computed(() => !personaStart.syncError && sentBy.value && sentBy.value === session.userId)
async function sendNow() {
  if (sending.value) return
  const user = session.userId
  await resendStart()
  if (personaStart.resend || personaStart.syncError || session.userId !== user) return
  sentBy.value = user
  await nextTick()
  // 단추가 사라지므로 포커스를 결과로 옮긴다
  note.value?.focus()
}
</script>

<template>
  <p ref="note" class="input-field-help" role="status" tabindex="-1" @blur="sentBy = null" :data-state="saved ? 'success' : personaStart.syncError && personaStart.syncError !== WAITING_NOTE ? 'error' : undefined">{{ sending ? tr('남겨 둔 값을 계정에 보내는 중이에요.') : saved ? tr('계정에 저장했어요.') : tr(personaStart.syncError) }}</p>
  <button v-if="personaStart.resend" type="button" class="button-secondary" :aria-busy="sending ? 'true' : undefined" :aria-disabled="sending ? 'true' : undefined" @click="sendNow">{{ sending ? tr('보내는 중') : tr('지금 보내기') }}</button>
</template>
