// 인증 API의 실제 성공 응답만 반환하고 실패를 사용자에게 전달한다.
import { authorizedFetch, withTimeout } from './session.js'

/** 30초 안에 끝나지 않으면 시간 초과로 던진다. 오래 걸려도 정상인 파일 본문(올리기·백업 확인·복원)과 백업 내려받기, 부르는 쪽이 signal로 직접 끊는 요청은 제한하지 않는다. */
export function apiRequest(path, options = {}) {
  if (options.signal || options.body instanceof FormData || path === '/api/user/data/backup') return send(path, options)
  return withTimeout((signal) => send(path, { ...options, signal }), options.method)
}

async function send(path, options) {
  const response = await authorizedFetch(path, options)
  // 삭제처럼 본문 없이 끝나는 성공 응답(204)은 null을 돌려준다
  if (response.status === 204) return null
  const payload = await response.json().catch(() => null)
  if (!response.ok || payload?.success !== true) {
    const error = new Error(payload?.message || '서버 응답을 확인하지 못했습니다. 연결 상태를 확인하고 다시 시도해주세요.')
    error.status = response.status
    throw error
  }
  return payload.data
}
