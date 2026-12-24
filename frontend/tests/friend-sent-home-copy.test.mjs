// 친구 찾기 창의 "요청 보냄" 상태(서버 목록 기준, 눌러도 무동작, 포커스 유지)와 휴대폰에도 맞는 홈 유형 안내 문구를 검사한다.
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compile } from 'vue'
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
  const sent = []
  let answer
  shareClient.friends = async () => [...rows]
  shareClient.blocks = async () => []
  shareClient.inviteFriend = (userId) => {
    sent.push(userId)
    return new Promise((resolve) => { answer = () => { rows.push(row({ id: 'new', recipientId: userId, friendId: userId })); resolve() } })
  }
  session.userId = 'me'
  const PersonFinder = (_, { slots }) => slots.default({ person: { id, nickname: '민' } })
  const view = await drawn('views/share/FriendsView.vue', {}, { ShareSignIn: slot, PageActions: slot, TbButton: await tbButton(), TbModal: slot, PersonFinder })
  t.after(() => { view.app.unmount(); session.userId = null; Object.assign(shareClient, original) })
  await settle()
  press(view.find('button').find((b) => textOf(b).trim() === '+ 친구 찾기'))
  await settle()
  const button = () => view.find('button').find((b) => ['친구 요청', '요청 보냄', '보내는 중'].includes(textOf(b).trim()))
  const state = () => ({ look: button().class, label: textOf(button()).trim(), off: button()['aria-disabled'] === 'true', sending: button()['aria-busy'] === 'true', disabled: Boolean(button().disabled) })
  return { button, state, sent, answer: () => answer() }
}

test('이미 보낸 요청이 있는 사람은 "요청 보냄"이고 눌러도 초대를 보내지 않는다', async (t) => {
  const view = await finder(t, 'p1', [row()])
  assert.deepEqual(view.state(), { look: 'tb-button', label: '요청 보냄', off: true, sending: false, disabled: false })
  press(view.button())
  await settle()
  assert.deepEqual(view.sent, [])
  assert.equal(EN['요청 보냄'], 'Request sent')
})

test('낯선 사람과 나에게 요청한 사람은 "친구 요청"이다', async (t) => {
  for (const [id, rows] of [['p9', [row()]], ['p2', [row({ senderId: 'p2', recipientId: 'me', friendId: 'p2' })]]]) {
    const view = await finder(t, id, rows)
    assert.deepEqual(view.state(), { look: 'tb-button', label: '친구 요청', off: false, sending: false, disabled: false }, id)
  }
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

test('홈 유형 안내는 사이드바 없는 휴대폰에도 맞는 한 문장이고, 옛 문장은 남지 않는다', () => {
  const home = readFileSync(new URL('../src/views/home/HomeView.vue', import.meta.url), 'utf8')
  const next = '사용자 유형을 고르면 자주 쓰는 메뉴와 홈을 내게 맞춰 줘요.'
  const old = '사용자 유형을 고르면 사이드바와 홈에 필요한 것만 남겨 보여 줘요.'
  assert.ok(home.includes(`tr('${next}')`))
  assert.ok(!home.includes(old))
  assert.equal(EN[next], 'Pick a user type to tailor your frequent menu items and Home.')
  assert.ok(!(old in EN))
})
