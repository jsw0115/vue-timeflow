<script setup>
import { tr } from '../store/locale'
import { ref, useId } from 'vue'
import EditPresence from './EditPresence.vue'
import { useOverlayFocus } from '../composables/useOverlayFocus.js'
defineProps({ wide: { type: Boolean, default: false }, title: { type: String, default: '' }, editResource: { type: String, default: '' } })
const emit = defineEmits(['close'])
const dialog = ref(null)
const titleId = useId()
// 네이티브 dialog 요소의 모달 열기는 Safari 15.4부터라 iOS 14(D13)에서 쓰지 않는다. div role=dialog에 포커스 가두기·바깥 숨김·Esc·포커스 복귀를 붙인다. 마운트된 동안 열려 있다
const open = ref(true)
useOverlayFocus(open, dialog, { onClose: () => emit('close') })
// 스크림에서 누르기 시작해 스크림에서 뗀 경우만 닫는다(카드 안에서 글을 고르다 밖에서 손을 떼도 작성 중인 내용이 닫히지 않게)
let pressedScrim = false
const pressScrim = (event) => { pressedScrim = event.target === event.currentTarget }
const clickScrim = (event) => { if (pressedScrim && event.target === event.currentTarget) emit('close'); pressedScrim = false }
</script>
<template>
  <Teleport to="body">
    <div class="app-dialog-scrim" @pointerdown="pressScrim" @click="clickScrim">
    <div ref="dialog" class="app-dialog" role="dialog" aria-modal="true" :aria-labelledby="titleId" tabindex="-1">
      <div class="modal-card" :class="{ wide }">
        <div class="modal-head">
          <h3 :id="titleId">{{ title }}</h3>
          <button type="button" class="icon" :aria-label="tr('닫기')" @click="emit('close')">×</button>
        </div>
        <div v-if="$slots.toolbar" class="modal-toolbar"><slot name="toolbar" /></div>
        <EditPresence v-if="editResource" :resource="editResource" />
        <div class="modal-body"><slot /></div>
        <div class="modal-footer"><slot name="footer"><button type="button" class="modal-secondary" @click="emit('close')">{{ tr('닫기') }}</button></slot></div>
      </div>
    </div>
    </div>
  </Teleport>
</template>
<style>
/* inset은 Safari 14.1부터라 네 변을 따로 쓴다(D13) */
.app-dialog-scrim { position: fixed; top: 0; right: 0; bottom: 0; left: 0; z-index: var(--z-modal); display: grid; place-items: center; background: var(--c-scrim); }
.app-dialog { padding: 0; border: 1px solid var(--color-hairline); border-radius: var(--radius-lg); background: var(--color-canvas); color: var(--color-foreground); width: min(720px, calc(100vw - 24px)); height: min(740px, calc(var(--vh, 1vh) * 100 - 24px)); max-width: calc(100vw - 24px); max-height: calc(var(--vh, 1vh) * 100 - 24px); overflow: hidden; }
@supports (height: 100dvh) { .app-dialog { height: min(740px, calc(100dvh - 24px)); max-height: calc(100dvh - 24px); } }
.app-dialog .modal-card, .app-dialog .modal-card.wide { width: 100%; height: 100%; max-width: none; max-height: none; box-shadow: none; display: flex; flex-direction: column; padding: 0; overflow: hidden; }
.app-dialog .modal-head { flex-shrink: 0; padding: 20px 24px; margin: 0; border-bottom: 1px solid var(--color-hairline); }
.modal-toolbar { padding: 16px 24px; flex-shrink: 0; }
.modal-body { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: 20px 24px; }
.modal-footer { display: flex; align-items: center; justify-content: flex-end; flex-wrap: wrap; gap: 12px; flex-shrink: 0; padding: 16px 24px; border-top: 1px solid var(--color-hairline); background: var(--color-canvas); }
.app-dialog .modal-footer .primary { width: auto; margin: 0; }
.modal-footer>.form-row { width: 100%; margin: 0; }
.modal-footer .chat-leave { margin-top: 0; }
.modal-secondary { padding: 10px 18px; border: 1px solid var(--color-hairline); border-radius: var(--radius-full); background: var(--color-canvas); color: var(--color-foreground); font-size: 13px; }
/* 색 선택은 전역 .modal-card input의 width:100%를 따르지 않고 견본 크기로 둔다. 높이는 입력 높이 토큰(44px)과 같다 */
.modal-card input[type=color] { width: auto; min-width: var(--input-height); height: var(--input-height); padding: var(--space-xs); cursor: pointer; }
@media(max-width: 480px) {
  .app-dialog .modal-head, .modal-body, .modal-footer { padding: 16px; }
  .modal-toolbar { padding: 12px 16px; }
}
</style>
