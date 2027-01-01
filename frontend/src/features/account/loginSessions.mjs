// 내 계정의 로그인 목록을 읽고 하나씩 끊는다(DEC-273·DEC-274). 한 줄은 기기가 아니라 로그인 하나다. 이 브라우저에는 남기지 않는다.
import { reactive, watch } from 'vue'
import { session } from '../auth/session.js'
import { apiRequest } from '../auth/apiRequest.js'

const PATH = '/api/user/sessions'
const blank = () => ({ status: 'idle', rows: [], ending: [] })
/** status는 idle(로그인 전)·loading·ready·error다. rows는 서버가 준 순서 그대로(지금 로그인이 맨 앞)이고, ending은 끊는 중인 줄의 id다. */
export const loginSessions = reactive(blank())
let account = 0 // 계정이 바뀔 때마다 올린다
let turn = 0 // 읽기는 마지막에 시작한 것만 답을 쓴다

/** 다시 읽는 동안에는 보이던 줄을 둔다. 지금 로그인은 늘 있으므로 빈 답도 읽지 못한 것이다. */
export async function loadLoginSessions() {
  if (!session.userId) return
  const mine = ++turn
  if (loginSessions.status !== 'ready') loginSessions.status = 'loading'
  const rows = await apiRequest(PATH).catch(() => null)
  if (mine === turn) Object.assign(loginSessions, rows?.length ? { status: 'ready', rows } : { status: 'error', rows: [] })
}

/** 로그인 하나를 끊는다. 끊었으면 'ended', 이미 끝난 로그인이라 목록을 다시 읽었으면 'gone', 실패하면 { message }다. 그사이 계정이 바뀌었으면 null이다. */
export async function endLoginSession(id) {
  const owner = account
  loginSessions.ending.push(id)
  const error = await apiRequest(`${PATH}/${encodeURIComponent(id)}`, { method: 'DELETE' }).then(() => null, (failed) => failed)
  if (owner !== account) return null
  if (error?.status === 404) await loadLoginSessions()
  else if (!error) {
    turn++ // 끊기 전에 시작한 읽기가 끊은 줄을 되살리지 않게 한다
    loginSessions.rows = loginSessions.rows.filter((row) => row.id !== id)
  }
  if (owner !== account) return null
  loginSessions.ending = loginSessions.ending.filter((each) => each !== id)
  if (!error) return 'ended'
  return error.status === 404 ? 'gone' : { message: error.status ? error.message : '서버에 연결하지 못했습니다. 잠시 후 다시 시도해주세요.' }
}

const CLIENT = { CHROME: 'Chrome', SAFARI: 'Safari', EDGE: 'Edge', FIREFOX: 'Firefox', SAMSUNG: 'Samsung Internet', OPERA: 'Opera' }
const PLATFORM = { MACOS: 'macOS', WINDOWS: 'Windows', LINUX: 'Linux', ANDROID: 'Android', IOS: 'iOS', IPADOS: 'iPadOS', CHROMEOS: 'ChromeOS' }
/** 'Chrome · macOS'처럼 아는 것만 쓴다. t는 화면의 tr이다. */
export function sessionName({ client, platform }, t) {
  const name = client === 'APP' ? t('앱') : client === 'DESKTOP' ? t('데스크톱 앱') : CLIENT[client]
  return [name, PLATFORM[platform]].filter(Boolean).join(' · ') || t('알 수 없는 로그인')
}

// 바로(sync) 비워 앞 계정의 로그인이 다음 계정에 한 순간도 보이지 않게 한다
watch(() => session.userId, () => { account++; turn++; Object.assign(loginSessions, blank()) }, { flush: 'sync' })
