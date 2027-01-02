// 계정의 모든 로그인을 서버에서 끊고, 끊었다는 답을 받은 뒤에만 이 기기를 로그아웃한다. 진행 상태와 실패는 화면을 떠나도 여기 남는다.
import { reactive, watch } from 'vue'
import { apiRequest } from './apiRequest.js'
import { discardKept } from './keptDrafts.mjs'
import { announceSignOut, logout, session, sessionNotice } from './session.js'

const UNKNOWN = '모든 기기에서 로그아웃됐는지 알 수 없어요. 잠시 뒤 다시 시도해 주세요.'
const ENDED = '모든 기기에서 로그아웃됐는지 알 수 없어요. 다시 로그인한 뒤 한 번 더 눌러 주세요.'
const KEPT = '로그아웃했지만 보내지 않은 기록을 이 기기에서 지우지 못했어요.'
/** busy는 보내는 중이다. failure는 끊지 못했거나 기록을 지우지 못했다는 안내로, 보안 · 계정 화면(SignOutSection)이나 그 밖의 화면의 세션 안내 줄(App.vue) 한 곳에만 보인다. */
export const everywhere = reactive({ busy: false, failure: '' })
// 답을 기다리는 요청과 그것을 누른 계정
let pending = null
// 서버의 답이 아직 오지 않은 요청 모두. 새로 로그인해 pending에서 빠진 것도 남는다
const unanswered = new Set()

/** 이 기기까지 로그아웃했으면 true다. 알릴 것이 있으면 everywhere.failure에 남긴다. 그사이 새로 로그인했으면 그 로그인도 안내도 건드리지 않고 false다. clear(계정)는 지우고 로그아웃할 때 지우는 함수다. owner는 누른 계정으로, 보내기 전에 로그인이 끝났으면 부르는 쪽이 준다. */
export async function logoutEverywhere(clear, owner = session.userId) {
  const mine = pending = { owner, back: false }
  unanswered.add(mine)
  Object.assign(everywhere, { busy: true, failure: '' })
  let failure = ENDED
  try {
    if (session.userId) { await apiRequest('/api/user/sessions', { method: 'DELETE' }); failure = '' }
  } catch (error) {
    // 시간 초과와 5xx는 서버가 끊었는지 모른다. 이미 끊겼어도 다시 눌러서 잃을 것은 없다
    // 4xx는 서버의 거절이라 연결 이야기를 하지 않는다. notApplied는 보내기 전에 멈춘 것이다
    const refused = error.status >= 400 && error.status < 500 && !error.notApplied
    if (session.userId) failure = refused ? '모든 기기에서 로그아웃하지 못했어요. 잠시 뒤 다시 시도해 주세요.' : error.status >= 500 && !error.notApplied ? UNKNOWN : '모든 기기에서 로그아웃하지 못했어요. 연결을 확인하고 다시 시도해 주세요.'
  }
  unanswered.delete(mine)
  // 스스로 로그아웃한 것이라, 답보다 로그인이 먼저 끝나며 보관한 글도 남기지 않는다(DEC-343)
  const ended = !session.userId && !mine.back
  if (ended) discardKept(mine.owner)
  const replaced = mine !== pending, done = !failure
  if (!replaced) pending = null
  // 같은 계정으로 다시 로그인한 적이 있으면 그 뒤에 쓴 기록까지 지우게 되므로, 지금은 그 계정이 아니어도 지우지 않는다
  else if (!done || mine.back || session.userId === mine.owner) return false
  if (done) {
    if (ended && !replaced) announceSignOut(mine.owner)
    // 지우기는 시작만 한다. 기다리는 사이 다른 요청이 401을 받으면 로그인이 만료됐다고 알리게 된다
    const cleared = clear?.(mine.owner).then(() => '', () => KEPT)
    if (!replaced && session.userId) await logout().catch(() => { /* 서버의 토큰은 이미 끊겼고, 이 기기의 것은 logout의 finally가 지웠다 */ })
    failure = await cleared ?? ''
    if (replaced || session.userId) return false
  }
  // 로그인이 끝난 때의 안내는 "로그인이 끝났어요" 자리에 대신 보인다
  sessionNotice.ended = Boolean(failure) && !session.userId
  Object.assign(everywhere, { busy: false, failure })
  return done
}

// 바로(sync) 맞춰, 앞 계정의 것이 다음 계정에 한 순간도 보이지 않고 "로그인이 끝났어요"가 먼저 나왔다 바뀌지도 않게 한다
watch(() => session.userId, (userId) => {
  const mine = pending && (!userId || userId === pending.owner)
  everywhere.failure = !mine ? '' : userId ? UNKNOWN : ENDED
  // 새로 로그인했으면 같은 계정이어도 앞 요청의 답을 더 기다리지 않는다. 늦은 성공이 새 로그인을 끝내지 않게 한다
  if (userId) { pending = null; everywhere.busy = false }
  for (const each of unanswered) if (userId === each.owner) each.back = true
}, { flush: 'sync' })
