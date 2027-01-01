// 커뮤니티·공유 그룹·팀 결과물·문의에서 적던 내용을 만료 뒤 다시 채우는지 검사한다(DEC-341~343).
import test, { after, before, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { h } from 'vue'
import { KEPT_FIELDS } from '../src/features/auth/keptDrafts.mjs'
import { clean, confirm, entries, expire, keys, login, notices, open, openKept, refresh, reset, server, settle, start, stop } from './helpers/kept.mjs'
import { load } from './helpers/ssr.mjs'

const plain = (value) => JSON.parse(JSON.stringify(value))
const C = '/api/communities/c1', POSTS = C + '/posts', COMMENTS = POSTS + '/p1/comments', CHALLENGES = C + '/challenges', GROUPS = '/api/share/groups', RESULTS = GROUPS + '/g1/team-results', TICKETS = '/api/support/tickets'
const BOARD = 'views/community/CommunityBoardView.vue', CHALLENGE = 'views/community/ChallengeView.vue', JOIN = 'views/community/JoinRequestView.vue', TEAM = 'components/share/TeamResults.vue'
const community = (more) => ({ id: 'c1', title: '러닝', membership: 'ACTIVE', role: 'member', joinPolicy: 'approval', ...more })
const post = (id, more) => ({ id, body: '오늘 5km', name: '지수', authorId: 'u2', likes: 0, comments: 0, createdAt: '2026-12-31T00:00:00Z', version: 1, ...more })
const result = (more) => ({ id: 'r1', title: '개편', kind: '프로젝트', links: ['https://example.test/a'], body: '소개', stack: 'Vue', problem: '', process: '', outcome: '', approved: false, version: 3, ...more })

before(async () => { await start(); for (const file of ['App.vue', BOARD, CHALLENGE, JOIN, TEAM, 'components/CommunityCreateModal.vue', 'views/share/ShareGroupsView.vue', 'views/settings/SettingsSupportView.vue']) await load(file) })
after(stop)
beforeEach(async () => {
  await reset()
  server.lists = { [POSTS]: [post('p1'), post('p2')], [COMMENTS]: [], [POSTS + '/p2/comments']: [], [CHALLENGES]: [], [GROUPS]: [], [RESULTS]: [result()], [TICKETS]: [], '/api/communities': [] }
  server.on = { ['GET ' + C]: () => community() }
  await login()
})

/** 커뮤니티 만들기 창은 앱 셸이 연다. 셸처럼 열고 닫는 자리에 붙인다. */
async function openCreateModal() {
  const Modal = (await load('components/CommunityCreateModal.vue')).default, { communityComposer } = await load('store/communities.js')
  communityComposer.value = true
  let node = null
  const screen = await open({ render: () => (node = communityComposer.value ? h(Modal, { onClose: () => { communityComposer.value = false } }) : null) }, '/community')
  return { get vm() { return node?.component.setupState }, go: screen.go, blocksUnload: screen.blocksUnload, router: screen.router }
}
const joining = () => { server.on['GET ' + C] = () => community({ membership: 'NONE' }) }
// 새로 쓰는 입력마다 같은 시험을 돌린다. type은 모든 칸을 채우고, written은 화면에 보이는 것, save는 보내기, sent는 나간 본문이다
const FORMS = [
  {
    name: 'communitypost', show: () => open(BOARD, '/community/board?id=c1'), path: POSTS,
    type: (vm) => { vm.draft = '오늘은 7km' }, written: (vm) => vm.draft, blank: '', save: (vm) => vm.write(), body: { body: '오늘은 7km' }, edit: (vm) => { vm.draft += ' 더' },
  },
  {
    name: 'challenge', show: () => open(CHALLENGE, '/community/challenge?id=c1'), path: CHALLENGES,
    type: (vm) => { vm.openCreate(); Object.assign(vm.draft, { title: '아침 러닝', desc: '매일', startDate: '2027-02-01', days: 30, verify: 'record', minMinutes: 10, useWindow: true, windowStart: '05:00', windowEnd: '09:00', openRecords: true }) },
    written: (vm) => vm.creating && plain(vm.draft), blank: false, save: (vm) => vm.create(),
    body: { title: '아침 러닝', desc: '매일', startDate: '2027-02-01', days: 30 }, edit: (vm) => { vm.draft.title += ' 더' },
  },
  {
    name: 'joinrequest', before: joining, show: () => open(JOIN, '/community/join?id=c1'), path: C + '/join',
    type: (vm) => { vm.message = '함께 달리고 싶어요' }, written: (vm) => vm.message, blank: '', save: (vm) => vm.submit(), body: { message: '함께 달리고 싶어요' }, edit: (vm) => { vm.message += ' 더' },
  },
  {
    name: 'communitycreate', show: openCreateModal, path: '/api/communities',
    type: (vm) => Object.assign(vm.draft, { title: '주말 러닝', category: '공부', intro: '천천히', capacity: 20, deadline: '2099-01-01', visibility: 'private', joinPolicy: 'open' }),
    written: (vm) => vm && plain(vm.draft), blank: undefined, save: (vm) => vm.create(), body: { title: '주말 러닝', desc: '천천히', capacity: 20, deadline: '2099-01-01', visibility: 'private' }, stays: true,
  },
  {
    name: 'sharegroup', show: () => open('views/share/ShareGroupsView.vue', '/share/groups'), path: GROUPS,
    type: (vm) => { vm.openCreate(); vm.draftTitle = '갓생 크루'; vm.draftDesc = '매일 아침' }, written: (vm) => vm.showModal && [vm.draftTitle, vm.draftDesc], blank: false, save: (vm) => vm.createGroup(), body: { title: '갓생 크루', description: '매일 아침' }, edit: (vm) => { vm.draftTitle += ' 더' },
  },
  {
    name: 'teamresult', show: () => open(TEAM, '/share/groups/g1', { path: '/share/groups/:id', props: { groupId: 'g1', role: 'owner' } }), path: RESULTS,
    type: (vm) => { vm.openEditor(); for (const key of Object.keys(vm.editor.draft)) if (key !== 'kind') vm.editor.draft[key] = key === 'linksText' ? 'https://example.test/b' : key + ' 글' },
    written: (vm) => vm.editor && plain(vm.editor.draft), blank: null, save: (vm) => vm.save(), body: { title: 'title 글', links: ['https://example.test/b'], outcome: 'outcome 글' }, edit: (vm) => { vm.editor.draft.title += ' 더' },
  },
  {
    name: 'support', show: () => open('views/settings/SettingsSupportView.vue', '/settings/support'), path: TICKETS,
    type: (vm) => { vm.writing = true; vm.draft = { title: '문의', body: '로그인이 안 돼요', category: 'bug', includeInfo: true } }, written: (vm) => vm.writing && plain(vm.draft), blank: false, save: (vm) => vm.submit(), body: { title: '문의', body: '로그인이 안 돼요' }, edit: (vm) => { vm.draft.title += ' 더' },
  },
]
for (const form of FORMS) {
  const begin = async () => { form.before?.(); const screen = await form.show(); await settle(); form.type(screen.vm); await settle(); return [screen, form.written(screen.vm)] }
  const back = async () => { refresh(); await login(); const screen = await form.show(); await settle(); return screen }

  test(form.name + ': 만료되면 글이 화면에서 사라지고, 다시 로그인하면 모든 칸이 채워져 그대로 보낸다', async () => {
    let [screen, typed] = await begin()
    assert.equal(screen.blocksUnload(), true)
    await expire()
    assert.deepEqual([plain(form.written(screen.vm) ?? null), keys().map((key) => key.split(':')[0]), screen.blocksUnload()], [form.blank ?? null, [form.name], false])
    assert.ok(Object.keys(entries()[0].data).every((key) => KEPT_FIELDS[form.name].includes(key)))
    clean()
    screen = await back()
    assert.deepEqual([form.written(screen.vm), screen.vm.keptDraft.restored.value, screen.vm.keptDraft.maybeSaved.value, screen.blocksUnload(), server.writes('POST', form.path).length], [typed, true, false, true, 0])
    await form.save(screen.vm); await settle()
    const sent = server.writes('POST', form.path)
    assert.deepEqual([sent.length, Object.fromEntries(Object.keys(form.body).map((key) => [key, sent[0].body[key]])), keys()], [1, form.body, []])
  })

  test(form.name + ': 결과를 모르면 저장됐을 수 있다고 알리고, 거절된 저장은 알리지 않는다', async () => {
    for (const [fail, unsure] of [[() => { server.breaks = 1 }, true], [() => { server.on['POST ' + form.path] = () => ({ status: 400 }) }, false]]) {
      await reset(); server.lists = { [POSTS]: [], [CHALLENGES]: [], [GROUPS]: [], [RESULTS]: [], [TICKETS]: [], '/api/communities': [] }; server.on = { ['GET ' + C]: () => community(), ['POST ' + C + '/join']: () => ({}) }
      await login()
      let [screen, typed] = await begin()
      fail()
      await form.save(screen.vm); await settle()
      assert.deepEqual(form.written(screen.vm), typed, '보내지 못한 글은 남는다')
      await expire()
      assert.equal(entries()[0].maybeSaved, unsure)
      screen = await back()
      assert.deepEqual([form.written(screen.vm), screen.vm.keptDraft.maybeSaved.value], [typed, unsure])
    }
  })

  test(form.name + ': 보내는 중 만료돼도 늦게 성공하면 보관한 글을 지운다', async () => {
    server.on['POST ' + C + '/join'] = () => ({})
    const [screen] = await begin()
    const release = server.pause(), saving = form.save(screen.vm)
    await settle(); await expire()
    assert.deepEqual([keys().length, entries()[0].maybeSaved], [1, true])
    release(); await saving; await settle()
    assert.deepEqual([keys(), notices().missed], [[], false])
  })

  if (!form.stays) test(form.name + ': 답이 늦게 오는 사이 다시 채워 더 고친 글은 지우지 않는다', async () => {
    server.on['POST ' + C + '/join'] = () => ({})
    const [screen, typed] = await begin()
    const release = server.pause(), saving = form.save(screen.vm)
    await settle(); await expire(); await login()
    assert.deepEqual(form.written(screen.vm), typed)
    form.edit(screen.vm); const edited = form.written(screen.vm)
    release(); await saving; await settle()
    assert.deepEqual(form.written(screen.vm), edited)
  })

  if (!form.stays) test(form.name + ': 떠나기 전에 한 번 묻고, 버리면 보관한 글도 지운다', async () => {
    await begin(); await expire()
    const screen = await back()
    assert.deepEqual([await screen.go('/more'), keys().length], [true, 1])
    assert.deepEqual([await screen.go('/more', true), keys()], [true, []])
  })
}

test('인증 게시판: 글과 댓글을 함께 채우고, 보낸 것만 보관한 글에서 빠진다', async () => {
  let { vm } = await open(BOARD, '/community/board?id=c1')
  vm.draft = '아직 안 보낸 글'
  Object.assign(vm.replies, { p1: '응원해요', p2: '멋져요' })
  // 댓글을 보내는 중 만료된다. 늦게 성공해도 보내지 않은 글은 남는다
  const release = server.pause(), sending = vm.reply({ id: 'p1' })
  await settle(); await expire()
  assert.deepEqual([vm.draft, plain(vm.replies), entries()[0].maybeSaved], ['', {}, true])
  release(); await sending; await settle()
  assert.deepEqual([entries()[0].data, entries()[0].maybeSaved], [{ draft: '아직 안 보낸 글', replies: [{ id: 'p2', text: '멋져요' }] }, false])
  clean()
  refresh(); await login()
  ;({ vm } = await open(BOARD, '/community/board?id=c1'))
  await settle()
  assert.deepEqual([vm.draft, plain(vm.replies), Object.keys(vm.open)], ['아직 안 보낸 글', { p2: '멋져요' }, ['p2']])
  await vm.reply({ id: 'p2' }); await settle()
  assert.deepEqual([entries()[0].data, vm.draft], [{ draft: '아직 안 보낸 글', replies: [] }, '아직 안 보낸 글'])
  await vm.write(); await settle()
  assert.deepEqual([keys(), server.writes('POST', POSTS).map(({ body }) => body.body)], [[], ['응원해요', '멋져요', '아직 안 보낸 글']])
})

test('인증 게시판: 보내는 동안 더 적은 글은 지우지 않는다', async () => {
  const { vm } = await open(BOARD, '/community/board?id=c1')
  vm.draft = '첫 글'; vm.replies.p1 = '첫 댓글'
  for (const [send, more] of [[() => vm.write(), () => { vm.draft = '첫 글에 더' }], [() => vm.reply({ id: 'p1' }), () => { vm.replies.p1 = '첫 댓글에 더' }]]) {
    const release = server.pause(), sending = send()
    await settle(); more(); release(); await sending; await settle()
  }
  assert.deepEqual([vm.draft, vm.replies.p1], ['첫 글에 더', '첫 댓글에 더'])
})

test('볼 수 없게 된 커뮤니티·그룹의 글은 채우지 않고 글만 남긴다', async () => {
  const gone = { status: 404 }
  const cases = [
    [FORMS[0], () => { server.on['GET ' + C] = () => gone }], [FORMS[0], () => { server.on['GET ' + C] = () => community({ membership: 'NONE' }) }],
    [FORMS[1], () => { server.on['GET ' + C] = () => gone }], [FORMS[1], () => { server.on['GET ' + C] = () => community({ membership: 'NONE' }) }],
    [FORMS[2], () => { server.on['GET ' + C] = () => gone }], [FORMS[5], () => { server.on['GET ' + RESULTS] = () => ({ status: 403 }) }],
  ]
  for (const [form, lose] of cases) {
    server.on = { ['GET ' + C]: () => community() }
    form.before?.()
    let screen = await form.show()
    form.type(screen.vm); await settle(); await expire()
    lose(); refresh(); await login()
    screen = await form.show(); await settle()
    assert.deepEqual([entries().map((entry) => entry.gone), screen.vm.keptDraft.restored.value], [[true], false], form.name)
    const { dropKept } = await load('features/auth/keptDrafts.mjs')
    dropKept(keys()[0]); await settle()
  }
  // 댓글을 단 글이 지워졌으면 그 글만 사라지지 않게 통째로 남긴다
  server.on = { ['GET ' + C]: () => community() }
  let { vm } = await open(BOARD, '/community/board?id=c1')
  vm.replies.p1 = '응원해요'
  await expire(); server.lists[POSTS] = [post('p2')]; refresh(); await login()
  ;({ vm } = await open(BOARD, '/community/board?id=c1')); await settle()
  assert.deepEqual([entries()[0].gone, plain(vm.replies)], [true, {}])
})

test('그룹을 볼 수 없으면 팀 결과물 창이 없어도 적던 글을 줄로 남긴다', async () => {
  const screen = await FORMS[5].show()
  FORMS[5].type(screen.vm); await settle(); await expire()
  for (const path of ['', '/members']) server.on['GET ' + GROUPS + '/g1' + path] = () => ({ status: 403 })
  refresh(); await login()
  await open('views/share/GroupDetailView.vue', '/share/groups/g1', { path: '/share/groups/:id' }); await settle()
  assert.deepEqual(entries().map((entry) => entry.gone), [true])
})

test('가입 신청: 이미 신청했거나 회원이면 채우지 않고 지운다', async () => {
  for (const membership of ['PENDING', 'ACTIVE']) {
    joining()
    let { vm } = await open(JOIN, '/community/join?id=c1')
    vm.message = '함께해요'
    await expire()
    server.on['GET ' + C] = () => community({ membership })
    refresh(); await login()
    ;({ vm } = await open(JOIN, '/community/join?id=c1')); await settle()
    assert.deepEqual([vm.message, keys()], ['', []], membership)
  }
})

test('가입 신청: 보낸 뒤 취소하면 보냈던 말을 다시 보인다', async () => {
  joining()
  server.on['POST ' + C + '/join'] = () => { server.on['GET ' + C] = () => community({ membership: 'PENDING' }); return {} }
  const screen = await open(JOIN, '/community/join?id=c1'), { vm } = screen
  vm.message = '함께해요'
  await vm.submit(); await settle()
  assert.deepEqual([vm.message, screen.blocksUnload()], ['', false])
  joining()
  server.on['DELETE ' + C + '/members/u1'] = () => ({})
  const cancelling = vm.cancel()
  await confirm(true); await cancelling
  assert.equal(vm.message, '함께해요')
})

test('팀 결과물 수정: 옛 version으로 저장하고, 그사이 바뀌었으면 덮지 않고 알리며, 같은 내용이면 지운다', async () => {
  const typed = { title: '개편 2', body: '고친 소개' }
  for (const [theirs, left] of [[null, []], [{ outcome: '다른 사람의 글' }, ['teamresult:r1']], [typed, null]]) {
    server.lists[RESULTS] = [result()]; server.sent = []
    let { vm } = await FORMS[5].show()
    vm.openEditor(vm.rows[0]); Object.assign(vm.editor.draft, typed); await settle()
    await expire()
    assert.deepEqual([keys(), entries()[0].base.version, vm.editor], [['teamresult:r1'], 3, null])
    if (theirs) server.change(RESULTS, 'r1', theirs)
    refresh(); await login()
    ;({ vm } = await FORMS[5].show()); await settle()
    if (!left) { assert.deepEqual([vm.editor, keys()], [null, []]); continue }
    assert.deepEqual([vm.editor.draft.title, vm.editor.draft.linksText, vm.editor.stale, vm.editor.reopen], ['개편 2', 'https://example.test/a', Boolean(theirs), Boolean(theirs)])
    await vm.save(); await settle()
    assert.deepEqual([server.writes('PUT', RESULTS).map(({ body }) => body.version), keys()], [theirs ? [] : [3], left])
    if (!theirs) continue
    // 비교하기 전에 또 만료돼도 처음 본 version을 기준으로 둔다
    await expire()
    assert.equal(entries()[0].base.version, 3)
    await login()
  }
  // 지워진 결과물
  let { vm } = await FORMS[5].show()
  vm.openEditor(vm.rows[0]); vm.editor.draft.title = '고친 제목'; await settle(); await expire()
  server.lists[RESULTS] = []; refresh(); await login()
  ;({ vm } = await FORMS[5].show()); await settle()
  assert.deepEqual([vm.editor, entries().map((entry) => entry.gone)], [null, [true]])
})

test('팀 결과물: 저장하는 중 만료돼 창이 닫혀도 늦은 거절을 조용히 끝낸다', async () => {
  const { vm } = await FORMS[5].show()
  vm.openEditor(vm.rows[0]); vm.editor.draft.title = '고친 제목'; await settle()
  server.change(RESULTS, 'r1', { title: '다른 사람' })
  const release = server.pause(), saving = vm.save()
  await settle(); await expire(); release(); await saving
  assert.deepEqual([vm.editor, entries()[0].data.title], [null, '고친 제목'])
})

test('커뮤니티 만들기: 채운 창을 닫으면 보관한 글도 지운다', async () => {
  FORMS[3].type((await openCreateModal()).vm)
  await expire(); refresh(); await login()
  const screen = await openCreateModal(); await settle()
  assert.deepEqual([screen.vm.draft.title, keys().length], ['주말 러닝', 1])
  screen.vm.close(); await settle()
  assert.deepEqual([screen.vm, keys()], [undefined, []])
})

test('앱 셸: 커뮤니티를 만들던 주소로 돌아오거나 열기를 고르면 창을 다시 연다', async (t) => {
  globalThis.document = { addEventListener() {}, removeEventListener() {}, visibilityState: 'hidden', documentElement: {}, getElementById: () => null }
  t.after(() => { delete globalThis.document })
  const { communityComposer } = await load('store/communities.js'), shell = (url) => open('App.vue', url, { path: '/:page(community|tasks)' })
  const form = FORMS[3]
  form.type((await form.show()).vm)
  await expire()
  assert.equal(communityComposer.value, false)
  refresh(); await login()
  let screen = await shell('/tasks')
  assert.equal(communityComposer.value, false)
  await openKept(keys()[0], screen.router); await settle()
  assert.deepEqual([screen.at(), communityComposer.value], ['/community', true])
  communityComposer.value = false
  screen.close()
  screen = await shell('/community')
  assert.equal(communityComposer.value, true)
  screen.close()
  communityComposer.value = false
})

test('다른 커뮤니티에서 적던 글은 줄의 열기로 그 커뮤니티에서만 채운다', async () => {
  server.on['GET /api/communities/c2'] = () => community({ id: 'c2', title: '독서' })
  server.lists['/api/communities/c2/posts'] = []
  let screen = await open(BOARD, '/community/board?id=c1')
  screen.vm.draft = '러닝 글'
  await expire(); refresh(); await login()
  screen = await open(BOARD, '/community/board?id=c2'); await settle()
  assert.deepEqual([screen.vm.draft, keys().length], ['', 1])
  await openKept(keys()[0], screen.router); await settle()
  assert.deepEqual([screen.at(), screen.vm.draft], ['/community/board?id=c1', '러닝 글'])
})

test('비우지 못한 앞 계정의 글은 다른 계정으로 로그인하면 화면에서 지운다', async () => {
  const { vm } = await open(BOARD, '/community/board?id=c1')
  vm.draft = '앞 계정의 글'
  await expire()
  vm.draft = '로그인 전에 이어 적은 글'
  await settle(); await login('u2')
  assert.deepEqual([vm.draft, keys()], ['', []])
})
