// 포트폴리오 첨부 구역(PR-26 ②)의 저장소 동작과 화면 연결(스위치 접근성·44px·v-html 없음·영어 사전)을 검사한다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { reactive, ref, createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { createPortfolioAttachmentStore } from '../src/features/career/portfolioAttachmentStore.mjs'
import { EN } from '../src/features/i18n/dictionary.mjs'
import { translate } from '../src/features/i18n/translate.mjs'
import { MAX_PER_ITEM, attachmentLabel } from '../src/features/career/portfolioAttachments.mjs'
import { formatBytes } from '../src/features/attachments/attachmentClient.mjs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const settle = () => new Promise((resolve) => setImmediate(resolve))
const row = (id, itemId, extra = {}) => ({ id, itemId, name: id + '.pdf', mediaType: 'application/pdf', sizeBytes: 100, shared: false, createdAt: 'x', ...extra })
const failure = (status) => Object.assign(new Error('실패'), { status })
function setup(overrides = {}) {
  const who = ref('u1')
  const calls = []
  const client = {
    list: async () => { calls.push('list'); return [row('a', 'i1'), row('b', 'i1', { shared: true, sizeBytes: 50 }), row('c', 'i2')] },
    upload: async (itemId, file) => row('n-' + file.name, itemId, { name: file.name, sizeBytes: file.size }),
    setShared: async (id, shared) => row(id, 'i1', { shared }),
    remove: async () => null,
    ...overrides,
  }
  return { who, calls, store: createPortfolioAttachmentStore({ client, owner: () => who.value }) }
}

test('불러오면 목록·항목별 거름·합계·건수를 준다', async () => {
  const { store } = setup()
  assert.equal(store.state.loaded, false)
  await store.ensure()
  assert.equal(store.state.loaded, true)
  assert.deepEqual(store.forItem('i1').map((r) => r.id), ['a', 'b'])
  assert.deepEqual(store.countsFor('i1'), { total: 2, shared: 1 })
  assert.deepEqual(store.countsFor('none'), { total: 0, shared: 0 })
  assert.equal(store.totalBytes(), 250)
})

test('불러오기는 한 번만 부르고, 실패하면 오류를 남기며 다시 불러올 수 있다', async () => {
  let fail = true
  const { store } = setup({ list: async () => { if (fail) throw failure(500); return [row('a', 'i1')] } })
  await store.ensure()
  assert.equal(store.state.loaded, false)
  assert.equal(store.state.error.status, 500)
  fail = false
  await store.load()
  assert.equal(store.state.error, null)
  assert.equal(store.state.loaded, true)
  const ok = setup()
  await ok.store.ensure(); await ok.store.ensure()
  assert.equal(ok.calls.length, 1)
})

test('계정이 바뀌면 목록을 비우고 이전 계정의 늦은 응답은 버린다. 로그아웃이면 요청하지 않는다', async () => {
  const releases = []
  const { store, who } = setup({ list: () => new Promise((resolve) => { const n = releases.length; releases.push(() => resolve([row('old' + n, 'i1')])) }) })
  const pending = store.ensure()
  who.value = 'u2' // 이전 계정의 요청이 아직 안 끝났고, 새 계정 요청이 시작된다
  assert.equal(releases.length, 2)
  releases[0]()
  await pending
  assert.equal(store.state.list.length, 0)
  assert.equal(store.state.loaded, false)
  releases[1]()
  await settle()
  assert.deepEqual(store.state.list.map((r) => r.id), ['old1'])
  who.value = null
  await settle()
  assert.equal(store.state.loaded, false)
  assert.equal(releases.length, 2)
})

test('계정이 바뀌면 불러 온 목록을 비우고 새 계정으로 다시 불러온다', async () => {
  const { store, who } = setup()
  await store.ensure()
  assert.equal(store.state.list.length, 3)
  who.value = 'u2'
  assert.equal(store.state.list.length, 0)
  assert.equal(store.state.loaded, false)
  await settle()
  assert.equal(store.state.loaded, true)
})

