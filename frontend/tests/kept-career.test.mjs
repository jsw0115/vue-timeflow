// 이력서·자기소개서·경력 프로젝트·포트폴리오·버전·활동·지원에서 적던 내용을 만료 뒤 다시 채우는지 검사한다(DEC-339·341~343).
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { KEPT_FIELDS } from '../src/features/auth/keptDrafts.mjs'
import { asking, clean, confirm, entries, expire, keys, login, open, openKept, refresh, reset, server, settle, start, stop } from './helpers/kept.mjs'
import { editorTests } from './helpers/kept-editors.mjs'
import { load } from './helpers/ssr.mjs'

before(async () => {
  await start(); await load('views/work/CareerDocsView.vue')
  // 경력 화면은 창으로 돌아올 때 목록을 다시 읽으려고 document를 듣는다
  globalThis.document = { visibilityState: 'hidden', body: {}, activeElement: null, addEventListener() {}, removeEventListener() {}, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null }
})
after(async () => { await stop(); delete globalThis.document })
const DOCS = 'views/work/CareerDocsView.vue', RESUME = '/api/work/resume', COVER = '/api/work/cover-letter'
const PROJECTS = '/api/work/career/projects', ITEMS = '/api/work/portfolio', BUNDLES = '/api/work/portfolio-bundles'
const ACTIVITIES = '/api/career/activities', APPLICATIONS = '/api/career/applications', VERSIONS = '/api/career/document-versions'
const plain = (value) => JSON.parse(JSON.stringify(value))
const project = (more) => ({ id: 'p1', title: '개편', period: '', role: '개발', company: '가', stack: 'Vue', achievements: ['하나'], employmentType: 'full-time', department: '', startDate: '2026-01-01', endDate: '', employmentStatus: 'current', duties: '', version: 3, ...more })
const item = (more) => ({ id: 'i1', title: '사례', kind: '문서', body: '', problem: '', role: '', stack: '', process: '', outcome: '', contribution: '', links: [], activityIds: [], experienceId: '', version: 2, ...more })
const activity = (more) => ({ id: 'a1', title: '발표', activityType: 'work', date: '2026-12-01', endDate: '', experienceId: '', role: '', skillTags: ['Vue'], achievements: [], links: [], body: '', version: 4, ...more })
const lists = () => ({ [PROJECTS]: [project(), project({ id: 'p2', title: '다른 일' })], [ITEMS]: [item(), item({ id: 'i2', title: '회고' })], [BUNDLES]: [], [ACTIVITIES]: [activity()], [APPLICATIONS]: [], [VERSIONS]: [] })
/** 계정에 하나뿐인 문서를 version으로 지키는 서버. */
function serve(path, row) {
  const doc = { ...row }
  server.on['GET ' + path] = () => plain(doc)
  server.on['PUT ' + path] = (body) => (body.version === doc.version ? plain(Object.assign(doc, body, { version: doc.version + 1 })) : { status: 409 })
  return doc
}
const resumeRow = () => ({ name: '김지수', headline: '소개', years: 3, skills: 'Vue', education: '대학교', template: 'experienced', hiddenSections: [], careerIds: ['p1'], activityIds: [], portfolioIds: [], certificates: [], languages: [], awards: [], email: 'mine@example.test', phone: '010-0000-0000', links: ['https://example.test/a'], version: 5 })
const coverRow = () => ({ title: '기본', motivation: '동기', competency: '', problemSolving: '', collaboration: '', growth: '', version: 2 })
async function prepare() {
  await reset(); server.lists = lists()
  const docs = { resume: serve(RESUME, resumeRow()), cover: serve(COVER, coverRow()) }
  await login()
  return docs
}
const show = async (tab) => { const screen = await open(DOCS, '/work/career?tab=' + tab); await settle(); return screen }

