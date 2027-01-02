<script setup>
// 가입 직후 사용자 유형을 고르는 화면(설계 18, DEC-53). 다섯 유형 가운데 하나를 고르면 내 메뉴와 홈 위젯을 맞춘다. 회원가입 때의 역할 설정이 이 유형이다(Q-32).
// 로그인하면 유형·내 메뉴·홈 위젯·커리어 목표는 계정에, 로그아웃이면 이 브라우저에 저장된다(DEC-57).
// 유형은 메뉴·위젯 구성만 바꾸고 권한·공개 범위는 바꾸지 않는다(docs/design 03 §5, DEC-02).
import { tr } from '../../store/locale'
import { ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import BrandMark from '../../components/brand/BrandMark.vue'
import TbBanner from '../../design-system/components/TbBanner.vue'
import { session } from '../../features/auth/session.js'
import { careerGoal } from '../../store/careerGoal'
import PersonaPicker from '../../components/PersonaPicker.vue'
import { applyPersona, personaStart } from '../../store/personaStart'
import { startLocal } from '../../store/startLocal.js'
import LocalPickNote from '../../components/LocalPickNote.vue'
import { personaOf } from '../../features/start/personas.mjs'
import { splitSentences } from '../../features/i18n/sentences.mjs'

const router = useRouter()
// 가입하며 재설정 코드를 받았는지 모르는 채 넘어왔다(DEC-468). 로그인의 joined·reset처럼 주소에는 표시만 온다
const codeUnsure = useRoute().query.resetCode === 'unknown'
const current = () => personaStart.persona || careerGoal.goal || ''
const persona = ref(current())
// 계정이 바뀌거나 고른 값을 비우면 고르던 유형도 비운다
watch(() => [session.userId, startLocal.emptied], () => { persona.value = current() })
// 저장 결과 문구는 여러 문장을 이어 붙이므로 문장마다 번역한다(SettingsEnvView와 같다)
const sentences = (text) => splitSentences(text).map((part) => tr(part)).join(' ')

async function start() {
  if (!persona.value) return
  // 커리어 목표가 있는 유형은 커리어 대시보드로, 기록·시간관리는 홈으로 간다
  if (await applyPersona(persona.value)) router.push(personaOf(persona.value)?.goal ? '/career' : '/')
}
</script>

<template>
  <div class="auth-page onboarding">
    <div class="onboarding-inner">
      <div class="auth-brand-row"><BrandMark class="auth-mark" label="" /><span>Timebar Diary</span></div>
      <TbBanner v-if="codeUnsure && session.userId" class="onboarding-notice" tone="info">{{ tr('재설정 코드를 받았는지 확인하지 못했어요. 환경설정의 보안 · 계정에서 다시 받을 수 있어요.') }}</TbBanner>
      <p class="eyebrow">{{ tr('가입 완료 · 시작하기') }}</p>
      <h1>{{ session.nickname ? tr('{name}님에게 맞는 화면을 준비할게요', { name: session.nickname }) : tr('지금 맞는 화면을 준비할게요') }}</h1>
      <p class="onboarding-lead">{{ tr('고르면 맞는 메뉴와 홈 화면을 준비해요. 환경설정에서 언제든 바꿀 수 있어요.') }}</p>
      <PersonaPicker v-model="persona" />

      <div class="onboarding-actions">
        <button type="button" class="button-text" @click="router.push('/')">{{ tr('나중에 고를게요') }}</button>
        <button type="button" class="primary" :disabled="!persona || personaStart.status === 'saving'" :aria-busy="personaStart.status === 'saving' ? 'true' : undefined" @click="start">{{ personaStart.status === 'saving' ? tr('저장하는 중') : tr('이대로 시작하기') }}</button>
      </div>
      <p class="input-field-help" role="status" :data-state="personaStart.status === 'failed' ? 'error' : undefined">{{ personaStart.status === 'failed' ? sentences(personaStart.message) : (session.userId ? tr('유형·내 메뉴·홈 위젯과 커리어 목표는 계정에 저장돼요.') : tr('로그아웃 상태라 유형·내 메뉴·홈 위젯을 이 브라우저에 저장해요.')) }}</p>
      <LocalPickNote part="start" />
    </div>
  </div>
</template>

<style scoped>
.onboarding-inner { width: min(720px, 100%); }
.auth-brand-row { display: inline-flex; align-items: center; gap: var(--space-sm); margin-bottom: var(--space-block); font-weight: 600; }
.onboarding-notice { margin-bottom: var(--sp-24); }
.onboarding h1 { margin: var(--space-sm) 0; font-size: var(--type-display-size); }
.onboarding-lead { margin: 0 0 var(--space-xl); }
.onboarding-actions { display: flex; justify-content: flex-end; align-items: center; gap: var(--space-md); margin-top: var(--space-xxl); }
.onboarding-inner > .input-field-help { margin-top: var(--space-md); text-align: right; }
@media (max-width: 760px) { .onboarding-actions { flex-direction: column-reverse; align-items: stretch; } .onboarding-inner > .input-field-help { text-align: left; } }
</style>
