// 목록을 읽는 동안 끝난 저장이 늦은 목록에 덮이지 않는지(IMP-043 (2)), 409 뒤 최신 값을 못 읽었을 때 사실대로 알리고 다시 읽는지(IMP-043 (3)) 검사한다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import vue from '@vitejs/plugin-vue'
import { createSSRApp, effectScope, nextTick, reactive, ref, ssrContextKey } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { createRecordClient } from '../src/features/records/recordClient.mjs'
import { useRecordCollection } from '../src/features/records/useRecordCollection.mjs'
import { createSyncedCollection } from '../src/features/records/syncedCollection.mjs'
import { createSaveState, saveFailureMessage } from '../src/features/records/saveState.mjs'
import { createResumeStore } from '../src/features/records/resumeStore.mjs'
import { createTaskStore } from '../src/features/records/taskStore.mjs'
import { EN } from '../src/features/i18n/dictionary.mjs'

const settle = async () => { for (let i = 0; i < 5; i++) await new Promise((resolve) => setImmediate(resolve)) }
const failure = (status) => Object.assign(new Error('실패'), status ? { status } : {})

/** version을 검사하는 서버. holdList()는 그때의 목록을 붙잡아 두었다가 늦게 돌려준다. */
function fakeServer(rows) {
  const db = new Map(rows.map((row) => [row.id, { version: 1, ...row }])), sent = []
  let gate = null, seq = 0
  const api = {
    db, sent, getFails: null, postFails: null, listFailsAfter: Infinity, listLate: false, onList: null, lists: 0,
    holdList() { let release; gate = new Promise((resolve) => { release = resolve }); return () => { gate = null; release() } },
    change(id, patch) { const row = db.get(id); db.set(id, { ...row, ...patch, version: row.version + 1 }) },
    async request(url, { method = 'GET', body } = {}) {
      const [path, query] = url.split('?'), id = path.split('/')[3], data = body && JSON.parse(body)
      if (method !== 'GET' || id) sent.push(method)
      if (!id && method === 'GET') { if (++api.lists > api.listFailsAfter) throw failure(500); const seen = [...db.values()].map((row) => ({ ...row })); await api.onList?.(); await gate; return api.listLate ? [...db.values()].map((row) => ({ ...row })) : seen }
      if (method === 'POST' && api.postFails) throw failure(api.postFails)
      if (method === 'POST') { const row = { ...data, id: 'n' + ++seq, version: 1 }; db.set(row.id, row); return { ...row } }
      const row = db.get(id)
      if (method === 'GET' && api.getFails !== null) throw failure(api.getFails)
      if (!row) throw failure(404)
      if (method === 'GET') return { ...row }
      if (row.version !== Number(data?.version ?? new URLSearchParams(query).get('version'))) throw failure(409)
      if (method === 'DELETE') { db.delete(id); return null }
      const next = { ...row, ...data, version: row.version + 1 }
      db.set(id, next)
      return { ...next }
    },
  }
  return api
}
async function collection(rows, owner = ref('u1')) {
  const server = fakeServer(rows), scope = effectScope(true)
  const store = scope.run(() => useRecordCollection(createRecordClient({ request: server.request, path: '/api/rows' }), { owner: () => owner.value }))
  await settle()
  return { server, store, owner, titles: () => store.state.items.map((item) => item.title), stop: () => scope.stop() }
}
const ROWS = [{ id: 'a', title: '하나' }, { id: 'b', title: '둘' }]