const typedResume = { name: '김지수수', headline: '고친 소개', years: 4, skills: 'Vue · Java', education: '대학원', template: 'entry', hiddenSections: ['skills'], careerIds: ['p2'], activityIds: ['a1'], portfolioIds: ['i1'], certificates: [{ name: '기사', issuer: '공단', date: '2020-01' }], languages: [{ test: '시험', score: '900', date: '' }], awards: [{ name: '상', issuer: '회사', date: '' }], links: ['https://example.test/b'] }
const typedCover = { title: '고친 제목', motivation: '고친 동기', competency: '역량', problemSolving: '해결', collaboration: '협업', growth: '성장' }
const FORMS = [
  { tab: 'resume', name: 'resume', draft: 'resumeDraft', kept: 'resumeKept', conflict: 'resumeConflict', save: 'saveResume', latest: 'useLatestResume', mine: 'keepMyResume', path: RESUME, typed: typedResume, left: ['email', 'phone'], version: 5 },
  { tab: 'cover', name: 'coverletter', draft: 'coverDraft', kept: 'coverKept', conflict: 'coverConflict', save: 'saveCover', latest: 'useLatestCover', mine: 'keepMyCover', path: COVER, typed: typedCover, left: [], version: 2 },
]
for (const form of FORMS) {
  // 링크 칸은 자식 컴포넌트가 글과 배열을 함께 바꾼다
  const type = (vm) => { Object.assign(vm[form.draft], plain(form.typed)); if (form.tab === 'resume') vm.resumeLinksText = form.typed.links.join('\n') }
  const shown = (vm) => plain(Object.fromEntries(Object.keys(form.typed).map((key) => [key, vm[form.draft][key]])))
  test(`${form.name}: 모든 칸을 다시 채우고 옛 version으로 저장하며, 그사이 바뀌었으면 비교한다`, async () => {
    for (const changed of ['', 'latest', 'mine']) {
      const docs = await prepare()
      let screen = await show(form.tab)
      assert.deepEqual(Object.keys(screen.vm[form.draft]).filter((key) => !form.left.includes(key)).sort(), Object.keys(form.typed).sort())
      assert.deepEqual(KEPT_FIELDS[form.name].filter((key) => key !== 'linksText').sort(), Object.keys(form.typed).sort())
      type(screen.vm)
      await settle()
      assert.equal(screen.blocksUnload(), true)
      await expire()
      assert.deepEqual([keys(), JSON.stringify(screen.vm[form.draft]).includes('고친'), await screen.go('/login')], [[`${form.name}:me`], false, false])
      clean()
      if (changed) Object.assign(docs[form.tab], form.tab === 'resume' ? { headline: '다른 기기' } : { motivation: '다른 기기' }, { version: form.version + 1 })
      refresh(); await login()
      screen = await show(form.tab)
      assert.deepEqual(shown(screen.vm), form.typed)
      assert.deepEqual([Boolean(screen.vm[form.conflict]), screen.vm[form.kept].restored.value, server.writes('PUT', form.path).length], [Boolean(changed), true, 0])
      if (changed) {
        // 고르기 전에 다시 만료돼도 비교할 version을 잃지 않는다
        await expire(); refresh(); await login()
        screen = await show(form.tab)
        assert.deepEqual([shown(screen.vm), Boolean(screen.vm[form.conflict]), keys().length], [form.typed, true, 1])
        await screen.vm[form.save](); await settle()
        assert.deepEqual([server.writes('PUT', form.path).map(({ body }) => body.version), docs[form.tab].version, Boolean(screen.vm[form.conflict])], [[form.version], form.version + 1, true])
        screen.vm[form[changed]](); await settle()
        assert.deepEqual([keys(), screen.blocksUnload(), docs[form.tab].version], [[], false, form.version + (changed === 'mine' ? 2 : 1)])
        continue
      }
      await screen.vm[form.save](); await settle()
      assert.deepEqual([server.writes('PUT', form.path)[0].body.version, keys(), screen.blocksUnload()], [form.version, [], false])
    }
  })
  test(`${form.name}: 답을 잃은 저장이 반영돼 있으면 다시 채우지 않고, 버리기를 고르면 보관한 것도 지운다`, async () => {
    await prepare()
    let screen = await show(form.tab)
    type(screen.vm)
    server.breaks = 1
    await screen.vm[form.save](); await settle()
    await expire(); assert.equal(keys().length, 1)
    refresh(); await login()
    screen = await show(form.tab)
    assert.deepEqual([keys(), screen.vm[form.kept].restored.value, Boolean(screen.vm[form.conflict])], [[], false, false])
    Object.assign(screen.vm[form.draft], form.tab === 'resume' ? { headline: '또 고침' } : { growth: '또 고침' })
    await expire(); await login()
    assert.equal(keys().length, 1)
    assert.equal(await screen.go('/more', true), true)
    assert.deepEqual(keys(), [])
  })
}