test('올리기·공개 바꾸기·지우기는 성공한 뒤에만 목록을 바꾼다', async () => {
  const { store } = setup()
  await store.ensure()
  const made = await store.upload('i2', { name: 'z.png', size: 7 })
  assert.equal(store.forItem('i2').length, 2)
  assert.equal(made.itemId, 'i2')
  await store.setShared('a', true)
  assert.equal(store.countsFor('i1').shared, 2)
  await store.remove('a')
  assert.deepEqual(store.forItem('i1').map((r) => r.id), ['b'])
})

test('실패한 요청은 목록을 그대로 두고 오류를 던진다. 지우기에서 404는 이미 지워진 것이라 목록에서 뺀다', async () => {
  const { store } = setup({ upload: async () => { throw failure(409) }, setShared: async () => { throw failure(500) }, remove: async () => { throw failure(404) } })
  await store.ensure()
  await assert.rejects(() => store.upload('i1', { name: 'q.pdf', size: 1 }), { status: 409 })
  await assert.rejects(() => store.setShared('a', true), { status: 500 })
  assert.equal(store.forItem('i1').length, 2)
  assert.equal(store.forItem('i1')[0].shared, false)
  await store.remove('a')
  assert.deepEqual(store.forItem('i1').map((r) => r.id), ['b'])
  const other = setup({ remove: async () => { throw failure(500) } })
  await other.store.ensure()
  await assert.rejects(() => other.store.remove('a'), { status: 500 })
  assert.equal(other.store.forItem('i1').length, 2)
})

test('요청 중에 계정이 바뀌면 결과를 목록에 넣지 않고 stale 오류를 던진다', async () => {
  let release
  const { store, who } = setup({ upload: () => new Promise((resolve) => { release = () => resolve(row('late', 'i1')) }) })
  await store.ensure()
  const pending = store.upload('i1', { name: 'late.pdf', size: 1 })
  who.value = 'u2'
  release()
  await assert.rejects(pending, { kind: 'stale' })
  await settle()
  assert.ok(!store.state.list.some((r) => r.id === 'late'))
})

test('항목을 지우면 그 항목의 첨부를 목록에서 뺀다', async () => {
  const { store } = setup()
  await store.ensure()
  store.dropItem('i1')
  assert.deepEqual(store.state.list.map((r) => r.id), ['c'])
})

