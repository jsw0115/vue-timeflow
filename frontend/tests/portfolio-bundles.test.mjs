// 목적별 포트폴리오 묶음(PR-26): 순서·지운 항목 계산, 저장 요청과 실패 안내, 패널 화면 연결을 검사한다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { ref } from 'vue'
import { MAX_BUNDLES, MAX_BUNDLE_ITEMS, bundleDraft, bundleItems, createBundleEditor, createBundlePick, deleteFailureText, missingCount, moveItem, portfolioDocument, rejectCreate, rescueFocus, toggleItem } from '../src/features/career/portfolioBundles.mjs'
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

const saved = { id: 'y', version: 1, title: '다른 묶음', purpose: '', itemIds: ['b'] }
/** 실제 기록 저장소(같은 기록의 중복 요청을 막는 track 포함)로 만든 편집 창 상태. 쓰기 요청의 응답 시점은 시험이 정한다. */
async function editing(list = ref(items)) {
  const account = ref('me')
  const sent = []
  const request = (path, options) => {
    if (options?.method) return new Promise((resolve, reject) => sent.push({ method: options.method, resolve, reject }))
    return Promise.resolve(path.includes('?') ? { items: [saved], total: 1 } : { ...saved, title: '서버 이름', version: 2 })
  }
  const store = createFeatureStore({ local: ref([]), request, owner: () => account.value, ...portfolioBundleKind })
  await settle()
  const e = createBundleEditor({ store, items: () => list.value, ready: () => true, owner: () => account.value })
  return { ...e, store, sent, account, row: () => store.list.value[0] }
}
const answer = (id = 'x') => ({ ...saved, id })
/** 새 묶음을 적고 저장을 보낸 뒤 응답 전에 창을 닫는다. */
function saveThenClose(e) {
  e.open()
  Object.assign(e.editor.value.draft, { title: '새 묶음', itemIds: ['a'] })
  const first = e.editor.value
  const done = e.save()
  e.close()
  return { first, done }
}

test('닫은 창의 저장이 실패하면 창을 띄우지 않고 남겨 두며, 다시 열면 입력과 실패 안내가 그대로다', async () => {
  const e = await editing()
  const { first, done } = saveThenClose(e)
  e.sent[0].reject(failure(500))
  await done
  assert.equal(e.editor.value, null, '창을 스스로 띄우지 않는다')
  assert.equal(e.failed.value, first)
  assert.ok(e.failed.value.saving.state.message)
  e.reopen()
  assert.equal(e.editor.value, first)
  assert.equal(e.editor.value.draft.title, '새 묶음')
  assert.equal(e.editor.value.saving.state.status, 'failed')
  assert.equal(e.failed.value, null)
})

test('저장이 끝나기 전에는 창을 닫아도 다른 창을 열거나 다시 보내지 않는다(화면을 옮겼다 와도 상태는 하나다)', async () => {
  const e = await editing()
  const { done } = saveThenClose(e)
  e.open()
  e.open(e.row())
  assert.equal(e.editor.value, null)
  assert.equal(e.busy.value, true)
  await e.save()
  assert.equal(e.sent.length, 1)
  e.sent[0].resolve(answer())
  await done
  assert.equal(e.editor.value, null)
  assert.equal(e.failed.value, null)
  assert.equal(e.busy.value, false)
})

test('실패 안내는 다른 창을 열어도 남고, 같은 묶음이 저장되거나 지워지면 걷는다', async () => {
  const e = await editing()
  e.open(e.row())
  let done = e.save()
  e.close()
  e.sent[0].reject(failure(500))
  await done
  e.open()
  assert.equal(e.editor.value.saving.state.status, 'idle', '새 창에는 앞선 실패가 없다')
  assert.ok(e.failed.value)
  e.close()
  e.forget('other')
  assert.ok(e.failed.value)
  e.forget('y')
  assert.equal(e.failed.value, null)

  e.open(e.row())
  done = e.save()
  e.close()
  e.sent[1].reject(failure(500))
  await done
  e.open(e.row())
  done = e.save()
  e.sent[2].resolve(answer('y'))
  await done
  assert.equal(e.failed.value, null)
})

