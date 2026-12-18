// 드로어·대화상자 같은 오버레이의 포커스 가두기, 바깥 숨김(aria-hidden), 닫힐 때 포커스 복귀를 한곳에서 맡는다.
import { onScopeDispose, watch } from 'vue'

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]):not([type=hidden]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])'

/** 끝에서 처음으로 도는 다음 포커스 위치. 목록이 비면 -1, current가 -1이면 앞으로는 0, 뒤로는 마지막이다. */
export function nextFocusIndex(count, current, backwards) {
  if (count <= 0) return -1
  if (current < 0) return backwards ? count - 1 : 0
  return (current + (backwards ? -1 : 1) + count) % count
}

/** container부터 root 바로 아래까지 올라가며 각 조상의 형제에 aria-hidden을 달고, 이전 값을 되돌리는 함수를 돌려준다. */
export function hideOutside(container, root = document.body) {
  const saved = []
  for (let node = container; node && node !== root && node.parentElement; node = node.parentElement) {
    for (const sibling of Array.from(node.parentElement.children)) {
      if (sibling === node) continue
      saved.push([sibling, sibling.getAttribute('aria-hidden')])
      sibling.setAttribute('aria-hidden', 'true')
    }
  }
  return () => { for (const [el, prev] of saved) prev === null ? el.removeAttribute('aria-hidden') : el.setAttribute('aria-hidden', prev) }
}

/**
 * open과 container가 모두 참일 때 활성화한다(마운트 때 이미 열린 오버레이도 DOM이 생긴 뒤 켜진다).
 * 키 처리는 document에 붙인다. 빈 영역을 눌러 포커스가 body로 가도 Esc·Tab이 오버레이를 벗어나지 않게 하려는 것이다.
 */
export function useOverlayFocus(open, container, { onClose, returnTo } = {}) {
  let deactivate = null
  function activate(el) {
    const previous = document.activeElement
    const items = () => Array.from(el.querySelectorAll(FOCUSABLE)).filter((n) => n.getClientRects().length > 0)
    const focusFirst = () => {
      const first = items()[0]
      if (!first) el.setAttribute('tabindex', '-1')
      ;(first ?? el).focus()
    }
    // 포커스를 안으로 옮긴 뒤에 바깥을 숨긴다(숨겨진 조상 안에 포커스가 남지 않게)
    focusFirst()
    const restore = hideOutside(el)
    const onKeydown = (e) => {
      if (e.key === 'Escape') { onClose?.(); return }
      if (e.key !== 'Tab') return
      e.preventDefault()
      const list = items()
      if (!list.length) { el.focus(); return }
      const inside = el.contains(document.activeElement)
      list[nextFocusIndex(list.length, inside ? list.indexOf(document.activeElement) : -1, e.shiftKey)].focus()
    }
    const onFocusin = (e) => { if (!el.contains(e.target)) focusFirst() }
    document.addEventListener('keydown', onKeydown)
    document.addEventListener('focusin', onFocusin)
    return () => {
      document.removeEventListener('keydown', onKeydown)
      document.removeEventListener('focusin', onFocusin)
      restore()
      ;(returnTo?.value ?? previous)?.focus?.()
    }
  }
  watch([open, container], ([isOpen, el]) => {
    deactivate?.()
    deactivate = isOpen && el ? activate(el) : null
  }, { immediate: true, flush: 'post' })
  onScopeDispose(() => { deactivate?.(); deactivate = null })
}
