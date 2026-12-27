<!-- 계획(점선 윤곽)과 실제 기록(채움)을 같은 눈금의 막대로 그린다. 값은 함께 두는 표에서 읽는다. -->
<script setup>
import { computed } from 'vue'

const props = defineProps({
  // [{ key, short, planned?, actual }] planned가 없으면 실제 막대만 그린다
  items: { type: Array, required: true },
  label: { type: String, required: true },
})
const W = 640
const H = 160
const max = computed(() => Math.max(1, ...props.items.map((item) => Math.max(item.planned ?? 0, item.actual))))
const width = computed(() => W / Math.max(1, props.items.length))
const height = (minutes) => (minutes / max.value) * H
// 좁은 화면에서 이름이 겹치지 않게 칸이 많으면 건너뛰어 적는다
const step = computed(() => Math.ceil(props.items.length / 7))
</script>

<template>
  <svg :viewBox="'0 0 ' + W + ' ' + H" class="compare-chart" preserveAspectRatio="none" role="img" :aria-label="label">
    <g v-for="(item, i) in items" :key="item.key">
      <rect v-if="item.planned !== undefined" :x="i * width + width * 0.16" :y="H - height(item.planned)" :width="width * 0.32" :height="height(item.planned)" fill="var(--color-card)" stroke="var(--color-control-border)" stroke-dasharray="3 2" vector-effect="non-scaling-stroke" />
      <rect :x="i * width + width * (item.planned === undefined ? 0.25 : 0.52)" :y="H - height(item.actual)" :width="width * (item.planned === undefined ? 0.5 : 0.32)" :height="height(item.actual)" fill="var(--color-data)" />
    </g>
  </svg>
  <div class="compare-axis" :class="{ clip: step === 1 }" aria-hidden="true">
    <span v-for="(item, i) in items" :key="item.key">{{ i % step === 0 ? item.short : '' }}</span>
  </div>
</template>

<style scoped>
.compare-axis span { min-width: 0; }
.compare-axis.clip span { overflow: hidden; text-overflow: ellipsis; }
</style>
