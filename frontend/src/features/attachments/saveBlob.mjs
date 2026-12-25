// 파일 내보내기 한 곳. 웹은 임시 a[download] 링크로 내려받고(데스크톱은 저장 창의 결과까지 기다린다), 앱(Capacitor)은 캐시 exports/에 쓴 뒤 기기의 공유 창을 연다(웹뷰는 a[download]를 무시한다).
import { inApp, session } from '../auth/session.js'
import { tr } from '../../store/locale.js'

export const SAVE_FAILED = '파일을 저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.'
const FOLDER = { path: 'exports', directory: 'CACHE' }
// 3의 배수라야 조각마다 만든 base64를 이어 붙여도 원본과 같다. 통째로 넘기면 큰 파일에서 앱 메모리가 모자란다
const PIECE = 3 * 1024 * 1024
// 첨부 화면들은 status가 없는 오류를 서버 연결 실패로 읽는다
const failed = (cause) => Object.assign(new Error(SAVE_FAILED, { cause }), { status: 400, local: true })

// 플러그인은 앱에서만 내려받는다
async function load() {
  const [{ Capacitor }, { Filesystem }, { Share }] = await Promise.all([import('@capacitor/core'), import('@capacitor/filesystem'), import('@capacitor/share')])
  return { platform: Capacitor.getPlatform(), Filesystem, Share }
}

/** 파일 이름에 못 쓰는 글자를 바꾸고 기기 한도(UTF-8 255바이트)로 줄인다. 확장자는 남긴다. */
export function safeName(name) {
  const clean = String(name).normalize('NFC').replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g, '_')
  if (/^\.*$/.test(clean)) return 'file'
  const [, stem, ext = ''] = clean.match(/^(.*?)(\.[^.]{1,10})?$/s)
  const letters = [...stem]
  while (new TextEncoder().encode(letters.join('') + ext).length > 255) letters.pop()
  return letters.join('') + ext
}

async function base64(piece) {
  const bytes = new Uint8Array(await piece.arrayBuffer())
  let text = ''
  // 한 번에 펼치면 인자 수 한도를 넘는다
  for (let at = 0; at < bytes.length; at += 0x8000) text += String.fromCharCode(...bytes.subarray(at, at + 0x8000))
  return btoa(text)
}

// 지우기와 저장을 한 줄로 세운다. Android는 부른 순서대로 끝낸다는 보장이 없어, 겹치면 지우기가 방금 쓴 파일이나 보내는 파일을 지운다
let turn = Promise.resolve()
function inTurn(run) {
  const mine = turn.then(run)
  turn = mine.catch(() => {})
  return mine
}
// 폴더가 없어도 실패로 온다
const empty = ({ Filesystem }) => Filesystem.rmdir({ ...FOLDER, recursive: true }).catch(() => {})

// 남는 위험: 보낸 파일을 받는 앱이 아직 열지 않았는데 로그아웃하면 그 앱은 읽지 못한다. 앞 계정의 자료를 남기지 않는 쪽을 골랐다
/** 내보낸 임시 파일을 지운다. 받은 앱이 아직 읽고 있을 수 있어 공유 직후가 아니라 다음 저장 전, 앱을 켤 때, 계정이 바뀔 때(로그아웃·만료·탈퇴) 지운다. */
export async function clearExports(plugins) {
  if (inApp) await inTurn(async () => empty(plugins ?? await load()))
}

/** 이미 있는 파일을 공유 창으로 보낸다(앱 전용). */
export async function shareFile(uri, name, plugins) {
  const { platform, Share } = plugins ?? await load()
  // Android는 인쇄처럼 파일을 받고도 취소로, Drive에서 올리지 않고 돌아와도 성공으로 답한다. 어느 쪽도 믿을 수 없다(실측 2026-12-25)
  const known = (status) => ({ status: platform === 'ios' ? status : 'unknown' })
  try { await Share.share({ title: name, files: [uri] }) } catch (error) {
    if (error?.message !== 'Share canceled') throw failed(error)
    return known('cancelled')
  }
  return known('shared')
}

// 공유 창이 열린 동안의 두 번째 저장은 기다리지 않고 실패로 알린다. 기다리면 창을 닫자마자 다른 창이 열린다
let saving = false
/** 파일을 만들어 공유 창으로 보낸다(앱 전용). make(native, file)은 캐시 exports/<file>에 파일을 만들고 uri를 돌려준다. */
export async function shareMade(name, make, plugins) {
  if (saving) throw failed()
  saving = true
  const owner = session.userId, file = safeName(name)
  try {
    return await inTurn(async () => {
      const native = plugins ?? await load()
      await empty(native)
      let result
      try {
        const uri = await make(native, file)
        // 만드는 사이 로그아웃했으면 앞 계정의 파일로 공유 창을 열지 않는다
        if (session.userId !== owner) throw failed()
        return result = await shareFile(uri, file, native)
      } finally {
        // 취소했거나 실패했으면 읽는 앱이 없다
        if (!result || result.status === 'cancelled') await empty(native)
      }
    })
  } catch (error) { throw error.local ? error : failed(error) } finally { saving = false }
}

const saveInApp = (blob, name, plugins) => shareMade(name, async ({ Filesystem }, file) => {
  const target = { path: FOLDER.path + '/' + file, directory: FOLDER.directory }
  const { uri } = await Filesystem.writeFile({ ...target, data: await base64(blob.slice(0, PIECE)), recursive: true })
  for (let at = PIECE; at < blob.size; at += PIECE) await Filesystem.appendFile({ ...target, data: await base64(blob.slice(at, at + PIECE)) })
  return uri
}, plugins)

/** 파일을 내보내고 결과를 돌려준다. 웹과 데스크톱은 누른 자리에서 바로(첫 await 전에) 링크를 누른다. env와 plugins는 시험에서 바꿔 끼우는 자리다. */
export async function saveBlob(blob, name, env = globalThis, plugins) {
  if (inApp) return saveInApp(blob, name, plugins)
  const url = env.URL.createObjectURL(blob)
  const link = env.document.createElement('a')
  link.href = url
  link.download = name
  env.document.body.appendChild(link)
  // 데스크톱은 저장 창에서 고른 결과를 알려 준다(electron/preload.cjs). 누르기 전에 듣기 시작한다
  const result = env.timeflowDesktop?.downloadResult?.(url)
  link.click()
  link.remove()
  if (!result) {
    // 곧바로 해제하면 일부 브라우저가 내려받기를 시작하기 전에 주소를 잃는다
    env.setTimeout(() => env.URL.revokeObjectURL(url), 1000)
    return { status: 'downloaded' }
  }
  const state = await result
  env.URL.revokeObjectURL(url)
  if (state === 'completed') return { status: 'downloaded' }
  // dialog는 공유 창이 아니라 저장 창에서 취소했다는 표시다(savedText)
  if (state === 'cancelled') return { status: 'cancelled', dialog: true }
  throw failed()
}

/** 저장 결과를 화면 문구로 바꾼다. 웹(내려받기)은 화면이 쓰던 webText를 그대로 돌려준다. */
export function savedText(result, webText) {
  if (result?.status === 'shared') return tr('파일을 보냈어요.')
  if (result?.status === 'cancelled') return result.dialog ? tr('저장하지 않았어요.') : tr('공유 창을 닫아서 저장하지 않았어요.')
  if (result?.status === 'unknown') return tr('공유 창을 열었어요. 저장할 곳을 골랐다면 거기에서 확인해 주세요.')
  if (result?.status === 'printed') return tr('인쇄 화면을 열었어요. PDF로 저장했다면 고른 곳에서 확인해 주세요.')
  return webText
}