/* ---------- 화면 소스 ---------- */
const panel = read('src/components/PortfolioAttachmentPanel.vue')
const view = read('src/views/work/CareerDocsView.vue')
const trKeys = (source) => [...source.matchAll(/\btr\('((?:\\'|[^'])*)'/g)].map((m) => m[1].replaceAll("\\'", "'"))

test('패널은 새 파일의 첫 줄에 한국어 머리말 주석을 둔다', () => {
  assert.match(panel, /^<script setup>\n\/\/ [^\n]*[가-힣][^\n]*\n/)
})

test('공개 스위치는 role=switch·aria-checked·이름 있는 aria-label이고 "공개" 글자 표시를 함께 보인다', () => {
  assert.match(panel, /<button[^>]*role="switch"[^>]*class="toggle"|<button[^>]*class="toggle"[^>]*role="switch"/)
  assert.match(panel, /:aria-checked="row\.shared"/)
  assert.match(panel, /:aria-label="tr\('\{name\} 공개 링크에 포함', \{ name: row\.name \}\)"/)
  assert.match(panel, /v-if="row\.shared"[^>]*>\{\{ tr\('공개'\) \}\}/)
})

test('패널은 v-html을 쓰지 않고 파일 이름을 글자로만 보이며 긴 이름을 줄바꿈한다', () => {
  assert.doesNotMatch(panel, /v-html|innerHTML/)
  assert.match(panel, /\{\{ row\.name \}\}/)
  assert.match(panel, /overflow-wrap: anywhere/)
})

test('고르기 입력은 숨기고 ACCEPT를 쓰며, 올리기 전에 attachmentProblem으로 개수·합계를 확인한다', () => {
  assert.match(panel, /<input[^>]*type="file"[^>]*hidden[^>]*:accept="ACCEPT"|<input[^>]*type="file"[^>]*:accept="ACCEPT"[^>]*hidden/)
  // 개수·합계 확인은 화면 동작 모듈에서 돌려 확인한다(아래 '올리기는 한 번에 하나이고…')
  assert.match(read('src/features/career/portfolioAttachmentActions.mjs'), /attachmentProblem\(file, \{ existing: rows\(\)\.length, totalBytes: store\.totalBytes\(\) \}, tr\)/)
  assert.match(panel, /\.attach-file \{ display: none; \}/)
})

test('화면 문구는 모두 tr을 거친다(영어 사용자에게 한국어가 새지 않게 한다)', () => {
  const errorCalls = read('src/features/career/portfolioAttachmentActions.mjs').match(/(?:portfolioAttachmentErrorText|publicDownloadErrorText)\([^)]*\)/g) ?? []
  assert.ok(errorCalls.length >= 3 && errorCalls.every((call) => call.endsWith(', tr)')))
  assert.match(view, /attachmentCountText\(portfolioAttachmentStore\.countsFor\(p\.id\), tr\)/)
  const keys = [...trKeys(panel), ...trKeys(view)]
  assert.ok(keys.includes('첨부 파일을 불러오는 중이에요.'))
  assert.deepEqual(keys.filter((ko) => !(ko in EN)), [])
})

test('실패·불러오기·삭제 안내는 role=alert/status이고 삭제는 확인 뒤 제목으로 포커스를 돌린다', () => {
  assert.ok((panel.match(/role="alert"/g) ?? []).length >= 3)
  assert.match(panel, /role="status"/)
  assert.match(panel, /<h4[^>]*ref="heading"[^>]*tabindex="-1"/)
  assert.match(panel, /actions\.remove\(row, \(\) => tbConfirm\(\{[\s\S]*?title: tr\('‘\{name\}’ 파일을 삭제할까요\?'/)
  assert.match(panel, /rescueFocus\(document, heading\.value, nextTick\)/) // 삭제 뒤 이동은 아래 별도 시험(다른 줄 포커스를 빼앗지 않음)
  assert.match(panel, /:aria-busy="state\.uploading \? 'true' : undefined"/)
  // 올리는 중에 누르면 고르기 창을 열지 않는다(골라도 upload()의 가드가 버리므로). disabled로 막으면 키보드 포커스를 잃어 그렇게 하지 않는다
  assert.match(panel, /@click="state\.uploading \|\| fileInput\.click\(\)"/)
  assert.doesNotMatch(panel, /@click="fileInput\.click\(\)"/)
})

test('누르는 곳은 모두 44px(--input-height)이고 좁은 폭에서 줄바꿈한다. 새 색·모서리·그림자를 만들지 않는다', () => {
  const style = panel.match(/<style scoped>([\s\S]*?)<\/style>/)[1]
  assert.match(style, /\.attach-panel :is\([^)]*button[^)]*\)[^{]*\{[^}]*min-height: var\(--input-height\)/)
  assert.match(style, /\.attach-panel :is\([^)]*\.attach-share[^)]*\)/)
  assert.match(style, /flex-wrap: wrap/)
  assert.doesNotMatch(style, /#[0-9a-fA-F]{3,8}\b|box-shadow|rgb\(/)
})

test('항목 수정 창의 근거 아래·저장 오류 위에 패널을 두고, 항목 줄에 첨부 건수를 보인다', () => {
  assert.match(view, /import PortfolioAttachmentPanel from '\.\.\/\.\.\/components\/PortfolioAttachmentPanel\.vue'/)
  const editor = view.slice(view.indexOf('<TbModal v-if="portfolioEditor"'))
  const at = (needle) => editor.indexOf(needle)
  assert.ok(at('</fieldset>') > 0 && at('<PortfolioAttachmentPanel v-if="onServer" :item-id="portfolioEditor.base?.id ?? \'\'" />') > at('</fieldset>'))
  assert.ok(at('<PortfolioAttachmentPanel') < at('portfolioSaving.state.fieldMessage'))
  assert.match(view, /<small v-if="onServer && attachmentCountText\([^"]*\)" class="portfolio-evidence">/)
  assert.match(view, /portfolioAttachmentStore\.ensure\(\)/)
  assert.match(view, /portfolioAttachmentStore\.dropItem\(p\.id\)/)
})

test('항목 삭제가 notFound(다른 곳에서 이미 지워짐)로 끝나도 그 항목의 첨부를 저장소에서 뺀다', () => {
  const body = view.slice(view.indexOf('async function removePortfolio'))
  const fn = body.slice(0, body.indexOf('\n}\n'))
  // 성공 경로와 notFound 경로 둘 다에서 dropItem을 부른다(합계가 남은 파일로 부풀지 않게)
  assert.ok((fn.match(/portfolioAttachmentStore\.dropItem\(p\.id\)/g) ?? []).length >= 2)
  assert.match(fn, /catch \(error\) \{\s*if \(error\.kind === 'notFound'\) portfolioAttachmentStore\.dropItem\(p\.id\)/)
})

test('백업에서 빠지는 자료 안내에 포트폴리오 첨부 파일을 더한다(서버 제외 목록과 같다)', () => {
  const data = read('src/views/settings/SettingsDataView.vue')
  const text = '프로필·설정·토큰·비밀키·공유 권한과 공유 그룹·만료 첨부·포트폴리오 첨부 파일.'
  assert.ok(data.includes(`tr('${text}')`))
  assert.ok(text in EN)
  assert.ok(!('프로필·설정·토큰·비밀키·공유 권한과 공유 그룹·만료 첨부.' in EN))
  assert.match(read('../backend/src/main/java/kr/timebar/diary/operations/BackupService.java'), /Stream\.of\("포트폴리오 첨부 파일"\)/)
})

/* ---------- IMP-032: 줄마다 따로 도는 동작과 올리는 중 안내(실제로 돌려 확인) ---------- */
const tr = (ko, vars) => translate(ko, 'ko', vars)
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b }); return { promise, resolve, reject } }
const loadActions = () => import('../src/features/career/portfolioAttachmentActions.mjs')
async function harness({ rows = [row('a', 'i1'), row('b', 'i1')], total = 250, ...overrides } = {}) {
  const { createAttachmentActions } = await loadActions()
  const calls = [], saved = []
  const fake = {
    totalBytes: () => total,
    upload: async (itemId, file) => { calls.push(['upload', file.name]); return row('n', itemId) },
    setShared: async (id, shared) => { calls.push(['setShared', id, shared]); return row(id, 'i1', { shared }) },
    remove: async (id) => { calls.push(['remove', id]) },
    download: async (id) => { calls.push(['download', id]); return { blob: id } },
    ...overrides,
  }
  const store = { totalBytes: fake.totalBytes, upload: fake.upload, setShared: fake.setShared, remove: fake.remove }
  const actions = createAttachmentActions({ store, client: { download: fake.download }, tr, itemId: () => 'i1', rows: () => rows, save: fake.save ?? ((blob, name) => saved.push([blob, name])) })
  return { actions, rows, calls, saved, state: actions.state }
}
const pdf = (name = 'x.pdf', size = 10) => ({ name, size })

