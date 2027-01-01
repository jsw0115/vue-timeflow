<script setup>
// 같은 내용의 보기·필터를 바꾸는 세그먼트(COMPONENT_SPECIFICATION 7절). radio는 같은 자리 내용을 바꾸고, link는 화면 URL을 바꾼다.
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { radioKeys } from '../../utils/radioKeys.mjs'

const props = defineProps({
  options: { type: Array, required: true },
  modelValue: { type: [String, Number], default: undefined },
  mode: { type: String, default: 'radio', validator: v => ['radio', 'link'].includes(v) },
  label: { type: String, required: true },
})
const emit = defineEmits(['update:modelValue'])
const route = useRoute()
const router = useRouter()
// 고른 값이 없으면 첫 항목이 Tab 정지점이다
const stop = computed(() => (props.options.some(o => o.value === props.modelValue) ? props.modelValue : props.options[0]?.value))
function select(value) { if (value !== props.modelValue) emit('update:modelValue', value) }
// link 모드의 현재 항목: 경로 조각 경계에서 앞부분이 맞는 것 중 가장 긴 하나(/tasks/123도 '할 일'이 현재다). 루트('/')는 정확히 같을 때만
const current = computed(() => {
  if (props.mode !== 'link') return undefined
  let best
  for (const o of props.options) {
    if (!o.to) continue
    const path = router.resolve(o.to).path.replace(/\/$/, '')
    const hit = route.path.replace(/\/$/, '') === path || (path !== '' && route.path.startsWith(path + '/'))
    if (hit && (!best || path.length > best.length)) best = { value: o.value, length: path.length }
  }
  return best?.value
})
</script>

<template>
  <nav v-if="mode === 'link'" :aria-label="label" class="tb-segmented">
    <!-- 같은 묶음 안 전환은 history를 쌓지 않는다(DESIGN 4장 Segmented controls and tabs) -->
    <template v-for="o in options" :key="o.value">
      <RouterLink v-if="o.to" v-slot="{ href, navigate }" :to="o.to" custom replace>
        <a :href="href" class="tb-segment" :aria-current="o.value === current ? 'page' : undefined" @click="navigate">{{ o.label }}</a>
      </RouterLink>
      <!-- to가 빠진 항목은 화면을 멈추지 않고 이동 없는 비활성 항목으로 둔다 -->
      <span v-else class="tb-segment" aria-disabled="true">{{ o.label }}</span>
    </template>
  </nav>
  <div v-else role="radiogroup" :aria-label="label" class="tb-segmented" @keydown="radioKeys">
    <button
      v-for="o in options"
      :key="o.value"
      type="button"
      role="radio"
      :aria-checked="String(o.value === modelValue)"
      :tabindex="o.value === stop ? 0 : -1"
      class="tb-segment"
      @click="select(o.value)"
    >{{ o.label }}</button>
  </div>
</template>

<style>
/* 전역 nav 규칙(styles.css: grid·음수 margin·padding)이 link 모드 <nav>에 번지지 않게 되돌린다 */
.tb-segmented {
  display: inline-flex;
  flex: initial;
  margin: 0;
  padding: 0;
  max-width: 100%;
  gap: var(--sp-2);
  border-radius: var(--r-6);
  background: var(--c-surface-sunken);
  overflow-x: auto;
  scrollbar-width: none;
}
.tb-segment {
  display: inline-flex;
  flex: 1 0 auto;
  align-items: center;
  justify-content: center;
  min-width: var(--hit-min);
  min-height: var(--hit-min);
  padding: 0 var(--sp-12);
  border: 1px solid transparent;
  border-radius: var(--r-4);
  background: transparent;
  color: var(--c-muted);
  font-family: var(--font-sans);
  font-size: var(--t-label-size);
  line-height: var(--t-label-line);
  font-weight: var(--t-label-weight);
  text-decoration: none;
  white-space: nowrap;
  cursor: pointer;
  transition: background-color var(--dur-micro) var(--ease-standard);
}
/* 선택은 바탕 + 1px 경계 + 600 굵기(색만으로 알리지 않는다) */
.tb-segment:is([aria-checked="true"], [aria-current="page"]) {
  background: var(--c-surface);
  border-color: var(--c-line-strong);
  color: var(--c-ink);
  font-weight: var(--t-body-strong-weight);
}
.tb-segment[aria-disabled="true"] { color: var(--c-disabled-fg); cursor: not-allowed; }
@media (hover: hover) and (pointer: fine) {
  .tb-segment:not([aria-disabled="true"]):hover { color: var(--c-ink); }
}
/* 트랙이 가로 스크롤이라 바깥 링이 잘린다. 링을 안쪽으로 그린다 */
.tb-segment:focus { outline: 2px solid var(--c-ink); outline-offset: calc(var(--sp-2) * -1); }
.tb-segment:focus:not(:focus-visible) { outline: none; }
/* 전역 [tabindex]:focus-visible의 바깥 링보다 특정도를 높인다 */
.tb-segmented .tb-segment:focus-visible { outline: 2px solid var(--c-ink); outline-offset: calc(var(--sp-2) * -1); }
[data-pointer="mouse"] .tb-segment:focus { outline: none; }
[data-theme="contrast"] .tb-segment:focus-visible { outline-width: calc(var(--sp-2) + 1px); }
@media (prefers-reduced-motion: reduce) { .tb-segment { transition: none; } }
</style>
