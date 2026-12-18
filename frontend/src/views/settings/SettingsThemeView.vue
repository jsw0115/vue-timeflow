<!-- 환경설정 > 화면 테마. 라이트·다크·고대비와 시스템 따르기를 고르면 미리보기에만 먼저 반영하고, 적용하기에서 계정(로그인)·이 브라우저에 저장한다(DESIGN.md 2장 Theme modes). -->
<script setup>
import { tr } from '../../store/locale'
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { themeState } from '../../store/theme'
import { appearance, DENSITIES, FONT_SIZES } from '../../store/appearance'
import { contrast, isHex } from '../../utils/colorTheme.mjs'
import { session } from '../../features/auth/session.js'
import { apiRequest } from '../../features/auth/apiRequest.js'
import { createThemeAccount, sameTheme, themeErrorText, THEME_DEFAULT } from '../../features/settings/themeAccount.mjs'

const account = createThemeAccount({ request: apiRequest })
const MODES = [
  { id: 'light', label: '라이트', desc: '밝은 바탕의 기본 화면' },
  { id: 'dark', label: '다크', desc: '어두운 곳에서 눈부심을 줄여요' },
  { id: 'contrast', label: '고대비', desc: '글자와 경계를 가장 또렷하게' },
]
const stickerPacks = [
  { id: 'basic', label: '기본', items: ['🙂', '✅', '⭐'] },
  { id: 'animal', label: '동물', items: ['🐻', '🐰', '🐤'] },
  { id: 'plant', label: '식물', items: ['🌱', '🌿', '🍀'] },
]
const snapshot = () => ({ theme: themeState.theme, followSystem: themeState.followSystem })

/** 적용 전 고른 값. 미리보기에만 쓰고 앱 전체(themeState)는 적용하기에서 바꾼다. */
const draft = reactive(snapshot())
const status = ref('idle') // idle · saving · saved · error
const message = ref('')
const dirty = computed(() => !sameTheme(draft, themeState))
// 다른 곳(로그인 직후 계정 테마 불러오기 등)에서 적용 테마가 바뀌면 고치지 않은 미리보기도 따라간다
watch(() => snapshot(), (now, before) => { if (sameTheme(draft, before)) Object.assign(draft, now) })

const systemDark = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-color-scheme: dark)')?.matches
/** 미리보기에 실제로 보일 모드. 시스템 따르기를 켜면 기기 설정에 따라 다크 또는 라이트다. */
const previewTheme = computed(() => (draft.followSystem ? (systemDark() ? 'dark' : 'light') : draft.theme))
const modeLabel = id => tr(MODES.find(mode => mode.id === id)?.label ?? '라이트')
const appliedLabel = computed(() => (themeState.followSystem ? tr('시스템 설정 따름') : modeLabel(themeState.theme)))

/** 미리보기 요소에 실제로 적용된 토큰 값으로 대비를 잰다. 값은 tokens.css의 모드 블록에서 온다. */
const previewEl = ref(null)
const checks = ref([])
function measure() {
  if (!previewEl.value || typeof getComputedStyle === 'undefined') return
  const style = getComputedStyle(previewEl.value)
  const value = name => style.getPropertyValue(name).trim()
  const row = (label, a, b, min) => {
    if (!isHex(a) || !isHex(b)) return null
    const ratio = contrast(a, b)
    return { label: tr(label), value: ratio.toFixed(2), pass: ratio >= min, min }
  }
  checks.value = [
    row('본문 글자 / 바탕', value('--c-ink'), value('--c-canvas'), 4.5),
    row('보조 글자 / 표면', value('--c-muted'), value('--c-surface'), 4.5),
    row('기록 색 / 표면', value('--c-signal'), value('--c-surface'), 4.5),
  ].filter(Boolean)
}
onMounted(measure)
watch(previewTheme, measure, { flush: 'post' })