test('줄마다 따로 돈다: 한 줄의 공개 바꾸기가 진행 중이어도 다른 줄의 내려받기·삭제는 실행된다', async () => {
  const gate = deferred()
  const h = await harness({ setShared: () => gate.promise })
  const first = h.actions.toggle(h.rows[0])
  assert.equal(h.state.busy.a, true)
  assert.equal(await h.actions.download(h.rows[1]), true)
  assert.deepEqual(h.saved, [[{ blob: 'b' }, 'b.pdf']])
  assert.equal(await h.actions.remove(h.rows[1], () => true), true)
  assert.deepEqual(h.calls.filter(([kind]) => kind === 'remove'), [['remove', 'b']])
  assert.equal(h.state.busy.a, true) // 다른 줄의 작업이 끝나도 이 줄은 아직 진행 중이다
  gate.resolve(row('a', 'i1', { shared: true }))
  assert.equal(await first, true)
  assert.equal(h.state.busy.a, undefined)
})

test('같은 줄은 진행 중에 다시 눌러도 한 번만 보내고, 끝나면 다시 누를 수 있다', async () => {
  const gate = deferred()
  let setSharedCalls = 0
  // 첫 호출만 gate에서 기다린다. 가드가 없어져 두 번째 호출이 와도 멈추지 않고 단언이 실패하게 한다
  const h = await harness({ setShared: () => { setSharedCalls += 1; return setSharedCalls === 1 ? gate.promise : Promise.resolve(row('a', 'i1')) } })
  const first = h.actions.toggle(h.rows[0])
  assert.equal(await h.actions.toggle(h.rows[0]), false)
  assert.equal(await h.actions.download(h.rows[0]), false)
  assert.equal(await h.actions.remove(h.rows[0], () => true), false)
  assert.equal(setSharedCalls, 1) // 두 번째 누름은 서버까지 가지 않는다
  gate.resolve(row('a', 'i1'))
  await first
  assert.deepEqual(h.calls, [])
  assert.equal(setSharedCalls, 1)
  assert.equal(await h.actions.download(h.rows[0]), true)
})

