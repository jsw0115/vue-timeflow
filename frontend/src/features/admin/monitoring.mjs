// 관리자 모니터링 값(AdminService.monitoring: uptimeMs·heapUsedBytes·heapMaxBytes·processors·requests)을 화면 값으로 바꾼다(PR-10 UF-117 7-6).
// 서버가 모으지 않는 값(장애 기록·알림 규칙)은 만들지 않는다.
import { korean } from '../i18n/translate.mjs'

/** 가동 시간을 "3일 4시간 5분" 형식으로. t는 화면 표시용 번역(기본 한국어)이다. */
export function uptimeLabel(ms, t = korean) {
  if (!Number.isFinite(ms) || ms < 0) return '—'
  const minutes = Math.floor(ms / 60000)
  const days = Math.floor(minutes / 1440), hours = Math.floor((minutes % 1440) / 60), rest = minutes % 60
  return [days ? t('{n}일', { n: days }) : '', days || hours ? t('{n}시간', { n: hours }) : '', t('{n}분', { n: rest })].filter(Boolean).join(' ')
}

/** 바이트를 MiB(소수 첫째 자리)로. */
export const mib = (bytes) => (Number.isFinite(bytes) && bytes >= 0 ? (bytes / 1048576).toFixed(1) : '—')

/** 힙 사용률(%). 최대값을 모르면 null. */
export function heapPercent(used, max) {
  return Number.isFinite(used) && Number.isFinite(max) && max > 0 ? Math.round((used / max) * 100) : null
}

/** 요청 수치를 화면 글자로. 값이 없으면 "—", 요청이 0건이면 응답 시간도 "—"이다. 최근 값 셋은 최근 요청이 있을 때만 값이다. */
export function requestFigures(requests) {
  const text = (value) => (Number.isFinite(value) ? value.toLocaleString('en-US') : '—')
  const timed = requests?.count === 0 ? {} : requests
  const recent = requests?.recentCount > 0 ? requests : {}
  return { count: text(requests?.count), serverErrors: text(requests?.serverErrors), unavailable: text(requests?.unavailable), average: text(timed?.averageMs), max: text(timed?.maxMs),
    recent: text(recent.recentCount), median: text(recent.medianMs), p95: text(recent.p95Ms) }
}

export const loadMonitoring = (request) => request('/api/admin/monitoring')
