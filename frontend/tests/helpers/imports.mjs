// 진입 파일에서 import를 따라가 앱이 가져오는 src 파일을 모으는 시험 도구.
import assert from 'node:assert/strict'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const src = fileURLToPath(new URL('../../src/', import.meta.url))

/** 상대 경로 가져오기: import·export … from, 부수 효과 import, import(), 워커의 new URL(). */
export const importsOf = (source) => [...source.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*|\bnew URL\(\s*)['"](\.{1,2}\/[^'"?]+)/g)].map((match) => match[1])

/** entry(src 기준)에서 닿는 파일들(src 기준). 풀 수 없는 경로가 있으면 실패한다. */
export function reachable(entry) {
  const seen = new Set()
  const follow = (file) => {
    if (seen.has(file)) return
    seen.add(file)
    if (!/\.(vue|m?js)$/.test(file)) return
    for (const spec of importsOf(readFileSync(file, 'utf8'))) {
      const base = resolve(dirname(file), spec)
      const found = ['', '.js', '.mjs', '.vue', '/index.js'].map((end) => base + end).find((path) => existsSync(path) && statSync(path).isFile())
      assert.ok(found, `${file}: ${spec}`)
      follow(found)
    }
  }
  follow(resolve(src, entry))
  return [...seen].map((file) => relative(src, file).split(sep).join('/'))
}