function cancel() {
  Object.assign(draft, snapshot())
  status.value = 'idle'; message.value = ''
}
function restoreDefault() {
  Object.assign(draft, THEME_DEFAULT)
  status.value = 'idle'; message.value = '기본 테마(라이트)로 돌아갑니다. 적용하기를 눌러야 저장돼요.'
}
/** 로그인 상태면 계정 저장이 성공한 뒤에만 앱에 적용하고 완료를 알린다. 실패하면 기존 설정을 그대로 둔다. */
async function apply() {
  if (status.value === 'saving' || !dirty.value) return
  const next = { ...draft }
  status.value = 'saving'; message.value = '테마를 적용하는 중이에요.'
  try {
    if (session.userId) await account.save(next)
    Object.assign(themeState, next)
    status.value = 'saved'
    message.value = session.userId ? '화면 테마를 적용했어요. 계정에 저장돼 다른 기기에서도 같은 테마를 써요.' : '화면 테마를 이 브라우저에 적용했어요. 로그인하면 계정에 저장할 수 있어요.'
  } catch (error) {
    status.value = 'error'; message.value = themeErrorText(error)
  }
}
</script>

<template>
  <section class="card setting-content theme-settings">
    <div class="setting-head">
      <div>
        <h2>{{ tr('화면 테마') }}</h2>
        <p>{{ tr('라이트·다크·고대비 중에서 고르거나 기기 설정을 따르게 할 수 있어요.') }}</p>
      </div>
      <span class="tag applied">{{ tr('지금 적용 중 · {name}', { name: appliedLabel }) }}</span>
    </div>

    <div class="theme-layout">
      <div class="theme-controls">
        <fieldset class="option-group">
          <legend>{{ tr('화면 모드') }}</legend>
          <div class="surface-options">
            <label v-for="mode in MODES" :key="mode.id" class="option-card" :class="{ selected: draft.theme === mode.id }">
              <input v-model="draft.theme" class="option-input" type="radio" name="surface" :value="mode.id" :aria-describedby="`surface-desc-${mode.id}`" />
              <!-- 견본은 그 모드의 토큰 블록을 그대로 받는다(data-theme) -->
              <span class="surface-swatch" :data-theme="mode.id" aria-hidden="true">
                <i class="swatch-card"><em></em><em></em></i>
                <i class="swatch-button"></i>
              </span>
              <span class="option-text"><b>{{ tr(mode.label) }}<svg v-if="draft.theme === mode.id" class="option-check" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg></b><small :id="`surface-desc-${mode.id}`">{{ tr(mode.desc) }}</small></span>
            </label>
          </div>
        </fieldset>
        <!-- 행 전체가 스위치다: 누름 영역이 --hit-min 이상이고, 스위치 그림은 꾸밈이다 -->
        <button type="button" role="switch" class="follow-system" :aria-checked="draft.followSystem" aria-labelledby="follow-system-label" aria-describedby="follow-system-help" @click="draft.followSystem = !draft.followSystem">
          <span class="follow-text"><b id="follow-system-label">{{ tr('시스템 설정 따르기') }}</b><small id="follow-system-help">{{ tr('켜면 기기가 다크 모드일 때 다크, 아니면 라이트를 써요.') }}</small></span>
          <span class="toggle" :class="{ on: draft.followSystem }" aria-hidden="true"><em></em></span>
        </button>
      </div>

      <div class="live-col">
        <p class="preview-state" role="status">{{ dirty ? tr('아직 저장되지 않은 테마를 미리 보고 있어요.') : tr('지금 적용 중인 테마예요.') }}</p>
        <!-- 실제 앱 요소로 만든 미리보기. 눌리지 않도록 inert로 둔다. -->
        <div ref="previewEl" class="live-preview" :data-theme="previewTheme" inert>
          <div class="pv-shell">
            <div class="pv-side">
              <span class="pv-brand"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4.5v15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" /><path d="M9 8h10" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-dasharray="2.2 2.2" /><path d="M9 16h6.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" /><circle cx="18" cy="16" r="2" fill="currentColor" /></svg>Timebar</span>
              <span class="pv-nav active">{{ tr('오늘') }}</span><span class="pv-nav">{{ tr('일간 플래너') }}</span><span class="pv-nav">{{ tr('할 일') }}</span>
            </div>
            <div class="pv-main">
              <div class="pv-head"><div><small>{{ tr('메인') }}</small><b>{{ tr('오늘') }}</b></div><span class="pv-primary">{{ tr('새 글 작성') }}</span></div>
              <div class="pv-card">
                <div class="pv-card-head"><b>{{ tr('오늘의 흐름') }}</b><span class="pv-tag">{{ tr('진행 중') }}</span></div>
                <p>{{ tr('계획과 실제 기록을 같은 시간축에서 비교해요.') }}</p>
                <div class="pv-block pv-plan">{{ tr('계획 · 디자인 리뷰') }} <span class="figure">10:00</span></div>
                <div class="pv-block pv-actual">{{ tr('실제 기록 · 디자인 리뷰') }} <span class="figure">{{ tr('48분') }}</span></div>
                <span class="pv-record">{{ tr('기록 시작') }}</span>
                <div class="pv-progress"><em></em></div>
                <div class="pv-row"><span class="pv-input">{{ tr('메모를 적어 주세요') }}</span><span class="pv-secondary">{{ tr('취소') }}</span></div>
                <div class="pv-row"><span class="pv-seg"><i class="on">{{ tr('오늘') }}</i><i>{{ tr('이번 주') }}</i></span><span class="pv-link">{{ tr('자세히 보기') }}</span><span class="pv-status">{{ tr('저장 실패 · 다시 시도') }}</span></div>
              </div>
            </div>
          </div>
        </div>
        <ul class="contrast-list" :aria-label="tr('미리보기 테마의 대비')">
          <li v-for="item in checks" :key="item.label"><span>{{ item.label }}</span><b class="figure">{{ item.value }}:1</b><em :class="{ fail: !item.pass }">{{ item.pass ? tr('통과 (기준 {min}:1)', { min: item.min }) : tr('기준 {min}:1 미달', { min: item.min }) }}</em></li>
        </ul>
      </div>
    </div>

    <div class="theme-actions">
      <button type="button" class="button-text" :disabled="status === 'saving'" @click="restoreDefault">{{ tr('기본값으로 복원') }}</button>
      <p v-if="message" class="theme-message" :class="status" :role="status === 'error' ? 'alert' : 'status'">{{ tr(message) }}</p>
      <span class="theme-action-buttons">
        <button type="button" class="button-secondary" :disabled="!dirty || status === 'saving'" @click="cancel">{{ tr('취소') }}</button>
        <button type="button" class="primary" :disabled="!dirty" :aria-busy="status === 'saving' ? 'true' : undefined" @click="apply">{{ status === 'saving' ? tr('적용하는 중') : tr('적용하기') }}</button>
      </span>
    </div>
    <p class="storage-note">{{ session.userId ? tr('적용하면 계정 환경설정에 저장돼요. 이 브라우저에도 함께 저장해 다음 실행 때 바로 보여요.') : tr('로그아웃 상태라 이 브라우저에만 저장돼요. 로그인하면 계정에 저장할 수 있어요.') }}</p>

    <div class="section-label theme-extra">{{ tr('화면 밀도 · 글자 크기') }}</div>
    <p class="form-note">
      <!-- 영어 어순이 달라 한 문장으로 옮긴다(PR-32 12단계) -->
      {{ tr('지금 {density} · {size}로 설정돼 있어요. 자세한 조절은 환경 설정에서 할 수 있어요.', { density: tr(DENSITIES[appearance.density].label), size: tr(FONT_SIZES[appearance.fontSize].label) }) }}
    </p>

    <div class="section-label theme-extra">{{ tr('다이어리 스티커 팩') }}</div>
    <div class="sticker-packs">
      <div v-for="p in stickerPacks" :key="p.id" class="sticker-pack">
        <b>{{ tr(p.label) }}</b>
        <span>{{ p.items.join(' ') }}</span>
      </div>
    </div>
  </section>
