// 드로어·대화상자 같은 오버레이의 포커스 가두기, 바깥 숨김(aria-hidden), 닫힐 때 포커스 복귀, 겹침 스택을 한곳에서 맡는다.
import { nextTick, onScopeDispose, watch } from 'vue'

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]):not([type=hidden]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])'

/** 끝에서 처음으로 도는 다음 포커스 위치. 목록이 비면 -1, current가 -1이면 앞으로는 0, 뒤로는 마지막이다. */
export function nextFocusIndex(count, current, backwards) {
  if (count <= 0) return -1
  if (current < 0) return backwards ? count - 1 : 0
  return (current + (backwards ? -1 : 1) + count) % count
}

// 겹친 오버레이가 같은 요소를 함께 숨긴다. 처음 숨긴 쪽의 이전 값만 기억하고 마지막으로 푸는 쪽이 되돌려서, 닫는 순서와 상관없이 원래 값이 돌아온다
const hiddenBy = new WeakMap()

/** container부터 root 바로 아래까지 올라가며 각 조상의 형제에 aria-hidden을 달고, 이전 값을 되돌리는 함수를 돌려준다. */
export function hideOutside(container, root = document.body) {
  const mine = []
  for (let node = container; node && node !== root && node.parentElement; node = node.parentElement) {
    for (const sibling of Array.from(node.parentElement.children)) {
      if (sibling === node) continue
      const held = hiddenBy.get(sibling)
      if (held) held.count += 1
      else hiddenBy.set(sibling, { prev: sibling.getAttribute('aria-hidden'), count: 1 })
      sibling.setAttribute('aria-hidden', 'true')
      mine.push(sibling)
    }
  }
  let done = false
  return () => {
    if (done) return
    done = true
    for (const el of mine) {
      const held = hiddenBy.get(el)
      if (!held || --held.count > 0) continue
      hiddenBy.delete(el)
      held.prev === null ? el.removeAttribute('aria-hidden') : el.setAttribute('aria-hidden', held.prev)
    }
  }
}

// 열린 겹침. 끝이 맨 위다(Array.prototype.at은 Safari 15.4부터라 쓰지 않는다, D13)
const stack = []
const top = () => stack[stack.length - 1]

/** 열린 겹침 스택에 올린다. 돌려준 함수는 스택에서 뺀다(여러 번 불러도 된다). */
export function registerOverlay(onClose) {
  const entry = { onClose }
  stack.push(entry)
  return () => { const i = stack.indexOf(entry); if (i >= 0) stack.splice(i, 1) }
}

/** 맨 위 겹침의 onClose를 부르고 true를 돌려준다. 열린 겹침이 없으면 false다.
 * 앱의 Android 뒤로 가기(shell/backButton.js)가 부른다. 묻거나 저장 중이라 닫히지 않아도 true라서, 뒤 화면으로 넘어가지 않는다. */
export function closeTopOverlay() {
  const entry = top()
  if (!entry) return false
  entry.onClose?.()
  return true
}

/** 열린 겹침이 하나라도 있는지(전역 단축키가 겹침 위에서 동작하지 않게). */
export const hasOpenOverlay = () => stack.length > 0

/**
 * 겹침을 연 버튼이 저장·삭제로 사라지면 목록의 다음 항목, 없으면 마지막 항목, 그것도 없으면 fallback으로 보낸다(DESIGN.md Overlays).
 * 겹침을 여는 순간(포커스가 연 버튼에 있을 때) 부르고, 돌려준 함수는 저장과 다시 불러오기가 끝난 뒤 부른다.
 * 같은 대상이 자리만 옮겼으면 same 선택자로 알려 준다. 포커스가 살아 있거나 목록 밖에서 열었으면 아무것도 하지 않는다.
 */
// 표와 목록처럼 같은 버튼이 두 벌이면 화면에 보이는 것만 센다(숨은 버튼은 포커스를 받지 않는다)
const shown = (doc, selector) => Array.from(doc.querySelectorAll(selector)).filter((el) => !el.getClientRects || el.getClientRects().length)
export function listFocus(selector, fallback, doc = globalThis.document) {
  // 문서가 없는 서버 렌더(시험)에서 창을 열면 아무것도 잡지 않는다
  const index = doc ? shown(doc, selector).indexOf(doc.activeElement) : -1
  return async (same) => {
    await nextTick()
    if (index < 0 || doc.activeElement !== doc.body) return
    const items = shown(doc, selector)
    const target = (same && shown(doc, same)[0]) || items[Math.min(index, items.length - 1)] || doc.querySelector(fallback)
    target?.focus()
  }
}

