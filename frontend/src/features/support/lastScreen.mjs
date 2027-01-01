// 버그 제보에 적을 직전 화면의 주소 형태를 메모리에만 기억한다. 실제 ID는 남기지 않는다.

const SKIP = /^\/(settings|settings\/support|more)\/?$|^\/auth(\/|$)/
/** 라우트 경로에서 정규식과 반복 표시를 뺀다. */
export const screenPattern = (path) => String(path).replace(/\([^)]*\)|[?*+]/g, '')

let remembered = { owner: '', screen: '' }
export function rememberScreen(to, owner) {
  if (SKIP.test(to.path)) return
  remembered = { owner, screen: screenPattern(to.matched[to.matched.length - 1]?.path ?? '') }
}
/** 같은 계정이 기억한 값만 돌려준다. */
export const lastScreen = (owner) => (owner && remembered.owner === owner ? remembered.screen : '')
