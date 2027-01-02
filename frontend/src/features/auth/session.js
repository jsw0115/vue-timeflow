import { reactive } from 'vue'
import { apiEndpoint } from './apiEndpoint.mjs'
import { onDesktop, readLogin, writeLogin } from './appSession.js'
import { collectKept, discardKept, keptAccount } from './keptDrafts.mjs'
import { CODE_REFUSALS } from './twoFactor.mjs'

const key = 'timeflow.session.v1'
// 앱은 끄면 sessionStorage가 지워지고, Android 웹뷰는 그것도 파일로 남긴다. 그래서 보안 저장소만 쓴다
export const inApp = Boolean(globalThis.Capacitor?.isNativePlatform?.())
export { onDesktop }
/** 앱을 껐다 켜도 로그인이 남는가. 데스크톱은 주 프로세스만 알아 저장된 로그인을 읽을 때 정한다 */
export let keepsLogin = inApp
function restore() {
  if (inApp || onDesktop) return {} // drawSignedIn이 읽는다
  try { return JSON.parse(sessionStorage.getItem(key) || 'null') || {} } catch { return {} }
}
export const session = reactive(restore())
keptAccount(session.userId)
/** 서버가 세션을 끝냈을 때(정지·강제 로그아웃·refresh 만료) 화면에 알리기 위한 표시. 사용자가 로그아웃하면 켜지 않는다(BUG-015) */
// lostBoard: 묻지 못하고 로그인이 끝나거나 계정이 바뀌어 저장하지 못한 캔버스 변경이 사라졌다(store/canvas가 계정이 바뀔 때마다 켜고 끈다). 내용은 남기지 않는다(IMP-046, DEC-103)
// lostDraft: 같은 일로 저장하지 않은 업무일지·업무 리포트 내용이 사라졌다. 로그아웃된 뒤 다시 로그인하면 끈다
// changeUnknown: 비밀번호 변경의 결과를 모르는 채 로그인이 끝났다. 스스로 로그아웃했거나 다시 로그인하면 끈다
export const sessionNotice = reactive({ ended: false, lostBoard: false, lostDraft: false, changeUnknown: false })
/** 이 창의 로그아웃 단추로 끝내는 중인가. 저장하지 못한 변경은 단추를 누를 때 이미 물었다. */
export const ownSignOut = { active: false }
let refreshing
// 진행 중인 로그아웃. 그동안의 갱신 거절은 로그인 만료로 알리지 않는다. 토큰은 endSession이 폐기하고 지운다
let ending = null
// 되살린 저장 로그인을 서버가 아직 받아들이지 않았다. 그때의 거절만 savedRejected를 부른다(DEC-192)
// shortcut: 화면마다의 메모리라 새로 고치거나 다시 연 주 창은 처음부터 센다. 한 실행 전체로 세려면 주 프로세스가 기억해야 한다
let unproven = false, savedRejected
// 적거나 넣은 것이 있으면 옮기지 않는다. 로그인 화면은 앱 셸 밖이라 작성 중인 창이 묻지 않고 사라진다
// click·Enter는 눌러서 채울 수 있는 곳(색 견본·요일 단추, #태그 추천 고르기)인 폼·창·태그 입력기 안만 본다
for (const type of ['input', 'change', 'paste', 'drop', 'click', 'keydown']) globalThis.addEventListener?.(type, (event) => {
  if (type === 'keydown' && event.key !== 'Enter') return
  if ((type === 'click' || type === 'keydown') && !event.target?.closest?.('form, [role="dialog"], .tag-input')) return
  unproven = false
}, true)
// 아직 답이 오지 않은, 앞 토큰을 끊는 요청(id → 계정·끝). 같은 계정의 다른 창이 알려 준 것도 둔다(DEC-348). 401을 받은 요청은 갱신하기 전에 이미 끝나, 그 갱신과 서로 기다리다 멈추지 않는다
const changes = new Map()
// 비밀번호 변경의 결과를 모르는 계정. 그 뒤에 새 토큰을 받으면 비운다
let unsure = ''
function began(id, change) { change.done = new Promise((end) => { change.end = end }); changes.set(id, change) }
function finished(id, unknown) {
  const change = changes.get(id)
  if (!change) return
  changes.delete(id)
  clearTimeout(change.timer)
  if (unknown && change.password) unsure = change.userId
  change.end()
}
/** 이 계정의 토큰을 바꾸는 요청이 모두 끝날 때까지 기다린다. 다른 계정의 것은 기다리지 않는다. own이면 이 창이 보낸 것만 본다. */
const settled = (userId, own) => Promise.all([...changes.values()].filter((change) => change.userId === userId && (!own || change.own)).map((change) => change.done))
function show(value) {
  // 화면이 새 계정을 보기 전에 앞 계정의 보관분을 지운다(DEC-343)
  keptAccount(value.userId)
  // 기록 저장소는 userId를 동기로 감시해 바로 목록을 부른다. 토큰을 먼저 넣고 userId를 마지막에 넣어야 첫 요청에 토큰이 실린다.
  // 같은 계정의 토큰 갱신은 userId를 지웠다 다시 넣지 않아 목록을 비우고 다시 부르지 않는다(BUG-003)
  if (value.accessToken !== session.accessToken) unsure = ''
  for (const field of Object.keys(session)) if (!(field in value)) delete session[field]
  const { userId, ...rest } = value, before = session.userId
  Object.assign(session, rest)
  if ('userId' in value) session.userId = userId
  if (userId) sessionNotice.ended = sessionNotice.changeUnknown = false
  if (userId && !before) sessionNotice.lostDraft = false
}
/** 앱에서는 보안 저장소에 다 쓰면 끝나는 promise를 준다. */
function save(value) {
  unproven = false // 새 로그인·새 토큰·로그아웃이면 더는 되살린 로그인이 아니다
  const switched = value.userId !== session.userId
  show(value)
  // 로그아웃을 기다리는 사이 갱신한 토큰은 마지막 저장과 서버 폐기에만 쓰고 기기에 남기지 않는다
  if (inApp || onDesktop) return writeLogin(ending ? {} : value, switched)
  sessionStorage.setItem(key, JSON.stringify(value))
}
export function clearSession() { return save({}) }
export function renameSession(nickname) { return save({ ...session, nickname }) }
// 지난 refresh 토큰은 원문 대신 끝부분(서명)만 둔다
const mark = (token) => String(token).slice(-43)
/** from의 다음 토큰을 저장한다. save의 promise를 준다. 지난 토큰 목록은 뒤처진 창이 물을 때 쓰므로 세션과 함께 둬 새로 고쳐도 남긴다. */
function renew(from, { accessToken, refreshToken }) {
  return save({ ...session, accessToken, refreshToken, prior: [...(session.prior ?? []), mark(from)].slice(-50) })
}
/** 토큰의 계정 버전(av). 읽을 수 없으면 undefined이고, 그러면 어느 쪽도 더 옛것으로 보지 않는다. */
function version(token) {
  try { return JSON.parse(atob(token.split('.')[1].replaceAll('-', '+').replaceAll('_', '/'))).av } catch { return undefined }
}
/** 지금 로그인보다 먼저 발급돼 서버가 이미 끊은 토큰인가(DEC-348). */
const outdated = ({ accessToken }) => version(accessToken) < version(session.accessToken)
// 같은 기기의 다른 창과 같은 출처의 BroadcastChannel로만 로그아웃과 새 토큰을 주고받는다. window.open으로 연 창은
// 토큰이 든 sessionStorage 사본을 따로 갖는다. 로그아웃 알림을 받은 창은 자기 토큰을 서버에서 폐기한 뒤 지운다
const authChannel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('timeflow.auth.v1')
authChannel?.unref?.()
const announce = (userId, from, { accessToken, refreshToken }, how) => authChannel?.postMessage({ type: 'tokens', userId, from, accessToken, refreshToken, ...how })
// 다른 창의 새 토큰을 기다리는 갱신을 깨운다
let heard = () => {}
/** from보다 새로운 토큰을 가진 창이 있는지 묻고, 받거나 ms가 지나면 끝난다. */
function ask(userId, from, ms) {
  authChannel.postMessage({ type: 'ask', userId, from })
  return new Promise((resolve) => { heard = resolve; setTimeout(resolve, ms) })
}
if (authChannel) authChannel.onmessage = ({ data }) => {
  // 로그인이 이미 끝난 창에도 그 계정의 보관분이 남아 있을 수 있어 userId보다 먼저 본다
  if (data?.type === 'logout') discardKept(data.userId)
  // 기다리던 중에 계정을 바꿨어도 끝난 것은 지운다
  if (data?.type === 'changed') finished(data.id, data.unknown)
  // 같은 계정의 창끼리만 주고받는다(IMP-042)
  if (!data?.userId || data.userId !== session.userId) return
  if (data.type === 'logout') endSession().catch(() => {})
  // 보낸 창이 끝을 알리지 못하고 닫혀도 그 요청의 한도까지만 기다린다. 이미 아는 것은 다시 세지 않는다
  else if (data.type === 'changing') changes.has(data.id) || began(data.id, { userId: data.userId, password: data.password, timer: setTimeout(() => finished(data.id, true), REFRESH_LIMIT_MS) })
  // 내가 들고 있던 바로 그 토큰의 다음 것만 받는다. 비밀번호 변경(all)은 이 계정의 앞 토큰을 모두 끊으므로 따로 로그인한 창도 받는다(DEC-174)
  // 관리자의 다시 확인(login)은 이 로그인의 앞 토큰을 모두 끊는다. 그사이 내가 갱신한 토큰도 끊겼으므로, 내 지난 토큰에서 나온 것도 받는다
  else if (data.type === 'tokens' && !outdated(data) && (data.all || data.from === session.refreshToken || (data.login && session.prior?.includes(mark(data.from))))) { renew(session.refreshToken, data); heard() }
  else if (data.type === 'ask' && session.prior?.includes(mark(data.from))) announce(data.userId, data.from, session)
}
const REQUEST_TIMEOUT_MS = 30000
/** 로그아웃 단추를 누른 사람을 붙잡아 두는 시간. */
const SIGN_OUT_WAIT_MS = 3000
/** 앱의 보안 저장소를 기다리는 시간. 저장소가 고장 나도 앱이 열리고 로그아웃이 끝난다. */
const APP_STORE_WAIT_MS = 3000
/** 갱신의 답을 기다리는 시간. 서버가 계정 잠금을 기다리는 시간(MySQL 기본 50초)보다 길고, 끊긴 연결에 이후 요청이 계속 막히지 않을 만큼 짧다. */
const REFRESH_LIMIT_MS = 60000
/** 서버가 갱신을 거절했을 때 다른 창의 답을 기다리는 시간. */
const ASK_WAIT_MS = 1000
/** 갱신을 보내기 전에 다른 창의 답을 기다리는 시간. 창이 하나여도 기다리므로 짧게 둔다. */
const ASK_FIRST_MS = 200
// 401로 거절된 뒤 토큰 갱신을 기다리느라 아직 다시 보내지 않은 요청(signal로 알아본다)
const refused = new WeakSet()
/**
 * run(signal)이 ms(기본 30초) 안에 끝나지 않으면 요청을 끊고 시간 초과(status 504, timeout)로 던진다(IMP-058 (7)).
 * status가 없으면 연결 끊김으로 보고 대기열이 새 요청으로 다시 보내고, 4xx면 저장되지 않은 것이 확실하다고 읽힌다. 504는 결과를 모른다는 뜻이다.
 * 다만 notApplied면 서버에서 바뀐 것이 없는 것이 확실하다(읽기, 401 뒤 아직 다시 보내지 않은 쓰기 — IMP-065 (6)).
 */
