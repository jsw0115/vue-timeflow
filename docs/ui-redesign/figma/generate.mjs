// 재설계 토큰·화면 명세 JSON을 Figma 플러그인 code.js의 생성 데이터 구간에 넣는다.
// 실행: node docs/ui-redesign/figma/generate.mjs          (code.js 데이터 갱신)
//       node docs/ui-redesign/figma/generate.mjs --check  (JSON과 code.js가 어긋났으면 종료 코드 1)
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const TOKENS = join(HERE, 'redesign-tokens.json')
const SCREENS = join(HERE, 'redesign-screens.json')
const PLUGIN = join(HERE, 'plugin', 'code.js')
const START = '/* @generated-data:start — generate.mjs가 덮어쓴다. 직접 고치지 않는다. */'
const END = '/* @generated-data:end */'

const read = path => readFileSync(path, 'utf8')
// JSON 문법 오류는 여기서 파일 이름과 함께 멈춘다
const parse = path => {
  try { return JSON.parse(read(path)) } catch (e) { throw new Error(`${path}: ${e.message}`) }
}

const code = read(PLUGIN)
const a = code.indexOf(START), b = code.indexOf(END)
if (a < 0 || b < a) throw new Error('plugin/code.js에서 생성 데이터 표시(@generated-data)를 찾지 못했다')
const data = `${START}\nconst TOKENS_SRC = ${JSON.stringify(parse(TOKENS))};\nconst SCREENS = ${JSON.stringify(parse(SCREENS))};\n`
const next = code.slice(0, a) + data + code.slice(b)

if (process.argv.includes('--check')) {
  if (next !== code) {
    console.error('plugin/code.js의 데이터가 JSON과 다르다. 다시 생성: node docs/ui-redesign/figma/generate.mjs')
    process.exit(1)
  }
  console.log('plugin/code.js의 데이터가 JSON과 일치한다.')
} else {
  writeFileSync(PLUGIN, next)
  console.log('갱신: plugin/code.js (토큰·화면 명세 JSON 포함)')
}