/* ---------- (2) 늦은 목록 ---------- */
const during = {
  수정: [(t) => t.store.update(t.store.state.items[0], { title: '내 제목' }), ['내 제목', '둘']],
  추가: [(t) => t.store.create({ title: '새 기록' }), ['하나', '둘', '새 기록']],
  삭제: [(t) => t.store.remove(t.store.state.items[0]), ['둘']],
}
for (const [name, [act, expected]] of Object.entries(during)) {
  test(`목록을 읽는 동안 끝난 저장이 늦은 목록에 덮이지 않는다: ${name}`, async () => {
    const t = await collection(ROWS)
    const release = t.server.holdList()
    const loading = t.store.load()
    await settle()
    await act(t)
    release()
    await loading
    assert.deepEqual(t.titles().sort(), [...expected].sort())
    assert.equal(t.store.state.loading, false)
    t.stop()
  })
}
test('읽는 동안 바뀐 것이 없으면 목록을 한 번만 읽는다', async () => {
  const t = await collection(ROWS)
  const before = t.server.lists
  await t.store.load()
  assert.equal(t.server.lists, before + 1)
  t.stop()
})
test('다시 읽는 사이 계정이 바뀌면 이전 응답을 버리고 더 읽지 않는다', async () => {
  const t = await collection(ROWS)
  const release = t.server.holdList()
  const loading = t.store.load()
  await settle()
  await t.store.update(t.store.state.items[0], { title: '내 제목' })
  t.owner.value = null
  const before = t.server.lists
  release()
  await loading
  await settle()
  assert.deepEqual(t.titles(), [])
  assert.equal(t.store.state.loaded, false)
  assert.equal(t.server.lists, before)
  t.stop()
})

test('다시 읽기가 실패하면 앞서 읽은 목록에 그사이 끝난 저장을 겹쳐 보인다', async () => {
  for (const [name, [act, expected]] of Object.entries(during)) {
    const t = await collection(ROWS)
    const release = t.server.holdList()
    const loading = t.store.load()
    await settle()
    await act(t)
    t.server.listFailsAfter = t.server.lists
    release()
    await loading
    assert.deepEqual(t.titles().sort(), [...expected].sort(), name)
    assert.equal(t.store.state.loaded, true)
    assert.equal(t.store.state.error, null)
    t.stop()
  }
})
test('저장이 계속 이어져도 목록은 두 번까지만 읽고 끝나며 마지막 저장이 남는다', async () => {
  const t = await collection(ROWS)
  const before = t.server.lists
  t.server.onList = async () => { if (t.server.lists < before + 9) await t.store.update(t.store.state.items.find((item) => item.id === 'a'), { title: `저장 ${t.server.lists}` }) }
  await t.store.load()
  assert.equal(t.server.lists, before + 2)
  assert.equal(t.store.state.loading, false)
  assert.equal(t.store.state.items.find((item) => item.id === 'a').title, `저장 ${before + 2}`)
  assert.equal(t.store.state.items.find((item) => item.id === 'a').version, t.server.db.get('a').version)
  t.stop()
})
test('목록이 내 저장보다 새 version을 담고 있으면 목록 값을 쓴다', async () => {
  const t = await collection(ROWS)
  let round = 0
  t.server.onList = async () => {
    await t.store.update(t.store.state.items.find((item) => item.id === 'a'), { title: '내 제목' })
    if (++round === 2) t.server.change('a', { title: '그 뒤 남의 제목' })
  }
  t.server.listLate = true
  await t.store.load()
  assert.equal(t.store.state.items.find((item) => item.id === 'a').title, '그 뒤 남의 제목')
  t.stop()
})
test('새 기록 추가가 409로 거절되면 비교하라고 하지 않고 서버가 준 이유를 알린다', async () => {
  const t = await collection(ROWS)
  t.server.postFails = 409
  const saving = createSaveState()
  await saving.run(() => t.store.create({ title: '새 기록' }))
  assert.equal(saving.state.status, 'failed')
  assert.equal(saving.state.message, '저장하지 못했어요. 실패')
  t.stop()
})
test('새 할 일은 만들었는데 체크리스트가 409면 만든 사실과 이유를 알리고 이어서 저장할 수 있다', async () => {
  const store = createTaskStore({ local: ref([]), owner: () => 'u1', request: async (url, { method = 'GET', body } = {}) => {
    if (method === 'GET') return []
    if (url.includes('checklist')) throw Object.assign(new Error('체크리스트는 100개까지예요.'), { status: 409 })
    return { ...JSON.parse(body), id: 'k', version: 1, status: 'TODO' }
  } })
  await settle()
  const saving = createSaveState()
  const { error } = await saving.run(() => store.createWithChecklist({ title: '새 할 일', body: '', date: '', category: '업무', priority: '보통' }, [{ id: 'd1', title: '항목', done: false }]))
  assert.equal(saving.state.status, 'failed')
  assert.ok(saving.state.message.includes('체크리스트는 100개까지예요.'))
  assert.ok(saving.state.message.startsWith(error.partialMessage) && error.partialMessage)
  assert.equal(error.progress.task.id, 'k')
  store.stop?.()
})
test('밀려난 목록 읽기의 실패가 새 목록 읽기에 옛 값을 섞지 않는다', async () => {
  // 읽기마다 손으로 끝낸다: A의 둘째 읽기가 실패할 때 B는 둘째 읽기 중이다
  const calls = [], scope = effectScope(true)
  const client = { list: () => new Promise((resolve, reject) => calls.push({ resolve, reject })), update: async (record, body) => ({ ...record, ...body, version: record.version + 1 }), remove: async () => null }
  const store = scope.run(() => useRecordCollection(client, { owner: () => 'u1' }))
  const a = { id: 'a', title: '하나', version: 1 }, b = { id: 'b', title: '둘', version: 1 }
  calls[0].resolve([a, b]); await settle()
  const first = store.load(); await settle()
  await store.update(a, { title: '내 제목' }); calls[1].resolve([a, b]); await settle()
  const second = store.load(); await settle()
  await store.remove(store.state.items.find((item) => item.id === 'a')); calls[3].resolve([b]); await settle()
  calls[2].reject(failure(500)); await settle()
  calls[4].resolve([b]); await Promise.all([first, second])
  assert.deepEqual(store.state.items.map((item) => item.title), ['둘'])
  scope.stop()
})