</template>

<style scoped>
.theme-settings .setting-head { align-items: flex-start; }
.applied { white-space: normal; text-align: right; }
.theme-layout { display: grid; grid-template-columns: minmax(0, 360px) minmax(0, 1fr); gap: var(--space-block); margin-top: var(--space-xxl); align-items: start; }
.option-group { margin: 0 0 var(--space-xxl); padding: 0; border: 0; min-width: 0; }
.option-group legend { padding: 0; margin-bottom: var(--space-lg); font-size: var(--type-body-sm-size); font-weight: 600; color: var(--color-foreground); }
.surface-options { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--space-md); }
.option-card {
  position: relative; display: flex; flex-direction: column; gap: var(--space-md); min-width: 0; padding: var(--space-lg);
  border: 1px solid var(--color-hairline); border-radius: var(--radius-lg); background: var(--color-card); cursor: pointer;
  transition: border-color var(--motion-fast), background-color var(--motion-fast);
}
.option-card:hover { border-color: var(--color-control-border); }
/* 선택: 잉크 경계 + surface-sunken 바탕 + 체크(DESIGN.md 2장 Color roles). 옛 accent 이름은 잉크를 가리킨다 */
.option-card.selected { border-color: var(--color-accent); background: var(--color-accent-soft); box-shadow: inset 0 0 0 1px var(--color-accent); }
.option-card:has(.option-input:focus-visible) { outline: var(--focus-ring-width) solid var(--color-accent); outline-offset: var(--focus-ring-offset); }
.option-input { position: absolute; opacity: 0; width: 1px; height: 1px; margin: 0; pointer-events: none; }
.option-text { display: grid; gap: 2px; min-width: 0; }
.option-text b { font-size: var(--type-body-sm-size); font-weight: 600; }
.option-text small { color: var(--color-muted); font-size: var(--type-caption-size); }
.option-check { width: 16px; height: 16px; margin-left: var(--space-xs); vertical-align: -2px; color: var(--color-accent); }
.surface-swatch { position: relative; display: block; height: 56px; border: 1px solid var(--c-line-strong); border-radius: var(--radius-sm); overflow: hidden; background: var(--c-canvas); }
.swatch-card { position: absolute; left: var(--space-md); top: var(--space-md); right: 36%; bottom: var(--space-md); display: grid; align-content: center; gap: var(--space-xs); padding: 0 var(--space-sm); border: 1px solid var(--c-line); border-radius: var(--radius-xs); background: var(--c-surface); }
.swatch-card em { display: block; height: 4px; border-radius: var(--radius-xs); background: var(--c-ink); }
.swatch-card em + em { width: 60%; background: var(--c-muted); }
.swatch-button { position: absolute; right: var(--space-md); bottom: var(--space-md); width: 22%; height: 12px; border-radius: var(--radius-xs); background: var(--c-signal); }
.follow-system { display: flex; align-items: center; justify-content: space-between; gap: var(--space-lg); width: 100%; min-height: var(--hit-min); margin-bottom: var(--space-xxl); padding: var(--space-lg); border: 1px solid var(--color-hairline); border-radius: var(--radius-lg); background: var(--color-card); color: var(--color-foreground); font: inherit; text-align: left; cursor: pointer; }
.follow-system:hover { border-color: var(--color-control-border); }
.follow-text { display: grid; gap: 2px; min-width: 0; }
.follow-text b { font-size: var(--type-body-sm-size); font-weight: 600; }
.follow-text small { color: var(--color-muted); font-size: var(--type-caption-size); }

