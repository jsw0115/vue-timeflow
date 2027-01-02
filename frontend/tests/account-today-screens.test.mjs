// 경력·머니로그·업무 기록·커뮤니티·챌린지·위키가 새 날짜를 채울 때 계정의 오늘을 쓰는지 시각을 고정해 확인한다(IMP-068 (10)).
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { load, mount, startSsr, stopSsr } from './helpers/ssr.mjs'

// 기기 시간대가 계정(Asia/Seoul)과 달라야 기기 날짜와 계정 날짜가 갈린다
process.env.TZ = 'UTC'
// 한국 시각 2027-02-01 오전 8시. UTC로는 아직 1월 31일이다
const NOW = '2027-01-31T23:00:00Z'
const TODAY = '2027-02-01'
const RealDate = Date
let dayBoundary

before(async () => {
  await startSsr()
  ;({ dayBoundary } = await load('features/records/dayBoundary.mjs'))
  globalThis.Date = class extends RealDate { constructor(...args) { super(...(args.length ? args : [NOW])) } static now() { return RealDate.parse(NOW) } }
  Object.assign(dayBoundary.state, { timeZone: 'Asia/Seoul', startHour: 0 })
})
after(async () => { globalThis.Date = RealDate; await stopSsr() })

test('경력기술서 내보내기의 워터마크와 작성일은 계정의 오늘이다', async () => {
  const { vm } = await mount('views/work/CareerDocsView.vue', {}, '/work/career')
  const { workPrivacy } = await load('store/workPrivacy.js')
  workPrivacy.watermarkExports = true
  assert.ok(vm.watermark().endsWith(TODAY), vm.watermark())
  assert.ok(vm.buildDoc('career').sections[1].text.startsWith('작성일 ' + TODAY))
})

test('새 활동의 날짜는 계정의 오늘이다', async () => {
  const { vm } = await mount('views/career/CareerActivitiesView.vue', {}, '/career/activities')
  vm.open()
  assert.equal(vm.editor.draft.date, TODAY)
})

test('머니로그는 계정의 이번 달을 먼저 보인다', async () => {
  const { vm } = await mount('views/money/MoneyLogView.vue', {}, '/money')
  assert.equal(vm.month, '2027-02')
})

test('업무 기록의 빈 날짜 값은 계정의 오늘이다', async () => {
  const { vm } = await mount('components/WorkRecords.vue', { projects: [] }, '/work')
  assert.deepEqual([vm.draft.startDate, vm.draft.endDate], [TODAY, TODAY])
})

test('모집 마감은 계정의 오늘부터 고를 수 있다', async () => {
  const { vm } = await mount('components/CommunityCreateModal.vue', {}, '/communities')
  Object.assign(vm.draft, { title: '러닝 모임', deadline: '2027-01-31' })
  assert.equal(vm.error, '모집 마감은 오늘 이후로 선택해주세요.')
  vm.draft.deadline = TODAY
  assert.equal(vm.error, '')
})

test('챌린지의 오늘은 하루 시작 시각을 빼지 않은 계정 시간대의 달력 날짜다', async () => {
  dayBoundary.state.startHour = 12
  try {
    const { vm } = await mount('views/community/ChallengeView.vue', {}, '/communities/c1/challenges')
    assert.equal(vm.today, TODAY)
    vm.openCreate()
    assert.equal(vm.draft.startDate, TODAY)
  } finally { dayBoundary.state.startHour = 0 }
})

test('이 브라우저에 만든 위키 문서의 날짜는 계정의 오늘이다', async () => {
  const { newDoc } = await load('store/wiki.js')
  const doc = newDoc({ space: '개발', title: '배포 절차', body: '' })
  assert.deepEqual([doc.updatedAt, doc.history[0].at], [TODAY, TODAY])
})
