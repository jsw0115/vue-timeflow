// 앱(Capacitor)의 로그인 값을 기기 보안 저장소(iOS 키체인, Android 키스토어로 암호화한 파일)에 둔다. 웹에서는 부르지 않는다(DEC-165).
const key = 'timeflow.session.v1'
// localStorage는 앱과 함께 지워지지만 iOS 키체인은 남는다. 이 표시가 없으면 첫 실행이거나 지난번에 지우지 못한 것이다
const installed = 'timeflow.app.installed.v1'
// 플러그인은 앱에서만 내려받는다. SecureStorage는 then도 메서드로 답하는 Proxy라 async 함수에서 그대로 돌려주면 안 된다
const plugin = () => import('@aparajita/capacitor-secure-storage')

async function erase() {
  try {
    const { SecureStorage } = await plugin()
    // 지울 것이 없으면 거절하지 않고 false를 준다. 거절되지 않았으면 남은 것이 없다
    await SecureStorage.remove(key, false)
    localStorage.setItem(installed, '1')
  } catch {
    // 다음에 켤 때 첫 실행처럼 다시 지운다
    localStorage.removeItem(installed)
  }
}
let last = Promise.resolve()
/** 부른 순서대로 쓰고, 끝나면 이행한다. 실패해도 거절하지 않는다. refresh 토큰이 없는 값은 쓰지 않고 지운다. */
export function writeLogin(value) {
  last = last.then(async () => {
    if (!value.refreshToken) return erase()
    try {
      const { SecureStorage, KeychainAccess } = await plugin()
      // 뒤의 셋은 날짜 변환, iCloud 동기화, 키체인 접근이다
      await SecureStorage.set(key, value, false, false, KeychainAccess.whenUnlockedThisDeviceOnly)
    } catch { await erase() } // 앞 계정의 토큰이 남지 않게 한다
  }).catch(() => {})
  return last
}
/** 저장된 글자 그대로 준다. 없으면 null이나 undefined다. */
export async function readLogin() {
  if (!localStorage.getItem(installed)) { await writeLogin({}); return null }
  const { SecureStorage } = await plugin()
  return SecureStorage.getItem(key)
}