export async function withTimeout(run, method = 'GET', ms = REQUEST_TIMEOUT_MS) {
  const abort = new AbortController()
  let timer
  try {
    // signal만으로는 부족하다. 401 뒤 토큰 갱신을 기다리는 동안은 끊을 요청이 없다
    return await Promise.race([run(abort.signal), new Promise((_, reject) => {
      timer = setTimeout(() => {
        const notApplied = ['GET', 'HEAD'].includes(method) || refused.has(abort.signal)
        const message = notApplied ? '30초 동안 응답이 없어 요청을 끝냈어요. 잠시 뒤 다시 시도해 주세요.' : '30초 동안 응답이 없어 서버에 반영됐는지 알 수 없어요. 이미 반영됐는지 확인한 뒤 다시 시도해 주세요.'
        reject(Object.assign(new Error(message), { status: 504, timeout: true, notApplied }))
        abort.abort()
      }, ms)
    })])
  } finally { clearTimeout(timer) }
}
/** 화면을 그린다. 앱이면 저장된 로그인을 되살린 뒤에 그린다. 읽지 못하면 저장된 것은 두고 로그인 전으로 연다. rejected는 데스크톱에서 그 로그인이 켤 때 거절되면 부른다. */
export function drawSignedIn(draw, rejected) {
  savedRejected = rejected
  if (inApp || onDesktop) void restoreInApp().finally(draw)
  else draw()
}
async function restoreInApp() {
  // 늦게 온 값은 버린다. 그사이 다시 로그인했을 수 있다
  let saved = await withTimeout(readLogin, 'GET', APP_STORE_WAIT_MS).catch(() => null)
  if (onDesktop) { keepsLogin = Boolean(saved?.keeps); saved = saved?.value }
  if (saved == null) return
  let value
  try { value = JSON.parse(saved) } catch { /* 깨진 값이다 */ }
  if (value?.userId && value.accessToken && value.refreshToken) {
    show(value)
    unproven = onDesktop && keepsLogin // 로그인을 저장하지 못하는 실행(keeps false)은 빠진다
  } else void clearSession()
}
async function publicRequest(path, body, signal) {
  let response
  try {
    response = await fetch(apiEndpoint(`/api/auth/${path}`), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal })
  } catch {
    // 네트워크가 끊겼거나 서버가 꺼져 있다. 브라우저 영문 오류('Failed to fetch')를 그대로 보이지 않는다
    throw new Error('서버에 연결하지 못했습니다. 잠시 후 다시 시도해주세요.')
  }
  if (response.status === 204) return null // 본문 없이 끝나는 성공
  const payload = await response.json().catch(() => ({}))
  // 서버가 답했지만 JSON 안내가 없으면(허용되지 않은 출처 403, 프록시 502 등) 연결 실패가 아니라 상태 코드로 알린다
  if (!response.ok || !payload.success) throw Object.assign(new Error(payload.message || `서버가 요청을 처리하지 못했어요(HTTP ${response.status}). 잠시 후 다시 시도해주세요.`), { status: response.status })
  return payload.data
}
// 로그인은 다시 하면 그만이라 읽기와 같은 시간 초과 문구를 쓴다
/** 관리자는 인증 앱까지 확인해야 로그인된다. 비밀번호만 맞은 때는 아무것도 저장하지 않고 { twoFactor: 'code' | 'setup', challenge }를 준다. 임시 비밀번호면 'newPassword'다. */
export async function login(email, password) {
  const next = await withTimeout((signal) => publicRequest('login', { email, password }, signal))
  if (next.twoFactor) return { twoFactor: next.twoFactor, challenge: next.challenge }
  // 진행 중인 로그아웃의 폐기·지우기가 새 로그인에 닿지 않게 끝난 뒤에 저장한다
  await ending?.catch(() => {})
  save(next)
}
/** 로그인하면서 인증 앱을 등록할 키를 받는다. { key, otpauthUri } */
export function startTwoFactor(challenge) { return withTimeout((signal) => publicRequest('2fa/setup', { challenge }, signal)) }
/** 로그인하지 않고 새 비밀번호를 정한다(DEC-344·346). 토큰을 받지 않으므로 로그인과 보관한 글은 그대로다. 실패를 읽는 일은 NewPasswordFields가 맡는다. */
export function resetPassword(body) { return withTimeout((signal) => publicRequest('password-reset', body, signal), 'POST') }
/** 임시 비밀번호로 로그인해 받은 확인표(challenge)로 정한다. */
export function resetTemporaryPassword(body) { return withTimeout((signal) => publicRequest('password-reset/temporary', body, signal), 'POST') }
const SESSION_FIELDS = ['userId', 'email', 'nickname', 'role', 'accessToken', 'refreshToken']
/**
 * 로그인의 마지막 단계. step은 'verify'(코드나 복구 코드) 또는 'confirm'(새로 등록한 앱의 코드)이다.
 * 맞아도 아직 로그인하지 않는다. finish()를 불러야 로그인하고, 정한 칸만 저장한다. 토큰은 밖에 주지 않고, 복구 코드는 저장하지 않는다.
 */