/* ---------- (3) 최신 값을 못 읽은 충돌 ---------- */
const UNREAD = '다른 곳에서 먼저 고쳐서 저장하지 않았어요. 최신 내용을 불러오지 못했으니 다시 시도해 주세요.'
async function unread(status = 500) {
  const t = await collection(ROWS)
  t.base = { ...t.store.state.items[0] }
  t.saving = createSaveState()
  t.save = (base = t.base) => t.saving.run(() => t.store.update(base, { title: '내 제목' }))
  t.server.change('a', { title: '남의 제목' })
  t.server.getFails = status
  t.first = await t.save()
  return t
}
test('최신 값을 못 읽으면 비교하라고 하지 않고 그 사실을 알린다', async () => {
  for (const status of [500, 0]) {
    const t = await unread(status)
    assert.equal(t.first.error.kind, 'unread')
    assert.equal(t.saving.state.status, 'failed')
    assert.equal(t.saving.state.message, UNREAD)
    t.stop()
  }
  for (const text of [UNREAD, UNREAD.replace('저장하지', '삭제하지')]) assert.ok(EN[text], text)
})
test('다시 누르면 거절된 version을 또 보내지 않고 최신 값부터 읽어 비교하게 한다', async () => {
  const t = await unread()
  await t.save()
  assert.equal(t.server.sent.filter((method) => method === 'PUT').length, 1)
  assert.equal(t.saving.state.message, UNREAD, '또 못 읽으면 같은 안내다')
  t.server.getFails = null
  const result = await t.save()
  assert.equal(t.server.sent.filter((method) => method === 'PUT').length, 1)
  assert.equal(result.error.kind, 'conflict')
  assert.equal(result.error.latest.title, '남의 제목')
  assert.equal(t.server.db.get('a').title, '남의 제목', '고르기 전에는 덮어쓰지 않는다')
  assert.equal(t.titles()[0], '남의 제목', '목록은 최신 값이다')
  const kept = await t.save(result.error.latest)
  assert.ok(kept.ok)
  assert.equal(t.server.db.get('a').title, '내 제목')
  t.stop()
})
test('못 읽은 기록이 있어도 다른 기록의 저장은 막지 않는다', async () => {
  const t = await unread()
  const result = await t.saving.run(() => t.store.update(t.store.state.items[1], { title: '둘째 수정' }))
  assert.ok(result.ok)
  assert.equal(t.server.db.get('b').title, '둘째 수정')
  t.stop()
})
test('그사이 지워졌으면 삭제됐다고 알리고 목록에서 뺀다', async () => {
  const t = await unread()
  t.server.getFails = null
  t.server.db.delete('a')
  const result = await t.save()
  assert.equal(result.error.kind, 'notFound')
  assert.match(t.saving.state.message, /삭제되어/)
  assert.deepEqual(t.titles(), ['둘'])
  t.stop()
})
test('최신 값을 못 읽은 채 연결이 끊겨도 옛 version을 대기열에 넣지 않는다', async () => {
  let offline = false
  const queued = [], server = fakeServer(ROWS)
  const queue = { outbox: { state: { items: [], sending: null }, enqueue: async (item) => { queued.push(item); return { ...item, ref: 'x', preview: {} } } }, onOutboxSent: () => {}, knownOffline: () => offline }
  const store = createSyncedCollection({ local: ref([]), client: createRecordClient({ request: server.request, path: '/api/rows' }), owner: () => 'u1', offline: { kind: 'memo', queue } })
  await settle()
  const base = { ...store.list.value[0] }
  server.change('a', { title: '남의 제목' })
  server.getFails = 0
  for (const down of [false, false, true]) {
    offline = down
    await assert.rejects(store.update(base, { title: '내 제목' }, { offline: true }), { kind: 'unread' })
  }
  assert.equal(queued.length, 0)
  store.stop()
})

