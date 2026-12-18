<script setup>
// 기록 목적지의 하위 내비게이션: 할 일·루틴·메모·다이어리 네 화면 사이를 오간다(IA 2-6, 12-3). 전환은 history를 쌓지 않는다(TbSegmented link).
import { computed } from 'vue'
import { tr } from '../../store/locale'
import TbSegmented from '../../design-system/components/TbSegmented.vue'

const options = computed(() => [
  { value: 'tasks', label: tr('할 일'), to: '/tasks' },
  { value: 'routines', label: tr('루틴'), to: '/routines' },
  { value: 'memos', label: tr('메모'), to: '/memos' },
  { value: 'diary', label: tr('다이어리'), to: '/diary' },
])
</script>

<template>
  <TbSegmented mode="link" :label="tr('기록')" :options="options" class="records-nav" />
</template>

<style>
.tb-segmented.records-nav { margin: 0 0 var(--sp-16); }
</style>
