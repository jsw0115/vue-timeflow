<script>
// 탭 줄 키 처리(WAI-ARIA tabs). ←→는 끝에서 처음으로 돌고 Home·End는 처음·끝으로 간다. 옮긴 탭을 click()해 바로 고른다(자동 활성화, COMPONENT_SPECIFICATION 7절).
export function tabKeys(event) {
  if (event.altKey || event.ctrlKey || event.metaKey) return
  const items = [...event.currentTarget.querySelectorAll('[role="tab"]')]
  const from = items.indexOf(event.target)
  const to = { ArrowRight: from + 1, ArrowLeft: from - 1, Home: 0, End: items.length - 1 }[event.key]
  if (to === undefined || !items.length) return
  const next = items[(to + items.length) % items.length]
  event.preventDefault()
  next.focus()
  next.click()
}
</script>

<script setup>
// 같은 화면에서 내용 패널을 바꾸는 탭(COMPONENT_SPECIFICATION 7절). 패널 틀은 모두 두어 aria-controls가 늘 있는 id를 가리키고, 내용은 고른 패널만 그린다.
import { computed, useId } from 'vue'

const props = defineProps({
  tabs: { type: Array, required: true },
  modelValue: { type: String, default: undefined },
  label: { type: String, required: true },
})
const emit = defineEmits(['update:modelValue'])
const uid = useId()
const tabId = id => `${uid}-tab-${id}`
const panelId = id => `${uid}-panel-${id}`
// 맞는 탭이 없으면 첫 탭이 Tab 정지점이다
const stop = computed(() => (props.tabs.some(t => t.id === props.modelValue) ? props.modelValue : props.tabs[0]?.id))
function select(id) { if (id !== props.modelValue) emit('update:modelValue', id) }
</script>

<template>
  <div class="tb-tabs">
    <div role="tablist" :aria-label="label" class="tb-tabs-list" @keydown="tabKeys">
      <button
        v-for="tab in tabs"
        :key="tab.id"
        type="button"
        role="tab"
        :id="tabId(tab.id)"
        :aria-controls="panelId(tab.id)"
        :aria-selected="String(tab.id === modelValue)"
        :tabindex="tab.id === stop ? 0 : -1"
        class="tb-tab"
        @click="select(tab.id)"
      >{{ tab.label }}</button>
    </div>
    <div
      v-for="tab in tabs"
      :key="tab.id"
      role="tabpanel"
      :id="panelId(tab.id)"
      :aria-labelledby="tabId(tab.id)"
      :hidden="tab.id !== modelValue"
      :tabindex="tab.id === modelValue ? 0 : undefined"
      class="tb-tabpanel"
    ><slot v-if="tab.id === modelValue" :name="`panel-${tab.id}`" /></div>
  </div>
</template>

<style>
.tb-tabs-list {
  display: flex;
  gap: var(--sp-4);
  border-bottom: 1px solid var(--c-line);
  overflow-x: auto;
  scrollbar-width: none;
}
.tb-tab {
  position: relative;
  flex: none;
  min-width: var(--hit-min);
  min-height: var(--hit-min);
  padding: 0 var(--sp-12);
  border: 0;
  background: transparent;
  color: var(--c-muted);
  font-family: var(--font-sans);
  font-size: var(--t-body-size);
  line-height: var(--t-body-line);
  font-weight: var(--t-label-weight);
  white-space: nowrap;
  cursor: pointer;
}
/* 선택은 글자 굵기 + 아래 2px 막대로 알린다(색만으로 알리지 않는다) */
.tb-tab[aria-selected="true"] { color: var(--c-ink); font-weight: var(--t-body-strong-weight); }
.tb-tab[aria-selected="true"]::after { content: ""; position: absolute; left: 0; right: 0; bottom: 0; height: 2px; background: var(--c-ink); }
@media (hover: hover) and (pointer: fine) {
  .tb-tab:hover { color: var(--c-ink); }
}
/* 탭 줄은 가로 스크롤이라 바깥 링이 잘린다. 링을 안쪽으로 그린다 */
.tb-tab:focus { outline: 2px solid var(--c-ink); outline-offset: calc(var(--sp-2) * -1); }
.tb-tab:focus:not(:focus-visible) { outline: none; }
.tb-tab:focus-visible { outline: 2px solid var(--c-ink); outline-offset: calc(var(--sp-2) * -1); }
[data-pointer="mouse"] .tb-tab:focus { outline: none; }
[data-theme="contrast"] .tb-tab:focus-visible { outline-width: calc(var(--sp-2) + 1px); }

.tb-tabpanel { padding-top: var(--sp-16); }
.tb-tabpanel:focus { outline: 2px solid var(--c-ink); outline-offset: 2px; }
.tb-tabpanel:focus:not(:focus-visible) { outline: none; }
[data-pointer="mouse"] .tb-tabpanel:focus { outline: none; }
/* 패널 바꿈은 cross-fade 하나(DESIGN 4장 Motion) */
.tb-tabpanel:not([hidden]) { animation: tb-tabpanel-in var(--dur-state) var(--ease-standard); }
@keyframes tb-tabpanel-in { from { opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .tb-tabpanel:not([hidden]) { animation: none; } }
</style>