test('이력서·자기소개서도 최신 문서를 못 읽으면 알리고, 다시 누르면 최신 문서부터 읽는다', async () => {
  const sent = [], owner = ref('u1')
  let getFails = false, version = 1
  const store = createResumeStore({ owner: () => owner.value, request: async (path, { method = 'GET', body } = {}) => {
    sent.push(method)
    if (method === 'GET') { if (getFails) throw failure(500); return { name: '남의 이름', version } }
    if ((JSON.parse(body).version ?? 0) !== version) throw failure(409)
    return { ...JSON.parse(body), version: ++version }
  } })
  await store.load()
  version = 2
  getFails = true
  const saving = createSaveState(), save = () => saving.run(() => store.save({ name: '내 이름' }))
  await save()
  assert.equal(saving.state.message, UNREAD)
  getFails = false
  const result = await save()
  assert.equal(sent.filter((method) => method === 'PUT').length, 1)
  assert.equal(result.error.kind, 'conflict')
  assert.equal(result.error.latest.name, '남의 이름')
  assert.equal(store.state.version, 1, '고르기 전에는 기준 version을 올리지 않는다')
  store.adopt(result.error.latest, result.error.latestVersion)
  assert.ok((await save()).ok)
  store.stop()
})

test('이력서를 못 읽은 채 계정이 바뀌면 결과를 버리고, 새 계정의 같은 version 저장을 막지 않는다', async () => {
  const owner = ref('u1')
  let conflict = true, gate = null, getFails = false, puts = 0
  const store = createResumeStore({ owner: () => owner.value, request: async (path, { method = 'GET', body } = {}) => {
    if (method === 'GET') { await gate; if (getFails) throw failure(500); return { name: '문서', version: 1 } }
    puts++
    if (conflict) throw failure(409)
    return { ...JSON.parse(body), version: 2 }
  } })
  await store.load()
  getFails = true
  await assert.rejects(store.save({ name: '내 이름' }), { kind: 'unread' })
  owner.value = 'u2'
  getFails = conflict = false
  await store.load()
  puts = 0
  await store.save({ name: '새 계정' })
  assert.equal(puts, 1)
  // 최신 문서를 읽는 사이에 계정이 바뀌면 앞 계정의 문서를 비교 화면에 주지 않는다
  conflict = true
  let release
  gate = new Promise((resolve) => { release = resolve })
  const late = assert.rejects(store.save({ name: '늦은 저장' }), { kind: 'stale' })
  await settle()
  owner.value = 'u3'
  release()
  await late
  store.stop()
})

