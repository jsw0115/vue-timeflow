// 근무·휴가 기록과 플래너 템플릿 수정 창의 저장 충돌: 연 때의 version으로 보내고, 비교 화면에서 고르기 전에는 덮어쓰지 않는지 검사한다(IMP-043 (1)).
import test from 'node:test'
import assert from 'node:assert/strict'
import { computed, nextTick, ref, watch } from 'vue'
import { createFeatureStore } from '../src/features/records/featureStore.mjs'
import { TRIP_STATES, TRIP_STATE_TEXT, WORK_TYPES, isTrip, workRecordKind } from '../src/features/records/featureKinds.mjs'
import { createSaveState, saveFailureMessage } from '../src/features/records/saveState.mjs'
import { parseTemplateText } from '../src/features/content/publicContent.mjs'
import { EN } from '../src/features/i18n/dictionary.mjs'
import { workRecordError } from '../src/utils/postValidation.mjs'
import { fakeServer, read, runScript, settle } from './helpers/save-conflict.mjs'

const when = { startDate: '2026-12-01', endDate: '2026-12-02', startTime: '09:00', endTime: '18:00' }
const RECORD_ROWS = [
  { id: 'r1', type: '외근', title: '고객사 방문', owner: '나', status: '예정', ...when, location: '서울', partner: '김 과장', body: '', version: 1 },
  { id: 'r2', type: '연차', title: '연말 휴가', owner: '나', status: '예정', ...when, leaveDays: 2, version: 1 },
]
const TEMPLATE_ROWS = [
  { id: 't1', title: '재택 하루', color: 'mint', blocks: [{ time: '09:00', title: '집중' }], version: 1 },
  { id: 't2', title: '주말', color: 'blue', blocks: [{ time: '10:00', title: '독서' }], version: 1 },
]
const PROJECTS = [{ id: 'p1', title: '설계' }, { id: 'p2', title: '개발' }]

const SCREENS = {
  근무기록: {
    file: 'components/WorkRecords.vue', kind: workRecordKind, rows: RECORD_ROWS, id: 'r1',
    open: 'open', close: 'closeRecord', opened: (view) => view('show').value, message: (view) => view('saving').state.message,
    labels: ['유형', '상태', '제목', '담당자', '연결 작업', '시작 날짜', '시작 시간', '종료 날짜', '종료 시간', '방문 장소', '방문처 · 담당자', '교통 · 숙박', '예상 경비 (원)', '교통 예약', '비용 결재', '청구', '사유 · 상세 내용 · 태그 · 멘션'],
    deps: (store) => ({
      TRIP_STATES, TRIP_STATE_TEXT, isTrip,
      records: store.list, workRecordStore: store, WORK_TYPES, workRecordError, createSaveState,
      defineProps: () => ({ projects: PROJECTS }), modalUseId: () => 'form', formatWon: String, localDate: () => '2026-12-22', dayBoundary: { today: () => '2026-12-22' }, openPostComposer: () => {},
    }),
  },
  템플릿: {
    file: 'views/planner/PlannerTemplatesView.vue', rows: TEMPLATE_ROWS, id: 't1',
    kind: { path: '/api/planner/templates', kind: 'planner-template', fields: ['title', 'color', 'blocks'], demoFields: ['title'] },
    open: 'openEdit', close: 'closeEditor', opened: (view) => view('editing').value, message: (view) => view('editorFailure').value,
    labels: ['템플릿 이름', '색상', '타임블록'],
    deps: (store, who) => ({
      plannerTemplateStore: store, session: { get userId() { return who.value } }, parseTemplateText, saveFailureMessage,
      useRouter: () => ({}), onMounted: () => {}, apiRequest: async () => [], loadPublicContent: async () => [], publicTemplates: () => [], localDate: () => '2026-12-22',
    }),
  },
}
const theirs = '남이 고친 제목'

