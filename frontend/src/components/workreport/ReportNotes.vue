<script setup>
// 집계에서 빠지거나 아직 세지 못한 것을 글자로 알린다. 숨기면 합계가 맞는 것처럼 보인다.
import { computed } from 'vue'
import { tr } from '../../store/locale'

const props = defineProps({
  summary: { type: Object, required: true },
  // 비밀번호로 보여 글에서 뺀 줄 수
  removed: { type: Number, default: 0 },
  // 날짜 수(미확인·비율 필요·남은 근무일)도 보일지
  days: { type: Boolean, default: true },
})
const notes = computed(() => {
  const { unknown, needsSplit, remaining, skippedLeaves, missingHolidayYears } = props.summary
  return [
    props.days && unknown && tr('미확인 {n}일: 근무일인데 기록이 없어요.', { n: unknown }),
    props.days && needsSplit && tr('비율 필요 {n}일: 프로젝트가 둘 이상이에요. 업무일지에서 공수를 나누면 합계에 들어가요.', { n: needsSplit }),
    props.days && remaining && tr('남은 근무일 {n}일', { n: remaining }),
    skippedLeaves && tr('세지 않은 휴가 {n}건: 담당자가 ‘나’가 아니에요.', { n: skippedLeaves }),
    missingHolidayYears.length && tr('공휴일 자료 없음: {years}', { years: missingHolidayYears.join(', ') }),
    props.removed && tr('비밀번호로 보이는 {n}줄을 글에서 뺐어요. 복사하기 전에 글을 읽어 주세요.', { n: props.removed }),
  ].filter(Boolean)
})
</script>

<template>
  <ul v-if="notes.length" class="report-notes"><li v-for="note in notes" :key="note">{{ note }}</li></ul>
</template>

<style scoped>
.report-notes { display: grid; gap: var(--sp-4); margin: 0; padding: var(--sp-12) var(--sp-16) var(--sp-12) var(--sp-32); border: 1px solid var(--c-line); border-radius: var(--r-10); color: var(--c-ink); font-size: var(--type-body-sm-size); }
</style>
