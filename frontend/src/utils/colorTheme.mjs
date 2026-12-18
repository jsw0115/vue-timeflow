// 색 대비 계산(WCAG 2.x 상대 휘도). 테마 설정 화면의 대비 표와 tests/theme-modes.test.mjs가 쓴다.
const HEX = /^#[0-9a-f]{6}$/i
export const isHex = value => typeof value === 'string' && HEX.test(value)

const channel = value => {
  const c = value / 255
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))

export function luminance(hex) {
  const [r, g, b] = rgb(hex).map(channel)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}
