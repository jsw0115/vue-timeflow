// PDF 내보내기가 웹에서는 전처럼 인쇄 창을 바로 열고, 앱에서는 화면을 바꾸지 않고 네이티브(PdfExport)로 만들어 결과를 확인한 만큼만 말하는지 검사한다.
import test, { after, before, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startSsr, stopSsr, load, mount } from './helpers/ssr.mjs'

const BLOCKED = '팝업이 차단됐어요. 팝업 허용 후 다시 시도해주세요.'
const FAILED = '파일을 저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.'
const CANCELLED = '공유 창을 닫아서 저장하지 않았어요.'
const PRINTED = '인쇄 화면을 열었어요. PDF로 저장했다면 고른 곳에서 확인해 주세요.'
const DOC = { title: '이력서: 9/1', bodyHtml: '<p>가나다</p>', watermark: '<b>지수</b>' }
const tick = () => new Promise((resolve) => setTimeout(resolve, 0))

// 네이티브 다리만 가짜다
const bridge = { calls: [] }
const native = {
  Filesystem: { rmdir: async () => { throw new Error('does not exist') } },
  Share: { share: (options) => bridge.share(options) },
  PdfExport: { export: (options) => bridge.pdf(options) },
}
const sent = (name) => bridge.calls.filter(([method]) => method === name).map(([, options]) => options)
const asAndroid = async (run) => { globalThis.androidBridge = {}; try { return await run() } finally { delete globalThis.androidBridge } }

const opened = []
const popup = () => ({ document: { write: (html) => opened.push(['write', html]), close: () => {} }, focus: () => opened.push(['focus']), print: () => opened.push(['print']) })
let web, app, open
before(async () => {
  // 웹 쪽 모듈은 앱 표시가 없을 때, 앱 쪽 모듈은 있을 때 읽는다(inApp은 읽는 순간 정해진다)
  web = await import('../src/store/docExport.js')
  await startSsr()
  globalThis.webkit = { messageHandlers: { bridge: {} } }
  globalThis.Capacitor = {
    isNativePlatform: () => true,
    nativePromise: async (plugin, method, options) => { bridge.calls.push([plugin + '.' + method, options]); return native[plugin][method](options) },
    PluginHeaders: Object.entries(native).map(([name, methods]) => ({ name, methods: Object.keys(methods).map((method) => ({ name: method, rtype: 'promise' })) })),
  }
  app = await load('store/docExport.js')
})
beforeEach(() => {
  bridge.calls.length = opened.length = 0
  bridge.pdf = async ({ name }) => ({ uri: 'file:///cache/exports/' + name })
  bridge.share = async () => ({ activityType: 'x' })
  open = popup
  globalThis.window = Object.assign(globalThis.window ?? {}, { open: (...args) => { opened.push(['open', ...args]); return open() } })
})
after(stopSsr)

test('web opens the print window synchronously: 누른 자리에서 바로 인쇄 창을 연다', async (t) => {
  // 400ms 인쇄 타이머가 실제로 흐르면 뒤의 시험에 인쇄 기록이 섞인다
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const done = web.exportPdf(DOC)
  assert.deepEqual(opened.map(([name]) => name), ['open', 'write', 'focus'], '첫 await 뒤에 열면 브라우저가 팝업으로 막는다')
  assert.deepEqual(opened[0], ['open', '', '_blank', 'width=900,height=1000'])
  assert.match(opened[1][1], /@page \{ size: A4; margin: 18mm; \}[\s\S]*<p>가나다<\/p>\s*<div class="watermark">&lt;b&gt;지수&lt;\/b&gt;<\/div>/)
  const result = await done
  const { savedText } = await import('../src/features/attachments/saveBlob.mjs')
  assert.equal(result.ok, true)
  assert.equal(savedText(result, '내보냈어요. 열람 기록에 남았습니다.'), '내보냈어요. 열람 기록에 남았습니다.')
  assert.deepEqual(bridge.calls, [])
  assert.doesNotMatch(readFileSync(new URL('../src/store/docExport.js', import.meta.url), 'utf8'), /^import .*@capacitor/m, '웹은 플러그인 코드를 받지 않는다')
})

