// 목적별 포트폴리오 묶음(PR-26): 순서·지운 항목 계산, 저장 요청과 실패 안내, 패널 화면 연결을 검사한다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ref } from 'vue'
import { MAX_BUNDLES, MAX_BUNDLE_ITEMS, bundleDraft, bundleItems, createBundleEditor, deleteFailureText, missingCount, moveItem, rejectCreate, toggleItem } from '../src/features/career/portfolioBundles.mjs'
import { portfolioBundleKind } from '../src/features/records/featureKinds.mjs'
import { createFeatureStore } from '../src/features/records/featureStore.mjs'
import { createSaveState } from '../src/features/records/saveState.mjs'
import { EN } from '../src/features/i18n/dictionary.mjs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const items = [{ id: 'a', title: '가' }, { id: 'b', title: '나' }, { id: 'c', title: '다' }]
const bundle = { id: 'x', title: '이직용', purpose: 'A사 지원', itemIds: ['c', 'gone', 'a'] }
const failure = (status, message = '실패') => Object.assign(new Error(message), { status })
const settle = () => new Promise((resolve) => setImmediate(resolve))

test('상한은 서버 입력 검사와 같다', () => {
  const input = read('../backend/src/main/java/kr/timebar/diary/feature/FeatureInput.java')
  assert.match(input, new RegExp(`PORTFOLIO_BUNDLE_ITEM_LIMIT = ${MAX_BUNDLE_ITEMS}, PORTFOLIO_BUNDLE_LIMIT = ${MAX_BUNDLES};`))
})

test('묶음 순서를 지키고, 지운 항목은 세고 편집 값에서 뺀다', () => {
  assert.deepEqual(bundleItems(bundle, items).map((item) => item.id), ['c', 'a'])
  assert.equal(missingCount(bundle, items), 1)
  assert.deepEqual(bundleDraft(bundle, items), { title: '이직용', purpose: 'A사 지원', itemIds: ['c', 'a'] })
  assert.deepEqual(bundleDraft(null, items), { title: '', purpose: '', itemIds: [] })
})

test('담기는 끝에 더하고, 순서 옮기기는 범위 밖이면 그대로다. 원본은 바꾸지 않는다', () => {
  const ids = ['a', 'b', 'c']
  assert.deepEqual(toggleItem(ids, 'd'), ['a', 'b', 'c', 'd'])
  assert.deepEqual(toggleItem(ids, 'b'), ['a', 'c'])
  assert.deepEqual(moveItem(ids, 1, -1), ['b', 'a', 'c'])
  assert.deepEqual(moveItem(ids, 1, 1), ['a', 'c', 'b'])
  assert.deepEqual(moveItem(ids, 0, -1), ids)
  assert.deepEqual(moveItem(ids, 2, 1), ids)
  assert.deepEqual(ids, ['a', 'b', 'c'])
})

test('묶음 저장소는 이름·목적·항목만 보내고, 수정에는 version을 함께 보낸다', async () => {
  assert.equal(portfolioBundleKind.kind, 'portfolioBundle')
  assert.equal(portfolioBundleKind.path, '/api/work/portfolio-bundles')
  assert.deepEqual(portfolioBundleKind.fields, ['title', 'purpose', 'itemIds'])
  assert.deepEqual(portfolioBundleKind.toLocal({ id: 'x' }), { id: 'x', purpose: '', itemIds: [] })
  const sent = []
  const request = async (path, options = {}) => {
    sent.push({ path, method: options.method ?? 'GET', body: options.body ? JSON.parse(options.body) : undefined })
    if (!options.method) return { items: [], total: 0 }
    return { ...JSON.parse(options.body), id: 'x', version: 1, createdAt: '2026-12-14T00:00:00Z' }
  }
  const store = createFeatureStore({ local: ref([]), request, owner: () => 'me', ...portfolioBundleKind })
  await settle()
  const row = await store.create({ title: ' 이직용 ', purpose: '', itemIds: ['a'] })
  assert.deepEqual(sent.at(-1), { path: '/api/work/portfolio-bundles', method: 'POST', body: { title: '이직용', purpose: '', itemIds: ['a'] } })
  await store.update(row, { title: '새 이름', purpose: '메모', itemIds: ['b', 'a'] })
  assert.deepEqual(sent.at(-1), { path: '/api/work/portfolio-bundles/x', method: 'PUT', body: { title: '새 이름', purpose: '메모', itemIds: ['b', 'a'], version: 1 } })
  store.stop()
})

