<script setup>
// 재설정 코드를 받아 두지 않은 사람에게 홈에서 알리는 안내 띠(DEC-346). 닫으면 이 브라우저에서 그 계정에 보이지 않고, 코드를 써서 지워지면 다시 보인다.
import { watch } from 'vue'
import TbBanner from '../../design-system/components/TbBanner.vue'
import TbButton from '../../design-system/components/TbButton.vue'
import { dismissResetCodeHint, loadResetCode, resetCodeHint } from '../../features/account/resetCode.mjs'
import { session } from '../../features/auth/session.js'
import { tr } from '../../store/locale'

watch(() => session.userId, () => { void loadResetCode() }, { immediate: true })
</script>

<template>
  <TbBanner v-if="resetCodeHint" class="reset-code-banner" tone="info" dismissible @dismiss="dismissResetCodeHint">
    {{ tr('비밀번호를 잊을 때를 대비해 재설정 코드를 받아 두세요.') }}
    <template #action>
      <TbButton variant="ghost" to="/settings/security">{{ tr('받으러 가기') }}</TbButton>
    </template>
  </TbBanner>
</template>

<style>
/* 셸 main > *는 좌우 여백만 주므로 아래 화면 제목에 붙지 않게 띄운다(ContrastHint와 같다) */
.reset-code-banner { margin-bottom: var(--sp-16); }
</style>
