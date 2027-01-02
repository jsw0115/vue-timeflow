// 타임라인 상자의 몸짓: 두 손가락 핀치와 Ctrl+휠 확대(DEC-378). 상자를 마운트할 때 듣기 시작한다.
import { onBeforeUnmount, onMounted } from 'vue'

const apart = ([a, b]) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)

export function useTimelineGestures({ scroller, zoomBy }) {
  let pinch = null, wheeled = -Infinity

  function touchstart(event) {
    if (event.touches.length >= 2) pinch = { distance: apart(event.touches) }
  }
  function touchmove(event) {
    if (!pinch || event.touches.length < 2) return
    event.preventDefault()
    const distance = apart(event.touches), ratio = distance / pinch.distance
    if (ratio < 1.25 && ratio > 0.8) return
    pinch.distance = distance
    zoomBy(ratio > 1 ? 1 : -1, (event.touches[0].clientY + event.touches[1].clientY) / 2)
  }
  function touchend(event) {
    if (!pinch) return
    // 핀치를 마친 손가락이 누름이 되지 않게 한다
    event.preventDefault?.()
    if (!event.touches.length) pinch = null
  }
  // 트랙패드 핀치도 Ctrl+휠로 온다. 이어지는 휠은 200ms에 한 단계다
  function wheel(event) {
    if (!event.ctrlKey) return
    event.preventDefault()
    if (!event.deltaY || event.timeStamp - wheeled < 200) return
    wheeled = event.timeStamp
    zoomBy(event.deltaY < 0 ? 1 : -1, event.clientY)
  }

  const LISTEN = { touchstart, touchmove, touchend, touchcancel: touchend, wheel }
  let box = null
  onMounted(() => {
    box = scroller.value
    for (const [name, run] of Object.entries(LISTEN)) box.addEventListener(name, run, { passive: false })
  })
  onBeforeUnmount(() => { for (const [name, run] of Object.entries(LISTEN)) box?.removeEventListener(name, run) })
}
