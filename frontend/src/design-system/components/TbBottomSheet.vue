<script setup>
// 만들기 종류 고르기·필터·짧은 폼을 띄우는 바텀 시트(COMPONENT_SPECIFICATION 6-4). 600 미만은 아래 시트, 600 이상은 가운데 대화상자다.
import { computed, nextTick, ref, toRef, useId, watch } from 'vue'
import TbButton from './TbButton.vue'
import TbIconButton from './TbIconButton.vue'
import { tr } from '../../store/locale'
import { useOverlayFocus } from '../../composables/useOverlayFocus.js'
import { closesSheet } from '../../utils/sheetDrag.mjs'

const props = defineProps({
  open: { type: Boolean, default: false },
  title: { type: String, required: true },
  detents: { type: Array, default: () => ['medium', 'large'], validator: v => v.length > 0 && v.every(d => d === 'medium' || d === 'large') },
  initial: { type: String, default: 'medium', validator: v => v === 'medium' || v === 'large' },
  dismissible: { type: Boolean, default: true },
})
const emit = defineEmits(['close'])
const titleId = useId()
const box = ref(null)
const pick = () => (props.detents.includes(props.initial) ? props.initial : props.detents[0])
const detent = ref(pick())
// 끌어 내린 거리(px)와 끌고 있는 포인터
const handle = ref(null)
const drag = ref(0)
let grab = null
// 열 때마다 처음 단계와 제자리로 돌아간다
watch(() => props.open, (isOpen) => { grab = null; if (isOpen) { detent.value = pick(); drag.value = 0 } })
// 높이 단계는 끌기가 아니라 이 버튼 하나로 바꾸고 키보드·화면 읽기로도 같다(명세 6-4 "끌기 대신 쓸 수 있는 버튼")
const canResize = computed(() => props.detents.includes('medium') && props.detents.includes('large'))
const toggleDetent = () => { if (canResize.value) detent.value = detent.value === 'large' ? 'medium' : 'large' }
// 닫을 수 없는 시트는 닫기 버튼을 그리지 않고 Esc·스크림·뒤로 가기도 무시한다(행동 slot이 끝낸다)
const dismiss = () => { if (props.dismissible) emit('close') }
// 처음 포커스는 제목(data-initial-focus, PLATFORM 4-6). 닫으면 연 요소로 돌아간다
useOverlayFocus(toRef(props, 'open'), box, { onClose: dismiss })
// 손잡이·머리를 아래로 끌면 따라 내려오고, 충분히 내려 놓으면 닫는다(DEC-316). 손잡이가 없거나(닫을 수 없음) 숨었으면(600 이상) 끌지 않는다
function startDrag(event) {
  if (!event.isPrimary || event.button || event.target.closest('button') || !handle.value?.getClientRects().length) return
  grab = { id: event.pointerId, y: event.clientY }
  event.currentTarget.setPointerCapture(event.pointerId)
}
const moveDrag = (event) => { if (grab?.id === event.pointerId) drag.value = Math.max(0, event.clientY - grab.y) }
const cancelDrag = () => { grab = null; drag.value = 0 }
async function endDrag(event) {
  if (grab?.id !== event.pointerId) return
  moveDrag(event); grab = null
  // 닫히면 놓은 자리에서 이어 내려가고, 부모가 열어 두면 제자리로 돌아간다
  if (closesSheet(drag.value, box.value.offsetHeight)) { dismiss(); await nextTick() }
  if (props.open) drag.value = 0
}
// 스크림에서 누르기 시작해 스크림에서 뗀 경우만 닫는다(시트 안에서 글을 고르다 밖에서 손을 떼도 닫히지 않게)
let pressedScrim = false
const pressScrim = (event) => { pressedScrim = event.target === event.currentTarget }
const clickScrim = (event) => {
  if (pressedScrim && event.target === event.currentTarget) dismiss()
  pressedScrim = false
}
</script>

