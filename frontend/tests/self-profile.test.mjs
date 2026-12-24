// 로그인한 사람의 이름(자기 @멘션)을 누르면 프로필 창이 관계 "나"와 자기 이메일로 열리는지, 같은 이름의 연락처는 그대로 연락처가 열리는지 검사한다.
import test, { before, after, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { startSsr, stopSsr, load, render } from './helpers/ssr.mjs'

before(startSsr)
after(stopSsr)

const signIn = async (nickname) => {
  const { session } = await load('features/auth/session.js')
  Object.assign(session, { userId: 'u1', nickname, email: 'me@example.com' })
}
afterEach(async () => {
  const { session } = await load('features/auth/session.js')
  for (const key of ['userId', 'nickname', 'email']) delete session[key]
})
const pick = async (name) => {
  const { id, relation, email, intro, streak, joined } = (await load('store/people.js')).profileOf(name)
  return { id, relation, email, intro, streak, joined }
}
const me = { id: null, relation: '나', email: 'me@example.com', intro: '', streak: 0, joined: '-' }

test('로그인한 사람의 이름은 관계 "나"와 자기 이메일이다', async () => {
  await signIn('한나')
  assert.deepEqual(await pick('한나'), me)
  assert.equal((await pick('없는사람')).relation, '알 수 없음')
})

test('닉네임이 시연 인물과 같아도 시연의 이메일·소개·수치를 섞지 않는다', async () => {
  for (const name of ['김지수', '한소율']) {
    await signIn(name)
    assert.deepEqual(await pick(name), me, name)
  }
})

test('같은 이름의 주소록 연락처가 있으면 연락처를 보인다', async () => {
  await signIn('박민준')
  const found = await pick('박민준')
  assert.deepEqual([found.id, found.relation, found.email], [1, '동료', 'minjun@timebar.kr'])
})

test('다른 이름으로 로그인했으면 "김지수"에게 시연의 "나"를 붙이지 않고, 남처럼 단추 셋이 있다', async () => {
  await signIn('한나')
  assert.deepEqual(await pick('김지수'), { id: null, relation: '알 수 없음', email: '비공개', intro: '', streak: 0, joined: '-' })
  const { profileModal } = await load('store/people.js')
  Object.assign(profileModal, { open: true, name: '김지수' })
  const html = await render('components/ProfileModal.vue')
  profileModal.open = false
  assert.match(html, /<span>관계<\/span><b>알 수 없음<\/b>/)
  assert.match(html, />메시지 보내기</)
  assert.match(html, />차단</)
})

test('로그아웃 상태의 시연 "나"는 그대로다', async () => {
  const found = await pick('김지수')
  assert.deepEqual([found.relation, found.email, found.streak], ['나', 'jisoo@timebar.kr', 61])
})

test('자기 멘션 창은 "알 수 없음"이 아니고, 시연의 "나"처럼 차단·메시지 보내기 없이 닫는 단추만 있다', async () => {
  const { profileModal } = await load('store/people.js')
  const open = async (name) => {
    Object.assign(profileModal, { open: true, name })
    return render('components/ProfileModal.vue')
  }
  const buttons = (html) => [...html.matchAll(/<button[^>]*class="tb-button".*?<\/button>/gs)].map(([b]) => b.replace(/<[^>]*>/g, ''))
  assert.deepEqual(buttons(await open('박민준')), ['취소', '차단', '메시지 보내기'], '남의 창은 그대로다')
  assert.deepEqual(buttons(await open('김지수')), ['취소'], '시연의 "나"')
  await signIn('한나')
  const html = await open('한나')
  assert.match(html, /<span>관계<\/span><b>나<\/b>/)
  assert.match(html, /<b>me@example\.com<\/b>/)
  assert.doesNotMatch(html, /알 수 없음/)
  assert.deepEqual(buttons(html), ['취소'])
  profileModal.open = false
})