test('web prints once: onload와 400ms 타이머 가운데 먼저 온 쪽만 인쇄한다', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  for (const [name, order] of Object.entries({ 'onload 먼저': ['load', 'timer'], '타이머 먼저': ['timer', 'load'], '타이머만': ['timer'] })) {
    opened.length = 0
    const win = popup()
    open = () => win
    await web.exportPdf(DOC)
    for (const step of order) step === 'load' ? win.onload() : t.mock.timers.tick(400)
    assert.equal(opened.filter(([method]) => method === 'print').length, 1, name)
  }
})

test('web keeps the popup message: 막히면 전과 같은 문구를 돌려준다', async () => {
  open = () => null
  assert.deepEqual(await web.exportPdf(DOC), { ok: false, reason: BLOCKED })
})

test('app never opens a window: 앱에서는 창을 열지 않고 네이티브에 문서를 넘긴다', async () => {
  await app.exportPdf(DOC)
  await asAndroid(() => { bridge.pdf = async () => ({ status: 'printed' }); return app.exportPdf(DOC) })
  assert.deepEqual(opened, [])
  const [ios, android] = sent('PdfExport.export')
  assert.deepEqual([ios.name, android.name], ['이력서_ 9_1.pdf', '이력서_ 9_1.pdf'], '파일 이름에 못 쓰는 글자를 바꾼다')
  for (const { html } of [ios, android]) assert.match(html, /^<!DOCTYPE html>[\s\S]*<p>가나다<\/p>/)
  assert.match(android.html, /<div class="watermark">&lt;b&gt;지수&lt;\/b&gt;<\/div>/)
})

test('ios 워터마크: 문서 안에 두면 마지막 쪽에만 나와, 네이티브가 쪽마다 그리게 글자로 넘긴다', async () => {
  await app.exportPdf(DOC)
  const [{ html, watermark }] = sent('PdfExport.export')
  assert.equal(watermark, '<b>지수</b>')
  assert.doesNotMatch(html, /class="watermark"/)
})

test('ios shares the made file: 만든 파일을 공유 창으로 보내고 닫으면 저장하지 않았다고 한다', async () => {
  assert.deepEqual(await app.exportPdf({ ...DOC, title: '경력기술서' }), { ok: true, status: 'shared' })
  assert.deepEqual(bridge.calls.map(([name]) => name).slice(0, 3), ['Filesystem.rmdir', 'PdfExport.export', 'Share.share'], '지난 파일을 비운 뒤에 만든다')
  assert.deepEqual(sent('Share.share'), [{ title: '경력기술서.pdf', files: ['file:///cache/exports/경력기술서.pdf'] }])
  bridge.share = async () => { throw new Error('Share canceled') }
  assert.deepEqual(await app.exportPdf(DOC), { ok: true, status: 'cancelled' })
})

test('android print result is unknown: 인쇄 화면만 열고 공유 창을 열지 않으며, 저장했다고 하지 않고 인쇄 화면을 열었다고 한다', async () => {
  const { savedText } = await load('features/attachments/saveBlob.mjs')
  bridge.pdf = async () => ({ status: 'printed' })
  const result = await asAndroid(() => app.exportPdf(DOC))
  assert.deepEqual(result, { ok: true, status: 'printed' })
  assert.deepEqual(sent('Share.share'), [])
  assert.equal(savedText(result, '내보냈어요. 열람 기록에 남았습니다.'), PRINTED, '공유 창이 아니라 인쇄 화면을 열었다')
  const { EN } = await load('features/i18n/dictionary.mjs')
  assert.equal(EN[PRINTED], 'The print screen was opened. If you saved a PDF, check the place you chose.')
})

test('만들지 못하면 실패를 알리고 창도 공유 창도 열지 않는다', async () => {
  bridge.pdf = async () => { throw new Error('no space') }
  assert.deepEqual(await app.exportPdf(DOC), { ok: false, reason: FAILED })
  assert.deepEqual(await asAndroid(() => app.exportPdf(DOC)), { ok: false, reason: FAILED })
  assert.deepEqual([opened, sent('Share.share')], [[], []])
})