test('만들기 실패 안내가 남은 채 같은 이름으로 새로 만들어 성공하면 그 안내를 걷는다(다시 열어 저장하면 같은 묶음이 둘이 된다, IMP-031 6)', async () => {
  const e = await editing()
  const { done } = saveThenClose(e)
  e.sent[0].reject(failure(500))
  await done
  assert.equal(e.failed.value.base, null)
  // 이름이 다른 새 묶음이 만들어져도 실패한 입력은 따로 남는다
  e.open()
  Object.assign(e.editor.value.draft, { title: '다른 이름', itemIds: ['b'] })
  let again = e.save()
  e.sent[1].resolve(answer('n1'))
  await again
  assert.ok(e.failed.value, '이름이 다르면 다른 묶음이다')
  // 같은 이름(앞뒤 빈칸은 무시)으로 만들어 성공하면 같은 묶음을 다시 만들 일이 없다
  e.open()
  Object.assign(e.editor.value.draft, { title: ' 새 묶음 ', itemIds: ['a', 'b'] })
  again = e.save()
  e.sent[2].resolve(answer('n2'))
  await again
  assert.equal(e.failed.value, null)
})

test('고치기 실패 안내는 다른 묶음을 만들어도 남는다', async () => {
  const e = await editing()
  e.open(e.row())
  const done = e.save()
  e.close()
  e.sent[0].reject(failure(500))
  await done
  e.open()
  Object.assign(e.editor.value.draft, { title: '다른 이름', itemIds: ['b'] })
  const again = e.save()
  e.sent[1].resolve(answer('n1'))
  await again
  assert.ok(e.failed.value)
})

test('다시 시도 뒤 눌렀던 버튼이 사라져 포커스가 문서로 떨어지면 제목으로 돌려보낸다(IMP-031 1)', async () => {
  const body = {}
  const heading = { focused: 0, focus() { this.focused += 1 } }
  await rescueFocus({ activeElement: body, body }, heading, () => Promise.resolve())
  assert.equal(heading.focused, 1)
  // 포커스가 다른 곳(예: 다시 나타난 버튼)에 있으면 건드리지 않는다
  await rescueFocus({ activeElement: {}, body }, heading, () => Promise.resolve())
  assert.equal(heading.focused, 1)
  await rescueFocus({ activeElement: body, body }, null, () => Promise.resolve())
})

test('삭제 요청이 끝나지 않은 묶음은 수정 창을 열거나 다시 열어 저장하지 않는다', async () => {
  const e = await editing()
  e.open(e.row())
  const done = e.save()
  e.close()
  e.sent[0].reject(failure(500))
  await done
  const removing = e.store.remove(e.row())
  assert.equal(e.store.isPending(saved), true)
  e.open(e.row())
  assert.equal(e.editor.value, null)
  e.reopen()
  assert.equal(e.editor.value, null)
  assert.ok(e.failed.value)
  e.sent[1].resolve(null)
  await removing
})

test('닫은 수정이 version 충돌이면 다시 열 때 비교 화면이 함께 온다', async () => {
  const e = await editing()
  e.open(e.row())
  const done = e.save()
  e.close()
  e.sent[0].reject(failure(409))
  await done
  assert.equal(e.editor.value, null)
  e.reopen()
  assert.equal(e.editor.value.conflict.latest.title, '서버 이름')
  e.keepMine()
  assert.equal(e.editor.value.base.version, 2)
  assert.equal(e.editor.value.conflict, null)
})

test('계정이 바뀌면 열린 창·실패 안내를 비우고, 늦게 온 이전 계정의 결과는 남기지 않는다', async () => {
  const e = await editing()
  const { done } = saveThenClose(e)
  e.account.value = 'you'
  e.sent[0].reject(failure(500))
  await done
  assert.equal(e.editor.value, null)
  assert.equal(e.failed.value, null)
  assert.equal(e.busy.value, false)

  await settle()
  const { done: again } = saveThenClose(e)
  e.sent[1].reject(failure(500))
  await again
  assert.ok(e.failed.value)
  e.account.value = 'third'
  assert.equal(e.failed.value, null)
})

test('실패로 남은 사이 지운 항목은 다시 연 입력에서 빠지고, 다 지워졌으면 저장할 수 없다', async () => {
  const list = ref(items)
  const e = await editing(list)
  const fail = async () => {
    e.open()
    Object.assign(e.editor.value.draft, { title: '새 묶음', itemIds: ['a', 'b', 'c'] })
    const done = e.save()
    e.close()
    e.sent.at(-1).reject(failure(500))
    await done
  }
  await fail()
  list.value = [items[0], items[2]]
  e.reopen()
  assert.deepEqual(e.editor.value.draft.itemIds, ['a', 'c'])
  assert.equal(e.canSave.value, true)

  e.close()
  list.value = items
  await fail()
  list.value = []
  e.reopen()
  assert.deepEqual(e.editor.value.draft.itemIds, [])
  assert.equal(e.canSave.value, false)
})

