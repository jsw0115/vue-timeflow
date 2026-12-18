// 보이는 화면 높이의 1%를 --vh로 둔다. 100dvh를 못 쓰는 iOS 14 Safari의 셸 높이 대체다(D13, PLATFORM 4-6절).
export function installViewportHeight(win = window) {
  const update = () => win.document.documentElement.style.setProperty('--vh', `${win.innerHeight / 100}px`)
  update()
  win.addEventListener('resize', update)
  return () => win.removeEventListener('resize', update)
}
