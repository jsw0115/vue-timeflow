const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('timeflowDesktop', {
  platform: process.platform,
  isDesktop: true
})

// 이탈 확인 창(main.cjs)이 화면의 표시 언어를 따르게 <html lang> 값만 알린다. 그 창은 곧바로 답해야 해서 뜰 때 물어볼 수 없다
window.addEventListener('DOMContentLoaded', () => {
  const root = document.documentElement
  const send = () => ipcRenderer.send('timeflow:language', root.lang)
  send()
  new MutationObserver(send).observe(root, { attributeFilter: ['lang'] })
})
