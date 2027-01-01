// 문의 화면의 스크린샷이 계정과 로그인 만료를 넘어 남지 않는지, 글과 정보 스위치는 다시 채워지는지 실제 렌더러로 검사한다.
import test, { after, before, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { expire, login, open, reset, server, settle, start, stop } from './helpers/kept.mjs'

const TICKETS = '/api/support/tickets'
before(start)
after(stop)
beforeEach(async () => { await reset(); server.lists = { [TICKETS]: [] }; await login() })

const show = () => open('views/settings/SettingsSupportView.vue', '/settings/support')
const shot = () => ({ blob: new Blob(['x'], { type: 'image/png' }), url: 'blob:kept', width: 1, height: 1 })

test('만료 뒤 다시 로그인하면 글과 끈 스위치는 돌아오고 그림은 남지 않는다', async () => {
  const view = await show()
  view.vm.writing = true
  view.vm.draft = { ...view.vm.draft, title: '제보', body: '저장이 안 돼요', category: 'BUG', includeInfo: false }
  view.vm.shots = [shot()]
  await settle()
  await expire()
  assert.equal(view.vm.shots.length, 0)
  await login()
  assert.deepEqual([view.vm.draft.title, view.vm.draft.includeInfo, view.vm.shots.length], ['제보', false, 0])
})
