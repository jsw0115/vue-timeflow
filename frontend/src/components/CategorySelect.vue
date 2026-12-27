<script>
// 기록의 분류를 내 카테고리에서 고르는 선택 칸(FD-72). 저장된 분류는 목록에 없어도 남겨 보인다.
import { categories, defaultCategories } from '../store/categories'

// 읽는 중이거나 첫 읽기에 실패했으면 기본 목록을 쓴다. 비워서 저장한 목록(version > 0)은 빈 그대로다
const choices = () => (categories.version || categories.items.length ? categories.items : defaultCategories()).map((c) => c.label)
/** 새 기록의 분류. 원하는 이름이 목록에 없으면(지운 분류) 첫 분류를 쓰고, 목록이 비었으면 분류 없음이다. */
export function newCategory(preferred) {
  const names = choices()
  return names.includes(preferred) ? preferred : names[0] ?? ''
}
</script>
<script setup>
import { computed } from 'vue'
import { categoryText, loadCategories } from '../store/categories'
import { tr } from '../store/locale'

// saved: 고치는 기록에 저장돼 있는 분류. 다른 분류를 고른 뒤에도 되돌릴 수 있게 선택지에 남긴다. 새 기록은 넘기지 않는다
const props = defineProps({ modelValue: { type: String, default: '' }, saved: { type: String, default: undefined } })
const emit = defineEmits(['update:modelValue'])
// :value 대신 v-model로 걸어, 목록이 늦게 와 선택지가 바뀌어도 고른 값이 다시 맞는다. 고를 때만 값을 내보낸다
const value = computed({ get: () => props.modelValue ?? '', set: (name) => emit('update:modelValue', name) })
const options = computed(() => [...new Set([...choices(), ...(props.saved === undefined ? [] : [props.saved ?? '']), value.value])])
if (categories.status === 'failed') void loadCategories()
</script>
<template>
  <select v-model="value">
    <option v-for="name in options" :key="name" :value="name">{{ name ? categoryText(name) : tr('분류 없음') }}</option>
  </select>
  <span v-if="categories.status === 'failed' && !categories.version" class="input-field-help" role="status">{{ tr('내 카테고리를 불러오지 못해 기본 목록을 보여요.') }}</span>
</template>
