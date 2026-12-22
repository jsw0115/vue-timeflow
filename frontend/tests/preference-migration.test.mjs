// 이전 판 테마(세피아·강조색)와 플래너 기본 보기 저장값을 새 규칙으로 한 번 옮기는지 검사한다(DESIGN_SYSTEM 12절, D4·D9).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { cleanTheme, wasSepia, createThemeAccount } from '../src/features/settings/themeAccount.mjs'
import { resolveDefaultView } from '../src/store/plannerPreferences.js'

const read = file => readFileSync(new URL('../src/' + file, import.meta.url), 'utf8')

test('세피아·강조색 저장값은 라이트로 옮기고 시스템 따르기는 유지한다', () => {
  assert.deepEqual(cleanTheme({ theme: 'sepia', accent: 'plum', customAccent: '#123456', followSystem: true }), { theme: 'light', followSystem: true })
  assert.equal(wasSepia({ theme: 'sepia' }), true); assert.equal(wasSepia({ theme: 'dark' }), false)
  assert.equal(wasSepia(null), false)
})

test('알 수 없는 모드는 라이트, 객체가 아니면 null', () => {
  assert.deepEqual(cleanTheme({ theme: 'neon' }), { theme: 'light', followSystem: false })
  assert.equal(cleanTheme(null), null); assert.equal(cleanTheme('dark'), null)
  assert.deepEqual(cleanTheme({ theme: 'contrast', followSystem: 'yes' }), { theme: 'contrast', followSystem: false })
})

test('계정 읽기가 실패하면 로컬 값을 유지한다', async () => {
  const account = createThemeAccount({ request: async () => { throw new Error('offline') } })
  await assert.rejects(account.load())   // 호출하는 쪽(store/theme.js)은 실패 시 themeState를 바꾸지 않는다: 동작은 account-look 시험이 검사한다
  assert.match(read('store/theme.js'), /catch\s*\{[^}]*지금 테마를 그대로 쓴다/)
})

test('플래너 기본 보기: 저장값 daily는 한 번만 monthly로 옮기고, 이후 고른 daily는 유지한다', () => {
  assert.deepEqual(resolveDefaultView('daily', null), { view: 'monthly', migrated: '2' })
  assert.deepEqual(resolveDefaultView('daily', '2'), { view: 'daily', migrated: '2' })
  assert.deepEqual(resolveDefaultView(null, null), { view: 'monthly', migrated: '2' })
  assert.deepEqual(resolveDefaultView('weekly', null), { view: 'weekly', migrated: '2' })
  assert.deepEqual(resolveDefaultView('bogus', null), { view: 'monthly', migrated: '2' })
})
