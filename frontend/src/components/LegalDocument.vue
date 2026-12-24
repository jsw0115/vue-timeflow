<script setup>
// 약관·개인정보처리방침·라이선스 본문과 문서 고르기. 약관 화면(/legal)과 앱의 가입 화면 창이 함께 쓴다. 머리에 둘 것은 slot으로 받는다.
import { computed, ref, watch } from 'vue'
import { bodyLocale, tr } from '../store/locale'

const props = defineProps({ doc: { type: String, default: '' } })
const PRIVACY = '개인정보처리방침'
const DOCS = [PRIVACY, '이용약관', '오픈소스 라이선스']
const tab = ref(PRIVACY)
// 판과 시행일은 본문이 있는 문서에만 있다. 본문을 바꾸면 함께 바꾼다
const edition = computed(() => (tab.value === PRIVACY ? tr('v2.4 · 2027.01.01 시행') : ''))
// 고른 문서로 시작하고, 열어 둔 채 바뀌어도 그 문서를 보인다
watch(() => props.doc, (doc) => { if (DOCS.includes(doc)) tab.value = doc }, { immediate: true })
</script>

<template>
  <div class="legal-doc-head">
    <slot :tab="tab" :edition="edition" />
    <div class="filter">
      <button v-for="doc in DOCS" :key="doc" type="button" :class="{ selected: tab === doc }" :aria-pressed="tab === doc ? 'true' : 'false'" @click="tab = doc">{{ tr(doc) }}</button>
    </div>
    <!-- 머리를 주지 않은 창. 문서를 바꿀 때 누르던 단추가 움직이지 않게 아래에 둔다 -->
    <p v-if="edition && !$slots.default" class="form-note">{{ edition }}</p>
  </div>
  <!-- 이용약관·오픈소스 라이선스는 원문이 아직 없어 내용을 만들지 않고 준비 중으로 안내한다 -->
  <div v-if="tab !== PRIVACY" class="legal-doc-body">
    <p class="empty-state" role="status">{{ tr('이 문서의 본문은 아직 준비 중이에요.') }}</p>
  </div>
  <div v-else class="legal-doc-body" lang="ko">
    <p v-if="bodyLocale !== 'ko'" class="sample-label" :lang="bodyLocale">{{ tr('약관 본문은 한국어로만 제공해요.') }}</p>
    <h3>1. 수집하는 개인정보 항목</h3>
    <p>타임바 다이어리(이하 "회사")는 회원가입, 서비스 이용 과정에서 다음과 같은 정보를 수집합니다: 이메일, 닉네임, 프로필 사진(선택), 서비스 이용 기록, 접속 로그.</p>
    <h3>2. 개인정보의 수집 및 이용 목적</h3>
    <p>회사는 수집한 개인정보를 다음의 목적을 위해 활용합니다: 회원 관리, 서비스 제공 및 개선, 신규 서비스 개발, 고객 문의 대응.</p>
    <h3>3. 개인정보의 보유 및 이용 기간</h3>
    <p>탈퇴를 신청하면 30일 동안 취소할 수 있습니다. 30일이 지나면 계정을 닫아 로그인할 수 없습니다. 저장된 자료를 파기하는 시점과 법령에 따라 보관하는 항목은 확인 중입니다.</p>
    <h3>4. 개정 이력</h3>
    <p>2027.01.01 v2.4 — 회원 탈퇴 절차(신청 뒤 30일 동안 취소 가능) 반영 · 2026.06.01 v2.3 — 커뮤니티 기능 관련 조항 추가 · 2026.01.15 v2.2 — 최초 시행</p>
  </div>
</template>

<style>
/* 창 안에서는 창이 여백을 준다 */
.tb-modal-body .legal-doc-head { padding: 0 0 var(--sp-16); }
.tb-modal-body .legal-doc-body { padding: var(--sp-16) 0 0; }
</style>
