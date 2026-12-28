// 테스트에서 electron 폴더의 진짜 main.cjs·login.cjs·preload.cjs를 가짜 Electron으로 돌리는 공통 도구(desktop-app·desktop-close·desktop-login·desktop-save).
import { after } from 'node:test'
import { EventEmitter } from 'node:events'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const text = (rel) => readFileSync(new URL('../../' + rel, import.meta.url), 'utf8')
// 포장한 앱의 모양: dist와 electron이 나란히 있고, 그 바깥에는 내주면 안 되는 파일이 있다
export const root = mkdtempSync(path.join(tmpdir(), 'timebar desktop '))
for (const dir of ['electron', 'dist/assets', 'dist-secret']) mkdirSync(path.join(root, dir), { recursive: true })
for (const [file, body] of [['dist/index.html', 'index'], ['dist/assets/app.js', 'script'], ['dist/favicon.svg', 'icon'], ['package.json', 'SECRET'], ['dist-secret/key.txt', 'SECRET']]) writeFileSync(path.join(root, file), body)
after(() => rmSync(root, { recursive: true, force: true }))

/*
 * 닫기·끝내기 모형. Electron 41.10.7 소스를 보고 만들었고 앱에서 확인한 것은 아니다.
 * - app.quit()은 before-quit을 먼저 낸다. 막으면 어느 창도 닫지 않는다(browser.cc)
 * - macOS는 새로 만든 창부터 모두에게 닫기를 보내고, 하나가 취소해도 나머지는 계속 닫는다(window_list.cc)
 * - close 이벤트가 먼저고(막으면 끝내기도 취소), beforeunload는 화면이 답한 뒤에 온다(native_window.cc, electron_api_browser_window.cc)
 * - Option+닫기 단추는 한 차례에 모든 창에 앞 창부터 close를 보내고, 하나를 막아도 계속 보낸다(2026-12-26 포장한 앱에서 기록).
 *   앱에서는 확인 창이 떠 있는 동안에도 setImmediate가 돌지만 이 모형은 답한 뒤에 돈다
 * - window.open으로 연 창은 연 창이 사라진 뒤에 close·beforeunload 없이 사라진다(guest-window-manager.ts, WebContents::Destroy)
 * - 마지막 창이 사라지면 끝내는 중이면 끝나고, 아니면 window-all-closed다(browser.cc)
 */
/** 창 하나. main.cjs가 건 처리기를 on·ipc·open에 모은다. dirty는 화면의 beforeunload가 닫기를 막는가다 */
export function fakeWindow(options, calls) {
  const hear = (name, fn) => { window.ipc[name] = fn }
  // 주 프로세스가 화면에 보낸 것. preload의 ipcRenderer.on은 incoming에서 듣는다
  const incoming = new EventEmitter(), sent = []
  const send = (name, ...args) => {
    if (window.destroyed) throw new TypeError('Object has been destroyed')
    sent.push([name, ...args])
    incoming.emit(name, {}, ...structuredClone(args))
  }
  // BrowserWindow의 이벤트(close)와 webContents의 이벤트(will-navigate 등)는 이름이 겹치지 않아 한곳에 모은다
  const on = (name, fn) => { on[name] = fn }
  const window = {
    options, on, ipc: {}, did: [], minimized: false, destroyed: false, dirty: false, children: [], calls, incoming, sent,
    webContents: {
      send, isDestroyed: () => window.destroyed,
      // 화면에 지금 뜬 문서의 주소. 새 창은 첫 읽기가 끝날 때까지 비어 있다
      mainFrame: { url: '' },
      on,
      setWindowOpenHandler: (fn) => { window.open = (url) => fn({ url }) },
      ipc: { on: hear, handle: hear },
    },
    loadURL: (url) => { calls.order.push('load'); calls.loaded.push(url) },
    isDestroyed: () => window.destroyed,
    isMinimized: () => window.minimized,
    restore: () => window.did.push('restore'),
    focus: () => window.did.push('focus'),
    close: () => {
      if (window.destroyed) throw new TypeError('Object has been destroyed')
      let stopped = false
      on.close?.({ preventDefault: () => { stopped = true } })
      if (stopped) { calls.quitting = false; return }
      setImmediate(() => {
        if (window.destroyed) return
        let leave = !window.dirty
        if (window.dirty) on['will-prevent-unload']({ preventDefault: () => { leave = true } })
        if (leave) window.destroy()
        else calls.quitting = false
      })
    },
    destroy: () => {
      window.destroyed = true
      setImmediate(() => { for (const opened of window.children) if (!opened.destroyed) opened.destroy() })
      if (calls.all.some((other) => !other.destroyed)) return
      if (calls.quitting) calls.leave()
      else calls.events['window-all-closed']?.()
    },
  }
  calls.all.push(window)
  return window
}
/** window에서 url의 내려받기가 시작됐을 때. 돌려받은 item이 'done'을 내면 저장 창의 결과다 */
export function download(app, window, url) {
  const item = Object.assign(new EventEmitter(), { getURL: () => url })
  for (const run of app.downloads) run({}, item, window.webContents)
  return item
}
/** window가 url로 연 새 창을 Electron이 만들었을 때 */
export const child = (window, url) => {
  const created = fakeWindow(undefined, window.calls)
  window.children.push(created)
  window.on['did-create-window'](created, { url })
  created.webContents.mainFrame.url = url
  return created
}

