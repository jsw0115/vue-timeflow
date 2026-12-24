<script setup>
import { tr } from '../../store/locale'
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { radioKeys } from '../../utils/radioKeys.mjs'
import { saveBlob, savedText } from '../../features/attachments/saveBlob.mjs'

/**
 * SNS 공유 이미지 — canvas에 실제로 그려서 PNG로 내려받는다.
 * 비율을 바꾸면 미리보기와 저장 결과가 함께 바뀐다.
 */
const SHAPES = [
  { id: 'square', label: '정사각형', w: 1080, h: 1080 },
  { id: 'story', label: '스토리', w: 1080, h: 1920 },
  { id: 'card', label: '카드형', w: 1200, h: 630 },
]
const shape = ref('square')
const active = computed(() => SHAPES.find((s) => s.id === shape.value))

// 이미지에 넣을 예시 문구. 처음 값만 본문 언어로 넣고, 사용자가 고친 글은 그대로 그린다
const title = ref(tr('이번 주 갓생 점수'))
const value = ref(tr('87점'))
const caption = ref(tr('12일 연속 기록 중 · 오전 골든타임 최적화'))
const canvasEl = ref(null)
const notice = ref('')

/** 실제 픽셀로 그린다 — 미리보기는 CSS로 축소만 한다 */
function draw() {
  const cv = canvasEl.value
  if (!cv) return
  const { w, h } = active.value
  cv.width = w
  cv.height = h
  const ctx = cv.getContext('2d')
  if (!ctx) return

  const styles = getComputedStyle(document.documentElement)
  const accent = styles.getPropertyValue('--color-accent').trim() || '#18191A'
  const onAccent = styles.getPropertyValue('--color-on-accent').trim() || '#ffffff'

  ctx.fillStyle = accent
  ctx.fillRect(0, 0, w, h)

  const pad = Math.round(w * 0.09)
  ctx.fillStyle = onAccent
  ctx.globalAlpha = 0.8
  ctx.font = '600 ' + Math.round(w * 0.026) + 'px sans-serif'
  ctx.fillText('TIMEBAR DIARY', pad, pad + w * 0.03)

  ctx.globalAlpha = 1
  ctx.font = '600 ' + Math.round(w * 0.05) + 'px sans-serif'
  ctx.fillText(title.value, pad, h / 2 - w * 0.04)

  ctx.font = '700 ' + Math.round(w * 0.13) + 'px sans-serif'
  ctx.fillText(value.value, pad, h / 2 + w * 0.08)

  ctx.globalAlpha = 0.85
  ctx.font = '400 ' + Math.round(w * 0.028) + 'px sans-serif'
  ctx.fillText(caption.value, pad, h - pad)
  ctx.globalAlpha = 1
}

onMounted(() => nextTick(draw))
watch([shape, title, value, caption], () => nextTick(draw))

const saving = ref(false)
async function download() {
  const cv = canvasEl.value
  if (!cv || saving.value) return
  saving.value = true
  try {
    // toBlob은 나중에 답한다. 웹에서 누른 자리에서 바로 내려받으려고 그 자리에서 바꾼다
    const bytes = Uint8Array.from(atob(cv.toDataURL('image/png').split(',')[1]), (c) => c.charCodeAt(0))
    flash(savedText(await saveBlob(new Blob([bytes], { type: 'image/png' }), 'timebar-' + shape.value + '.png'), tr('이미지를 저장했어요.')))
  } catch (error) {
    flash(error.local ? tr(error.message) : tr('이미지를 만들지 못했어요. 잠시 후 다시 시도해주세요.'))
  } finally { saving.value = false }
}
async function copyImage() {
  try {
    const blob = await new Promise((res) => canvasEl.value.toBlob(res, 'image/png'))
    await navigator.clipboard.write([new window.ClipboardItem({ 'image/png': blob })])
    flash(tr('클립보드에 복사했어요.'))
  } catch {
    flash(tr('이 브라우저에서는 복사를 지원하지 않아요. 저장을 이용해주세요.'))
  }
}
function flash(t) {
  notice.value = t
  setTimeout(() => (notice.value = ''), 3000)
}
</script>

<template>
  <div class="modal-stage">
    <section class="card modal-preview">
      <h3>{{ tr('SNS 공유 이미지 만들기') }}</h3>

      <div class="share-canvas-wrap" :class="shape">
        <canvas ref="canvasEl" class="share-canvas"></canvas>
      </div>

      <div class="filter" role="radiogroup" :aria-label="tr('이미지 모양')" @keydown="radioKeys" style="margin: 14px 0">
        <button v-for="s in SHAPES" :key="s.id" type="button" role="radio" :class="{ selected: shape === s.id }" :aria-checked="shape === s.id" :tabindex="shape === s.id ? 0 : -1" @click="shape = s.id">{{ tr(s.label) }}</button>
      </div>
      <p class="form-note" style="margin-top: 0">{{ active.w }} × {{ active.h }} px</p>

      <label>{{ tr('제목') }}<input v-model="title" /></label>
      <label>{{ tr('강조 숫자') }}<input v-model="value" /></label>
      <label>{{ tr('설명') }}<input v-model="caption" /></label>

      <p v-if="notice" class="badge ok" style="display: inline-block; margin-top: 8px">{{ tr(notice) }}</p>
      <div class="form-row">
        <button class="primary" style="flex: 1" :aria-busy="saving ? 'true' : undefined" @click="download">{{ saving ? tr('저장하는 중') : tr('이미지 저장') }}</button>
        <button class="review" style="margin: 0" @click="copyImage">{{ tr('복사') }}</button>
      </div>
    </section>
  </div>
</template>
