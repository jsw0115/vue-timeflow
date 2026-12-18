// window.confirm() 대신 부르는 확인 함수(COMPONENT_SPECIFICATION 6-2). 상태는 RootApp.vue의 TbConfirmHost 하나가 TbDialog로 그린다.
import { reactive } from 'vue'

export const confirmState = reactive({ open: false, opts: null, resolve: null })

/**
 * 확인을 누르면 true, 취소·Esc·스크림(기본 tone만, 파괴적이면 스크림은 무시)·경로 이동·호스트가 사라지면 false로 끝난다.
 * 열려 있는 동안 다시 부르면 앞의 확인은 false로 끝내고 새 확인을 연다(두 번 누른 삭제가 두 번 묻거나 두 번 지우지 않게).
 */
export function tbConfirm(opts) {
  confirmState.resolve?.(false)
  return new Promise((done) => {
    // 한 번만 듣는다. 끝난 확인의 resolve를 늦게 불러도 새로 열린 확인을 닫지 않는다
    const resolve = (value) => {
      if (confirmState.resolve !== resolve) return
      Object.assign(confirmState, { open: false, opts: null, resolve: null })
      done(value === true)
    }
    Object.assign(confirmState, { open: true, opts: { ...opts }, resolve })
  })
}