export async function checkTwoFactor(step, body) {
  const answer = await withTimeout((signal) => publicRequest(`2fa/${step}`, body, signal), 'POST')
  const { recoveryCodes, failedBefore, recoveryLeft } = answer
  return {
    recoveryCodes, failedBefore, recoveryLeft,
    async finish() {
      await ending?.catch(() => {})
      save(Object.fromEntries(SESSION_FIELDS.map((field) => [field, answer[field]])))
    },
  }
}
export async function signup(body) {
  try { return await withTimeout((signal) => publicRequest('signup', body, signal), 'POST') } catch (error) {
    if (error.timeout) error.message = '30초 동안 응답이 없어 가입됐는지 알 수 없어요. 먼저 같은 이메일과 비밀번호로 로그인해 보고, 안 되면 다시 가입해 주세요.'
    throw error
  }
}
const lastSaves = new Set()
/** 로그아웃하기 전에 fn()도 함께 기다린다. 설정 저장소가 이 파일을 불러오므로 여기서 거꾸로 import하면 순환이 된다(store/personaStart). */
export function onSignOut(fn) { lastSaves.add(fn) }
/** refresh 토큰을 Authorization 없이 서버에서 끊는다. 화면이 닫혀도 보낸다. */
const revokeToken = async (refreshToken) => fetch(apiEndpoint('/api/auth/logout'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refreshToken }), keepalive: true })
/** 겹친 로그아웃(단추·다른 창의 알림)은 하나를 함께 기다린다. */
function endSession() { return (ending ??= finishSession().finally(() => { ending = null })) }
async function finishSession() {
  // 앱이 강제로 꺼질 때는 pagehide를 기대할 수 없다. 저장된 토큰은 기다리기 전에 지우고, 메모리의 토큰으로 아래를 마친다
  if (inApp || onDesktop) void writeLogin({})
  let revoked
  // 지금 가진 refresh 토큰만 Authorization 없이 보낸다. 로그아웃하려고 토큰을 새로 받으면 그 새 토큰이 서버에 남는다(IMP-065 (1))
  // 보낸 뒤에 비밀번호 변경의 새 토큰이 왔으면 그것도 끊는다
  const revoke = () => {
    const token = session.refreshToken
    if (!revoked || (token && token !== revoked.token)) revoked = { token, sent: revokeToken(token) }
    return revoked.sent
  }
  const userId = session.userId
  // 토큰을 지우기 전에 폐기 요청을 보내고, 끊지 않아(signal 없음) 늦게라도 처리될 수 있다
  const leave = () => { revoke().catch(() => {}); discardKept(userId); return clearSession() }
  // 마지막 저장을 기다리는 사이에 창을 닫거나 새로 고치면 뒤의 코드는 돌지 않는다. 여기서 끝내고, 단추로 나가는 중이면 다른 창에도 알린다
  const bye = () => { if (ownSignOut.active) authChannel?.postMessage({ type: 'logout', userId }); leave() }
  const page = typeof window === 'undefined' ? null : window
  page?.addEventListener?.('pagehide', bye)
  try {
    // 마지막 저장은 토큰 갱신부터 할 수 있어 폐기보다 먼저 끝낸다
    await withTimeout(() => Promise.all([...lastSaves].map((fn) => fn())).finally(revoke), 'POST', SIGN_OUT_WAIT_MS)
  } finally {
    // 서버가 답하지 않아도 이 기기의 로그인은 끝낸다
    page?.removeEventListener?.('pagehide', bye)
    const erased = leave()
    // 앱은 저장된 토큰까지 지운 뒤에 끝낸다. 지우기가 막히면 더 붙잡지 않는다
    if (inApp || onDesktop) await withTimeout(() => erased, 'POST', APP_STORE_WAIT_MS).catch(() => {})
  }
}
/** 이 계정에서 스스로 로그아웃했다고 다른 창에 알린다. */
export const announceSignOut = (userId) => authChannel?.postMessage({ type: 'logout', userId })
export async function logout(owner) {
  const userId = session.userId
  sessionNotice.changeUnknown = false
  // 단추를 누른 뒤 고르는 사이 로그인이 끝났으면 누른 계정(owner)의 보관한 글을 지우고 다른 창에 알린다(DEC-343)
  if (!userId && owner) { discardKept(owner); announceSignOut(owner); return }
  ownSignOut.active = true
  try { await endSession() }
  finally { ownSignOut.active = false; announceSignOut(userId) }
}
/**
 * 부른 쪽은 30초까지만 기다리지만 갱신은 끊지 않고, 늦게 온 토큰도 저장한다. 서버가 이미 새 토큰을 줬는데 버리면 옛 토큰은 폐기돼 다음 갱신이 401을 받는다(IMP-062 (2)).
 * 답을 기다리는 동안에는 같은 토큰으로 겹쳐 보내지 않는다. 끝내 답이 없으면 끊고, 다음 요청이 다시 갱신한다.
 * 웹에서는 보내기 전에 더 새로운 토큰이 있는 창이 있는지 묻고, 서버가 거절해도 바로 로그인을 끝내지 않고 다시 묻는다. askPeers는 거절된 뒤 받은 토큰으로 한 번 더 갱신할지다.
 */