test('창이 열려 있는 동안 지워진 항목도 입력에서 빠진다(순서 자리와 개수가 어긋나지 않는다)', async () => {
  const list = ref(items)
  const e = await editing(list)
  e.open()
  Object.assign(e.editor.value.draft, { title: '새 묶음', itemIds: ['a', 'b', 'c'] })
  list.value = [items[0], items[2]]
  assert.deepEqual(e.editor.value.draft.itemIds, ['a', 'c'])
  list.value = []
  assert.equal(e.canSave.value, false)
})

test('내보내기 안내의 낭독 영역은 비어 있을 때도 화면에 있고, 빈 배지는 그리지 않는다', async () => {
  const template = read('src/views/work/CareerDocsView.vue').match(/^.*tr\(exportNotice\).*$/m)[0]
  const render = (exportNotice) => renderToString(createSSRApp({ template, setup: () => ({ exportNotice, tr: (text) => text }) }))
  const empty = await render('')
  assert.match(empty, /role="status"/)
  assert.doesNotMatch(empty, /badge/)
  assert.match(await render('안내'), /role="status"[^>]*><p class="badge ok"[^>]*>안내<\/p>/)
})

test('만들기의 409는 편집 창에서도 비교 화면을 열지 않는다', async () => {
  const e = await editing()
  e.open()
  Object.assign(e.editor.value.draft, { title: '새 묶음', itemIds: ['a'] })
  const done = e.save()
  e.sent[0].reject(failure(409, '상한'))
  await done
  assert.equal(e.editor.value.conflict, null)
  assert.equal(e.editor.value.saving.state.message, '저장하지 못했어요. 상한')
})

