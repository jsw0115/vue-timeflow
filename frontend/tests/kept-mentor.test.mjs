// 선배 질문·팁, 답변·댓글, 선배 프로필에서 적던 내용을 만료 뒤 다시 채우는지 검사한다(DEC-341~343).
import test, { after, before, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { KEPT_FIELDS } from '../src/features/auth/keptDrafts.mjs'
import { clean, entries, expire, keys, login, notices, open, refresh, reset, server, settle, start, stop } from './helpers/kept.mjs'
import { load } from './helpers/ssr.mjs'

const plain = (value) => JSON.parse(JSON.stringify(value))
const WRITE = 'views/mentor/MentorWriteView.vue', POST = 'views/mentor/MentorPostView.vue', ME = 'views/mentor/MentorMeView.vue'
const Q = '/api/mentor/posts/q1', REPLIES = Q + '/replies', PROFILE = '/api/mentor/profile'
const reply = (id, more) => ({ id, kind: 'COMMENT', body: '처음 댓글', mine: true, author: { kind: 'mentor', name: '지수' }, createdAt: '2026-12-31T00:00:00Z', version: 2, ...more })
let me, post, profile

before(async () => { await start(); for (const file of [WRITE, POST, ME]) await load(file) })
after(stop)
beforeEach(async () => {
  await reset()
  me = { state: 'verified', rulesAgreed: true, approval: { expiresAt: '2099-01-01T00:00:00Z' } }
  post = { id: 'q1', kind: 'QUESTION', title: '이직', body: '언제가 좋을까요', topic: '이직', jobGroup: '개발', mine: false, deleted: false, solved: false, version: 4, replies: [reply('r1'), reply('r2')] }
  profile = { employment: '재직 중', jobSub: '백엔드', industry: '금융', companySize: '', intro: '안녕하세요', topics: ['면접'], showCompany: false, showEmployment: true, status: 'DRAFT', version: 6 }
  const put = (row) => (body) => (body.version === row().version ? plain(Object.assign(row(), body, { version: body.version + 1 })) : { status: 409 })
  server.on = {
    'GET /api/mentor/me': () => me, ['GET ' + Q]: () => post ?? { status: 404 }, ['GET ' + PROFILE]: () => profile,
    'GET /api/mentor/questions/similar': () => [], 'POST /api/mentor/posts': () => ({ id: 'q9' }),
    ['POST ' + REPLIES]: (body) => { post.replies.push(reply('made', body)); return {} },
    ['PUT ' + Q]: put(() => post), 'PUT /api/mentor/replies/r1': put(() => post.replies[0]), ['PUT ' + PROFILE]: put(() => profile),
  }
  await login()
})

const show = async (file, url, path) => { const screen = await open(file, url, { path }); await settle(); return screen }
const write = (query = '') => show(WRITE, '/mentors/write' + query), detail = () => show(POST, '/mentors/questions/q1', '/mentors/questions/:id'), mine = () => show(ME, '/mentors/me')
const again = async (view) => { refresh(); await login(); return view() }
const typed = { title: '이직 시기', body: '3년 차예요', topic: '면접', jobGroup: '기획' }

test('새 질문: 모든 칸을 다시 채우고, 결과를 모르면 알리고, 올리면 보관한 글을 지운다', async () => {
  let screen = await write()
  Object.assign(screen.vm.draft, typed, { anonymous: true }); await settle()
  server.breaks = 1
  await screen.vm.submit(); await expire()
  assert.deepEqual([screen.vm.draft.title, screen.blocksUnload(), entries()[0].maybeSaved, entries()[0].path], ['', false, true, '/mentors/write'])
  assert.deepEqual(Object.keys(entries()[0].data).sort(), [...KEPT_FIELDS.mentorpost].sort())
  clean()
  screen = await again(write)
  assert.deepEqual([plain(screen.vm.draft), screen.vm.keptDraft.restored.value, screen.vm.keptDraft.maybeSaved.value], [{ kind: 'QUESTION', ...typed, anonymous: true, version: 0 }, true, true])
  assert.deepEqual([await screen.go('/more'), keys().length], [true, 1])
  await screen.vm.submit(); await settle()
  assert.deepEqual([keys(), screen.at(), server.writes('POST', '/api/mentor/posts').at(-1).body.title], [[], '/mentors/questions/q9', '이직 시기'])
})

test('새 질문과 새 팁은 따로 채우고, 팁을 쓸 수 없게 됐으면 글만 남긴다', async () => {
  let screen = await write('?kind=tip')
  Object.assign(screen.vm.draft, typed); await settle(); await expire()
  screen = await again(write)
  assert.deepEqual([screen.vm.draft.title, keys().length], ['', 1])
  me.state = 'expired'
  screen = await again(() => write('?kind=tip'))
  assert.deepEqual([screen.vm.draft.title, entries()[0].gone], ['', true])
})

test('질문 고치기: 처음 본 version으로 저장하고, 그사이 바뀌었으면 막고 알리며, 같으면 지운다', async () => {
  post.mine = true
  const edit = () => write('?id=q1')
  for (const [theirs, conflict] of [[null, false], [{ title: '다른 기기' }, true], [typed, null]]) {
    Object.assign(post, { title: '이직', body: '언제가 좋을까요', topic: '이직', jobGroup: '개발', version: 4 }); server.sent = []
    let screen = await edit()
    Object.assign(screen.vm.draft, typed); await settle(); await expire()
    assert.deepEqual([keys(), entries()[0].base.version], [['mentorpost:q1'], 4])
    if (theirs) Object.assign(post, theirs, { version: 5 })
    screen = await again(edit)
    if (conflict === null) { assert.deepEqual([keys(), screen.vm.dirty], [[], false]); continue }
    assert.deepEqual([screen.vm.draft.title, screen.vm.draft.version, screen.vm.conflict], ['이직 시기', 4, conflict])
    await screen.vm.submit(); await settle()
    assert.deepEqual([server.writes('PUT', Q).map(({ body }) => body.version), keys().length], conflict ? [[], 1] : [[4], 0])
    if (!conflict) continue
    await screen.vm.load(); await settle()
    assert.deepEqual([screen.vm.draft.title, screen.vm.conflict, keys()], ['다른 기기', false, []], '최신 내용을 고르면 보관한 글도 지운다')
  }
  let screen = await edit()
  screen.vm.draft.title = '또 고침'; await settle(); await expire()
  post = null
  screen = await again(edit)
  assert.deepEqual([screen.vm.state, entries()[0].gone], ['missing', true])
})

test('답글: 새 답글과 고치던 답글을 함께 채우고, 보낸 것만 보관한 글에서 빠진다', async () => {
  let { vm } = await detail()
  vm.draft.kind = 'COMMENT'; vm.draft.body = '새 댓글'
  await vm.startEdit(post.replies[0]); vm.editing.body = '고친 댓글'; await settle()
  const release = server.pause(), saving = vm.send()
  await settle(); await expire()
  assert.deepEqual([vm.draft.body, vm.editing, entries()[0].maybeSaved], ['', null, true])
  clean()
  release(); await saving; await settle()
  assert.deepEqual([entries()[0].data, entries()[0].maybeSaved, notices().missed], [{ kind: 'COMMENT', body: '', editing: { id: 'r1', body: '고친 댓글', version: 2 }, lost: [] }, false, false])
  const screen = await again(detail)
  ;({ vm } = screen)
  assert.deepEqual([vm.draft.kind, vm.draft.body, plain(vm.editing), screen.blocksUnload()], ['COMMENT', '', { id: 'r1', kind: 'COMMENT', body: '고친 댓글', original: '처음 댓글', version: 2 }, true])
  await vm.saveEdit(); await settle()
  assert.deepEqual([server.writes('PUT', '/api/mentor/replies/r1')[0].body, keys(), vm.editing], [{ body: '고친 댓글', version: 2 }, [], null])
})

test('답글: 그사이 바뀐 답글은 덮지 않고, 같은 내용이면 지우고, 없어진 답글의 글은 복사할 수 있게 보인다', async () => {
  const edit = async () => { const { vm } = await detail(); await vm.startEdit(post.replies.find(({ id }) => id === 'r1')); vm.editing.body = '고친 댓글'; await settle(); await expire() }
  await edit()
  Object.assign(post.replies[0], { body: '다른 기기', version: 3 })
  let { vm } = await again(detail)
  await vm.saveEdit(); await settle()
  assert.deepEqual([post.replies[0].body, vm.editing.body, keys().length], ['다른 기기', '고친 댓글', 1])
  await expire()
  assert.equal(entries()[0].data.editing.version, 2, '다시 만료돼도 처음 본 version을 둔다')
  Object.assign(post.replies[0], { body: '고친 댓글', version: 4 })
  ;({ vm } = await again(detail))
  assert.deepEqual([vm.editing, keys()], [null, []])
  Object.assign(post.replies[0], { body: '처음 댓글', version: 5 })
  await edit()
  post.replies.shift()
  ;({ vm } = await again(detail))
  assert.deepEqual([plain(vm.lost), vm.editing, keys().length], [['고친 댓글'], null, 1])
  await expire()
  ;({ vm } = await again(detail))
  assert.deepEqual(plain(vm.lost), ['고친 댓글'], '옮겨 둔 글도 다시 만료될 때 남는다')
  await vm.clearLost(); await settle()
  assert.deepEqual(keys(), [])
})

test('답글: 글이 지워졌으면 적던 글만 남기고, 떠나며 버리면 보관한 글도 지운다', async () => {
  let screen = await detail()
  screen.vm.draft.body = '답변이에요'; await settle(); await expire()
  screen = await again(detail)
  assert.deepEqual([screen.vm.draft.kind, screen.vm.draft.body, await screen.go('/more'), keys().length], ['ANSWER', '답변이에요', true, 1])
  for (const lose of [() => { post.deleted = true }, () => { post = null }]) {
    await expire(); lose()
    screen = await again(detail)
    assert.deepEqual([screen.vm.draft.body, entries()[0].gone], ['', true])
    if (post) { post.deleted = false; screen = await detail(); screen.vm.draft.body = '다시'; await settle() }
  }
  post = { id: 'q1', kind: 'TIP', title: '팁', replies: [], version: 1 }
  const { dropKept } = await load('features/auth/keptDrafts.mjs'); for (const key of keys()) dropKept(key)
  screen = await detail()
  screen.vm.draft.body = '댓글'; await settle(); await expire()
  screen = await again(detail)
  assert.deepEqual([await screen.go('/more', true), keys()], [true, []])
})

test('선배 프로필: 모든 칸을 채우고 처음 본 version으로 저장하며, 바뀌었으면 막고, 떠나며 버리면 지운다', async () => {
  const change = { employment: '퇴사', jobSub: '데이터', industry: '제조', companySize: '', intro: '소개 2', topics: ['면접', '이력서'], showCompany: true, showEmployment: false, status: 'RESTING' }
  for (const [theirs, conflict] of [[null, false], [{ intro: '다른 기기' }, true], [change, null]]) {
    Object.assign(profile, { intro: '안녕하세요', jobSub: '백엔드', version: 6 }); server.sent = []
    let { vm } = await mine()
    Object.assign(vm.draft, change); await settle(); await expire()
    assert.deepEqual([vm.draft, keys(), entries()[0].base, Object.keys(entries()[0].data).sort()], [null, ['mentorprofile:me'], { version: 6 }, [...KEPT_FIELDS.mentorprofile].sort()])
    clean()
    if (theirs) Object.assign(profile, theirs, { version: 7 })
    ;({ vm } = await again(mine))
    if (conflict === null) { assert.deepEqual([keys(), vm.dirty], [[], false]); continue }
    assert.deepEqual([plain(vm.draft), vm.conflict, vm.keptDraft.restored.value], [{ ...change, version: 6 }, conflict, true])
    await vm.save(); await settle()
    assert.deepEqual([server.writes('PUT', PROFILE).map(({ body }) => body.version), keys().length], conflict ? [[], 1] : [[6], 0])
    if (conflict) { await vm.reloadProfile(); await settle(); assert.deepEqual([vm.draft.intro, keys()], ['다른 기기', []]) }
  }
  let screen = await mine()
  screen.vm.draft.intro = '버릴 소개'; await settle(); await expire()
  screen = await again(mine)
  assert.deepEqual([await screen.go('/more', true), keys()], [true, []])
  screen = await mine()
  screen.vm.draft.intro = '남길 소개'; await settle(); await expire()
  me = { state: 'revoked', rulesAgreed: true }
  screen = await again(mine)
  assert.equal(entries()[0].gone, true)
})