test('이력서·자기소개서: 고치지 않은 채 로그인이 끝나면 앞 계정의 내용을 비우고, 적던 것으로 보지 않는다', async () => {
  await prepare()
  const { vm, blocksUnload } = await show('resume')
  assert.equal(vm.resumeLinksText, 'https://example.test/a')
  await expire()
  assert.deepEqual([vm.resumeDraft.name, vm.resumeDraft.phone, vm.resumeLinksText, vm.coverDraft.title, keys(), blocksUnload()], ['', '', '', '', [], false])
})

test('이력서: 전화번호와 이메일은 보관하지 않고, 저장할 때 불러온 값을 보낸다', async () => {
  await prepare()
  let { vm } = await show('resume')
  Object.assign(vm.resumeDraft, { headline: '고친 소개', phone: '010-1111-2222', email: 'typed@example.test' })
  await expire()
  clean()
  assert.doesNotMatch(JSON.stringify(entries()), /010-|example\.test"|@/)
  refresh(); await login()
  ;({ vm } = await show('resume'))
  await vm.saveResume(); await settle()
  const { body } = server.writes('PUT', RESUME)[0]
  assert.deepEqual([body.headline, body.phone, body.email], ['고친 소개', '010-0000-0000', 'mine@example.test'])
})

test('이력서: 아직 주소가 아닌 링크 줄도 적던 그대로 채운다', async () => {
  await prepare()
  let { vm } = await show('resume')
  vm.resumeLinksText = 'https://example.test/a\n쓰는 중'
  await expire(); refresh(); await login()
  ;({ vm } = await show('resume'))
  assert.equal(vm.resumeLinksText, 'https://example.test/a\n쓰는 중')
})

test('경력 화면: 탭만 옮기면 묻지 않고 그 탭을 열 때 채우며, 여러 입력이 있어도 나갈 때 한 번만 묻는다', async () => {
  await prepare()
  let screen = await show('resume')
  screen.vm.resumeDraft.headline = '고친 소개'
  screen.vm.coverDraft.growth = '고친 성장'
  screen.vm.openProject(); screen.vm.projectEditor.draft.title = '적던 일'
  assert.deepEqual([await screen.go('/work/career?tab=cover'), screen.vm.tab], [false, 'cover'])
  await expire(); refresh(); await login()
  screen = await show('career')
  assert.deepEqual([screen.vm.projectEditor.draft.title, screen.vm.resumeDraft.headline, keys().length], ['적던 일', '소개', 3])
  for (const tab of ['resume', 'cover']) assert.equal(await screen.go('/work/career?tab=' + tab), false)
  assert.deepEqual([screen.vm.resumeDraft.headline, screen.vm.coverDraft.growth], ['고친 소개', '고친 성장'])
  assert.deepEqual([await screen.go('/more', true), asking(), screen.at(), keys()], [true, false, '/more', []])
})

test('경력 화면: 창에 다른 글이 있을 때 열기를 골라도 그 글을 말없이 바꾸지 않는다', async () => {
  for (const first of ['기록', '새 입력']) {
    await prepare()
    let screen = await show('career')
    screen.vm.openProject(first === '기록' ? screen.vm.projects[0] : null); screen.vm.projectEditor.draft.title = '먼저 적던 일'
    await expire(); refresh(); await login()
    const [old] = keys()
    screen = await show('resume')
    screen.vm.openProject(); screen.vm.projectEditor.draft.title = '나중에 적던 일'
    await expire(); refresh(); await login()
    const added = keys().find((key) => key !== old)
    assert.equal(keys().length, 2)
    screen = await show('career')
    const title = () => screen.vm.projectEditor?.draft.title
    await openKept(added, screen.router); await settle()
    assert.equal(title(), '나중에 적던 일')
    await openKept(old, screen.router); await settle()
    assert.deepEqual([asking(), title(), keys().length], [first === '새 입력', '나중에 적던 일', 2])
    if (first === '기록') {
      // 다른 기록의 것은 지금 창을 닫은 뒤에 연다
      screen.vm.closeProject(); await settle()
      assert.deepEqual([title(), keys()], ['먼저 적던 일', [old]])
      continue
    }
    confirm(false); await settle()
    assert.deepEqual([title(), keys().length], ['나중에 적던 일', 2])
    await openKept(old, screen.router); await settle()
    confirm(true); await settle()
    assert.equal(title(), '먼저 적던 일')
  }
})

const project1 = { title: '고친 개편', period: '상반기', role: '리드', company: '나', stack: 'Java', achievementsText: '둘\n셋', employmentType: 'contract', department: '개발팀', startDate: '2026-02-01', endDate: '2026-03-01', employmentStatus: 'ended', duties: '설계' }
editorTests({
  label: '경력 프로젝트', name: 'careerproject', hidden: ['achievements'], file: DOCS, url: '/work/career?tab=career', list: PROJECTS, lists, theirs: { title: '다른 기기' }, typed: project1, kept: 'projectKept',
  edit: (vm) => vm.openProject(vm.projects[0]), draft: (vm) => vm.projectEditor?.draft, conflict: (vm) => vm.projectConflict, opened: (vm) => Boolean(vm.projectEditor),
  save: 'saveProject', close: 'closeProject', latest: (vm) => vm.useLatestProject(), create: { open: (vm) => vm.openProject(), keyed: true },
})
editorTests({
  label: '포트폴리오 항목', name: 'portfolioitem', hidden: ['links'], file: DOCS, url: '/work/career?tab=portfolio', list: ITEMS, lists, theirs: { title: '다른 기기' }, kept: 'portfolioKept',
  typed: { title: '고친 사례', kind: '회고', linksText: 'https://example.test/c', activityIds: ['a1'], experienceId: 'p1', body: '소개', problem: '문제', role: '역할', stack: '기술', process: '과정', outcome: '성과', contribution: '기여' },
  edit: (vm) => vm.openPortfolio(vm.portfolio[0]), draft: (vm) => vm.portfolioEditor?.draft, conflict: (vm) => vm.portfolioConflict, opened: (vm) => Boolean(vm.portfolioEditor),
  save: 'savePortfolio', close: 'closePortfolio', latest: (vm) => vm.useLatestPortfolio(), create: { open: (vm) => vm.openPortfolio(), keyed: false },
})
editorTests({
  label: '포트폴리오 묶음', name: 'portfoliobundle', file: 'components/PortfolioBundlePanel.vue', url: '/work/career?tab=portfolio', list: BUNDLES, theirs: { title: '다른 기기' },
  props: { items: [item(), item({ id: 'i2', title: '회고' })], itemsLoaded: true },
  lists: () => ({ ...lists(), [BUNDLES]: [{ id: 'b1', title: '지원용', purpose: '', itemIds: ['i1'], version: 6 }] }),
  typed: { title: '고친 묶음', purpose: '메모', itemIds: ['i2', 'i1'] },
  edit: (vm) => vm.open(vm.bundles[0]), draft: (vm) => vm.editor?.draft, conflict: (vm) => vm.editor?.conflict, opened: (vm) => Boolean(vm.editor),
  save: 'send', close: 'leave', latest: (vm) => vm.open(vm.editor.conflict.latest), create: { open: (vm) => vm.open(), keyed: false },
})
editorTests({
  label: '커리어 활동', name: 'careeractivity', file: 'views/career/CareerActivitiesView.vue', url: '/career/activities', list: ACTIVITIES, theirs: { title: '다른 기기' },
  lists: () => ({ ...lists(), [ACTIVITIES]: [activity(), activity({ id: 'a2', title: '글' })] }),
  typed: { title: '고친 발표', activityType: 'study', date: '2026-12-02', endDate: '2026-12-03', experienceId: 'p1', role: '발표자', skillsText: 'Vue, Java', achievementsText: '하나\n둘', linksText: 'https://example.test/d', body: '내용' },
  edit: (vm) => vm.open(vm.items.find((one) => one.id === 'a1')), draft: (vm) => vm.editor?.draft, opened: (vm) => Boolean(vm.editor), save: 'save', close: 'closeEditor',
  create: { open: (vm) => vm.open(), keyed: true },
})
editorTests({
  label: '지원', name: 'jobapplication', file: 'views/career/JobApplicationsView.vue', url: '/career/applications', list: APPLICATIONS, theirs: { title: '다른 기기' },
  lists: () => ({ ...lists(), [APPLICATIONS]: [{ id: 'j1', title: '개발', company: '가', status: 'interested', version: 2 }, { id: 'j2', title: '기획', company: '나', status: 'interested', version: 1 }] }),
  typed: { title: '고친 개발', company: '다', status: 'applied', postingUrl: 'https://example.test/job', employmentType: '정규직', workType: '원격', salaryRange: '협의', deadline: '2027-02-01', appliedDate: '2027-01-02', interviewDate: '2027-02-10', body: '메모' },
  edit: (vm) => vm.open(vm.items.find((one) => one.id === 'j1')), draft: (vm) => vm.editor?.draft, opened: (vm) => Boolean(vm.editor), save: 'save', close: 'closeEditor',
  create: { open: (vm) => vm.open(), keyed: true },
})

test('커리어 활동: 새 활동 주소(?new=1)로 들어와도 적던 활동을 빈 창으로 바꾸지 않는다', async () => {
  await reset(); server.lists = lists(); await login()
  const ACTIVITY = 'views/career/CareerActivitiesView.vue'
  let screen = await open(ACTIVITY, '/career/activities?new=1')
  screen.vm.editor.draft.title = '적던 활동'
  await expire(); await login()
  screen.close()
  screen = await open(ACTIVITY, '/career/activities?new=1')
  assert.deepEqual([screen.vm.editor.draft.title, screen.at(), asking(), keys().length], ['적던 활동', '/career/activities', false, 1])
})

test('버전 남기기: 그 문서의 칸에만 다시 채우고, 답을 잃었으면 이미 저장됐을 수 있다고 알린다', async () => {
  const PANEL = 'components/DocumentVersionPanel.vue'
  await reset(); server.lists = lists(); await login()
  const show = (document, tab) => open(PANEL, '/work/career?tab=' + tab, { props: { document } })
  let screen = await show('cover-letter', 'cover')
  Object.assign(screen.vm, { label: '제출용', note: '고침', language: 'en' })
  await settle()
  assert.equal(screen.blocksUnload(), true)
  assert.equal(await screen.go('/work/career?tab=resume'), true, '다른 탭으로 가면 이 칸이 사라지므로 묻는다')
  server.breaks = 1
  await screen.vm.save(); await settle()
  await expire(); clean()
  assert.deepEqual([screen.vm.label, keys().length], ['', 1])
  refresh(); await login()
  screen = await show('resume', 'resume')
  await openKept(keys()[0], screen.router); await settle()
  assert.deepEqual([screen.vm.label, keys().length], ['', 1], '다른 문서의 칸에는 채우지 않는다')
  screen.close()
  screen = await show('cover-letter', 'cover')
  assert.deepEqual([screen.vm.label, screen.vm.note, screen.vm.language, screen.vm.keptDraft.maybeSaved.value], ['제출용', '고침', 'en', true])
  await screen.vm.save(); await settle()
  assert.deepEqual([screen.vm.label, keys()], ['', []])
})

test('포트폴리오: 내 내용으로 다시 저장해도 다른 곳에서 더하거나 뺀 근거를 옛 목록으로 덮지 않는다', async () => {
  await prepare()
  server.lists[ITEMS] = [item({ activityIds: ['a1', 'a2'] })]
  let screen = await show('portfolio')
  screen.vm.openPortfolio(screen.vm.portfolio[0]); await settle()
  screen.vm.portfolioEditor.draft.title = '내 제목'
  screen.vm.portfolioEditor.draft.activityIds = ['a1', 'a2', 'a4']
  await settle(); await expire()
  server.change(ITEMS, 'i1', { activityIds: ['a1', 'a3'] })
  refresh(); await login()
  screen = await show('portfolio')
  await screen.vm.savePortfolio(); await settle()
  screen.vm.keepMyPortfolio(); await settle()
  assert.deepEqual([server.lists[ITEMS][0].title, server.lists[ITEMS][0].activityIds], ['내 제목', ['a1', 'a3', 'a4']])
})

// 겹친 저장에서 내가 안 고친 칸은 그때 계정의 값을 따른다. 채우기 전·후(만료) 모두 같다.
const EDITORS = [
  { tab: 'portfolio', path: ITEMS, id: 'i1', row: () => item({ experienceId: 'p1', body: '처음', activityIds: ['a1'] }), open: (vm) => vm.openPortfolio(vm.portfolio[0]), draft: (vm) => vm.portfolioEditor.draft, save: 'savePortfolio', mine: 'keepMyPortfolio', rows: 'portfolioCompareRows', theirs: { experienceId: 'p2', body: '다른 기기', links: ['https://example.test/z'] }, label: '프로젝트 소개' },
  { tab: 'career', path: PROJECTS, id: 'p1', row: () => project(), open: (vm) => vm.openProject(vm.projects[0]), draft: (vm) => vm.projectEditor.draft, save: 'saveProject', mine: 'keepMyProject', rows: 'projectCompareRows', theirs: { stack: '다른 기기', duties: '다른 기기', achievements: ['다른 기기'] }, label: '담당 업무' },
]
for (const form of EDITORS) {
  for (const expired of [false, true]) {
    test(`${form.tab}: 내 내용으로 다시 저장해도 안 고친 칸은 다른 곳의 값을 둔다(${expired ? '만료 뒤' : '저장 중 409'})`, async () => {
      await prepare()
      server.lists[form.path] = [form.row()]
      let screen = await show(form.tab)
      form.open(screen.vm); await settle()
      form.draft(screen.vm).title = '내 제목'
      await settle()
      if (expired) await expire()
      server.change(form.path, form.id, form.theirs)
      if (expired) { refresh(); await login(); screen = await show(form.tab) }
      await screen.vm[form.save](); await settle()
      const theirText = '다른 기기'
      assert.equal(screen.vm[form.rows].find((row) => row.label === form.label).mine.includes(theirText), true)
      screen.vm[form.mine](); await settle()
      const saved = server.lists[form.path].find((one) => one.id === form.id)
      assert.deepEqual([saved.title, Object.fromEntries(Object.keys(form.theirs).map((key) => [key, saved[key]]))], ['내 제목', form.theirs])
    })
  }
}
for (const form of FORMS) {
  for (const expired of [false, true]) {
    test(`${form.name}: 내 내용으로 다시 저장해도 안 고친 칸은 다른 곳의 값을 둔다(${expired ? '만료 뒤' : '저장 중 409'})`, async () => {
      const docs = await prepare()
      const [mineKey, theirKey] = form.tab === 'resume' ? ['name', 'headline'] : ['title', 'motivation']
      let screen = await show(form.tab)
      screen.vm[form.draft][mineKey] = '내 값'
      await settle()
      if (expired) await expire()
      Object.assign(docs[form.tab], { [theirKey]: '다른 기기', version: form.version + 1 }, form.tab === 'resume' && { links: ['https://example.test/c'] })
      if (expired) { refresh(); await login(); screen = await show(form.tab) } else { await screen.vm[form.save](); await settle() }
      screen.vm[form.mine](); await settle()
      assert.deepEqual([docs[form.tab][mineKey], docs[form.tab][theirKey]], ['내 값', '다른 기기'])
      if (form.tab === 'resume') assert.deepEqual([docs.resume.links, screen.vm.resumeLinksText], [['https://example.test/c'], 'https://example.test/c'])
    })
  }
}
