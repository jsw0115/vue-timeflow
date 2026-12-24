// 비밀번호를 바꾸고, 서버가 준 새 토큰으로 이 기기의 로그인을 잇는다(DEC-174). 비밀번호 규칙은 passwordPolicy.mjs에 있다.
import { replaceTokens } from './session.js'

/** 바뀌었으면 changed, 답이 없거나 서버 오류라 바뀌었는지 모르면 unknown이다. 바뀌지 않은 것이 확실하면 화면에 보일 이유(message)를 담아 던진다. */
export async function changePassword({ currentPassword, newPassword }) {
  const { status, message } = await replaceTokens('/api/user/password', { method: 'PUT', body: JSON.stringify({ currentPassword, newPassword }) })
  if (status >= 400 && status < 500) throw Object.assign(new Error(message || '서버 응답을 확인하지 못했습니다. 연결 상태를 확인하고 다시 시도해주세요.'), { status })
  return { status: status === 200 ? 'changed' : 'unknown' }
}