test('만드는 중에는 하나만: 다시 누르거나 다른 파일을 저장해도 만들던 PDF를 지우지 않는다', async () => {
  let finish
  bridge.pdf = () => new Promise((resolve) => { finish = resolve })
  const first = app.exportPdf(DOC)
  for (let i = 0; i < 100 && !finish; i++) await tick()
  assert.ok(finish, 'PDF를 만들기 시작하지 않았다')
  const before = bridge.calls.length
  assert.deepEqual(await app.exportPdf(DOC), { ok: false, reason: FAILED })
  assert.deepEqual(await app.exportWord(DOC), { ok: false, reason: FAILED })
  assert.equal(bridge.calls.length, before)
  finish({ uri: 'file:///cache/exports/a.pdf' })
  assert.deepEqual(await first, { ok: true, status: 'shared' })
})

test('만드는 사이 계정이 바뀌면 공유 창을 열지 않고 실패를 알린다', async () => {
  const { session } = await load('features/auth/session.js')
  session.userId = 'a'
  bridge.pdf = async () => { session.userId = 'b'; return { uri: 'file:///cache/exports/a.pdf' } }
  try {
    assert.deepEqual(await app.exportPdf(DOC), { ok: false, reason: FAILED })
    assert.deepEqual(bridge.calls.map(([name]) => name), ['Filesystem.rmdir', 'PdfExport.export', 'Filesystem.rmdir'])
  } finally { delete session.userId }
})

const HANDOVER = { id: 'h1', version: 0, title: '인수인계', receiver: '서연', author: '별명', from: '2026-12-01', to: '2026-12-28', items: [{ name: '타임바', md: 1, tasks: '개발' }], createdAt: '2026-12-28T20:00:00Z' }

test('업무 히스토리: 공유 창을 닫거나 인쇄 결과를 몰라도 저장한 문서는 남고 다시 내보낼 수 있다', async () => {
  const { workPrivacy } = await load('store/workPrivacy.js')
  const { vm } = await mount('components/workhistory/WorkHistoryPanel.vue')
  vm.docs.items = [HANDOVER]
  const before = workPrivacy.accessLog.length
  bridge.share = async () => { throw new Error('Share canceled') }
  await vm.exportDoc(HANDOVER, 'pdf')
  assert.deepEqual([vm.docs.items.length, vm.notice, vm.exporting, workPrivacy.accessLog.length], [1, CANCELLED, '', before])
  bridge.pdf = async () => ({ status: 'printed' })
  for (const n of [1, 2]) {
    await asAndroid(() => vm.exportDoc(HANDOVER, 'pdf'))
    assert.deepEqual([vm.docs.items.length, vm.notice, vm.exporting, workPrivacy.accessLog.length], [1, PRINTED, '', before + n])
  }
  assert.deepEqual(opened, [])
})

test('경력 문서: 공유 창을 닫으면 열람 기록을 남기지 않고, 인쇄 결과를 모르면 내보냈다고 하지 않는다', async () => {
  const { vm } = await mount('views/work/CareerDocsView.vue')
  const { workPrivacy } = await load('store/workPrivacy.js')
  const before = workPrivacy.accessLog.length
  bridge.share = async () => { throw new Error('Share canceled') }
  await vm.exportDoc('pdf')
  assert.deepEqual([workPrivacy.accessLog.length, vm.exportNotice], [before, CANCELLED])
  bridge.pdf = async () => ({ status: 'printed' })
  await asAndroid(() => vm.exportDoc('pdf'))
  assert.equal(workPrivacy.accessLog.length, before + 1)
  assert.equal(vm.exportNotice, PRINTED)
})

test('Android의 PDF는 공유 창 잠금을 거치지 않는다. 화면이 막아 인쇄 화면을 두 번 열지 않는다', async () => {
  for (const [file, press, ready] of [
    ['views/work/CareerDocsView.vue', (vm) => vm.exportDoc('pdf'), () => {}],
    ['components/workhistory/WorkHistoryPanel.vue', (vm) => vm.exportDoc(HANDOVER, 'pdf'), () => {}],
  ]) {
    bridge.calls.length = 0
    bridge.pdf = async () => { await tick(); return { status: 'printed' } }
    const { vm } = await mount(file)
    ready(vm)
    await asAndroid(() => Promise.all([press(vm), press(vm)]))
    assert.equal(sent('PdfExport.export').length, 1, file)
    await asAndroid(() => press(vm))
    assert.equal(sent('PdfExport.export').length, 2, file + ': 끝나면 다시 열 수 있다')
  }
})
