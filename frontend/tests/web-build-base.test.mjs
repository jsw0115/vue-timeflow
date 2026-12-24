// 웹·앱 빌드는 하위 주소를 새로 고쳐도 자산을 찾고(base '/'), 데스크톱과 Pages 빌드는 각자의 base를 지키는지 검사한다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolveConfig } from 'vite'

const url = (rel) => new URL('../' + rel, import.meta.url)
const { scripts } = JSON.parse(readFileSync(url('package.json'), 'utf8'))

test('web build opens nested addresses', async () => {
  const config = await resolveConfig({ root: fileURLToPath(url('')), configFile: fileURLToPath(url('vite.config.js')) }, 'build', 'production')
  assert.equal(config.base, '/')
})

// Electron은 file://로 dist/index.html을 열어 절대 경로 자산을 찾지 못한다
test('desktop build keeps relative assets', () => {
  assert.match(scripts['desktop:build'], /^vite build --base=\.\/ && electron-builder$/)
})

test('pages build still passes its own base', () => {
  assert.match(readFileSync(url('scripts/build-pages.mjs'), 'utf8'), /'--base', settings\.base\b/)
})