async function refresh(askPeers = true) {
  const original = session.refreshToken, userId = session.userId
  if (!original) return false
  if (refreshing?.token !== original) {
    const mine = refreshing = { token: original }
    // 그사이 다른 창의 토큰을 받았거나 다시 로그인했으면 바뀌어 있다. 계정이 바뀐 요청은 authorizedFetch가 다시 보내지 않는다
    const moved = () => session.refreshToken !== original
    const send = () => withTimeout((signal) => publicRequest('refresh', { refreshToken: original }, signal), 'GET', REFRESH_LIMIT_MS).then(tokens => {
      announce(userId, original, tokens)
      if (!moved()) renew(original, tokens)
      return Boolean(session.refreshToken)
    }).catch(async (error) => {
      // 서버가 이 토큰을 거절한 것만 로그인이 끝난 것이다. 계정 행이 잠겨 난 409는 토큰이 그대로고, 시간 초과·연결 끊김·5xx는 갱신됐는지 모른다
      if (![400, 401, 403].includes(error.status)) {
        // 갱신의 409를 그대로 주면 부른 쪽이 자기 저장이 충돌한 것으로 읽는다
        throw error.status < 500 ? Object.assign(new Error('서버에 연결하지 못했습니다. 잠시 후 다시 시도해주세요.'), { status: 503 }) : error
      }
      // 이 창이나 다른 창에서 비밀번호를 바꾸는 중이면 서버가 옛 토큰을 먼저 끊는다. 그 답의 새 토큰을 본 뒤에 정한다
      await settled(userId)
      // 마지막 거절에서도 묻고 기다린다. 한 번 더 받기를 다른 창이 먼저 썼으면 그 창의 새 토큰이 곧 온다
      if (authChannel && !ending && !moved()) {
        await ask(userId, original, ASK_WAIT_MS)
        // 답으로 받은 access 토큰도 만료됐을 수 있어 받은 refresh 토큰으로 한 번만 더 갱신한다
        if (askPeers && moved() && session.userId === userId) return refresh(false)
      }
      if (moved()) return Boolean(session.refreshToken)
      // 아래 clearSession이 unproven을 끄므로 먼저 본다
      if (!ending && unproven) savedRejected?.()
      // 적던 입력은 화면이 비우기 전에 모은다
      if (!ending) { const changeUnknown = unsure === userId; collectKept(userId); clearSession(); Object.assign(sessionNotice, { ended: true, changeUnknown }) }
      return false
    })
    // 앱은 창이 하나라 묻지 않는다
    const asked = authChannel && !inApp && !onDesktop ? ask(userId, original, ASK_FIRST_MS) : null
    mine.done = (asked ? asked.then(() => {
      if (!moved()) return send()
      // 답한 창도 뒤처졌을 수 있어 받은 토큰으로 처음부터 다시 한다
      return session.userId === userId ? refresh(askPeers) : Boolean(session.refreshToken)
    }) : send()).finally(() => { if (refreshing === mine) refreshing = null })
  }
  return withTimeout(() => refreshing.done)
}
/** send는 실제로 보내는 함수다. sendForTokens만 바꿔 넣는다. */
export async function authorizedFetch(url, options = {}, send = fetch) {
  const contentHeaders = typeof FormData !== 'undefined' && options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }
  const run = () => send(apiEndpoint(url), { ...options, headers: { ...contentHeaders, ...options.headers, ...(session.accessToken ? { Authorization: `Bearer ${session.accessToken}` } : {}) } })
  const owner = session.userId
  let response = await run()
  // 답을 기다리는 사이 계정이 바뀌었으면 앞 계정의 요청을 새 계정의 토큰으로 다시 보내지 않는다(IMP-042)
  if (response.status === 401 && session.userId === owner) {
    const { signal } = options
    if (signal) refused.add(signal)
    const renewed = await refresh()
    // 방금 갱신한 토큰도 이 창이 보낸 비밀번호 변경이 끊는다. 그 답이 오면 새 토큰으로 보낸다. 다른 창의 변경은 갱신이 거절됐을 때만 기다린다
    await settled(owner, true)
    refused.delete(signal)
    if (renewed && session.userId === owner) response = await run()
  }
  if (response.ok && session.userId === owner) unproven = false
  return response
}
/**
 * 비밀번호 변경처럼 서버가 이 계정의 앞 토큰을 모두 끊고 새 토큰을 주는 요청을 보내고, 받은 토큰으로 이 로그인을 잇는다(DEC-174). 답의 { status, message }를 주고, 60초까지 답을 모르면 status가 0이다.
 * data는 답에서 토큰을 뺀 나머지다. 그사이 로그인이 끝나 토큰을 버릴 때도 준다(인증 앱을 바꾼 뒤의 복구 코드는 다시 볼 수 없다).
 * 시작과 끝을 같은 계정의 다른 창에도 알려, 그 창들도 답이 오기 전에 로그인을 끝내지 않게 한다(DEC-348). 겹친 갱신이 그사이 받은 토큰은 서버가 이미 끊었으므로 덮는다.
 */
