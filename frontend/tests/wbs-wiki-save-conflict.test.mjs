// WBS·업무 위키 수정 창의 저장 충돌: 연 때의 version으로 보내고, 비교 화면에서 고르기 전에는 덮어쓰지 않는지 검사한다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { computed, nextTick, ref, watch } from 'vue'
import { createFeatureStore } from '../src/features/records/featureStore.mjs'
import { wbsKind, wikiKind } from '../src/features/records/featureKinds.mjs'
import { createSaveState } from '../src/features/records/saveState.mjs'

const src = fileURLToPath(new URL('../src/', import.meta.url))
const read = (file) => readFileSync(src + file, 'utf8')
const settle = async () => { for (let i = 0; i < 3; i++) await new Promise((resolve) => setImmediate(resolve)) }
const fail = (status) => Object.assign(new Error('실패'), { status })

/** version을 검사하는 가짜 서버. hold('PUT' | 'LIST')는 그 응답을 붙잡고, 돌려준 함수를 부르면 푼다. */
function fakeServer(rows) {
  const db = new Map(rows.map((row) => [row.id, { ...row }]))
  const puts = []
  const gates = {}
  const flags = { itemFails: false }
  let created = 0
  return {
    db, puts, flags,
    hold(key) {
      let release
      gates[key] = new Promise((resolve) => { release = resolve })
      return () => { delete gates[key]; release() }
    },
    /** 다른 화면·기기에서 고친 것처럼 서버 값만 바꾼다. */
    change(id, patch) { const row = db.get(id); db.set(id, { ...row, ...patch, version: row.version + 1 }) },
    async request(url, init = {}) {
      const id = decodeURIComponent(url.split('?')[0].split('/').pop())
      if (!init.method) {
        if (id === 'nodes' || id === 'wiki') { await gates.LIST; return { items: [...db.values()].map((row) => ({ ...row })), total: db.size } }
        if (flags.itemFails) throw fail(500)
        if (!db.has(id)) throw fail(404)
        return { ...db.get(id) }
      }
      const body = JSON.parse(init.body)
      if (init.method === 'POST') {
        const row = { ...body, id: 'new' + ++created, version: 1 }
        db.set(row.id, row)
        return { ...row }
      }
      puts.push({ id, ...body })
      await gates.PUT
      const row = db.get(id)
      if (!row) throw fail(404)
      if (row.version !== body.version) throw fail(409)
      const next = { ...row, ...body, id, version: row.version + 1 }
      db.set(id, next)
      return { ...next }
    },
  }
}

/**
 * 화면의 <script setup>을 import만 빼고 그대로 실행한다. 돌려준 함수로 안의 이름을 읽는다.
 * new Function·eval에는 저장소 안의 화면 소스와 이 파일의 이름만 들어간다(시험 전용, 외부 입력 없음).
 */
function runScript(file, deps) {
  const script = read(file).match(/<script setup>([\s\S]*?)<\/script>/)[1].replace(/^import\b[\s\S]*?from\s+'[^']+';?[ \t]*$/gm, '')
  return new Function(...Object.keys(deps), `${script}\nreturn (wanted) => eval(wanted)`)(...Object.values(deps))
}

const WBS_ROWS = [
  { id: 'n1', parentId: null, title: '설계', body: '', md: 0, progress: 0, owner: '김', open: true, startDate: '', endDate: '', version: 1 },
  { id: 'n2', parentId: 'n1', title: '화면 설계', body: '', md: 2, progress: 10, owner: '이', open: true, startDate: '', endDate: '', version: 1 },
]
const WIKI_ROWS = [
  { id: 'd1', space: '개발', title: '배포 절차', body: '본문', parentId: null, pinned: false, version: 1, updatedAt: '2026-12-01T00:00:00Z' },
  { id: 'd2', space: '개발', title: '롤백', body: '', parentId: 'd1', pinned: false, version: 1, updatedAt: '2026-12-01T00:00:00Z' },
]

function wikiActions(wikiStore) {
  const source = ['updateDoc', 'togglePin'].map((name) => read('store/wiki.js').match(new RegExp(`export async function ${name}\\([\\s\\S]*?\\n\\}`))[0].replace('export ', '')).join('\n')
  return new Function('wikiStore', 'today', `${source}\nreturn { updateDoc, togglePin }`)(wikiStore, () => '2026-12-22')
}

