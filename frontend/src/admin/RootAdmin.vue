<!-- 관리자 앱의 셸 선택. 로그인은 셸 없이, 나머지는 관리자 셸로 그린다. -->
<script setup>
import { watch, watchEffect } from 'vue'
import { useRoute } from 'vue-router'
import AdminApp from '../AdminApp.vue'
import TbConfirmHost from '../design-system/components/TbConfirmHost.vue'
import { localeState, setBodyLocale, tr } from '../store/locale'
import { documentLang } from '../features/i18n/translatedRoutes.mjs'

const route = useRoute()
// 셸 없는 화면은 AdminApp이 없어 본문 언어와 탭 제목을 여기서 정한다
watch(() => [localeState.locale, route.path], () => {
  const lang = documentLang(localeState.locale, route.path)
  setBodyLocale(lang)
  if (typeof document !== 'undefined') document.documentElement.lang = lang
}, { immediate: true })
watchEffect(() => { if (typeof document !== 'undefined' && route.meta.bare) document.title = `${tr(route.name)} · Timebar Diary` })
</script>

<template>
  <!-- 첫 이동이 끝나기 전(matched 없음)에도 관리자 셸을 잠깐 그리지 않는다 -->
  <main v-if="route.meta.bare || !route.matched.length" id="main-content" class="bare-main" tabindex="-1"><router-view /></main>
  <AdminApp v-else />
  <TbConfirmHost />
</template>
