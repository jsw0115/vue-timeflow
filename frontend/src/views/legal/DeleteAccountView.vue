<script setup>
// 계정과 자료를 지우는 방법. 앱을 지운 사람과 스토어 심사 담당자가 로그인하지 않고 여는 웹 주소다(IMP-101). 신청은 로그인한 뒤 보안/계정 화면에서 받는다.
import { computed } from 'vue'
import { session } from '../../features/auth/session.js'
import OperatorContact from '../../components/OperatorContact.vue'
import { tr } from '../../store/locale'

const signedIn = computed(() => Boolean(session.userId))
</script>

<template>
  <main class="auth-page delete-account">
    <article class="legal-doc delete-account-body">
      <h1>{{ tr('타임바 다이어리 계정 삭제') }}</h1>
      <p>{{ tr('앱을 지웠어도 이 웹사이트에서 탈퇴를 신청할 수 있어요.') }}</p>
      <h2>{{ tr('신청하는 방법') }}</h2>
      <ol>
        <li>{{ tr('가입한 이메일과 비밀번호로 로그인해요.') }}</li>
        <li>{{ tr('환경설정의 보안/계정에서 회원 탈퇴로 가요.') }}</li>
        <li>{{ tr('현재 비밀번호를 적고 탈퇴 신청을 눌러요.') }}</li>
      </ol>
      <RouterLink v-if="signedIn" to="/settings/security" class="button-secondary delete-account-link">{{ tr('보안/계정으로 가기') }}</RouterLink>
      <RouterLink v-else to="/auth/login" class="button-secondary delete-account-link">{{ tr('로그인하기') }}</RouterLink>
      <h2>{{ tr('신청한 뒤') }}</h2>
      <ul>
        <li>{{ tr('신청하고 30일 동안은 계정을 계속 쓸 수 있고 언제든 취소할 수 있어요.') }}</li>
        <li>{{ tr('30일이 지나면 계정이 닫혀 로그인할 수 없고, 공개 링크도 닫혀요.') }}</li>
        <li>{{ tr('선배 인증에 낸 재직 증빙 파일은 탈퇴를 신청할 때 바로 지워요.') }}</li>
        <li>{{ tr('선배 메뉴에서는 유예 동안 내 선배 프로필과 팁이 다른 사람에게 바로 안 보이고, 이름을 밝힌 질문·답변·댓글은 이름 대신 (이용하지 않는 계정)으로 보여요. 새 팁과 답변은 쓸 수 없고, 탈퇴를 취소하면 돌아와요.') }}</li>
        <li>{{ tr('계정이 닫히면 5일 안에 계정과 기록, 파일, 커뮤니티에 쓴 글과 댓글을 지워요. 지운 자료는 되살릴 수 없어요.') }}</li>
        <li>{{ tr('자료를 지울 때 선배 프로필과 선배 메뉴에 쓴 글·답변·댓글도 지워요. 다른 사람의 답변이 달린 내 질문은 내용과 작성자를 비운 자리만 남아 답변이 계속 보여요. 내 팁과 답변 없는 질문에 다른 사람이 단 댓글도 함께 지워요.') }}</li>
        <li>{{ tr('보낸 채팅 메시지는 내용을 지우고 탈퇴한 사용자의 메시지로 바꿔요.') }}</li>
        <li>{{ tr('내가 만든 그룹·커뮤니티에 다른 사람이 있으면 그중 한 명이 새 방장이 돼요. 아무도 없으면 함께 지워요.') }}</li>
        <li>{{ tr('백업에 남은 자료는 백업 보관 기간이 끝나면 없어져요.') }}</li>
      </ul>
      <h2>{{ tr('계정은 두고 일부만 지우기') }}</h2>
      <p>{{ tr('일정, 할 일, 메모 같은 기록은 로그인한 뒤 각 화면에서 하나씩 지울 수 있어요.') }}</p>
      <h2>{{ tr('문의') }}</h2>
      <OperatorContact />
      <RouterLink to="/legal" class="inline-link delete-account-link">{{ tr('개인정보처리방침 보기') }}</RouterLink>
    </article>
  </main>
</template>

<style scoped>
.delete-account { align-items: flex-start; }
.delete-account-body { display: grid; gap: var(--sp-12); padding: var(--sp-24); }
.delete-account-body h1, .delete-account-body h2, .delete-account-body p { margin: 0; }
.delete-account-body h1 { font-size: var(--t-title-1-size); line-height: var(--t-title-1-line); }
.delete-account-body h2 { margin-top: var(--sp-12); font-size: var(--t-body-size); line-height: var(--t-body-line); }
.delete-account-body :is(ol, ul) { display: grid; gap: var(--sp-4); margin: 0; padding-left: var(--sp-20); }
.delete-account-body ol { list-style: decimal; }
.delete-account-body ul { list-style: disc; }
.delete-account-link { display: inline-flex; align-items: center; justify-self: start; min-height: var(--hit-min); }
</style>
