const { app, BrowserWindow, dialog, net, protocol, shell } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

const isDevelopment = !app.isPackaged
const LEAVE = {
  ko: { buttons: ['나가기', '취소'], message: '저장하지 못한 변경이 있어요. 나갈까요?', detail: '나가면 아직 계정에 저장되지 않은 변경이 사라져요.' },
  en: { buttons: ['Leave', 'Cancel'], message: 'Some changes were not saved. Leave anyway?', detail: 'If you leave, changes not yet saved to your account will be lost.' }
}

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

function createWindow() {
  const window = new BrowserWindow({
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
  })

  // Electron은 beforeunload를 막으면 묻지 않고 창을 닫지 않는다. 웹처럼 물어보고, 나가기를 고르면 닫는다(IMP-046)
  // 문구는 화면의 표시 언어를 따른다(preload.cjs가 바뀔 때마다 알린다)
  let language = 'ko'
  window.webContents.ipc.on('timeflow:language', (_event, value) => { language = value === 'en' ? 'en' : 'ko' })
  window.webContents.on('will-prevent-unload', (event) => {
    const leave = dialog.showMessageBoxSync(window, { type: 'warning', defaultId: 1, cancelId: 1, ...LEAVE[language] }) === 0
    if (leave) event.preventDefault()
  })

  window.loadURL(isDevelopment ? 'http://localhost:5173' : 'timebar://app/')

  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) shell.openExternal(url)
    return { action: 'deny' }
  })
}

app.whenReady().then(() => {
  protocol.handle('timebar', serveDist)
  createWindow()
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow() })
})
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit() })

