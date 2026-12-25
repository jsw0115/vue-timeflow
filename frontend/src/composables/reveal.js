// 저장·삭제의 결과 문구를 보이는 곳까지 옮긴다. 긴 창의 아래쪽에 생기면 누른 자리에서는 아무 일도 없어 보인다.
import { nextTick } from 'vue'

/** note는 요소나 컴포넌트의 ref다. 누른 결과일 때만 부른다. 키보드 포커스는 옮기지 않는다. */
export async function reveal(note) {
  await nextTick()
  ;(note.value?.$el ?? note.value)?.scrollIntoView({ block: 'nearest' })
}
