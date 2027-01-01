<script setup>
// 업무 히스토리: 업무일지의 프로젝트별 공수를 모으고 인수인계 문서를 계정에 저장한다(DEC-258·DEC-260). 로그인해야 쓴다.
import WorkHistoryPanel from '../../components/workhistory/WorkHistoryPanel.vue'
import TbStateView from '../../design-system/components/TbStateView.vue'
import { session } from '../../features/auth/session.js'
import { tr } from '../../store/locale'
</script>

<template>
  <TbStateView v-if="!session.userId" state="login" :title="tr('로그인하면 업무 히스토리를 볼 수 있어요')" :body="tr('업무 내용은 계정에만 저장하고 이 브라우저에는 두지 않아요.')" :action="{ label: tr('로그인'), to: '/auth/login' }" />
  <!-- 계정이 바뀌면 새로 만들어 앞 계정의 내용이 남지 않는다 -->
  <WorkHistoryPanel v-else :key="session.userId" />
</template>