async function mount(screen, { owner = 'me' } = {}) {
  const server = fakeServer(screen.rows)
  const who = ref(owner)
  const local = ref(owner ? [] : screen.rows.map(({ version, ...row }) => ({ ...row })))
  const store = createFeatureStore({ local, request: server.request, owner: () => who.value, ...screen.kind })
  await settle()
  const focus = { captured: 0, returned: 0, title: 0 }
  const view = runScript(screen.file, {
    ref, computed, watch, nextTick, bodyLocale: ref('ko'),
    tr: (text, vars = {}) => String(text ?? '').replace(/\{(\w+)\}/g, (_, key) => vars[key]),
    listFocus: () => { focus.captured++; return () => { focus.returned++ } },
    tbConfirm: async () => true, deleteScopeText: () => '', ...screen.deps(store, who),
  })
  const row = (id = screen.id) => store.list.value.find((item) => item.id === id)
  return {
    server, store, view, focus, row, who, local,
    draft: () => view('draft').value,
    open: (id) => view(screen.open)(row(id)),
    save: async () => { await view('save')(); await settle() },
    opened: () => screen.opened(view),
    message: () => screen.message(view),
    rows: () => view('compareRows').value,
    title: (id = screen.id) => server.db.get(id)?.title,
  }
}
/** 다른 기기에서 먼저 고친 뒤 내 제목으로 한 번 저장한 상태. */
async function conflicted(screen) {
  const t = await mount(screen)
  t.view('titleInput').value = { focus: () => { t.focus.title++ } }
  t.open()
  t.server.change(screen.id, { title: theirs })
  t.draft().title = '내 제목'
  await t.save()
  return t
}

