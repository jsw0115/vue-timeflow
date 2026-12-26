// 데스크톱 앱의 로그인 값 하나를 메모리에 갖고, 암호화해 자료 폴더에 둔다(데스크톱 설계 3-2). 어느 창이 읽고 쓰는지는 main.cjs가 정한다
const { app, safeStorage } = require('electron')
const fs = require('node:fs')
const path = require('node:path')

let file, temp
let keeps = false
let current = null

// 오류 문구에는 값이 섞일 수 있어 코드만 남긴다
const report = (what, error) => console.error(what, error.code ?? error.name)

function erase() {
  for (const target of [file, temp]) {
    try { fs.rmSync(target, { force: true }) } catch {
      // 남기면 다음에 앞 계정으로 열린다. 빈 파일은 로그인 전으로 연다
      try { fs.writeFileSync(target, '') } catch (error) { report('저장된 로그인을 지우지 못했다', error) }
    }
  }
}

/** 창을 만들기 전에 한 번 부른다. 키체인이 허락을 묻는 동안 화면의 3초 제한에 걸리지 않는다. 자료 폴더와 암호화는 앱이 준비된 뒤에 정해진다 */
function openLogin() {
  file = path.join(app.getPath('userData'), 'login.bin')
  temp = `${file}.tmp`
  // Linux의 basic_text는 열쇠가 고정돼 있어 암호화로 치지 않는다. 이 함수는 Linux에만 있다
  keeps = safeStorage.isEncryptionAvailable() && safeStorage.getSelectedStorageBackend?.() !== 'basic_text'
  // 키체인을 한 번 거절해도 다음에 허락하면 돌아오게 파일은 둔다. 새로 로그인하거나 로그아웃하면 지운다
  if (!keeps) return
  // 없거나 풀지 못하면 로그인 전으로 연다. 파일은 두고 다음 로그인이 덮는다
  try { current = safeStorage.decryptString(fs.readFileSync(file)) || null } catch { /* 위와 같다 */ }
}

/** value는 저장한 JSON 글자 그대로다. 없으면 null이다. keeps는 앱을 껐다 켜도 로그인이 남는가다 */
const readLogin = () => ({ value: current, keeps })

/** refresh 토큰이 없는 값은 지우기다. 암호화를 쓸 수 없거나 쓰지 못하면 지금 로그인은 메모리로 이어 가고 앞 파일을 지운다 */
function writeLogin(text) {
  let value
  try { value = JSON.parse(text) } catch { /* 깨진 값도 지우기다 */ }
  current = value?.refreshToken ? text : null
  if (!current || !keeps) return erase()
  try {
    // 쓰다 꺼져도 반쪽 파일이 남지 않게 디스크에 다 쓴 뒤 이름을 바꾼다
    fs.writeFileSync(temp, safeStorage.encryptString(text), { mode: 0o600, flush: true })
    fs.renameSync(temp, file)
  } catch (error) {
    report('로그인을 저장하지 못했다', error)
    erase()
  }
}

module.exports = { openLogin, readLogin, writeLogin }
