// 친구 찾기 창의 단추 상태(친구·요청 수락·요청 보냄·친구 요청, 서버 목록 기준, 포커스 유지)와 휴대폰에도 맞는 홈 유형 안내 문구를 검사한다.
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compile, h } from 'vue'
import { startSsr, stopSsr, load, drawn } from './helpers/ssr.mjs'
import { EN } from '../src/features/i18n/dictionary.mjs'

before(startSsr)
after(stopSsr)

const settle = () => new Promise((resolve) => setImmediate(resolve))
const textOf = (el) => el.text + el.kids.map(textOf).join('')
const row = (over) => ({ id: 'f1', senderId: 'me', recipientId: 'p1', friendId: 'p1', friendName: '민', status: 'PENDING', ...over })
const slot = (_, { slots }) => slots.default?.()
const press = (el) => el.on.click({ preventDefault() {} })

/** 실제 TbButton을 흉내 낸 요소에 그리게 엮는다. 누름 막기와 aria 속성은 이 컴포넌트가 정한다. */
async function tbButton() {
  const sfc = (await load('design-system/components/TbButton.vue')).default
  const source = readFileSync(new URL('../src/design-system/components/TbButton.vue', import.meta.url), 'utf8')
  const render = compile(source.slice(source.indexOf('<template>') + 10, source.lastIndexOf('</template>')))
  return { ...sfc, ssrRender: undefined, setup: (own, context) => ({ ...sfc.setup(own, context) }), render, components: { RouterLink: slot, AppIcon: slot } }
}

/** 친구 화면을 그려 찾기 창을 열고 id인 사람을 찾은 상태로 만든다. 요청의 응답 시점은 시험이 정한다. */
async function finder(t, id, rows = []) {
  const { shareClient } = await load('features/share/share.js')
  const { session } = await load('features/auth/session.js')
  const original = { ...shareClient }
  const sent = [], accepted = []
  let answer
  shareClient.friends = async () => [...rows]
  shareClient.blocks = async () => []
  shareClient.inviteFriend = (userId) => {
    sent.push(userId)
    return new Promise((resolve) => { answer = () => { rows.push(row({ id: 'new', recipientId: userId, friendId: userId })); resolve() } })
  }
  shareClient.acceptFriend = (rowId) => {
    accepted.push(rowId)
    return new Promise((resolve, reject) => { answer = (error) => { if (error) return reject(error); rows.splice(0, rows.length, ...rows.map((r) => (r.id === rowId ? { ...r, status: 'ACCEPTED' } : r))); resolve() } })
  }
  session.userId = 'me'
  const PersonFinder = (_, { slots }) => slots.default({ person: { id, nickname: '민' } })
  // 창은 잠김 여부를 class로 남기고 발의 '닫기'까지 그린다
  const TbModal = (props, { slots }) => h('div', { class: props.locked ? 'modal locked' : 'modal' }, [slots.default?.(), slots.footer?.()])
  const view = await drawn('views/share/FriendsView.vue', {}, { ShareSignIn: slot, PageActions: slot, TbButton: await tbButton(), TbModal, PersonFinder })
  t.after(() => { view.app.unmount(); session.userId = null; Object.assign(shareClient, original) })
  await settle()
  press(view.find('button').find((b) => textOf(b).trim() === '+ 친구 찾기'))
  await settle()
  const button = () => view.find('button').find((b) => ['친구', '친구 요청', '요청 보냄', '보내는 중', '요청 수락', '수락하는 중'].includes(textOf(b).trim()))
  const locked = () => view.find('div').some((d) => d.class === 'modal locked')
  const state = () => ({ look: button().class, label: textOf(button()).trim(), off: button()['aria-disabled'] === 'true', sending: button()['aria-busy'] === 'true', disabled: Boolean(button().disabled) })
  const modal = () => textOf(view.find('div').find((d) => String(d.class).startsWith('modal')))
  const alerts = () => view.find('p').filter((p) => p.role === 'alert').map((p) => textOf(p).trim())
  return { button, state, sent, accepted, locked, modal, alerts, text: view.text, answer: (error) => answer(error) }
}

test('이미 보낸 요청이 있는 사람은 "요청 보냄"이고 눌러도 초대를 보내지 않는다', async (t) => {
  const view = await finder(t, 'p1', [row()])
  assert.deepEqual(view.state(), { look: 'tb-button', label: '요청 보냄', off: true, sending: false, disabled: false })
  press(view.button())
  await settle()
  assert.deepEqual(view.sent, [])
  assert.equal(EN['요청 보냄'], 'Request sent')
})

const received = () => row({ id: 'r2', senderId: 'p2', recipientId: 'me', friendId: 'p2' })

test('낯선 사람은 "친구 요청"이다', async (t) => {
  const view = await finder(t, 'p9', [row()])
  assert.deepEqual(view.state(), { look: 'tb-button', label: '친구 요청', off: false, sending: false, disabled: false })
})