for (const [name, screen] of Object.entries(SCREENS)) {
  test(`${name}: 충돌 뒤 저장을 다시 눌러도 덮어쓰지 않는다`, async () => {
    const t = await mount(screen)
    t.open()
    t.server.change(screen.id, { title: theirs })
    t.draft().title = '내 제목'
    await t.save()
    await t.save()
    assert.equal(t.title(), theirs)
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
    assert.equal(t.server.puts[0]?.version, 1)
    assert.equal(t.title(), theirs)
    t.store.stop()
  })

  for (const reloaded of [false, true]) {
    test(`${name}: 다른 곳에서 삭제되면${reloaded ? ' 목록을 다시 읽은 뒤에도' : ''} 다시 눌러도 새로 만들지 않고, 삭제 문구와 입력이 남는다`, async () => {
      const t = await mount(screen)
      t.open()
      t.server.db.delete(screen.id)
      if (reloaded) await t.store.reload()
      t.draft().title = '내 제목'
      for (const turn of ['첫 저장', '두 번째 저장']) {
        await t.save()
        assert.equal(t.server.posts.length, 0, turn)
        assert.match(t.message(), /삭제되어/, turn)
      }
      assert.equal(t.draft().title, '내 제목')
      assert.ok(t.opened())
      t.view(screen.close)()
      assert.equal(t.focus.returned, 1, '연 버튼이 사라졌으므로 목록의 다음 항목으로 보낸다')
      t.store.stop()
    })
  }

  test(`${name}: 비교 줄은 창의 칸 전부이고, 내 내용으로 다시 저장은 최신 version을 기준으로 보낸다`, async () => {
    const t = await conflicted(screen)
    assert.deepEqual(t.rows().map((r) => r.label), screen.labels)
    assert.deepEqual(t.rows().filter((r) => r.mine !== r.latest), [{ label: screen.labels.find((l) => /제목|이름/.test(l)), mine: '내 제목', latest: theirs }], '안 고친 칸은 같게 보인다')
    assert.equal(t.server.puts.length, 1)
    await t.view('keepMine')()
    await settle()
    assert.equal(t.title(), '내 제목')
    assert.equal(t.server.puts.at(-1).version, 2)
    assert.ok(!t.opened())
    assert.equal(t.focus.title, 1, '고른 버튼이 사라지므로 제목 칸에 포커스를 둔다')
    t.store.stop()
  })

  test(`${name}: 서버 내용 쓰기는 입력과 작성 중 기준을 최신 값으로 바꾸고 보내지 않는다`, async () => {
    const t = await conflicted(screen)
    t.view('useLatest')()
    await nextTick()
    assert.equal(t.draft().title, theirs)
    assert.equal(JSON.stringify(t.draft()), t.view('pristine').value, '작성 중이 아니다')
    assert.equal(t.view('conflict').value, null)
    assert.equal(t.message(), '')
    assert.equal(t.focus.captured, 1, '닫은 뒤 돌아갈 자리는 처음 연 버튼이다')
    assert.equal(t.focus.title, 1)
    assert.equal(t.server.puts.length, 1)
    await t.save()
    assert.equal(t.server.puts.at(-1).version, 2)
    assert.ok(!t.opened())
    assert.equal(t.focus.returned, 1)
    t.store.stop()
  })

  test(`${name}: 내 내용으로 다시 저장하는 사이 또 바뀌면 새 최신 값으로 다시 비교한다`, async () => {
    const t = await conflicted(screen)
    t.server.change(screen.id, { title: '또 고친 제목' })
    await t.view('keepMine')()
    await settle()
    assert.equal(t.title(), '또 고친 제목')
    assert.equal(t.view('conflict').value.latest.title, '또 고친 제목')
    t.store.stop()
  })

  test(`${name}: 입력이 잘못되면 내 내용으로 다시 저장해도 비교 화면이 남는다`, async () => {
    const t = await conflicted(screen)
    t.draft().title = '  '
    await t.view('keepMine')()
    assert.ok(t.view('conflict').value)
    assert.equal(t.server.puts.length, 1)
    t.store.stop()
  })

  test(`${name}: 최신 값을 못 읽으면 비교 화면 없이 알리고, 다시 눌러도 덮어쓰지 않는다`, async () => {
    const t = await mount(screen)
    t.server.flags.itemFails = true
    t.open()
    t.server.change(screen.id, { title: theirs })
    t.draft().title = '내 제목'
    await t.save()
    assert.ok(t.message())
    await t.store.reload()
    await t.save()
    assert.equal(t.server.puts.length, 1, '거절된 version을 다시 보내지 않는다')
    assert.equal(t.title(), theirs)
    assert.equal(t.view('conflict').value, null)
    assert.match(t.message(), /최신 내용을 불러오지 못했으니/)
    assert.equal(t.draft().title, '내 제목')
    t.server.flags.itemFails = false
    await t.save()
    assert.equal(t.view('conflict').value.latest.title, theirs)
    assert.equal(t.server.puts.length, 1)
    assert.equal(t.draft().title, '내 제목')
    t.store.stop()
  })

  // 로그아웃되면 저장이 로컬·예시 경로를 탄다. 서버 기록은 거기 없으므로 저장한 것처럼 창을 닫으면 입력이 사라진다
  const loggedOut = {
    '저장 전에': async (t) => { t.who.value = null; await t.save() },
    '저장 중에': async (t) => {
      const release = t.server.hold('PUT')
      const sent = t.view('save')()
      await settle()
      t.who.value = null
      release()
      await sent
    },
    '비교 화면에서': async (t) => {
      t.server.change(screen.id, { title: theirs })
      await t.save()
      t.who.value = null
      await t.view('keepMine')()
      await settle()
    },
  }
  for (const [moment, run] of Object.entries(loggedOut)) {
    test(`${name}: ${moment} 로그아웃되면 저장한 척하지 않고 입력을 남긴다`, async () => {
      const t = await mount(screen)
      t.open()
      t.draft().title = '내 제목'
      await run(t)
      await t.save()
      assert.ok(t.opened(), '창은 열려 있다')
      assert.equal(t.draft().title, '내 제목')
      assert.match(t.message(), /계정이 바뀌어/)
      assert.deepEqual(t.local.value, [])
      t.store.stop()
    })
  }

  test(`${name}: 창에 비교 화면을 두고, 고르기 전에는 저장 버튼을 잠그고, 비교 이름은 영어 사전에 있다`, () => {
    const dialog = read(screen.file).match(/<TbModal[\s\S]*?<\/TbModal>/)[0]
    assert.match(dialog, /<ConflictCompare v-if="conflict" :rows="compareRows" :busy="(locked|saving)" @keep-mine="keepMine" @use-latest="useLatest" \/>/)
    assert.match(dialog, /variant="primary"[^>]* :disabled="[^"]*\|\| !!conflict"/)
    assert.match(dialog, /<input ref="titleInput"/)
    assert.match(dialog, /:locked="(locked|saving)"/, '저장하는 동안 친 글이 사라지지 않게 입력을 잠근다')
    assert.match(dialog, /<SaveStatus :state="(saving\.state|editorState)"/, 'SaveStatus는 충돌 상태에서 아무것도 보이지 않아 비교 화면과 겹치지 않는다')
    // runScript는 import를 빼고 이름을 넣어 주므로 빠진 import와 없는 선택자를 따로 본다
    const source = read(screen.file)
    assert.match(source, /^import ConflictCompare from '[./]*components\/ConflictCompare\.vue'|^import ConflictCompare from '\.\/ConflictCompare\.vue'/m)
    assert.match(source, /^import \{ listFocus \} from '[./]*composables\/useOverlayFocus\.js'/m)
    const template = source.slice(source.indexOf('<template>'))
    for (const name of source.match(/listFocus\(([^)]*)\)/)[1].match(/(?<=\.)[a-z-]+/g)) assert.match(template, new RegExp(`[" ]${name}["' :]`), name)
    // ConflictCompare는 이름을 변수로 번역해 사전 시험이 찾지 못한다
    assert.deepEqual(screen.labels.filter((label) => !(label in EN)), [])
  })
}

