<script setup>
// 보안 · 계정의 비밀번호 재설정 코드 구역. 받아 두었는지 보이고 받는 창을 연다(DEC-346). 읽지 못했으면 받지 않음이라고 하지 않는다. 계정이 바뀌면 부모가 :key로 새로 만든다.
import { nextTick, ref } from 'vue'
import { loadResetCode, resetCode, usesResetCode } from '../../features/account/resetCode.mjs'
import { formatDate } from '../../features/i18n/locale.mjs'
import { dayBoundary } from '../../features/records/dayBoundary.mjs'
import TbBadge from '../../design-system/components/TbBadge.vue'
import TbButton from '../../design-system/components/TbButton.vue'
import TbStateView from '../../design-system/components/TbStateView.vue'
import ResetCodeDialog from './ResetCodeDialog.vue'
import { bodyLocale, tr } from '../../store/locale'

const open = ref(false)
const again = ref(false)
const note = ref('')
const titleEl = ref(null)
void loadResetCode()
const dateText = () => formatDate(resetCode.changedAt, bodyLocale.value, { year: 'numeric', month: 'long', day: 'numeric', timeZone: dayBoundary.state.timeZone || undefined })

function start() {
  note.value = ''
  again.value = resetCode.issued
  open.value = true
}
async function closed(text) {
  open.value = false
  note.value = text
  await nextTick()
  // 창이 연 단추로 포커스를 돌려준다. 상태를 읽지 못해 그 단추가 사라졌으면 제목이 받는다
  if (document.activeElement === document.body) titleEl.value?.focus()
}
</script>

<template>
  <section v-if="usesResetCode" class="reset-code" aria-labelledby="reset-code-title">
    <div class="reset-code-head">
      <div id="reset-code-title" ref="titleEl" class="section-label" tabindex="-1">{{ tr('비밀번호 재설정 코드') }}</div>
      <TbBadge v-if="resetCode.status === 'ready'" variant="status" :tone="resetCode.issued ? 'success' : 'neutral'" :label="resetCode.issued ? `${tr('받음')} · ${dateText()}` : tr('받지 않음')" />
    </div>
    <TbStateView v-if="resetCode.status === 'error'" state="error" :title="tr('재설정 코드 상태를 불러오지 못했어요')" :action="{ label: tr('다시 시도'), onClick: loadResetCode }" />
    <TbStateView v-else-if="resetCode.status !== 'ready'" state="loading" :title="tr('재설정 코드 상태를 불러오는 중이에요')" />
    <template v-else>
      <p>{{ tr('비밀번호를 잊었을 때 이 코드로 새로 정할 수 있어요.') }}</p>
      <TbButton @click="start">{{ resetCode.issued ? tr('다시 받기') : tr('코드 받기') }}</TbButton>
    </template>
    <p class="reset-code-result" role="status">{{ tr(note) }}</p>
    <ResetCodeDialog v-if="open" :again="again" @close="closed" />
  </section>
</template>

<style scoped>
.reset-code { margin-bottom: var(--sp-24); }
.reset-code-head { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-4) var(--sp-8); }
.reset-code > p { margin: 0 0 var(--sp-12); color: var(--c-muted); font-size: var(--t-label-size); line-height: var(--t-label-line); }
.reset-code > p.reset-code-result { margin: 0; }
.reset-code > p.reset-code-result:not(:empty) { margin-top: var(--sp-8); }
@media (max-width: 599.98px) { .reset-code > .tb-button { width: 100%; } }
</style>
