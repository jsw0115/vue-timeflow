<!-- 로그인 상태에서 서버 목록을 불러오는 중이거나 불러오지 못했을 때 알리고 다시 시도하게 한다(BUG-007). 이 상태에서는 화면이 빈 목록 문구를 숨긴다(listPending). -->
<script setup>
import { nextTick, ref, watch } from 'vue'
import { tr } from '../store/locale'
import { listFailed, listLoading } from '../features/records/listLoadState.mjs'
// quiet: 처음 읽는 중에는 말하지 않는다(화면이 다른 곳에서 알릴 때)
const props = defineProps({ store: { type: Object, required: true }, loading: { type: String, required: true }, failed: { type: String, required: true }, quiet: Boolean })
// 다시 읽는 동안에도 같은 요소를 두어 포커스를 잃지 않고, 바뀐 글이 낭독된다
const retrying = ref(false)
const box = ref(null)
function retry() {
  if (retrying.value) return
  retrying.value = true
  return props.store.reload()
}
// 요청이 아니라 목록 상태를 따른다. 사이에 계정이 바뀌면 앞 요청의 끝을 기다리지 않는다
watch(() => retrying.value && !listLoading(props.store), async (done) => {
  if (!done) return
  const focused = box.value?.contains(document.activeElement), area = box.value?.parentElement
  retrying.value = false
  await nextTick()
  // 다 읽어 단추가 사라지면 포커스가 body로 떨어지지 않게 목록을 담은 영역으로 옮긴다
  if (focused && !box.value && area) { area.tabIndex = -1; area.focus() }
}, { flush: 'post' })
</script>

<template>
  <p v-if="listLoading(store) && !quiet && !retrying" class="input-field-help" role="status">{{ tr(loading) }}</p>
  <div v-else-if="retrying || listFailed(store)" ref="box" class="empty-state" role="status"><p>{{ tr(retrying ? loading : failed) }}</p><button type="button" class="button-secondary" :aria-busy="retrying ? 'true' : undefined" :aria-disabled="retrying ? 'true' : undefined" @click="retry">{{ tr('다시 시도') }}</button></div>
</template>
