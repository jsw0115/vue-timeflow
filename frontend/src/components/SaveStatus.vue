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
const label = computed(() => (props.state.error?.kind === 'unread' ? '다시 불러오기' : '다시 시도'))
// 누른 단추는 요청이 끝날 때까지 남긴다. 중간에 사라지면 키보드 포커스를 잃는다
const pressed = ref('')
watch(() => props.state.status, (status) => { if (status !== 'saving') pressed.value = '' })
const canRetry = computed(() => (props.state.status === 'saving' ? !!pressed.value : props.state.status === 'failed' && !['invalid', 'notFound'].includes(props.state.error?.kind)))
function retry() {
  if (props.state.status === 'saving') return
  pressed.value = label.value
  emit('retry')
}
</script>
<template>
  <div class="save-status" role="status">
    <template v-if="text">
      <span class="input-field-help" :data-state="state.status === 'failed' ? 'error' : state.status === 'saved' ? 'success' : undefined">{{ tr(text) }}</span>
      <button v-if="canRetry" type="button" class="button-secondary" :aria-busy="pressed ? 'true' : undefined" @click="retry">{{ tr(pressed || label) }}</button>
    </template>
  </div>
</template>
<style>
.save-status { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-md); margin-top: var(--space-md); }
.save-status:empty { display: none; }
</style>
