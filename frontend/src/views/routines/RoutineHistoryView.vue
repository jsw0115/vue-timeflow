<script setup>
// 루틴 히스토리: 계정 루틴 하나의 최근 1년 이력을 보인다(DEC-261). 이 브라우저의 루틴에는 이력이 없어 로그인해야 쓴다.
import RoutineHistoryPanel from '../../components/routines/RoutineHistoryPanel.vue'
import TbStateView from '../../design-system/components/TbStateView.vue'
import { session } from '../../features/auth/session.js'
import { tr } from '../../store/locale'
</script>

<template>
  <TbStateView v-if="!session.userId" state="login" :title="tr('로그인하면 루틴 이력을 볼 수 있어요')" :body="tr('이력은 계정에 저장한 루틴으로 계산해요.')" :action="{ label: tr('로그인'), to: '/auth/login' }" />
  <!-- 계정이 바뀌면 새로 만들어 앞 계정의 이력이 남지 않는다 -->
  <RoutineHistoryPanel v-else :key="session.userId" />
</template>