const SCREENS = {
  WBS: {
    file: 'views/work/WbsView.vue', kind: wbsKind, rows: WBS_ROWS, id: 'n1', other: 'n2', title: '작업 이름', flag: 'open', flagged: false,
    labels: ['작업 이름', '담당', '공수(MD)', '진척(%)', '시작 날짜', '종료 날짜', '상세 내용 · 태그 · 멘션'],
    open: 'openEdit', save: 'addNode', close: 'closeTask', dialog: 'adding', toggle: 'toggleOpen',
    deps: (store) => ({ wbsNodes: store.list, wbsStore: store, syncPostCollection: () => {}, isFeatureOn: () => false, useCapabilityStatus: () => ({ state: { available: null } }) }),
  },
  위키: {
    file: 'views/work/WorkWikiView.vue', kind: wikiKind, rows: WIKI_ROWS, id: 'd1', other: 'd2', title: '제목', flag: 'pinned', flagged: true,
    labels: ['제목', '공간', '상위 문서', '본문'],
    open: 'openEdit', save: 'save', close: 'closeDoc', dialog: 'editing', toggle: 'onPin',
    deps: (store) => ({
      wiki: { get docs() { return store.list.value } }, wikiStore: store, WIKI_SPACES: ['온보딩', '개발'],
      findDoc: (id) => store.list.value.find((d) => String(d.id) === String(id)) ?? null, childrenOf: () => [],
      pinnedDocs: computed(() => []), wikiTags: computed(() => []), searchDocs: () => [], resetWiki: () => {},
      wikiHistory: async () => [], removeDoc: async () => {}, openPostComposer: () => {}, ...wikiActions(store),
    }),
  },
}

async function mount(screen, { owner = 'me' } = {}) {
  const server = fakeServer(screen.rows)
  const local = ref(owner ? [] : screen.rows.map(({ version, ...row }) => ({ ...row })))
  const store = createFeatureStore({ local, request: server.request, owner: () => owner, ...screen.kind })
  await settle()
  const focus = { captured: 0, returned: 0, title: 0 }
  const view = runScript(screen.file, {
    ref, computed, watch, nextTick, createSaveState, bodyLocale: ref('ko'), tr: (text) => text,
    listFocus: () => { focus.captured++; return () => { focus.returned++ } },
    tbConfirm: async () => true, deleteScopeText: () => '', ...screen.deps(store),
  })
  const row = (id = screen.id) => store.list.value.find((item) => item.id === id)
  return {
    server, store, view, focus, row,
    draft: () => view('draft').value,
    open: (id) => view(screen.open)(row(id)),
    save: async () => { await view(screen.save)(); await settle() },
    opened: () => view(screen.dialog).value,
  }
}

