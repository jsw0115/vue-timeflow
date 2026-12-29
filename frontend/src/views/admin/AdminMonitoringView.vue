<script setup>
// 시스템 모니터링. 서버가 주는 값(가동 시간·힙 메모리·CPU 수·요청 수·5xx·응답 시간)만 보인다(PR-10 UF-117 7-6).
// 장애 기록·알림 규칙은 이 화면에 없다고 알린다.
import { bodyLocale, tr } from '../../store/locale'
import { computed, onMounted, ref } from 'vue'
import { adminRequest } from '../../features/admin/admin.js'
import { adminErrorText } from '../../features/admin/adminClient.mjs'
import { heapPercent, loadMonitoring, mib, requestFigures, uptimeLabel } from '../../features/admin/monitoring.mjs'

const data = ref(null)
const status = ref('loading')
const loadError = ref('')
const checkedAt = ref('')
async function load() {
  status.value = 'loading'
  loadError.value = ''
  try {
    data.value = await loadMonitoring(adminRequest)
    checkedAt.value = new Intl.DateTimeFormat(bodyLocale.value === 'ko' ? 'ko-KR' : 'en-US', { timeStyle: 'medium' }).format(new Date())
    status.value = 'ready'
  } catch (error) { loadError.value = adminErrorText(error); status.value = 'error' }
}
onMounted(load)
const percent = computed(() => heapPercent(data.value?.heapUsedBytes, data.value?.heapMaxBytes))
const requests = computed(() => requestFigures(data.value?.requests))
</script>

<template>
  <div class="admin-page-head">
    <div><h2>{{ tr('시스템 모니터링') }}</h2><p>{{ tr('지금 응답한 API 서버 한 대의 상태예요') }}</p></div>
    <button type="button" class="button-secondary" :disabled="status === 'loading'" @click="load">{{ tr('새로 불러오기') }}</button>
  </div>

  <p v-if="status === 'loading' && !data" class="input-field-help" role="status">{{ tr('서버 상태를 불러오는 중이에요.') }}</p>
  <div v-else-if="status === 'error'" class="empty-state" role="status"><p>{{ tr(loadError) }}</p><button type="button" class="button-secondary" @click="load">{{ tr('다시 시도') }}</button></div>
  <template v-else-if="data">
    <h3>{{ tr('서버') }}</h3>
    <div class="metrics monitor-metrics">
      <article><span>{{ tr('가동 시간') }}</span><b class="figure">{{ uptimeLabel(data.uptimeMs, tr) }}</b><small>{{ tr('이 서버 프로세스가 시작된 뒤') }}</small></article>
      <article><span>{{ tr('힙 메모리') }}</span><b class="figure">{{ mib(data.heapUsedBytes) }}<small>MiB</small></b><small>{{ tr('최대 {n} MiB 중', { n: mib(data.heapMaxBytes) }) }}<template v-if="percent !== null"> · {{ percent }}%</template></small></article>
      <article><span>CPU</span><b class="figure">{{ data.processors }}<small v-if="bodyLocale === 'ko'">개</small></b><small>{{ tr('서버가 쓸 수 있는 프로세서 수') }}</small></article>
    </div>
    <h3>{{ tr('요청') }}</h3>
    <p class="input-field-help monitor-note">{{ tr('서버가 시작된 뒤의 값이에요. 서버를 다시 시작하면 0부터 다시 세요.') }}</p>
    <div class="metrics monitor-metrics">
      <article><span>{{ tr('요청 수') }}</span><b class="figure">{{ requests.count }}</b><small>{{ tr('상태 확인과 채팅 실시간 연결은 빼고 세요') }}</small></article>
      <article><span>{{ tr('서버 오류(5xx)') }}</span><b class="figure">{{ requests.serverErrors }}</b><small>{{ tr('그중 503 응답 {n}건. 아직 연결하지 않은 기능의 응답도 들어 있어요', { n: requests.unavailable }) }}</small></article>
      <article><span>{{ tr('평균 응답 시간') }}</span><b class="figure">{{ requests.average }}<small v-if="requests.average !== '—'">ms</small></b><small>{{ tr('최근 1시간쯤의 최댓값 {n} ms', { n: requests.max }) }}</small></article>
    </div>
    <h3>{{ tr('최근 응답 시간') }}</h3>
    <p class="input-field-help monitor-note">{{ requests.recent === '—' ? tr('최근 20분쯤 요청이 없어요.') : tr('최근 20분쯤의 요청 {n}건으로 셌어요. 값은 구간의 위 끝이에요.', { n: requests.recent }) }}</p>
    <div class="metrics monitor-metrics">
      <article><span>{{ tr('중간값 응답 시간') }}</span><b class="figure">{{ requests.median }}<small v-if="requests.median !== '—'">{{ tr('ms 이하') }}</small></b><small>{{ tr('요청의 절반이 이 시간 안에 끝났어요') }}</small></article>
      <article><span>{{ tr('95% 응답 시간') }}</span><b class="figure">{{ requests.p95 }}<small v-if="requests.p95 !== '—'">{{ tr('ms 이하') }}</small></b><small>{{ tr('요청 100건 중 95건이 이 시간 안에 끝났어요') }}</small></article>
    </div>
    <p class="input-field-help monitor-checked" role="status">{{ tr('{time}에 확인했어요. 값은 자동으로 바뀌지 않으니 새로 불러오기를 눌러 주세요.', { time: checkedAt }) }}</p>
    <p class="callout">{{ tr('장애 기록과 알림 규칙은 이 화면에 없어요. 여러 서버를 운영하면 각 서버의 값이 다를 수 있어요.') }}</p>
  </template>
</template>

<style scoped>
/* 지표 카드의 설명 문구는 숫자 아래 줄에 둔다(숫자 단위 small은 그대로 숫자 옆) */
.metrics article > small { display: block; margin-top: var(--space-xs); color: var(--color-muted); }
.monitor-metrics { --metric-cols: 3; margin: var(--space-sm) 0 var(--space-lg); }
.monitor-note { display: block; margin: var(--space-xs) 0 0; }
/* 두 칸이면 320px에서 백만 단위 요청 수가 숫자 중간에서 꺾인다 */
@media (max-width: 599.98px) { .monitor-metrics { grid-template-columns: minmax(0, 1fr); } }
.monitor-checked { display: block; margin: 0 0 var(--space-md); }
</style>
