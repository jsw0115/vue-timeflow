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
      // 실제 서버처럼 없는 상위를 가리키면 404다
      if (body.parentId && !db.has(body.parentId)) throw fail(404)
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
  { id: 'd3', space: '온보딩', title: '온보딩 안내', body: '', parentId: null, pinned: false, version: 1, updatedAt: '2026-12-01T00:00:00Z' },
]

function wikiActions(wikiStore) {
  const source = ['updateDoc', 'togglePin'].map((name) => read('store/wiki.js').match(new RegExp(`export async function ${name}\\([\\s\\S]*?\\n\\}`))[0].replace('export ', '')).join('\n')
  return new Function('wikiStore', 'today', `${source}\nreturn { updateDoc, togglePin }`)(wikiStore, () => '2026-12-22')
}

const SCREENS = {
  WBS: {
    file: 'views/work/WbsView.vue', kind: wbsKind, rows: WBS_ROWS, id: 'n1', other: 'n2', title: '작업 이름', flag: 'open', flagged: false,
    labels: ['작업 이름', '담당', '공수(MD)', '진척(%)', '시작 날짜', '종료 날짜', '상세 내용 · 태그 · 멘션'],
    every: {
      mine: { title: '내 제목', owner: '박', md: 3, progress: 30, startDate: '2026-12-01', endDate: '2026-12-02', body: '내 본문' },
      theirs: { title: '남이 고친 제목', owner: '최', md: 4, progress: 40, startDate: '2026-12-03', endDate: '2026-12-04', body: '남의 본문' },
      rows: [['내 제목', '남이 고친 제목'], ['박', '최'], ['3', '4'], ['30', '40'], ['2026-12-01', '2026-12-03'], ['2026-12-02', '2026-12-04'], ['내 본문', '남의 본문']],
    },
    open: 'openEdit', save: 'addNode', close: 'closeTask', dialog: 'adding', toggle: 'toggleOpen',
    deps: (store) => ({ wbsNodes: store.list, wbsStore: store, syncPostCollection: () => {}, isFeatureOn: () => false, useCapabilityStatus: () => ({ state: { available: null } }) }),
  },
  위키: {
    file: 'views/work/WorkWikiView.vue', kind: wikiKind, rows: WIKI_ROWS, id: 'd1', other: 'd2', title: '제목', flag: 'pinned', flagged: true,
    labels: ['제목', '공간', '상위 문서', '본문'],
    every: {
      mine: { title: '내 제목', space: '온보딩', parentId: 'd3', body: '내 본문' },
      theirs: { title: '남이 고친 제목', space: '개발', parentId: 'd2', body: '남의 본문' },
      rows: [['내 제목', '남이 고친 제목'], ['온보딩', '개발'], ['온보딩 안내', '롤백'], ['내 본문', '남의 본문']],
    },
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
  const who = ref(owner)
  const local = ref(owner ? [] : screen.rows.map(({ version, ...row }) => ({ ...row })))
  const store = createFeatureStore({ local, request: server.request, owner: () => who.value, ...screen.kind })
  await settle()
  const focus = { captured: 0, returned: 0, title: 0 }
  const view = runScript(screen.file, {
    ref, computed, watch, nextTick, createSaveState, bodyLocale: ref('ko'), tr: (text) => text,
    listFocus: () => { focus.captured++; return () => { focus.returned++ } },
    tbConfirm: async () => true, deleteScopeText: () => '', ...screen.deps(store),
  })
  const row = (id = screen.id) => store.list.value.find((item) => item.id === id)
  return {
    server, store, view, focus, row, who, local,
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

  test(`${name}: 비교 줄은 창의 모든 칸에서 내 값과 최신 값을 따로 보인다`, async () => {
    const t = await mount(screen)
    t.view('titleInput').value = { focus: () => { t.focus.title++ } }
    t.open()
    t.server.change(screen.id, screen.every.theirs)
    Object.assign(t.draft(), screen.every.mine)
    await t.save()
    assert.deepEqual(t.view('compareRows').value, screen.labels.map((label, i) => ({ label, mine: screen.every.rows[i][0], latest: screen.every.rows[i][1] })))
    await t.view('keepMine')()
    await settle()
    const saved = t.server.db.get(screen.id)
    for (const [key, value] of Object.entries(screen.every.mine)) assert.equal(saved[key], value, key)
    assert.equal(t.focus.title, 1, '고른 버튼이 사라지므로 첫 칸에 포커스를 둔다')
    t.store.stop()
  })

  test(`${name}: 입력이 잘못되면 내 내용으로 다시 저장해도 비교 화면이 남는다`, async () => {
    const t = await mount(screen)
    t.open()
    t.server.change(screen.id, { title: theirs })
    t.draft().title = '내 제목'
    await t.save()
    t.draft().title = '  '
    await t.view('keepMine')()
    assert.ok(t.view('conflict').value)
    assert.equal(t.server.puts.length, 1)
    t.store.stop()
  })

  // 로그아웃되면 저장이 로컬 경로를 탄다. 서버 기록은 로컬 목록에 없으므로 저장한 것처럼 창을 닫으면 입력이 사라진다
  const loggedOut = {
    '저장 전에': async (t) => { t.who.value = null; await t.save() },
    '저장 중에': async (t) => {
      const release = t.server.hold('PUT')
      const sent = t.view(screen.save)()
      await settle()
      t.who.value = null
      release()
      await sent
    },
    '비교 화면에서': async (t) => {
      t.server.change(screen.other, { title: theirs })
      await t.save()
      t.who.value = null
      await t.view('keepMine')()
      await settle()
    },
  }
  for (const [when, run] of Object.entries(loggedOut)) {
    test(`${name}: ${when} 로그아웃되면 저장한 척하지 않고 입력을 남긴다`, async () => {
      const t = await mount(screen)
      t.open(screen.other)
      t.draft().title = '내 제목'
      await run(t)
      await t.save()
      assert.ok(t.opened(), '창은 열려 있다')
      assert.equal(t.draft().title, '내 제목')
      assert.match(t.view('formSaving').state.message, /계정이 바뀌어/)
      assert.deepEqual(t.local.value, [], '로컬 목록은 그대로다')
      assert.equal(t.focus.returned, 0)
      t.store.stop()
    })
  }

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
    assert.match(dialog, /v-if="formSaving\.state\.message && !conflict[^"]*"/, '같은 문구를 두 번 보이지 않는다')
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
    assert.equal(JSON.parse(t.view('pristine').value).md, 5, '작성 중 기준도 새 공수다')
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

test('저장소: 로컬 목록에 없는 기록의 수정·명령은 저장한 것처럼 돌려주지 않는다', async () => {
  const local = ref([{ id: 1, title: '남은 것' }])
  const store = createFeatureStore({ local, owner: () => null, ...wbsKind })
  const gone = { id: 'server-1', version: 3, title: '창의 사본' }
  await assert.rejects(store.update(gone, { title: '내 입력' }), { kind: 'stale' })
  await assert.rejects(store.command(gone, 'status', () => ({ done: true })), { kind: 'stale' })
  assert.deepEqual(local.value, [{ id: 1, title: '남은 것' }])
  assert.equal(gone.title, '창의 사본')
  store.stop()
})

/** 하위 문서 d2의 창을 연 뒤 다른 기기에서 상위 d1을 지운다. 서버는 d2를 최상위로 옮기고 version을 올린다. */
async function parentDeleted() {
  const t = await mount(SCREENS.위키)
  t.view('parentSelect').value = { focus: () => { t.focus.parent = (t.focus.parent ?? 0) + 1 } }
  t.open('d2')
  t.server.db.delete('d1')
  t.server.change('d2', { parentId: null })
  t.draft().title = '내 롤백'
  return t
}

test('위키: 상위 문서가 다른 곳에서 삭제되면 비교에 보이고, 다시 고르기 전에는 보내지 않는다', async () => {
  const t = await parentDeleted()
  await t.save()
  assert.deepEqual(t.view('compareRows').value[2], { label: '상위 문서', mine: '목록에 없는 문서', latest: '없음 (최상위)' })
  await t.view('keepMine')()
  await settle()
  assert.equal(t.server.puts.length, 1, '없는 상위 문서로는 보내지 않는다')
  assert.ok(t.view('conflict').value, '고를 것이 남아 있다')
  assert.equal(t.focus.parent, 1, '막히면 상위 문서 칸으로 간다')
  t.draft().parentId = null
  await t.view('keepMine')()
  await settle()
  assert.equal(t.server.db.get('d2').title, '내 롤백')
  assert.equal(t.opened(), null)
  t.store.stop()
})

test('위키: 목록을 다시 읽기 전에 눌러 404가 나도 상위 문서를 다시 고르게 한다', async () => {
  const t = await parentDeleted()
  const release = t.server.hold('LIST')
  const first = t.view('save')()
  await settle()
  const second = t.view('keepMine')()
  await settle()
  release()
  await Promise.all([first, second])
  await settle()
  assert.equal(t.view('parentMissing').value, true)
  assert.equal(t.view('canSave').value, false)
  t.draft().parentId = null
  await t.save()
  assert.equal(t.server.db.get('d2').title, '내 롤백')
  t.store.stop()
})

test('위키: 상위 문서가 없으면 알리고, 그때는 삭제 문구를 보이지 않는다', () => {
  const dialog = read(SCREENS.위키.file).match(/<TbModal[\s\S]*?<\/TbModal>/)[0]
  assert.match(dialog, /<select ref="parentSelect" v-model="draft\.parentId">/)
  assert.match(dialog, /<p v-if="parentMissing"[^>]*role="alert"/)
  assert.match(dialog, /v-if="formSaving\.state\.message && !conflict && !parentMissing"/)
  assert.match(dialog, /<p v-if="!draft\.title\.trim\(\)" class="form-note">/, '제목 안내는 제목이 빌 때만 보인다')
})
