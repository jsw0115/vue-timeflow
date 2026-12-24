<!-- 이력을 못 읽은 루틴은 체크박스 자리에 누를 수 없는 표시를 둔다. 체크 안 함으로 읽히지 않게 입력 요소를 쓰지 않는다(IMP-066 (1), DEC-162). -->
<script setup>
import { tr } from '../../store/locale'
defineProps({ failed: Boolean })
</script>

<template>
  <span class="routine-unread"><span aria-hidden="true">{{ failed ? '–' : '…' }}</span><span class="sr-only">{{ failed ? tr('확인하지 못함') : tr('확인 중') }}</span></span>
</template>

<style scoped>
.routine-unread { display: inline-grid; place-items: center; flex: none; width: var(--sp-16); height: var(--sp-16); color: var(--color-muted); }
</style>
