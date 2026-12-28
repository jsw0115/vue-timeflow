const { app, BrowserWindow, dialog, net, protocol, session, shell } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { openLogin, readLogin, writeLogin, savingLogin } = require('./login.cjs')

const isDevelopment = !app.isPackaged
// 앱 화면의 주소. 창은 이 아래에서만 움직이고, 앱 화면은 새 창으로 열지 않는다
const APP = isDevelopment ? 'http://localhost:5173' : 'timebar://app'
const isAppUrl = (url) => url.startsWith(`${APP}/`)
const LEAVE = {
  ko: { buttons: ['나가기', '취소'], message: '저장하지 못한 변경이 있어요. 나갈까요?', detail: '나가면 아직 계정에 저장되지 않은 변경이 사라져요.' },
  en: { buttons: ['Leave', 'Cancel'], message: 'Some changes were not saved. Leave anyway?', detail: 'If you leave, changes not yet saved to your account will be lost.' }
}
// 2단계 인증의 인증 앱 주소
const isAuthenticatorUrl = (url) => url.startsWith('otpauth:')
// 주소에 비밀 키가 있을 수 있어 실패해도 남기지 않는다
const openOutside = (url) => shell.openExternal(url).catch(() => console.error('바깥 앱으로 열지 못했다'))

// 포장한 앱의 출처는 timebar://app이다. file://은 출처가 null이라 서버가 거절하고, history 라우터가 파일 경로를 화면 주소로 읽는다.
// 화면 설정과 보내지 않은 기록이 출처에 묶이므로 배포한 뒤에는 바꾸지 않는다
protocol.registerSchemesAsPrivileged([{ scheme: 'timebar', privileges: { standard: true, secure: true, supportFetchAPI: true } }])
const dist = path.join(__dirname, '..', 'dist')

function isFile(file) {
  try { return fs.statSync(file).isFile() } catch { return false }
}

function serveDist(request) {
  const url = new URL(request.url)
  const notFound = () => new Response(null, { status: 404 })
  if (url.host !== 'app') return notFound()
  let pathname
  try { pathname = decodeURIComponent(url.pathname) } catch { return notFound() }
  // 디코딩한 뒤에 본다. URL 해석기는 ..%2f와 ..%5c를 정리하지 않는다. dist 밖은 들여다보지도 않는다(Windows의 UNC 경로는 보기만 해도 접속한다)
  let file = path.join(dist, pathname)
  if (path.relative(dist, file).startsWith('..') || !isFile(file)) {
    // 없는 자산에 HTML을 주면 스크립트로 읽다가 빈 화면이 된다
    if (pathname.startsWith('/assets/')) return notFound()
    file = path.join(dist, 'index.html')
  }
  return net.fetch(pathToFileURL(file).toString())
}

const WINDOW = {
  width: 1440,
  height: 960,
  minWidth: 1024,
  minHeight: 700,
  backgroundColor: '#f8f8fc',
  webPreferences: {
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true,
    preload: path.join(__dirname, 'preload.cjs')
  }
}

// 주 창에 거는 규칙(데스크톱 설계 3-3). 주 창이 연 창은 sealWindow만 받는다
function guardWindow(window) {
  // Electron은 beforeunload를 막으면 묻지 않고 창을 닫지 않는다. 웹처럼 물어보고, 나가기를 고르면 닫는다(IMP-046)
  // 문구는 화면의 표시 언어를 따른다(preload.cjs가 바뀔 때마다 알린다)
  let language = 'ko'
  window.webContents.ipc.on('timeflow:language', (_event, value) => { language = value === 'en' ? 'en' : 'ko' })
  window.webContents.on('will-prevent-unload', (event) => {
    const leave = dialog.showMessageBoxSync(window, { type: 'warning', defaultId: 1, cancelId: 1, ...LEAVE[language] }) === 0
    if (leave) event.preventDefault()
  })

  // 로그인 값은 앱 화면만 읽고 쓴다. 이미 사라진 화면은 senderFrame이 null이다. 이 창에만 두어 인쇄 창에는 처리기가 없다
  const fromApp = (run) => (event, value) => {
    if (!isAppUrl(event.senderFrame?.url ?? '')) throw new Error('Not an app page')
    return run(value)
  }
  window.webContents.ipc.handle('timeflow:login:read', fromApp(readLogin))
  window.webContents.ipc.handle('timeflow:login:write', fromApp(writeLogin))

  // 링크나 떨어뜨린 파일이 창을 앱 밖으로 옮기지 못한다
  window.webContents.on('will-navigate', (event) => {
    if (isAppUrl(event.url)) return
    event.preventDefault()
    if (isAuthenticatorUrl(event.url)) openOutside(event.url)
  })
  window.webContents.setWindowOpenHandler(({ url }) => {
    // PDF 인쇄 창(window.open(''))
    if (url === '' || url === 'about:blank') return { action: 'allow' }
    if (/^https?:/.test(url) || isAuthenticatorUrl(url)) openOutside(url)
    return { action: 'deny' }
  })
  window.webContents.on('did-create-window', sealWindow)
}

// 인쇄 창은 어디로도 옮기지 못하고 아무것도 열지 못한다
function sealWindow(window) {
  window.webContents.on('will-navigate', (event) => event.preventDefault())
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
}

// 저장 창에서 고른 결과를 내려받은 창에 알린다. 화면의 saveBlob이 이 답을 기다린다(데스크톱 설계 3-4)
function reportDownload(_event, item, contents) {
  const url = item.getURL()
  item.once('done', (_done, state) => { if (!contents.isDestroyed()) contents.send('timeflow:download', url, state) })
}

let mainWindow
function createWindow() {
  mainWindow = new BrowserWindow(WINDOW)
  guardWindow(mainWindow)
  mainWindow.loadURL(isDevelopment ? APP : `${APP}/`)
}

// 개발 실행은 설치한 앱과 이름·자료 폴더를 나눈다. 앱 하나만 켜는 잠금이 자료 폴더에 있어 잠금보다 먼저 정한다
if (isDevelopment) {
  const data = path.join(app.getPath('appData'), 'Timebar Diary Dev')
  fs.mkdirSync(data, { recursive: true })
  app.setName('Timebar Diary Dev')
  app.setPath('userData', data)
}

// 둘이 켜지면 서로 알릴 길이 없어 한쪽의 토큰 갱신이 다른 쪽 로그인을 끊는다
if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => {
    // 키체인이 허락을 묻는 동안에는 아직 창이 없다. 곧 열린다
    if (!mainWindow) return
    // macOS는 창을 모두 닫아도 앱이 남는다
    if (mainWindow.isDestroyed()) return createWindow()
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.focus()
  })
  app.whenReady().then(async () => {
    protocol.handle('timebar', serveDist)
    // 창마다 걸면 같은 결과가 겹쳐 간다. 모든 창이 이 세션을 쓴다
    session.defaultSession.on('will-download', reportDownload)
    await openLogin()
    createWindow()
    app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow() })
  })
}
// 바뀐 토큰을 쓰기 전에 끝나면 다음에 앞의 토큰으로 열려 로그인이 끊긴다. 쓰고 나서 끝낸다
app.on('will-quit', (event) => {
  const saving = savingLogin()
  if (!saving) return
  event.preventDefault()
  saving.then(() => app.quit())
})
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit() })
