<script setup>
// 폼·미리보기 창(COMPONENT_SPECIFICATION 6-3). 마운트된 동안 열려 있고, 닫기는 알리기만 한다. 머리·발은 고정, 본문만 스크롤한다.
import { nextTick, onBeforeUnmount, ref, useId, watch } from 'vue'
import EditPresence from '../../components/EditPresence.vue'
import TbIconButton from './TbIconButton.vue'
import { lockFields } from './lockFields.js'
import { tbConfirm } from './tbConfirm.js'
import { closeGuard } from './closeGuard.js'
import { tr } from '../../store/locale'
import { useOverlayFocus } from '../../composables/useOverlayFocus.js'

const props = defineProps({
  title: { type: String, required: true },
  size: { type: String, default: 'md', validator: v => ['sm', 'md', 'lg'].includes(v) },
  // 저장하지 않은 입력이 있으면 ×·Esc·바깥 누르기 때 먼저 묻는다(Android 뒤로 가기는 closeTopOverlay가 연결되면 같은 길을 탄다). 발의 취소 버튼은 부모가 바로 닫는다
  dirty: { type: Boolean, default: false },
  // 서버 기록을 고치는 창: 같은 기록을 다른 창에서 열었으면 알린다(Modal.vue와 같다)
  editResource: { type: String, default: '' },
  // 저장 중: 본문 입력을 잠근다. 닫기는 부모의 close 함수가 막는다
  locked: { type: Boolean, default: false },
})
const emit = defineEmits(['close'])
const titleId = useId()
const box = ref(null)
const body = ref(null)
let unlock = () => {}
watch(() => props.locked, (locked) => { unlock(); unlock = locked ? lockFields(body.value) : () => {} })
const guard = closeGuard({
  isDirty: () => props.dirty,
  ask: async () => {
    const discard = await tbConfirm({ tone: 'destructive', title: tr('작성 중인 내용을 버릴까요?'), description: tr('지금까지 입력한 내용은 저장되지 않아요.'), confirmLabel: tr('버리기') })
    // 확인 창이 먼저 떨어지며 포커스를 돌려준 뒤에 이 창을 닫아야 연 버튼으로 돌아간다
    await nextTick()
    return discard
  },
  close: () => emit('close'),
})
onBeforeUnmount(guard.dispose)
useOverlayFocus(ref(true), box, { onClose: guard.request })
// 스크림에서 누르기 시작해 스크림에서 뗀 경우만 닫는다(글을 고르다 밖에서 손을 떼도 닫히지 않게)
let pressedScrim = false
const pressScrim = (event) => { pressedScrim = event.target === event.currentTarget }
const clickScrim = (event) => {
  if (pressedScrim && event.target === event.currentTarget) guard.request()
  pressedScrim = false
}
</script>

<template>
  <Teleport to="body">
    <div class="tb-modal-scrim" @mousedown.self.prevent @pointerdown="pressScrim" @click="clickScrim">
      <div ref="box" class="tb-modal" :data-size="size" role="dialog" aria-modal="true" :aria-labelledby="titleId" tabindex="-1">
        <div class="tb-modal-head">
          <h2 :id="titleId" class="tb-modal-title">{{ title }}</h2>
          <TbIconButton icon="close" :label="tr('닫기')" @click="guard.request" />
        </div>
        <EditPresence v-if="editResource" :resource="editResource" />
        <div ref="body" class="tb-modal-body"><slot /></div>
        <div v-if="$slots.footer" class="tb-modal-footer"><slot name="footer" /></div>
      </div>
    </div>
  </Teleport>
</template>

