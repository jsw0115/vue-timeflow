<script setup>
import { tr, unit } from '../../store/locale'
import { computed, ref, watch } from 'vue'
import { diaries, diaryStore } from '../../store/writing'
import ListLoadState from '../../components/ListLoadState.vue'
import StorageNote from '../../components/StorageNote.vue'
import { listPending } from '../../features/records/listLoadState.mjs'
import { dayCount, presetRange, summarize } from '../../features/diary/diarySummary.mjs'
import { refreshToday, today } from '../../store/plannerDate'
import { useNow } from '../../features/planner/dayData.js'
import { parseTags } from '../../store/tagging'

/**
 * 기간 요약 — 프리셋 기간과 직접 지정(사용자 지정 시작/종료)을 모두 지원한다.
 * 프리셋은 계정 오늘을 따라가고, 날짜를 직접 고치면 ‘직접 지정’으로 전환된다.
 * 내 다이어리를 센 값(쓴 날, 기분별 날, 자주 쓴 태그)만 보인다.
 */
const PRESETS = [
  { id: 'week', label: '이번 주' },
  { id: 'month', label: '이번 달' },
  { id: 'quarter', label: '지난 3개월' },
  { id: 'half', label: '지난 6개월' },
  { id: 'year', label: '올해' },
  { id: 'custom', label: '직접 지정' },
]

// 화면을 연 채 자정·하루 시작 시각을 넘으면 오늘도 따라 바뀐다
watch(useNow(), (ms) => refreshToday(ms), { immediate: true })
const preset = ref('month')
const custom = ref({ from: '', to: '' })
const range = computed(() => (preset.value === 'custom' ? custom.value : presetRange(preset.value, today.value)))

function applyPreset(p) {
  if (p.id === 'custom') custom.value = { ...range.value }
  preset.value = p.id
}
function setDate(key, value) {
  custom.value = { ...range.value, [key]: value }
  preset.value = 'custom'
}

const missing = computed(() => !range.value.from || !range.value.to)
const invalid = computed(() => missing.value || range.value.to < range.value.from)
const total = computed(() => (invalid.value ? 0 : dayCount(range.value.from, range.value.to)))
const summary = computed(() => summarize(diaries.value, range.value.from, range.value.to, parseTags))
const diaryMode = diaryStore.mode
</script>

<template>
  <StorageNote :mode="diaryMode" />
  <div class="page-tools">
    <span></span>
    <div class="filter" role="group" :aria-label="tr('기간')">
      <button v-for="p in PRESETS" :key="p.id" :class="{ selected: preset === p.id }" :aria-pressed="preset === p.id" @click="applyPreset(p)">{{ tr(p.label) }}</button>
    </div>
  </div>

  <div class="diary-summary">
    <section class="card">
      <div class="range-row">
        <label style="margin: 0">{{ tr('시작일') }}<input type="date" :value="range.from" @change="setDate('from', $event.target.value)" /></label>
        <span class="range-sep">→</span>
        <label style="margin: 0">{{ tr('종료일') }}<input type="date" :value="range.to" @change="setDate('to', $event.target.value)" /></label>
        <span v-if="!invalid" class="badge ok">{{ total }}{{ unit('일', total) }}</span>
      </div>
    </section>

    <section v-if="invalid" class="card">
      <p role="alert">{{ missing ? tr('시작일과 종료일을 선택해주세요.') : tr('기간을 다시 선택해주세요. 종료일은 시작일과 같거나 이후여야 해요.') }}</p>
    </section>
    <template v-else>
      <ListLoadState :store="diaryStore" loading="다이어리를 불러오는 중이에요." failed="다이어리를 불러오지 못했어요. 연결을 확인하고 다시 시도해 주세요." />
      <template v-if="!listPending(diaryStore)">
        <section v-if="!summary.days" class="card">
          <p class="empty-state">{{ tr('이 기간에 쓴 다이어리가 없어요.') }}</p>
          <RouterLink class="inline-link" to="/diary/entry">{{ tr('다이어리 작성') }}</RouterLink>
        </section>
        <template v-else>
          <div class="metrics">
            <article><span>{{ tr('작성일') }}</span><b class="figure">{{ summary.days }}<small>{{ unit('일', summary.days) }}</small></b><p>{{ tr('전체 {n}일 중', { n: total }) }}</p></article>
          </div>
          <section class="card">
            <h3>{{ tr('기분별 날 수') }}</h3>
            <ul v-if="summary.moods.length">
              <li v-for="m in summary.moods" :key="m.code">{{ tr(m.label) }} <span class="figure">{{ m.days }}{{ unit('일', m.days) }}</span></li>
            </ul>
            <p v-else class="empty-state">{{ tr('기분을 남긴 날이 없어요.') }}</p>
          </section>
          <section class="card">
            <h3>{{ tr('자주 쓴 태그') }}</h3>
            <ul v-if="summary.tags.length">
              <li v-for="t in summary.tags" :key="t.name">#{{ t.name }} <span class="figure">{{ t.days }}{{ unit('일', t.days) }}</span></li>
            </ul>
            <p v-else class="empty-state">{{ tr('태그를 남긴 날이 없어요.') }}</p>
          </section>
        </template>
      </template>
    </template>
  </div>
</template>

<style scoped>
.diary-summary { display: grid; gap: var(--space-xl); }
.diary-summary .metrics { margin: 0; }
.diary-summary ul { margin: var(--space-sm) 0 0; padding-left: var(--space-xl); }
.diary-summary li { margin: var(--space-xs) 0; }
</style>
