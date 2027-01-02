<script setup>
// 타임라인의 계획 상세 시트: 날짜·시각·분류를 보이고 시각을 고치거나 그 계획으로 기록을 시작한다(DEC-379).
import { computed, inject, nextTick, reactive, ref, watch } from 'vue'
import TbBottomSheet from '../../design-system/components/TbBottomSheet.vue'
import TbButton from '../../design-system/components/TbButton.vue'
import TbField from '../../design-system/components/TbField.vue'
import { categoryColor, categoryText } from '../../store/categories.js'
import { tr } from '../../store/locale'
import { session } from '../auth/session.js'
import { startRecordingFrom } from '../recording/useRecording.js'

const props = defineProps({
  open: { type: Boolean, default: false },
  // DayTimeline의 plans 항목. 닫히는 동안에도 남아 있다
  plan: { type: Object, default: null },
  // 겹치는 다른 계획 [{ key, text }]
  others: { type: Array, default: () => [] },
  locked: { type: Boolean, default: false },
  // 저장 실패 { text, reload }
  error: { type: Object, default: null },
  // 지금이 화면 날짜의 하루 밖이면 null이다
  nowMinutes: { type: Number, default: null },
})
const emit = defineEmits(['close', 'save', 'open', 'reload'])
const recordingShell = inject('recordingShell', null)
const times = reactive({ from: '', to: '' })
const rangeError = ref(''), recordNote = ref(''), starting = ref(false), body = ref(null)
const canRecord = computed(() => !!props.plan && !props.plan.demo && !!session.userId && props.nowMinutes !== null)

const endInput = ref(null)
// 열거나 다른 계획으로 바꾸면 입력을 채운다. 목록을 다시 읽으면 손대지 않은 입력만 새 값을 따라간다
watch([() => props.open, () => props.plan?.id, () => props.plan?.startTime, () => props.plan?.endTime], ([open, id, from, to], before) => {
  if (!open || !props.plan) return
  const [wasOpen, wasId, wasFrom, wasTo] = before
  if (wasOpen && wasId === id) {
    if (times.from === wasFrom) times.from = from
    if (times.to === wasTo) times.to = to
    return
  }
  times.from = from; times.to = to
  rangeError.value = recordNote.value = ''
  // 겹치는 계획 목록에서 옮겨 오면 누른 버튼이 사라지므로 본문으로 포커스를 둔다
  if (wasOpen) nextTick(() => body.value?.focus())
}, { immediate: true })

function submit() {
  if (props.locked) return
  if (!times.from || !times.to || times.to <= times.from) { rangeError.value = tr('종료 시각은 시작 이후로 정해주세요'); endInput.value?.focus(); return }
  rangeError.value = ''
  if (times.from === props.plan.startTime && times.to === props.plan.endTime) { emit('close'); return }
  emit('save', { startTime: times.from, endTime: times.to })
}
// 다시 읽기에 성공하면 누른 버튼이 사라지므로 본문으로 먼저 옮긴다
function reload() { body.value?.focus(); emit('reload') }
async function record() {
  if (starting.value) return
  const { title, kind, target } = props.plan, owner = session.userId
  starting.value = true; recordNote.value = ''
  try {
    const result = await startRecordingFrom(title, kind === 'event' ? { kind: 'schedule', id: String(target.id) } : undefined)
    if (session.userId !== owner) return
    if (!result.started) { recordNote.value = tr('이미 기록 중이에요'); return }
    recordingShell?.started(result.active)
    emit('close')
  } catch (e) { if (session.userId === owner) recordNote.value = tr(e.message) } finally { starting.value = false }
}
</script>