test('항목을 다 불러오기 전에는 편집 창을 열지 않는다', () => {
  const e = createBundleEditor({ store: {}, items: () => [], ready: () => false, owner: () => 'me' })
  e.open(saved)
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
  assert.ok(panel.includes('‘{title}’ 묶음을 삭제할까요?') && panel.includes('묶음만 지워지고 안의 항목과 이미 만든 공개 링크는 그대로예요.'))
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
  assert.match(panel, /<TbModal v-if="editor"[^>]*@close="close">/)
  assert.match(panel, /<TbButton variant="secondary" class="bundle-target" @click="close"/)
  // 편집 창 상태는 패널 밖에 하나만 두어 탭·화면을 옮겨도 남는다. 패널이 사라지면 창은 닫는다
  assert.match(read('src/store/career.js'), /export const bundleEditor = createBundleEditor\(/)
  assert.doesNotMatch(panel, /createBundleEditor/)
  assert.match(panel, /onBeforeUnmount\(close\)/)
  // 저장 중에는 만들기·수정이 비활성이고, 저장·삭제 중인 줄은 수정·삭제가 모두 비활성이다
  assert.match(panel, /:disabled="!ready \|\| busy" @click="open\(\)"/)
  assert.match(panel, /:disabled="!ready \|\| busy \|\| bundleStore\.isPending\(bundle\)"[^>]*@click="open\(bundle\)"/)
  assert.match(panel, /:disabled="!!deleting \|\| bundleStore\.isPending\(bundle\)"[^>]*@click="remove\(/)
  assert.match(panel, /<p v-if="busy && !editor"[^>]*role="status"/)
  // 닫은 뒤 실패한 저장은 패널에 묶음 이름과 함께 알리고 다시 열 수 있다
  assert.match(panel, /<div v-if="failed"[\s\S]*?role="alert"[\s\S]*?tr\('‘\{title\}’ 묶음: \{message\}'[\s\S]*?@click="reopen"/)
  // 닫은 뒤 누른 버튼이 비활성이라 포커스가 문서로 떨어지면 패널 제목으로 옮긴다
  assert.match(panel, /if \(!value\) return rescueFocus\(document, heading\.value, nextTick\)/)
  // 목록 "다시 시도"도 같은 길로 돌려보낸다(IMP-031 1)
  assert.match(panel, /function retry\(\) \{[^}]*return rescueFocus\(document, heading\.value, nextTick\)/)
  for (const ko of ['묶음을 저장하는 중이에요.', '‘{title}’ 묶음: {message}', '다시 열기']) assert.ok(ko in EN, ko)
  // 항목 수는 영어에서도 무엇의 수인지 알 수 있다("{n}개"의 영어는 숫자만이다)
  assert.match(panel, /tr\('· \{n\}개'/)
  assert.equal(EN['· {n}개'], '· Items: {n}')
  // 충돌 비교에 tr로 넘기는 이름표
  for (const label of ['이름', '목적 메모', '담은 항목']) assert.ok(label in EN, label)
})

test('묶음 줄의 개수와 지운 항목 앞에는 빈칸이 있다', async () => {
  // Vue는 태그 앞머리 빈칸을 지우므로 실제로 그려 본다
  const template = read('src/components/PortfolioBundlePanel.vue').match(/<p><b>\{\{ bundle\.title \}\}<\/b>.*?<\/p>/)[0]
  const tr = (text, values) => text.replace('{n}', values?.n)
  const setup = () => ({ bundle: { title: '이직용' }, itemsLoaded: true, items: [], bundleItems: () => [1, 2, 3], missingCount: () => 1, tr })
  const html = await renderToString(createSSRApp({ template, setup }))
  assert.equal(html.replace(/<[^>]*>/g, ''), '이직용 · 3개 · 지운 항목 1건')
})

test('편집 창의 입력·버튼은 TbModal과 .input-field가 44px로 받친다', () => {
  // 옛 창에 걸던 화면 전용 44px 규칙은 공용 창이 대신한다(닫기 ×는 TbIconButton, 발 버튼은 TbButton)
  const panel = read('src/components/PortfolioBundlePanel.vue')
  assert.match(read('src/design-system/components/TbModal.vue'), /\.tb-modal \.tb-modal-body button:not\(\.toggle\) \{ min-width: var\(--hit-min\); min-height: var\(--hit-min\); \}/)
  assert.match(read('src/design-system/components.css'), /\.input-field :is\(input, select, textarea\) \{[^}]*min-height: var\(--input-height\)/)
  assert.equal((panel.match(/<label class="input-field">/g) ?? []).length, 2)
  assert.match(panel, /<fieldset class="bundle-pick">/)
})

const full = [
  { id: 'a', title: '가', kind: '문서', updated: '2026.12.01', body: '소개 글', role: '백엔드', links: ['https://example.com/a'] },
  { id: 'b', title: '나', kind: '회고', updated: '2026.11.02' },
]

test('내보내는 포트폴리오 문서는 받은 항목 순서대로 같은 구역을 낸다', () => {
  assert.deepEqual(portfolioDocument([full[1], full[0]], { name: '김지수', visibilityLabel: '나만 보기' }), {
    title: '김지수 포트폴리오',
    sections: [
      { type: 'title', text: '김지수 포트폴리오' },
      { type: 'meta', text: '항목 2건 · 공개 범위 나만 보기' },
      { type: 'table', head: ['항목', '종류', '수정일'], rows: [['나', '회고', '2026.11.02'], ['가', '문서', '2026.12.01']] },
      { type: 'h2', text: '나' },
      { type: 'h2', text: '가' },
      { type: 'meta', text: '프로젝트 소개' },
      { type: 'p', text: '소개 글' },
      { type: 'meta', text: '내 역할' },
      { type: 'p', text: '백엔드' },
      { type: 'meta', text: '결과물 링크' },
      { type: 'list', items: ['https://example.com/a'] },
    ],
  })
})

test('묶음에서 만든 문서에는 묶음 이름과 목적 메모가 없다. 제목은 파일 이름과 열람 기록에도 쓰인다', () => {
  const secret = { id: 'x', title: '비밀 묶음 이름', purpose: '비밀 목적 메모', itemIds: ['b'] }
  const doc = portfolioDocument(bundleItems(secret, full), { name: '김지수', visibilityLabel: '나만 보기' })
  assert.equal(doc.title, '김지수 포트폴리오')
  assert.doesNotMatch(JSON.stringify(doc), /비밀/)
})

test('고른 내보내기 범위는 그 묶음이 지워지거나 계정이 바뀌면 전체로 돌아간다', async () => {
  const account = ref('me')
  const request = (path, options) => Promise.resolve(options?.method ? null : account.value === 'me' ? { items: [saved], total: 1 } : { items: [], total: 0 })
  const store = createFeatureStore({ local: ref([]), request, owner: () => account.value, ...portfolioBundleKind })
  await settle()
  const scope = createBundlePick(() => store.list.value)
  assert.equal(scope.bundle.value, null)
  scope.id.value = 'y'
  assert.equal(scope.bundle.value.title, '다른 묶음')
  await store.remove(scope.bundle.value)
  assert.equal(scope.id.value, '')

  await store.reload()
  scope.id.value = 'y'
  account.value = 'you'
  assert.equal(scope.id.value, '', '새 목록을 받기 전에 바로 비운다')
  account.value = 'me'
  await settle()
  assert.equal(scope.id.value, '', '돌아와도 다시 고르지 않은 범위는 전체다')
  store.stop()
})

test('공개 링크 패널은 묶음 항목으로 체크를 바꾼다(더하지 않는다)', () => {
  const panel = read('src/components/PortfolioLinkPanel.vue')
  const fn = panel.slice(panel.indexOf('function pickBundle'), panel.indexOf('async function create'))
  assert.match(fn, /const ids = bundleItems\(bundle, props\.items\)\.map\(\(item\) => item\.id\)/)
  // 남은 항목이 없으면 선택을 그대로 둔다
  assert.match(fn, /if \(ids\.length\) selected\.value = ids\n/)
  assert.equal(fn.match(/selected\.value/g).length, 1)
  assert.match(fn, /ids\.length \? '' : '이 묶음에 남아 있는 항목이 없어요\.'/)
  // 상자는 포커스가 떠날 때 비운다. 방향키마다 change가 나는 브라우저에서 바로 비우면 첫 묶음만 고르게 된다
  assert.doesNotMatch(fn, /event\.target\.value = /)
  assert.match(panel, /<select @change="pickBundle" @blur="\$event\.target\.value = ''">/)
  // 묶음이 없으면 상자를 보이지 않는다
  assert.match(panel, /<label v-if="bundles\.length"[^>]*>\{\{ tr\('묶음에서 고르기'\) \}\}/)
  assert.match(panel, /<p[^>]*role="status"[^>]*>\{\{ bundleNotice && tr\(bundleNotice\) \}\}<\/p>/)
})

test('묶음 선택은 로그인 상태에서 항목을 불러온 뒤에만 나오고, 남은 항목이 없으면 내보내지 않는다', () => {
  const view = read('src/views/work/CareerDocsView.vue')
  assert.match(view, /const pickableBundles = computed\(\(\) => \(onServer\.value && portfolioStore\.state\.loaded \? bundleStore\.list\.value : \[\]\)\)/)
  assert.match(view, /createBundlePick\(\(\) => pickableBundles\.value\)/)
  assert.match(view, /<PortfolioLinkPanel v-if="onServer" :items="portfolio" :bundles="pickableBundles" \/>/)
  assert.match(view, /<label v-if="tab === 'portfolio' && pickableBundles\.length"[^>]*>\{\{ tr\('내보낼 범위'\) \}\}/)
  assert.match(view, /<option value="">\{\{ tr\('전체 항목'\) \}\}<\/option>/)
  // 문서를 만들거나 열람 기록을 남기기 전에 멈춘다
  const exporting = view.slice(view.indexOf('function exportDoc'), view.indexOf('const sharedCount'))
  const stop = exporting.match(/if \(kind === 'portfolio' && exportBundle\.value && !bundleItems\(exportBundle\.value, portfolio\.value\)\.length\) \{[^}]*return/)
  assert.ok(stop)
  assert.ok(stop[0].includes('이 묶음에 남아 있는 항목이 없어 내보내지 않았어요.'))
  assert.ok(stop.index < exporting.indexOf('buildDoc(kind)'))
  assert.match(view, /const items = exportBundle\.value \? bundleItems\(exportBundle\.value, portfolio\.value\) : portfolio\.value\n\s*return portfolioDocument\(items, \{ name: resume\.value\.name, visibilityLabel: VISIBILITY\[workPrivacy\.portfolioVisibility\]\.label \}\)/)
  for (const ko of ['묶음에서 고르기', '선택 안 함', '이 묶음에 남아 있는 항목이 없어요.', '내보낼 범위', '전체 항목', '이 묶음에 남아 있는 항목이 없어 내보내지 않았어요.']) assert.ok(ko in EN, ko)
})
