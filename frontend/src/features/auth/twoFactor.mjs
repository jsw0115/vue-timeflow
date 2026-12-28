// 관리자 2단계 인증 화면(로그인·관리자 셸)이 함께 쓰는 값과 문구.

/** 이만큼 남으면 복구 코드를 새로 받으라고 알린다. */
export const LOW_RECOVERY = 3
/** 등록 확인의 409는 이것과 '이미 등록했다' 둘이고, 서버의 문구로만 갈린다(AdminTwoFactorService.restart). */
export const START_OVER = '등록을 처음부터 다시 시작해 주세요.'

export const cleanCode = (text) => String(text).replace(/\s/g, '')
/** 4자씩 끊어 좁은 화면에서도 옮겨 적기 쉽게 한다. */
export const groupKey = (text) => text.match(/.{1,4}/g).join(' ')

/** 답을 받지 못했으면 연결을 확인하라고(lost), 받았으면 서버의 까닭을 보인다. error는 던져진 오류나 { status, message }다. */
export function twoFactorErrorText({ status, message }, lost = '코드를 확인하지 못했어요. 연결을 확인하고 다시 시도해 주세요.') {
  return !status || status === 504 || !message ? lost : message
}
