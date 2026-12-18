<script setup>
// 만들기 종류 고르기·필터·짧은 폼을 띄우는 바텀 시트(COMPONENT_SPECIFICATION 6-4). 600 미만은 아래 시트, 600 이상은 가운데 대화상자다.
import { computed, ref, toRef, useId, watch } from 'vue'
import TbButton from './TbButton.vue'
import TbIconButton from './TbIconButton.vue'
import { tr } from '../../store/locale'
import { useOverlayFocus } from '../../composables/useOverlayFocus.js'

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
// 열 때마다 처음 단계로 돌아간다
watch(() => props.open, (isOpen) => { if (isOpen) detent.value = pick() })
// 끌기는 두지 않는다. 높이 단계는 이 버튼 하나로 바꾸고 키보드·화면 읽기로도 같다(명세 6-4 "끌기 대신 쓸 수 있는 버튼")
const canResize = computed(() => props.detents.includes('medium') && props.detents.includes('large'))
const toggleDetent = () => { if (canResize.value) detent.value = detent.value === 'large' ? 'medium' : 'large' }
// 닫을 수 없는 시트는 닫기 버튼을 그리지 않고 Esc·스크림·뒤로 가기도 무시한다(행동 slot이 끝낸다)
const dismiss = () => { if (props.dismissible) emit('close') }
// 처음 포커스는 제목(data-initial-focus, PLATFORM 4-6). 닫으면 연 요소로 돌아간다
useOverlayFocus(toRef(props, 'open'), box, { onClose: dismiss })
// 스크림에서 누르기 시작해 스크림에서 뗀 경우만 닫는다(시트 안에서 글을 고르다 밖에서 손을 떼도 닫히지 않게)
let pressedScrim = false
const pressScrim = (event) => { pressedScrim = event.target === event.currentTarget }
const clickScrim = (event) => {
  if (pressedScrim && event.target === event.currentTarget) dismiss()
  pressedScrim = false
}
</script>

<template>
  <Teleport v-if="open" to="body">
    <div class="tb-sheet-scrim" @pointerdown="pressScrim" @click="clickScrim">
      <div ref="box" class="tb-sheet" role="dialog" aria-modal="true" :aria-labelledby="titleId" :data-detent="detent">
        <!-- 손잡이는 장식이다(끌기 없음). 닫을 수 없는 시트는 끌어 닫을 수 있을 것처럼 보이지 않게 그리지 않는다 -->
        <span v-if="dismissible" class="tb-sheet-handle" aria-hidden="true"></span>
        <div class="tb-sheet-head">
          <h2 :id="titleId" class="tb-sheet-title" tabindex="-1" data-initial-focus>{{ title }}</h2>
          <TbButton v-if="canResize" variant="ghost" class="tb-sheet-resize" @click="toggleDetent">{{ detent === 'large' ? tr('작게 보기') : tr('크게 보기') }}</TbButton>
          <TbIconButton v-if="dismissible" icon="close" :label="tr('닫기')" @click="dismiss" />
        </div>
        <div class="tb-sheet-body"><slot /></div>
        <div v-if="$slots.actions" class="tb-sheet-actions"><slot name="actions" /></div>
      </div>
    </div>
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
}
.tb-sheet[data-detent="medium"] { max-height: calc(var(--vh, 1vh) * 50); }
.tb-sheet[data-detent="large"] { height: calc(var(--vh, 1vh) * 92); }
@supports (height: 100dvh) {
  .tb-sheet { max-height: 92dvh; }
  .tb-sheet[data-detent="medium"] { max-height: 50dvh; }
  .tb-sheet[data-detent="large"] { height: 92dvh; }
}
/* 손잡이 36x4는 장식이다. 끌어서 바꾸지 않는다 */
.tb-sheet-handle {
  flex: none;
  width: calc(var(--sp-32) + var(--sp-4));
  height: var(--sp-4);
  margin: var(--sp-8) auto 0;
  border-radius: var(--r-full);
  background: var(--c-line-strong);
  /* 끌 수 있는 손잡이처럼 보이지 않게 커서·포인터를 받지 않는다 */
  pointer-events: none;
}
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
.tb-sheet-title:focus { outline: none; }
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
</style>