<template>
  <Teleport to="body">
    <Transition name="tb-sheet">
      <div v-if="open" class="tb-sheet-scrim" @pointerdown="pressScrim" @click="clickScrim">
        <div ref="box" class="tb-sheet" role="dialog" aria-modal="true" :aria-labelledby="titleId" :data-detent="detent" :data-drag="drag ? '' : undefined" :style="drag ? { '--tb-sheet-drag': drag + 'px' } : undefined">
          <!-- 끌어 닫는 손잡이. 닫을 수 없는 시트는 끌어 닫을 수 있을 것처럼 보이지 않게 그리지 않는다 -->
          <span v-if="dismissible" ref="handle" class="tb-sheet-handle" aria-hidden="true" @pointerdown="startDrag" @pointermove="moveDrag" @pointerup="endDrag" @pointercancel="cancelDrag"></span>
          <div class="tb-sheet-head" @pointerdown="startDrag" @pointermove="moveDrag" @pointerup="endDrag" @pointercancel="cancelDrag">
            <h2 :id="titleId" class="tb-sheet-title" tabindex="-1" data-initial-focus>{{ title }}</h2>
            <TbButton v-if="canResize" variant="ghost" class="tb-sheet-resize" @click="toggleDetent">{{ detent === 'large' ? tr('작게 보기') : tr('크게 보기') }}</TbButton>
            <TbIconButton v-if="dismissible" icon="close" :label="tr('닫기')" @click="dismiss" />
          </div>
          <div class="tb-sheet-body"><slot /></div>
          <div v-if="$slots.actions" class="tb-sheet-actions"><slot name="actions" /></div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style>
/* inset은 Safari 14.1부터라 네 변을 따로 쓴다(D13) */
.tb-sheet-scrim {
  position: fixed;
  top: 0;
  right: 0;
  bottom: 0;
  left: 0;
  z-index: var(--z-sheet);
  display: flex;
  align-items: flex-end;
  justify-content: center;
  background: var(--c-scrim);
  animation: tb-sheet-fade var(--dur-enter) var(--ease-standard);
}
/* 높이 단계: medium은 화면 50%까지(내용이 짧으면 내용 높이), large는 92%. --vh는 셸이 정하는 실행 중 값이고(D13) 지원하면 아래 @supports가 덮는다 */
.tb-sheet {
  display: flex;
  flex-direction: column;
  width: 100%;
  max-height: calc(var(--vh, 1vh) * 92);
  padding-bottom: env(safe-area-inset-bottom, 0);
  border: 1px solid var(--c-line);
  border-bottom: 0;
  border-radius: var(--r-16) var(--r-16) 0 0;
  background: var(--c-surface-raised);
  color: var(--c-ink);
  box-shadow: var(--shadow-modal);
  animation: tb-sheet-in var(--dur-enter) var(--ease-standard);
  transition: transform var(--dur-state) var(--ease-standard);
}
.tb-sheet[data-drag] { transform: translateY(var(--tb-sheet-drag)); transition: none; }
.tb-sheet[data-detent="medium"] { max-height: calc(var(--vh, 1vh) * 50); }
.tb-sheet[data-detent="large"] { height: calc(var(--vh, 1vh) * 92); }
@supports (height: 100dvh) {
  .tb-sheet { max-height: 92dvh; }
  .tb-sheet[data-detent="medium"] { max-height: 50dvh; }
  .tb-sheet[data-detent="large"] { height: 92dvh; }
}
/* 손잡이와 머리는 끌어 닫는 자리라 브라우저의 스크롤·확대가 가로채지 않게 한다 */
.tb-sheet-handle,
.tb-sheet-head { touch-action: none; }
/* 보이는 손잡이는 36x4다 */
.tb-sheet-handle {
  position: relative;
  flex: none;
  width: calc(var(--sp-32) + var(--sp-4));
  height: var(--sp-4);
  margin: var(--sp-8) auto 0;
  border-radius: var(--r-full);
  background: var(--c-line-strong);
}
/* 가는 막대를 손가락으로 잡을 수 있게 누르는 자리를 넓힌다 */
.tb-sheet-handle::before { content: ""; position: absolute; top: calc(var(--sp-8) * -1); right: calc(var(--sp-48) * -1); bottom: calc(var(--sp-8) * -1); left: calc(var(--sp-48) * -1); }
.tb-sheet-head {
  flex: none;
  display: flex;
  align-items: center;
  gap: var(--sp-8);
  padding: var(--sp-8) var(--sp-8) 0 var(--sp-16);
}
.tb-sheet-title {
  flex: 1;
  min-width: 0;
  margin: 0;
  font-size: var(--t-title-3-size);
  line-height: var(--t-title-3-line);
  font-weight: var(--t-title-3-weight);
  letter-spacing: var(--t-title-3-track);
}
/* 제목은 열 때 포커스만 받는 자리라(조작 요소가 아니다) 링을 그리지 않는다 */
.tb-sheet .tb-sheet-title:focus { outline: none; }
.tb-sheet-resize { flex: none; }
.tb-sheet-body {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: var(--sp-16);
}
.tb-sheet-actions {
  flex: none;
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: var(--sp-8);
  padding: var(--sp-12) var(--sp-16);
  border-top: 1px solid var(--c-line);
}
@keyframes tb-sheet-fade { from { opacity: 0; } }
@keyframes tb-sheet-in { from { transform: translateY(100%); } }
@keyframes tb-sheet-pop { from { opacity: 0; transform: scale(0.96); } }

