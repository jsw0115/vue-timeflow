<!-- 환경설정 > 화면 테마. 라이트·다크·고대비·파스텔과 시스템 따르기를 고르면 미리보기에만 먼저 반영하고, 적용하기에서 계정(로그인)·이 브라우저에 저장한다(DESIGN.md 2장 Theme modes). -->
<script setup>
import { tr } from '../../store/locale'
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate } from 'vue-router'
import { saveTheme, themeState } from '../../store/theme'
import { appearance, DENSITIES, FONT_SIZES } from '../../store/appearance'
import { contrast, isHex } from '../../utils/colorTheme.mjs'
import { ownSignOut, session } from '../../features/auth/session.js'
import { sameTheme, themeErrorText, THEME_DEFAULT } from '../../features/settings/themeAccount.mjs'
import TbButton from '../../design-system/components/TbButton.vue'
import { tbConfirm } from '../../design-system/components/tbConfirm.js'

const MODES = [
  { id: 'light', label: '라이트', desc: '밝은 바탕의 기본 화면' },
  { id: 'dark', label: '다크', desc: '어두운 곳에서 눈부심을 줄여요' },
  { id: 'contrast', label: '고대비', desc: '글자와 경계를 가장 또렷하게' },
  { id: 'pastel', label: '파스텔', desc: '연한 라벤더 바탕의 부드러운 밝은 화면' },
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

// 저장하지 않은 값이 있으면 떠나거나 새로 고치기 전에 묻는다. 이 창에서 로그아웃해 떠날 때만 묻지 않는다(ownSignOut은 계정이 바뀌는 순간에만 켜져 있다)
let signedOut = false
watch(() => session.userId, () => { signedOut = ownSignOut.active }, { flush: 'sync' })
const unsaved = () => dirty.value && !signedOut
const mayLeave = async () => !unsaved() || await tbConfirm({ tone: 'destructive', title: tr('작성 중인 내용을 버릴까요?'), description: tr('지금까지 입력한 내용은 저장되지 않아요.'), confirmLabel: tr('버리기') })
onBeforeRouteLeave(mayLeave)
// 설정 구역을 옮기면 leave가 아니라 update다. /settings는 프로필을 그려 그 둘은 같은 화면이다(SettingsView)
onBeforeRouteUpdate((to, from) => (to.params.section || 'profile') === (from.params.section || 'profile') || mayLeave())
function guardUnload(event) {
  if (!unsaved()) return
  event.preventDefault()
  event.returnValue = true
}
onMounted(() => globalThis.window?.addEventListener('beforeunload', guardUnload))
onBeforeUnmount(() => globalThis.window?.removeEventListener('beforeunload', guardUnload))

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
    if (!(await saveTheme(next))) return cancel() // 저장하는 사이 계정이 바뀌었다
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
        <p>{{ tr('라이트·다크·고대비·파스텔 중에서 고르거나 기기 설정을 따르게 할 수 있어요.') }}</p>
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
              <span class="option-text"><b>{{ tr(mode.label) }}<svg v-if="draft.theme === mode.id" class="option-check" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg></b><small :id="`surface-desc-${mode.id}`">{{ tr(mode.desc) }}</small><small v-if="draft.theme === mode.id" class="option-selected">{{ tr('선택됨') }}</small></span>
            </label>
          </div>
        </fieldset>
        <!-- 행 전체가 스위치다: 누름 영역이 --hit-min 이상이고, 스위치 그림은 꾸밈이다 -->
        <button type="button" role="switch" class="follow-system" :aria-checked="draft.followSystem" aria-labelledby="follow-system-label" :aria-describedby="draft.followSystem ? 'follow-system-help follow-system-note' : 'follow-system-help'" @click="draft.followSystem = !draft.followSystem">
          <span class="follow-text"><b id="follow-system-label">{{ tr('시스템 설정 따르기') }}</b><small id="follow-system-help">{{ tr('켜면 기기가 다크 모드일 때 다크, 아니면 라이트를 써요.') }}</small><!-- 켜 둔 동안은 고른 모드(고대비·파스텔 포함)가 쓰이지 않는다. 카드는 그대로 고를 수 있어 이유를 같은 자리에서 알린다 --><small v-if="draft.followSystem" id="follow-system-note">{{ tr('시스템 설정 따르기를 끄면 고른 모드가 적용돼요.') }}</small></span>
          <span class="toggle" :class="{ on: draft.followSystem }" aria-hidden="true"><em></em></span>
        </button>
      </div>

      <div class="live-col">
        <p class="preview-state" role="status">{{ dirty ? tr('아직 저장되지 않은 테마를 미리 보고 있어요.') : tr('지금 적용 중인 테마예요.') }}</p>
        <!-- 실제 앱 요소로 만든 미리보기(포커스 요소 없음). inert를 모르는 iOS 14(D13)에서도 화면 읽기가 실제 화면 글자로 읽지 않게 aria-hidden을 함께 둔다 -->
        <div ref="previewEl" class="live-preview" :data-theme="previewTheme" inert aria-hidden="true">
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
      <TbButton variant="ghost" :disabled="status === 'saving'" @click="restoreDefault">{{ tr('기본값으로 복원') }}</TbButton>
      <p v-if="message" class="theme-message" :class="status" :role="status === 'error' ? 'alert' : 'status'">{{ tr(message) }}</p>
      <span class="theme-action-buttons">
        <TbButton variant="secondary" :disabled="!dirty || status === 'saving'" @click="cancel">{{ tr('취소') }}</TbButton>
        <!-- 저장 중에는 이름(적용하기)을 둔 채 돌림표를 보이고, 진행 문구는 옆 theme-message가 알린다 -->
        <TbButton variant="primary" :disabled="!dirty" :loading="status === 'saving'" @click="apply">{{ tr('적용하기') }}</TbButton>
      </span>
    </div>
    <p class="storage-note">{{ session.userId ? tr('적용하면 계정 환경설정에 저장돼요. 로그아웃하면 로그인하기 전에 쓰던 테마로 돌아가요.') : tr('로그아웃 상태라 이 브라우저에만 저장돼요. 로그인하면 계정에 저장할 수 있어요.') }}</p>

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
/* 새 토큰만 쓴다(DESIGN_SYSTEM 15절). 고르는 영역·미리보기는 한 열로 쌓고(설정 오른쪽 열이 좁다), 모드 카드는 600 이상에서 세 칸이다 */
.theme-settings .setting-head { align-items: flex-start; }
.applied { white-space: normal; text-align: right; }
.theme-layout { display: grid; gap: var(--sp-24); margin-top: var(--sp-24); align-items: start; }
.option-group { margin: 0 0 var(--sp-16); padding: 0; border: 0; min-width: 0; }
.option-group legend { padding: 0; margin-bottom: var(--sp-12); font-size: var(--t-label-size); font-weight: var(--t-body-strong-weight); color: var(--c-ink); }
.surface-options { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--sp-8); }
.option-card {
  position: relative; display: flex; flex-direction: column; gap: var(--sp-8); min-width: 0; padding: var(--sp-12);
  border: 1px solid var(--c-line); border-radius: var(--r-10); background: var(--c-surface); cursor: pointer;
  transition: border-color var(--dur-micro) var(--ease-standard), background-color var(--dur-micro) var(--ease-standard);
}
@media (hover: hover) and (pointer: fine) { .option-card:hover { border-color: var(--c-line-strong); } }
/* 선택: 2px 잉크 테두리 + sunken 바탕 + 체크 + 보이는 "선택됨"(색만으로 알리지 않는다, COMPONENT_SPECIFICATION 5-3) */
.option-card.selected { border-color: var(--c-ink); background: var(--c-surface-sunken); box-shadow: inset 0 0 0 1px var(--c-ink); }
/* iOS 14에는 :has가 없어 focus-within을 쓰고, 마우스로 고를 때는 링을 끈다(PLATFORM 4-6) */
.option-card:focus-within { outline: 2px solid var(--c-ink); outline-offset: 2px; }
[data-pointer="mouse"] .option-card:focus-within { outline: none; }
[data-theme="contrast"] .option-card:focus-within { outline-width: calc(var(--sp-2) + 1px); }
.option-input { position: absolute; opacity: 0; width: 1px; height: 1px; margin: 0; pointer-events: none; }
.option-text { display: grid; gap: var(--sp-2); min-width: 0; }
.option-text b { font-size: var(--t-label-size); font-weight: var(--t-body-strong-weight); }
.option-text small { color: var(--c-muted); font-size: var(--t-caption-size); }
.option-text .option-selected { color: var(--c-ink); font-weight: var(--t-body-strong-weight); }
.option-check { width: var(--sp-16); height: var(--sp-16); margin-left: var(--sp-4); vertical-align: middle; color: var(--c-ink); }
.surface-swatch { position: relative; display: block; height: var(--sp-48); border: 1px solid var(--c-line-strong); border-radius: var(--r-6); overflow: hidden; background: var(--c-canvas); }
.swatch-card { position: absolute; left: var(--sp-8); top: var(--sp-8); right: 36%; bottom: var(--sp-8); display: grid; align-content: center; gap: var(--sp-4); padding: 0 var(--sp-8); border: 1px solid var(--c-line); border-radius: var(--r-4); background: var(--c-surface); }
.swatch-card em { display: block; height: var(--sp-4); border-radius: var(--r-4); background: var(--c-ink); }
.swatch-card em + em { width: 60%; background: var(--c-muted); }
/* 견본의 작은 막대는 기록 버튼 견본이라 신호색이다(신호색은 '기록'에만) */
.swatch-button { position: absolute; right: var(--sp-8); bottom: var(--sp-8); width: 22%; height: var(--sp-12); border-radius: var(--r-4); background: var(--c-signal); }
.follow-system { display: flex; align-items: center; justify-content: space-between; gap: var(--sp-12); width: 100%; min-height: var(--hit-min); margin-bottom: var(--sp-24); padding: var(--sp-12); border: 1px solid var(--c-line); border-radius: var(--r-10); background: var(--c-surface); color: var(--c-ink); font: inherit; text-align: left; cursor: pointer; }
@media (hover: hover) and (pointer: fine) { .follow-system:hover { border-color: var(--c-line-strong); } }
.follow-text { display: grid; gap: var(--sp-2); min-width: 0; }
.follow-text b { font-size: var(--t-label-size); font-weight: var(--t-body-strong-weight); }
.follow-text small { color: var(--c-muted); font-size: var(--t-caption-size); }

