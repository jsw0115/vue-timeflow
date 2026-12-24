// 계정의 모든 로그인을 서버에서 끊고, 끊었다는 답을 받은 뒤에만 이 기기를 로그아웃한다. 진행 상태와 실패는 화면을 떠나도 여기 남는다.
import { reactive, watch } from 'vue'
import { apiRequest } from './apiRequest.js'
import { logout, session, sessionNotice } from './session.js'

const ENDED = '모든 기기에서 로그아웃됐는지 알 수 없어요. 다시 로그인한 뒤 한 번 더 눌러 주세요.'
/** busy는 보내는 중이다. failure는 끊지 못했다는 안내로, 보안 · 계정 화면(SignOutSection)이나 그 밖의 화면의 세션 안내 줄(App.vue) 한 곳에만 보인다. */
export const everywhere = reactive({ busy: false, failure: '' })
// 답을 기다리는 요청과 그것을 누른 계정
let pending = null

/** 이 기기까지 로그아웃했으면 true다. 아니면 everywhere.failure에 안내를 남긴다. 그사이 다른 계정으로 바뀌었으면 아무것도 남기지 않는다. clear는 지우고 로그아웃할 때 지우는 함수다. */
export async function logoutEverywhere(clear) {
  const mine = pending = { owner: session.userId }
  Object.assign(everywhere, { busy: true, failure: '' })
  let failure = ENDED
  try {
    if (mine.owner) { await apiRequest('/api/user/sessions', { method: 'DELETE' }); failure = '' }
  } catch (error) {
    // 시간 초과와 5xx는 서버가 끊었는지 모른다. 이미 끊겼어도 다시 눌러서 잃을 것은 없다
    if (session.userId) failure = error.status >= 500 && !error.notApplied ? '모든 기기에서 로그아웃됐는지 알 수 없어요. 잠시 뒤 다시 시도해 주세요.' : '모든 기기에서 로그아웃하지 못했어요. 연결을 확인하고 다시 시도해 주세요.'
  }
  if (mine !== pending) return false
  pending = null
  if (!failure && session.userId) {
    // 지우기는 지금 계정으로 시작만 한다. 기다리는 사이 다른 요청이 401을 받으면 로그인이 만료됐다고 알리게 된다
    const cleared = clear?.()
    await logout().catch(() => { /* 서버의 토큰은 이미 끊겼고, 이 기기의 것은 logout의 finally가 지웠다 */ })
    await cleared?.catch(() => { /* 지우지 못해도 로그아웃은 끝났다 */ })
  }
  // 로그인이 끝난 때의 안내는 "로그인이 끝났어요" 자리에 대신 보인다
  sessionNotice.ended = failure === ENDED
  Object.assign(everywhere, { busy: false, failure })
  return !failure
}

// 바로(sync) 맞춰, 앞 계정의 것이 다음 계정에 한 순간도 보이지 않고 "로그인이 끝났어요"가 먼저 나왔다 바뀌지도 않게 한다
watch(() => session.userId, (userId) => {
  if (userId && userId !== pending?.owner) { pending = null; everywhere.busy = false }
  everywhere.failure = !userId && pending ? ENDED : ''
}, { flush: 'sync' })
