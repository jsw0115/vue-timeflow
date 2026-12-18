// 인라인 style 속성 개수가 예산을 넘지 않는지 검사한다. 줄이면 같은 커밋에서 BUDGET을 낮춘다(늘리지 않는다).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const src = fileURLToPath(new URL('../src/', import.meta.url))
const walk = dir => readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)])
const BUDGET = 635

test('src/**/*.vue의 인라인 style 속성은 예산 이하다', () => {
  const count = walk(src).filter(f => f.endsWith('.vue')).reduce((n, f) => n + (readFileSync(f, 'utf8').match(/\s:?style="/g) ?? []).length, 0)
  assert.ok(count <= BUDGET, String(count))
})
