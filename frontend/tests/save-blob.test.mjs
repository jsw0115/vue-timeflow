// 파일 내보내기 한 곳(saveBlob)이 웹에서는 내려받기 링크를, 앱에서는 캐시 파일과 공유 창을 쓰고, 확인하지 못한 저장을 저장했다고 말하지 않는지 검사한다.
import test, { after, before, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createSSRApp, watch } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { startSsr, stopSsr, load, mount } from './helpers/ssr.mjs'

const FAILED = '파일을 저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.'
const CANCELLED = '공유 창을 닫아서 저장하지 않았어요.'
const UNKNOWN = '공유 창을 열었어요. 저장할 곳을 골랐다면 거기에서 확인해 주세요.'
const root = fileURLToPath(new URL('../src/', import.meta.url))
const settle = () => new Promise((resolve) => setTimeout(resolve, 0))
const until = async (ready, what) => { for (let i = 0; i < 100 && !ready(); i++) await settle(); assert.ok(ready(), what) }
// 일어나지 않아야 하는 일을 볼 때, 일어날 시간을 준다
const pause = async () => { for (let i = 0; i < 20; i++) await settle() }

// 네이티브 다리만 가짜다. 화면 시험은 진짜 플러그인 코드를 거쳐 여기로 온다
const bridge = { calls: [] }
const noFolder = async () => { throw new Error('does not exist') }
const native = {
  Filesystem: { rmdir: () => bridge.rmdir(), writeFile: (options) => bridge.write(options), appendFile: async () => {} },
  Share: { share: (options) => bridge.share(options) },
}
const nativePromise = async (plugin, method, options) => { bridge.calls.push([plugin + '.' + method, options]); return native[plugin][method](options) }
const plugins = (platform = 'ios') => ({ platform, ...Object.fromEntries(Object.entries(native).map(([name, methods]) => [name, Object.fromEntries(Object.keys(methods).map((method) => [method, (options) => nativePromise(name, method, options)]))])) })
const called = () => bridge.calls.map(([name]) => name)
const sent = (name) => bridge.calls.filter(([method]) => method === name).map(([, options]) => options)

function browser() {
  const log = [], link = { click: () => log.push('click'), remove: () => log.push('remove') }
  return { log, link, URL: { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} }, document: { createElement: () => link, body: { appendChild: () => {} } }, setTimeout: () => {} }
}

let app, web
before(async () => {
  // 웹 쪽 모듈은 앱 표시가 없을 때, 앱 쪽 모듈은 있을 때 읽는다(inApp은 읽는 순간 정해진다)
  web = await import('../src/features/attachments/saveBlob.mjs')
  await startSsr()
  globalThis.webkit = { messageHandlers: { bridge: {} } }
  globalThis.Capacitor = { isNativePlatform: () => true, nativePromise, PluginHeaders: Object.entries(native).map(([name, methods]) => ({ name, methods: Object.keys(methods).map((method) => ({ name: method, rtype: 'promise' })) })) }
  app = await load('features/attachments/saveBlob.mjs')
})
beforeEach(() => {
  bridge.calls.length = 0
  bridge.share = async () => ({ activityType: 'x' })
  bridge.write = async ({ path }) => ({ uri: 'file:///cache/' + path })
  bridge.rmdir = noFolder
})
after(stopSsr)

