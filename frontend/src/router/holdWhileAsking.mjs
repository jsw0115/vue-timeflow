// 브라우저의 뒤로·앞으로를 처리하는 동안(떠나도 되는지 묻기 전의 기다림 포함) 더 누른 것은 되돌린다. 버리면 처음 누른 곳으로 주소와 화면이 함께 간다(IMP-080 ⑯).
// 라우터에 넘기면 앞 이동이 거절로 끝나 주소만 한 칸 되돌아가고, 화면은 뒤의 이동을 따라간다.
import { confirmState } from '../design-system/components/tbConfirm.js'

export function holdWhileAsking(router) {
  const { history } = router.options
  const { listen } = history
  // 라우터에 마지막으로 넘긴 뒤로·앞으로의 기록 위치와 가려는 곳. pending은 그 이동이 아직 끝나지 않았는가
  let held, pending = false
  history.listen = (callback) => listen((to, from, info) => {
    // 끝난 것으로 셌어도 확인이 떠 있고 주소와 화면이 다르면 아직 묻는 중이다(같은 곳으로 가던 링크가 거절로 먼저 끝난 때)
    const asking = confirmState.open && router.resolve(from).fullPath !== router.currentRoute.value.fullPath
    // delta가 없으면 주소를 직접 고친 것이라 막지 않는다
    if (!info.delta || !held || !(pending || asking)) {
      if (info.delta) {
        held = { position: window.history.state.position, path: router.resolve(to).fullPath }
        pending = true
      }
      return callback(to, from, info)
    }
    const off = held.position - window.history.state.position
    // false: 라우터는 이 되돌림을 듣지 않는다
    if (off) history.go(off, false)
  })
  // 다른 곳으로 가던 이동이 거절된 것은 붙든 이동의 끝이 아니다. 돌려보낸 이동은 redirectedFrom이 처음 가려던 곳이다
  const settle = (to, failed) => { if (!failed || (to.redirectedFrom ?? to).fullPath === held?.path) pending = false }
  router.afterEach((to, _from, failure) => settle(to, failure))
  // 듣는 곳이 생기면 라우터가 오류를 콘솔에 남기지 않는다
  router.onError((error, to) => { settle(to, true); console.error(error) })
}
