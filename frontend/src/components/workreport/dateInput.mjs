// 날짜 칸을 키보드로 끝까지 칠 수 있게 한다. Chrome은 연도 한 글자마다 change를 내서, 바로 옮기면 0002년으로 넘어간다.
import { ref } from 'vue'

/**
 * v-on에 넘길 처리기다. 치는 동안은 기다렸다가 칸을 떠나거나 Enter를 누를 때, 달력에서 고르면 바로 commit(event)을 부른다.
 * typed는 치는 동안의 칸 값(아니면 null)이다. Vue는 다시 그릴 때마다 value를 맞추므로 `typed ?? 저장된 값`으로 묶어야 치던 글자가 남는다.
 */
export function dateInput(commit, typed = ref(null)) {
  const keep = (event) => { typed.value = event.target.value }
  const finish = (event) => { if (typed.value != null) { typed.value = null; commit(event) } }
  return {
    keydown: (event) => {
      if (event.key === 'Enter') finish(event)
      else if (/^(\d|Backspace|Delete|ArrowUp|ArrowDown)$/.test(event.key) && !event.altKey) keep(event)
    },
    input: (event) => { if (typed.value != null) keep(event) },
    change: (event) => (typed.value != null ? keep : commit)(event),
    blur: finish,
  }
}
