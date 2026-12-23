// Modal.vue → TbModal 묶음 6(자동 열림·공용 6곳): 창 모양, 닫아도 기록이 남는지, 전송 중 닫기·중복 제출 차단, 연 버튼이 사라진 뒤 포커스를 검사한다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { ref } from 'vue'
import { compileScript, parse } from 'vue/compiler-sfc'
import { closeGuard } from '../src/design-system/components/closeGuard.js'
import { createOutbox, memoryOutboxStorage } from '../src/features/offline/outbox.mjs'
import { createLocalMigration } from '../src/features/records/localMigration.mjs'

const src = fileURLToPath(new URL('../src/', import.meta.url))
const read = (file) => readFileSync(src + file, 'utf8')

const PROFILE = 'components/ProfileModal.vue'
const OUTBOX = 'components/OutboxLogoutDialog.vue'
const MIGRATION = 'components/LocalMigrationPrompt.vue'
const NOTICE = 'components/NoticeBanner.vue'
const PANEL = 'components/SidePanel.vue'
const NEW_CHAT = 'features/chat/components/NewConversationDialog.vue'

// 파일, 크기, 닫기 처리
const DIALOGS = [
  [PROFILE, 'sm', 'close'],
  [OUTBOX, 'sm', 'close'],
  [MIGRATION, 'md', 'close'],
  [NOTICE, 'md', 'dismiss(popup)'],
  [PANEL, 'md', 'closePanel'],
  [NEW_CHAT, 'sm', 'close'],
]

const blocks = (file) => read(file).match(/<TbModal[\s\S]*?<\/TbModal>/g) ?? []
const block = (file) => blocks(file)[0] ?? ''
const tagOf = (file) => block(file).split('\n')[0]
const bodyOf = (file) => block(file).slice(0, block(file).indexOf('<template #footer>'))
const footerOf = (file) => block(file).slice(block(file).indexOf('<template #footer>'))
const fn = (file, name) => {
  const found = read(file).match(new RegExp(`(async )?function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n\\}`))
  assert.ok(found, `${file} ${name} 함수`)
  return found[0]
}
/** 화면의 함수 하나를 꺼내 가짜 상태로 만든다. */
function extract(file, name, state) {
  const names = Object.keys(state)
  return new Function(...names, `${fn(file, name)}\nreturn ${name}`)(...names.map((n) => state[n]))
}
/** TbModal의 ×·Esc·바깥 누름이 지나는 길(작성 중이 아닐 때) */
const pressClose = (close) => closeGuard({ isDirty: () => false, close }).request()
const deferred = () => { let ok; const promise = new Promise((done) => { ok = done }); return { promise, ok } }