// 열려 있는 겹침 수. 하나라도 있으면 뒤 화면의 스크롤을 막는다(styles.css의 html[data-overlay-open])
let locks = 0
function lockScroll(doc, by) {
  locks += by
  doc.documentElement?.toggleAttribute?.('data-overlay-open', locks > 0)
}

/**
 * open과 container가 모두 참일 때 활성화한다(마운트 때 이미 열린 오버레이도 DOM이 생긴 뒤 켜진다).
 * 키 처리는 document에 붙인다. 빈 영역을 눌러 포커스가 body로 가도 Esc·Tab이 오버레이를 벗어나지 않게 하려는 것이다.
 * 겹쳐 열리면 Esc·Tab·focusin은 맨 위 겹침만 처리한다.
 */
export function useOverlayFocus(open, container, { onClose, returnTo } = {}) {
  let restore = null, unregister = null, close = null, previous = null
  function activate(el) {
    const doc = document
    previous = doc.activeElement
    // 겹침마다 새 함수라 맨 위인지 이것으로 가린다
    const mine = () => onClose?.()
    close = mine
    // 포커스를 옮기기 전에 맨 위가 된다. 아래 겹침의 focusin이 이 포커스 이동을 되돌리지 않게
    unregister = registerOverlay(mine)
    const isTop = () => top()?.onClose === mine
    const items = () => Array.from(el.querySelectorAll(FOCUSABLE)).filter((n) => n.getClientRects().length > 0)
    const focusFirst = () => {
      // 정해 둔 첫 포커스(시트 제목 tabindex=-1, 파괴적 확인의 취소 버튼)가 먼저다. 제목은 FOCUSABLE 목록에 없어 따로 찾는다(PLATFORM 4-6)
      const marked = el.querySelector?.('[data-initial-focus]')
      if (marked) { marked.focus(); return }
      const list = items()
      // <dialog>가 해 주던 autofocus를 대신한다(검색 입력칸 등)
      const first = list.find((n) => n.hasAttribute?.('autofocus')) ?? list[0]
      if (!first) el.setAttribute('tabindex', '-1')
      ;(first ?? el).focus()
    }
    // 포커스를 안으로 옮긴 뒤에 바깥을 숨긴다(숨겨진 조상 안에 포커스가 남지 않게)
    focusFirst()
    const unhide = hideOutside(el)
    lockScroll(doc, 1)
    const onKeydown = (e) => {
      // 안쪽 위젯(멘션 목록 등)이 이미 처리한 키는 두고, 한글 조합 중 Esc는 조합 취소로 둔다
      if (!isTop() || e.defaultPrevented) return
      if (e.key === 'Escape') { if (!e.isComposing) mine(); return }
      if (e.key !== 'Tab') return
      e.preventDefault()
      const list = items()
      if (!list.length) { el.focus(); return }
      const at = doc.activeElement
      let current = el.contains(at) ? list.indexOf(at) : -1
      // 비교 화면 제목처럼 탭 순서에 없는 요소(tabindex=-1)에 있으면 문서 순서로 이어 간다. 2는 DOCUMENT_POSITION_PRECEDING
      if (current < 0 && el.contains(at)) current = list.filter((n) => at.compareDocumentPosition(n) & 2).length - (e.shiftKey ? 0 : 1)
      list[nextFocusIndex(list.length, current, e.shiftKey)].focus()
    }
    const onFocusin = (e) => { if (isTop() && !el.contains(e.target)) focusFirst() }
    doc.addEventListener('keydown', onKeydown)
    doc.addEventListener('focusin', onFocusin)
    restore = () => {
      doc.removeEventListener('keydown', onKeydown)
      doc.removeEventListener('focusin', onFocusin)
      unhide()
      lockScroll(doc, -1)
    }
  }
  // 닫힐 때와 스코프가 끝날 때(경로 이동 언마운트) 모두 이것 하나로 푼다
  function release() {
    // 맨 위가 아닌 겹침이 먼저 닫히면 포커스는 위 겹침에 그대로 둔다
    const returnFocus = restore !== null && top()?.onClose === close
    restore?.()
    unregister?.()
    restore = unregister = close = null
    if (returnFocus) (returnTo?.value ?? previous)?.focus?.()
  }
  watch([open, container], ([isOpen, el]) => {
    release()
    if (isOpen && el) activate(el)
  }, { immediate: true, flush: 'post' })
  onScopeDispose(release)
}
