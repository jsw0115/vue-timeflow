// 로그인한 계정의 언어·테마 사본을 로그인 정보처럼 이 탭에만 둔다. 새로 고칠 때 로그인 전 값이 잠깐 보이지 않게 한다(DEC-104).
import { session } from '../features/auth/session.js'

export function readTabCopy(key) {
  try {
    const copy = JSON.parse(sessionStorage.getItem(key) ?? 'null')
    return copy && session.userId && copy.userId === session.userId ? copy.value : null
  } catch { return null }
}
/** value가 null이면 지운다. */
export function writeTabCopy(key, value) {
  try { value ? sessionStorage.setItem(key, JSON.stringify({ userId: session.userId, value })) : sessionStorage.removeItem(key) } catch { /* 저장할 수 없으면 새로 고칠 때 잠깐 로그인 전 값이 보인다 */ }
}
