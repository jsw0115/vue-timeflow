// 포트폴리오 첨부 구역(PR-26 ②)의 저장소 동작과 화면 연결(스위치 접근성·44px·v-html 없음·영어 사전)을 검사한다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ref } from 'vue'
import { createPortfolioAttachmentStore } from '../src/features/career/portfolioAttachmentStore.mjs'
import { EN } from '../src/features/i18n/dictionary.mjs'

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
  assert.match(panel, /attachmentProblem\(file, \{ existing: rows\.value\.length, totalBytes: store\.totalBytes\(\) \}, tr\)/)
  assert.match(panel, /\.attach-file \{ display: none; \}/)
})

test('화면 문구는 모두 tr을 거친다(영어 사용자에게 한국어가 새지 않게 한다)', () => {
  const errorCalls = panel.match(/portfolioAttachmentErrorText\([^)]*\)/g) ?? []
  assert.ok(errorCalls.length >= 2 && errorCalls.every((call) => call.endsWith(', tr)')))
  assert.match(view, /attachmentCountText\(portfolioAttachmentStore\.countsFor\(p\.id\), tr\)/)
  const keys = [...trKeys(panel), ...trKeys(view)]
  assert.ok(keys.includes('첨부 파일을 불러오는 중이에요.'))
  assert.deepEqual(keys.filter((ko) => !(ko in EN)), [])
})

test('실패·불러오기·삭제 안내는 role=alert/status이고 삭제는 확인 뒤 제목으로 포커스를 돌린다', () => {
  assert.ok((panel.match(/role="alert"/g) ?? []).length >= 3)
  assert.match(panel, /role="status"/)
  assert.match(panel, /<h4[^>]*ref="heading"[^>]*tabindex="-1"/)
  assert.match(panel, /window\.confirm\(tr\('‘\{name\}’ 파일을 삭제할까요\? 공개 링크에서도 사라져요\.'/)
  assert.match(panel, /heading\.value\?\.focus\(\)/)
  assert.match(panel, /aria-busy="uploading \? 'true' : undefined"|:aria-busy="uploading \? 'true' : undefined"/)
  // 올리는 중에 누르면 고르기 창을 열지 않는다(골라도 upload()의 가드가 버리므로). disabled로 막으면 키보드 포커스를 잃어 그렇게 하지 않는다
  assert.match(panel, /@click="uploading \|\| fileInput\.click\(\)"/)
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
  const editor = view.slice(view.indexOf('<Modal v-if="portfolioEditor"'))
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
