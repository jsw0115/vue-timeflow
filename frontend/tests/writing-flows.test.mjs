import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import vue from '@vitejs/plugin-vue'
import { createSSRApp, nextTick } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { createRouter, createMemoryHistory } from 'vue-router'
import { localDate, rangeError, routineError, integerBetween, workRecordError } from '../src/utils/postValidation.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const cache = new Map()
const originalStorage = globalThis.localStorage
globalThis.localStorage = { getItem: k => cache.get(k) ?? null, setItem: (k,v) => cache.set(k,String(v)), removeItem: k => cache.delete(k) }
let server
before(async () => {
  server = await createServer({ root, configFile: false, plugins: [vue()], server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' })
})
after(async () => { await server?.close(); if (originalStorage === undefined) delete globalThis.localStorage; else globalThis.localStorage = originalStorage })
const load = path => server.ssrLoadModule('/src/' + path)
async function render(path, props = {}, url = '/') {
  const component = (await load(path)).default
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:pathMatch(.*)*', component: { render: () => null } }] })
  await router.push(url)
  await router.isReady()
  const app = createSSRApp(component, props).use(router)
  const ctx = {}
  return (await renderToString(app, ctx)) + (ctx.teleports?.body ?? '')
}

test('일정: 당일·자정 넘김 허용, 누락·역전·동일 시각·잘못된 날짜 거부', () => {
  assert.equal(rangeError('2026-09-25','09:00','2026-09-25','10:00'), '')
  assert.equal(rangeError('2026-09-25','23:00','2026-09-26','01:00'), '')
  for (const args of [
    ['', '09:00','2026-09-25','10:00'],
    ['2026-09-25','10:00','2026-09-25','09:00'],
    ['2026-09-25','09:00','2026-09-25','09:00'],
    ['2026-02-29','09:00','2026-03-02','10:00'],
    ['2026-09-25','25:00','2026-09-26','10:00'],
  ]) assert.notEqual(rangeError(...args), '')
  assert.equal(localDate(new Date(2026, 8, 25, 0, 1)), '2026-09-25')
})
test('루틴: 요일·시작 시간·진행 시간·목표·알림 경계 검증', () => {
  const valid = { title:'산책', days:[1,3], time:'08:00', duration:30, goalCount:1, goalUnit:'회', notify:true, reminderMinutes:10 }
  assert.equal(routineError(valid), '')
  for (const invalid of [{days:[]},{days:[7]},{time:'24:90'},{duration:0},{duration:1441},{duration:1.5},{goalCount:0},{goalUnit:''},{reminderMinutes:-1}]) assert.notEqual(routineError({...valid,...invalid}), '')
  assert.equal(integerBetween('', 0, 10), false)
})
test('로컬 컬렉션: 수정·삭제 후 재로딩, 손상 JSON 복구, 저장 실패 경고', async () => {
  const { localCollection, storageWarning } = await load('store/localCollection.js')
  const list = localCollection('test', [{id:1,title:'원본'}])
  list.value.push({id:2,title:'추가'})
  list.value[0].title = '수정'
  assert.equal(localCollection('test').value[0].title, '수정')
  list.value = list.value.filter(x=>x.id!==1)
  assert.deepEqual(localCollection('test').value.map(x=>x.id),[2])
  cache.set('timeflow.demo.v1.broken','{invalid')
  assert.equal(localCollection('broken',[{id:1}]).value.length,1)
  const save = globalThis.localStorage.setItem
  globalThis.localStorage.setItem = () => { throw new Error('quota') }
  list.value.push({id:3})
  assert.match(storageWarning.value,/저장에 실패/)
  globalThis.localStorage.setItem = save
})
test('통합 글: 종류 선택, 목록 공유, 수정 인덱스 중복 방지, 삭제 동기화', async () => {
  const state = await load('store/appState.js')
  const writing = await load('store/writing.js')
  const tags = await load('store/tagging.js')
  await load('store/postIndex.js')
  state.openPostComposer('메모','초안')
  assert.equal(state.composer.value,true)
  assert.equal(state.composerKind.value,'메모')
  assert.equal(state.composerSeed.value,'초안')
  const collections = [state.tasks,state.events,state.routines,writing.memos,writing.diaries]
  for (const [i,list] of collections.entries()) {
    list.value.push({id:900+i,title:'테스트 글',body:'#검증전용태그',date:localDate()})
  }
  await nextTick()
  assert.equal(tags.postsByTag('검증전용태그').length,5)
  state.tasks.value.find(x=>x.id===900).body = '#수정검증태그'
  await nextTick()
  assert.equal(tags.postsByTag('검증전용태그').length,4)
  assert.equal(tags.postsByTag('수정검증태그').length,1)
  for(const [i,list] of collections.entries()) list.value = list.value.filter(x=>x.id!==900+i)
  await nextTick()
  assert.equal(tags.postsByTag('검증전용태그').length,0)
  assert.equal(tags.postsByTag('수정검증태그').length,0)
})
test('태그·멘션: 중복 제거, 주소록·차단 규칙, HTML 비실행 렌더링', async () => {
  const tags = await load('store/tagging.js')
  const { contacts, blockedIds } = await load('store/contacts.js')
  assert.deepEqual(tags.parseTags('#업무 #업무 #회고'),['업무','회고'])
  const contact = contacts.value.find(c=>!blockedIds.value.includes(c.id))
  assert.ok(tags.parseMentions('@'+contact.name).includes(contact.name))
  assert.deepEqual(tags.parseMentions('@존재하지않는사람'),[])
  const blocked = contacts.value.find(c=>blockedIds.value.includes(c.id))
  if (blocked) assert.deepEqual(tags.parseMentions('@'+blocked.name),[])
  const markup = '<img src=x onerror=alert(1)> #업무'
  const html = await render('components/RichText.vue',{text:markup})
  assert.ok(!html.includes('<img'))
  assert.ok(html.includes('&lt;img'))
  const input = await render('components/TagMentionInput.vue',{modelValue:markup})
  assert.ok(!input.includes('<img'))
})
test('변경 화면 서버 렌더: 빈 값·계산·템플릿 런타임 오류 없음', async () => {
  const views = [
    'views/home/HomeView.vue','views/events/EventListView.vue','views/tasks/TaskListView.vue',
    'views/routines/RoutineListView.vue','views/diary/DiaryListView.vue','views/diary/DiaryEntryView.vue',
    'views/memo/MemoInboxView.vue','views/work/WbsView.vue','views/community/CommunityFeedView.vue',
    'views/community/CommunityHomeView.vue','views/community/ChallengeView.vue',
    'components/CommunityCreateModal.vue','components/PostComposer.vue',
  ]
  for(const path of views) {
    const html = await render(path)
    assert.ok(html.length > 50, path)
    assert.ok(!html.includes('NaN'), path)
  }
  const fields = await render('components/EventDateFields.vue',{draft:{startDate:localDate(),endDate:localDate(),startTime:'09:00',endTime:'10:00'}})
  assert.equal((fields.match(/type="date"/g)??[]).length,2)
  assert.equal((fields.match(/type="time"/g)??[]).length,2)
})
test('빈 홈: 할 일·루틴·일정이 없어도 NaN 없이 0 표시', async () => {
  const {tasks,routines,events} = await load('store/appState.js')
  const backup=[tasks.value,routines.value,events.value]
  tasks.value=[]; routines.value=[]; events.value=[]
  const html=await render('views/home/HomeView.vue')
  assert.ok(!html.includes('NaN'))
  assert.ok(html.includes('오늘 일정'))
  ;[tasks.value,routines.value,events.value]=backup
})

test('WBS 업무 기록: 연차·반차·외근·출장·이직 유형별 상세 검증', () => {
  const valid = {type:'연차',title:'휴가',owner:'김지수',startDate:'2026-09-25',endDate:'2026-09-25',startTime:'09:00',endTime:'18:00',leaveDays:1,location:'',expense:0,toCompany:'',role:''}
  assert.equal(workRecordError(valid),'')
  assert.notEqual(workRecordError({...valid,leaveDays:0.3}),'')
  assert.equal(workRecordError({...valid,type:'반차',startTime:'09:00',endTime:'13:00'}),'')
  assert.notEqual(workRecordError({...valid,type:'반차',endDate:'2026-09-26'}),'')
  assert.notEqual(workRecordError({...valid,type:'외근'}),'')
  assert.equal(workRecordError({...valid,type:'외근',location:'고객사'}),'')
  assert.equal(workRecordError({...valid,type:'외근',location:'고객사',expense:undefined}),'','경비 칸이 없던 옛 외근도 저장된다')
  assert.notEqual(workRecordError({...valid,type:'외근',location:'고객사',expense:-1}),'')
  assert.equal(workRecordError({...valid,type:'휴무'}),'')
  assert.notEqual(workRecordError({...valid,type:'출장',location:'부산',expense:-1}),'')
  assert.equal(workRecordError({...valid,type:'출장',location:'부산',expense:200000}),'')
  assert.notEqual(workRecordError({...valid,type:'이직'}),'')
  assert.equal(workRecordError({...valid,type:'이직',toCompany:'테스트회사',role:'개발자'}),'')
})

test('통합 작성: 종류별 검증·저장과 다른 종류 초안의 독립성', async () => {
  const { postKinds, makePostDraft, postDraftError, savePostDraft } = await load('store/postComposer.js')
  const state = await load('store/appState.js'), writing = await load('store/writing.js')
  const { moneyEntries } = await load('store/money.js'), { workRecords } = await load('store/workRecords.js')
  const { ddays } = await load('store/ddays.js')
  const { plannerReviews } = await load('store/plannerReviews.js'), { wiki } = await load('store/wiki.js')
  const collections = [state.events, state.tasks, state.routines, writing.diaries, writing.memos, moneyEntries, workRecords, ddays, plannerReviews]
  const backup = collections.map(list => [...list.value]), wikiBackup = [...wiki.docs]
  const counts = () => [...collections.map(list => list.value.length), wiki.docs.length]
  try {
    for (const kind of postKinds) {
      const invalid = makePostDraft(kind), before = counts()
      assert.notEqual(postDraftError(kind, invalid), '', kind)
      assert.equal(await savePostDraft(kind, invalid), false, kind)
      assert.deepEqual(counts(), before, kind + ' invalid draft must not save')
      const valid = { ...makePostDraft(kind), title: '통합 작성 검증', body: '내용 #통합검증', amount: 12000 }
      assert.equal(postDraftError(kind, valid), '', kind)
      assert.equal(await savePostDraft(kind, valid), true, kind)
    }
    assert.equal(moneyEntries.value[0].amount, -12000)
    assert.deepEqual(state.routines.value[0].goal, { count: 1, unit: '회' })
    assert.equal(workRecords.value[0].type, '연차')
    assert.equal(await savePostDraft('잘못된 종류', makePostDraft('일정')), false)
    assert.notEqual(postDraftError('머니로그', { ...makePostDraft('머니로그'), title: '금액', amount: NaN }), '')
    assert.notEqual(postDraftError('D-Day', { ...makePostDraft('D-Day'), title: '날짜', date: '2026-02-30' }), '')
    const first = makePostDraft('루틴'), second = makePostDraft('루틴')
    first.days.pop(); first.attendeeIds.push(42)
    assert.equal(second.days.length, 7)
    assert.deepEqual(second.attendeeIds, [])
  } finally { collections.forEach((list, i) => list.value = backup[i]); wiki.docs = wikiBackup }
})

test('통합 작성 일정: 색은 분류색 6종에서 고르고, 초안에 남은 예전 색은 누르기 전까지 그대로 저장한다', async () => {
  const state = await load('store/appState.js'), { makePostDraft, savePostDraft } = await load('store/postComposer.js'), backup = [...state.events.value]
  assert.equal(makePostDraft('일정').color, 'var(--c-cat-slate)')
  const swatches = (html) => [...html.matchAll(/<button[^>]*class="composer-swatch"[^>]*>/g)].map(([tag]) => ['aria-label', 'title', 'aria-pressed', 'data-cat'].map((name) => tag.match(new RegExp(` ${name}="([^"]*)"`))?.[1]))
  state.openPostComposer('일정')
  let html = await render('components/PostComposer.vue')
  assert.doesNotMatch(html, /type="color"/)
  assert.deepEqual(swatches(html), [['파랑', 'slate'], ['초록', 'sage'], ['노랑', 'ochre'], ['핑크', 'rose'], ['보라', 'violet'], ['청록', 'teal']].map(([name, cat], i) => [name, name, String(i === 0), cat]))
  assert.doesNotMatch(html, /지금 색을 그대로/)
  state.openPostComposer('일정', '', { color: '#2f5d46' })
  html = await render('components/PostComposer.vue')
  assert.ok(swatches(html).every((swatch) => swatch[2] === 'false'))
  assert.match(html, /지금 색을 그대로 저장해요/)
  try {
    await savePostDraft('일정', { ...makePostDraft('일정'), title: '예전 색', color: '#2f5d46' })
    assert.equal(state.events.value.find((event) => event.title === '예전 색').color, '#2f5d46')
  } finally { state.events.value = backup }
})

test('시연 일정의 색은 분류색이다(IMP-064 (5))', async () => {
  const { EVENT_SEEDS } = await load('store/appState.js')
  assert.deepEqual(EVENT_SEEDS.map((event) => [event.category, event.color]), [['업무', 'var(--c-cat-slate)'], ['건강', 'var(--c-cat-sage)']])
})

test('통합 작성 업무 기록: 외근·출장만 경비와 예약·결재·청구를 저장하고, 종류를 바꾸면 남은 값도 버린다', async () => {
  const { makePostDraft, postDraftError, savePostDraft } = await load('store/postComposer.js'), { workRecords } = await load('store/workRecords.js')
  const { WORK_TYPES } = await load('features/records/featureKinds.mjs'), backup = [...workRecords.value]
  const trip = { transport: 'KTX', expense: 12000, booking: 'todo', approval: 'done', claim: 'todo' }
  const saved = async (draft) => { assert.equal(postDraftError('업무 기록', draft), ''); assert.equal(await savePostDraft('업무 기록', draft), true); return workRecords.value[0] }
  try {
    for (const type of WORK_TYPES) {
      const row = await saved({ ...makePostDraft('업무 기록'), title: '기록', type, location: '부산', toCompany: '새 회사', role: '개발', ...trip })
      for (const [key, value] of Object.entries(trip)) assert.equal(row[key], ['외근', '출장'].includes(type) ? value : undefined, `${type} ${key}`)
    }
    const { transport, expense, booking, approval, claim, ...old } = makePostDraft('업무 기록')
    const row = await saved({ ...old, title: '옛 초안', type: '외근', location: '부산' })
    assert.deepEqual([row.transport, row.expense, row.booking, row.approval, row.claim], ['', 0, '', '', ''])
  } finally { workRecords.value = backup }
})

test('통합 작성 업무 기록: 외근에도 경비와 예약·결재·청구 칸이 나오고 휴무를 고를 수 있다', async () => {
  const state = await load('store/appState.js')
  const show = async (type) => { state.openPostComposer('업무 기록', '', { type, title: '' }); return render('components/PostComposer.vue') }
  for (const type of ['외근', '출장']) {
    const html = await show(type)
    for (const label of ['교통 · 숙박', '예상 경비 (원)', '교통 예약', '비용 결재', '청구']) assert.ok(html.includes(label), `${type} ${label}`)
    for (const text of ['해당 없음', '처리 전', '휴무']) assert.ok(html.includes(text), text)
  }
  const html = await show('연차')
  for (const label of ['예상 경비 (원)', '교통 예약', '비용 결재', '청구']) assert.ok(!html.includes(label), label)
})

test('플래너: 기본 보기 저장, 유효하지 않은 값 거부, 기본 경로 반환', async () => {
  const { defaultPlannerView, plannerLanding, setDefaultPlannerView } = await load('store/plannerPreferences.js')
  const before = defaultPlannerView.value
  try {
    setDefaultPlannerView('weekly')
    assert.equal(plannerLanding(), '/planner/weekly')
    assert.equal(cache.get('timebar.planner.default-view'), 'weekly')
    setDefaultPlannerView('unknown')
    assert.equal(defaultPlannerView.value, 'weekly')
    setDefaultPlannerView('daily')
    assert.equal(plannerLanding(), '/planner/daily')
  } finally { setDefaultPlannerView(before) }
})

test('통합 작성 모달: 확장 가능한 종류 선택, 입력 스크롤 구역, 외부 폼 제출·취소 버튼 렌더링', async () => {
  const state = await load('store/appState.js')
  state.openPostComposer('루틴')
  const html = await render('components/PostComposer.vue')
  assert.match(html, /tb-modal-body/)
  assert.match(html, /tb-modal-footer/)
  const { postKinds } = await load('store/postComposer.js')
  const selector = html.slice(html.indexOf('composer-kind-select'), html.indexOf('</select>'))
  assert.equal((selector.match(/<option/g) || []).length, postKinds.length)
  assert.doesNotMatch(html, /role="tab"/)
  assert.ok(html.indexOf('composer-kind-select') < html.indexOf('<form'), '종류 선택은 폼 위에 있다')
  assert.ok(html.indexOf('</form>') < html.indexOf('tb-modal-footer'))
  assert.match(html.slice(html.indexOf('tb-modal-footer')), /<button(?=[^>]*type="submit")(?=[^>]*form="[^"]+")[^>]*>/)
  assert.match(html.slice(html.indexOf('tb-modal-footer')), /취소/)
})

test('메신저: 대화 목록과 말풍선·참여자·전송 입력창을 같은 컴포넌트에서 렌더링', async () => {
  const { chat, selectRoom } = await load('features/chat/model/chatStore.js')
  const selected = chat.selectedId
  try {
    await selectRoom('preview-group')
    const html = await render('features/chat/views/ChatWorkspace.vue', { embedded: true, active: true })
    assert.match(html, /chat-messenger/)
    assert.match(html, /chat-message-avatar/)
    assert.match(html, /aria-label="대화 목록으로"/)
    assert.match(html, /aria-label="메시지 보내기"/)
    assert.match(html, /aria-label="메시지 검색"/)
    assert.doesNotMatch(html, /<nav[^>]*class="chat-nav"/)
  } finally { chat.selectedId = selected }
})

test('일정 회차 편집: 캘린더에서 고른 회차는 "이 회차만" 범위로 열리고, 목록에서 열면 회차 예외를 되돌릴 수 있다(UT-256)', async () => {
  const { events } = await load('store/appState.js')
  const backup = events.value
  try {
    events.value = [{ id: 41, title: '주간 회의', startDate: '2026-11-23', endDate: '2026-11-23', startTime: '10:00', endTime: '11:00', time: '10:00', date: '2026-11-23 10:00', category: '업무', tag: '업무', state: '예정', color: '#2f5d46', body: '', attendeeIds: [],
      recurrence: { frequency: 'weekly', interval: 1, weekdays: [1, 3], endMode: 'never', until: '', count: 10, exceptions: [{ date: '2026-11-30', action: 'skip' }, { date: '2026-12-02', action: 'override', title: '특별 회의' }] } }]
    const one = await render('views/events/EventListView.vue', {}, '/events?id=41&occurrence=2026-11-25')
    assert.match(one, /aria-pressed="true"[^>]*>이 회차만</)
    assert.match(one, /aria-pressed="false"[^>]*>이 회차부터</)
    assert.match(one, /aria-pressed="false"[^>]*>전체 반복</)
    assert.match(one, /이 회차 건너뛰기/)
    assert.match(one, /2026-11-25/)
    const whole = await render('views/events/EventListView.vue', {}, '/events?id=41')
    assert.doesNotMatch(whole, />이 회차만</, '목록에서 열면 회차를 고르지 않았으므로 전체 반복 수정이다')
    assert.match(whole, /aria-label="2026-11-30 건너뛴 회차 되돌리기"/)
    assert.match(whole, /aria-label="2026-12-02 회차 변경 되돌리기"/)
  } finally { events.value = backup }
})

test('루틴 쉬는 날: 오늘을 쉬면 오늘 목록·홈에서 빠지고, 예전 루틴도 요일로 규칙을 만들어 쉰다(UF-134)', async () => {
  const { routines, isRoutineToday, isRestToday, routineRule, routinePlannedDates } = await load('store/appState.js')
  const { addSkipDates } = await import('../src/utils/recurrence.mjs')
  const today = localDate(), backup = routines.value
  try {
    const legacy = { id: 91, title: '쉬는 루틴', time: '07:00', days: [0, 1, 2, 3, 4, 5, 6], goal: { count: 1, unit: '회' }, done: false, streak: 3, best: 3, history: [], paused: false }
    const ruled = { id: 92, title: '하는 루틴', time: '08:00', startDate: '2026-01-01', recurrence: routineRule(legacy), days: [0, 1, 2, 3, 4, 5, 6], goal: { count: 1, unit: '회' }, done: false, streak: 0, best: 0, history: [], paused: false }
    assert.equal(routineRule(legacy).frequency, 'weekly')
    legacy.recurrence = addSkipDates(routineRule(legacy), [today])
    assert.equal(isRestToday(legacy), true)
    assert.equal(isRoutineToday(legacy), false)
    assert.equal(isRoutineToday(ruled), true)
    assert.equal(isRoutineToday({ ...ruled, recurrence: addSkipDates(ruled.recurrence, [today]) }), false)
    assert.deepEqual(routinePlannedDates({ days: [1, 2, 3, 4, 5] }, '2026-11-16', '2026-11-22'), ['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20'])
    assert.deepEqual(routinePlannedDates({ startDate: '2026-11-01', recurrence: addSkipDates(routineRule({ days: [1] }), ['2026-11-16']) }, '2026-11-16', '2026-11-22'), ['2026-11-16'], '이미 쉬는 날이어도 예정 회차로 본다')
    routines.value = [legacy, ruled]
    const home = await render('views/home/HomeView.vue')
    assert.match(home, /하는 루틴/)
    assert.doesNotMatch(home, /쉬는 루틴/)
    const list = await render('views/routines/RoutineListView.vue')
    assert.match(list, /aria-label="하는 루틴 쉬는 날 정하기"/)
    assert.match(list, />중지</)
    assert.doesNotMatch(list, />쉬기</)
  } finally { routines.value = backup }
})
