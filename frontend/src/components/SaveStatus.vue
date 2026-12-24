<!-- 저장 요청의 진행·성공·실패를 사실대로 알리고 실패하면 다시 시도할 수 있게 한다(PR-07, UF-82·UF-83). -->
<script setup>
import { tr } from '../store/locale'
import { computed, ref, watch } from 'vue'
const props = defineProps({
  state: { type: Object, required: true },
  mode: { type: String, default: 'server' },
  savedText: { type: String, default: '' },
})
const emit = defineEmits(['retry'])
const text = computed(() => {
  if (props.state.status === 'saving') return '저장하는 중이에요.'
  if (props.state.status === 'saved') return props.savedText || (props.mode === 'local' ? '이 브라우저에 저장했어요.' : '저장했어요.')
  if (props.state.status === 'failed') return props.state.message
  return ''
})
const shown = computed(() => {
  const whole = tr(text.value), head = props.state.status === 'failed' ? props.state.error?.partialMessage : ''
  // 합친 문구가 통째로 사전에 없으면 앞 문장(무엇이 저장됐는지)과 뒤의 까닭을 따로 옮긴다. 서버 문장이 붙어도 앞은 번역된다
  return whole === text.value && head && whole.startsWith(`${head} `) ? `${tr(head)} ${tr(whole.slice(head.length + 1))}` : whole
})
const label = computed(() => (props.state.error?.kind === 'unread' ? '다시 불러오기' : '다시 시도'))
const canRetry = computed(() => props.state.status === 'failed' && !['invalid', 'notFound'].includes(props.state.error?.kind))
// 저장하는 동안 단추가 사라지고 창의 입력도 잠겨 키보드 포커스가 풀린다. 끝나면 누른 단추로, 단추가 없으면(삭제됨 등) 결과 문구로 돌려준다
const button = ref(null), note = ref(null)
let pressed = false
watch(() => props.state.status, (status) => {
  if (status === 'saving' || !pressed) return
  pressed = false
  if (document.activeElement === document.body) (button.value ?? note.value)?.focus()
}, { flush: 'post' })
function retry() {
  pressed = true
  emit('retry')
}
</script>
<template>
  <div class="save-status" role="status">
    <template v-if="text">
      <span ref="note" tabindex="-1" class="input-field-help" :data-state="state.status === 'failed' ? 'error' : state.status === 'saved' ? 'success' : undefined">{{ shown }}</span>
      <button v-if="canRetry" ref="button" type="button" class="button-secondary" @click="retry">{{ tr(label) }}</button>
    </template>
  </div>
</template>
<style>
.save-status { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-md); margin-top: var(--space-md); }
.save-status:empty { display: none; }
</style>
