// 전역 단축키 판정: `/`·⌘K·Ctrl+K는 검색, N은 만들기, R은 기록(IA 3-1·3-2·3-4). 입력 중·조합 중·다른 수식키 조합이면 null이다.
const LETTERS = { n: 'create', r: 'record' }

/** @returns {'search'|'create'|'record'|null} */
export function shortcutFor({ key, code, metaKey, ctrlKey, altKey, isComposing, target } = {}) {
  if (isComposing || !key) return null
  const tag = target?.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) return null
  // 한글 입력 상태에서는 key가 자모(ㅜ·ㄱ)로 온다. 그때만 자판 자리(code)로 읽는다
  const letter = (/^[\u3131-\u318e]$/.test(key) && /^Key[A-Z]$/.test(code ?? '') ? code.slice(3) : key).toLowerCase()
  if (metaKey || ctrlKey) return !altKey && letter === 'k' ? 'search' : null
  if (altKey) return null
  if (key === '/') return 'search'
  return LETTERS[letter] ?? null
}
