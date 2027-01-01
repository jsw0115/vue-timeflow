// 비밀번호를 바꾸고, 서버가 준 새 토큰으로 이 기기의 로그인을 잇는다(DEC-174). 비밀번호 규칙은 passwordPolicy.mjs에 있다.
import { reactive, watch } from 'vue'
import { replaceTokens, session } from './session.js'
import { CODE_REFUSALS } from './twoFactor.mjs'

const blank = () => ({ busy: false, result: null })
/**
 * 프로필 화면이 보이는 상태. 화면을 떠났다 돌아와도 이어지게 모듈에 둔다. 비밀번호는 넣지 않는다.
 * busy면 changePassword를 부르지 않는다. 답을 기다리는 동안 또 바꾸면 첫 변경이 둘째의 토큰을 끊어 로그아웃된다.
 * result는 마지막 답이고, 30초 뒤에 늦게 온 답도 넣는다: { status: 'changed' | 'unknown' } 또는 { status: 'refused', code, message }.
 */
export const passwordChange = reactive(blank())
let turn = null // 마지막으로 보낸 변경. 계정이 바뀌면 비워 앞 계정의 답을 버린다
watch(() => session.userId, () => { turn = null; Object.assign(passwordChange, blank()) }, { flush: 'sync' })

function read({ status, message }) {
  // 서버가 코드를 확인할 수 없다고 한 503도 바꾸지 않은 것이 확실하다
  if ((status >= 400 && status < 500) || CODE_REFUSALS.includes(message)) return { status: 'refused', code: status, message: message || '서버 응답을 확인하지 못했습니다. 연결 상태를 확인하고 다시 시도해주세요.' }
  return { status: status === 200 ? 'changed' : 'unknown' }
}

/** 바뀌었으면 changed, 답이 없거나 서버 오류라 바뀌었는지 모르면 unknown이다. 바뀌지 않은 것이 확실하면 화면에 보일 이유(message)를 담아 던진다. 2단계 인증을 쓰면 code나 recoveryCode도 받는다(codeBody). */
export async function changePassword({ currentPassword, newPassword, code, recoveryCode }) {
  const mine = turn = {}
  const show = (values) => { if (turn === mine) Object.assign(passwordChange, values) }
  show({ busy: true, result: null })
  let late
  try {
    const answer = await replaceTokens('/api/user/password', { method: 'PUT', body: JSON.stringify({ currentPassword, newPassword, code, recoveryCode }) })
    late = answer.late
    const result = read(answer)
    if (result.status === 'refused') throw Object.assign(new Error(result.message), { status: result.code })
    show({ result })
    return result
  } catch (error) {
    show({ result: { status: 'refused', code: error.status, message: error.message } })
    throw error
  } finally {
    // 30초에 unknown을 줘도 요청은 살아 있다. 끝날 때까지 다시 보내지 못하게 하고, 늦게 온 답으로 결과를 고친다
    if (late) late.then(read, () => ({ status: 'unknown' })).then((result) => show({ busy: false, result }))
    else show({ busy: false })
  }
}