// main.js는 node에서 불러올 수 없다. 계정을 지켜보는 그 줄을 그대로 떼어 진짜 session과 clearExports로 돌린다
async function signedIn(run) {
  const [line] = readFileSync(join(root, 'main.js'), 'utf8').match(/^watch\(\(\) => session\.userId, .*$/m) ?? assert.fail('main.js가 계정을 지켜보지 않는다')
  const { session } = await load('features/auth/session.js')
  session.userId = 'a'
  const stop = new Function('watch', 'session', 'clearExports', 'return ' + line)(watch, session, app.clearExports)
  // 줄에 남은 지우기까지 끝내고 나가야 다음 시험의 기록에 섞이지 않는다
  try { await run(session) } finally { stop(); delete session.userId; await app.clearExports(plugins()) }
}

test('web clicks the link before any await: 첫 await 전에 링크를 누르고 플러그인을 부르지 않는다', async () => {
  const env = browser()
  const saved = web.saveBlob(new Blob(['x']), 'a:b.png', env)
  assert.deepEqual([env.log, env.link.download, env.link.href], [['click', 'remove'], 'a:b.png', 'blob:x'])
  assert.deepEqual(await saved, { status: 'downloaded' })
  assert.equal(web.savedText(await saved, '이미지를 저장했어요.'), '이미지를 저장했어요.')
  assert.deepEqual(bridge.calls, [])
  await assert.rejects(web.saveBlob(new Blob(['x']), 'a.png', { ...env, URL: { createObjectURL: () => { throw new Error('no') } } }))
  await web.clearExports()
  assert.doesNotMatch(readFileSync(join(root, 'features/attachments/saveBlob.mjs'), 'utf8'), /^import .*@capacitor/m)
})

// 결과를 듣는 다리가 있는 데스크톱 창. finish가 저장 창의 결과다
function desktop() {
  const env = browser()
  env.URL.revokeObjectURL = (url) => env.log.push('revoke ' + url)
  env.setTimeout = (run, ms) => { env.log.push('timer ' + ms); env.later = run }
  env.timeflowDesktop = { downloadResult: (url) => { env.log.push('wait ' + url); return new Promise((resolve) => { env.finish = resolve }) } }
  return env
}

test('desktop waits for the save dialog: 누르기 전에 결과를 기다리고, 저장 창의 결과대로 답한 뒤에 주소를 해제한다', async () => {
  for (const [state, expected, said] of [['completed', { status: 'downloaded' }, '이미지를 저장했어요.'], ['cancelled', { status: 'cancelled', dialog: true }, '저장하지 않았어요.']]) {
    const env = desktop()
    let result
    const saved = web.saveBlob(new Blob(['x']), 'a.png', env).then((value) => (result = value))
    await pause()
    assert.deepEqual([env.log, result], [['wait blob:x', 'click', 'remove'], undefined], '결과가 오기 전에는 답하지도 해제하지도 않는다')
    env.finish(state)
    assert.deepEqual(await saved, expected)
    assert.deepEqual(env.log.slice(3), ['revoke blob:x'])
    assert.equal(web.savedText(result, '이미지를 저장했어요.'), said)
  }
  const env = desktop()
  const saved = web.saveBlob(new Blob(['x']), 'a.png', env)
  env.finish('interrupted')
  await assert.rejects(saved, (error) => error.message === FAILED && error.local === true)
  assert.deepEqual(env.log.slice(3), ['revoke blob:x'])
  const { EN } = await import('../src/features/i18n/dictionary.mjs')
  assert.equal(EN['저장하지 않았어요.'], 'Nothing was saved.')
})

test('web and a bridge without results stay as before: 다리가 없거나 결과를 듣지 못하는 창은 곧바로 답하고 1초 뒤에 해제한다', async () => {
  for (const bridged of [undefined, { isDesktop: true }]) {
    const env = desktop()
    env.timeflowDesktop = bridged
    assert.deepEqual(await web.saveBlob(new Blob(['x']), 'a.png', env), { status: 'downloaded' })
    assert.deepEqual(env.log, ['click', 'remove', 'timer 1000'])
    env.later()
    assert.equal(env.log.at(-1), 'revoke blob:x')
  }
})

test('app writes to the cache and opens the share sheet: 링크를 만들지 않고 캐시 exports/에 쓴 파일을 공유 창에 넘긴다', async () => {
  const env = browser()
  assert.deepEqual(await app.saveBlob(new Blob(['가나다']), '이력서 50% #1.pdf', env, plugins()), { status: 'shared' })
  assert.deepEqual(env.log, [])
  const { Directory } = await import('@capacitor/filesystem')
  assert.deepEqual(sent('Filesystem.writeFile'), [{ path: 'exports/이력서 50% #1.pdf', directory: Directory.Cache, data: Buffer.from('가나다').toString('base64'), recursive: true }])
  assert.deepEqual(sent('Share.share').map(({ files }) => files), [['file:///cache/exports/이력서 50% #1.pdf']])
  assert.equal(app.savedText({ status: 'shared' }, '이미지를 저장했어요.'), '파일을 보냈어요.')
})

test('share cancelled: iOS에서 공유 창을 닫으면 저장하지 않았다고 알린다', async () => {
  bridge.share = async () => { throw new Error('Share canceled') }
  const result = await app.saveBlob(new Blob(['x']), 'a.png', browser(), plugins('ios'))
  assert.deepEqual(result, { status: 'cancelled' })
  assert.equal(app.savedText(result, '이미지를 저장했어요.'), CANCELLED)
})

test('share unknown: Android는 보냈는지도 닫았는지도 알 수 없어 저장했다고도 안 했다고도 하지 않는다', async () => {
  for (const share of [async () => ({ activityType: 'com.google.android.apps.docs' }), async () => { throw new Error('Share canceled') }]) {
    bridge.share = share
    const result = await app.saveBlob(new Blob(['x']), 'a.png', browser(), plugins('android'))
    assert.deepEqual(result, { status: 'unknown' })
    assert.equal(app.savedText(result, '이미지를 저장했어요.'), UNKNOWN)
  }
  assert.doesNotMatch(UNKNOWN, /저장했어요|내려받았어요|보냈어요|않았어요/)
})

test('write failure throws: 쓰지 못하거나 공유 창을 열지 못하면 실패를 알린다', async () => {
  bridge.write = async () => { throw new Error('no space') }
  await assert.rejects(app.saveBlob(new Blob(['x']), 'a.png', browser(), plugins()), (error) => error.message === FAILED && error.local === true)
  assert.deepEqual(sent('Share.share'), [])
  bridge.write = async () => ({ uri: 'file:///a' })
  bridge.share = async () => { throw new Error("Can't share while sharing is in progress") }
  for (const platform of ['ios', 'android']) await assert.rejects(app.saveBlob(new Blob(['x']), 'a.png', browser(), plugins(platform)), { message: FAILED })
  // 첨부 화면들은 status가 없는 오류를 서버 연결 실패로 읽는다. 저장 실패가 그 문구로 바뀌면 안 된다
  const error = await app.saveBlob(new Blob(['x']), 'a.png', browser(), plugins()).catch((e) => e)
  const [{ attachmentErrorText }, { portfolioAttachmentErrorText, publicDownloadErrorText }] = await Promise.all([load('features/attachments/attachmentClient.mjs'), load('features/career/portfolioAttachments.mjs')])
  assert.deepEqual([attachmentErrorText, portfolioAttachmentErrorText, publicDownloadErrorText].map((text) => text(error)), [FAILED, FAILED, FAILED])
})

test('clears old exports: 쓰기 전에 지난 파일을 비우고, 폴더가 없다는 오류는 넘긴다', async () => {
  await app.saveBlob(new Blob(['x']), 'a.png', browser(), plugins())
  assert.deepEqual(called(), ['Filesystem.rmdir', 'Filesystem.writeFile', 'Share.share'])
  assert.deepEqual(sent('Filesystem.rmdir'), [{ path: 'exports', directory: 'CACHE', recursive: true }])
  await assert.doesNotReject(app.clearExports(plugins()))
  assert.match(readFileSync(join(root, 'main.js'), 'utf8'), /^clearExports\(\)\.catch\(console\.error\)$/m, '앱을 켤 때도 비운다')
})

test('한 번에 하나만 내보낸다: 공유 창이 열린 동안의 두 번째 저장이 첫 파일을 지우지 않는다', async () => {
  let close
  bridge.share = () => new Promise((resolve) => { close = resolve })
  const first = app.saveBlob(new Blob(['1']), '1.pdf', browser(), plugins())
  await until(() => close, '공유 창이 열리지 않았다')
  const before = called()
  try {
    await assert.rejects(app.saveBlob(new Blob(['2']), '2.pdf', browser(), plugins()), { message: FAILED })
    await assert.rejects(async () => app.shareMade('2.pdf', async () => assert.fail('만들지 않는다'), plugins()), { message: FAILED })
    assert.deepEqual(called(), before)
  } finally { close({}) }
  assert.deepEqual(await first, { status: 'shared' })
  bridge.share = async () => ({})
  assert.deepEqual(await app.saveBlob(new Blob(['3']), '3.pdf', browser(), plugins()), { status: 'shared' })
})

test('shareMade: 네이티브가 만드는 파일도 같은 잠금·비우기·공유를 거치고, 만들 이름은 안전한 이름으로 받는다', async () => {
  const make = async (given, file) => { bridge.calls.push(['make', Object.keys(given)]); return 'file:///cache/exports/' + file }
  assert.deepEqual(await app.shareMade('이력서: 1.pdf', make, plugins()), { status: 'shared' })
  assert.deepEqual(called(), ['Filesystem.rmdir', 'make', 'Share.share'])
  assert.deepEqual(sent('make'), [['platform', 'Filesystem', 'Share']])
  assert.deepEqual(sent('Share.share'), [{ title: '이력서_ 1.pdf', files: ['file:///cache/exports/이력서_ 1.pdf'] }])
})

test('로그아웃하거나 다른 계정으로 바뀌면 내보낸 파일을 지운다', async () => {
  await signedIn(async (session) => {
    for (const next of ['b', undefined]) {
      bridge.calls.length = 0
      session.userId = next
      await until(() => called().length, next ? '계정을 바꿔도 지우지 않는다' : '로그아웃해도 지우지 않는다')
      assert.deepEqual(bridge.calls, [['Filesystem.rmdir', { path: 'exports', directory: 'CACHE', recursive: true }]])
    }
  })
})

test('공유 창이 열린 동안 로그아웃하면 보내던 파일을 지키고, 창이 닫힌 뒤에 지운다', async () => {
  let close
  bridge.share = () => new Promise((resolve) => { close = resolve })
  await signedIn(async (session) => {
    const saved = app.saveBlob(new Blob(['x']), 'a.pdf', browser(), plugins('android'))
    try {
      await until(() => close, '공유 창이 열리지 않았다')
      session.userId = undefined
      await pause()
      assert.deepEqual(called(), ['Filesystem.rmdir', 'Filesystem.writeFile', 'Share.share'])
    } finally { close?.({}) }
    assert.deepEqual(await saved, { status: 'unknown' })
    await until(() => called().length > 3, '창이 닫힌 뒤에도 지우지 않는다')
    assert.deepEqual(called().slice(3), ['Filesystem.rmdir'])
  })
})

test('파일을 쓰는 동안 로그아웃하면 공유 창을 열지 않고 지운다', async () => {
  let written
  bridge.write = () => new Promise((resolve) => { written = resolve })
  await signedIn(async (session) => {
    const saved = app.saveBlob(new Blob(['x']), 'a.pdf', browser(), plugins())
    await until(() => written, '쓰지 않았다')
    session.userId = undefined
    written({ uri: 'file:///a' })
    await assert.rejects(saved, { message: FAILED })
    assert.deepEqual([sent('Share.share'), called().slice(0, 3)], [[], ['Filesystem.rmdir', 'Filesystem.writeFile', 'Filesystem.rmdir']])
  })
})

test('앱을 켤 때의 지우기가 끝난 뒤에 첫 저장을 쓴다', async () => {
  let release
  bridge.rmdir = () => new Promise((resolve) => { release = resolve })
  const cleared = app.clearExports(plugins())
  await until(() => release, '지우지 않았다')
  bridge.rmdir = noFolder
  const saved = app.saveBlob(new Blob(['x']), 'a.pdf', browser(), plugins())
  try {
    await pause()
    assert.deepEqual(called(), ['Filesystem.rmdir'])
  } finally { release() }
  await cleared
  assert.deepEqual(await saved, { status: 'shared' })
  assert.deepEqual(called(), ['Filesystem.rmdir', 'Filesystem.rmdir', 'Filesystem.writeFile', 'Share.share'])
})

test('취소했거나 실패했으면 바로 지우고, 받는 앱이 읽을 수 있으면 남긴다', async () => {
  const ok = bridge.write, done = bridge.share
  const full = async () => { throw new Error('no space') }, closed = async () => { throw new Error('Share canceled') }, broken = async () => { throw new Error('Error sharing item') }
  for (const [platform, write, share, removed] of [
    ['ios', ok, closed, true], ['ios', full, done, true], ['android', full, done, true], ['ios', ok, broken, true], ['android', ok, broken, true],
    ['ios', ok, done, false], ['android', ok, done, false], ['android', ok, closed, false],
  ]) {
    bridge.calls.length = 0
    Object.assign(bridge, { write, share })
    await app.saveBlob(new Blob(['x']), 'a.pdf', browser(), plugins(platform)).catch(() => {})
    assert.equal(called().at(-1) === 'Filesystem.rmdir', removed, platform + ' ' + called())
  }
})

test('공유 파일: 받는 사이 로그아웃하거나 계정이 바뀌면 앞 계정의 파일을 쓰지도 공유하지도 않는다', async () => {
  const { session } = await load('features/auth/session.js'), kept = globalThis.fetch
  let arrive
  globalThis.fetch = (url) => (/\/download$/.test(url) ? new Promise((resolve) => { arrive = resolve }) : Promise.resolve(Response.json({ success: true, data: [] })))
  try {
    for (const next of [undefined, 'b', 'a']) {
      session.userId = 'a'
      const { vm } = await mount('views/share/SharedFilesView.vue')
      bridge.calls.length = 0
      const done = vm.onDownload({ id: 'f1', name: 'a.pdf' })
      session.userId = next
      arrive(new Response('x'))
      await done
      const same = next === 'a'
      assert.deepEqual([called(), vm.notice, vm.actionError], [same ? ['Filesystem.rmdir', 'Filesystem.writeFile', 'Share.share'] : [], same ? '파일을 보냈어요.' : '', ''])
    }
  } finally { globalThis.fetch = kept; delete session.userId }
})

test('safe file names: 경로·제어 글자를 바꾸고, 기기가 쓸 수 있는 길이로 줄이되 확장자를 남긴다', async () => {
  const pathOf = async (name) => { bridge.calls.length = 0; await app.saveBlob(new Blob(['x']), name, browser(), plugins()); return sent('Filesystem.writeFile')[0].path }
  assert.equal(await pathOf('a/b:c*.pdf'), 'exports/a_b_c_.pdf')
  assert.equal(await pathOf('\\?"<>|\n\u007f.txt'), 'exports/________.txt')
  for (const name of ['', '.', '..']) assert.equal(await pathOf(name), 'exports/file')
  // 서버는 200자까지 받지만 기기의 한도는 UTF-8 255바이트다(한글 200자는 600바이트)
  const long = (await pathOf('경'.repeat(196) + '.pdf')).slice('exports/'.length)
  assert.match(long, /^경+\.pdf$/)
  assert.ok(Buffer.byteLength(long) <= 255 && Buffer.byteLength(long) > 250, String(Buffer.byteLength(long)))
  assert.ok(Buffer.byteLength(await pathOf('a.' + '경'.repeat(198))) <= 'exports/'.length + 255)
})

test('large files are written in pieces: 3 MiB마다 나눠 써도 이어 붙인 base64가 원본과 같다', async () => {
  const size = 7 * 1024 * 1024 + 1, bytes = Uint8Array.from({ length: size }, (_, i) => (i * 31 + (i >> 8)) & 255)
  await app.saveBlob(new Blob([bytes]), 'big.bin', browser(), plugins())
  const pieces = bridge.calls.filter(([name]) => /writeFile|appendFile/.test(name))
  assert.deepEqual(pieces.map(([name]) => name), ['Filesystem.writeFile', 'Filesystem.appendFile', 'Filesystem.appendFile'])
  assert.ok(pieces.every(([, options]) => options.path === 'exports/big.bin' && options.directory === 'CACHE'))
  assert.ok(pieces.map(([, options]) => options.data).join('') === Buffer.from(bytes).toString('base64'))
  bridge.calls.length = 0
  await app.saveBlob(new Blob([]), 'empty.txt', browser(), plugins())
  assert.deepEqual(sent('Filesystem.writeFile').map(({ data }) => data), [''])
})

test('no other download code is left: 내려받기 링크는 saveBlob 한 곳에만 있다', () => {
  const files = (dir) => readdirSync(dir).flatMap((name) => { const p = join(dir, name); return statSync(p).isDirectory() ? files(p) : /\.(vue|js|mjs)$/.test(name) ? [p] : [] })
  const left = files(root).filter((file) => /\.download\s*=[^=]|:download=|createElement\('a'\)/.test(readFileSync(file, 'utf8'))).map((file) => file.slice(root.length))
  assert.deepEqual(left, ['features/attachments/saveBlob.mjs'])
})

test('iOS 공유 창의 이미지 저장에 필요한 권한 설명이 있다(없으면 누르는 순간 앱이 꺼진다)', () => {
  assert.match(readFileSync(new URL('../ios/App/App/Info.plist', import.meta.url), 'utf8'), /<key>NSPhotoLibraryAddUsageDescription<\/key>\s*<string>공유 이미지를 사진 앱에 저장할 때 사용해요\.<\/string>/)
})

test('Word 내보내기는 저장 결과를 돌려주고, 웹에서는 누른 자리에서 바로 내려받는다', async () => {
  const env = browser(), kept = [globalThis.document, URL.createObjectURL]
  globalThis.document = env.document
  URL.createObjectURL = () => 'blob:word'
  try {
    const { exportWord } = await import('../src/store/docExport.js')
    const done = exportWord({ title: '이력서: 9/1', bodyHtml: '<p>a</p>' })
    assert.deepEqual([env.log[0], env.link.download], ['click', '이력서_ 9_1.doc'])
    assert.deepEqual(await done, { ok: true, status: 'downloaded' })
    URL.createObjectURL = () => { throw new Error('no') }
    assert.deepEqual(await exportWord({ title: 'a', bodyHtml: '' }), { ok: false, reason: FAILED })
  } finally { [globalThis.document, URL.createObjectURL] = kept }
})

test('업무 히스토리: 공유 창을 닫으면 기록을 남기지 않고 쓰던 내용을 그대로 두며, 결과를 모르면 기록하되 내용을 지우지 않는다', async () => {
  const open = async () => {
    const { vm } = await mount('views/work/WorkHistoryView.vue')
    vm.openCreate()
    Object.assign(vm.draft, { title: '인수인계', to: '서연' })
    return vm
  }
  let vm = await open()
  const before = vm.docs.length
  bridge.share = async () => { throw new Error('Share canceled') }
  await vm.download('word')
  assert.deepEqual([vm.docs.length, vm.showCreate, vm.notice, vm.draft.title], [before, true, CANCELLED, '인수인계'])

  bridge.write = async () => { throw new Error('no space') }
  await vm.download('word')
  assert.deepEqual([vm.docs.length, vm.showCreate, vm.notice], [before, true, FAILED])

  vm = await open()
  bridge.write = async () => ({ uri: 'file:///a' })
  bridge.share = async () => ({})
  await vm.download('word')
  assert.deepEqual([vm.docs.length, vm.showCreate, vm.sent], [before + 1, false, '파일을 보냈어요.'])

  globalThis.androidBridge = {}
  try {
    vm = await open()
    await vm.download('word')
    assert.deepEqual([vm.docs.length, vm.showCreate, vm.notice, vm.draft.title], [before + 1, true, UNKNOWN, '인수인계'])
    // 결과를 몰라 다시 내보내도 같은 문서다. 창을 새로 열면 다른 문서로 센다
    const { workPrivacy } = await load('store/workPrivacy.js'), logged = workPrivacy.accessLog.length
    await vm.download('word')
    assert.deepEqual([vm.docs.length, workPrivacy.accessLog.length], [before + 1, logged])
    vm.openCreate(); Object.assign(vm.draft, { title: '두 번째', to: '서연' })
    await vm.download('word')
    assert.deepEqual([vm.docs.length, vm.docs[0].title], [before + 2, '두 번째'])
  } finally { delete globalThis.androidBridge }
})

test('업무 히스토리의 안내: 앱은 공유 창이나 인쇄 화면에서 고른다고 하고, 웹은 전과 같다', async () => {
  const note = 'PDF와 Word는 기기의 공유 창이나 인쇄 화면에서 저장할 곳을 골라요.'
  const template = readFileSync(join(root, 'views/work/WorkHistoryView.vue'), 'utf8').match(/^.*<p class="form-note">.*PDF로 저장.*$/m)[0]
  const shown = (inApp) => renderToString(createSSRApp({ template, setup: () => ({ inApp, tr: (text) => text }) }))
  assert.equal(await shown(true), `<p class="form-note">${note}</p>`)
  assert.equal(await shown(false), '<p class="form-note">PDF는 인쇄 창에서 ‘PDF로 저장’을 선택하면 돼요. Word는 .doc 파일로 내려받아요.</p>')
  const { EN } = await load('features/i18n/dictionary.mjs')
  assert.ok(EN[note])
  assert.ok(EN['PDF는 인쇄 창에서 ‘PDF로 저장’을 선택하면 돼요. Word는 .doc 파일로 내려받아요.'])
})

test('내보내는 동안 다시 눌러도 하나만 내보내고, 첫 저장이 되는데 실패했다고 하지 않는다', async () => {
  const views = [
    { file: 'views/share/SharePreviewView.vue', lock: 'saving', press: (vm) => vm.download(), said: (vm) => vm.notice, ready: (vm) => { vm.canvasEl = { toDataURL: () => 'data:image/png;base64,AA==' } } },
    { file: 'views/admin/AdminAuditView.vue', lock: 'saving', press: (vm) => vm.exportCsv(), said: (vm) => vm.notice },
    { file: 'views/work/CareerDocsView.vue', lock: 'exporting', press: (vm) => vm.exportDoc('word'), other: (vm) => vm.exportDoc('pdf'), said: (vm) => vm.exportNotice },
    { file: 'views/work/WorkHistoryView.vue', lock: 'exporting', press: (vm) => vm.download('word'), other: (vm) => vm.download('pdf'), said: (vm) => vm.notice || vm.sent, ready: (vm) => { vm.openCreate(); Object.assign(vm.draft, { title: '인수인계', to: '서연' }) } },
  ]
  for (const { file, lock, press, other = press, said, ready = () => {} } of views) {
    let close
    bridge.calls.length = 0
    bridge.share = () => new Promise((resolve) => { close = resolve })
    const { vm } = await mount(file)
    ready(vm)
    const first = press(vm)
    try {
      await press(vm)
      await until(() => close, file + ': 공유 창이 열리지 않았다')
      await other(vm)
      assert.equal(said(vm), '', file)
      assert.ok(vm[lock], file)
    } finally { close?.({}); await first }
    assert.deepEqual([sent('Share.share').length, said(vm), Boolean(vm[lock])], [1, '파일을 보냈어요.', false], file)
    assert.match(readFileSync(join(root, file), 'utf8'), new RegExp(`:(?:aria-busy|loading)="${lock}`), file + ': 진행 중임을 단추가 알린다')
  }
})

test('경력 문서: 공유 창을 닫으면 열람 기록을 남기지 않고, 결과를 모르면 남기되 내보냈다고 하지 않는다', async () => {
  const { vm } = await mount('views/work/CareerDocsView.vue')
  const { workPrivacy } = await load('store/workPrivacy.js')
  const before = workPrivacy.accessLog.length
  bridge.share = async () => { throw new Error('Share canceled') }
  await vm.exportDoc('word')
  assert.deepEqual([workPrivacy.accessLog.length, vm.exportNotice, vm.exportTone], [before, CANCELLED, 'warn'])
  globalThis.androidBridge = {}
  try { await vm.exportDoc('word') } finally { delete globalThis.androidBridge }
  assert.deepEqual([workPrivacy.accessLog.length, vm.exportNotice, vm.exportTone], [before + 1, UNKNOWN, ''])
  bridge.write = async () => { throw new Error('no space') }
  await vm.exportDoc('word')
  assert.deepEqual([vm.exportNotice, vm.exportTone], [FAILED, 'warn'])
  bridge.write = async () => ({ uri: 'file:///a' })
  bridge.share = async () => ({})
  await vm.exportDoc('word')
  assert.deepEqual([vm.exportNotice, vm.exportTone], ['파일을 보냈어요.', 'ok'], '성공 색은 저장한 것이 확인됐을 때만이다')
  assert.match(readFileSync(join(root, 'views/work/CareerDocsView.vue'), 'utf8'), /tellExport\('이 묶음에 남아 있는 항목이 없어 내보내지 않았어요\.', 'warn'\)/)
})
