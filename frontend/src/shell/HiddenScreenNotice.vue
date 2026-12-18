<script setup>
// 메뉴에서 숨긴 화면(D6·D10)을 주소로 열었을 때 제목 아래에 보이는 안내와 돌아가기 링크.
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import { tr } from '../store/locale'
import { MENU_STATUS, isHiddenPath } from '../features/start/personas.mjs'
const props = defineProps({ path: String })
const hidden = computed(() => isHiddenPath(props.path ?? ''))
// 연결 전(offline) 화면은 준비 중이 아니라 외부 서비스 미연결이다(DESIGN.md 숨긴 화면 규칙)
const text = computed(() => (MENU_STATUS[props.path] === 'offline' ? tr('외부 서비스와 아직 연결되지 않았어요.') : tr('준비 중인 화면이에요. 여기서 바꾼 내용은 저장되지 않아요.')))
</script>

<template>
  <p v-if="hidden" class="callout" role="status">{{ text }} <RouterLink to="/more" class="inline-link">{{ tr('돌아가기') }}</RouterLink></p>
</template>