test('만들기의 409는 개수 상한이라 서버 안내를 보이고 충돌로 다루지 않는다', async () => {
  const limit = '묶음은 20개까지 만들 수 있어요. 쓰지 않는 묶음을 먼저 지워 주세요.'
  const saving = createSaveState()
  const result = await saving.run(() => Promise.reject(Object.assign(failure(409, limit), { kind: 'conflict' })).catch(rejectCreate))
  assert.equal(result.ok, false)
  assert.equal(saving.state.status, 'failed')
  assert.equal(saving.state.message, '저장하지 못했어요. ' + limit)
  await assert.rejects(Promise.reject(Object.assign(failure(500), { kind: 'server' })).catch(rejectCreate), { kind: 'server' })
})

/** 응답 시점을 시험이 정하는 저장소로 만든 편집 창 상태. */
function editing() {
  const pending = []
  const send = () => new Promise((resolve, reject) => pending.push({ resolve, reject }))
  return { ...createBundleEditor({ store: { create: send, update: send }, items: () => items, ready: () => true }), pending }
}
const other = { id: 'y', title: '다른 묶음', purpose: '', itemIds: ['b'] }
/** 새 묶음을 적고 저장을 보낸 뒤 응답 전에 창을 닫는다. */
function saveThenClose(e) {
  e.open()
  Object.assign(e.editor.value.draft, { title: '새 묶음', itemIds: ['a'] })
  const first = e.editor.value
  const done = e.save()
  e.close()
  assert.equal(e.editor.value, null)
  return { first, done }
}

test('저장 중에 닫으면 다른 창을 열지 않고, 실패하면 입력을 그대로 둔 창이 다시 열린다', async () => {
  const e = editing()
  const { first, done } = saveThenClose(e)
  e.open(other)
  assert.equal(e.editor.value, null, '저장이 끝나기 전에는 다른 창을 열지 않는다')
  e.pending[0].reject(failure(500))
  await done
  assert.equal(e.editor.value, first)
  assert.equal(first.draft.title, '새 묶음')
  assert.equal(e.saving.state.status, 'failed')
  assert.ok(e.saving.state.message)
})

test('닫은 뒤 저장되면 닫힌 채로 두고, 다음 창에는 앞선 저장 상태가 남지 않는다', async () => {
  const e = editing()
  const { done } = saveThenClose(e)
  e.pending[0].resolve({})
  await done
  assert.equal(e.editor.value, null)
  e.open(other)
  assert.equal(e.editor.value.draft.title, '다른 묶음')
  assert.equal(e.saving.state.status, 'idle')
})

test('닫은 수정이 version 충돌이면 비교 화면과 함께 다시 열리고, 계정이 바뀐 결과는 열지 않는다', async () => {
  const e = editing()
  e.open(other)
  const done = e.save()
  e.close()
  e.pending[0].reject(Object.assign(failure(409), { kind: 'conflict', latest: { ...other, title: '서버 이름' } }))
  await done
  assert.equal(e.editor.value.base.id, 'y')
  assert.equal(e.conflict.value.latest.title, '서버 이름')

  const gone = editing()
  const { done: late } = saveThenClose(gone)
  gone.pending[0].reject(Object.assign(failure(0), { kind: 'stale' }))
  await late
  assert.equal(gone.editor.value, null)
})

test('만들기의 409는 편집 창에서도 비교 화면을 열지 않는다', async () => {
  const e = editing()
  e.open()
  Object.assign(e.editor.value.draft, { title: '새 묶음', itemIds: ['a'] })
  const done = e.save()
  await e.save()
  assert.equal(e.pending.length, 1, '저장 중에는 다시 보내지 않는다')
  e.pending[0].reject(Object.assign(failure(409, '상한'), { kind: 'conflict' }))
  await done
  assert.equal(e.conflict.value, null)
  assert.equal(e.saving.state.message, '저장하지 못했어요. 상한')
})

