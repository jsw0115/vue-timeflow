<script setup>
// 보안·계정: 2단계 인증, 로그인 목록, 재설정 코드, 로그아웃, 회원 탈퇴. 모두 이 계정의 서버 상태이고, 로그인하지 않았으면 로그인하라고 알린다.
import { tr } from '../../store/locale'
import LoginSessionList from '../../components/account/LoginSessionList.vue'
import ResetCodeSection from '../../components/account/ResetCodeSection.vue'
import TwoFactorSection from '../../components/account/TwoFactorSection.vue'
import SignOutSection from '../../components/SignOutSection.vue'
import WithdrawalSection from '../../components/account/WithdrawalSection.vue'
import TbStateView from '../../design-system/components/TbStateView.vue'
import { session } from '../../features/auth/session.js'
import { ref } from 'vue'

// 2단계 인증 요청의 답을 알기 전에 로그인이 끝나면, 안내 창이 남도록 그 계정의 구역을 그대로 둔다. 다른 계정이 들어오면 새로 만든다
const unsettled = ref('')
</script>

<template>
  <section class="card setting-content">
    <div class="setting-head">
      <div>
        <h2>{{ tr('보안 · 계정') }}</h2>
        <p>{{ tr('로그인과 계정 보안을 관리해요') }}</p>
      </div>
    </div>

    <TbStateView v-if="!session.userId" state="login" :title="tr('로그인하면 계정의 보안을 관리할 수 있어요')" :action="{ label: tr('로그인'), to: '/auth/login' }" />
    <TwoFactorSection :key="session.userId || unsettled" @hold="unsettled = $event" />
    <LoginSessionList :key="session.userId" />
    <ResetCodeSection :key="session.userId" />
    <SignOutSection />
    <WithdrawalSection :key="session.userId" />
  </section>
</template>
