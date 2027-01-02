<!-- 계정 정보(시간대·하루 시작 시각)를 못 불러온 동안 원인과 다시 불러오기를 보인다(PR-09 후속 6, IMP-041, DEC-95·DEC-96). -->
<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { session } from '../features/auth/session.js'
import { dayBoundary } from '../features/records/dayBoundary.mjs'
import { tr } from '../store/locale'

defineProps({ message: { type: String, default: '계정 정보(시간대·하루 시작 시각)를 불러오지 못해 계정 기준 오늘을 확인할 수 없어요.' } })
const root = ref(null)
const busy = ref(false)
const done = ref(false)
const failed = computed(() => !!session.userId && dayBoundary.state.status === 'error')
// 다시 불러오는 중에도, 성공한 직후에도 같은 요소를 유지해 버튼이 사라져도 포커스가 body로 떨어지지 않게 한다
const shown = computed(() => !!session.userId && (failed.value || busy.value || done.value))
defineExpose({ shown }) // 안내가 보일 때만 입력의 설명으로 잇는다
watch(() => dayBoundary.state.status, status => { if (status !== 'ready') done.value = false })
async function reload() {
  if (busy.value) return
  busy.value = true
  done.value = false
  await dayBoundary.load()
  busy.value = false
  if (dayBoundary.state.status !== 'ready') return
  done.value = true
  await nextTick()
  // 불러오는 사이 사용자가 다른 입력으로 옮겼으면 포커스를 빼앗지 않는다. 버튼이 사라져 포커스가 body로 떨어질 때만 옮긴다
  const active = document.activeElement
  if (!active || active === document.body || root.value?.contains(active)) root.value?.focus()
}
</script>

<template>
  <div v-if="shown" ref="root" class="account-day-notice" tabindex="-1">
    <!-- 낭독 영역에는 글만 둔다 -->
    <p class="input-field-help" :data-state="done ? undefined : 'error'" role="status">{{ done ? tr('계정 정보를 불러왔어요.') : tr(message) }}</p>
    <button v-if="!done" type="button" class="button-secondary" :aria-busy="busy ? 'true' : undefined" :aria-disabled="busy ? 'true' : undefined" @click="reload">{{ busy ? tr('불러오는 중') : tr('다시 불러오기') }}</button>
  </div>
</template>
