// 시스템이 높은 대비(prefers-contrast: more)를 원할 때 고대비 모드를 제안할지 정한다(DESIGN.md 2장 Theme modes). 모드를 자동으로 바꾸지 않는다.
/** 닫음을 남기는 이 브라우저 저장 키. 계정 appearance 구역은 바꾸지 않는다(기기·브라우저의 설정을 가리키는 안내라서). */
export const CONTRAST_HINT_KEY = 'timeflow.theme.contrastHint'
export const PREFERS_MORE_CONTRAST = '(prefers-contrast: more)'

/** 이미 고대비를 쓰거나 시스템 따르기를 켠 사용자, 이미 닫은 사용자에게는 보이지 않는다. */
export const shouldSuggestContrast = ({ prefersMore, theme, followSystem, seen }) =>
  prefersMore === true && !seen && !followSystem && theme !== 'contrast'