<style>
/* inset은 Safari 14.1부터라 네 변을 따로 쓴다(D13) */
.tb-modal-scrim { position: fixed; top: 0; right: 0; bottom: 0; left: 0; z-index: var(--z-modal); display: flex; align-items: center; justify-content: center; padding: var(--sp-24); background: var(--c-scrim); }
.tb-modal { display: flex; flex-direction: column; width: 100%; max-height: calc(var(--vh, 1vh) * 100 - var(--sp-48)); overflow: hidden; border: 1px solid var(--c-line); border-radius: var(--r-16); background: var(--c-surface-raised); color: var(--c-ink); box-shadow: var(--shadow-modal); }
.tb-modal[data-size="sm"] { max-width: calc(var(--sp-40) * 10); }
.tb-modal[data-size="md"] { max-width: calc(var(--sp-40) * 14); }
.tb-modal[data-size="lg"] { max-width: calc(var(--sp-40) * 20); }
@supports (height: 100dvh) { .tb-modal { max-height: calc(100dvh - var(--sp-48)); } }
.tb-modal-head { display: flex; flex-shrink: 0; align-items: center; justify-content: space-between; gap: var(--sp-8); padding: var(--sp-12) var(--sp-16) var(--sp-12) var(--sp-24); border-bottom: 1px solid var(--c-line); }
.tb-modal-title { margin: 0; min-width: 0; overflow-wrap: anywhere; font-size: var(--t-title-3-size); line-height: var(--t-title-3-line); font-weight: var(--t-title-3-weight); letter-spacing: var(--t-title-3-track); }
.tb-modal-body { flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: var(--sp-24); }
.tb-modal-body .input-field + .input-field { margin-top: var(--sp-16); }
.tb-modal-body > .form-row, .tb-modal-body > * + .input-field { margin-top: var(--sp-16); }
.tb-modal-body > .form-row:first-child { margin-top: 0; }
.tb-modal-body > form > * + * { margin-top: var(--sp-16); }
.tb-modal-body .form-row > .input-field { margin-top: 0; }
.tb-modal > .edit-presence { flex-shrink: 0; }
/* .modal-card label 전역 모양을 대신한다: 날짜·반복·하위 패널 같은 공용 컴포넌트의 맨 label */
.tb-modal-body label:not([class]) { display: flex; flex-direction: column; gap: var(--sp-8); min-width: 0; font-size: var(--t-label-size); font-weight: 600; }
.tb-modal-body label:not([class]) :is(input, select) { width: 100%; font-weight: 400; }
.tb-modal-body .check-field { display: flex; align-items: center; gap: var(--sp-12); min-height: var(--hit-min); }
.tb-modal-body > * + .check-field { margin-top: var(--sp-16); }
/* .input-field 밖의 맨 입력. :where로 우선순위를 낮춰 .input-field와 화면의 폭 규칙이 이긴다 */
.tb-modal-body :where(input:not([type=checkbox]):not([type=radio]):not([type=file]), select) { min-width: 0; max-width: 100%; min-height: var(--hit-min); padding: 0 var(--sp-12); border: 1px solid var(--c-line-strong); border-radius: var(--r-6); font: inherit; }
/* 스위치(.toggle)는 보이는 40×24를 지키고 눌림 영역만 components.css가 넓힌다 */
.tb-modal .tb-modal-body button:not(.toggle) { min-width: var(--hit-min); min-height: var(--hit-min); }
.tb-modal-body :is(.task, .picker-row, .portlet-toggle) { min-height: var(--hit-min); }
.tb-modal-body input[type=file] { max-width: 100%; min-height: var(--hit-min); }
.tb-modal-body .input-field input[type=file] { padding: var(--sp-8); }
.tb-modal-body textarea { padding: var(--sp-8) var(--sp-12); max-width: 100%; resize: vertical; }
/* .task input은 원 모양 사용자 정의 체크라, 네이티브 체크 표시로 되돌린다. 아래 줄은 components.css의 체크 모양(0,3,1) 안쪽 그림자보다 우선해야 한다 */
.tb-modal .tb-modal-body input[type=radio],
.tb-modal .tb-modal-body input[type=checkbox] { flex: none; width: var(--sp-20); height: var(--sp-20); margin: 0; -webkit-appearance: checkbox; appearance: auto; }
.tb-modal .tb-modal-body input[type=radio]:checked,
.tb-modal .tb-modal-body input[type=checkbox]:checked { box-shadow: none; }
/* iOS 14는 appearance: auto를 몰라 위의 checkbox 값이 남는다 */
.tb-modal .tb-modal-body input[type=radio] { -webkit-appearance: radio; appearance: auto; }
.tb-modal-footer { display: flex; flex-shrink: 0; flex-wrap: wrap; justify-content: flex-end; gap: var(--sp-8); padding: var(--sp-16) var(--sp-24); border-top: 1px solid var(--c-line); }
/* compact는 화면 전체. 위·아래 safe-area를 더한다 */
@media (max-width: 599.98px) {
  .tb-modal-scrim { padding: 0; }
  .tb-modal, .tb-modal[data-size] { max-width: none; height: calc(var(--vh, 1vh) * 100); max-height: none; border: 0; border-radius: 0; padding-top: env(safe-area-inset-top); padding-bottom: env(safe-area-inset-bottom); }
  .tb-modal-head, .tb-modal-body, .tb-modal-footer { padding-left: var(--sp-16); padding-right: var(--sp-16); }
}
@supports (height: 100dvh) { @media (max-width: 599.98px) { .tb-modal, .tb-modal[data-size] { height: 100dvh; } } }
/* 진입 모션(DESIGN.md Motion). 동작 줄이기: 크기 변화 없이 투명도만 */
.tb-modal-scrim { animation: tb-modal-fade var(--dur-enter) var(--ease-standard); }
.tb-modal { animation: tb-modal-in var(--dur-enter) var(--ease-standard); }
@keyframes tb-modal-fade { from { opacity: 0; } }
@keyframes tb-modal-in { from { opacity: 0; transform: scale(0.96); } }
@media (prefers-reduced-motion: reduce) {
  .tb-modal { animation-name: tb-modal-fade; }
}
:root[data-reduce-motion="on"] .tb-modal { animation-name: tb-modal-fade; }
</style>