.live-col { display: grid; gap: var(--sp-12); min-width: 0; }
.preview-state { margin: 0; font-size: var(--t-label-size); font-weight: var(--t-body-strong-weight); color: var(--c-ink); }
.live-preview { border: 1px solid var(--c-line); border-radius: var(--r-16); overflow: hidden; background: var(--c-canvas); color: var(--c-ink); font-size: var(--t-label-size); }
.pv-shell { display: grid; grid-template-columns: minmax(0, 1fr); }
.pv-side { display: none; align-content: start; gap: var(--sp-4); padding: var(--sp-12) var(--sp-8); background: var(--c-surface-sunken); border-right: 1px solid var(--c-line); }
.pv-brand { display: flex; align-items: center; gap: var(--sp-4); margin-bottom: var(--sp-8); font-weight: var(--t-body-strong-weight); font-size: var(--t-caption-size); }
.pv-brand svg { width: var(--sp-16); height: var(--sp-16); color: var(--c-ink); }
.pv-nav { padding: var(--sp-8); border-radius: var(--r-6); color: var(--c-ink-2); font-size: var(--t-caption-size); }
.pv-nav.active { background: var(--c-surface); color: var(--c-ink); font-weight: var(--t-body-strong-weight); box-shadow: inset 2px 0 0 var(--c-ink); }
.pv-main { display: grid; align-content: start; gap: var(--sp-12); padding: var(--sp-12); min-width: 0; }
.pv-head { display: flex; justify-content: space-between; align-items: flex-end; gap: var(--sp-8); }
.pv-head small { display: block; color: var(--c-muted); font-size: var(--t-caption-size); }
.pv-head b { font-size: var(--t-title-3-size); }
.pv-primary { padding: var(--sp-8) var(--sp-12); border-radius: var(--r-6); background: var(--c-ink); color: var(--c-on-ink); font-weight: var(--t-body-strong-weight); font-size: var(--t-caption-size); white-space: nowrap; }
.pv-card { display: grid; gap: var(--sp-8); padding: var(--sp-12); border: 1px solid var(--c-line); border-radius: var(--r-10); background: var(--c-surface); }
.pv-card p { margin: 0; color: var(--c-ink-2); font-size: var(--t-caption-size); }
.pv-card-head { display: flex; justify-content: space-between; align-items: center; gap: var(--sp-8); }
.pv-tag { padding: var(--sp-2) var(--sp-8); border-radius: var(--r-4); background: var(--c-surface-sunken); font-size: var(--t-caption-size); }
.pv-block { padding: var(--sp-4) var(--sp-8); border-radius: var(--r-6); background: var(--c-surface); font-size: var(--t-caption-size); }
/* 계획은 점선 윤곽, 실제는 잉크 채움 + 글자 라벨(색만으로 구분하지 않는다) */
.pv-block.pv-plan { border: 2px dashed var(--c-plan); color: var(--c-ink); }
.pv-block.pv-actual { background: var(--c-ink); color: var(--c-on-ink); }
.pv-record { justify-self: start; padding: var(--sp-8) var(--sp-12); border-radius: var(--r-6); background: var(--c-signal); color: var(--c-on-signal); font-weight: var(--t-body-strong-weight); font-size: var(--t-caption-size); }
.pv-progress { height: var(--sp-4); border-radius: var(--r-full); background: var(--c-line); overflow: hidden; }
.pv-progress em { display: block; width: 62%; height: 100%; background: var(--c-ink); }
.pv-row { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-8); }
.pv-input { flex: 1 1 auto; min-width: 0; padding: var(--sp-8); border: 1px solid var(--c-line-strong); border-radius: var(--r-6); background: var(--c-surface); color: var(--c-muted); font-size: var(--t-caption-size); }
.pv-secondary { padding: var(--sp-8) var(--sp-12); border: 1px solid var(--c-line-strong); border-radius: var(--r-6); background: var(--c-surface); font-size: var(--t-caption-size); font-weight: var(--t-body-strong-weight); }
.pv-seg { display: inline-flex; gap: var(--sp-2); padding: var(--sp-2); border-radius: var(--r-6); background: var(--c-surface-sunken); }
.pv-seg i { padding: var(--sp-2) var(--sp-8); border: 1px solid transparent; border-radius: var(--r-6); font-style: normal; font-size: var(--t-caption-size); color: var(--c-ink-2); }
.pv-seg i.on { background: var(--c-surface); border-color: var(--c-line-strong); color: var(--c-ink); font-weight: var(--t-body-strong-weight); }
.pv-link { color: var(--c-ink); font-weight: var(--t-body-strong-weight); text-decoration: underline; font-size: var(--t-caption-size); }
.pv-status { color: var(--c-danger); font-weight: var(--t-body-strong-weight); font-size: var(--t-caption-size); }

