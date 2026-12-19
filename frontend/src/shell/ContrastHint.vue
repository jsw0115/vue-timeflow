<script setup>
// 시스템이 높은 대비를 원할 때 고대비 모드를 한 번 제안하는 셸 안내(DESIGN.md 2장 Theme modes). 모드를 자동으로 바꾸지 않고, 고르는 일은 테마 모드 화면에서 한다. 닫거나 그 화면으로 가면 이 브라우저에서 다시 보이지 않는다.
import TbBanner from '../design-system/components/TbBanner.vue'
import TbButton from '../design-system/components/TbButton.vue'
import { tr } from '../store/locale'
import { contrastHintVisible, dismissContrastHint } from '../store/theme'
</script>

<template>
  <TbBanner v-if="contrastHintVisible" class="contrast-hint" tone="info" dismissible @dismiss="dismissContrastHint">
    {{ tr('이 기기는 높은 대비를 쓰도록 설정돼 있어요. 고대비 모드로 바꾸면 글자와 경계가 더 또렷해요.') }}
    <template #action>
      <TbButton variant="ghost" to="/settings/theme" @click="dismissContrastHint">{{ tr('테마 모드 열기') }}</TbButton>
    </template>
  </TbBanner>
</template>

<style>
/* 셸 main > *는 좌우 여백만 주므로 아래 화면 제목에 붙지 않게 띄운다 */
.contrast-hint { margin-bottom: var(--sp-16); }
</style>