test('할 일은 최신 체크리스트를 못 읽어도 옛 항목을 최신이라고 보이지 않는다', async () => {
  let version = 1, listFails = false
  const task = { id: 'k', title: '할 일', status: 'TODO', version: 1 }
  const store = createTaskStore({ local: ref([]), owner: () => 'u1', request: async (url, { method = 'GET', body } = {}) => {
    if (url.includes('checklist')) { if (listFails) throw failure(500); return [] }
    if (method === 'GET') return url === '/api/tasks' ? [task] : { ...task, title: '남의 제목', version }
    if (JSON.parse(body).version !== version) throw failure(409)
    return { ...task, ...JSON.parse(body), version: ++version }
  } })
  await settle()
  const base = { ...store.list.value[0] }
  version = 2
  listFails = true
  const saving = createSaveState(), save = () => saving.run(() => store.saveDetail(base, { ...base, title: '내 제목', subtasks: [] }, []))
  await save()
  assert.equal(saving.state.message, UNREAD)
  listFails = false
  const result = await save()
  assert.equal(result.error.kind, 'conflict')
  assert.equal(result.error.latest.title, '남의 제목')
  assert.deepEqual(result.error.latestChecklist, [])
})
test('문구 함수도 못 읽은 충돌을 비교하라고 하지 않는다', () => {
  assert.equal(saveFailureMessage({ kind: 'unread' }), UNREAD)
})

/* ---------- 화면 ---------- */
const src = (file) => readFileSync(new URL('../src/' + file, import.meta.url), 'utf8')
const files = readdirSync(new URL('../src/', import.meta.url), { recursive: true }).filter((file) => file.endsWith('.vue'))
test('비교 화면이 있는 수정 창은 모두 다시 불러올 단추(SaveStatus)를 갖고, 옛 값을 최신 내용으로 쓰지 않는다', () => {
  // 업무 리포트의 RecordSave는 저장 단추가 곧 다시 읽기다. 못 읽은 충돌은 work-report-view.test.mjs가 검사한다
  const windows = files.filter((file) => src(file).includes('<ConflictCompare') && !/OutboxPanel\.vue$|workreport\/RecordSave\.vue$/.test(file))
  assert.ok(windows.length >= 14, String(windows.length))
  assert.deepEqual(windows.filter((file) => !src(file).includes('<SaveStatus ')), [])
  // 할 일 상세는 체크리스트만 충돌했을 때 목록의 할 일을 쓴다. 할 일의 최신 값을 못 읽은 때는 'unread'라 여기 오지 않는다
  const others = [...windows, 'features/career/portfolioBundles.mjs'].filter((file) => !file.endsWith('TaskDetailView.vue'))
  assert.deepEqual(others.filter((file) => /latest \?\?/.test(src(file))), [])
})

async function renderStatus(state) {
  const server = await createServer({ root: fileURLToPath(new URL('../', import.meta.url)), configFile: false, plugins: [vue()], optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true }, appType: 'custom' })
  try {
    const { default: SaveStatus } = await server.ssrLoadModule('/src/components/SaveStatus.vue')
    return await renderToString(createSSRApp(SaveStatus, { state }))
  } finally { await server.close() }
}
test('못 읽은 충돌에는 "다시 불러오기", 그 밖의 실패에는 "다시 시도"를 보인다', async () => {
  const unreadHtml = await renderStatus({ status: 'failed', message: UNREAD, error: { kind: 'unread' } })
  assert.match(unreadHtml, /다시 불러오기/)
  assert.ok(unreadHtml.includes(UNREAD))
  const network = await renderStatus({ status: 'failed', message: '저장하지 못했어요.', error: { kind: 'network' } })
  assert.match(network, /다시 시도/)
  assert.doesNotMatch(network, /다시 불러오기/)
})

