// 웹·앱 빌드는 하위 주소를 새로 고쳐도 자산을 찾고(base '/'), Pages는 자기 base를 지키며, 데스크톱 빌드는 서버 주소와 CSP를 만들 때 정하는지 검사한다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { build, resolveConfig } from 'vite'

const url = (rel) => new URL('../' + rel, import.meta.url)
const { scripts } = JSON.parse(readFileSync(url('package.json'), 'utf8'))

const options = { root: fileURLToPath(url('')), configFile: fileURLToPath(url('vite.config.js')) }
const API = 'import.meta.env.VITE_API_BASE_URL'
/** VITE_API_BASE_URL을 정한 채 돌린다. 빈 값이면 .env.local에 무엇이 있든 비운 것으로 본다 */
async function withAddress(address, run) {
  const before = process.env.VITE_API_BASE_URL
  process.env.VITE_API_BASE_URL = address
  try { return await run() } finally {
    if (before === undefined) delete process.env.VITE_API_BASE_URL
    else process.env.VITE_API_BASE_URL = before
  }
}
const resolve = (mode, address = '') => withAddress(address, () => resolveConfig(options, 'build', mode))

test('web build opens nested addresses', async () => {
  const config = await resolve('production')
  assert.equal(config.base, '/')
  assert.equal(config.define?.[API], undefined, '웹 빌드의 API 주소는 그대로 같은 출처다')
  assert.ok(!config.plugins.some((plugin) => plugin.name === 'timeflow-desktop'))
})

// 앱은 timebar://app에서 뜨므로 웹과 같은 절대 경로 자산을 쓴다. ./로 두면 /auth/login을 새로 고칠 때 빈 화면이 된다
test('desktop build uses the app origin, so assets stay absolute', async () => {
  assert.equal(scripts['desktop:build'], 'vite build --mode desktop && electron-builder')
  assert.equal((await resolve('desktop')).base, '/')
})

test('desktop build takes https or this computer, and stops on anything that would send tokens in clear text', async () => {
  for (const [address, expected] of [['', 'http://localhost:8080'], ['  ', 'http://localhost:8080'], ['http://127.0.0.1:18080', 'http://127.0.0.1:18080'], ['https://api.example.com/diary', 'https://api.example.com/diary']]) {
    assert.equal((await resolve('desktop', address)).define[API], JSON.stringify(expected), address)
  }
  for (const address of ['http://api.example.com', 'http://192.168.0.10:8080', 'http://localhost.example.com', 'http://localhost@example.com', 'ftp://localhost', 'localhost:8080', '/api', 'https://*.example.com', 'https://*', 'https://%2A.example.com']) {
    await assert.rejects(resolve('desktop', address), Error, address)
  }
})

// 화면 코드는 import.meta.env를 다른 이름으로 받아 읽으므로, 설정만 보지 않고 묶은 결과를 본다
test('desktop bundle carries the server address and a CSP that only lets requests reach it', async () => {
  const result = await withAddress('https://api.example.test:8443/diary', () => build({ ...options, mode: 'desktop', logLevel: 'silent', build: { write: false } }))
  const output = [result].flat().flatMap((part) => part.output)
  const html = output.find((file) => file.fileName === 'index.html').source
  // Vite가 속성 값의 작은따옴표를 &#39;로 적는다. 브라우저는 속성을 읽을 때 되돌린다
  const csp = html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]*)">/)?.[1].replaceAll('&#39;', "'")
  assert.ok(csp, 'CSP 메타 태그가 있어야 한다')
  assert.ok(html.indexOf('Content-Security-Policy') < html.indexOf('<script'), 'CSP는 스크립트보다 앞에 있어야 한다')
  assert.ok(Buffer.byteLength(html.slice(0, html.indexOf('charset='))) < 1024, '문자 집합 선언은 첫 1024바이트 안에 있어야 한다')
  assert.deepEqual(csp.split('; '), [
    "default-src 'self'", "script-src 'self'", "connect-src 'self' https://api.example.test:8443",
    "style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net", "font-src 'self' https://cdn.jsdelivr.net",
    "img-src 'self' data: blob:", "media-src 'self' blob:", "object-src 'none'", "base-uri 'none'", "form-action 'none'",
  ])
  assert.match(html, /<script type="module" crossorigin src="\/assets\//)
  assert.ok(output.some((file) => file.code?.includes('https://api.example.test:8443/diary')), '묶은 코드에 서버 주소가 있어야 한다')
})

test('pages build still passes its own base', () => {
  assert.match(readFileSync(url('scripts/build-pages.mjs'), 'utf8'), /'build', '--base', settings\.base[,\]]/)
})
