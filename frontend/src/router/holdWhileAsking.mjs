// 나가기를 묻는 동안 더 누른 브라우저의 뒤로·앞으로는 되돌린다. 버리면 처음 물은 곳으로 주소와 화면이 함께 간다(IMP-080 ⑯).
// 라우터에 넘기면 확인이 새로 열리며 앞 이동이 거절로 끝나 주소만 한 칸 되돌아간다.
import { confirmState } from '../design-system/components/tbConfirm.js'

export function holdWhileAsking(router) {
  const { history } = router.options
  const { listen } = history
  // 붙들고 있는 확인과, 그 확인을 연 이동의 기록 위치
  let asking, held
  history.listen = (callback) => listen((to, from, info) => {
    const open = confirmState.resolve
    if (!open || open !== asking) {
      // 주소와 화면이 다르면 앞의 뒤로·앞으로를 묻는 중이다. 둘이 같을 때 열린 확인(삭제 등)은 이동을 막지 않는다
      if (!open || !info.delta || router.resolve(from).fullPath === router.currentRoute.value.fullPath) return callback(to, from, info)
      asking = open
      held = window.history.state.position - info.delta
    }
    const off = held - window.history.state.position
    // false: 라우터는 이 되돌림을 듣지 않는다
    if (off) history.go(off, false)
  })
}