/* 600 이상은 가운데 대화상자(명세 6-1: medium 이상은 시트 대신 TbModal sm 크기). 높이 단계·손잡이는 쓰지 않는다 */
@media (min-width: 600px) {
  .tb-sheet-scrim { align-items: center; padding: var(--sp-16); }
  .tb-sheet,
  .tb-sheet[data-detent] {
    max-width: calc(var(--sp-40) * 10);
    height: auto;
    max-height: calc(var(--vh, 1vh) * 100 - var(--sp-48));
    padding-bottom: 0;
    border-bottom: 1px solid var(--c-line);
    border-radius: var(--r-16);
    animation-name: tb-sheet-pop;
  }
  @supports (height: 100dvh) {
    .tb-sheet,
    .tb-sheet[data-detent] { max-height: calc(100dvh - var(--sp-48)); }
  }
  .tb-sheet-handle,
  .tb-sheet-resize { display: none; }
  .tb-sheet-head { padding-top: var(--sp-16); }
}
/* 동작 줄이기: 밀려 올라오거나 커지지 않고 투명도만 */
@media (prefers-reduced-motion: reduce) {
  .tb-sheet,
  .tb-sheet[data-detent] { animation-name: tb-sheet-fade; }
}
:root[data-reduce-motion="on"] .tb-sheet { animation-name: tb-sheet-fade; }
/* 닫힘: 바탕은 옅어지고 시트는 (끌던 자리에서) 내려간다. 600 이상과 동작 줄이기는 옅어지기만 한다. 끌기·여는 움직임을 덮게 맨 뒤에 둔다 */
.tb-sheet-leave-active { animation: none; transition: background-color var(--dur-exit) var(--ease-exit); pointer-events: none; }
.tb-sheet-leave-active .tb-sheet { animation: none; transition: transform var(--dur-exit) var(--ease-exit), opacity var(--dur-exit) var(--ease-exit); }
.tb-sheet-leave-to { background-color: transparent; }
.tb-sheet-leave-to .tb-sheet { transform: translateY(100%); }
@media (min-width: 600px) {
  .tb-sheet-leave-to .tb-sheet { transform: none; opacity: 0; }
}
@media (prefers-reduced-motion: reduce) {
  .tb-sheet-leave-to .tb-sheet { transform: none; opacity: 0; }
}
:root[data-reduce-motion="on"] .tb-sheet-leave-to .tb-sheet { transform: none; opacity: 0; }
</style>
