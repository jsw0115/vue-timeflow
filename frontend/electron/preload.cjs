const { contextBridge, ipcRenderer } = require('electron')

// 인쇄 창(about:blank)은 Electron이 주 창의 설정을 베껴 이 preload가 붙을 수 있고, 창 옵션으로는 뺄 수 없다. 거기에는 다리를 놓지 않는다
if (window.location.protocol !== 'about:') {
  contextBridge.exposeInMainWorld('timeflowDesktop', {
    platform: process.platform,
    isDesktop: true,
    // 로그인 값(login.cjs). 값은 JSON 글자다
    readLogin: () => ipcRenderer.invoke('timeflow:login:read'),
    writeLogin: (value) => ipcRenderer.invoke('timeflow:login:write', value)
  })

  // 이탈 확인 창(main.cjs)이 화면의 표시 언어를 따르게 <html lang> 값만 알린다. 그 창은 곧바로 답해야 해서 뜰 때 물어볼 수 없다
  window.addEventListener('DOMContentLoaded', () => {
    const root = document.documentElement
    const send = () => ipcRenderer.send('timeflow:language', root.lang)
    send()
    new MutationObserver(send).observe(root, { attributeFilter: ['lang'] })
  })
}
