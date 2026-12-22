<script setup>
// 로그아웃 상태에서 고른 값이 로그인한 뒤 어떻게 되는지 알리고, 올리던 값이 섞였으면 모두 비우게 한다(DEC-105·DEC-106).
import { computed, nextTick, ref } from 'vue'
import { session } from '../features/auth/session.js'
import { tr } from '../store/locale'
import { HELD_NOTE, forgetLocal, localNote } from '../store/startLocal.js'
import { tbConfirm } from '../design-system/components/tbConfirm.js'

const props = defineProps({ part: { type: String, required: true } })
const note = computed(() => localNote(props.part))
const cleared = ref(false)
const status = ref(null)
async function clear() {
  if (!(await tbConfirm({
    tone: 'destructive',
    title: tr('이 브라우저에서 고른 값을 비울까요?'),
    description: tr('로그아웃 상태에서 고른 유형·내 메뉴·홈 위젯·커리어 목표를 이 브라우저에서 지워요. 계정에 저장된 값은 바뀌지 않지만, 여기서 지운 값은 되돌릴 수 없어요.'),
    confirmLabel: tr('비우고 새로 고르기'),
  }))) return
  forgetLocal()
  cleared.value = true
  // 누른 단추가 사라지므로 결과 문구로 포커스를 옮긴다
  await nextTick()
  status.value?.focus()
}
</script>

<template>
  <div v-if="note || (cleared && !session.userId)" class="local-pick-note">
    <p ref="status" class="input-field-help" role="status" tabindex="-1">{{ note ? tr(note) : tr('비웠어요. 이제 고르는 값은 다음에 로그인하는 계정에 저장된 설정이 없으면 올라가요.') }}</p>
    <button v-if="note === HELD_NOTE" type="button" class="button-text" @click="clear">{{ tr('비우고 새로 고르기') }}</button>
  </div>
</template>
