<script setup>
// 끝난 일을 짧게 알리고 행동 하나(되돌리기)를 담는 토스트(COMPONENT_SPECIFICATION 11-1). 포인터나 포커스가 안에 있으면 시간이 멈춘다.
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import TbButton from './TbButton.vue'

const props = defineProps({
  open: { type: Boolean, default: false },
  message: { type: String, default: '' },
  // { label, disabled? }
  action: { type: Object, default: null },
  duration: { type: Number, default: 6000 },
  // 멈춰 있어도 닫는 시각(기기 시계 밀리초)
  until: { type: Number, default: null },
  // 참이면 어떤 시간으로도 닫지 않는다(결과를 기다리는 동안)
  hold: { type: Boolean, default: false },
})
// lost-focus: 포커스가 안에 있는 채 닫혔다. 어디로 보낼지는 부른 쪽이 정한다
const emit = defineEmits(['action', 'close', 'lost-focus'])
const box = ref(null), button = ref(null)
let left = 0, since = 0, timer = null, limit = null, pointed = false, focused = false

const close = () => emit('close')
function pause() {
  if (timer === null) return
  clearTimeout(timer); timer = null
  left -= Date.now() - since
}
/** 지금 상태에 맞게 두 타이머를 다시 건다: 남은 시간(멈출 수 있음)과 until(멈추지 않음) */
function sync() {
  pause(); clearTimeout(limit)
  if (!props.open || props.hold) return
  if (props.until !== null) {
    const rest = props.until - Date.now()
    if (rest <= 0) { close(); return }
    limit = setTimeout(sync, rest)
  }
  if (!pointed && !focused) { since = Date.now(); timer = setTimeout(close, left) }
}
function restart() { pause(); left = props.duration; sync() }
const point = (on) => { pointed = on; sync() }
const focus = (on) => { focused = on; sync() }

// 닫힘은 DOM이 바뀌기 전에 본다. 그 뒤에는 포커스가 안에 있었는지 알 수 없다
watch(() => props.open, (open) => {
  if (open) return
  // 단추가 사라질 때 focusout·pointerleave가 오지 않는 브라우저가 있다
  pointed = focused = false
  if (box.value?.contains(document.activeElement)) emit('lost-focus')
})
watch(() => [props.open, props.message, props.duration], restart)
watch(() => [props.until, props.hold], sync)
// 서버 렌더에서는 타이머를 걸지 않는다. 화면이 가려진 동안 늦어진 until은 다시 보일 때 확인한다
onMounted(() => { restart(); document.addEventListener('visibilitychange', sync) })
onBeforeUnmount(() => { pause(); clearTimeout(limit); document.removeEventListener('visibilitychange', sync) })

/** 행동 단추로 포커스를 옮기고, 옮겼는지 돌려준다. */
function focusAction() {
  const el = button.value?.$el
  el?.focus()
  return !!el && document.activeElement === el
}
defineExpose({ focusAction })
</script>

<template>
  <!-- 낭독 영역은 늘 있어야 새 글자를 읽는다. 닫히면 글자·단추만 비운다 -->
  <div ref="box" class="tb-toast" :data-open="open ? '' : undefined" @pointerenter="point(true)" @pointerleave="point(false)" @focusin="focus(true)" @focusout="focus(false)" @keydown.esc.prevent="close()">
    <p class="tb-toast-message" role="status">{{ open ? message : '' }}</p>
    <TbButton v-if="open && action" ref="button" variant="ghost" :disabled="action.disabled" @click="emit('action')">{{ action.label }}</TbButton>
  </div>
</template>

<style>
/* 좁은 화면은 하단 탭 바로 위, 600 이상은 오른쪽 아래. 닫혀 있으면 모양도 누를 자리도 없다 */
.tb-toast {
  position: fixed;
  right: var(--sp-16);
  bottom: calc(var(--tabbar-h) + env(safe-area-inset-bottom) + var(--sp-8));
  left: var(--sp-16);
  z-index: var(--z-toast);
  pointer-events: none;
}
.tb-toast-message { flex: 1 1 auto; min-width: 0; margin: 0; color: inherit; font-size: inherit; line-height: inherit; overflow-wrap: anywhere; }
/* 투명한 테두리는 강제 색에서 드러난다 */
.tb-toast[data-open] {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: var(--sp-4) var(--sp-8);
  padding: var(--sp-8) var(--sp-8) var(--sp-8) var(--sp-16);
  border: 1px solid transparent;
  border-radius: var(--r-6);
  background: var(--c-ink);
  color: var(--c-on-ink);
  font-size: var(--t-body-size);
  line-height: var(--t-body-line);
  box-shadow: var(--shadow-overlay);
  pointer-events: auto;
  animation: tb-toast-in var(--dur-enter) var(--ease-standard);
}
[data-theme="dark"] .tb-toast[data-open],
[data-theme="contrast"] .tb-toast[data-open] { border-color: var(--c-line-strong); background: var(--c-surface-raised); color: var(--c-ink); }
/* 토스트 바탕이 잉크라 단추 글자와 포커스 선은 토스트 글자색을 쓴다. 비활성은 공용 색 그대로다 */
.tb-toast .tb-button:not([aria-disabled="true"]) { color: inherit; }
.tb-toast .tb-button:focus { outline-color: var(--c-on-ink); }
[data-theme="dark"] .tb-toast .tb-button:focus,
[data-theme="contrast"] .tb-toast .tb-button:focus { outline-color: var(--c-ink); }
@keyframes tb-toast-in { from { opacity: 0; transform: translateY(var(--sp-8)); } }
/* 대화방은 하단 탭 바로 위가 입력 줄이라 그 위로 올린다. 높이는 두 줄 입력 줄과 바깥 여백 어림(채팅 chat.css) */
@media (max-width: 599.98px) {
  .chat-shell ~ .tb-toast { bottom: calc(var(--tabbar-h) + env(safe-area-inset-bottom) + var(--sp-64) + var(--sp-64) + var(--sp-32)); }
}
@media (min-width: 600px) {
  .tb-toast { bottom: var(--sp-24); left: auto; max-width: calc(var(--sp-48) * 10); }
}
</style>