test('실패는 누른 줄에만 보이고, 그 줄을 다시 누르면 지워진다. 다른 줄의 실패는 그대로다', async () => {
  const h = await harness({ setShared: async () => { throw failure(500) }, download: async () => { throw failure(404) } })
  assert.equal(await h.actions.toggle(h.rows[0]), false)
  assert.equal(await h.actions.download(h.rows[1]), false)
  assert.equal(h.state.rowError.a, '실패') // 서버가 준 문구가 우선한다
  assert.match(h.state.rowError.b, /파일을 찾지 못했어요/)
  assert.equal(h.state.busy.a, undefined)
  await h.actions.download(h.rows[0])
  assert.match(h.state.rowError.a, /파일을 찾지 못했어요/)
  assert.match(h.state.rowError.b, /파일을 찾지 못했어요/)
})

test('삭제는 확인에서 취소하면 아무것도 하지 않고, 성공하면 true를 돌려 포커스 이동을 맡긴다', async () => {
  const h = await harness()
  assert.equal(await h.actions.remove(h.rows[0], () => false), false)
  assert.deepEqual(h.calls, [])
  assert.equal(await h.actions.remove(h.rows[0], () => true), true)
  assert.deepEqual(h.calls, [['remove', 'a']])
})

test('올리기는 한 번에 하나이고, 항목당 5개·합계 50 MiB 한도를 다른 줄 작업과 상관없이 지킨다', async () => {
  const gate = deferred()
  let uploadCalls = 0
  // 첫 호출만 gate에서 기다린다(가드가 없어져도 멈추지 않고 uploadCalls 단언이 실패하게)
  const h = await harness({ upload: () => { uploadCalls += 1; return uploadCalls === 1 ? gate.promise : Promise.resolve(row('n2', 'i1')) } })
  const first = h.actions.upload(pdf())
  assert.equal(h.state.uploading, true)
  await h.actions.upload(pdf('y.pdf')) // 올리는 중의 두 번째는 버린다
  assert.equal(uploadCalls, 1)
  gate.resolve(row('n', 'i1'))
  await first
  assert.equal(uploadCalls, 1)
  assert.equal(h.state.uploading, false)
  // 한 줄을 지우는 중이어도(목록에는 아직 있다) 한도는 지금 목록 기준으로 센다
  const full = await harness({ rows: ['a', 'b', 'c', 'd', 'e'].map((id) => row(id, 'i1')) })
  await full.actions.upload(pdf())
  assert.match(full.state.notice, /5개까지/)
  assert.deepEqual(full.calls, [])
  const big = await harness({ total: 50 * 1024 * 1024 - 5 })
  await big.actions.upload(pdf('z.pdf', 10))
  assert.match(big.state.notice, /50 MiB/)
  assert.deepEqual(big.calls, [])
  const ok = await harness()
  await ok.actions.upload(pdf('ok.pdf'))
  assert.equal(ok.state.notice, '')
  assert.deepEqual(ok.calls, [['upload', 'ok.pdf']])
})

