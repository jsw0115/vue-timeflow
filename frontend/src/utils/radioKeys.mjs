// role="radiogroup" 안의 버튼을 화살표 키로 옮기며 고른다(WAI-ARIA 라디오 묶음).
export function radioKeys(event) {
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key]
  if (!step || event.altKey || event.ctrlKey || event.metaKey) return
  const items = [...event.currentTarget.querySelectorAll('[role="radio"]')]
  const next = items[(items.indexOf(event.target) + step + items.length) % items.length]
  event.preventDefault()
  next.focus()
  next.click()
}
