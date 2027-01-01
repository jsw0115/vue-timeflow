// 고객지원·자동화·문의 관리 화면의 전송 상태, 계정별 목록, 포커스, 날짜 표시를 검사한다.
process.env.TZ = 'Asia/Seoul'
import test, { after, before, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { confirm, login, open, reset, server, settle, start, stop } from './helpers/kept.mjs'
import { dayOf } from '../src/features/support/tickets.mjs'

const TICKETS = '/api/support/tickets'
const source = (file) => readFileSync(new URL('../src/' + file, import.meta.url), 'utf8')
before(start)
after(stop)
beforeEach(async () => { delete globalThis.document; await reset(); server.lists = { [TICKETS]: [] }; await login() })

const show = () => open('views/settings/SettingsSupportView.vue', '/settings/support')
const shot = () => ({ blob: new Blob(['x'], { type: 'image/png' }), url: 'blob:kept', width: 1, height: 1 })
const write = (view, category = 'GENERAL') => {
  view.vm.writing = true
  view.vm.draft = { ...view.vm.draft, title: '문의', body: '내용', category }
}
/** 화면을 그리지 않는 시험 도구라, 포커스 대상을 가진 가짜 문서를 둔다. lists는 선택자 → 지금 보이는 항목이다. */
function page(lists) {
  const doc = { body: {}, getElementById: () => null, querySelectorAll: (selector) => lists[selector]?.() ?? [], querySelector: (selector) => lists[selector]?.()[0] ?? null }
  const item = (name) => ({ name, focus() { doc.activeElement = this } })
  doc.activeElement = doc.body
  globalThis.document = doc
  return { doc, item }
}

for (const [category, files] of [['GENERAL', 0], ['BUG', 1]]) {
  test(`보내는 중에 취소하고 다시 열어도 한 번만 보낸다 (그림 ${files}장)`, async () => {
    const view = await show()
    write(view, category)
    if (files) view.vm.shots = [shot()]
    const release = server.pause()
    const first = view.vm.submit()
    await settle()
    view.vm.writing = false
    view.vm.writing = true
    view.vm.send = { state: 'idle', message: '' }
    assert.equal(view.vm.sending, true)
    await view.vm.submit()
    assert.equal(server.writes('POST', TICKETS).length, 1)
    release()
    await first
    assert.deepEqual([view.vm.sending, view.vm.writing, view.vm.shots.length], [false, false, 0])
  })
}

test('계정이 바뀌면 앞 계정의 늦은 전송이 새 계정의 전송 상태를 풀지 않는다', async () => {
  const view = await show()
  write(view)
  const releaseFirst = server.pause()
  const first = view.vm.submit()
  await settle()
  await login('u2')
  assert.equal(view.vm.sending, false)
  write(view)
  const releaseSecond = server.pause()
  const second = view.vm.submit()
  await settle()
  releaseFirst()
  await first
  assert.equal(view.vm.sending, true)
  releaseSecond()
  await second
  assert.equal(view.vm.sending, false)
})

test('일반 문의로 바꿔 보내고 나면 골라 둔 그림도 비운다', async () => {
  const view = await show()
  write(view, 'BUG')
  view.vm.shots = [shot()]
  view.vm.draft = { ...view.vm.draft, category: 'GENERAL' }
  await view.vm.submit()
  assert.equal(view.vm.shots.length, 0)
})

test('보내는 사이 버그 제보로 바꿔 고친 글이 남으면 고른 그림도 남는다', async () => {
  const view = await show()
  write(view)
  const release = server.pause()
  const sent = view.vm.submit()
  await settle()
  view.vm.draft = { ...view.vm.draft, category: 'BUG' }
  view.vm.shots = [shot()]
  release()
  await sent
  assert.deepEqual([view.vm.draft.category, view.vm.shots.length], ['BUG', 1])
})

test('내 문의 목록은 지금 계정의 마지막 응답만 쓴다', async () => {
  const held = []
  server.on[`GET ${TICKETS}`] = () => new Promise((done) => held.push((title) => done({ items: [{ id: title, title }] })))
  const view = await show()
  await login('u2')
  held.at(-1)('둘째 계정 문의')
  await settle()
  held[0]('첫 계정 문의')
  await settle()
  assert.deepEqual(view.vm.tickets.map((ticket) => ticket.title), ['둘째 계정 문의'])
})

for (const fails of [false, true]) {
  test(`계정이 바뀐 뒤 끝난 스크린샷 지우기는 ${fails ? '실패' : '성공'} 안내를 띄우지 않는다`, async () => {
    let end
    server.on[`DELETE ${TICKETS}/t1/screenshots`] = () => new Promise((done) => { end = () => done(fails ? { status: 500, data: null } : {}) })
    const view = await show()
    const removing = view.vm.removeScreenshots({ id: 't1' })
    await confirm(true)
    await login('u2')
    end()
    await removing
    assert.equal(view.vm.listMessage, null)
  })
}

for (const left of [1, 0]) {
  test(`스크린샷을 지우면 포커스가 ${left ? '다음 문의의 지우기' : '내 문의 제목'}로 간다`, async () => {
    const view = await show()
    let buttons = []
    const { doc, item } = page({ '.ticket-shots-delete': () => buttons, '#support-mine': () => [title] })
    const title = item('title'), pressed = item('t1'), next = item('t2')
    buttons = left ? [pressed, next] : [pressed]
    doc.activeElement = pressed
    server.on[`DELETE ${TICKETS}/t1/screenshots`] = () => { buttons = left ? [next] : []; doc.activeElement = doc.body; return {} }
    const removing = view.vm.removeScreenshots({ id: 't1' })
    await confirm(true)
    await removing
    assert.equal(doc.activeElement.name, left ? 't2' : 'title')
  })
}

for (const [file, url, path, selector, fallback] of [
  ['views/settings/SettingsSupportView.vue', '/settings/support', TICKETS, '.support-retry', '#support-mine'],
  ['views/settings/SettingsAutomationView.vue', '/settings/automation', '/api/settings/automation', '.automation-retry', '.automation-switch'],
]) {
  for (const again of [false, true]) {
    test(`${selector}: 다시 시도가 ${again ? '또 실패하면 같은 버튼' : '성공하면 남는 곳'}에 포커스를 둔다`, async () => {
      let ok = false
      server.on[`GET ${path}`] = () => (ok ? {} : { status: 500, data: null })
      const view = await open(file, url)
      let shown = true
      const { doc, item } = page({ [selector]: () => (shown ? [retry] : []), [fallback]: () => [rest] })
      const retry = item('retry'), rest = item('rest')
      doc.activeElement = retry
      ok = !again
      server.on[`GET ${path}`] = () => { shown = false; doc.activeElement = doc.body; return new Promise((done) => setTimeout(() => { shown = again; done(ok ? {} : { status: 500, data: null }) })) }
      await view.vm.retry()
      assert.equal(doc.activeElement.name, again ? 'retry' : 'rest')
    })
  }
}

test('접수일과 만료일은 이 기기의 날짜로 보여 준다', () => {
  assert.equal(dayOf('2027-01-01T16:30:00Z'), '2027-01-02')
  assert.equal(dayOf('2027-06-30T16:31:00Z'), '2027-07-01')
  assert.equal(dayOf(undefined), '')
  for (const file of ['views/settings/SettingsSupportView.vue', 'views/admin/AdminCsView.vue']) {
    assert.doesNotMatch(source(file), /slice\(0, 10\)/, file)
    assert.match(source(file), /dayOf\(/, file)
  }
})

test('긴 스크린샷은 키보드로 초점을 받고, 알림 종류 이름은 한 줄이다', () => {
  assert.match(source('views/admin/AdminCsView.vue'), /<img[^>]*class="cs-shot"[^>]*tabindex="0"/)
  assert.match(source('views/home/NotificationsView.vue'), /\.notif-main \.tag \{[^}]*white-space: nowrap/)
})
