<!-- 저장·삭제하는 중에 다른 곳으로 옮긴 뒤 실패한 기록과, 로그인 전에 적다가 아직 채우지 않은 글(DEC-341)을 화면 위에 알린다. 다시 보내거나 열거나 닫을 때까지 남는다(DEC-177, IMP-076 (12)). -->
<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { tr } from '../store/locale'
import { failedSaves, retryFailedSave, openFailedSave, dismissFailedSave } from '../features/records/failedSaves.mjs'
import { dropKept, kept, keptEntries } from '../features/auth/keptDrafts.mjs'
import { openWaiting } from '../features/records/useKeptDraft.mjs'
import TbButton from '../design-system/components/TbButton.vue'
import { tbConfirm } from '../design-system/components/tbConfirm.js'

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
const router = useRouter()
// 보관한 글 중 화면에 아직 채우지 않은 것. 같은 계정으로 로그인한 뒤에만 있다
const waiting = computed(() => keptEntries().filter((entry) => !kept.filled.includes(entry.key)))
// 내부 ID와 종류는 사용자가 적은 글이 아니다
const texts = (value) => (typeof value === 'string' ? [value] : Object.entries(value ?? {}).flatMap(([key, inner]) => (/^(id|kind)$|Ids?$/.test(key) || !inner || !['string', 'object'].includes(typeof inner) ? [] : texts(inner))))
const written = (entry) => texts(entry.data).filter(Boolean).join('\n')
const copied = ref({ key: '', text: '' })
async function copyText(entry) {
  try { await navigator.clipboard.writeText(written(entry)); copied.value = { key: entry.key, text: '복사했어요' } } catch { copied.value = { key: entry.key, text: '복사하지 못했어요. 글을 직접 골라 복사해 주세요.' } }
}
async function discard(key) {
  if (await tbConfirm({ tone: 'destructive', title: tr('작성 중인 내용을 버릴까요?'), description: tr('지금까지 입력한 내용은 저장되지 않아요.'), confirmLabel: tr('버리기') })) dropKept(key)
}
const root = ref(null)
const firstButton = () => root.value?.querySelector('button')
// 포커스가 있던 알림이 사라지면 본문으로 옮기고, 남은 알림이 있으면 거기로 보낸다. 지우기 전에 옮겨야 함께 열리는 창이 닫힐 때도 본문으로 돌아온다
watch(() => failedSaves.length + waiting.value.length, async (now, was) => {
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
  <div v-if="failedSaves.length || waiting.length" ref="root" class="callout failed-saves">
    <div v-for="save in failedSaves" :key="save.key" class="failed-save">
      <p :id="'failed-save-' + save.key" role="alert">{{ [text(save), ...save.notes.map((note) => tr(note))].join(' ') }}</p>
      <textarea v-if="save.typed" readonly rows="3" :aria-label="tr('내 입력')" :value="save.typed"></textarea>
      <div class="failed-save-actions">
        <TbButton v-if="save.action" :variant="trash(save) ? 'ghost' : 'secondary'" :icon="trash(save) ? 'trash' : undefined" :loading="save.busy" :aria-describedby="'failed-save-' + save.key" @click="press(save.action === 'retry' ? retryFailedSave : openFailedSave, save.key)">{{ label(save) }}</TbButton>
        <button type="button" class="button-text" :disabled="save.busy" :aria-describedby="'failed-save-' + save.key" @click="press(dismissFailedSave, save.key)">{{ tr('닫기') }}</button>
      </div>
    </div>
    <div v-for="entry in waiting" :key="'kept:' + entry.key" class="failed-save">
      <p :id="'kept-' + entry.key" role="status">{{ entry.label }}</p>
      <!-- 원래 기록이 없어져 채울 곳이 없는 글이다 -->
      <textarea v-if="entry.gone" readonly rows="3" :aria-label="tr('내 입력')" :value="written(entry)"></textarea>
      <div class="failed-save-actions">
        <span v-if="entry.gone && copied.key === entry.key" class="input-field-help" role="status">{{ tr(copied.text) }}</span>
        <TbButton v-if="entry.gone" :aria-describedby="'kept-' + entry.key" @click="copyText(entry)">{{ tr('복사') }}</TbButton>
        <TbButton v-else :aria-describedby="'kept-' + entry.key" @click="openWaiting(entry.key, router)">{{ tr('열기') }}</TbButton>
        <button type="button" class="button-text" :aria-describedby="'kept-' + entry.key" @click="discard(entry.key)">{{ tr('버리기') }}</button>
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