for (const [name, screen] of Object.entries(SCREENS)) {
  const theirs = '남이 고친 제목'

  test(`${name}: 충돌 뒤 저장을 다시 눌러도 덮어쓰지 않는다`, async () => {
    const t = await mount(screen)
    t.open()
    t.server.change(screen.id, { title: theirs })
    t.draft().title = '내 제목'
    await t.save()
    await t.save()
    assert.equal(t.server.db.get(screen.id).title, theirs)
    assert.equal(t.server.puts.length, 1, '고르기 전에는 다시 보내지 않는다')
    assert.ok(t.opened(), '창은 열려 있다')
    t.store.stop()
  })

  test(`${name}: 창을 연 뒤 목록을 다시 읽어도 연 때의 version으로 보낸다`, async () => {
    const t = await mount(screen)
    t.open()
    t.server.change(screen.id, { title: theirs })
    await t.store.reload()
    t.draft().title = '내 제목'
    await t.save()
    assert.equal(t.server.puts[0].version, 1)
    assert.equal(t.server.db.get(screen.id).title, theirs)
    t.store.stop()
  })

  test(`${name}: 비교 줄은 창의 칸 전부이고, 내 내용으로 다시 저장은 최신 version을 기준으로 보낸다`, async () => {
    const t = await mount(screen)
    t.open()
    t.server.change(screen.id, { title: theirs, [screen.flag]: screen.flagged })
    t.draft().title = '내 제목'
    await t.save()
    const rows = t.view('compareRows').value
    assert.deepEqual(rows.map((r) => r.label), screen.labels)
    assert.deepEqual(rows.filter((r) => r.mine !== r.latest).map((r) => r.label), [screen.title], '안 고친 칸은 같게 보인다')
    await t.view('keepMine')()
    await settle()
    const saved = t.server.db.get(screen.id)
    assert.equal(saved.title, '내 제목')
    assert.equal(saved[screen.flag], screen.flagged, '창에 없는 값은 최신 값이 남는다')
    assert.equal(t.server.puts.at(-1).version, 2)
    assert.equal(t.opened(), null)
    t.store.stop()
  })

  test(`${name}: 최신 내용 쓰기는 입력과 작성 중 기준을 최신 값으로 바꾸고 첫 칸에 포커스를 둔다`, async () => {
    const t = await mount(screen)
    t.open()
    t.server.change(screen.id, { title: theirs })
    t.draft().title = '내 제목'
    await t.save()
    t.view('titleInput').value = { focus: () => { t.focus.title++ } }
    t.view('useLatest')()
    await nextTick()
    assert.equal(t.draft().title, theirs)
    assert.equal(t.view('snapshot')(), t.view('pristine').value, '작성 중이 아니다')
    assert.equal(t.view('conflict').value, null)
    assert.equal(t.view('formSaving').state.message, '')
    assert.equal(t.focus.captured, 1, '닫은 뒤 돌아갈 자리는 처음 연 버튼이다')
    assert.equal(t.focus.title, 1)
    assert.equal(t.server.puts.length, 1, '보내지 않는다')
    await t.save()
    assert.equal(t.server.puts.at(-1).version, 2)
    assert.equal(t.opened(), null)
    assert.equal(t.focus.returned, 1)
    t.store.stop()
  })

  test(`${name}: 내 ${name === 'WBS' ? '접기' : '고정'}가 끝나기 전에 연 창은 그것만으로 충돌하지 않는다`, async () => {
    const t = await mount(screen)
    const release = t.server.hold('PUT')
    const own = t.view(screen.toggle)(t.row())
    await settle()
    t.open()
    t.draft().title = '내 제목'
    await t.save()
    assert.match(t.view('formSaving').state.message, /잠시 뒤/, '끝나기 전 저장은 다시 해 달라고 알린다')
    release()
    await own
    await settle()
    await t.save()
    assert.equal(t.view('conflict').value, null)
    assert.equal(t.opened(), null)
    assert.equal(t.server.db.get(screen.id).title, '내 제목')
    assert.equal(t.server.db.get(screen.id)[screen.flag], screen.flagged, '내 접기·고정이 남는다')
    t.store.stop()
  })

  test(`${name}: 다른 곳의 변경이 낀 뒤의 내 접기·고정은 기준을 올리지 않는다`, async () => {
    const t = await mount(screen)
    t.open()
    t.server.change(screen.id, { title: theirs })
    await t.store.reload()
    t.draft().title = '내 제목'
    await t.view(screen.toggle)(t.row())
    await settle()
    await t.save()
    assert.equal(t.server.db.get(screen.id).title, theirs)
    assert.equal(t.view('conflict').value.latest.title, theirs)
    t.store.stop()
  })

  test(`${name}: 목록을 다시 읽는 동안 다른 창을 열어도 충돌이 옮겨 붙지 않는다`, async () => {
    const t = await mount(screen)
    t.open()
    t.server.change(screen.id, { title: theirs })
    t.draft().title = '내 제목'
    const release = t.server.hold('LIST')
    const saving = t.view(screen.save)()
    await settle()
    assert.ok(t.view('conflict').value, '비교 화면은 목록을 기다리지 않는다')
    t.view(screen.close)()
    t.open(screen.other)
    assert.equal(t.view('conflict').value, null)
    release()
    await saving
    assert.equal(t.view('conflict').value, null)
    t.store.stop()
  })

  test(`${name}: 최신 값을 못 읽으면 비교 화면 없이 알리고, 다시 눌러도 덮어쓰지 않는다`, async () => {
    const t = await mount(screen)
    t.server.flags.itemFails = true
    t.open()
    t.server.change(screen.id, { title: theirs })
    t.draft().title = '내 제목'
    await t.save()
    assert.equal(t.view('conflict').value, null)
    assert.ok(t.view('formSaving').state.message)
    await t.save()
    assert.equal(t.server.puts.at(-1).version, 1)
    assert.equal(t.server.db.get(screen.id).title, theirs)
    t.store.stop()
  })

  test(`${name}: 다른 곳에서 삭제되면 다시 눌러도 삭제 문구이고 입력이 남는다`, async () => {
    const t = await mount(screen)
    t.open()
    t.server.db.delete(screen.id)
    t.draft().title = '내 제목'
    for (const turn of ['첫 저장', '두 번째 저장']) {
      await t.save()
      assert.match(t.view('formSaving').state.message, /삭제되어/, turn)
    }
    assert.equal(t.draft().title, '내 제목')
    assert.ok(t.opened())
    t.store.stop()
  })

  test(`${name}: 로그아웃 상태의 수정은 이 브라우저 목록에 저장한다`, async () => {
    const t = await mount(screen, { owner: null })
    t.open()
    t.draft().title = '로컬 제목'
    await t.save()
    assert.equal(t.row().title, '로컬 제목')
    assert.equal(t.opened(), null)
    assert.equal(t.server.puts.length, 0)
    t.store.stop()
  })

  test(`${name}: 창에 비교 화면을 두고, 고르기 전에는 저장 버튼을 잠근다`, () => {
    const dialog = read(screen.file).match(/<TbModal[\s\S]*?<\/TbModal>/)[0]
    assert.match(dialog, /<ConflictCompare v-if="conflict" :rows="compareRows" :busy="locked" @keep-mine="keepMine" @use-latest="useLatest" \/>/)
    assert.match(dialog, /variant="primary" :disabled="[^"]*\|\| !!conflict"/)
    assert.match(dialog, /v-if="formSaving\.state\.message && !conflict"/, '같은 문구를 두 번 보이지 않는다')
    assert.match(dialog, /<input ref="titleInput"/)
  })
}