test('6곳: TbModal 하나, 크기, 닫기 처리, 발 버튼은 TbButton, Modal import 정리, 맨 label 없음', () => {
  for (const [file, size, close] of DIALOGS) {
    assert.equal(blocks(file).length, 1, file)
    assert.doesNotMatch(read(file), /\/Modal\.vue'|<Modal\b/, file)
    assert.match(read(file), /import TbModal from/, `${file} TbModal import`)
    assert.match(read(file), /import TbButton from/, `${file} TbButton import`)
    const tag = tagOf(file)
    assert.equal(tag.match(/ size="(\w+)"/)?.[1] ?? 'md', size, `${file} 크기`)
    assert.ok(tag.includes(`@close="${close}"`), `${file} @close`)
    assert.doesNotMatch(tag, / wide[ >]/, file)
    const footer = footerOf(file)
    assert.ok(footer.startsWith('<template #footer>'), `${file} 발`)
    assert.match(footer, /<TbButton/, file)
    assert.doesNotMatch(footer, /<button\b|class="form-row"/, `${file} 발 버튼`)
    assert.doesNotMatch(bodyOf(file), /<label>|<label style=/, `${file} 맨 label`)
  }
})

test('6곳의 템플릿이 컴파일된다', () => {
  for (const [file] of DIALOGS) {
    const { descriptor, errors } = parse(read(file), { filename: file })
    assert.deepEqual(errors, [], file)
    assert.doesNotThrow(() => compileScript(descriptor, { id: 'batch6', inlineTemplate: true }), file)
  }
})

async function outboxWithOne(request = async () => { throw Object.assign(new Error('x'), { kind: 'network' }) }) {
  const outbox = createOutbox({ storage: memoryOutboxStorage(), request, owner: () => 'u1' })
  await outbox.enqueue({ kind: 'memo', op: 'create', body: { title: '보관한 메모' } })
  return outbox
}

test('로그아웃 창: ×·Esc·바깥 누름은 닫기만 알리고 기록을 지우지도 로그아웃하지도 않는다', async () => {
  const outbox = await outboxWithOne()
  const emitted = []
  await pressClose(extract(OUTBOX, 'close', { busy: ref(''), emit: (name) => emitted.push(name), outbox }))
  assert.deepEqual(emitted, ['close'])
  assert.equal((await outbox.refresh()).length, 1)
  assert.doesNotMatch(tagOf(OUTBOX), /:dirty/)
  // 지우기는 '지우고 로그아웃' 버튼 하나에서만 부른다
  assert.equal(read(OUTBOX).match(/clearThenLogout/g).length, 2)
  assert.equal(read(OUTBOX).match(/outbox\.clear\(/g).length, 1)
  assert.match(footerOf(OUTBOX), /@click="clearThenLogout"/)
})

test('로그아웃 창: 보내거나 지우는 중에는 닫지 않고, 어느 버튼도 다시 실행하지 않는다', async () => {
  // Vue는 내려간 컴포넌트의 emit을 버린다. 지우는 중에 닫히면 기록만 지워지고 로그아웃은 되지 않는다
  for (const busy of ['send', 'clear']) {
    let calls = 0
    const count = () => { calls++ }
    await pressClose(extract(OUTBOX, 'close', { busy: ref(busy), emit: count }))
    for (const name of ['sendThenLogout', 'clearThenLogout']) {
      await extract(OUTBOX, name, { busy: ref(busy), notice: ref(''), sendPending: count, outbox: { state: { items: [] }, clear: count }, emit: count, tr: (t) => t })()
    }
    assert.equal(calls, 0, busy)
  }
  const footer = footerOf(OUTBOX)
  assert.equal(footer.match(/<TbButton/g).length, 3)
  assert.equal(footer.match(/:disabled="!!busy"/g).length, 3)
  assert.match(footer, /:loading="busy === 'clear'"[^>]*@click="clearThenLogout"/)
  assert.match(footer, /variant="primary"[^>]*:loading="busy === 'send'"[^>]*@click="sendThenLogout"/)
})

test('로그아웃 창: 다 보내지 못하면 기록을 남기고 로그아웃하지 않는다', async () => {
  const outbox = await outboxWithOne()
  const emitted = [], busy = ref(''), notice = ref('')
  await extract(OUTBOX, 'sendThenLogout', { busy, notice, outbox, sendPending: () => outbox.flush(), emit: (name) => emitted.push(name), tr: (t) => t })()
  assert.deepEqual(emitted, [])
  assert.equal(outbox.state.items.length, 1)
  assert.ok(notice.value)
  assert.equal(busy.value, '')
})

test('계정 이전 창: ×·Esc·바깥 누름은 브라우저 기록을 버리지 않고, 옮기는 중에는 닫지 않는다', async () => {
  const local = ref([{ id: 'a', title: '내 할 일' }])
  let adopted = 0
  const storage = { getItem: () => null, setItem() {}, removeItem() {} }
  const migration = createLocalMigration({
    entries: [{ kind: 'task', label: '할 일', local, seeds: [], fields: ['title'], adopt: async () => { adopted++ } }],
    owner: () => 'u1', storage, keptStorage: storage,
  })
  const done = ref(false)
  const close = extract(MIGRATION, 'close', { state: migration.state, done, migration })
  migration.state.running = true
  await pressClose(close)
  assert.equal(migration.visible.value, true, '옮기는 중')
  migration.state.running = false
  await pressClose(close)
  assert.equal(migration.visible.value, false, '나중에와 같다')
  done.value = true
  await pressClose(close)
  assert.deepEqual([local.value.length, adopted, migration.total.value], [1, 0, 1])
  migration.stop()
})

test('계정 이전 창: 주 버튼 하나가 옮기기와 닫기를 겸해 끝난 뒤에도 포커스가 남는다', () => {
  const footer = footerOf(MIGRATION)
  assert.match(footer, /<TbButton v-if="!done" variant="secondary" :disabled="state\.running" @click="migration\.dismiss\(\)">/)
  assert.match(footer, /<TbButton variant="primary" :loading="state\.running" @click="done \? migration\.close\(\) : migration\.run\(\)">/)
  assert.equal(footer.match(/<TbButton/g).length, 2)
})

test('공지: 팝업만 창이고, 닫기·확인 모두 그 공지를 닫은 것으로 남긴다', () => {
  assert.match(tagOf(NOTICE), /^<TbModal v-if="popup" :title="popup\.title" @close="dismiss\(popup\)">/)
  assert.match(footerOf(NOTICE), /<TbButton variant="primary" @click="dismiss\(popup\)">\{\{ tr\('확인'\) \}\}<\/TbButton>/)
  assert.match(read(NOTICE), /<section v-if="banners\.length" class="notice-strip"/)
})

test('알림·채팅 창: 발의 닫기, 겹치는 ×와 이중 스크롤 없음', () => {
  assert.match(footerOf(PANEL), /<TbButton variant="secondary" @click="closePanel">\{\{ tr\('닫기'\) \}\}<\/TbButton>/)
  assert.doesNotMatch(read(PANEL), /side-panel-close/)
  assert.doesNotMatch(bodyOf(PANEL), /class="primary"/)
  assert.match(footerOf(PANEL), /v-if="sidePanel === 'chat'" variant="primary"/)
  assert.match(read(PANEL), /^\.message-modal \.side-panel-body \{ max-height: none; \}/m)
})

test('프로필 창: 차단해 사라진 참석자 ⓘ 대신 다음 ⓘ로 가도록, 닫은 뒤에 포커스를 챙긴다', () => {
  const order = []
  extract(PROFILE, 'close', { closeProfile: () => order.push('close'), restoreFocus: () => order.push('focus') })()
  assert.deepEqual(order, ['close', 'focus'])
  assert.match(read(PROFILE), /watch\(\(\) => profileModal\.open, \(open\) => \{ if \(open\) restoreFocus = listFocus\('\.picker-row \.person-info', '\.tb-modal'\) \}\)/)
  // 차단하면 후보에서 빠지는 줄이 실제로 그 모양이다
  assert.match(read('views/events/EventListView.vue'), /class="picker-row" v-for="c in attendeeCandidates"[\s\S]{0,400}class="person-info"/)
  const footer = footerOf(PROFILE)
  assert.match(footer, /<TbButton variant="secondary" @click="close">/)
  assert.match(footer, /<TbButton variant="ghost" @click="onBlock">/)
  assert.match(footer, /<TbButton variant="primary" @click="onChat">/)
})

test('새 대화: 만드는 중에는 닫지 않고 다시 보내지 않는다. 찾는 중에는 닫을 수 있다', async () => {
  const wait = deferred()
  const sent = [], emitted = []
  const busy = ref('')
  const emit = (name) => emitted.push(name)
  const create = extract(NEW_CHAT, 'create', {
    people: ref([{ id: '1' }]), busy, error: ref(''), kind: ref('GROUP'), name: ref(' 모임 '), emit,
    chatApi: { create: (body) => { sent.push(body); return wait.promise } },
  })
  const close = extract(NEW_CHAT, 'close', { busy, emit })
  const first = create(), second = create()
  await pressClose(close)
  assert.deepEqual(emitted, [], '만드는 중')
  wait.ok({ id: 'r' })
  await Promise.all([first, second])
  assert.deepEqual(sent, [{ kind: 'GROUP', name: '모임', memberIds: ['1'] }])
  assert.deepEqual(emitted, ['created'])
  busy.value = 'find'
  await pressClose(close)
  assert.deepEqual(emitted, ['created', 'close'])

  let looked = 0
  await extract(NEW_CHAT, 'find', { email: ref('a@b.test'), busy: ref('find'), chatApi: { person: () => { looked++ } } })()
  assert.equal(looked, 0)
})

test('새 대화: 고른 사람·적은 메일·그룹 이름이 있을 때만 작성 중이고, 만드는 중에는 본문을 잠근다', () => {
  const tag = tagOf(NEW_CHAT)
  assert.ok(tag.includes(' :locked="locked"'), tag)
  assert.match(read(NEW_CHAT), /const locked = computed\(\(\) => busy\.value === 'create'\)/)
  const expr = tag.match(/ :dirty="([^"]+)"/)?.[1]
  assert.ok(expr, 'dirty')
  const dirty = ({ locked = false, people = [], email = '', name = '', kind = 'DM' }) =>
    new Function('locked', 'people', 'email', 'name', 'kind', `return ${expr}`)(locked, people, email, name, kind)
  assert.equal(dirty({}), false)
  assert.equal(dirty({ kind: 'GROUP', email: ' ' }), false)
  assert.equal(dirty({ name: '숨은 이름' }), false)
  assert.equal(dirty({ kind: 'GROUP', name: '모임' }), true)
  assert.equal(dirty({ email: 'a@b.test' }), true)
  assert.equal(dirty({ people: [{}] }), true)
  assert.equal(dirty({ people: [{}], locked: true }), false)
})

test('새 대화: 발 버튼의 잠금 조건과 입력 모양', () => {
  const footer = footerOf(NEW_CHAT)
  assert.match(footer, /<TbButton variant="secondary" :disabled="locked" @click="close">/)
  assert.match(footer, /<TbButton variant="primary" :disabled="busy === 'find' \|\| !people\.length \|\| \(kind === 'GROUP' && !name\.trim\(\)\)" :loading="locked" @click="create">/)
  const body = bodyOf(NEW_CHAT)
  assert.equal(body.match(/<label[^>]*class="input-field"/g).length, 3)
  // busy가 문자열이라 !!를 빼면 빈 문자열이 disabled=""가 된다
  assert.match(body, /<button :disabled="!!busy">/)
  // .chat-new 격자 간격 위에 TbModal의 이어지는 칸 여백을 겹치지 않는다
  assert.match(read(NEW_CHAT), /^\.chat-new \.input-field \+ \.input-field \{ margin-top: 0; \}/m)
})
