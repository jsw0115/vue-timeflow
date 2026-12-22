// 저장 중 창 본문의 입력을 잠근다(TbModal locked). 화면의 값이 보낸 값과 달라지지 않게 한다. 돌려준 함수는 여기서 잠근 것만 푼다.
export function lockFields(root) {
  const held = []
  for (const el of root.querySelectorAll('input, textarea, select, button')) {
    // 글 칸은 readOnly라야 Enter로 저장해도 포커스가 남는다
    const key = el.matches('textarea, input:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=color]):not([type=range])') ? 'readOnly' : 'disabled'
    if (el[key]) continue
    el[key] = true
    held.push([el, key])
  }
  return () => held.forEach(([el, key]) => { el[key] = false })
}
