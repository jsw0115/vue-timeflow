// 공개 포트폴리오 화면의 첨부 내려받기(PR-26 ②)를 소스 모양으로 검사한다. 비밀번호는 메모리에만 두고 본문으로만 보낸다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { EN } from '../src/features/i18n/dictionary.mjs'
import { translate } from '../src/features/i18n/translate.mjs'
import { apiEndpoint } from '../src/features/auth/apiEndpoint.mjs'
import { attachmentLabel, createPortfolioAttachmentClient } from '../src/features/career/portfolioAttachments.mjs'
import { filledSections, safeLinks } from '../src/features/career/portfolioItems.mjs'
import { formatBytes } from '../src/features/attachments/attachmentClient.mjs'

const view = readFileSync(new URL('../src/views/share/PublicPortfolioView.vue', import.meta.url), 'utf8')
const template = view.match(/<template>([\s\S]*?)<\/template>\s*<style/)[1]
const style = view.match(/<style scoped>([\s\S]*?)<\/style>/)[1]
const trKeys = [...view.matchAll(/\btr\('((?:\\'|[^'])*)'/g)].map((m) => m[1].replaceAll("\\'", "'"))

test('첨부 구역은 item.attachments가 있을 때만 그린다(없으면 이전 화면 그대로)', () => {
  assert.match(template, /<div v-if="item\.attachments\?\.length" class="public-portfolio-files">/)
  assert.match(template, /<h3>\{\{ tr\('첨부 파일'\) \}\}<\/h3>/)
  assert.match(template, /<li v-for="file in item\.attachments" :key="file\.id">/)
  assert.match(template, /<div v-if="safeLinks\(item\)\.length" class="public-portfolio-links">/)
})

test('파일 이름은 글자로만 보이고 v-html을 쓰지 않으며 긴 이름을 줄바꿈한다', () => {
  assert.doesNotMatch(view, /v-html|innerHTML/)
  assert.match(template, /\{\{ file\.name \}\}/)
  assert.match(template, /attachmentLabel\(file\.mediaType, tr\)/)
  assert.match(template, /formatBytes\(file\.sizeBytes\)/)
  assert.match(style, /\.public-portfolio-files[^{]*\{[^}]*overflow-wrap: anywhere/)
})

test('내려받기 버튼은 이름이 있는 aria-label과 aria-busy를 갖고, 실패는 그 줄 아래 role=alert로 보인다', () => {
  assert.match(template, /<button type="button" class="button-secondary"[^>]*:aria-label="tr\('\{name\} 내려받기', \{ name: file\.name \}\)"/)
  assert.match(template, /:aria-busy="busy\[file\.id\] \? 'true' : undefined"/)
  assert.match(template, /@click="download\(file\)"/)
  // 받는 동안은 disabled가 아니라 aria-disabled로 막아 키보드 포커스를 남기고, 받는 중 문구는 낭독 영역 한 곳에만 둔다
  assert.match(template, /:aria-disabled="busy\[file\.id\] \? 'true' : undefined"/)
  assert.doesNotMatch(template, /:disabled="busy/)
  assert.match(template, /<p v-if="busy\[file\.id\]"[^>]*role="status"[^>]*>\{\{ tr\('받는 중…'\) \}\}<\/p>/)
  assert.equal(EN['받는 중…'], 'Downloading…')
  assert.match(template, /<p v-if="errors\[file\.id\]"[^>]*role="alert"[^>]*>\{\{ errors\[file\.id\] \}\}<\/p>/)
})

test('비밀번호 링크만 열 때 넣은 비밀번호로 POST하고, 비밀번호는 메모리 ref에만 둔다', () => {
  assert.match(view, /const unlockedPassword = ref\(''\)/)
  assert.match(view, /password: \(\) => \(isProtected\.value \? unlockedPassword\.value : ''\)/)
  assert.match(view, /isProtected\.value = data\?\.protected === true/)
  assert.match(view, /unlockedPassword\.value = password\.value[\s\S]*?password\.value = ''/)
  assert.match(view, /onBeforeUnmount\([\s\S]*?unlockedPassword\.value = ''/)
  assert.doesNotMatch(view, /localStorage|sessionStorage|[?&]password=|document\.cookie/)
  assert.doesNotMatch(template, /unlockedPassword/)
})

test('받은 blob의 저장은 패널과 함께 쓰는 saveBlob 한 곳에서 하고, 실패 문구는 publicDownloadErrorText를 거친다', () => {
  assert.match(view, /import \{ saveBlob \} from '\.\.\/\.\.\/features\/attachments\/saveBlob\.mjs'/)
  assert.doesNotMatch(view, /createObjectURL|createElement\('a'\)/)
  assert.match(readFileSync(new URL('../src/features/career/portfolioAttachmentActions.mjs', import.meta.url), 'utf8'), /publicDownloadErrorText\(error, tr\)/)
})

test('새 문구는 모두 tr을 거치고 영어 사전에 있다', () => {
  assert.ok(trKeys.includes('첨부 파일') && trKeys.includes('내려받기'))
  assert.deepEqual(trKeys.filter((ko) => !(ko in EN)), [])
})

test('누르는 곳은 44px(--input-height)이고 새 색·모서리·그림자를 만들지 않는다', () => {
  assert.match(style, /\.public-portfolio-files[^{]*button[^{]*\{[^}]*min-height: var\(--input-height\)/)
  assert.doesNotMatch(style, /#[0-9a-fA-F]{3,8}\b|box-shadow|rgb\(/)
  assert.match(style, /flex-wrap: wrap/)
})

/* ---------- IMP-032: 실제로 돌려 확인 ---------- */
const tr = (ko, vars) => translate(ko, 'ko', vars)
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b }); return { promise, resolve, reject } }
const file = (id) => ({ id, name: id + '.pdf', mediaType: 'application/pdf', sizeBytes: 100 })

test('공개 내려받기 기본 요청은 globalThis.fetch와 apiEndpoint 주소로 나가고 Authorization 헤더가 없다', async () => {
  const original = globalThis.fetch
  const sent = []
  globalThis.fetch = async (url, options) => { sent.push([url, options]); return new Response('내용', { status: 200 }) }
  let authorized = 0
  try {
    // 기본 publicFetcher를 쓴다(가짜 fetcher를 넘기지 않는다). 로그인 토큰을 붙이는 fetcher는 불리면 안 된다
    const client = createPortfolioAttachmentClient({ request: async () => null, fetcher: async () => { authorized++; return new Response('x') } })
    const blob = await client.downloadPublic('T'.repeat(43), 'f/1')
    assert.equal(await blob.text(), '내용')
    await client.downloadPublic('T'.repeat(43), 'f/1', '비밀')
  } finally { globalThis.fetch = original }
  assert.equal(authorized, 0)
  assert.equal(sent.length, 2)
  const path = `/api/public/portfolios/${'T'.repeat(43)}/attachments/f%2F1`
  assert.equal(sent[0][0], apiEndpoint(path))
  assert.equal(sent[0][1], undefined) // 본문·헤더 없는 GET
  assert.equal(sent[1][0], apiEndpoint(path))
  assert.equal(sent[1][1].method, 'POST')
  assert.deepEqual(sent[1][1].body, JSON.stringify({ password: '비밀' }))
  for (const [, options] of sent) assert.ok(!Object.keys(options?.headers ?? {}).some((name) => name.toLowerCase() === 'authorization'))
  assert.deepEqual(Object.keys(sent[1][1].headers), ['Content-Type'])
})

test('공개 내려받기는 파일마다 한 번에 하나이고, 다른 파일은 따로 받는다. 실패는 그 파일에만 보인다', async () => {
  const { createPublicDownloads } = await import('../src/features/career/portfolioAttachmentActions.mjs')
  const gate = deferred(), calls = [], saved = []
  const client = { downloadPublic: async (token, id, password) => { calls.push([token, id, password]); if (id === 'bad') throw Object.assign(new Error('x'), { status: 404 }); return id === 'slow' ? gate.promise : { blob: id } } }
  let password = ''
  const downloads = createPublicDownloads({ client, token: () => 'tok', password: () => password, tr, save: (blob, name) => saved.push([blob, name]) })
  const first = downloads.download(file('slow'))
  assert.equal(downloads.busy.slow, true)
  await downloads.download(file('slow')) // 받는 중에 다시 눌러도 요청을 또 보내지 않는다
  assert.equal(calls.length, 1)
  password = 'pw'
  await downloads.download(file('other'))
  await downloads.download(file('bad'))
  assert.deepEqual(calls.map((c) => c.slice(1)), [['slow', ''], ['other', 'pw'], ['bad', 'pw']])
  assert.match(downloads.errors.bad, /파일을 받을 수 없어요/)
  assert.equal(downloads.errors.other, undefined)
  gate.resolve({ blob: 'slow' })
  await first
  assert.equal(downloads.busy.slow, undefined)
  assert.deepEqual(saved.map(([, name]) => name), ['other.pdf', 'slow.pdf'])
  // 화면을 벗어난 뒤에 도착한 응답은 저장하지 않는다
  const late = deferred()
  const closing = createPublicDownloads({ client: { downloadPublic: () => late.promise }, token: () => 'tok', password: () => '', tr, save: (blob, name) => saved.push([blob, name]) })
  const pending = closing.download(file('z'))
  closing.dispose()
  late.resolve({ blob: 'z' })
  await pending
  assert.equal(saved.length, 2)
})

test('앱의 저장 결과는 그 파일 줄에만 보이고, 화면을 벗어나면 남기지 않는다', async () => {
  const { createPublicDownloads } = await import('../src/features/career/portfolioAttachmentActions.mjs')
  const results = { a: { status: 'cancelled' }, b: { status: 'downloaded' } }
  const downloads = createPublicDownloads({ client: { downloadPublic: async (_token, id) => id }, token: () => 'tok', password: () => '', tr, save: async (id) => results[id] })
  await downloads.download(file('a'))
  await downloads.download(file('b'))
  assert.deepEqual(downloads.notes, { a: '공유 창을 닫아서 저장하지 않았어요.' })
  results.a = { status: 'downloaded' }
  await downloads.download(file('a'))
  assert.deepEqual(downloads.notes, {})
  results.a = { status: 'cancelled' }
  const late = downloads.download(file('a'))
  downloads.dispose()
  await late
  assert.deepEqual(downloads.notes, {})
  const [rowA, rowB] = (await renderPublic({ notes: { b: '파일을 보냈어요.' } })).split('<li').slice(1)
  assert.doesNotMatch(rowA, /보냈어요/)
  assert.match(rowB, /role="status"[^>]*>파일을 보냈어요\./)
})

const renderPublic = ({ busy = {}, errors = {}, notes = {} } = {}) => renderToString(createSSRApp({
  template,
  setup: () => ({ tr, status: 'ready', locked: false, items: [{ title: '프로젝트', attachments: [file('a'), file('b')] }], filledSections, safeLinks, attachmentLabel: (m) => attachmentLabel(m, tr), formatBytes, busy, errors, notes, download: () => {} }),
}))

test('받는 중인 파일만 aria-disabled이고 disabled가 아니며, 받는 중 문구는 한 곳에만 나온다', async () => {
  const html = await renderPublic({ busy: { a: true } })
  const [rowA, rowB] = html.split('<li').slice(1)
  assert.match(rowA, /aria-disabled="true"/)
  assert.match(rowA, /aria-busy="true"/)
  assert.match(rowA, /<p[^>]*role="status"[^>]*>받는 중…<\/p>/)
  assert.equal(rowA.match(/받는 중…/g).length, 1)
  assert.match(rowA, />내려받기<\/button>/)
  assert.doesNotMatch(html, /\sdisabled(=|\s|>)/)
  assert.doesNotMatch(rowB, /aria-disabled|aria-busy|받는 중/)
  assert.doesNotMatch(await renderPublic(), /aria-disabled|받는 중/)
})
