<script setup>
// 기록 중 표시(COMPONENT_SPECIFICATION 10-6, IA 3-5): 녹화 점 + "기록 중" + 제목 + 경과 + 종료. compact는 탭 바 위 막대(bar), 600 이상은 헤더 칩(chip)이다.
import { computed } from 'vue'
import TbButton from './TbButton.vue'
import { tr } from '../../store/locale'

const props = defineProps({
  recording: { type: Object, default: null },
  elapsed: { type: String, default: '' },
  placement: { type: String, default: 'bar', validator: v => v === 'bar' || v === 'chip' },
})
const emit = defineEmits(['stop'])
// 일시정지한 집중 타이머를 "기록 중"이라 하지 않는다
const label = computed(() => (props.recording?.state === 'PAUSED' ? tr('일시정지') : tr('기록 중')))
// 경과 시간은 aria-live가 아니다(매초 읽지 않는다). 종료 알림은 앱 셸의 공용 알림 영역(App.vue)이 맡는다
</script>

<template>
  <section v-if="recording" class="tb-recording" :data-placement="placement" :aria-label="label">
    <span class="tb-recording-dot" aria-hidden="true"></span>
    <span class="tb-recording-state">{{ label }}</span>
    <span class="tb-recording-title">{{ recording.title }}</span>
    <span class="num">{{ elapsed }}</span>
    <TbButton variant="secondary" :size="placement === 'chip' ? 'dense' : 'md'" class="tb-recording-stop" @click="emit('stop')"><span class="tb-recording-square" aria-hidden="true"></span>{{ tr('기록 종료') }}</TbButton>
  </section>
</template>

<style>
/* 신호색 면은 이 표시 하나다(DESIGN 2장 Signal color rules). 색만이 아니라 녹화 점 모양과 "기록 중" 글자로 알린다. 글자는 모든 모드에서 ink다 */
.tb-recording {
  display: flex;
  align-items: center;
  gap: var(--sp-8);
  min-width: 0;
  background: var(--c-signal-tint);
  color: var(--c-ink);
  font-size: var(--t-label-size);
  line-height: var(--t-label-line);
}
/* 막대 높이(탭 바와 같은 56)는 셸 치수라 layout.css가 정한다 */
.tb-recording[data-placement="bar"] {
  padding: var(--sp-4) var(--sp-12);
  border-top: 1px solid var(--c-signal);
}
.tb-recording[data-placement="chip"] {
  flex: 0 1 auto;
  max-width: 100%;
  padding: var(--sp-4) var(--sp-4) var(--sp-4) var(--sp-12);
  border: 1px solid var(--c-signal);
  border-radius: var(--r-10);
}
/* 움직이지 않는 점이다(맥동 없음). 동작 줄이기 설정과 상관없이 같다 */
.tb-recording-dot { flex: none; width: var(--sp-8); height: var(--sp-8); border-radius: var(--r-full); background: var(--c-signal); }
.tb-recording-state { flex: none; font-weight: 600; }
.tb-recording-title { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tb-recording[data-placement="chip"] .tb-recording-title { max-width: calc(var(--sp-64) * 3); }
.tb-recording .num { flex: none; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1; font-weight: 600; }
.tb-recording[data-placement="bar"] .num { font-size: var(--t-title-3-size); line-height: var(--t-title-3-line); }
.tb-recording .tb-recording-stop { flex: none; padding: 0 var(--sp-12); }
/* 정지 모양(사각형)은 글자색을 따른다 */
.tb-recording-square { width: var(--sp-12); height: var(--sp-12); border-radius: var(--r-4); background: currentColor; }
/* 390 미만 영어는 한 줄에 제목 자리가 남지 않고 320은 "Stop recording"이 잘린다. 좁은 막대는 높이 56 안에서 두 줄(상태 / 경과·제목)로 쓴다 */
@media (max-width: 389.98px) {
  .tb-recording[data-placement="bar"] { display: grid; grid-template-columns: auto auto minmax(0, 1fr) auto; align-content: center; row-gap: 0; }
  .tb-recording[data-placement="bar"] .tb-recording-state { grid-area: 1 / 2 / 2 / 4; }
  .tb-recording[data-placement="bar"] .num { grid-area: 2 / 2; font-size: var(--t-label-size); line-height: var(--t-label-line); }
  .tb-recording[data-placement="bar"] .tb-recording-title { grid-area: 2 / 3; }
  .tb-recording[data-placement="bar"] .tb-recording-stop { grid-area: 1 / 4 / 3 / 5; }
}
</style>
