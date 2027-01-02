// 타임라인 상자의 몸짓: 마우스·펜 끌기와 길이 조절, 터치 길게 누르기(DEC-376), 두 손가락 핀치와 Ctrl+휠 확대(DEC-378).
import { onBeforeUnmount, onMounted, shallowRef } from 'vue'
import { moveSpan, resizeSpan } from './timelineEdit.mjs'

const apart = ([a, b]) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)
// 집기까지의 거리, 자동 스크롤이 시작되는 가장자리와 한 번에 옮기는 양(px)
const GRAB = 4, EDGE = 32, SPEED = 8
// 터치는 이만큼 누르고 있어야 집는다. 그 전에 SLOP보다 움직이면 스크롤이다
const HOLD = 400, SLOP = 8

/**
 * find(key)는 { plan, start, end, handles, onlyDay }, range()는 보이는 분 범위 { from, to }다.
 * 놓으면 drop(집을 때의 plan, { start, end })를 한 번 부른다. preview는 끄는 동안의 { key, start, end }다.
 */
export function useTimelineGestures({ scroller, body, range, find, drop, zoomBy }) {
  const preview = shallowRef(null)
  let grip = null, pinch = null, wheeled = -Infinity, scrolling = null, holding = null, ignoring = false

  // 끌기·핀치에 이어 오는 click 한 번을 버린다
  function ignoreClick() { ignoring = true; setTimeout(() => { ignoring = false }, 0) }
  function minuteAt(clientY) {
    const rect = body.value.getBoundingClientRect(), { from, to } = range()
    return from + ((clientY - rect.top) / rect.height) * (to - from)
  }
  function spanNow() {
    const { mode, base, onlyDay } = grip, delta = minuteAt(grip.y) - grip.at
    return (mode === 'move' ? moveSpan(base, base.start + delta, range(), onlyDay) : resizeSpan(base, mode, base[mode] + delta, range())) ?? base
  }
  const follow = () => { if (grip?.active && !grip.cancelled) preview.value = { key: grip.key, ...spanNow() } }
  function autoScroll() {
    // 끄는 계획이 목록에서 사라지면 touchend가 상자에 오지 않는다
    if (!find(grip.key)) return cancel()
    const el = scroller.value, rect = el.getBoundingClientRect()
    // 가장자리에서 집기만 한 것과 안쪽으로 끄는 것은 스크롤이 아니다. 터치는 누르는 동안의 흔들림(SLOP)까지 뺀다
    const moved = grip.y - grip.y0, toward = grip.touch ? SLOP + 1 : GRAB
    const step = grip.y < rect.top + EDGE && moved <= -toward ? -SPEED : grip.y > rect.bottom - EDGE && moved >= toward ? SPEED : 0
    if (!step) return
    el.scrollTop += step
    follow()
  }
  function take(key, mode, point) {
    const info = find(key)
    if (!info?.handles?.[mode]) return null
    return { key, mode, plan: info.plan, base: { start: info.start, end: info.end }, onlyDay: info.onlyDay, pointer: point.pointerId, type: point.pointerType, x: point.clientX, y: point.clientY, y0: point.clientY, at: minuteAt(point.clientY), active: false, cancelled: false }
  }
  function activate() { grip.active = true; scrolling = setInterval(autoScroll, 16); follow() }
  function halt() { clearTimeout(holding); clearInterval(scrolling); preview.value = null }
  /** 저장 없이 끝낸다 */
  function cancel() {
    if (!grip) return
    if (grip.active) ignoreClick()
    if (!grip.touch) for (const [name, run] of Object.entries(WINDOW)) window.removeEventListener(name, run, true)
    halt()
    grip = null
  }
  /** 누르고 있는 채로 그만둔다. 놓을 때의 click까지 버려야 해서 손을 뗄 때까지 남겨 둔다 */
  function abandon() {
    if (!grip?.active) return cancel()
    grip.cancelled = true
    halt()
  }
  function release(point) {
    if (!grip) return
    const { active, cancelled, plan, base } = grip
    let span = null
    if (active && !cancelled) {
      grip.y = point.clientY
      // 제자리(4px 미만)에 놓으면 칸 밖의 시각도 그대로 둔다
      const height = body.value.getBoundingClientRect().height, { from, to } = range()
      if (Math.abs(minuteAt(grip.y) - grip.at) * height / (to - from) >= GRAB) span = spanNow()
    }
    cancel()
    if (span && (span.start !== base.start || span.end !== base.end)) drop(plan, span)
  }

  // 집은 포인터만 따른다. 펜을 쓰는 동안의 손바닥이나 다른 마우스는 끌기를 바꾸거나 끝내지 않는다
  const mine = (event) => grip?.pointer === event.pointerId
  const WINDOW = {
    pointermove(event) {
      if (!grip || !mine(event)) return
      // 버튼을 뗀 채 움직이면 놓기를 못 받은 것이다
      if (event.buttons === 0) return cancel()
      if (grip.cancelled) return
      grip.y = event.clientY
      if (!grip.active) {
        if (Math.hypot(event.clientX - grip.x, event.clientY - grip.y0) >= GRAB) activate()
        return
      }
      event.preventDefault()
      follow()
    },
    pointerup(event) { if (mine(event)) release(event) },
    pointercancel(event) { if (mine(event)) cancel() },
    keydown(event) {
      if (event.key !== 'Escape' || !grip?.active) return
      event.preventDefault()
      event.stopPropagation()
      abandon()
    },
  }

  /** 마우스·펜으로 블록(mode 'move')이나 손잡이('start'·'end')를 누른다. 터치는 길게 누르기가 맡는다 */
  function grab(event, key, mode) {
    // 떼는 신호를 못 받은 펜은 다시 대면 새 번호로 온다
    if (grip && grip.type === event.pointerType && !mine(event)) cancel()
    if (grip || event.pointerType === 'touch' || event.button) return
    ignoring = false
    grip = take(key, mode, event)
    if (grip) for (const [name, run] of Object.entries(WINDOW)) window.addEventListener(name, run, true)
  }

  /** 터치로 블록을 누른다. 옮기기만 하고 길이는 시트에서 바꾼다 */
  function hold(event, key) {
    if (event.touches.length !== 1) return
    // 요소가 사라지면 touchend가 오지 않을 수 있다. 새 손가락 하나는 앞 집기가 끝났다는 뜻이다
    if (grip?.touch) cancel()
    if (grip) return
    ignoring = false
    const held = take(key, 'move', event.touches[0])
    if (!held) return
    grip = { ...held, touch: true }
    holding = setTimeout(activate, HOLD)
  }
  // 누르고 있을 때 뜨는 메뉴는 집기를 가로챈다
  function contextmenu(event) { if (grip?.touch) event.preventDefault() }

  function touchstart(event) {
    if (event.touches.length >= 2) { cancel(); pinch = { distance: apart(event.touches) } }
  }
  function touchmove(event) {
    if (grip?.touch) {
      const point = event.touches[0]
      if (grip.active) {
        // 집은 뒤에만 스크롤을 막는다
        event.preventDefault()
        grip.x = point.clientX
        grip.y = point.clientY
        follow()
      } else if (Math.hypot(point.clientX - grip.x, point.clientY - grip.y0) > SLOP) cancel()
      return
    }
    if (!pinch || event.touches.length < 2) return
    event.preventDefault()
    const distance = apart(event.touches), ratio = distance / pinch.distance
    if (ratio < 1.25 && ratio > 0.8) return
    pinch.distance = distance
    zoomBy(ratio > 1 ? 1 : -1, (event.touches[0].clientY + event.touches[1].clientY) / 2)
  }
  function touchend(event) {
    if (grip?.touch) {
      // 집었다 놓은 손가락은 누름이 아니다
      if (grip.active) event.preventDefault()
      release({ clientY: grip.y })
      return
    }
    if (!pinch) return
    // 핀치를 마친 손가락이 누름이 되지 않게 한다
    event.preventDefault?.()
    if (!event.touches.length) { pinch = null; ignoreClick() }
  }
  // 트랙패드 핀치도 Ctrl+휠로 온다. 이어지는 휠은 200ms에 한 단계다
  function touchcancel(event) {
    if (grip?.touch) cancel()
    else touchend(event)
  }
  function wheel(event) {
    if (!event.ctrlKey) return
    event.preventDefault()
    if (grip?.active || !event.deltaY || event.timeStamp - wheeled < 200) return
    wheeled = event.timeStamp
    zoomBy(event.deltaY < 0 ? 1 : -1, event.clientY)
  }

  const BOX = { touchstart, touchmove, touchend, touchcancel, wheel, scroll: follow }
  let box = null
  onMounted(() => {
    box = scroller.value
    for (const [name, run] of Object.entries(BOX)) box.addEventListener(name, run, { passive: false })
  })
  onBeforeUnmount(() => {
    cancel()
    for (const [name, run] of Object.entries(BOX)) box?.removeEventListener(name, run)
  })

  return { preview, grab, hold, contextmenu, abandon, ignores: () => ignoring }
}