test('이미 친구면 "친구"라고 적힌 비활성 단추이고, 누가 먼저 요청했든 눌러도 아무것도 보내지 않는다', async (t) => {
  for (const [id, mine] of [['p1', row({ status: 'ACCEPTED' })], ['p2', { ...received(), status: 'ACCEPTED' }]]) {
    const view = await finder(t, id, [mine])
    assert.deepEqual(view.state(), { look: 'tb-button', label: '친구', off: true, sending: false, disabled: false }, id)
    press(view.button())
    await settle()
    assert.deepEqual([view.sent, view.accepted], [[], []], id)
  }
  assert.equal(EN['친구'], 'Friends')
})

test('나에게 요청한 사람은 "요청 수락"이고, 같은 버튼으로 바로 수락하면 "친구"가 된다', async (t) => {
  const view = await finder(t, 'p2', [row(), received()])
  const button = view.button()
  assert.deepEqual(view.state(), { look: 'tb-button', label: '요청 수락', off: false, sending: false, disabled: false })
  press(button)
  await settle()
  assert.deepEqual(view.state(), { look: 'tb-button', label: '수락하는 중', off: false, sending: true, disabled: false })
  assert.equal(view.locked(), true, '보내는 동안은 친구 요청처럼 창을 닫지 않는다')
  press(button)
  view.answer()
  await settle()
  assert.equal(view.button(), button)
  assert.deepEqual(view.state(), { look: 'tb-button', label: '친구', off: true, sending: false, disabled: false })
  assert.equal(view.locked(), false)
  assert.match(view.text(), /민님과 친구가 됐어요\./)
  press(button)
  await settle()
  assert.deepEqual([view.sent, view.accepted], [[], ['r2']], '사람 id가 아니라 받은 요청의 id로 한 번만 수락한다')
  assert.deepEqual([EN['요청 수락'], EN['수락하는 중']], ['Accept request', 'Accepting'])
})

test('수락이 실패하면 창에 오류 문구가 뜨고 같은 버튼이 다시 "요청 수락"이 된다', async (t) => {
  const view = await finder(t, 'p2', [received()])
  const button = view.button()
  press(button)
  await settle()
  view.answer(Object.assign(new Error('이미 처리한 요청이에요.'), { status: 409 }))
  await settle()
  assert.equal(view.button(), button)
  assert.deepEqual(view.state(), { look: 'tb-button', label: '요청 수락', off: false, sending: false, disabled: false })
  assert.equal(view.locked(), false)
  assert.ok(view.alerts().includes('이미 처리한 요청이에요.'))
  assert.match(view.modal(), /이미 처리한 요청이에요\./)
  assert.doesNotMatch(view.text(), /친구가 됐어요/)
  assert.deepEqual(view.accepted, ['r2'])
})

test('요청을 보내면 같은 버튼이 disabled 없이(포커스 유지) "요청 보냄"이 되고, 두 번 보내지 않는다', async (t) => {
  const view = await finder(t, 'p3')
  const button = view.button()
  press(button)
  await settle()
  assert.deepEqual(view.state(), { look: 'tb-button', label: '보내는 중', off: false, sending: true, disabled: false })
  press(button)
  view.answer()
  await settle()
  assert.equal(view.button(), button)
  assert.deepEqual(view.state(), { look: 'tb-button', label: '요청 보냄', off: true, sending: false, disabled: false })
  press(button)
  await settle()
  assert.deepEqual(view.sent, ['p3'])
})

test('"친구 요청"·"요청 수락"을 누르면 창이 단추를 잠그기 전에 포커스를 그 사람의 줄로 옮긴다(잠긴 단추는 포커스를 잃는다)', async (t) => {
  for (const [id, rows] of [['p3', []], ['p2', [received()]]]) {
    const view = await finder(t, id, rows), moves = []
    const row = { focus: () => moves.push(view.locked() ? '잠근 뒤' : '잠그기 전') }
    view.button().on.click({ preventDefault() {}, currentTarget: { closest: (selector) => (selector === '.event' ? row : null) } })
    await settle()
    assert.deepEqual([moves, view.locked()], [['잠그기 전'], true], id)
    view.answer()
    await settle()
    assert.deepEqual([moves.length, view.locked()], [1, false], id)
  }
  // 줄이 포커스를 받을 수 있어야 하고, 탭 순서에는 들어가지 않는다
  assert.match(readFileSync(new URL('../src/components/share/PersonFinder.vue', import.meta.url), 'utf8'), /<div v-if="person" class="event" tabindex="-1">/)
})

test('홈 유형 안내는 사이드바 없는 휴대폰에도 맞는 한 문장이고, 옛 문장은 남지 않는다', () => {
  const home = readFileSync(new URL('../src/views/home/HomeView.vue', import.meta.url), 'utf8')
  const next = '사용자 유형을 고르면 자주 쓰는 메뉴와 홈을 내게 맞춰 줘요.'
  const old = '사용자 유형을 고르면 사이드바와 홈에 필요한 것만 남겨 보여 줘요.'
  assert.ok(home.includes(`tr('${next}')`))
  assert.ok(!home.includes(old))
  assert.equal(EN[next], 'Pick a user type to tailor your frequent menu items and Home.')
  assert.ok(!(old in EN))
})
