<script>
// 살아 있는 호스트 수. 다시 그리기·핫 리로드로 새 호스트가 먼저 붙었으면 옛 호스트가 떨어질 때 열린 확인을 끝내지 않는다(새 호스트가 이어 그린다)
let mounted = 0
</script>

<script setup>
// tbConfirm()으로 연 확인을 TbDialog로 그리는 자리. RootApp.vue에 한 번만 둔다(사용자·관리자·셸 밖 화면 모두).
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import TbDialog from './TbDialog.vue'
import { confirmState } from './tbConfirm.js'

const route = useRoute()
// 열린 확인은 떠나는 화면의 일을 묻는 것이라, 경로가 바뀌면 실행하지 않은 것(false)으로 닫는다. 쿼리만 바뀌는 이동은 그대로 둔다
watch(() => route.path, () => confirmState.resolve?.(false))
// 새 확인이 앞의 확인을 바꾸면 대화상자를 새로 그려 처음 포커스를 다시 잡는다
const generation = ref(0)
watch(() => confirmState.resolve, (resolve) => { if (resolve) generation.value += 1 })
// 그릴 호스트가 하나도 남지 않으면 열린 확인은 false로 끝낸다(Promise가 매달리거나, 다음에 붙는 호스트에 지난 확인이 다시 뜨지 않게)
const attach = () => { mounted += 1 }
const release = () => {
  mounted = Math.max(0, mounted - 1)
  if (mounted === 0) confirmState.resolve?.(false)
}
onMounted(attach)
onBeforeUnmount(release)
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