test('항목을 다 불러오기 전에는 편집 창을 열지 않는다', () => {
  const e = createBundleEditor({ store: {}, items: () => [], ready: () => false })
  e.open(other)
  assert.equal(e.editor.value, null)
})

test('삭제 실패 안내는 내 입력 비교를 말하지 않는다. 이미 지워졌거나 계정이 바뀌면 알리지 않는다', () => {
  for (const kind of ['conflict', 'network', 'server']) {
    const text = deleteFailureText({ kind })
    assert.match(text, /삭제하지/)
    assert.doesNotMatch(text, /내 입력|비교/)
    assert.ok(text in EN, text)
  }
  assert.equal(deleteFailureText({ kind: 'notFound' }), '')
  assert.equal(deleteFailureText({ kind: 'stale' }), '')
})

test('패널 연결', () => {
  const view = read('src/views/work/CareerDocsView.vue')
  assert.match(view, /<PortfolioBundlePanel v-if="onServer" :items="portfolio" :items-loaded="portfolioStore\.state\.loaded" \/>\s*(<!--[^>]*-->\s*)?<PortfolioLinkPanel v-if="onServer"/)
  assert.match(read('src/store/career.js'), /export const bundleStore = createFeatureStore\(\{ local: ref\(\[\]\), \.\.\.portfolioBundleKind \}\)/)
  // 로컬 자료가 없는 종류라 이전 대상에 넣지 않는다
  assert.doesNotMatch(read('src/store/migration.js'), /bundle/i)

  const panel = read('src/components/PortfolioBundlePanel.vue')
  assert.match(panel, /<h3 id="portfolio-bundles-title" ref="heading" tabindex="-1">/)
  assert.ok(panel.includes('‘{title}’ 묶음을 삭제할까요? 항목과 이미 만든 공개 링크는 그대로예요.'))
  assert.ok(panel.includes('아직 묶음이 없어요. 자주 함께 보여 주는 항목을 묶어 두면 링크를 만들거나 내보낼 때 한 번에 고를 수 있어요.'))
  // 항목을 모르면 지운 항목을 세지 않고, 편집 창을 열지 않는다
  assert.match(panel, /v-if="itemsLoaded && missingCount\(/)
  // 삭제 실패는 누른 줄(같은 <li>)의 삭제 버튼 뒤
  const row = panel.slice(panel.indexOf('@click="remove('))
  assert.match(row.slice(0, row.indexOf('</li>')), /<\/button>[\s\S]*<p v-if="failure\.id === bundle\.id"[^>]*role="alert"/)
  assert.match(panel, /heading\.value\?\.focus\(\)/)
  assert.match(panel, /tr\('\{title\} 위로'/)
  assert.match(panel, /tr\('\{title\} 아래로'/)
  // 편집 창을 닫는 길(×·Esc·배경·취소)은 모두 close를 거친다
  assert.match(panel, /<Modal v-if="editor"[^>]*@close="close">/)
  assert.match(panel, /class="modal-secondary bundle-target" @click="close"/)
  // 저장 중에는 만들기·수정이 비활성이고, 창을 닫았으면 이유를 알린다
  assert.equal(panel.match(/:disabled="!ready \|\| busySaving" [^>]*@click="open\(/g)?.length, 2)
  assert.match(panel, /<p v-if="busySaving && !editor"[^>]*role="status"/)
  assert.ok('묶음을 저장하는 중이에요.' in EN)
  // 항목 수는 영어에서도 무엇의 수인지 알 수 있다("{n}개"의 영어는 숫자만이다)
  assert.match(panel, /tr\('· \{n\}개'/)
  assert.equal(EN['· {n}개'], '· Items: {n}')
  // 충돌 비교에 tr로 넘기는 이름표
  for (const label of ['이름', '목적 메모', '담은 항목']) assert.ok(label in EN, label)
})
