<script setup>
// 화면 안의 글자 버튼 한 벌(COMPONENT_SPECIFICATION 3-1). 비활성은 aria-disabled로 두고 클릭을 막아 이유를 읽을 수 있게 한다.
import { computed, useId } from 'vue'
import AppIcon from '../../components/icons/AppIcon.vue'

const props = defineProps({
  variant: { type: String, default: 'secondary', validator: v => ['primary', 'record', 'secondary', 'ghost', 'destructive'].includes(v) },
  size: { type: String, default: 'md', validator: v => ['md', 'dense'].includes(v) },
  icon: { type: String, default: undefined },
  iconEnd: { type: String, default: undefined },
  loading: { type: Boolean, default: false },
  disabled: { type: Boolean, default: false },
  disabledReason: { type: String, default: undefined },
  block: { type: Boolean, default: false },
  type: { type: String, default: 'button', validator: v => ['button', 'submit'].includes(v) },
  to: { type: [String, Object], default: undefined },
})
const emit = defineEmits(['click'])
const reasonId = useId()
const blocked = computed(() => props.disabled || props.loading)
const describedby = computed(() => (props.disabled && props.disabledReason ? reasonId : undefined))

// 막힌 동안은 기본 동작(제출·링크 이동)까지 취소한다. 비활성 링크는 href를 빼 가운데 클릭·새 탭 열기도 막고, role=link·tabindex=0으로 이름과 포커스를 지킨다. 링크면 click을 알린 뒤 navigate가 이동한다(부모가 preventDefault하면 navigate가 멈춘다).
function onClick(event, navigate) {
  if (blocked.value) { event.preventDefault(); return }
  emit('click', event)
  navigate?.(event)
}
</script>

<template>
  <RouterLink v-if="to" v-slot="{ href, navigate }" :to="to" custom>
    <a
      :href="disabled ? undefined : href"
      class="tb-button"
      :role="disabled ? 'link' : undefined"
      :tabindex="disabled ? 0 : undefined"
      :data-variant="variant"
      :data-size="size"
      :data-block="block ? 'true' : undefined"
      :aria-disabled="disabled ? 'true' : undefined"
      :aria-busy="loading ? 'true' : undefined"
      :aria-describedby="describedby"
      @click="onClick($event, navigate)"
    >
      <span class="tb-button-label"><AppIcon v-if="icon" :name="icon" /><slot /><AppIcon v-if="iconEnd" :name="iconEnd" /></span>
      <span v-if="loading" class="tb-button-spinner" aria-hidden="true"></span>
      <span v-if="describedby" :id="describedby" hidden>{{ disabledReason }}</span>
    </a>
  </RouterLink>
  <button
    v-else
    :type="type"
    class="tb-button"
    :data-variant="variant"
    :data-size="size"
    :data-block="block ? 'true' : undefined"
    :aria-disabled="disabled ? 'true' : undefined"
    :aria-busy="loading ? 'true' : undefined"
    :aria-describedby="describedby"
    @click="onClick($event)"
  >
    <span class="tb-button-label"><AppIcon v-if="icon" :name="icon" /><slot /><AppIcon v-if="iconEnd" :name="iconEnd" /></span>
    <span v-if="loading" class="tb-button-spinner" aria-hidden="true"></span>
    <span v-if="describedby" :id="describedby" hidden>{{ disabledReason }}</span>
  </button>
</template>

<style>
.tb-button {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: var(--hit-min);
  min-height: var(--hit-min);
  height: var(--control-h);
  padding: 0 var(--sp-16);
  border: 1px solid transparent;
  border-radius: var(--r-6);
  background: transparent;
  color: var(--c-ink);
  font-family: var(--font-sans);
  font-size: var(--t-body-strong-size);
  line-height: var(--t-body-strong-line);
  font-weight: var(--t-body-strong-weight);
  text-decoration: none;
  white-space: nowrap;
  cursor: pointer;
  transition: background-color var(--dur-micro) var(--ease-standard), color var(--dur-micro) var(--ease-standard);
}
.tb-button[data-block="true"] { display: flex; width: 100%; }
/* 상태 레이어: 글자색 덧칠(hover 6%, pressed 10%). 보조·ghost는 ink, primary·destructive는 on-ink, record는 on-signal이라
   채움이 ink여도 눌림이 보인다. color-mix는 iOS 14에 없어 투명도를 쓴 겹친 면으로 만든다 */
