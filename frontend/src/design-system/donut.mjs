// 카테고리 도넛 세 곳(통계 보드·통계 일간·월간 플래너)이 같은 조각 색·틈·'휴식' 줄무늬를 쓴다(DEC-125·DEC-164).
export const CATEGORY_COLORS = { 업무: 'var(--color-content-slate)', 공부: 'var(--color-foreground)', 건강: 'var(--color-content-ochre)', 휴식: 'var(--color-muted)' }
/** '휴식'은 색 밖의 단서로 줄무늬를 둔다. 새 색 없이 muted와 카드 바탕을 번갈아 둔다 */
export const REST_STRIPE = 'repeating-linear-gradient(45deg, var(--color-muted) 0 var(--sp-2), var(--color-card) var(--sp-2) var(--sp-4))'
/** 범례 표시의 배경 */
export const legendMark = (label) => (label === '휴식' ? REST_STRIPE : CATEGORY_COLORS[label])

// 조각 끝을 카드 바탕색으로 비워 이웃 조각과 떼어 놓는다(원의 %. 118px 도넛에서 약 2~4px)
const GAP = 1
/** [{ label, value }]의 도넛 배경. '휴식' 자리는 투명하게 비워 아래에 깐 줄무늬가 보인다 */
export function donutBackground(slices) {
  const total = slices.reduce((sum, slice) => sum + slice.value, 0)
  let at = 0
  const stops = slices.map(({ label, value }) => {
    const from = at.toFixed(1) + '%'
    at += (value / total) * 100
    const end = (at - GAP).toFixed(1) + '%'
    return `${label === '휴식' ? 'transparent' : CATEGORY_COLORS[label]} ${from} ${end}, var(--color-card) ${end} ${at.toFixed(1)}%`
  })
  return `conic-gradient(${stops.join(', ')}), ${REST_STRIPE}`
}