.contrast-list { display: grid; gap: var(--sp-4); margin: 0; padding: 0; list-style: none; font-size: var(--t-caption-size); }
.contrast-list li { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; gap: var(--sp-8); align-items: baseline; padding: var(--sp-4) 0; border-bottom: 1px solid var(--c-line); }
.contrast-list span { color: var(--c-ink-2); }
.contrast-list em { font-style: normal; color: var(--c-success); font-weight: var(--t-body-strong-weight); }
.contrast-list em.fail { color: var(--c-danger); }

.theme-actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-12); margin-top: var(--sp-24); padding-top: var(--sp-24); border-top: 1px solid var(--c-line); }
.theme-action-buttons { display: flex; gap: var(--sp-8); width: 100%; }
.theme-action-buttons > .tb-button { flex: 1 1 0; }
.theme-message { margin: 0; font-size: var(--t-label-size); font-weight: var(--t-body-strong-weight); color: var(--c-ink-2); }
.theme-message.saved { color: var(--c-success); }
.theme-message.error { color: var(--c-danger); }
.storage-note { margin: var(--sp-8) 0 0; font-size: var(--t-caption-size); color: var(--c-muted); }
.theme-extra { margin-top: var(--sp-32); }

@media (min-width: 600px) {
  .surface-options { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .pv-shell { grid-template-columns: minmax(0, 1fr) minmax(0, 3fr); }
  .pv-side { display: grid; }
  .theme-action-buttons { width: auto; margin-left: auto; }
  .theme-action-buttons > .tb-button { flex: none; }
  .storage-note { text-align: right; }
}
</style>
