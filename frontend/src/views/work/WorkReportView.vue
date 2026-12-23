<script setup>
// 업무 리포트: 업무일지로 주간보고·공수·실적·점검을 만들고, 아래에 프로젝트 보고서 초안을 둔다(설계 5-2). 로그인해야 쓴다.
import ProjectReportPanel from '../../components/ProjectReportPanel.vue'
import WorkReportTabs from '../../components/workreport/WorkReportTabs.vue'
import TbStateView from '../../design-system/components/TbStateView.vue'
import { session } from '../../features/auth/session.js'
import { tr } from '../../store/locale'
</script>

<template>
  <TbStateView v-if="!session.userId" state="login" :title="tr('로그인하면 업무일지로 보고서를 만들 수 있어요')" :body="tr('업무 내용은 계정에만 저장하고 이 브라우저에는 두지 않아요.')" :action="{ label: tr('로그인'), to: '/auth/login' }" />
  <!-- 계정이 바뀌면 새로 만들어 앞 계정의 내용이 남지 않는다 -->
  <div v-else :key="session.userId">
    <WorkReportTabs />
    <ProjectReportPanel />
  </div>
</template>