test('WBS: 공수를 고치고 바로 연 창에서 이름만 저장해도 새 공수가 남는다', async () => {
  for (const [touched, expected] of [[undefined, 5], [7, 7]]) {
    const t = await mount(SCREENS.WBS)
    const release = t.server.hold('PUT')
    const own = t.view('setMd')(t.row('n2'), { target: { value: '5' } })
    await settle()
    t.open('n2')
    t.draft().title = '이름만'
    if (touched !== undefined) t.draft().md = touched
    release()
    await own
    await settle()
    await t.save()
    assert.equal(t.server.db.get('n2').md, expected, '손댄 칸은 내 입력, 아니면 새 공수')
    assert.equal(t.server.db.get('n2').title, '이름만')
    assert.equal(t.opened(), null)
    t.store.stop()
  }
})

test('WBS: 하위 추가 뒤 부모를 펼치는 중에 연 부모 창은 충돌하지 않는다', async () => {
  const t = await mount(SCREENS.WBS)
  t.server.change('n1', { open: false })
  await t.store.reload()
  t.view('openAdd')(t.row('n1'))
  t.draft().title = '새 하위'
  const release = t.server.hold('PUT')
  const adding = t.view('addNode')()
  await settle()
  t.open('n1')
  t.draft().title = '부모 이름'
  release()
  await adding
  await settle()
  await t.save()
  assert.equal(t.view('conflict').value, null)
  assert.equal(t.server.db.get('n1').title, '부모 이름')
  assert.equal(t.server.db.get('n1').open, true)
  t.store.stop()
})

test('WBS: 입력이 잘못되면 내 내용으로 다시 저장해도 비교 화면이 남는다', async () => {
  const t = await mount(SCREENS.WBS)
  t.open()
  t.server.change('n1', { title: '남이 고친 제목' })
  t.draft().title = '내 제목'
  await t.save()
  t.draft().title = '  '
  await t.view('keepMine')()
  assert.ok(t.view('conflict').value)
  assert.equal(t.server.puts.length, 1)
  t.store.stop()
})
