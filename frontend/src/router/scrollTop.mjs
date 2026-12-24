// 라우트 path가 바뀌면 스크롤 상자인 본문(#main-content)을 맨 위로 올린다. router.afterEach에 건다.
// scrollBehavior는 window가 대상이고 화면이 그려진 뒤 불려 새 화면의 자체 스크롤을 덮는다. afterEach는 그리기 전이다.
export function scrollTopOnPathChange(to, from, failure) {
  // 취소·중복 이동, 같은 화면의 탭·쿼리·해시 변경은 읽던 위치를 둔다
  if (failure || to.path === from.path) return
  globalThis.document?.getElementById('main-content')?.scrollTo({ top: 0 })
}
