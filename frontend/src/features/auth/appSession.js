// 앱(Capacitor)의 로그인 값을 기기 보안 저장소(iOS 키체인, Android 키스토어로 암호화한 파일)에 둔다. 웹에서는 부르지 않는다(DEC-165).
const key = 'timeflow.session.v1'
// localStorage는 앱과 함께 지워지지만 iOS 키체인은 남는다. 이 표시가 없으면 첫 실행이거나 지난번에 다 지우지 못한 것이다
const installed = 'timeflow.app.installed.v1'
// 플러그인은 앱에서만 내려받는다. SecureStorage는 then도 메서드로 답하는 Proxy라 async 함수에서 그대로 돌려주면 안 된다
const plugin = () => import('@aparajita/capacitor-secure-storage')

// 저장소를 쓸 수 없으면 읽을 때도 실패해 로그인 전으로 열린다
const mark = (on) => { try { on ? localStorage.setItem(installed, '1') : localStorage.removeItem(installed) } catch { /* 무시 */ } }

async function put(value) {
  const { SecureStorage, KeychainAccess } = await plugin()
  // 뒤의 셋은 날짜 변환, iCloud 동기화, 키체인 접근이다
  if (value.refreshToken) await SecureStorage.set(key, value, false, false, KeychainAccess.whenUnlockedThisDeviceOnly)
  // 지울 것이 없으면 거절하지 않고 false를 준다. 거절되지 않았으면 남은 것이 없다
  else await SecureStorage.remove(key, false)
}
let last = Promise.resolve()
// 표시를 없애고 시작해 아직 끝나지 않은 쓰기의 수. 남아 있으면 앞서 하던 쓰기가 끝나도 표시를 되살리지 않는다
let unsettled = 0
/** 부른 순서대로 쓰고, 끝나면 이행한다. 실패해도 거절하지 않는다. refresh 토큰이 없는 값은 쓰지 않고 지운다. switched는 계정이 바뀌는 쓰기다. */
export function writeLogin(value, switched = false) {
  const erase = !value.refreshToken, unmark = erase || switched
  // 끝나기 전에 앱이 꺼지거나 답이 없으면 앞의 토큰이 남는다. 다음에 켤 때 첫 실행처럼 지우게, 기다리기 전에 표시부터 없앤다
  if (unmark) { unsettled++; mark(false) }
  last = last.then(async () => {
    try { await put(value) } catch (error) {
      if (erase) throw error
      // 앞 계정의 토큰이 남지 않게 한다
      mark(false)
      await put({})
    } finally { if (unmark) unsettled-- }
    if (!unsettled) mark(true)
  }).catch(() => {})
  return last
}
/** 저장된 글자 그대로 준다. 없으면 null이나 undefined다. */
export async function readLogin() {
  if (!localStorage.getItem(installed)) { await writeLogin({}); return null }
  const { SecureStorage } = await plugin()
  return SecureStorage.getItem(key)
}
