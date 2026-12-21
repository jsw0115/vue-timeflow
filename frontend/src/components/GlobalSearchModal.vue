<script setup>
import { tr } from '../store/locale'
import TbButton from '../design-system/components/TbButton.vue'
import TbModal from '../design-system/components/TbModal.vue'
import SearchPanel from './SearchPanel.vue'
defineEmits(['close'])
</script>
<template>
  <TbModal :title="tr('통합 검색')" @close="$emit('close')">
    <SearchPanel @close="$emit('close')" />
    <template #footer><TbButton variant="secondary" @click="$emit('close')">{{ tr('닫기') }}</TbButton></template>
  </TbModal>
</template>
