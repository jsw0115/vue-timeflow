<!-- 로그인 전에 적던 내용을 다시 채웠다고 화면 안에서 알린다. 닫아도 보관한 내용은 저장하거나 버릴 때까지 남는다(DEC-341~343). -->
<script setup>
import { onMounted, ref, watch } from 'vue'
import { tr } from '../store/locale'

/** draft는 useKeptDraft가 돌려준 것이다. */
const props = defineProps({ draft: { type: Object, required: true } })
const note = ref(null), closed = ref(false)
watch(props.draft.restored, () => { closed.value = false })
// 채워지면 무엇이 바뀌었는지 먼저 읽게 한다
const focus = () => note.value?.focus()
onMounted(focus)
watch(props.draft.restored, focus, { flush: 'post' })
function close() {
  // 단추가 사라지기 전에 본문으로 옮긴다
  document.getElementById('main-content')?.focus({ preventScroll: true })
  closed.value = true
}
</script>

<template>
  <p v-if="draft.restored.value && !closed" ref="note" class="callout" role="status" tabindex="-1" data-initial-focus>{{ tr('로그인 전에 적던 내용을 다시 채웠어요. 아직 저장되지 않았어요.') }}<template v-if="draft.maybeSaved.value"> {{ tr('이미 저장됐을 수 있어요. 목록을 확인한 뒤 저장해 주세요.') }}</template> <button type="button" class="button-text" @click="close">{{ tr('닫기') }}</button></p>
</template>
