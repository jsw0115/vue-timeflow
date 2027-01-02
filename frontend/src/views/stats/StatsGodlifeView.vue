<script setup>
import { tr } from '../../store/locale'
import AppIcon from '../../components/icons/AppIcon.vue'
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { appearance } from '../../store/appearance'
import { automationById, isAutomationOn, toggleAutomation } from '../../store/automations'
import HelpPopover from '../../components/HelpPopover.vue'
import TbButton from '../../design-system/components/TbButton.vue'
import { session } from '../../features/auth/session.js'
import { apiRequest } from '../../features/auth/apiRequest.js'
import { formatMinutes, periodText, statsErrorText } from '../../features/stats/statsClient.mjs'
import { ITEM_LABELS, WEIGHTS, WEEK_FOCUS_TARGET, allDone, godlifeScore, goldenHour, hourTotals, longestRun, readReport, scoreChange, useLoad } from '../../features/stats/godlife.mjs'

const weeklyMailHidden = automationById('weekly-report').hidden

/**
 * 갓생 리포트 — 루틴·할 일·집중 시간을 가중 합산해 점수를 낸다. 로그인 계정의 실제 기록만 쓴다.
 * 업무 기록(업무 화면의 글)은 셈하지 않는다. 업무 카테고리의 루틴·할 일·집중 시간은 다른 분류처럼 셈한다.
 */
const router = useRouter()
const RANGES = ['이번 주', '지난주', '이번 달']
const range = ref('이번 주')

const RANGE_IDS = { '이번 주': 'week', 지난주: 'lastWeek', '이번 달': 'month' }
const account = () => session.userId || ''
const report = useLoad(() => account() && `${account()}|${range.value}`, () => readReport(apiRequest, RANGE_IDS[range.value]))
const data = computed(() => report.data)

const time = (minutes) => formatMinutes(minutes, tr)
const score = computed(() => (data.value ? godlifeScore(data.value.current, data.value.routines, data.value.weeks) : null))
const total = computed(() => score.value?.total ?? null)
// 지난주 대비는 이번 주를 볼 때만, 셈에 든 항목이 같을 때만 보인다
const delta = computed(() => (data.value?.previous ? scoreChange(score.value, godlifeScore(data.value.previous, data.value.routines)) : null))

function note(key) {
  const { current, weeks } = data.value
  if (score.value[key] === null) return tr('기록 없음')
  if (key === 'routine') return tr('기간 안 루틴 달성률의 평균')
  if (key === 'task') return tr('{done}/{all}건 완료', { done: current.completedTasks, all: current.totalTasks })
  return tr('{time} / 목표 {target}', { time: time(current.focusMinutes), target: time(WEEK_FOCUS_TARGET * weeks) })
}
const breakdown = computed(() => Object.entries(WEIGHTS).map(([key, max]) => ({ key, max, label: tr(ITEM_LABELS[key]), score: score.value[key], note: note(key) })))
const missing = computed(() => score.value.missing.map((key) => tr(ITEM_LABELS[key])).join(', '))

const hours = computed(() => hourTotals(data.value.records, data.value.current))
const golden = computed(() => (data.value ? goldenHour(hours.value) : null))
const heatMax = computed(() => Math.max(1, ...hours.value.minutes))

const summary = computed(() => {
  const scored = breakdown.value.filter((b) => b.score !== null).sort((a, b) => b.score / b.max - a.score / a.max)
  const best = scored[0], weak = scored[scored.length - 1]
  return [
    scored.length > 1 && best.score / best.max > weak.score / weak.max ? tr('{best}이(가) 가장 잘 유지됐고, {weak}은(는) 조금 여유가 있었어요.', { best: best.label, weak: weak.label }) : '',
    golden.value === null ? '' : tr('{hour}에 기록이 가장 많았어요.', { hour: tr('{h}시', { h: golden.value }) }),
  ].filter(Boolean).join(' ')
})

// 뱃지는 저장된 기록으로 판단할 수 있는 것만 두고, 고른 기간으로 판단한다. 표식은 앱 선 아이콘이다(DESIGN.md 7장)
const badges = computed(() => {
  const { current, routines } = data.value
  const sum = (list) => list.reduce((all, value) => all + value, 0)
  const morning = sum(hours.value.ms.slice(5, 12))
  return [
    { id: 'streak', icon: 'repeat', label: '연속 기록', desc: '3일 이상 이어서 실제 기록', earned: longestRun(current.sources.actual.map((row) => row.date)) >= 3 },
    { id: 'morning', icon: 'sun', label: '아침형 인간', desc: '기록한 날 3일·합계 3시간 이상이고, 절반 이상이 5시~12시', earned: golden.value !== null && morning * 2 >= sum(hours.value.ms) },
    { id: 'perfect', icon: 'target', label: '모두 완료', desc: '기간의 루틴 회차를 모두 완료', earned: allDone(routines, current.from, current.to) },
  ]
})
const earnedCount = computed(() => badges.value.filter((b) => b.earned).length)
</script>

