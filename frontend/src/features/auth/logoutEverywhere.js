// 계정의 모든 로그인을 서버에서 끊고, 끊었다는 답을 받은 뒤에만 이 기기를 로그아웃한다.
import { apiRequest } from './apiRequest.js'
import { logout, session } from './session.js'

/** 이 기기까지 로그아웃했으면 true. 기다리는 사이 로그인이 끝났거나 계정이 바뀌었으면 건드리지 않고 false다. 끊지 못했으면 화면에 보일 안내를 던진다. */
export async function logoutEverywhere() {
  const owner = session.userId
  try { await apiRequest('/api/user/sessions', { method: 'DELETE' }) } catch (error) {
    if (session.userId !== owner) return false
    // 시간 초과와 5xx는 서버가 끊었는지 모른다. 이미 끊겼어도 다시 눌러서 잃을 것은 없다
    throw new Error(error.status >= 500 && !error.notApplied ? '모든 기기에서 로그아웃됐는지 알 수 없어요. 잠시 뒤 다시 시도해 주세요.' : '모든 기기에서 로그아웃하지 못했어요. 연결을 확인하고 다시 시도해 주세요.')
  }
  if (session.userId !== owner) return false
  await logout().catch(() => { /* 서버의 토큰은 이미 끊겼고, 이 기기의 것은 logout의 finally가 지웠다 */ })
  return true
}