// 유형마다 창에 보이는 칸이 다르다. 전용 칸은 내 유형이나 최신 유형에 있을 때만 견주고, 그 유형에 없는 쪽은 저장되지 않으므로 비운다
const ONLY = {
  연차: { fields: { leaveDays: 3 }, rows: [['사용 연차 (휴무일 제외 직접 입력)', '3']] },
  반차: { fields: { half: '오후' }, rows: [['반차 구분', '오후'], ['사용 연차 (휴무일 제외 직접 입력)', '0.5']] }, // 반차는 늘 0.5일로 저장하고 목록에도 그렇게 보인다
  외근: { fields: { location: '부산', partner: '이 대리', transport: '시외버스', expense: 8000, booking: 'done', approval: 'todo', claim: 'todo' }, rows: [['방문 장소', '부산'], ['방문처 · 담당자', '이 대리'], ['교통 · 숙박', '시외버스'], ['예상 경비 (원)', '8000'], ['교통 예약', '완료'], ['비용 결재', '처리 전'], ['청구', '처리 전']] },
  출장: { fields: { location: '대전', partner: '박 부장', transport: 'KTX', expense: 12000, booking: 'todo', approval: 'done', claim: 'done' }, rows: [['방문 장소', '대전'], ['방문처 · 담당자', '박 부장'], ['교통 · 숙박', 'KTX'], ['예상 경비 (원)', '12000'], ['교통 예약', '처리 전'], ['비용 결재', '완료'], ['청구', '완료']] },
  휴무: { fields: {}, rows: [] },
  이직: { fields: { fromCompany: '가', toCompany: '나', role: '개발', handover: '문서' }, rows: [['이전 회사', '가'], ['이직 회사', '나'], ['직무 · 직급', '개발'], ['인수인계 · 준비 사항', '문서']] },
}
const COMMON = ['유형', '상태', '제목', '담당자', '연결 작업', '시작 날짜', '시작 시간', '종료 날짜', '종료 시간', '사유 · 상세 내용 · 태그 · 멘션']

test('근무기록: 유형이 서로 달라지면 두 유형의 전용 칸을 모두 견주고, 저장될 값만 보인다', async () => {
  // 반차는 시작·종료 날짜가 같아야 하므로 모두 하루짜리로 둔다
  const base = { id: 'r1', title: '기록', owner: '나', status: '예정', ...when, endDate: when.startDate }
  for (const mine of WORK_TYPES) for (const latest of WORK_TYPES) {
    const pair = `내 ${mine}·최신 ${latest}`
    const t = await mount({ ...SCREENS.근무기록, rows: [{ ...base, type: mine, ...ONLY[mine].fields, version: 1 }] })
    t.open()
    // 유형을 바꾸기 전에 적은 값은 입력에 남지만 저장하지 않는다
    for (const type of WORK_TYPES) for (const [key, value] of Object.entries(ONLY[type].fields)) if (!(key in ONLY[mine].fields)) t.draft()[key] = value
    t.server.db.set('r1', { ...base, type: latest, ...ONLY[latest].fields, version: 2 })
    await t.save()
    const at = (label) => t.rows().find((r) => r.label === label)
    const labels = [...new Set([...ONLY[mine].rows, ...ONLY[latest].rows].map(([label]) => label))]
    assert.deepEqual(t.rows().map((r) => r.label).sort(), [...COMMON, ...labels].sort(), pair)
    for (const label of labels) {
      const of = (type) => ONLY[type].rows.find(([l]) => l === label)?.[1] ?? ''
      assert.deepEqual([at(label).mine, at(label).latest], [of(mine), of(latest)], `${pair} ${label}`)
      assert.ok(label in EN, label)
    }
    await t.view('keepMine')()
    await settle()
    const { leaveDays, ...saved } = t.server.db.get('r1')
    // 사용 연차는 연차일 때만 보낸다. 반차의 0.5는 실제 서버(FeatureInput)가 채운다
    assert.equal(leaveDays, mine === '연차' ? 3 : undefined, `${pair} 사용 연차`)
    assert.equal(saved.type, mine, pair)
    for (const type of WORK_TYPES) for (const key of Object.keys(ONLY[type].fields)) if (key !== 'leaveDays') assert.equal(saved[key], ONLY[mine].fields[key], `${pair} ${key}`)
    t.store.stop()
  }
})