.live-col { position: sticky; top: 0; display: grid; gap: var(--space-lg); min-width: 0; }
.preview-state { margin: 0; font-size: var(--type-body-sm-size); font-weight: 600; color: var(--color-foreground); }
.live-preview { border: 1px solid var(--color-hairline); border-radius: var(--radius-xl); overflow: hidden; background: var(--color-canvas); color: var(--color-foreground); font-size: var(--type-body-sm-size); }
.pv-shell { display: grid; grid-template-columns: 112px minmax(0, 1fr); min-height: 300px; }
.pv-side { display: grid; align-content: start; gap: var(--space-xs); padding: var(--space-lg) var(--space-sm); background: var(--color-surface); border-right: 1px solid var(--color-hairline); }
.pv-brand { display: flex; align-items: center; gap: var(--space-xs); margin-bottom: var(--space-md); font-weight: 600; font-size: var(--type-caption-size); }
.pv-brand svg { width: 18px; height: 18px; color: var(--color-accent); }
.pv-nav { padding: var(--space-sm) var(--space-md); border-radius: var(--radius-sm); color: var(--color-body); font-size: var(--type-caption-size); }
.pv-nav.active { background: var(--color-accent-soft); color: var(--color-foreground); font-weight: 600; box-shadow: inset 2px 0 0 var(--color-accent); }
.pv-main { display: grid; align-content: start; gap: var(--space-lg); padding: var(--space-lg); min-width: 0; }
.pv-head { display: flex; justify-content: space-between; align-items: flex-end; gap: var(--space-md); }
.pv-head small { display: block; color: var(--color-muted); font-size: var(--type-caption-size); }
.pv-head b { font-size: var(--type-title-md-size); }
.pv-primary { padding: var(--space-sm) var(--space-lg); border-radius: var(--radius-md); background: var(--color-accent); color: var(--color-on-accent); font-weight: 600; font-size: var(--type-caption-size); white-space: nowrap; }
.pv-card { display: grid; gap: var(--space-md); padding: var(--space-lg); border: 1px solid var(--color-hairline); border-radius: var(--radius-lg); background: var(--color-card); }
.pv-card p { margin: 0; color: var(--color-body); font-size: var(--type-caption-size); }
.pv-card-head { display: flex; justify-content: space-between; align-items: center; gap: var(--space-sm); }
.pv-tag { padding: 2px var(--space-sm); border-radius: var(--radius-xs); background: var(--color-surface); font-size: var(--type-caption-size); }
.pv-block { padding: var(--space-xs) var(--space-md); border-radius: var(--radius-sm); background: var(--color-card); font-size: var(--type-caption-size); }
.pv-block.pv-plan { border: 1.5px dashed var(--c-plan); color: var(--c-ink); }
.pv-block.pv-actual { background: var(--c-ink); color: var(--c-on-ink); }
.pv-record { justify-self: start; padding: var(--space-sm) var(--space-lg); border-radius: var(--radius-md); background: var(--c-signal); color: var(--c-on-signal); font-weight: 600; font-size: var(--type-caption-size); }
.pv-progress { height: 6px; border-radius: var(--radius-full); background: var(--color-hairline); overflow: hidden; }
.pv-progress em { display: block; width: 62%; height: 100%; background: var(--color-data); }
.pv-row { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-sm); }
.pv-input { flex: 1; min-width: 120px; padding: var(--space-sm) var(--space-md); border: 1px solid var(--color-control-border); border-radius: var(--radius-md); background: var(--color-card); color: var(--color-muted); font-size: var(--type-caption-size); }
.pv-secondary { padding: var(--space-sm) var(--space-lg); border: 1px solid var(--color-control-border); border-radius: var(--radius-md); background: var(--color-card); font-size: var(--type-caption-size); font-weight: 600; }
.pv-seg { display: inline-flex; gap: 2px; padding: 2px; border-radius: var(--radius-md); background: var(--color-surface); }
.pv-seg i { padding: 2px var(--space-md); border: 1px solid transparent; border-radius: var(--radius-sm); font-style: normal; font-size: var(--type-caption-size); color: var(--color-body); }
.pv-seg i.on { background: var(--color-card); border-color: var(--color-control-border); color: var(--color-foreground); font-weight: 600; }
.pv-link { color: var(--color-accent); font-weight: 600; text-decoration: underline; font-size: var(--type-caption-size); }
.pv-status { color: var(--color-status-danger); font-weight: 600; font-size: var(--type-caption-size); }

