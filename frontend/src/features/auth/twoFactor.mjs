// 2단계 인증 화면(로그인, 보안 · 계정, 비밀번호 변경, 탈퇴, 관리자 셸)이 함께 쓰는 값과 문구.

/** 이만큼 남으면 복구 코드를 새로 받으라고 알린다. */
export const LOW_RECOVERY = 3
/** 등록 확인의 409는 이것과 '이미 등록했다' 둘이고, 서버의 문구로만 갈린다(TwoFactorCodes.restart). */
export const START_OVER = '등록을 처음부터 다시 시작해 주세요.'

/** 서버가 코드 칸에 대해 하는 말(TwoFactorCodes·SettingsService). 비밀번호와 코드를 함께 받는 폼이 오류를 둘 칸을 이것으로 고른다. */
export const CODE_REFUSALS = [
  '인증 앱 코드를 입력해 주세요',
  '인증 앱 코드를 입력해 주세요.',
  '인증 앱 코드와 복구 코드 가운데 하나만 입력해 주세요.',
  '코드가 맞지 않아요. 앱에 보이는 코드를 다시 입력해 주세요. 계속 맞지 않으면 휴대폰의 시각이 자동으로 맞춰져 있는지 확인해 주세요.',
  '복구 코드가 맞지 않아요. 이미 쓴 코드인지 확인해 주세요.',
  '이미 쓴 코드예요. 앱의 숫자가 바뀌면 새 코드를 입력해 주세요.',
  '인증 앱 코드를 확인할 수 없는 상태예요. 복구 코드로 들어와 인증 앱을 다시 등록해 주세요.',
]

export const cleanCode = (text) => String(text).replace(/\s/g, '')
/** TwoFactorField의 값을 요청 본문의 칸으로 바꾼다. 비었으면 null이다. */
export function codeBody({ recovery, text }) {
  const code = cleanCode(text)
  return code ? (recovery ? { recoveryCode: code } : { code }) : null
}
/** 비어 있을 때 칸 아래에 둘 글자. */
export const emptyCodeText = ({ recovery }) => (recovery ? '복구 코드를 입력해 주세요.' : '인증 앱 코드를 입력해 주세요.')
/** 4자씩 끊어 좁은 화면에서도 옮겨 적기 쉽게 한다. */
export const groupKey = (text) => text.match(/.{1,4}/g).join(' ')

/** 답을 받지 못했으면 연결을 확인하라고(lost), 받았으면 서버의 까닭을 보인다. error는 던져진 오류나 { status, message }다. */
export function twoFactorErrorText({ status, message }, lost = '코드를 확인하지 못했어요. 연결을 확인하고 다시 시도해 주세요.') {
  return !status || status === 504 || !message ? lost : message
}
