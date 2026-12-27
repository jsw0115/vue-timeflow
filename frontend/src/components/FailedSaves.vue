<!-- 저장·삭제하는 중에 다른 곳으로 옮긴 뒤 실패한 기록을 화면 위에 알린다. 다시 보내거나 열거나 닫을 때까지 남는다(DEC-177, IMP-076 (12)). -->
<script setup>
import { nextTick, ref, watch } from 'vue'
import { tr } from '../store/locale'
import { failedSaves, retryFailedSave, openFailedSave, dismissFailedSave } from '../features/records/failedSaves.mjs'
import TbButton from '../design-system/components/TbButton.vue'

const text = ({ reason, name, removal }) => (removal
  ? {
      conflict: tr('‘{name}’을(를) 다른 기기에서 먼저 고쳐서 삭제하지 않았어요.', { name }),
      unknown: tr('‘{name}’이(가) 삭제됐는지 알 수 없어요.', { name }),
    }[reason] ?? tr('‘{name}’을(를) 삭제하지 못했어요.', { name })
  : {
      conflict: tr('‘{name}’을(를) 다른 기기에서 먼저 고쳤어요.', { name }),
      unknown: tr('‘{name}’이(가) 저장됐는지 알 수 없어요.', { name }),
    }[reason] ?? tr('‘{name}’을(를) 저장하지 못했어요.', { name }))
// 삭제는 견줄 입력이 없어 열 때 늘 "확인하기"다
const label = ({ reason, action, busy, removal }) => {
  if (action === 'retry') return removal ? (busy ? tr('삭제하는 중') : tr('다시 삭제')) : busy ? tr('저장하는 중') : tr('다시 저장')
  return busy ? tr('불러오는 중') : !removal && ['conflict', 'changed'].includes(reason) ? tr('비교하기') : tr('확인하기')
}
const trash = ({ removal, action }) => removal && action === 'retry'
const root = ref(null)
const firstButton = () => root.value?.querySelector('button')
// 포커스가 있던 알림이 사라지면 본문으로 옮기고, 남은 알림이 있으면 거기로 보낸다. 지우기 전에 옮겨야 함께 열리는 창이 닫힐 때도 본문으로 돌아온다
watch(() => failedSaves.length, async (now, was) => {
  if (now > was || !root.value?.contains(document.activeElement)) return
  const main = document.getElementById('main-content')
  main?.focus({ preventScroll: true })
  await nextTick()
  if (document.activeElement === main) firstButton()?.focus()
})
// 알림은 남고 누른 단추만 사라지는 때도 있다(다시 저장이 404로 끝남)
async function press(run, key) {
  await run(key)
  await nextTick()
  if (document.activeElement === document.body) firstButton()?.focus()
}
</script>

<template>
  <div v-if="failedSaves.length" ref="root" class="callout failed-saves">
    <div v-for="save in failedSaves" :key="save.key" class="failed-save">
      <p :id="'failed-save-' + save.key" role="alert">{{ [text(save), ...save.notes.map((note) => tr(note))].join(' ') }}</p>
      <textarea v-if="save.typed" readonly rows="3" :aria-label="tr('내 입력')" :value="save.typed"></textarea>
      <div class="failed-save-actions">
        <TbButton v-if="save.action" :variant="trash(save) ? 'ghost' : 'secondary'" :icon="trash(save) ? 'trash' : undefined" :loading="save.busy" :aria-describedby="'failed-save-' + save.key" @click="press(save.action === 'retry' ? retryFailedSave : openFailedSave, save.key)">{{ label(save) }}</TbButton>
        <button type="button" class="button-text" :disabled="save.busy" :aria-describedby="'failed-save-' + save.key" @click="press(dismissFailedSave, save.key)">{{ tr('닫기') }}</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* 답은 30초 뒤에도 온다. 그사이 내려 읽고 있어도 보이게 본문 위쪽에 붙어 있고, 여럿이어도 화면을 다 가리지 않는다 */
.failed-saves { position: sticky; top: 0; z-index: var(--z-sticky); max-height: calc(var(--vh, 1vh) * 40); overflow-y: auto; }
/* Shift+Tab으로 올라갈 때 초점이 알림 뒤에 가려지지 않게 한다. shortcut: Safari 15.4 전에는 :has를 몰라 가려질 수 있다. 그 버전에서 문제가 되면 main에 클래스를 단다 */
:global(main:has(> .failed-saves)) { scroll-padding-top: calc(var(--vh, 1vh) * 40); }
.failed-save { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-md); }
.failed-save + .failed-save { margin-top: var(--space-lg); padding-top: var(--space-lg); border-top: 1px solid var(--color-hairline); }
.failed-save p { flex: 1 1 15rem; color: var(--c-ink); overflow-wrap: anywhere; }
.failed-save textarea { flex: 1 0 100%; padding: var(--space-md) var(--space-lg); }
.failed-save-actions { display: flex; flex-wrap: wrap; gap: var(--space-md); }
</style>
