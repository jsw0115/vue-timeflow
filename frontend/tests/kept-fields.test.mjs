// 적던 글을 보관하는 화면이 빠짐없이 KEPT_FIELDS에 등록돼 있는지 소스에서 검사한다(DEC-341~343). 등록하지 않은 화면의 글은 만료 때 담기지 않는다.
// 한계: 소스의 글자만 본다. 실제로 담기고 채워지는지는 화면마다의 kept-*.test.mjs가 본다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { hasBanned, KEPT_FIELDS } from '../src/features/auth/keptDrafts.mjs'

const src = fileURLToPath(new URL('../src/', import.meta.url))
const HELPERS = ['features/auth/keptDrafts.mjs', 'features/records/useKeptDraft.mjs']
const files = readdirSync(src, { recursive: true }).map((file) => file.replaceAll('\\', '/')).filter((file) => /\.(vue|m?js)$/.test(file) && !HELPERS.includes(file)).map((file) => [file, readFileSync(src + file, 'utf8')])
// 입력 여럿을 쥔 저장소는 registerKept로 직접 등록한다. 이름은 키 앞에 적는다
// 저장 실패 알림은 그 화면의 이름과 키를 그대로 쓴다
const STORES = { 'features/chat/model/chatStore.js': ['chat'], 'features/records/failedSaves.mjs': [] }
const calls = files.flatMap(([file, text]) => [...text.matchAll(/\b(?:useKeptDraft|registerKept)\(\s*(?:'([\w-]+)')?/g)].flatMap(([call, name]) => (call.startsWith('registerKept') && STORES[file] ? STORES[file].map((own) => ({ file, call: 'useKeptDraft', name: own })) : { file, call, name })))

test('적던 글을 보관하는 화면은 모두 KEPT_FIELDS에 있고, 표의 이름은 모두 쓰는 화면이 있다', () => {
  for (const { file, call, name } of calls) {
    assert.ok(call.startsWith('useKeptDraft') && name, `${file}: 이름을 글자로 적어 useKeptDraft로 등록한다`)
    assert.ok(KEPT_FIELDS[name]?.length, `${file}: KEPT_FIELDS에 '${name}'이 없어 적던 글이 보관되지 않는다`)
  }
  assert.deepEqual([...new Set(calls.map(({ name }) => name))].sort(), Object.keys(KEPT_FIELDS).sort())
})

test('이름 하나는 화면 하나만 쓰고, 담는 칸에 비밀번호·코드·토큰·연락처·파일이 없다', () => {
  assert.equal(new Set(calls.map(({ name }) => name)).size, calls.length)
  for (const [name, fields] of Object.entries(KEPT_FIELDS)) assert.equal(hasBanned(Object.fromEntries(fields.map((field) => [field, 1]))), false, name)
})

// 한 항목에 따로 저장하는 기록 여섯이 들어 저장마다 지우지 않는다. 고친 것이 모두 없어지면 도우미가 지운다(kept-work-report.test.mjs)
const MANY = ['components/workreport/WorkReportTabs.vue']
test('보관하는 화면은 다시 채웠다는 안내를 보이고, 저장 결과를 모두 알린다', () => {
  const notice = files.filter(([, text]) => text.includes('<KeptNotice')).map(([file]) => file)
  for (const [file, text] of files) {
    const own = [...text.matchAll(/(?:const|let) (\w+) = useKeptDraft\(/g)].map(([, name]) => name)
    if (file.endsWith('.vue')) for (const name of own) assert.ok(text.includes(`<KeptNotice :draft="${name}"`), `${file}: ${name}의 안내가 없다`)
    else if (own.length) assert.ok(notice.length, file)
    for (const name of own) if (!MANY.includes(file)) assert.ok(text.includes(`${name}.begin(`) || text.includes(`${name}.send(`), `${file}: ${name}의 저장을 알리지 않는다`)
  }
})

test('보관한 글의 주소는 모두 있는 화면이다. 열기가 그 주소로 간다', () => {
  const routes = [...readFileSync(new URL('../src/router/index.js', import.meta.url), 'utf8').matchAll(/path: '(\/[^']*)'/g)].map(([, path]) => path).filter((path) => !path.includes('pathMatch'))
  const known = routes.map((path) => new RegExp('^' + path.replace(/\/:\w+\?/g, '(/[^/]+)?').replace(/:\w+/g, '[^/]+') + '$'))
  const paths = files.flatMap(([file, text]) => [...text.matchAll(/\bpath: (?:\(\) => )?'(\/[^']*)'( \+)?/g)].filter(() => /useKeptDraft\(|registerKept\(|reportFailedSave\(/.test(text)).map(([, path, more]) => [file, path.includes('?') ? path.split('?')[0] : path + (more && path.endsWith('/') ? 'x' : '')]))
  assert.ok(paths.length > 20)
  assert.deepEqual(paths.filter(([, path]) => !known.some((route) => route.test(path))), [])
})