export function replaceTokens(url, options) { return sendForTokens(url, options, { all: true }) }
/** replaceTokens와 같지만, 서버가 이 로그인의 앞 토큰만 끊는 요청(관리자 화면의 다시 확인)에 쓴다. 따로 로그인한 창은 새 토큰을 받지 않는다. 부른 쪽은 30초까지만 기다리지만 요청은 끊지 않고, 늦게 온 토큰도 저장한다. */
export function renewTokens(url, options) { return sendForTokens(url, options, { login: true }) }
function sendForTokens(url, options, how) {
  return authorizedFetch(url, options, (address, request) => {
    const original = session.refreshToken, userId = session.userId
    const id = `${Date.now()}-${Math.random()}`, password = url === '/api/user/password'
    began(id, { userId, password, own: true })
    if (how.all) authChannel?.postMessage({ type: 'changing', userId, id, password })
    const answer = withTimeout(async (signal) => {
      const response = await fetch(address, { ...request, signal })
      const payload = await response.json().catch(() => null)
      if (!response.ok) return { status: response.status, message: payload?.message }
      if (!payload?.data?.accessToken || !payload.data.refreshToken) return { status: 0 }
      const from = session.refreshToken
      // 지금 로그인이 이 요청의 토큰에서 이어졌고 더 새 변경의 토큰을 받지 않았을 때만 받는다. 그사이 로그아웃했거나 다시 로그인했으면 버리고, 서버에 남지 않게 끊는다
      if ((from === original || session.prior?.includes(mark(original))) && !outdated(payload.data)) {
        announce(userId, from, payload.data, how)
        const saved = renew(from, payload.data)
        // 다 쓰기 전에 앱이 꺼지면 끊긴 토큰으로 켜진다. 저장소가 막히면 더 붙잡지 않는다
        if (inApp || onDesktop) await withTimeout(() => saved, 'PUT', APP_STORE_WAIT_MS).catch(() => {})
      } else revokeToken(payload.data.refreshToken).catch(() => {})
      const { accessToken, refreshToken, ...data } = payload.data
      return { status: response.status, data }
    }, 'PUT', REFRESH_LIMIT_MS)
    const done = answer.catch(() => ({ status: 0 })).then((result) => {
      // 200은 바뀐 것이 확실하고, 까닭을 밝힌 거절은 바뀌지 않은 것이 확실하다
      const unknown = !result.status || (result.status >= 500 && !CODE_REFUSALS.includes(result.message))
      finished(id, unknown)
      if (how.all) authChannel?.postMessage({ type: 'changed', id, unknown })
      return result
    })
    return how.all ? done : withTimeout(() => done).catch(() => ({ status: 0 }))
  })
}
