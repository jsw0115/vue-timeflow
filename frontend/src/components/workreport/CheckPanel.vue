<script setup>
// 점검 탭: 보고 전에 고칠 날을 모아 업무일지로 잇는다(설계 6-3·11-2). 비밀번호로 보이는 글은 여기에도 보이지 않는다.
import { computed } from 'vue'
import PeriodPicker from './PeriodPicker.vue'
import ReportNotes from './ReportNotes.vue'
import { isSecretLine, secretLines } from '../../features/work/secrets.mjs'
import { mdText } from '../../features/work/workSummary.mjs'
import { bodyLocale, tr } from '../../store/locale'

const props = defineProps({ period: { type: Object, required: true } })
const FIELDS = { title: '작업 제목', sub: '하위 구분', details: '세부 줄' }
const dateLabel = (date) => new Intl.DateTimeFormat(bodyLocale.value === 'ko' ? 'ko-KR' : 'en-US', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`))
const checks = computed(() => {
  const { days } = props.period.summary, { logs } = props.period.state.days
  const byState = (state) => days.filter((day) => day.state === state).map(({ date }) => ({ key: date, date }))
  return [
    { id: 'unknown', title: tr('근무일인데 기록 없음'), rows: byState('unknown') },
    { id: 'split', title: tr('비율 필요'), rows: byState('needsSplit') },
    { id: 'mismatch', title: tr('직접 나눈 합이 하루 몫과 다름'), rows: days.filter((day) => day.mismatch).map((day) => ({ key: day.date, date: day.date, note: day.shares.map((share) => mdText(share.md)).join(' + ') + ' / ' + mdText(day.capacity) })) },
    { id: 'excluded', title: tr('보고에서 뺀 항목'), rows: logs.flatMap((log) => (log.items ?? []).filter((item) => item.excluded).map((item) => ({ key: `${log.date}-${item.id}`, date: log.date, note: isSecretLine(item.title) ? tr('비밀번호로 보이는 제목') : item.title }))) },
    { id: 'secret', title: tr('비밀번호로 보이는 줄'), rows: logs.flatMap((log) => secretLines(log).map((line) => ({ key: `${log.date}-${line.itemId}-${line.field}-${line.index}`, date: log.date, note: tr(FIELDS[line.field]) }))) },
    { id: 'over', title: tr('기능별 공수가 그날 공수를 넘음'), rows: props.period.features.over.map((date) => ({ key: date, date })) },
  ]
})
</script>

<template>
  <PeriodPicker :period="period">
    <ReportNotes :summary="period.summary" :days="false" />
    <section v-for="check in checks" :key="check.id" class="report-section">
      <h3>{{ check.title }} <span class="num">{{ tr('{n}건', { n: check.rows.length }) }}</span></h3>
      <ul v-if="check.rows.length" class="check-list">
        <li v-for="row in check.rows" :key="row.key"><router-link class="inline-link" :to="{ path: '/work/log', query: { date: row.date } }">{{ dateLabel(row.date) }}</router-link><span v-if="row.note">{{ row.note }}</span></li>
      </ul>
    </section>
  </PeriodPicker>
</template>

<style scoped>
.check-list { display: grid; margin: 0; padding: 0; list-style: none; }
.check-list li { display: flex; flex-wrap: wrap; align-items: center; gap: 0 var(--sp-12); overflow-wrap: anywhere; }
.check-list a { display: inline-flex; align-items: center; min-height: var(--hit-min); }
</style>
