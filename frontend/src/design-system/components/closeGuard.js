// 작성 중인 창을 닫기 전에 묻는 순서(TbModal). 묻는 중의 두 번째 요청과, 묻는 사이 사라진 창은 닫지 않는다.
export function closeGuard({ isDirty, ask, close }) {
  let asking = false
  let gone = false
  return {
    async request() {
      if (asking || gone) return
      if (!isDirty()) return close()
      asking = true
      const discard = await ask()
      asking = false
      if (discard && !gone) close()
    },
    dispose() { gone = true },
  }
}
