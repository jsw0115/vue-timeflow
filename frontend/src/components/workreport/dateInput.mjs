// 날짜 칸을 키보드로 끝까지 칠 수 있게 한다. Chrome은 연도 한 글자마다 change를 내서, 바로 옮기면 0002년으로 넘어간다.
/** v-on에 넘길 처리기다. 치는 동안은 기다렸다가 칸을 떠나거나 Enter를 누를 때, 달력에서 고르면 바로 commit(event)을 부른다. */
export function dateInput(commit) {
  let typing = false
  const finish = (event) => { if (typing) { typing = false; commit(event) } }
  return {
    keydown: (event) => {
      if (event.key === 'Enter') finish(event)
      else if (/^(\d|Backspace|Delete|ArrowUp|ArrowDown)$/.test(event.key) && !event.altKey) typing = true
    },
    change: (event) => { if (!typing) commit(event) },
    blur: finish,
  }
}
