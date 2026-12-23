// 비밀번호로 보이는 줄을 찾는다(설계 7절). 보고 글에서 빼는 기준이며 완전한 감지는 아니다. iOS 14라 lookbehind는 쓰지 않는다.
const WORD = /비밀번호|비번|패스워드|암호|password|passwd|pwd|pw/gi
const ID = /(^|[^a-z])id($|[^a-z])|아이디(?!어)/i
const PW = /(^|[^a-z])(pw|pwd)($|[^a-z])/i
// ID나 PW 바로 뒤에 한글이 아닌 값이 있다. 'ID/PW 찾기 화면'은 값이 없으므로 아니다
const ID_PW_VALUE = /((^|[^a-z])(id|pwd?)(?![a-z])|아이디(?!어))[\s:=/,·()&+|-]*(?!(id|pwd?)(?![a-z]))[^\s:=/,·()&+|ㄱ-ㅎㅏ-ㅣ가-힣-]/i
// 낱말 첫머리에서만 찾기 시작한다. 아니면 긴 줄에서 시작 자리마다 다시 훑어 화면이 멈춘다
const USER_PASS = /(^|[^a-z0-9._%+-])(?=[0-9._%+-]*[a-z])[a-z0-9._%+-]+:[^\s/@]+@[a-z0-9]/i
const ADDRESS = /[a-z][a-z0-9+.-]*:\/\/\S+|(\d{1,3}\.){3}\d{1,3}(:\d+)?(\/[a-z0-9._-]*)*/gi
const ACCOUNT_VALUE = /[^\s/]+\s*\/\s*[^\s/ㄱ-ㅎㅏ-ㅣ가-힣]{3,}/

const bare = (token) => token.replace(/^[(["'<]+|[)\]"'>,.]+$/g, '')
/** 6자 이상의 한글 없는 낱말 중 영문에 숫자나 기호가 섞인 것. grant_type처럼 이름을 잇는 _ - . 만 섞인 것은 아니다. */
function mixed(token) {
  const word = bare(token)
  return word.length >= 6 && /[a-z]/i.test(word) && /[^a-z_.-]/i.test(word)
}
/** 영문·숫자·!$%^*~가 모두 있는 낱말. 비밀번호 낱말과 떨어져 있어도 값으로 본다('비번 변경 abc123!'). */
const strong = (token) => mixed(token) && /\d/.test(token) && /[!$%^*~]/.test(token) && !token.includes('://')

function namesPassword(line) {
  for (const match of line.matchAll(WORD)) {
    const word = match[0].toLowerCase(), before = line.slice(0, match.index), after = line.slice(match.index + word.length)
    if ((word === 'pw' || word === 'pwd') && (/[a-z]$/i.test(before) || /^[a-z]/i.test(after))) continue
    const rest = after.replace(/^(은|는|이|가|를|을|도)/, '')
    // 낱말 뒤 : = / 와 값. 앞뒤가 모두 /면 주소 경로로 본다
    // '비밀번호/계정 관리'처럼 / 뒤가 한글이면 나열로 본다
    const separator = /^\s*(?:([:：=])\s*\S|(\/)\s*[^\sㄱ-ㅎㅏ-ㅣ가-힣])/.exec(rest)
    if (separator && !(separator[2] && before.endsWith('/'))) return true
    // '비번 123456'. '1000자'처럼 한글이 붙으면 값이 아니다
    if (/^\s*\d{4,}(?=$|[\s,.)])/.test(rest) || after.split(/\s+/).some(strong)) return true
    // 영문 낱말에 붙은 글은 괄호·따옴표로 시작할 때만 값이다(password-reset 같은 이름은 값이 아니다)
    const value = /^(\s*)([^\sㄱ-ㅎㅏ-ㅣ가-힣]+)/.exec(rest)
    if (value && (value[1] || rest !== after || !/^[a-z]/.test(word) || /^[([{"'<]/.test(value[2])) && mixed(value[2])) return true
  }
  return false
}

export function isSecretLine(line) {
  const text = String(line ?? '')
  if (namesPassword(text) || (ID.test(text) && PW.test(text) && ID_PW_VALUE.test(text)) || USER_PASS.test(text.replace(/mailto:/gi, ''))) return true
  const rest = text.replace(ADDRESS, ' ')
  return rest !== text && ACCOUNT_VALUE.test(rest)
}

/** 일지 하나에서 감지한 곳. 보고에서 뺀 항목도 저장은 되므로 함께 본다. */
export function secretLines(log) {
  return (log?.items ?? []).flatMap((item) => [
    ['title', 0, item.title],
    ['sub', 0, item.sub],
    ...(item.details ?? []).map((text, index) => ['details', index, text]),
  ].filter(([, , text]) => isSecretLine(text)).map(([field, index, text]) => ({ itemId: item.id, field, index, text })))
}
