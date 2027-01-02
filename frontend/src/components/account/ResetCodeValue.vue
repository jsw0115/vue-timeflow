<script setup>
// 방금 받은 재설정 코드와 복사 단추. 보안 화면의 창과 가입 직후가 함께 쓴다. 코드는 저장소·주소에 넣지 않는다.
import { ref } from 'vue'
import TbButton from '../../design-system/components/TbButton.vue'
import { tr } from '../../store/locale'

const props = defineProps({ value: { type: String, required: true } })
const copied = ref('')
async function copy() {
  try { await navigator.clipboard.writeText(props.value); copied.value = 'done' } catch { copied.value = 'failed' }
}
</script>

<template>
  <div class="reset-code-value">
    <!-- 좁은 화면에서는 하이픈 자리에서 줄을 바꾼다 -->
    <p class="reset-code-text num" translate="no"><template v-for="(part, index) in value.split('-')" :key="index"><template v-if="index">-<wbr /></template>{{ part }}</template></p>
    <div class="reset-code-copy">
      <TbButton @click="copy">{{ tr('복사') }}</TbButton>
      <p role="status">{{ copied === 'done' ? tr('복사했어요') : copied === 'failed' ? tr('복사하지 못했어요. 글을 직접 골라 복사해 주세요.') : '' }}</p>
    </div>
  </div>
</template>

<style scoped>
.reset-code-value { display: grid; gap: var(--sp-8); min-width: 0; }
.reset-code-value p { margin: 0; }
.reset-code-value .reset-code-text { padding: var(--sp-12) var(--sp-16); border: 1px solid var(--c-line-strong); border-radius: var(--r-10); background: var(--c-surface); font-size: var(--t-body-size); line-height: var(--t-body-line); font-weight: var(--t-body-strong-weight); overflow-wrap: anywhere; user-select: text; }
.reset-code-copy { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-8); }
.reset-code-copy p { color: var(--c-muted); font-size: var(--t-label-size); line-height: var(--t-label-line); }
</style>