.tb-button::after {
  content: "";
  position: absolute;
  inset: 0;
  border-radius: inherit;
  background: currentColor;
  opacity: 0;
  pointer-events: none;
}
.tb-button[data-variant="primary"] { background: var(--c-ink); color: var(--c-on-ink); }
.tb-button[data-variant="record"] { background: var(--c-signal); color: var(--c-on-signal); }
.tb-button[data-variant="secondary"] { background: var(--c-surface); color: var(--c-ink); border-color: var(--c-line-strong); }
.tb-button[data-variant="ghost"] { background: transparent; color: var(--c-ink); }
.tb-button[data-variant="destructive"] { background: var(--c-danger); color: var(--c-on-ink); }
.tb-button[aria-disabled="true"] { background: var(--c-disabled-bg); color: var(--c-disabled-fg); border-color: transparent; cursor: not-allowed; }
.tb-button[aria-busy="true"] { cursor: progress; }

@media (hover: hover) and (pointer: fine) {
  /* primary·record는 덧칠 대신 정해진 hover 색을 쓴다. 누르는 동안은 아래 pressed 덧칠이 이기도록 :not(:active)로 비킨다 */
  .tb-button:not([data-variant="primary"]):not([data-variant="record"]):not([aria-disabled="true"]):not([aria-busy="true"]):hover:not(:active)::after { opacity: 0.06; }
  .tb-button[data-variant="primary"]:not([aria-disabled="true"]):not([aria-busy="true"]):hover { background: var(--c-ink-2); }
  .tb-button[data-variant="record"]:not([aria-disabled="true"]):not([aria-busy="true"]):hover { background: var(--c-signal-hover); }
}
.tb-button:not([aria-disabled="true"]):not([aria-busy="true"]):active::after { opacity: 0.1; }
/* iOS는 덧칠 대신 투명도 .7(HIG). data-platform은 셸이 단다 */
:root[data-platform="ios"] .tb-button:not([aria-disabled="true"]):active { opacity: 0.7; }
:root[data-platform="ios"] .tb-button:active::after { opacity: 0; }

/* 포커스 링: :focus-visible이 없는 iOS 14는 :focus 링을 쓰고, 마우스·터치로 누른 뒤에는 data-pointer="mouse"가 끈다(PLATFORM 4-6) */
.tb-button:focus { outline: 2px solid var(--c-ink); outline-offset: 2px; }
.tb-button:focus:not(:focus-visible) { outline: none; }
.tb-button:focus-visible { outline: 2px solid var(--c-ink); outline-offset: 2px; }
[data-pointer="mouse"] .tb-button:focus { outline: none; }
[data-theme="contrast"] .tb-button:focus-visible { outline-width: calc(var(--sp-2) + 1px); }

/* dense(36)는 정밀 포인터·expanded 이상에서만. 터치 기기에서는 md로 그리고, 눈에 보이는 높이가 작아도 눌림 영역은 --hit-min을 지킨다 */
@media (pointer: fine) and (min-width: 840px) {
  .tb-button[data-size="dense"] { min-height: var(--control-h-dense); height: var(--control-h-dense); padding: 0 var(--sp-12); font-size: var(--t-label-size); line-height: var(--t-label-line); }
  .tb-button[data-size="dense"]::before { content: ""; position: absolute; left: 0; right: 0; top: 50%; height: var(--hit-min); transform: translateY(-50%); }
}

.tb-button-label { display: inline-flex; align-items: center; gap: var(--sp-8); }
.tb-button-label > .app-icon { flex: none; }
/* 로딩: 라벨은 자리에 남겨 폭을 고정하고 opacity로만 감춘다(visibility·display는 접근 이름까지 지운다). 진행 표시는 가운데 겹친다 */
.tb-button[aria-busy="true"] .tb-button-label { opacity: 0; }
.tb-button-spinner {
  position: absolute;
  top: 50%;
  left: 50%;
  width: var(--sp-16);
  height: var(--sp-16);
  margin: calc(var(--sp-8) * -1) 0 0 calc(var(--sp-8) * -1);
  border: 2px solid currentColor;
  border-right-color: transparent;
  border-radius: var(--r-full);
  animation: tb-button-spin calc(var(--dur-state) * 4) linear infinite;
}
@keyframes tb-button-spin { to { transform: rotate(360deg); } }

@media (prefers-reduced-motion: reduce) {
  .tb-button { transition: none; }
  .tb-button-spinner { animation: none; }
}
</style>
