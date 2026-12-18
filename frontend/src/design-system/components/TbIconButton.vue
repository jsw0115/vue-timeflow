<script setup>
// 글자 없이 아이콘만 있는 버튼(COMPONENT_SPECIFICATION 3-2). 이름(label)은 필수이고, 배지 숫자는 이름에 넣어야 읽힌다.
import { computed } from 'vue'
import AppIcon from '../../components/icons/AppIcon.vue'

const props = defineProps({
  icon: { type: String, required: true },
  label: { type: String, required: true },
  variant: { type: String, default: 'plain', validator: v => ['plain', 'outlined', 'toggle'].includes(v) },
  // Boolean은 빠지면 false가 되므로 default: undefined로 '주지 않음'을 남긴다(그때는 aria-pressed·aria-expanded를 달지 않는다)
  pressed: { type: Boolean, default: undefined },
  badge: { type: [Number, String], default: undefined },
  expanded: { type: Boolean, default: undefined },
  controls: { type: String, default: undefined },
})
const badgeText = computed(() => (typeof props.badge === 'number' ? (props.badge > 99 ? '99+' : String(props.badge)) : ''))
</script>

<template>
  <button
    type="button"
    class="tb-icon-button"
    :data-variant="variant"
    :aria-label="label"
    :aria-pressed="variant === 'toggle' ? String(!!pressed) : undefined"
    :aria-expanded="expanded === undefined ? undefined : String(expanded)"
    :aria-controls="controls"
  >
    <AppIcon :name="icon" />
    <span v-if="badge === 'dot'" class="tb-icon-button-badge" data-dot="true" aria-hidden="true"></span>
    <span v-else-if="typeof badge === 'number' && badge > 0" class="tb-icon-button-badge" aria-hidden="true">{{ badgeText }}</span>
  </button>
</template>

<style>
.tb-icon-button {
  position: relative;
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: var(--hit-min);
  height: var(--hit-min);
  padding: 0;
  border: 1px solid transparent;
  border-radius: var(--r-6);
  background: transparent;
  color: var(--c-ink);
  cursor: pointer;
  transition: background-color var(--dur-micro) var(--ease-standard);
}
.tb-icon-button[data-variant="outlined"] { border-color: var(--c-line-strong); }
/* 켜짐은 색이 아니라 채운 아이콘으로 알린다(바탕은 보조 신호) */
.tb-icon-button[aria-pressed="true"] { background: var(--c-surface-sunken); }
.tb-icon-button[aria-pressed="true"] .app-icon { fill: currentColor; }
@media (hover: hover) and (pointer: fine) {
  .tb-icon-button:hover { background: var(--c-surface-sunken); }
}
/* 눌림: 글자색 10% 덧칠(TbButton과 같은 상태 레이어). hover·켜짐 바탕(sunken) 위에서도 한 단계 더 보인다 */
.tb-icon-button::after { content: ""; position: absolute; inset: 0; border-radius: inherit; background: currentColor; opacity: 0; pointer-events: none; }
.tb-icon-button:active::after { opacity: 0.1; }
:root[data-platform="ios"] .tb-icon-button:active::after { opacity: 0; }
:root[data-platform="ios"] .tb-icon-button:active { opacity: 0.7; }

.tb-icon-button:focus { outline: 2px solid var(--c-ink); outline-offset: 2px; }
.tb-icon-button:focus:not(:focus-visible) { outline: none; }
.tb-icon-button:focus-visible { outline: 2px solid var(--c-ink); outline-offset: 2px; }
[data-pointer="mouse"] .tb-icon-button:focus { outline: none; }
[data-theme="contrast"] .tb-icon-button:focus-visible { outline-width: calc(var(--sp-2) + 1px); }

/* 배지는 오른쪽 위, 칸 안에 둔다(99+도 칸 밖으로 나가지 않게 오른쪽 기준). TbBadge(T5c) 전 임시 모양 */
.tb-icon-button-badge {
  position: absolute;
  top: var(--sp-4);
  right: var(--sp-2);
  min-width: var(--sp-16);
  height: var(--sp-16);
  padding: 0 var(--sp-4);
  border-radius: var(--r-full);
  background: var(--c-ink);
  color: var(--c-on-ink);
  font-size: var(--t-caption-size);
  line-height: var(--sp-16);
  font-weight: var(--t-body-strong-weight);
  font-variant-numeric: tabular-nums;
}
.tb-icon-button-badge[data-dot="true"] { top: var(--sp-8); right: var(--sp-8); min-width: var(--sp-8); width: var(--sp-8); height: var(--sp-8); padding: 0; }

@media (prefers-reduced-motion: reduce) { .tb-icon-button { transition: none; } }
</style>