test('근무기록: 공통 칸은 모두 내 값과 최신 값을 따로 보인다', async () => {
  const t = await mount(SCREENS.근무기록)
  t.open()
  t.server.change('r1', { status: '승인', title: theirs, owner: '최', projectId: 'p2', startDate: '2026-12-05', startTime: '10:00', endDate: '2026-12-06', endTime: '19:00', location: '부산', partner: '이 대리', body: '남의 본문' })
  Object.assign(t.draft(), { status: '취소', title: ' 내 제목 ', owner: '박', projectId: 'gone', startDate: '2026-12-03', startTime: '08:00', endDate: '2026-12-04', endTime: '17:00', location: '대구', partner: '정 대리', body: '내 본문' })
  await t.save()
  assert.deepEqual(t.rows().map((r) => [r.mine, r.latest]), [
    ['외근', '외근'], ['취소', '승인'], ['내 제목', theirs], ['박', '최'], ['목록에 없는 작업', '개발'],
    ['2026-12-03', '2026-12-05'], ['08:00', '10:00'], ['2026-12-04', '2026-12-06'], ['17:00', '19:00'], ['대구', '부산'], ['정 대리', '이 대리'], ['', ''], ['0', '0'], ['해당 없음', '해당 없음'], ['해당 없음', '해당 없음'], ['해당 없음', '해당 없음'], ['내 본문', '남의 본문'],
  ])
  t.store.stop()
})

test("근무기록: '처리할 것만'은 예약·결재·청구 중 처리 전이 남은 외근·출장만 보인다", async () => {
  const trip = (id, type, states) => ({ id, type, title: id, owner: '나', status: '예정', ...when, location: '부산', ...states, version: 1 })
  const t = await mount({ ...SCREENS.근무기록, rows: [trip('a', '외근', { claim: 'todo' }), trip('b', '출장', { booking: 'done', approval: 'done' }), trip('c', '외근', {}), trip('d', '출장', { booking: 'todo' }), RECORD_ROWS[1]] })
  const shown = () => t.view('visible').value.map((record) => record.id).sort()
  assert.deepEqual(shown(), ['a', 'b', 'c', 'd', 'r2'])
  t.view('todoOnly').value = true
  assert.deepEqual(shown(), ['a', 'd'])
  t.view('filter').value = '외근'
  assert.deepEqual(shown(), ['a'])
  assert.equal(t.view('tripText')({ booking: 'todo', approval: 'done', claim: '' }), '교통 예약: 처리 전 · 비용 결재: 완료')
  assert.equal(t.view('tripText')({}), '')
  t.store.stop()
})

test('근무기록: 이름이 같은 다른 작업에 연결돼 있으면 다르다고 알린다', async () => {
  const same = [{ id: 'p1', title: '설계' }, { id: 'p2', title: '설계' }]
  const link = async (mine, latest) => {
    const t = await mount({ ...SCREENS.근무기록, deps: (store) => ({ ...SCREENS.근무기록.deps(store), defineProps: () => ({ projects: same }) }) })
    t.open()
    t.server.change('r1', { projectId: latest })
    t.draft().projectId = mine
    await t.save()
    const { mine: a, latest: b } = t.rows().find((r) => r.label === '연결 작업')
    t.store.stop()
    return [a, b]
  }
  assert.deepEqual(await link('p1', 'p2'), ['설계', '설계 (다른 작업)'])
  assert.deepEqual(await link('gone1', 'gone2'), ['목록에 없는 작업', '목록에 없는 작업 (다른 작업)'])
  assert.deepEqual(await link('p1', 'p1'), ['설계', '설계'])
  assert.deepEqual(await link('', null), ['연결 안 함', '연결 안 함'])
})

