<script setup>
// 메뉴에서 숨긴 화면(D6·D10)을 주소로 열었을 때 제목 아래에 보이는 안내와 돌아가기 링크.
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import { tr } from '../store/locale'
import { isHiddenPath } from '../features/start/personas.mjs'
const props = defineProps({ path: String })
const hidden = computed(() => isHiddenPath(props.path ?? ''))
</script>

<template>
  <p v-if="hidden" class="callout" role="status">{{ tr('준비 중인 화면이에요. 여기서 바꾼 내용은 저장되지 않아요.') }} <RouterLink to="/more" class="inline-link">{{ tr('돌아가기') }}</RouterLink></p>
</template>
