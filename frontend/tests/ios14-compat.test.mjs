// iOS 14(Safari 14, D13)에 없는 런타임 API가 src에 다시 들어오지 않는지, 대체 도구가 맞게 도는지 검사한다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { uuid } from '../src/utils/uuid.mjs'

const src = fileURLToPath(new URL('../src/', import.meta.url))
const files = (dir) => readdirSync(dir).flatMap((name) => {
  const full = path.join(dir, name)
  return statSync(full).isDirectory() ? files(full) : /\.(js|mjs|vue)$/.test(name) ? [full] : []
})
// 주석은 코드가 아니다(“Array.prototype.at은 쓰지 않는다” 같은 설명이 걸리지 않게). 문자열 속 '//'(주소)는 남긴다
const code = (text) => text.replace(/<!--[\s\S]*?-->/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1')
const sources = files(src).map((file) => ({ file: path.relative(src, file), text: code(readFileSync(file, 'utf8')) }))

// Safari 15.4 이후에야 생긴 API. 빌드(Vite·esbuild)는 문법만 낮추고 이런 런타임 API는 채우지 않는다
const BANNED = [
  ['Object.hasOwn', /\bObject\.hasOwn\s*\(/],
  ['Array/String.prototype.at', /\.at\(/],
  ['structuredClone', /\bstructuredClone\s*\(/],
  ['crypto.randomUUID', /\.randomUUID\b/],
  ['findLast', /\.findLast(Index)?\(/],
  ['toSorted·toReversed·toSpliced', /\.to(Sorted|Reversed|Spliced)\(/],
  ['Object.groupBy', /\b(Object|Map)\.groupBy\(/],
  ['Promise.withResolvers', /\bPromise\.withResolvers\(/],
  ['AbortSignal.timeout·any', /\bAbortSignal\.(timeout|any)\(/],
  ['HTMLDialogElement.showModal', /\.showModal\(/],
]
// uuid.mjs만 crypto.randomUUID를 있을 때 쓰고, 없으면 getRandomValues로 만든다
const ALLOW = { 'crypto.randomUUID': ['utils/uuid.mjs'] }

test('src에 iOS 14에 없는 런타임 API를 쓰지 않는다', () => {
  const hits = []
  for (const [name, pattern] of BANNED) {
    for (const { file, text } of sources) {
      if (ALLOW[name]?.includes(file.split(path.sep).join('/'))) continue
      if (pattern.test(text)) hits.push(`${name}: ${file}`)
    }
  }
  assert.deepEqual(hits, [])
})

test('inert는 iOS 14에서 무시되므로 같은 태그에 aria-hidden="true"를 함께 둔다', () => {
  const missing = []
  for (const { file, text } of sources.filter((s) => s.file.endsWith('.vue'))) {
    for (const tag of text.match(/<[a-zA-Z][^>]*\sinert[\s>/][^>]*>?/g) ?? []) if (!/aria-hidden="true"/.test(tag)) missing.push(`${file}: ${tag.slice(0, 80)}`)
  }
  assert.deepEqual(missing, [])
  // 미리보기 안에는 포커스를 받는 요소가 없다(aria-hidden 아래 포커스 요소는 그 자체로 위반이다)
  const theme = readFileSync(path.join(src, 'views/settings/SettingsThemeView.vue'), 'utf8')
  const start = theme.indexOf('class="live-preview"'), end = theme.indexOf('class="contrast-list"')
  assert.ok(start > 0 && end > start)
  assert.doesNotMatch(theme.slice(start, end), /<(button|a|input|select|textarea|RouterLink|router-link|TbButton)\b|tabindex="0"/)
})

test('uuid(): randomUUID가 있으면 그대로, 없으면 getRandomValues로 v4 형식을 만든다', () => {
  const V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
  assert.match(uuid(), V4)
  assert.equal(uuid({ randomUUID: () => 'native', getRandomValues: () => { throw new Error('쓰지 않는다') } }), 'native')
  assert.equal(uuid({ getRandomValues: (bytes) => bytes.fill(0xff) }), 'ffffffff-ffff-4fff-bfff-ffffffffffff')
  assert.equal(uuid({ getRandomValues: (bytes) => bytes.fill(0) }), '00000000-0000-4000-8000-000000000000')
  const seen = new Set(Array.from({ length: 200 }, () => uuid({ getRandomValues: (b) => globalThis.crypto.getRandomValues(b) })))
  assert.equal(seen.size, 200)
  for (const id of seen) assert.match(id, V4)
})
