// 라우트 path가 바뀌면 스크롤 상자인 본문(#main-content)과 window를 맨 위로 올린다. router.afterEach에 건다.
// scrollBehavior는 화면이 그려진 뒤 불려 새 화면의 자체 스크롤을 덮는다. afterEach는 그리기 전이다.
export function scrollTopOnPathChange(to, from, failure) {
  // 취소·중복 이동, 같은 화면의 탭·쿼리·해시 변경은 읽던 위치를 둔다
  if (failure || to.path === from.path) return
  // 그리기 전이라 DOM은 아직 이전 화면이다. 새 화면의 스크롤 상자를 알 수 없어 둘 다 올린다(로그인·가입·시작 설정·약관은 window)
  globalThis.document?.getElementById('main-content')?.scrollTo({ top: 0 })
  globalThis.window?.scrollTo?.({ top: 0 })
}
