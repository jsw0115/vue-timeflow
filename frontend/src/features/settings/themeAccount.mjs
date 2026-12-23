// 화면 테마(라이트·다크·고대비·파스텔과 시스템 따르기)를 계정 환경설정의 appearance 구역에 읽고 저장한다(DESIGN.md 2장 Theme modes, DESIGN_SYSTEM 12-2).
// 모드를 더할 때: 이 앱보다 앞선 판은 모르는 모드를 라이트로 읽고, 계정 값은 그 판이 "적용하기"를 눌러야만 바뀐다(백엔드는 appearance 내용을 검사하지 않는다).
import { readForSave } from '../start/startAccount.mjs'

export const THEME_MODES = Object.freeze(['light', 'dark', 'contrast', 'pastel'])
export const THEME_DEFAULT = Object.freeze({ theme: 'light', followSystem: false })
export const SECTION_PATH = '/api/settings/appearance'

/**
 * 저장값을 새 모양으로 읽는다. 이전 판 세피아와 알 수 없는 모드는 라이트, accent·customAccent는 버린다. 객체가 아니면 null이다.
 * 백엔드는 appearance 내용을 검사하지 않으므로 이전 판 값이 그대로 올 수 있다.
 */
export function cleanTheme(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  return { theme: THEME_MODES.includes(value.theme) ? value.theme : 'light', followSystem: value.followSystem === true }
}

/** 이전 판에서 세피아를 쓰던 저장값인지. 이관 안내를 한 번 보일지 정한다. */
export const wasSepia = value => value?.theme === 'sepia'

export const sameTheme = (a, b) => ['theme', 'followSystem'].every(key => a?.[key] === b?.[key])

/**
 * request는 apiRequest처럼 성공 응답의 data를 돌려주고 실패면 status를 담아 던진다.
 * 저장은 appearance 구역의 다른 값을 지우지 않도록 읽어서 합친 뒤 version과 함께 보낸다. 처음 저장이면 version을 보내지 않는다.
 * theme 객체는 { theme, followSystem }만 쓴다. 이전 판 앱은 accent가 없는 값을 null로 읽어 자기 로컬 테마를 유지한다.
 */
export function createThemeAccount({ request, owner = () => null }) {
  return {
    async load() {
      const row = await request(SECTION_PATH)
      return cleanTheme(row?.value?.theme)
    },
    async save(theme) {
      // 읽기는 너그럽게, 쓰기는 엄격하게: 네 모드 밖의 값은 보내지 않는다
      if (!THEME_MODES.includes(theme?.theme)) throw new Error('알 수 없는 테마 값이에요.')
      const clean = cleanTheme(theme)
      const row = await readForSave(request, SECTION_PATH, owner)
      const value = { ...(row?.value && typeof row.value === 'object' && !Array.isArray(row.value) ? row.value : {}), theme: clean }
      const body = row?.version ? { value, version: row.version } : { value }
      const saved = await request(SECTION_PATH, { method: 'POST', body: JSON.stringify(body) })
      return cleanTheme(saved?.value?.theme) ?? clean
    },
  }
}

export function themeErrorText(error) {
  // 시간 초과는 서버에 반영됐을 수 있어 못 했다고 하지 않는다(IMP-062 (4))
  if (error?.timeout) return error.message
  if (error?.status === 409) return '다른 기기에서 설정이 바뀌었어요. 화면을 새로 고친 뒤 다시 적용해 주세요. 기존 설정을 유지했어요.'
  return '테마를 저장하지 못했어요. 기존 설정을 유지했어요.'
}
