// 저장 중 창 본문의 입력을 잠근다(TbModal locked). 화면의 값이 보낸 값과 달라지지 않게 한다. 돌려준 함수는 여기서 잠근 것만 푼다.
export function lockFields(root) {
  const held = []
  for (const el of root.querySelectorAll('input, textarea, select, button')) {
    // 글 칸은 readOnly라야 Enter로 저장해도 포커스가 남는다. 날짜·시간 칸은 readOnly를 무시하는 브라우저(iOS)를 생각해 disabled로 둔다
    const key = el.matches('textarea, input:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=color]):not([type=range]):not([type=date]):not([type=time]):not([type=datetime-local]):not([type=month])') ? 'readOnly' : 'disabled'
    if (el[key]) continue
    el[key] = true
    held.push([el, key])
  }
  return () => held.forEach(([el, key]) => { el[key] = false })
}