/** 글자를 정말로 바꾸는 가짜 암호화. 진짜처럼 자기가 암호화하지 않은 것은 던지고, 빈 내용은 빈 글자로 푼다 */
export const fakeStorage = (changes) => ({
  isAsyncEncryptionAvailable: async () => true,
  encryptStringAsync: async (value) => Buffer.from('v10' + Buffer.from(value).toString('base64')),
  decryptStringAsync: async (data) => {
    const body = data.toString()
    if (body && !/^v1[01]/.test(body)) throw new Error('Error while decrypting the ciphertext provided to safeStorage.decryptStringAsync.')
    return { shouldReEncrypt: false, result: Buffer.from(body.slice(3), 'base64').toString() }
  },
  ...changes,
})

/** main.cjs를 가짜 electron으로 돌린다. node 모듈은 따로 주지 않으면 진짜를 쓴다. data는 앱의 자료 폴더, storage는 safeStorage다.
 * 확인 창의 답은 answers에 순서대로 넣는다(없으면 1 = 취소). pressQuit은 Cmd+Q이고, 앱이 정말 끝나면 exited가 된다.
 * 창은 저장된 로그인을 푼 뒤에 생긴다. launch는 그때까지 기다리고, launching은 켜는 도중의 앱을 바로 준다(다 켜지면 ready가 끝난다) */
export async function launch(options) {
  const calls = launching(options)
  await calls.ready
  return calls
}
export function launching({ isPackaged = true, platform = 'darwin', lock = true, dir = path.join(root, 'electron'), data = path.join(root, 'userData'), storage = fakeStorage(), order = [], modules = {}, fetch = async (url) => new Response(readFileSync(fileURLToPath(url))) } = {}) {
  const calls = { loaded: [], handlers: {}, privileges: [], order, windows: [], all: [], events: {}, external: [], boxes: [], answers: [], paths: {}, quit: 0, quitting: false, exited: false, downloads: [] }
  // 창이 모두 사라진 뒤의 will-quit. 막으면 끝내기를 취소한다(browser.cc NotifyAndShutdown)
  calls.leave = () => {
    let stopped = false
    calls.events['will-quit']?.({ preventDefault: () => { stopped = true } })
    if (stopped) calls.quitting = false
    else calls.exited = true
  }
  const electron = {
    app: {
      isPackaged,
      getPath: (name) => calls.paths[name] ?? (name === 'userData' ? data : path.join(root, name)),
      setName: (name) => { calls.order.push('name'); calls.name = name },
      setPath: (name, value) => { calls.order.push('path'); calls.paths[name] = value },
      requestSingleInstanceLock: () => { calls.order.push('lock'); return lock },
      quit: () => {
        calls.quit += 1
        if (calls.quitting) return
        let stopped = false
        calls.events['before-quit']?.({ preventDefault: () => { stopped = true } })
        if (stopped) return
        calls.quitting = true
        const open = calls.all.filter((window) => !window.destroyed).reverse()
        if (!open.length) calls.leave()
        for (const window of open) window.close()
      },
      whenReady: () => ({ then: (fn) => { calls.order.push('ready'); calls.ready = fn() } }),
      on: (name, fn) => { calls.events[name] = fn },
    },
    BrowserWindow: Object.assign(function (options) { const window = fakeWindow(options, calls); calls.windows.push(window); return window }, { getAllWindows: () => calls.windows.filter((window) => !window.destroyed) }),
    dialog: { showMessageBoxSync: (window, box) => { calls.boxes.push({ window, box }); return calls.answers.shift() ?? 1 } },
    shell: { openExternal: async (url) => { calls.external.push(url) } },
    net: { fetch },
    safeStorage: storage,
    session: { defaultSession: { on: (name, fn) => { if (name === 'will-download') calls.downloads.push(fn) } } },
    protocol: {
      registerSchemesAsPrivileged: (list) => { calls.order.push('register'); calls.privileges.push(...list) },
      handle: (scheme, handler) => { calls.order.push('handle'); calls.handlers[scheme] = handler },
    },
  }
  const load = createRequire(import.meta.url)
  const run = (file) => { const module = { exports: {} }; new Function('require', 'module', '__dirname', 'process', text('electron/' + file))(need, module, dir, { platform }); return module.exports }
  // electron 폴더의 다른 파일도 같은 가짜로 돌린다
  const need = (name) => (name === 'electron' ? electron : name.startsWith('./') ? run(name.slice(2)) : modules[name] ?? load(name))
  run('main.cjs')
  calls.pressQuit = () => electron.app.quit()
  return calls
}

/** window에서 preload.cjs를 돌려 화면이 받는 다리를 준다. IPC의 인수와 답은 Electron처럼 복사된다. frame은 보낸 화면이다 */
export function bridge(window, frame = { url: 'timebar://app/' }) {
  let api
  const electron = {
    contextBridge: { exposeInMainWorld: (_name, value) => { api = value } },
    ipcRenderer: {
      send() {}, invoke: async (name, ...args) => structuredClone(await window.ipc[name]({ senderFrame: frame }, ...structuredClone(args))),
      on: (name, fn) => window.incoming.on(name, fn), removeListener: (name, fn) => window.incoming.removeListener(name, fn),
    },
  }
  new Function('require', 'process', 'window', text('electron/preload.cjs'))(() => electron, { platform: 'test' }, { location: { protocol: 'timebar:' }, addEventListener() {} })
  return api
}
