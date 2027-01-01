<script setup>
// 인증 앱으로 찍을 QR 코드(DEC-272). 그리지 못하면 숨고, 옆의 키로 등록한다.
import { onMounted, ref, watch } from 'vue'
import { tr } from '../../store/locale'
import { drawQr } from './qr.mjs'

const props = defineProps({ uri: { type: String, required: true } })
const canvas = ref(null)
const failed = ref(false)
function draw() {
  try { drawQr(canvas.value, props.uri); failed.value = false } catch { failed.value = true }
}
onMounted(draw)
watch(() => props.uri, draw)
</script>

<template>
  <div class="two-factor-qr" :hidden="failed">
    <p>{{ tr('인증 앱으로 QR 코드를 찍어 주세요.') }}</p>
    <canvas ref="canvas" role="img" :aria-label="tr('인증 앱에 등록할 QR 코드')"></canvas>
  </div>
</template>

<style scoped>
.two-factor-qr { display: grid; gap: var(--sp-8); min-width: 0; }
.two-factor-qr[hidden] { display: none; }
.two-factor-qr p { margin: 0; }
/* 점 하나를 1px로 그린 그림을 번지지 않게 키운다 */
.two-factor-qr canvas { width: min(100%, calc(var(--sp-48) * 5)); height: auto; image-rendering: pixelated; }
</style>