<template>
  <TbBottomSheet :open="open" :title="plan?.title ?? ''" @close="emit('close')">
    <div v-if="plan" ref="body" class="plan-sheet" tabindex="-1">
      <p v-if="plan.demo || plan.kind === 'block'" class="plan-sheet-tags"><span v-if="plan.demo">{{ tr('예시') }}</span><span v-if="plan.kind === 'block'">{{ tr('블록') }}</span></p>
      <p class="plan-sheet-when">{{ plan.startDate }} {{ plan.startTime }}–<template v-if="plan.endDate !== plan.startDate">{{ plan.endDate }} </template>{{ plan.endTime }}</p>
      <p v-if="plan.category" class="plan-sheet-cat" :style="{ '--tl-cat': categoryColor(plan.category) }">{{ categoryText(plan.category) }}</p>
      <form v-if="plan.editable" class="plan-sheet-form" novalidate @submit.prevent="submit">
        <TbField v-slot="field" :label="tr('시작 시각')"><input :id="field.id" v-model="times.from" type="time" :readonly="locked" /></TbField>
        <TbField v-slot="field" :label="tr('종료 시각')" :error="rangeError || undefined"><input :id="field.id" ref="endInput" v-model="times.to" type="time" :readonly="locked" :aria-describedby="field.describedby" :aria-invalid="field.invalid ? 'true' : undefined" /></TbField>
        <TbButton type="submit" variant="primary" :loading="locked">{{ tr('저장') }}</TbButton>
      </form>
      <div v-if="error" class="plan-sheet-error" role="alert"><span>{{ error.text }}</span><TbButton v-if="error.reload" variant="ghost" size="dense" @click="reload">{{ tr('다시 불러오기') }}</TbButton></div>
      <p v-if="plan.recurring" class="plan-sheet-note">{{ tr('이 회차만 바뀌어요. 전체를 바꾸려면 일정을 열어 주세요.') }}</p>
      <section v-if="others.length" class="plan-sheet-others">
        <h3>{{ tr('겹치는 다른 계획') }}</h3>
        <ul><li v-for="other in others" :key="other.key"><TbButton variant="ghost" @click="emit('open', other.key)">{{ other.text }}</TbButton></li></ul>
      </section>
      <TbButton v-if="canRecord" variant="secondary" :loading="starting" @click="record">{{ tr('이 계획으로 기록 시작') }}</TbButton>
      <p class="plan-sheet-note" role="status">{{ recordNote }}</p>
      <RouterLink v-if="plan.link" class="plan-sheet-link" :to="plan.link">{{ tr('일정 열기') }}</RouterLink>
    </div>
  </TbBottomSheet>
</template>

<style>
.plan-sheet { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--sp-12); justify-items: start; min-width: 0; overflow-wrap: anywhere; }
.plan-sheet:focus { outline: none; }
.plan-sheet p { margin: 0; }
.plan-sheet-tags { display: flex; gap: var(--sp-8); color: var(--c-muted); font-size: var(--t-caption-size); line-height: var(--t-caption-line); }
.plan-sheet-when { font-variant-numeric: tabular-nums; }
.plan-sheet-cat { padding-left: var(--sp-8); border-left: var(--sp-4) solid var(--tl-cat); }
/* 320px에서는 위아래로 쌓인다 */
.plan-sheet-form { display: flex; flex-wrap: wrap; align-items: flex-start; gap: var(--sp-12); width: 100%; }
/* 입력 라벨 높이만큼 내려 입력과 나란히 둔다. 아래 오류 글자가 늘어도 입력 높이는 그대로다 */
.plan-sheet-form > .tb-button { margin-top: calc(var(--t-label-line) + var(--sp-12)); }
.plan-sheet-form .tb-field { flex: 1 1 calc(var(--sp-48) * 3); }
.plan-sheet-form input { width: 100%; min-height: var(--hit-min); padding: 0 var(--sp-12); border: 1px solid var(--c-line-strong); border-radius: var(--r-6); background: var(--c-surface); color: var(--c-ink); font-size: max(1rem, var(--t-body-size)); }
.plan-sheet-error { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-8); color: var(--c-danger); }
.plan-sheet-note { color: var(--c-muted); font-size: var(--t-label-size); line-height: var(--t-label-line); }
.plan-sheet-others { width: 100%; }
.plan-sheet-others h3 { margin: 0 0 var(--sp-4); font-size: var(--t-label-size); line-height: var(--t-label-line); }
.plan-sheet-others ul { margin: 0; padding: 0; list-style: none; }
.plan-sheet-others .tb-button { max-width: 100%; height: auto; white-space: normal; text-align: left; }
.plan-sheet-link { display: inline-flex; align-items: center; min-height: var(--hit-min); }
</style>
