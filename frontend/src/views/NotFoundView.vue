<script setup>
// 어떤 경로에도 맞지 않는 주소를 열었을 때 셸 안에서 보이는 화면(catch-all).
import { RouterLink } from 'vue-router'
import { tr } from '../store/locale'
</script>

<template>
  <section class="not-found">
    <p>{{ tr('찾는 화면이 없어요.') }}</p>
    <RouterLink to="/" class="button-secondary">{{ tr('오늘로 가기') }}</RouterLink>
  </section>
</template>

<style scoped>
.not-found { display: grid; justify-items: start; gap: var(--sp-16); padding: var(--sp-24) 0; }
.not-found p { margin: 0; color: var(--c-ink-2); font-size: var(--t-body-size); line-height: var(--t-body-line); }
</style>