<template>
  <div class="page-tools">
    <HelpPopover
      :title="tr('갓생 점수 계산법')"
      :summary="tr('루틴·할 일·집중 시간을 가중 합산해 100점 만점으로 계산해요. 미완료를 벌점으로 깎지 않고, 해낸 만큼만 더합니다.')"
      :formula="tr('점수 = 루틴 달성률×40 + 할 일 완료율×35 + min(집중시간÷목표, 1)×25')"
      :steps="[
        tr('기간을 고르면 그 기간 기준으로 다시 계산돼요.'),
        tr('셀 기록이 없는 항목은 기록 없음으로 두고, 남은 항목으로 100점을 다시 만들지 않아요.'),
        tr('집중 목표는 한 주 900분이고 이번 달은 4주로 셈해요.'),
      ]"
      :terms="[
        { term: tr('루틴 달성률'), desc: tr('루틴마다 기간 안에 완료한 비율을 평균낸 값이에요. 쉬는 날과 아직 지나지 않은 날은 빼요.') },
        { term: tr('할 일 완료'), desc: tr('마감일이 기간 안인 할 일 중 완료한 비율이에요.') },
        { term: tr('골든타임'), desc: tr('끝낸 실제 기록이 가장 많이 남은 시각이에요. 기록한 날이 3일, 합계 3시간이 되면 보여요.') },
      ]"
      :tips="[tr('업무 카테고리의 할 일·루틴·집중 시간은 점수에 들어가요. 업무 화면의 업무 기록은 셈하지 않아요.')]"
    />
    <span></span>
    <div class="filter" role="group" :aria-label="tr('기간')">
      <button v-for="r in RANGES" :key="r" :class="{ selected: range === r }" :aria-pressed="range === r" @click="range = r">{{ tr(r) }}</button>
    </div>
  </div>

  <section v-if="!session.userId" class="card empty-state">
    <p>{{ tr('로그인하면 내 루틴·할 일·실제 기록으로 계산한 갓생 리포트를 볼 수 있어요.') }}</p>
    <TbButton variant="primary" to="/auth/login">{{ tr('로그인') }}</TbButton>
  </section>
  <section v-else-if="report.loading" class="card empty-state" role="status">
    <p>{{ tr('수치를 불러오는 중이에요.') }}</p>
  </section>
  <section v-else-if="report.error" class="card empty-state" role="alert">
    <p>{{ tr(statsErrorText(report.error)) }}</p>
    <button type="button" class="button-secondary" @click="report.reload">{{ tr('다시 시도') }}</button>
  </section>

  <template v-if="data">
  <p class="input-field-help">{{ tr('집계 기간') }} <span class="figure">{{ periodText(data.current) }}</span></p>
  <!-- 점수 숨기기(UF-136): 점수와 점수 구성만 감춘다. 골든타임·뱃지는 점수가 아니라 그대로 둔다 -->
  <section v-if="appearance.hideScores" class="card empty-state" style="margin-bottom: 16px" role="status">
    <p>{{ tr('점수를 숨겨 두었어요. 기록과 계산은 그대로예요.') }}</p>
    <button type="button" class="button-secondary" @click="router.push('/settings/env')">{{ tr('환경 설정에서 다시 켜기') }}</button>
  </section>
  <template v-else>
  <section class="card hero" style="margin-bottom: 16px; align-items: center">
    <div>
      <span v-if="delta !== null" class="pill">{{ tr('지난주 대비 {n}점', { n: (delta >= 0 ? '+' : '') + delta }) }}</span>
      <p v-if="range === '이번 주'" class="form-note">{{ tr('이번 주는 아직 진행 중이에요.') }}</p>
      <p v-if="total === null" style="margin-top: 12px">{{ tr('이 기간에 점수를 낼 기록이 없어요. 루틴·할 일·집중 시간을 남기면 점수가 보여요.') }}</p>
      <p v-else-if="summary" style="margin-top: 12px; max-width: 46ch">{{ summary }}</p>
      <p v-if="total !== null && score.missing.length" class="form-note">{{ tr('{items} 기록이 없어 점수에서 빠졌어요.', { items: missing }) }}</p>
    </div>
    <strong v-if="total !== null" class="figure">{{ total }}</strong>
  </section>

  <section class="card" style="margin-bottom: 16px">
    <h3>{{ tr('점수 구성') }}</h3>
    <div v-for="b in breakdown" :key="b.key" class="rate-row">
      <span>{{ b.label }}<small style="display: block; color: var(--color-muted)">{{ b.note }}</small></span>
      <div class="progress" aria-hidden="true"><em :style="{ width: ((b.score ?? 0) / b.max) * 100 + '%' }"></em></div>
      <b class="figure">{{ b.score === null ? tr('기록 없음') : b.score + '/' + b.max }}</b>
    </div>
    <p class="form-note">{{ tr('루틴 40점 · 할 일 35점 · 집중 25점. 주간 집중 목표는 900분이에요.') }}</p>
  </section>
  </template>

  <div class="three godlife-grid">
    <section class="card">
      <h3>{{ tr('골든 타임 존') }}</h3>
      <p v-if="!hours.total" class="empty-state">{{ tr('이 기간에 끝낸 실제 기록이 없어요. 플래너에서 실제 기록을 남기면 여기에 보여요.') }}</p>
      <template v-else>
        <div class="heat-row" role="img" :aria-label="tr('골든 타임 존') + ' · ' + tr('합계 {time}', { time: time(hours.total) })">
          <i v-for="(m, h) in hours.minutes" :key="h" :style="{ opacity: 0.12 + (m / heatMax) * 0.88 }" :title="tr('{h}시 · {v}', { h, v: time(m) })"></i>
        </div>
        <div class="heat-axis" aria-hidden="true"><span>{{ tr('0시') }}</span><span>{{ tr('6시') }}</span><span>{{ tr('12시') }}</span><span>{{ tr('18시') }}</span><span>{{ tr('23시') }}</span></div>
        <details class="chart-values">
          <summary>{{ tr('값 보기') }}</summary>
          <ul><template v-for="(m, h) in hours.minutes" :key="h"><li v-if="m">{{ tr('{h}시 · {v}', { h, v: time(m) }) }}</li></template></ul>
        </details>
        <p>{{ golden === null ? tr('기록한 날이 3일, 합계 3시간이 되면 가장 많이 기록한 시각을 알려 드려요.') : tr('{hour}에 기록이 가장 많았어요.', { hour: tr('{h}시', { h: golden }) }) }}</p>
      </template>
    </section>

    <section class="card">
      <h3>{{ tr('획득 뱃지 {n}/{all}', { n: earnedCount, all: badges.length }) }}</h3>
      <div class="badge-grid">
        <div v-for="b in badges" :key="b.id" class="badge-item" :class="{ locked: !b.earned }">
          <i aria-hidden="true"><AppIcon :name="b.icon" :size="18" /></i>
          <span><b>{{ tr(b.label) }}</b><small>{{ tr(b.desc) }}{{ b.earned ? '' : ' · ' + tr('아직 얻지 않음') }}</small></span>
        </div>
      </div>
    </section>
  </div>
  </template>

  <section v-if="!weeklyMailHidden" class="card" style="margin-top: 16px; display: flex; align-items: center; gap: 12px">
    <span class="godlife-mail" aria-hidden="true"><AppIcon name="mail" /></span>
    <span style="flex: 1">
      <b>{{ tr('주간 갓생 리포트 메일 (준비 중)') }}</b><br />
      <small>{{ tr('아직 메일을 보내지 않아요. 켜 두어도 메일은 오지 않아요.') }} <RouterLink to="/settings/automation" class="inline-link">{{ tr('자동화 설정에서 관리') }}</RouterLink></small>
    </span>
    <button type="button" role="switch" class="toggle" :aria-label="tr('주간 갓생 리포트 메일 (준비 중)')" :aria-checked="isAutomationOn('weekly-report')" :class="{ on: isAutomationOn('weekly-report') }" @click="toggleAutomation('weekly-report')"><em></em></button>
  </section>

  <p class="form-note" style="margin-top: 12px">{{ tr('업무 카테고리의 할 일·루틴·집중 시간은 점수에 들어가요. 업무 화면의 업무 기록은 셈하지 않아요.') }}</p>
</template>

<style scoped>
.chart-values summary { min-height: var(--hit-min); line-height: var(--hit-min); cursor: pointer; }
/* 넓은 화면은 골든타임을 넓게, 760px 이하는 전역 .three 규칙처럼 1열로 쌓는다. 인라인 열 지정이 좁은 화면 규칙을 덮어 뱃지 글자가 한두 자씩 줄바꿈되던 문제를 고쳤다 */
.godlife-grid { grid-template-columns: 1.3fr 0.7fr; }
@media (max-width: 760px) { .godlife-grid { grid-template-columns: minmax(0, 1fr); } }
</style>
