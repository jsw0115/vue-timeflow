// 화면 테마의 계정 저장(appearance 구역)이 다른 설정을 지우지 않고 version을 지키며, 모드 셋과 시스템 따르기만 저장하는지 검사한다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { cleanTheme, createThemeAccount, sameTheme, themeErrorText, THEME_DEFAULT, THEME_MODES, SECTION_PATH } from '../src/features/settings/themeAccount.mjs'

function server(initial) {
  const calls = []
  let row = initial
  const request = async (path, options = {}) => {
    calls.push([options.method ?? 'GET', path, options.body ? JSON.parse(options.body) : undefined])
    if (options.method === 'POST') { const body = JSON.parse(options.body); row = { id: 'appearance', version: (row?.version ?? 0) + 1, value: body.value }; return row }
    return row
  }
  return { request, calls }
}

test('모드는 넷이고, 알 수 없는 모드는 라이트, 객체가 아니면 null, 강조색은 버린다', () => {
  assert.deepEqual(THEME_MODES, ['light', 'dark', 'contrast', 'pastel'])
  assert.deepEqual(cleanTheme({ theme: 'pastel', followSystem: true }), { theme: 'pastel', followSystem: true })
  assert.deepEqual(THEME_DEFAULT, { theme: 'light', followSystem: false })
  assert.deepEqual(cleanTheme({ theme: 'neon', accent: 'forest' }), { theme: 'light', followSystem: false })
  assert.equal(cleanTheme(null), null)
  assert.deepEqual(cleanTheme({ theme: 'dark', accent: 'custom', customAccent: 'red', followSystem: 'yes' }), { theme: 'dark', followSystem: false })
  assert.equal(sameTheme(THEME_DEFAULT, { ...THEME_DEFAULT }), true)
  assert.equal(sameTheme(THEME_DEFAULT, { ...THEME_DEFAULT, theme: 'dark' }), false)
  assert.equal(sameTheme(THEME_DEFAULT, { ...THEME_DEFAULT, followSystem: true }), false)
  assert.equal(sameTheme(THEME_DEFAULT, { ...THEME_DEFAULT, accent: 'ink' }), true, 'accent는 비교하지 않는다')
})

test('처음 저장은 version 없이, 다음 저장은 받은 version으로 보내고 appearance의 다른 값을 지우지 않는다', async () => {
  const first = server({ id: 'appearance', version: 0, value: {} })
  const account = createThemeAccount({ request: first.request })
  await account.save({ theme: 'contrast', accent: 'plum', customAccent: '#2f5d46', followSystem: false })
  assert.deepEqual(first.calls.at(-1), ['POST', SECTION_PATH, { value: { theme: { theme: 'contrast', followSystem: false } } }])

  const second = server({ id: 'appearance', version: 3, value: { density: 'roomy', accent: 'plum' } })
  const saved = await createThemeAccount({ request: second.request }).save({ theme: 'dark', followSystem: true })
  assert.deepEqual(second.calls.at(-1)[2], { value: { density: 'roomy', accent: 'plum', theme: { theme: 'dark', followSystem: true } }, version: 3 })
  assert.deepEqual(saved, { theme: 'dark', followSystem: true })
  assert.deepEqual(await createThemeAccount({ request: second.request }).load(), { theme: 'dark', followSystem: true })
})

test('저장한 적이 없으면 불러오기는 null이고, 잘못된 값은 보내지 않는다', async () => {
  const empty = server({ id: 'appearance', version: 0, value: {} })
  assert.equal(await createThemeAccount({ request: empty.request }).load(), null)
  await assert.rejects(createThemeAccount({ request: empty.request }).save({ theme: 'neon', accent: 'forest' }))
  await assert.rejects(createThemeAccount({ request: empty.request }).save({ theme: 'sepia' }), '이전 판 모드는 저장하지 않는다')
  await assert.rejects(createThemeAccount({ request: empty.request }).save(null))
  assert.equal(empty.calls.filter(c => c[0] === 'POST').length, 0)
  assert.match(themeErrorText({ status: 409 }), /기존 설정을 유지했어요/)
  assert.equal(themeErrorText(new Error('x')), '테마를 저장하지 못했어요. 기존 설정을 유지했어요.')
})

test('파스텔을 저장하고 다시 읽는다(앱이 모르는 모드는 쓰기에서 막는다)', async () => {
  const s = server({ id: 'appearance', version: 2, value: { density: 'roomy' } })
  const account = createThemeAccount({ request: s.request })
  assert.deepEqual(await account.save({ theme: 'pastel', followSystem: false }), { theme: 'pastel', followSystem: false })
  assert.deepEqual(s.calls.at(-1)[2], { value: { density: 'roomy', theme: { theme: 'pastel', followSystem: false } }, version: 2 })
  assert.deepEqual(await account.load(), { theme: 'pastel', followSystem: false })
  await assert.rejects(() => account.save({ theme: 'sepia', followSystem: false }), /알 수 없는 테마/)
})
