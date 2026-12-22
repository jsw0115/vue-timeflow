const { app, BrowserWindow, dialog, shell } = require('electron')
const path = require('node:path')

const isDevelopment = !app.isPackaged
const LEAVE = {
  ko: { buttons: ['나가기', '취소'], message: '저장하지 못한 변경이 있어요. 나갈까요?', detail: '나가면 아직 계정에 저장되지 않은 변경이 사라져요.' },
  en: { buttons: ['Leave', 'Cancel'], message: 'Some changes were not saved. Leave anyway?', detail: 'If you leave, changes not yet saved to your account will be lost.' }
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

  if (isDevelopment) window.loadURL('http://localhost:5173')
  else window.loadFile(path.join(__dirname, '..', 'dist', 'index.html'))

  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) shell.openExternal(url)
    return { action: 'deny' }
  })
}

app.whenReady().then(() => {
  createWindow()
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow() })
})
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit() })