test('템플릿: 이름이나 타임블록이 비어 다시 저장할 수 없으면 고칠 칸으로 포커스를 옮긴다', async () => {
  const t = await conflicted(SCREENS.템플릿)
  let blocks = 0
  t.view('blocksInput').value = { focus: () => { blocks++ } }
  t.draft().title = ' '
  await t.view('keepMine')()
  assert.deepEqual([t.focus.title, blocks], [1, 0])
  Object.assign(t.draft(), { title: '내 제목', blockText: '' })
  await t.view('keepMine')()
  assert.deepEqual([t.focus.title, blocks], [1, 1])
  assert.match(read(SCREENS.템플릿.file), /<textarea ref="blocksInput" v-model="draft\.blockText"/)
  t.store.stop()
})

test('템플릿: 추가 창은 앞서 연 수정 창의 복귀 자리를 쓰지 않는다', async () => {
  const t = await mount(SCREENS.템플릿)
  t.open(); t.view('closeEditor')()
  assert.equal(t.focus.returned, 1)
  t.view('openAdd')(); t.view('closeEditor')()
  assert.equal(t.focus.returned, 1)
  t.store.stop()
})

test('근무기록: 로그아웃 상태의 수정은 이 브라우저 목록에 저장한다', async () => {
  const t = await mount(SCREENS.근무기록, { owner: null })
  t.open()
  t.draft().title = '로컬 제목'
  await t.save()
  assert.equal(t.row().title, '로컬 제목')
  assert.equal(t.local.value.length, 2)
  assert.ok(!t.opened())
  assert.equal(t.server.puts.length + t.server.posts.length, 0)
  t.store.stop()
})

test('템플릿: 색과 타임블록은 창에 보이는 이름과 줄로 견준다', async () => {
  const t = await mount(SCREENS.템플릿)
  t.open()
  t.server.change('t1', { color: 'amber', blocks: [{ time: '08:00', title: '산책' }, { time: '09:00', title: '집중' }] })
  t.draft().blockText = ' 9:00   집중 \n\n10:00 회의'
  await t.save()
  assert.deepEqual(t.rows(), [
    { label: '템플릿 이름', mine: '재택 하루', latest: '재택 하루' },
    { label: '색상', mine: '1번 색', latest: '4번 색' },
    { label: '타임블록', mine: '09:00 집중\n10:00 회의', latest: '08:00 산책\n09:00 집중' },
  ])
  // 비교에 쓰는 색 이름은 색 버튼의 이름과 같다
  assert.match(read(SCREENS.템플릿.file), /class="cat-swatch tpl-dot"[^>]*:aria-label="colorName\(c\)" :aria-pressed="draft\.color === c"/)
  t.store.stop()
})

test('템플릿: 새 템플릿 추가와 로그아웃 상태의 예시 추가·수정은 그대로다', async () => {
  const t = await mount(SCREENS.템플릿)
  t.view('openAdd')()
  t.draft().title = '새 템플릿'
  await t.save()
  assert.deepEqual(t.server.posts.map((row) => row.title), ['새 템플릿'])
  assert.equal(t.server.puts.length, 0)
  assert.ok(!t.opened())
  t.store.stop()

  const out = await mount(SCREENS.템플릿, { owner: null })
  const demo = out.view('demoTemplates').value, count = demo.length
  out.view('openEdit')(demo[0])
  out.draft().title = '고친 예시'
  await out.save()
  assert.equal(demo[0].title, '고친 예시')
  assert.ok(!out.opened())
  out.view('openAdd')()
  out.draft().title = '새 예시'
  await out.save()
  assert.equal(demo.length, count + 1)
  assert.equal(out.server.puts.length + out.server.posts.length, 0)
  out.store.stop()
})
