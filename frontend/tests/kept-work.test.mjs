// 업무 기록·WBS·업무 위키·플래너 템플릿에서 적던 내용을 만료 뒤 다시 채우는지 검사한다(DEC-339·341~343).
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { ref } from 'vue'
import { load } from './helpers/ssr.mjs'
import { expire, keys, login, open, reset, server, settle, start, stop } from './helpers/kept.mjs'
import { editorTests } from './helpers/kept-editors.mjs'

before(start)
after(stop)
const NODES = '/api/work/wbs/nodes', WIKI = '/api/work/wiki', RECORDS = '/api/work/records', TEMPLATES = '/api/planner/templates', WBS = 'views/work/WbsView.vue'
const node = (more) => ({ id: 'n1', parentId: null, title: '설계', body: '', md: 2, progress: 10, owner: '김', open: true, startDate: '', endDate: '', version: 3, ...more })
const doc = (more) => ({ id: 'd1', space: '개발', title: '배포 절차', body: '본문', parentId: null, pinned: false, version: 2, ...more })
const theirs = { title: '다른 기기' }

test('수정 창 채우기: 그사이 바뀐 기록은 적던 칸이 모두 같을 때만 이미 저장된 것으로 본다', async () => {
  const { refillEditor } = await load('features/records/useKeptDraft.mjs')
  for (const [note, result] of [['적던 글', true], ['저장된 글', 'saved']]) {
    const draft = ref({}), conflict = ref(null)
    let shut = false
    const latest = { id: 'a', version: 3, title: '이름', note: '저장된 글' }
    const filled = refillEditor({ data: { id: 'a', version: 2, title: '이름', note }, base: { id: 'a', version: 2 } }, { rows: [latest], open: (row) => { draft.value = { title: row.title, note: row.note } }, draft, conflict, close: () => { shut = true } })
    assert.deepEqual([filled, shut, conflict.value?.latest ?? null], [result, result === 'saved', result === 'saved' ? null : latest])
    if (!shut) assert.equal(draft.value.note, note)
  }
})

editorTests({
  label: '업무 기록', name: 'workrecord', file: 'components/WorkRecords.vue', url: '/work/wbs', list: RECORDS, theirs,
  lists: () => ({ [RECORDS]: [{ id: 'r1', type: '외근', title: '방문', owner: '나', status: '예정', startDate: '2027-02-01', endDate: '2027-02-01', startTime: '09:00', endTime: '18:00', version: 2 }] }),
  typed: { title: '고친 방문', body: '내용', type: '출장', owner: '팀', projectId: 'n1', status: '승인', startDate: '2027-02-02', endDate: '2027-02-03', startTime: '08:00', endTime: '17:00', half: '오후', leaveDays: 2, location: '부산', partner: '김 과장', transport: '기차', expense: 30000, booking: 'todo', approval: 'done', claim: 'todo', fromCompany: '가', toCompany: '나', role: '개발', handover: '문서' },
  edit: (vm) => vm.open(vm.records[0]), save: 'save', close: 'closeRecord', opened: (vm) => vm.show,
})

const wbs = {
  label: 'WBS', name: 'wbs', file: WBS, url: '/work/wbs', list: NODES, theirs,
  lists: () => ({ [NODES]: [node(), node({ id: 'n2', title: '개발' })], [RECORDS]: [] }),
  typed: { title: '화면 설계', body: '내용', md: 3, owner: '이', progress: 40, startDate: '2027-02-02', endDate: '2027-02-03' },
  hidden: ['parentId'], save: 'addNode', close: 'closeTask', opened: (vm) => Boolean(vm.adding),
}
editorTests({ ...wbs, edit: (vm) => vm.openEdit(vm.nodes[0]), create: { open: (vm) => vm.openAdd(vm.nodes[1]), keyed: true } })

test('WBS: 하위 작업을 적던 창은 같은 상위 작업 아래로 다시 열고, 그 작업이 없어졌으면 최상위로 연다', async () => {
  for (const removed of [false, true]) {
    await reset(); server.lists = wbs.lists(); await login()
    const { vm } = await open(WBS, '/work/wbs')
    vm.openAdd(vm.nodes[1])
    vm.draft.title = '하위'
    await expire()
    if (removed) server.lists[NODES].pop()
    await login()
    assert.deepEqual([vm.adding.id, vm.editingId, vm.draft.title], [removed ? null : 'n2', null, '하위'])
    await vm.addNode(); await settle()
    assert.deepEqual([server.writes('POST', NODES)[0].body.parentId, keys()], [removed ? null : 'n2', []])
  }
})

editorTests({
  label: '업무 위키', name: 'wiki', file: 'views/work/WorkWikiView.vue', url: '/work/wiki', list: WIKI, theirs,
  lists: () => ({ [WIKI]: [doc(), doc({ id: 'd2', title: '롤백' })] }),
  typed: { title: '배포 순서', body: '고친 본문', space: '온보딩', parentId: 'd2' },
  edit: (vm) => vm.openEdit(vm.wiki.docs.find((one) => one.id === 'd1')), save: 'save', close: 'closeDoc', opened: (vm) => Boolean(vm.editing),
})

editorTests({
  label: '플래너 템플릿', name: 'plannertemplate', file: 'views/planner/PlannerTemplatesView.vue', url: '/planner/templates', list: TEMPLATES, theirs,
  lists: () => ({ [TEMPLATES]: [{ id: 't1', title: '재택', color: 'mint', blocks: [{ time: '09:00', title: '집중' }], version: 4 }] }),
  typed: { title: '재택 하루', color: 'blue', blockText: '08:00 산책\n09:00 집중' },
  edit: (vm) => vm.openEdit(vm.templates[0]), save: 'save', close: 'closeEditor', opened: (vm) => Boolean(vm.editing),
  create: { open: (vm) => vm.openAdd(), keyed: false },
})