test('항목이 바뀌거나 창이 닫힌 뒤에 도착한 응답은 화면 상태에 반영하지 않는다', async () => {
  const gate = deferred()
  const h = await harness({ setShared: () => gate.promise, download: () => gate.promise })
  const pending = h.actions.toggle(h.rows[0])
  h.actions.reset() // 항목이 바뀜
  assert.equal(h.state.busy.a, undefined)
  gate.reject(failure(500))
  await pending
  assert.equal(h.state.rowError.a, undefined)
  // 위 gate는 이미 거절되어 다시 쓰면 download가 늘 실패해 save에 닿지 않는다. 새 deferred로 성공 응답을 늦게 보낸다
  const lateGate = deferred()
  const closing = await harness({ download: () => lateGate.promise })
  const late = closing.actions.download(closing.rows[0])
  closing.actions.dispose() // 창이 닫힘
  lateGate.resolve({ blob: 'late' })
  await late
  assert.deepEqual(closing.saved, [])
  assert.deepEqual(closing.state.rowError, {})
})

test('앱의 저장 결과는 누른 줄에만 보이고, 웹처럼 내려받았으면 아무것도 더하지 않는다. 다시 누르면 지워진다', async () => {
  const gate = deferred(), results = [{ status: 'cancelled' }, { status: 'unknown' }, { status: 'downloaded' }]
  const h = await harness({ save: async () => results.shift() ?? gate.promise })
  await h.actions.download(h.rows[0])
  assert.deepEqual(h.state.rowNote, { a: '공유 창을 닫아서 저장하지 않았어요.' })
  await h.actions.download(h.rows[1])
  assert.match(h.state.rowNote.b, /^공유 창을 열었어요/)
  await h.actions.download(h.rows[0])
  assert.deepEqual(Object.keys(h.state.rowNote), ['b'])
  assert.deepEqual(h.state.rowError, {})
  // 공유 창이 열린 동안 창을 닫으면 결과를 화면에 남기지 않는다
  const late = h.actions.download(h.rows[1])
  h.actions.reset()
  gate.resolve({ status: 'cancelled' })
  await late
  assert.deepEqual(h.state.rowNote, {})
  const [rowA, rowB] = (await renderPanel({ rowNote: { b: '파일을 보냈어요.' } })).split('<li').slice(1)
  assert.doesNotMatch(rowA, /보냈어요/)
  assert.match(rowB, /role="status"[^>]*>파일을 보냈어요\./)
})

test('받은 파일 저장은 임시 링크로 내려받고 주소를 1초 뒤에 해제한다', async () => {
  const { saveBlob } = await import('../src/features/attachments/saveBlob.mjs')
  const log = [], timers = []
  const link = { click: () => log.push('click'), remove: () => log.push('remove') }
  const env = {
    URL: { createObjectURL: (blob) => { log.push(['create', blob]); return 'blob:x' }, revokeObjectURL: (url) => log.push(['revoke', url]) },
    document: { createElement: (tag) => { log.push(['el', tag]); return link }, body: { appendChild: (el) => log.push(['append', el === link]) } },
    setTimeout: (fn, ms) => timers.push([fn, ms]),
  }
  saveBlob('B', '이력서.pdf', env)
  assert.equal(link.href, 'blob:x')
  assert.equal(link.download, '이력서.pdf')
  assert.deepEqual(log, [['create', 'B'], ['el', 'a'], ['append', true], 'click', 'remove'])
  assert.equal(timers.length, 1)
  assert.equal(timers[0][1], 1000)
  timers[0][0]()
  assert.deepEqual(log.at(-1), ['revoke', 'blob:x'])
})

/* 패널 템플릿을 실제로 그려 본다(상태는 가짜로 넣는다) */
const panelTemplate = panel.match(/<template>([\s\S]*?)<\/template>\s*<style/)[1]
const textOf = (html) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ')
function renderPanel({ uploading = false, busy = {}, rowError = {}, rowNote = {}, notice = '' } = {}) {
  const state = reactive({ uploading, notice, busy, rowError, rowNote })
  const rows = [row('a', 'i1'), row('b', 'i1', { shared: true })]
  const nothing = () => {}
  return renderToString(createSSRApp({ template: panelTemplate, setup: () => ({ itemId: 'i1', rows, state, store: { state: { loaded: true, loading: false } }, tr, MAX_PER_ITEM, ACCEPT: '.pdf', attachmentLabel: (m) => attachmentLabel(m, tr), formatBytes, heading: null, fileInput: null, choose: nothing, toggle: nothing, download: nothing, remove: nothing }) }))
}

