<script setup>
// 숫자·안 읽음·상태 글자 배지(COMPONENT_SPECIFICATION 11-3). 안 읽음은 점 + 보이는 글자, 상태는 모양 아이콘 + 글자라 색만으로 알리지 않는다.
import { computed } from 'vue'
import AppIcon from '../../components/icons/AppIcon.vue'
import { tr } from '../../store/locale'

const props = defineProps({
  variant: { type: String, required: true, validator: v => ['count', 'dot', 'status'].includes(v) },
  value: { type: Number, default: undefined },
  tone: { type: String, default: 'neutral', validator: v => ['success', 'warning', 'danger', 'info', 'neutral'].includes(v) },
  label: { type: String, default: undefined },
})
// 톤마다 모양이 다른 아이콘(원+체크, 삼각, 원+느낌표, 원+i, 꼬리표)
const ICON = { success: 'success', warning: 'warning', danger: 'alert', info: 'info', neutral: 'tag' }
const countText = computed(() => (props.value > 99 ? '99+' : String(props.value)))
</script>

<template>
  <span v-if="variant === 'count' && value > 0" class="tb-badge" data-variant="count">{{ countText }}</span>
  <span v-else-if="variant === 'dot'" class="tb-badge" data-variant="dot"><span class="tb-badge-dot" aria-hidden="true"></span>{{ label ?? tr('안 읽음') }}</span>
  <span v-else-if="variant === 'status'" class="tb-badge" data-variant="status" :data-tone="tone"><AppIcon :name="ICON[tone]" :size="16" />{{ label }}</span>
</template>

<style>
.tb-badge {
  display: inline-flex;
  align-items: center;
  gap: var(--sp-4);
  color: var(--c-ink);
  font-size: var(--t-caption-size);
  line-height: var(--t-caption-line);
  font-weight: var(--t-caption-weight);
  letter-spacing: var(--t-caption-track);
  white-space: nowrap;
}
.tb-badge[data-variant="count"] {
  justify-content: center;
  min-width: var(--sp-16);
  height: var(--sp-16);
  padding: 0 var(--sp-4);
  border-radius: var(--r-full);
  background: var(--c-ink);
  color: var(--c-on-ink);
  font-weight: var(--t-body-strong-weight);
  font-variant-numeric: tabular-nums;
}
.tb-badge[data-variant="dot"] { font-weight: var(--t-body-strong-weight); }
.tb-badge-dot { flex: none; width: var(--sp-8); height: var(--sp-8); border-radius: var(--r-full); background: var(--c-ink); }
.tb-badge[data-variant="status"] { padding: var(--sp-2) var(--sp-4); border: 1px solid var(--c-line-strong); border-radius: var(--r-4); }
/* 상태 배지의 글자는 늘 ink이고 아이콘만 의미 색이다(아이콘 모양이 1차 단서) */
.tb-badge[data-variant="status"] > .app-icon { flex: none; }
.tb-badge[data-tone="success"] > .app-icon { color: var(--c-success); }
.tb-badge[data-tone="warning"] > .app-icon { color: var(--c-warning); }
.tb-badge[data-tone="danger"] > .app-icon { color: var(--c-danger); }
.tb-badge[data-tone="info"] > .app-icon { color: var(--c-info); }
.tb-badge[data-tone="neutral"] > .app-icon { color: var(--c-muted); }
</style>
