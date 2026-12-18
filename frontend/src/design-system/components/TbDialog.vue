<script setup>
// 되돌릴 수 없는 행동을 묻는 짧은 확인 대화상자(COMPONENT_SPECIFICATION 6-2). open으로만 열고 닫으며, 확인·취소·Esc는 알리기만 한다.
import { computed, ref, toRef, useId } from 'vue'
import TbButton from './TbButton.vue'
import { tr } from '../../store/locale'
import { useOverlayFocus } from '../../composables/useOverlayFocus.js'

const props = defineProps({
  open: { type: Boolean, default: false },
  title: { type: String, required: true },
  description: { type: String, default: undefined },
  confirmLabel: { type: String, required: true },
  // 기본 문구는 사전에서 온다(표시 언어를 따르게)
  cancelLabel: { type: String, default: undefined },
  tone: { type: String, default: 'default', validator: v => ['default', 'destructive'].includes(v) },
})
const emit = defineEmits(['confirm', 'cancel'])
const titleId = useId()
const descId = useId()
const box = ref(null)
const destructive = computed(() => props.tone === 'destructive')
const confirm = () => emit('confirm')
const cancel = () => emit('cancel')
// <dialog>·showModal 없이(iOS 14, D13) 포커스 가두기·바깥 숨김·포커스 복귀를 붙인다. Esc와 Android 뒤로 가기는 취소다
useOverlayFocus(toRef(props, 'open'), box, { onClose: cancel })
// 열 때 Teleport를 새로 붙여(v-if) body 끝에 둔다. 먼저 열린 모달·시트보다 뒤라 같은 z에서도 위에 그려진다
// 스크림에서 누르기 시작해 스크림에서 뗀 경우만 취소한다(Modal.vue와 같다). 파괴적 확인은 실수로 바깥을 눌러 넘어가지 않게 스크림을 무시한다
let pressedScrim = false
const pressScrim = (event) => { pressedScrim = event.target === event.currentTarget }
const clickScrim = (event) => {
  if (pressedScrim && event.target === event.currentTarget && !destructive.value) cancel()
  pressedScrim = false
}
</script>

<template>
  <Teleport v-if="open" to="body">
    <div class="tb-dialog-scrim" @pointerdown="pressScrim" @click="clickScrim">
      <div
        ref="box"
        class="tb-dialog"
        :role="destructive ? 'alertdialog' : 'dialog'"
        aria-modal="true"
        :aria-labelledby="titleId"
        :aria-describedby="description ? descId : undefined"
      >
        <h2 :id="titleId" class="tb-dialog-title">{{ title }}</h2>
        <p v-if="description" :id="descId" class="tb-dialog-desc">{{ description }}</p>
        <div class="tb-dialog-actions">
          <!-- 처음 포커스: 파괴적이면 취소, 아니면 실행(명세 6-2) -->
          <TbButton variant="secondary" :data-initial-focus="destructive ? '' : undefined" @click="cancel">{{ cancelLabel ?? tr('취소') }}</TbButton>
          <TbButton :variant="destructive ? 'destructive' : 'primary'" :data-initial-focus="destructive ? undefined : ''" @click="confirm">{{ confirmLabel }}</TbButton>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style>
/* inset은 Safari 14.1부터라 네 변을 따로 쓴다(D13) */
.tb-dialog-scrim {
  position: fixed;
  top: 0;
  right: 0;
  bottom: 0;
  left: 0;
  z-index: var(--z-modal);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: var(--sp-16);
  background: var(--c-scrim);
  animation: tb-dialog-fade var(--dur-enter) var(--ease-standard);
}
/* 폭 400(compact는 화면 폭 - 32는 scrim 안쪽 여백이 맡는다), 높이는 보이는 화면 안. --vh는 셸이 정하는 실행 중 값이다(D13) */
.tb-dialog {
  width: 100%;
  max-width: calc(var(--sp-40) * 10);
  max-height: calc(var(--vh, 1vh) * 100 - var(--sp-32));
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: var(--sp-24);
  border: 1px solid var(--c-line);
  border-radius: var(--r-16);
  background: var(--c-surface-raised);
  color: var(--c-ink);
  box-shadow: var(--shadow-modal);
  animation: tb-dialog-in var(--dur-enter) var(--ease-standard);
}
@supports (height: 100dvh) { .tb-dialog { max-height: calc(100dvh - var(--sp-32)); } }
.tb-dialog-title {
  margin: 0;
  font-size: var(--t-title-3-size);
  line-height: var(--t-title-3-line);
  font-weight: var(--t-title-3-weight);
  letter-spacing: var(--t-title-3-track);
}
.tb-dialog-desc {
  margin: var(--sp-8) 0 0;
  color: var(--c-ink-2);
  font-size: var(--t-body-size);
  line-height: var(--t-body-line);
}
/* 행동은 오른쪽 정렬, 이웃 사이 8 이상. 좁으면 줄을 바꾼다 */
.tb-dialog-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: var(--sp-8);
  margin-top: var(--sp-24);
}
/* iOS는 가로 두 칸 같은 폭(PLATFORM 7절). data-platform은 셸이 단다 */
:root[data-platform="ios"] .tb-dialog-actions > .tb-button { flex: 1 1 0; }
@keyframes tb-dialog-fade { from { opacity: 0; } }
@keyframes tb-dialog-in { from { opacity: 0; transform: scale(0.96); } }
/* 동작 줄이기: 크기 변화 없이 투명도만 */
@media (prefers-reduced-motion: reduce) {
  .tb-dialog { animation-name: tb-dialog-fade; }
}
:root[data-reduce-motion="on"] .tb-dialog { animation-name: tb-dialog-fade; }
</style>
