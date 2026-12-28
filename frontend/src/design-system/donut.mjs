// 카테고리 도넛 세 곳(통계 보드·통계 일간·월간 플래너)이 같은 조각 색·틈·'휴식' 줄무늬를 쓴다(DEC-125·DEC-164).
export const CATEGORY_COLORS = {
  업무: 'var(--color-content-slate)', 공부: 'var(--color-foreground)', 건강: 'var(--color-content-ochre)', 휴식: 'var(--color-muted)',
  개인: 'var(--c-cat-violet)', 가족: 'var(--color-content-rose)', 기타: 'var(--c-cat-teal)', 미분류: 'var(--color-content-sage)',
}
/** '휴식'은 색 밖의 단서로 줄무늬를 둔다. 새 색 없이 muted와 카드 바탕을 번갈아 둔다 */
export const REST_STRIPE = 'repeating-linear-gradient(45deg, var(--color-muted) 0 var(--sp-2), var(--color-card) var(--sp-2) var(--sp-4))'
const isKnown = (label) => Object.prototype.hasOwnProperty.call(CATEGORY_COLORS, label)
/** 분류 이름의 색. 모르는 이름은 '기타' 색이다(한 도넛에 여럿이면 groupSlices로 나눈다) */
export const colorOf = (label) => (isKnown(label) ? CATEGORY_COLORS[label] : CATEGORY_COLORS.기타)
/** 범례 표시의 배경 */
export const legendMark = (label) => (label === '휴식' ? REST_STRIPE : colorOf(label))

// 이 도넛에 없는 분류의 색을 모르는 이름에 이 순서로 빌려 준다
const SPARE = ['기타', '개인', '가족', '미분류']
const byValue = (a, b) => b.value - a.value
/**
 * [{ label, value }]를 한 도넛에서 색이 겹치지 않는 [{ label, value, color, mark }]로 바꾼다(DEC-125). 0인 조각은 뺀다.
 * 모르는 이름은 남는 색을 큰 것부터 받고, 모자라면 작은 것과 '기타'를 '그 외'로 묶는다. 도넛과 범례(mark)에 같은 결과를 넘긴다.
 */
export function groupSlices(slices) {
  const shown = slices.filter((slice) => slice.value > 0).sort(byValue)
  let known = shown.filter((slice) => isKnown(slice.label))
  let unknown = shown.filter((slice) => !isKnown(slice.label))
  let free = SPARE.filter((name) => !known.some((slice) => slice.label === name)).map((name) => CATEGORY_COLORS[name])
  let others = null
  if (unknown.length > free.length) {
    // '그 외'는 '기타' 색을 쓴다
    free = free.filter((color) => color !== CATEGORY_COLORS.기타)
    // 사용자가 지은 '그 외'도 여기에 합쳐 같은 이름이 두 번 생기지 않게 한다
    const own = unknown.filter((slice) => slice.label === '그 외')
    unknown = unknown.filter((slice) => slice.label !== '그 외')
    const rest = [...own, ...unknown.slice(free.length), ...known.filter((slice) => slice.label === '기타')]
    others = { label: '그 외', value: rest.reduce((sum, slice) => sum + slice.value, 0), color: CATEGORY_COLORS.기타 }
    known = known.filter((slice) => slice.label !== '기타')
    unknown = unknown.slice(0, free.length)
  }
  const colored = [...known.map((slice) => ({ ...slice, color: CATEGORY_COLORS[slice.label] })), ...unknown.map((slice, i) => ({ ...slice, color: free[i] }))].sort(byValue)
  return (others ? [...colored, others] : colored).map((slice) => ({ ...slice, mark: slice.label === '휴식' ? REST_STRIPE : slice.color }))
}

// 조각 끝을 카드 바탕색으로 비워 이웃 조각과 떼어 놓는다(원의 %. 118px 도넛에서 약 2~4px)
const GAP = 1
/** [{ label, value, color? }]의 도넛 배경. '휴식' 자리는 투명하게 비워 아래에 깐 줄무늬가 보인다. 합계가 0이면 'none'이다 */
export function donutBackground(slices) {
  const shown = slices.filter((slice) => slice.value > 0)
  const total = shown.reduce((sum, slice) => sum + slice.value, 0)
  if (!total) return 'none'
  let at = 0
  const stops = shown.map(({ label, value, color = colorOf(label) }) => {
    const share = (value / total) * 100
    const from = at.toFixed(1) + '%'
    at += share
    // 틈보다 좁은 조각은 절반까지만 비워 끝이 시작보다 앞서지 않게 한다
    const end = (at - Math.min(GAP, share / 2)).toFixed(1) + '%'
    return `${label === '휴식' ? 'transparent' : color} ${from} ${end}, var(--color-card) ${end} ${at.toFixed(1)}%`
  })
  return `conic-gradient(${stops.join(', ')}), ${REST_STRIPE}`
}