test('다시 불러오기가 또 실패하면 잠겨 풀린 포커스를 그 단추로 돌려주고, 옮겨 간 포커스는 빼앗지 않는다', async () => {
  const server = await createServer({ root: fileURLToPath(new URL('../', import.meta.url)), configFile: false, plugins: [vue()], optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true }, appType: 'custom' })
  const original = Object.getOwnPropertyDescriptor(globalThis, 'document'), scope = effectScope()
  try {
    const { default: SaveStatus } = await server.ssrLoadModule('/src/components/SaveStatus.vue')
    const body = {}, other = {}, page = { body, activeElement: body }
    Object.defineProperty(globalThis, 'document', { value: page, configurable: true, writable: true })
    const failed = { status: 'failed', message: '실패', error: { kind: 'unread' } }
    const props = reactive({ state: { ...failed }, mode: 'server', savedText: '' })
    const app = createSSRApp(SaveStatus).provide(ssrContextKey, {})
    const ui = scope.run(() => app.runWithContext(() => SaveStatus.setup(props, { emit() {}, expose() {} })))
    let focused = 0
    ui.button.value = { focus: () => { focused++ } }
    const attempt = async (press, where) => {
      if (press) ui.retry()
      props.state = { status: 'saving' }; await nextTick()
      page.activeElement = where
      props.state = { ...failed }; await nextTick()
      return focused
    }
    assert.equal(await attempt(true, body), 1, '누른 단추로 돌아온다')
    assert.equal(await attempt(false, body), 1, '저장 단추로 다시 눌렀으면 옮기지 않는다')
    assert.equal(await attempt(true, other), 1, '사용자가 다른 곳으로 옮겼으면 그대로 둔다')
    // 다시 읽었더니 삭제됐으면 단추가 없다. 남은 안내 문구로 보낸다
    page.activeElement = body
    let told = 0
    ui.retry()
    props.state = { status: 'saving' }; await nextTick()
    ui.button.value = null
    ui.note.value = { focus: () => { told++ } }
    props.state = { status: 'failed', message: '삭제됨', error: { kind: 'notFound' } }; await nextTick()
    assert.equal(told, 1)
  } finally {
    scope.stop()
    if (original) Object.defineProperty(globalThis, 'document', original); else delete globalThis.document
    await server.close()
  }
})

/* ---------- 비교 화면이 없는 곳(IMP-045 (2)(3)) ---------- */
const DELETE_UNREAD = '다른 곳에서 먼저 고쳐서 삭제하지 않았어요. 최신 내용을 불러오지 못했으니 다시 시도해 주세요.'
test('완료 토글이 최신 값을 못 읽은 충돌이면 다른 곳에서 바뀌었다고 알린다', async () => {
  let version = 1
  const task = { id: 'k', title: '할 일', status: 'TODO', version: 1 }
  const store = createTaskStore({ local: ref([]), owner: () => 'u1', request: async (url, { method = 'GET' } = {}) => {
    if (url === '/api/tasks') return [task]
    if (method === 'GET') throw failure(500)
    throw failure(version === 1 ? 409 : 500)
  } })
  await settle()
  await store.toggle(store.list.value[0])
  const text = '다른 곳에서 먼저 바뀌어 완료 표시를 저장하지 않았어요. 최신 내용을 불러오지 못했으니 다시 눌러 주세요.'
  assert.equal(store.notice.message, text)
  assert.ok(text in EN)
})
test('할 일·일정·묶음 삭제가 최신 값을 못 읽은 충돌이면 다른 곳에서 바뀌었다고 알린다', async () => {
  const { deleteFailureText } = await import('../src/features/career/portfolioBundles.mjs')
  assert.equal(deleteFailureText({ kind: 'unread' }), DELETE_UNREAD)
  assert.ok(DELETE_UNREAD in EN)
  for (const file of ['views/tasks/TaskDetailView.vue', 'views/events/EventListView.vue']) {
    const text = src(file), body = text.slice(text.indexOf('const removeMessage = computed(() => {'))
    const message = new Function('computed', 'removing', body.slice(0, body.indexOf('\n})') + 3) + '\nreturn removeMessage')
    for (const status of ['failed', 'conflict']) assert.equal(message((get) => get(), { state: { status, error: { kind: 'unread' } } }), DELETE_UNREAD, file)
    assert.match(message((get) => get(), { state: { status: 'failed', error: { kind: 'network' } } }), /연결을 확인/)
  }
})
test('보내지 않은 변경 목록은 최신 값을 못 읽은 수정에 "다시 불러오기"를 보이고, 포커스를 잃지 않게 한다', () => {
  const panel = src('components/OutboxPanel.vue')
  assert.match(panel, /v-if="item\.error\?\.kind === 'conflict' && item\.op === 'update'"[^>]*@click="reloadLatest\(item\)">\{\{ tr\('다시 불러오기'\) \}\}/)
  assert.match(panel, /document\.activeElement === document\.body/)
  assert.ok('최신 내용을 불러오지 못했어요. 연결을 확인하고 다시 시도해 주세요.' in EN)
})
