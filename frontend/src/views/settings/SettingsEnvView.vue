<script setup>
import { ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { appearance, DENSITIES, FONT_SIZES } from '../../store/appearance'
import DayBoundarySettings from '../../components/DayBoundarySettings.vue'
import { careerGoal } from '../../store/careerGoal'
import { startLocal } from '../../store/startLocal.js'
import LocalPickNote from '../../components/LocalPickNote.vue'
import PersonaPicker from '../../components/PersonaPicker.vue'
import { personaOf } from '../../features/start/personas.mjs'
import { applyPersona, clearPersona, personaStart, undoPersona } from '../../store/personaStart'
import { savedAt } from '../../features/career/documentVersions.mjs'
import { bodyLocale, chooseLocale, localeState, tr } from '../../store/locale'
import { LOCALES, formatDate, formatWon } from '../../features/i18n/locale.mjs'
import { splitSentences } from '../../features/i18n/sentences.mjs'
import { radioKeys } from '../../utils/radioKeys.mjs'
import { session } from '../../features/auth/session.js'

const router = useRouter()
const startScreen = ref('홈 대시보드')
const dateFormat = ref('2026.08.24 (월) · 24시간제')
const weekStart = ref('월요일')
const saved = ref(false)

// 사용자 유형(설계 18): 지금 유형을 먼저 골라 두고, 바꾸기를 눌러야 적용한다
const personaChoice = ref(personaStart.persona || '')
watch(() => personaStart.persona, (value) => { if (value && personaStart.status !== 'saving') personaChoice.value = value })
// 계정이 바뀌거나 고른 값을 비우면 고르던 유형도 비운다
watch(() => [session.userId, startLocal.emptied], () => { personaChoice.value = personaStart.persona || '' })
// 표시 언어(PR-32 1단계). 날짜·금액 형식 미리 보기는 고정 예시 값이다
const LOCALE_SAMPLE_DATE = new Date(2026, 10, 25)
// 저장소 안내는 문장을 이어 붙인 것이 있어(예: 되돌린 뒤 목표 안내) 문장마다 옮긴다
const sentences = (text) => splitSentences(text).map((part) => tr(part)).join(' ')

// 아래 '기본값'(시작 화면·날짜 형식·한 주의 시작)은 저장하는 곳이 없는 예시다. 누르면 저장하지 않았다고 알린다(PR-32 12단계에서 "저장했어요"를 고침)
function save() {
  saved.value = true
  setTimeout(() => (saved.value = false), 2000)
}
</script>

<template>
  <section class="card setting-content">
    <div class="setting-head">
      <div>
        <h2>{{ tr('환경 설정') }}</h2>
        <p>{{ tr('사용자 유형, 화면 밀도, 표시 언어, 하루의 기준을 정해요') }}</p>
      </div>
      <span v-if="saved" class="badge" role="status">{{ tr('기본값은 예시라 저장되지 않았어요') }}</span>
    </div>

    <!-- 사용자 유형(설계 18, DEC-53). 적용을 누른 뒤에만 바꾸고, 저장이 끝난 뒤에만 완료 문구를 보인다. 커리어 목표가 있는 유형은 목표도 함께 저장한다 -->
    <div class="section-label">{{ tr('사용자 유형') }}</div>
    <PersonaPicker v-model="personaChoice" />
    <div class="start-actions">
      <button type="button" class="button-secondary" :disabled="!personaChoice || personaStart.status === 'saving' || careerGoal.status === 'saving'" :aria-busy="personaStart.status === 'saving' ? 'true' : undefined" @click="applyPersona(personaChoice)">{{ personaStart.status === 'saving' ? tr('저장하는 중') : tr('이 유형으로 바꾸기') }}</button>
      <button v-if="personaStart.undo" type="button" class="button-text" :disabled="personaStart.status === 'saving'" @click="undoPersona">{{ tr('이전 구성으로 되돌리기') }}<span class="figure"> {{ tr('({time} 적용 전)', { time: savedAt(personaStart.undo.at) }) }}</span></button>
      <button v-if="personaStart.persona" type="button" class="button-text" :disabled="personaStart.status === 'saving'" @click="clearPersona">{{ tr('유형 없이 모든 메뉴 보기') }}</button>
    </div>
    <p class="input-field-help" role="status" :data-state="personaStart.status === 'failed' ? 'error' : personaStart.status === 'saved' ? 'success' : undefined">{{ personaStart.status === 'saving' ? tr('저장하는 중이에요.') : personaStart.loading ? tr('계정 설정을 불러오는 중이에요.') : personaStart.message ? sentences(personaStart.message) : personaStart.persona ? tr('지금 유형: {name}', { name: tr(personaOf(personaStart.persona).label) }) : tr('아직 유형을 고르지 않았어요. 고르면 자주 쓰는 메뉴와 홈을 내게 맞춰 줘요.') }}</p>
    <LocalPickNote part="start" />

    <div class="form-style-cta">
      <div>
        <b>{{ tr('일정·루틴·업무 글양식 · 화면 구성') }}</b>
        <p>{{ tr('작성 항목과 홈·통계 포틀릿 구성을 직접 고를 수 있어요. 바꿔도 이미 쓴 글은 그대로 유지돼요.') }}</p>
      </div>
      <button type="button" class="button-secondary" @click="router.push('/settings/forms')">{{ tr('글양식 설정하기') }}</button>
    </div>

    <!-- 표시 언어(PR-32 1단계). 저장이 끝난 뒤에만 바꾸고, 기록 내용은 바꾸지 않는다 -->
    <div class="section-label" style="margin-top: 22px">{{ tr('표시 언어') }}</div>
    <p class="form-note" style="margin-top: 0">{{ tr('영어를 고르면 메뉴와 화면 본문이 영어로 바뀌어요. 약관 본문, 시연 예시, 내가 쓴 기록, 내보내는 문서는 그대로예요.') }}</p>
    <fieldset class="locale-picker">
      <legend class="sr-only">{{ tr('표시 언어') }}</legend>
      <label v-for="l in LOCALES" :key="l.id" class="locale-option" :class="{ selected: localeState.locale === l.id }" :lang="l.id">
        <input type="radio" name="display-locale" :value="l.id" :checked="localeState.locale === l.id" :disabled="localeState.status === 'saving'" @change="chooseLocale(l.id)" />
        <span><b>{{ l.label }}</b><small>{{ formatDate(LOCALE_SAMPLE_DATE, l.id) }} · {{ formatWon(12000, l.id) }}</small></span>
        <em v-if="localeState.locale === l.id">{{ l.id === 'en' ? 'Selected' : '선택됨' }}</em>
      </label>
    </fieldset>
    <p class="input-field-help" role="status" :data-state="localeState.status === 'failed' ? 'error' : localeState.status === 'saved' ? 'success' : undefined">{{ localeState.status === 'saving' ? tr('저장하는 중이에요.') : tr(localeState.message) }}</p>

    <div class="section-label" style="margin-top: 22px">{{ tr('화면 밀도') }}</div>
    <p class="form-note" style="margin-top: 0">{{ tr('간격과 글자 크기를 바꾸면 앱 전체에 바로 적용돼요.') }}</p>
    <div class="density-picker" role="radiogroup" :aria-label="tr('화면 밀도')" @keydown="radioKeys">
      <button
        v-for="(d, key) in DENSITIES"
        :key="key"
        type="button"
        role="radio"
        :aria-checked="appearance.density === key"
        :tabindex="appearance.density === key ? 0 : -1"
        :class="{ selected: appearance.density === key }"
        @click="appearance.density = key"
      >
        <span class="density-preview" :style="{ '--p': d.scale }"><i></i><i></i><i></i></span>
        <b>{{ tr(d.label) }}</b>
        <small>{{ tr(d.desc) }}</small>
      </button>
    </div>

    <div class="section-label" style="margin-top: 20px">{{ tr('글자 크기') }}</div>
    <div class="filter" role="radiogroup" :aria-label="tr('글자 크기')" @keydown="radioKeys" style="width: fit-content; margin-top: 8px">
      <button v-for="(f, key) in FONT_SIZES" :key="key" type="button" role="radio" :class="{ selected: appearance.fontSize === key }" :aria-checked="appearance.fontSize === key" :tabindex="appearance.fontSize === key ? 0 : -1" @click="appearance.fontSize = key">
        {{ tr(f.label) }}
      </button>
    </div>

    <label class="task" style="border: 0; margin-top: 14px; display: inline-flex;">
      <input type="checkbox" v-model="appearance.reduceMotion" />
      <span style="flex: 1"><b>{{ tr('동작 줄이기') }}</b><small>{{ tr('전환 효과와 애니메이션을 최소화해요') }}</small></span>
    </label>

    <!-- 점수 숨기기(PR-19 UF-136). 이 브라우저에만 저장한다. 랭킹 참여는 계정 설정이라 랭킹 화면에서 바꾼다 -->
    <label class="task weekday-mode-toggle">
      <input type="checkbox" v-model="appearance.hideScores" aria-describedby="hide-scores-help" />
      <span><b>{{ tr('점수 숨기기') }}</b><small id="hide-scores-help">{{ tr('홈·통계의 갓생 점수를 보이지 않게 해요. 기록과 계산은 그대로이고, 이 브라우저에만 저장돼요. 랭킹에서 빠지려면 랭킹 화면의 \'랭킹에 나를 보이기\'를 끄세요.') }}</small></span>
    </label>

    <DayBoundarySettings />

    <div class="section-label" style="margin-top: 22px">{{ tr('기본값') }}</div>
    <p class="sample-label">{{ tr('시작 화면·날짜 형식·한 주의 시작은 아직 저장되지 않는 예시예요.') }}</p>
    <label>{{ tr('시작 화면') }}<select v-model="startScreen"><option value="홈 대시보드">{{ tr('홈 대시보드') }}</option><option value="플래너">{{ tr('플래너') }}</option><option value="할 일">{{ tr('할 일') }}</option><option value="통계 보드">{{ tr('통계 보드') }}</option></select></label>
    <label>{{ tr('날짜/시간 포맷') }}<select v-model="dateFormat"><option value="2026.08.24 (월) · 24시간제">{{ tr('2026.08.24 (월) · 24시간제') }}</option><option value="2026-08-24 · 12시간제">{{ tr('2026-08-24 · 12시간제') }}</option><option value="8월 24일 토요일 · 24시간제">{{ tr('8월 24일 토요일 · 24시간제') }}</option></select></label>
    <label>{{ tr('한 주의 시작') }}<select v-model="weekStart"><option value="월요일">{{ tr('월요일') }}</option><option value="일요일">{{ tr('일요일') }}</option></select></label>

    <button class="primary" @click="save">{{ tr('저장하기') }}</button>
  </section>
</template>

<style scoped>
.locale-picker { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: var(--space-md); margin: 0; padding: 0; border: 0; min-width: 0; }
.locale-option { position: relative; display: block; margin: 0; padding: var(--space-lg); border: 1px solid var(--color-hairline); border-radius: var(--radius-md); background: var(--color-card); cursor: pointer; font-weight: 400; }
.locale-option.selected { border-color: var(--color-accent); background: var(--color-accent-soft); box-shadow: inset 0 0 0 1px var(--color-accent); }
.locale-option:focus-within { outline: 2px solid var(--color-accent); outline-offset: 2px; }
.locale-option input { position: absolute; opacity: 0; pointer-events: none; }
.locale-option span { display: grid; gap: var(--space-xs); padding-right: var(--space-xxl); }
.locale-option small { color: var(--color-body); font-size: var(--type-body-sm-size); }
.locale-option em { position: absolute; top: var(--space-lg); right: var(--space-lg); color: var(--color-accent); font-size: var(--type-caption-size); font-style: normal; font-weight: 600; }
.start-actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-sm) var(--space-md); margin-top: var(--space-lg); }
.weekday-mode-toggle { display: inline-flex; margin-top: var(--space-lg); border: 0; }
.weekday-mode-toggle span { flex: 1; }
</style>