test('올리는 중 안내는 한 번만 나온다(낭독 영역이 곧 보이는 문구이고, 버튼 글자는 그대로다)', async () => {
  const html = await renderPanel({ uploading: true })
  assert.equal(textOf(html).match(/올리는 중/g)?.length, 1)
  assert.match(html, /<span[^>]*role="status"[^>]*>파일을 올리는 중이에요\.<\/span>/)
  assert.match(html, /aria-busy="true"[^>]*>파일 올리기<\/button>/)
  assert.doesNotMatch(await renderPanel(), /올리는 중/)
})

test('진행 중인 줄만 aria-disabled이고 이유 문구가 보인다. disabled로 막지 않아 키보드 포커스가 남는다', async () => {
  const html = await renderPanel({ busy: { a: true } })
  const [rowA, rowB] = html.split('<li').slice(1)
  assert.match(rowA, /이 파일을 처리하는 중이에요\./)
  assert.equal((rowA.match(/aria-disabled="true"/g) ?? []).length, 3) // 공개 스위치·내려받기·삭제
  assert.match(rowA, /role="switch"[^>]*aria-busy="true"|aria-busy="true"[^>]*role="switch"/)
  assert.doesNotMatch(rowB, /aria-disabled|aria-busy|처리하는 중/)
  assert.doesNotMatch(html, /\sdisabled(=|\s|>)/)
  assert.equal(EN['이 파일을 처리하는 중이에요.'], 'Working on this file.')
})

test('줄 실패 문구는 그 줄 아래에만 보인다', async () => {
  const html = await renderPanel({ rowError: { b: '실패했어요' } })
  const [rowA, rowB] = html.split('<li').slice(1)
  assert.doesNotMatch(rowA, /실패했어요/)
  assert.match(rowB, /role="alert"[^>]*>실패했어요/)
})

test('패널 스타일: 안쪽 여백은 한 값(옆 근거 상자와 같은 --space-md)이고 전역 .figure·상속되는 줄바꿈을 다시 쓰지 않는다', () => {
  const style = panel.match(/<style scoped>([\s\S]*?)<\/style>/)[1]
  assert.match(style, /\.attach-panel \{[^}]*padding: var\(--space-md\)/)
  assert.doesNotMatch(style, /padding: var\(--space-xl\)|@media/)
  assert.doesNotMatch(style, /\.figure/)
  assert.doesNotMatch(style, /\.attach-info b/)
  assert.match(read('src/views/work/CareerDocsView.vue'), /\.portfolio-evidence-pick \{[^}]*padding: var\(--space-md\)/)
})

test('영어 건수 표기는 "라벨: 값" 순서이고 한국어는 그대로다', () => {
  assert.equal(EN['첨부 {n}건'], 'Attachments: {n}')
  assert.equal(EN['첨부 {n}건 · 공개 {m}건'], 'Attachments: {n} · Public: {m}')
})

// 다시 시도를 누르면 안내와 버튼이 '불러오는 중'으로 바뀌며 사라져 포커스가 문서(BODY)로 떨어진다. 제목으로 돌려보낸다
test('첨부 목록의 다시 시도 뒤 포커스는 제목으로 간다', () => {
  const panel = read('src/components/PortfolioAttachmentPanel.vue')
  assert.match(panel, /function retry\(\) \{[^}]*return rescueFocus\(document, heading\.value, nextTick\)/)
  assert.match(panel, /<button type="button" class="button-secondary" @click="retry">\{\{ tr\('다시 시도'\) \}\}<\/button>/)
})

// 줄마다 따로 도는 지금은 A 줄 삭제 중 사용자가 B 줄로 옮겨 갔을 수 있다. 끝났다고 무조건 제목으로 빼앗지 않고, 포커스가 문서로 떨어졌을 때만 옮긴다
test('첨부 삭제가 끝나도 포커스가 다른 줄에 있으면 제목으로 빼앗지 않는다', () => {
  const panel = read('src/components/PortfolioAttachmentPanel.vue')
  const fn = panel.slice(panel.indexOf('async function remove(row)'))
  const body = fn.slice(0, fn.indexOf('\n}\n'))
  assert.match(body, /return rescueFocus\(document, heading\.value, nextTick\)/)
  assert.doesNotMatch(body, /heading\.value\?\.focus\(\)/)
})
