<!-- 커뮤니티 이용이 제한된 사람에게 끝나는 날과 이유를 화면 위에서 알린다. 막힌 단추가 이 배너를 가리킨다. 상태는 화면이 useRestriction으로 읽는다. -->
<script setup>
import TbBanner from '../../design-system/components/TbBanner.vue'
import TbButton from '../../design-system/components/TbButton.vue'
import { RESTRICTION_ID, restriction, restrictionText } from '../../features/community/restriction.mjs'
import { bodyLocale, tr } from '../../store/locale'
</script>

<template>
  <TbBanner v-if="restriction" :id="RESTRICTION_ID" class="restriction-banner" tone="warning" :title="restrictionText(restriction, tr, bodyLocale)">
    {{ tr('이유: {reason}', { reason: restriction.reason }) }}
    <template #action><TbButton variant="ghost" to="/settings/support">{{ tr('문의하기') }}</TbButton></template>
  </TbBanner>
</template>

<style scoped>
.restriction-banner { margin-bottom: var(--sp-16); }
/* 선배 화면은 그리드 간격이 사이를 벌린다 */
:is(.mnt, .mentor-me) > .restriction-banner { margin-bottom: 0; }
</style>
