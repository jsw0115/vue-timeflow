// 테스트에서 electron 폴더의 진짜 main.cjs·login.cjs·preload.cjs를 가짜 Electron으로 돌리는 공통 도구(desktop-app·desktop-login·desktop-save).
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

/** 창 하나. main.cjs가 건 처리기를 on·ipc·open에 모은다 */
export function fakeWindow(options, calls) {
  const hear = (name, fn) => { window.ipc[name] = fn }
  // 주 프로세스가 화면에 보낸 것. preload의 ipcRenderer.on은 incoming에서 듣는다
  const incoming = new EventEmitter(), sent = []
  const send = (name, ...args) => {
    if (window.destroyed) throw new TypeError('Object has been destroyed')
    sent.push([name, ...args])
    incoming.emit(name, {}, ...structuredClone(args))
  }
  const window = {
    options, on: {}, ipc: {}, did: [], minimized: false, destroyed: false, incoming, sent,
    webContents: {
      send, isDestroyed: () => window.destroyed,
      on: (name, fn) => { window.on[name] = fn },
      setWindowOpenHandler: (fn) => { window.open = (url) => fn({ url }) },
      ipc: { on: hear, handle: hear },
    },
    loadURL: (url) => { calls.order.push('load'); calls.loaded.push(url) },
    isDestroyed: () => window.destroyed,
    isMinimized: () => window.minimized,
    restore: () => window.did.push('restore'),
    focus: () => window.did.push('focus'),
  }
  return window
}
/** window에서 url의 내려받기가 시작됐을 때. 돌려받은 item이 'done'이나 'updated'를 내면 저장 창의 결과다 */
export function download(app, window, url) {
  const item = Object.assign(new EventEmitter(), { getURL: () => url, cancels: 0, cancel: () => { item.cancels += 1; item.emit('done', {}, 'cancelled') } })
  for (const run of app.downloads) run({}, item, window.webContents)
  return item
}
/** window가 url로 연 새 창을 Electron이 만들었을 때 */
export const child = (window, url) => { const created = fakeWindow(undefined, { order: [], loaded: [] }); window.on['did-create-window'](created, { url }); return created }

/** 글자를 정말로 바꾸는 가짜 암호화. 진짜처럼 자기가 암호화하지 않은 것은 던지고, 빈 내용은 빈 글자로 푼다 */
export const fakeStorage = (changes) => ({
  isEncryptionAvailable: () => true,
  encryptString: (value) => Buffer.from('v10' + Buffer.from(value).toString('base64')),
  decryptString: (data) => {
    const body = data.toString()
    if (body && !body.startsWith('v10')) throw new Error('Error while decrypting the ciphertext provided to safeStorage.decryptString.')
    return Buffer.from(body.slice(3), 'base64').toString()
  },
  ...changes,
})

/** main.cjs를 가짜 electron으로 돌린다. node 모듈은 따로 주지 않으면 진짜를 쓴다. data는 앱의 자료 폴더, storage는 safeStorage다 */
export function launch({ isPackaged = true, lock = true, dir = path.join(root, 'electron'), data = path.join(root, 'userData'), storage = fakeStorage(), order = [], modules = {}, fetch = async (url) => new Response(readFileSync(fileURLToPath(url))) } = {}) {
  const calls = { loaded: [], handlers: {}, privileges: [], order, windows: [], events: {}, external: [], boxes: [], paths: {}, quit: 0, downloads: [] }
  const electron = {
    app: {
      isPackaged,
      getPath: (name) => calls.paths[name] ?? (name === 'userData' ? data : path.join(root, name)),
      setName: (name) => { calls.order.push('name'); calls.name = name },
      setPath: (name, value) => { calls.order.push('path'); calls.paths[name] = value },
      requestSingleInstanceLock: () => { calls.order.push('lock'); return lock },
      quit: () => { calls.quit += 1 },
      whenReady: () => ({ then: (fn) => { calls.order.push('ready'); fn() } }),
      on: (name, fn) => { calls.events[name] = fn },
    },
    BrowserWindow: Object.assign(function (options) { const window = fakeWindow(options, calls); calls.windows.push(window); return window }, { getAllWindows: () => calls.windows.filter((window) => !window.destroyed) }),
    dialog: { showMessageBoxSync: (window, box) => { calls.boxes.push({ window, box }); return 1 } },
    shell: { openExternal: (url) => calls.external.push(url) },
    net: { fetch },
    safeStorage: storage,
    session: { defaultSession: { on: (name, fn) => { if (name === 'will-download') calls.downloads.push(fn) } } },
    protocol: {
      registerSchemesAsPrivileged: (list) => { calls.order.push('register'); calls.privileges.push(...list) },
      handle: (scheme, handler) => { calls.order.push('handle'); calls.handlers[scheme] = handler },
    },
  }
  const load = createRequire(import.meta.url)
  const run = (file) => { const module = { exports: {} }; new Function('require', 'module', '__dirname', text('electron/' + file))(need, module, dir); return module.exports }
  // electron 폴더의 다른 파일도 같은 가짜로 돌린다
  const need = (name) => (name === 'electron' ? electron : name.startsWith('./') ? run(name.slice(2)) : modules[name] ?? load(name))
  run('main.cjs')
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
