<script setup>
// 탈퇴 유예 중에 계정이 닫히는 날과 취소하러 가는 링크를 알리는 셸 안내 줄. 상태를 읽지 못하면 아무것도 보이지 않는다.
import TbBanner from '../../design-system/components/TbBanner.vue'
import TbButton from '../../design-system/components/TbButton.vue'
import { closesText, withdrawal } from '../../features/account/withdrawal.mjs'
import { tr } from '../../store/locale'
</script>

<template>
  <TbBanner v-if="withdrawal.closesAt" class="withdrawal-banner" tone="warning">
    {{ tr('탈퇴를 신청했어요. {date}에 계정이 닫혀요.', { date: closesText() }) }}
    <template #action>
      <TbButton variant="ghost" to="/settings/security">{{ tr('탈퇴 취소하러 가기') }}</TbButton>
    </template>
  </TbBanner>
</template>

<style>
/* 셸 main > *는 좌우 여백만 주므로 아래 화면 제목에 붙지 않게 띄운다(ContrastHint와 같다) */
.withdrawal-banner { margin-bottom: var(--sp-16); }
</style>
