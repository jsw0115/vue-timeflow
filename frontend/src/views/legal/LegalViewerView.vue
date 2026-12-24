<script setup>
import { tr } from '../../store/locale'
import { useRoute, useRouter } from 'vue-router'
import LegalDocument from '../../components/LegalDocument.vue'

const router = useRouter()
const route = useRoute()

/** 확인 후 이전 화면으로 — 히스토리가 없으면 홈으로 */
function close() {
  if (window.history.state?.back) router.back()
  else router.push('/')
}
</script>

<template>
  <div class="auth-page" style="align-items: flex-start">
    <div class="legal-doc">
      <!-- 웹의 가입 화면 '약관 전문 보기'처럼 ?doc=이용약관 으로 열면 그 문서부터 보인다 -->
      <LegalDocument v-slot="{ tab, privacy }" :doc="route.query.doc">
        <div style="display: flex; align-items: center; gap: 12px; margin-bottom: 14px">
          <button type="button" class="icon" :aria-label="tr('뒤로 가기')" :title="tr('뒤로 가기')" @click="close">←</button>
          <div>
            <p class="eyebrow" style="margin: 0">{{ tr('약관/정책 뷰어') }}</p>
            <h1 style="font-size: 1.0625rem; margin-top: 4px">{{ tr(tab) }}</h1>
          </div>
          <small v-if="privacy" style="margin-left: auto; color: var(--color-muted)">{{ tr('v2.4 · 2027.01.01 시행') }}</small>
        </div>
      </LegalDocument>
      <div style="padding: 20px 32px; border-top: 1px solid var(--color-hairline); background: var(--color-surface)">
        <button class="primary" style="width: 100%" @click="close">{{ tr('확인했어요') }}</button>
      </div>
    </div>
  </div>
</template>
