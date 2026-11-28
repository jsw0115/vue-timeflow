<script setup>
// 가입 직후 시작 구성(분류 → 커리어 목표, PR-23 Q-34)을 고르는 화면. 회원가입 때의 역할 설정이 이 커리어 목표다(Q-32). 하루 모드(J·P·B)는 없앴다(설계 12 DEC-01).
// 커리어 목표는 로그인 계정의 환경설정(career)에, 메뉴 즐겨찾기·홈 위젯은 이 브라우저에 저장된다.
// 목표는 대시보드 순서만 바꾸고 권한·공개 범위는 바꾸지 않는다(docs/design 03 §5, DEC-02).
import { tr } from '../../store/locale'
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import BrandMark from '../../components/brand/BrandMark.vue'
import { session } from '../../features/auth/session.js'
import { careerGoal } from '../../store/careerGoal'
import { DEFAULT_GOAL } from '../../features/career/careerModel.mjs'
import { DEFAULT_CATEGORY, goalFor } from '../../features/start/startPresets.mjs'
import StartPresetPicker from '../../components/StartPresetPicker.vue'
import { applyStart, hasManualStart, startPreset } from '../../store/startPreset'

const router = useRouter()
const category = ref(startPreset.category || DEFAULT_CATEGORY)
const goal = ref(goalFor(category.value, careerGoal.goal || DEFAULT_GOAL))
// 메뉴·위젯을 직접 바꾼 적이 없을 때만 구성 맞추기를 기본으로 켠다
const applyLayout = ref(!hasManualStart())

async function start() {
  if (await applyStart({ category: category.value, goal: goal.value, applyLayout: applyLayout.value })) router.push('/career')
}
</script>

<template>
  <div class="auth-page onboarding">
    <div class="onboarding-inner">
      <div class="auth-brand-row"><BrandMark class="auth-mark" label="" /><span>Timebar Diary</span></div>
      <p class="eyebrow">{{ tr('가입 완료 · 시작 구성 고르기') }}</p>
      <h1>{{ session.nickname ? tr('{name}님에게 맞는 시작 구성을 골라요', { name: session.nickname }) : tr('지금 맞는 시작 구성을 골라요') }}</h1>
      <p class="onboarding-lead">{{ tr('분류를 고르면 맞는 커리어 목표와 메뉴·홈 위젯 구성을 보여 드려요. 환경설정에서 언제든 바꾸거나 이전 구성으로 되돌릴 수 있어요.') }}</p>
      <StartPresetPicker v-model:category="category" v-model:goal="goal" v-model:apply-layout="applyLayout" />

      <div class="onboarding-actions">
        <button type="button" class="button-text" @click="router.push('/')">{{ tr('나중에 고를게요') }}</button>
        <button type="button" class="primary" :disabled="startPreset.status === 'saving'" :aria-busy="startPreset.status === 'saving' ? 'true' : undefined" @click="start">{{ startPreset.status === 'saving' ? tr('저장하는 중') : tr('이대로 시작하기') }}</button>
      </div>
      <p class="input-field-help" role="status" :data-state="startPreset.status === 'failed' ? 'error' : undefined">{{ startPreset.status === 'failed' ? tr(startPreset.message) : (session.userId ? tr('커리어 목표는 계정에, 메뉴 즐겨찾기·홈 위젯은 이 브라우저에 저장돼요.') : tr('로그아웃 상태라 커리어 목표와 메뉴 즐겨찾기·홈 위젯을 이 브라우저에 저장해요.')) }}</p>
    </div>
  </div>
</template>

<style scoped>
.onboarding-inner { width: min(720px, 100%); }
.auth-brand-row { display: inline-flex; align-items: center; gap: var(--space-sm); margin-bottom: var(--space-block); font-weight: 600; }
.onboarding h1 { margin: var(--space-sm) 0; font-size: var(--type-display-size); }
.onboarding-lead { margin: 0 0 var(--space-xl); }
.onboarding-actions { display: flex; justify-content: flex-end; align-items: center; gap: var(--space-md); margin-top: var(--space-xxl); }
.onboarding-inner > .input-field-help { margin-top: var(--space-md); text-align: right; }
@media (max-width: 760px) { .onboarding-actions { flex-direction: column-reverse; align-items: stretch; } .onboarding-inner > .input-field-help { text-align: left; } }
</style>
