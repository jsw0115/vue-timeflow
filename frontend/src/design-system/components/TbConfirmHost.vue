<script setup>
// tbConfirm()으로 연 확인을 TbDialog로 그리는 자리. App.vue에 한 번만 둔다.
import { ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import TbDialog from './TbDialog.vue'
import { confirmState } from './tbConfirm.js'

const route = useRoute()
// 열린 확인은 떠나는 화면의 일을 묻는 것이라, 경로가 바뀌면 실행하지 않은 것(false)으로 닫는다. 쿼리만 바뀌는 이동은 그대로 둔다
watch(() => route.path, () => confirmState.resolve?.(false))
// 새 확인이 앞의 확인을 바꾸면 대화상자를 새로 그려 처음 포커스를 다시 잡는다
const generation = ref(0)
watch(() => confirmState.resolve, (resolve) => { if (resolve) generation.value += 1 })
</script>

<template>
  <TbDialog
    v-if="confirmState.open"
    :key="generation"
    :open="true"
    :title="confirmState.opts.title"
    :description="confirmState.opts.description"
    :confirm-label="confirmState.opts.confirmLabel"
    :cancel-label="confirmState.opts.cancelLabel"
    :tone="confirmState.opts.tone ?? 'default'"
    @confirm="confirmState.resolve?.(true)"
    @cancel="confirmState.resolve?.(false)"
  />
</template>
