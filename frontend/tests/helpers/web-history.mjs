// 브라우저의 창과 기록을 흉내 낸다. 실제 Vue Router의 web history를 Node에서 돌리는 시험이 함께 쓴다.
// vue-router는 window 없이 location과 history를 바로 읽는다
for (const name of ['location', 'history']) Object.defineProperty(globalThis, name, { configurable: true, get: () => globalThis.window?.[name] })
/** 웹뷰의 창과 기록. go는 브라우저처럼 바로 돌아오고 popstate는 나중에 온다. */
export function fakeWindow() {
  const heard = {}, entries = [{ state: null, url: 'http://app/' }]
  let at = 0
  // hash 방식은 '#/a'처럼 앞을 뺀 주소를 넘긴다
  const full = (url) => new URL(url, entries[at].url).href
  const win = {
    addEventListener: (type, fn, options) => { (heard[type] ??= []).push({ fn, once: options?.once }) },
    removeEventListener: (type, fn) => { heard[type] = (heard[type] ?? []).filter((entry) => entry.fn !== fn) },
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    get location() { return new URL(entries[at].url) },
    history: {
      get state() { return entries[at].state },
      get length() { return entries.length },
      pushState(state, _title, url) { entries.splice(at + 1, Infinity, { state: structuredClone(state), url: full(url) }); at += 1 },
      replaceState(state, _title, url) { entries[at] = { state: structuredClone(state), url: url ? full(url) : entries[at].url } },
      go(delta) {
        setTimeout(() => {
          if (!entries[at + delta]) return
          at += delta
          for (const entry of [...(heard.popstate ?? [])]) {
            if (entry.once) win.removeEventListener('popstate', entry.fn)
            entry.fn({ state: entries[at].state })
          }
        }, 0)
      },
      back() { this.go(-1) },
    },
    canGoBack: () => at > 0,
    path: () => new URL(entries[at].url).pathname,
  }
  return win
}