.contrast-list { display: grid; gap: var(--space-xs); margin: 0; padding: 0; list-style: none; font-size: var(--type-caption-size); }
.contrast-list li { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; gap: var(--space-md); align-items: baseline; padding: var(--space-xs) 0; border-bottom: 1px solid var(--color-hairline); }
.contrast-list span { color: var(--color-body); }
.contrast-list em { font-style: normal; color: var(--color-status-success); font-weight: 600; }
.contrast-list em.fail { color: var(--color-status-danger); }

.theme-actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-lg); margin-top: var(--space-xxl); padding-top: var(--space-xxl); border-top: 1px solid var(--color-hairline); }
.theme-action-buttons { display: flex; gap: var(--space-md); margin-left: auto; }
.theme-message { margin: 0; font-size: var(--type-body-sm-size); font-weight: 600; color: var(--color-body); }
.theme-message.saved { color: var(--color-status-success); }
.theme-message.error { color: var(--color-status-danger); }
.storage-note { margin: var(--space-sm) 0 0; font-size: var(--type-caption-size); color: var(--color-muted); text-align: right; }
.theme-extra { margin-top: var(--space-block); }

@media (max-width: 1000px) {
  .theme-layout { grid-template-columns: minmax(0, 1fr); }
  .live-col { position: static; }
}
@media (max-width: 600px) {
  .surface-options { grid-template-columns: minmax(0, 1fr); }
  .pv-shell { grid-template-columns: minmax(0, 1fr); }
  .pv-side { display: none; }
  .theme-action-buttons { width: 100%; margin-left: 0; }
  .theme-action-buttons button { flex: 1; }
  .storage-note { text-align: left; }
}
</style>
