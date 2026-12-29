<script setup>
// 공수 계산: 달마다 공수 항목을 계정에 저장하고 확정한다(DEC-259). 로그인해야 쓴다.
import LaborSheet from '../../components/labor/LaborSheet.vue'
import TbStateView from '../../design-system/components/TbStateView.vue'
import { session } from '../../features/auth/session.js'
import { tr } from '../../store/locale'
</script>

<template>
  <TbStateView v-if="!session.userId" state="login" :title="tr('로그인하면 공수를 계산하고 저장할 수 있어요')" :body="tr('업무 내용은 계정에만 저장하고 이 브라우저에는 두지 않아요.')" :action="{ label: tr('로그인'), to: '/auth/login' }" />
  <!-- 계정이 바뀌면 새로 만들어 앞 계정의 내용이 남지 않는다 -->
  <LaborSheet v-else :key="session.userId" />
</template>
