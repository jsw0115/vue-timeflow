// 비밀번호로 보이는 줄을 찾는다(설계 7절). 보고 글에서 빼는 기준이며 완전한 감지는 아니다. iOS 14라 lookbehind는 쓰지 않는다.
const WORD = /비밀번호|비번|패스워드|암호|password|passwd|pwd|pw/gi
const ID = /(^|[^a-z])id($|[^a-z])|아이디(?!어)/i
const PW = /(^|[^a-z])(pw|pwd)($|[^a-z])/i
// ID나 PW 바로 뒤에 한글이 아닌 값이 있다. 'ID/PW 찾기 화면'은 값이 없으므로 아니다
const ID_PW_VALUE = /((^|[^a-z])(id|pwd?)(?![a-z])|아이디(?!어))[\s:=/,·()&+|-]*(?!(id|pwd?)(?![a-z]))[^\s:=/,·()&+|ㄱ-ㅎㅏ-ㅣ가-힣-]/i
// 낱말 첫머리에서만 찾기 시작한다. 아니면 긴 줄에서 시작 자리마다 다시 훑어 화면이 멈춘다
const USER_PASS = /(^|[^a-z0-9._%+-])(?=[0-9._%+-]*[a-z])[a-z0-9._%+-]+:[^\s/@]+@[a-z0-9]/i
const ADDRESS = /[a-z][a-z0-9+.-]*:\/\/\S+|(\d{1,3}\.){3}\d{1,3}(:\d+)?(\/[a-z0-9._-]*)*/gi
// 아이디와 비밀번호 낱말 뒤에 각각 한글이 아닌 값이 있다. '아이디/비밀번호 찾기'는 값이 없으므로 아니다
const ID_WORD_VALUE = /(아이디(?!어)|(^|[^a-z])id(?![a-z]))[\s:=]+[^\s:=/ㄱ-ㅎㅏ-ㅣ가-힣].*(비번|비밀번호|패스워드|암호)[\s:=]+[^\s:=/ㄱ-ㅎㅏ-ㅣ가-힣]/i
/** 흔한 다른 표기를 맞춘다. pass는 시험 결과('pass: 30')와 섞이지 않게 영문과 숫자가 함께 있는 값 앞에서만 바꾼다. */
const normal = (line) => line.replace(/비밀\s+번호/g, '비밀번호').replace(/(^|[^a-z/])p\/w(?![a-z/])/gi, '$1pw').replace(/(^|[^a-z])pass(?=\s*[:=]\s*(?=[^\s/]*[a-z])[^\s/]*\d)/gi, '$1pw')
const ACCOUNT_VALUE = /[^\s/]\s*\/\s*[^\s/ㄱ-ㅎㅏ-ㅣ가-힣]{3,}/
// 아래 둘은 뒤에 다른 영문·숫자가 없을 때만 맞는다. 잘못 잡는 것보다 진짜 비밀번호를 놓치는 것이 나쁘다
// '서버 점검 / nginx 재시작'은 계정과 값이 아니라 서버 작업 둘이다
// shortcut: 여기 적은 서버 프로그램 이름만 안다. 'qwerty 점검'과 가를 수 없어 다른 이름은 계속 비밀번호로 본다. 잘못 잡는 이름이 나오면 더한다
const TWO_JOBS = /^[가-힣\s.,()·-]*(?:점검|배포|설치|재시작|재기동|업데이트|패치|백업|복구|중지)\s*\/\s*(?:nginx|apache|httpd|tomcat|php-fpm|mysql|mariadb|postgresql|mongodb|redis|kafka|rabbitmq|elasticsearch|jenkins|docker|haproxy)\s+(?:점검|배포|설치|재시작|재기동|업데이트|패치|백업|복구|중지)[가-힣\s.,()·-]*$/i
// 비밀번호 낱말 뒤의 'SHA256 해시'는 값이 아니라 방식 이름이다. 화살표 뒤는 값일 수 있어 보지 않는다
const HASH_NAME = /^[은는이가를을도]?\s+(?:sha-?\d{3}|aes-?\d{3}|pbkdf2|argon2(?:id)?)(?:으?로)?\s+(?:해시|해싱|암호화)[가-힣\s.,()·-]*$/i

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
    // 값 앞의 화살표와 띄어 쓴 줄표는 건너뛴다
    const rest = after.replace(/^(은|는|이|가|를|을|도)/, '').replace(/^\s*(?:(?:->|→)\s*|-\s+)/, ' ')
    // 낱말 뒤 : = / 와 값. 앞뒤가 모두 /면 주소 경로로 본다
    // '비밀번호/계정 관리'처럼 / 뒤가 한글이면 나열로 본다
    const separator = /^\s*(?:([:：=])\s*\S|(\/)\s*[^\sㄱ-ㅎㅏ-ㅣ가-힣])/.exec(rest)
    if (separator && !(separator[2] && before.endsWith('/'))) return true
    if (HASH_NAME.test(after) && !before.split(/\s+/).some(mixed)) continue
    // '비번 123456'. '1000자'처럼 한글이 붙으면 값이 아니다
    if (/^\s*\d{4,}(?=$|[\s,.)])/.test(rest) || after.split(/\s+/).some(strong)) return true
    // 영문 낱말에 붙은 글은 괄호·따옴표로 시작할 때만 값이다(password-reset 같은 이름은 값이 아니다)
    const value = /^(\s*)([^\sㄱ-ㅎㅏ-ㅣ가-힣]+)/.exec(rest)
    if (value && (value[1] || rest !== after || !/^[a-z]/.test(word) || /^[([{"'<]/.test(value[2])) && mixed(value[2])) return true
  }
  return false
}

export function isSecretLine(line) {
  const text = normal(String(line ?? ''))
  if (namesPassword(text) || (ID.test(text) && PW.test(text) && ID_PW_VALUE.test(text)) || ID_WORD_VALUE.test(text) || USER_PASS.test(text.replace(/mailto:/gi, ''))) return true
  const rest = text.replace(ADDRESS, ' ')
  return rest !== text && ACCOUNT_VALUE.test(rest) && !TWO_JOBS.test(rest)
}

/** 일지 하나에서 감지한 곳. 보고에서 뺀 항목도 저장은 되므로 함께 본다. */
export function secretLines(log) {
  return (log?.items ?? []).flatMap((item) => [
    ['title', 0, item.title],
    ['sub', 0, item.sub],
    ...(item.details ?? []).map((text, index) => ['details', index, text]),
  ].filter(([, , text]) => isSecretLine(text)).map(([field, index, text]) => ({ itemId: item.id, field, index, text })))
}

// 배열 원소의 짝. id가 있으면 id, [projectId, md]처럼 배열이면 마지막 값(글)을 뺀 앞부분, 나머지는 순번이다
const twin = (part, index, saved) => {
  if (Array.isArray(part)) return saved?.find?.((one) => String(one.slice(0, -1)) === String(part.slice(0, -1)))
  return part?.id == null ? saved?.[index] : saved?.find?.((one) => one?.id === part.id)
}
// 글마다 change(글, saved의 같은 칸)를 적용한다
const eachText = (value, change, saved) => {
  if (typeof value === 'string') return change(value, saved)
  // 낱말 목록은 한 칸의 여러 줄로 본다. 순번으로 짝지으면 다른 낱말이 들어온다
  if (Array.isArray(value) && value.length && value.every((part) => typeof part === 'string' && !part.includes('\n'))) {
    const lines = change(value.join('\n'), Array.isArray(saved) ? saved.join('\n') : undefined)
    return lines ? lines.split('\n') : []
  }
  // 배열 바로 안의 배열은 [projectId, md] 같은 튜플이라 값마다 본다
  if (Array.isArray(value)) return value.map((part, index) => {
    const pair = twin(part, index, saved)
    return Array.isArray(part) ? part.map((cell, at) => eachText(cell, change, pair?.[at])) : eachText(part, change, pair)
  })
  return value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key, part]) => [key, eachText(part, change, saved?.[key])])) : value
}
function secretsIn(value) {
  const found = []
  eachText(value, (text) => { found.push(...text.split('\n').filter(isSecretLine)) })
  return found
}
// 뺀 줄의 자리표. 번호는 계정에 저장된 기록(saved)의 몇 번째 비밀번호 줄인지이고, 저장된 적이 없으면 번호가 없다
const HELD = /^\0(\d*)$/
/** 만료 때 보관할 글에서 비밀번호로 보이는 줄을 자리표로 바꾼다. 줄의 글자는 남지 않는다. */
export function hideSecrets(value, saved = null) {
  const known = secretsIn(saved)
  return eachText(value, (text) => text.split('\n').map((line) => (isSecretLine(line) ? '\0' + (known.includes(line) ? known.indexOf(line) : '') : line)).join('\n'))
}
/** 계정에 없어 되살릴 수 없는 줄(번호 없는 자리표)이 있는지. 번호가 있는 자리표는 채울 때 돌아오므로 잃은 것이 아니다. */
export const hasHidden = (value) => /\\u0000(?!\d)/.test(JSON.stringify(value) ?? '')
/**
 * 자리표를 saved의 줄로 바꿔, 다시 저장할 때 계정의 줄이 남게 한다. saved가 없으면 자리표를 버린다.
 * 번호가 있으면 그 줄이고, 없으면 saved의 같은 칸에서 글에 없는 줄을 차례로 쓴다(마지막 자리표가 나머지를 모두 받는다).
 * 저장된 적 없는 줄(번호 없음)이 있던 칸은 어느 줄을 고친 것인지 몰라 평범한 줄까지 모두 남긴다. 그 밖에는 비밀번호 줄만 남긴다.
 * changed는 보관한 뒤 saved가 바뀐 것이라 번호를 쓰지 않는다. 자리표가 없는 칸에는 줄을 되살리지 않는다.
 */
export function showSecrets(value, saved = null, changed = false) {
  const known = secretsIn(saved)
  return eachText(value, (text, before) => {
    const rest = typeof before === 'string' ? before.split('\n') : []
    const take = (line) => { const index = rest.indexOf(line); if (index >= 0) rest.splice(index, 1) }
    let open = 0, unsaved = false
    const lines = text.split('\n').map((line) => {
      const at = HELD.exec(line)?.[1]
      if (at === undefined) { take(line); return line }
      if (at === '') unsaved = true
      if (changed || at === '') { open++; return null }
      take(known[at])
      return known[at] ?? []
    })
    const left = unsaved ? rest : rest.filter(isSecretLine)
    return lines.flatMap((line) => (line === null ? left.splice(0, --open ? 1 : left.length) : line)).join('\n')
  }, saved)
}
/** 보관한 글(kept)의 자리표를 saved의 비밀번호 줄로 보면 둘이 같은지. 뺀 줄까지 이미 저장됐는지 볼 때 쓴다. */
export const sameHidden = (kept, saved) => JSON.stringify(eachText(kept, (text) => text.replace(/^\0\d+$/gm, '\0'))) === JSON.stringify(hideSecrets(saved))
