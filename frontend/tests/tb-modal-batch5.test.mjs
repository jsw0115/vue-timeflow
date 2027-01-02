// Modal.vue → TbModal 묶음 5(커뮤니티 초대·친구 찾기·그룹 초대·커뮤니티 만들기·새 글 작성): 창 모양, 진행 중 닫기 차단, 작성 중 닫기 기준, 대상이 바뀔 때 닫기를 검사한다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const src = fileURLToPath(new URL('../src/', import.meta.url))
const read = (file) => readFileSync(src + file, 'utf8')

const MEMBERS = 'views/community/MemberManageView.vue'
const FRIENDS = 'views/share/FriendsView.vue'
const GROUP = 'views/share/GroupDetailView.vue'
const CREATE = 'components/CommunityCreateModal.vue'
const COMPOSER = 'components/PostComposer.vue'

const block = (file) => read(file).match(/<TbModal[\s\S]*?<\/TbModal>/)?.[0] ?? ''
const tagOf = (b) => b.split('\n')[0]
const bodyOf = (b) => b.slice(0, b.indexOf('<template #footer>'))
const footerOf = (b) => b.slice(b.indexOf('<template #footer>'))
const fn = (file, name) => {
  const found = read(file).match(new RegExp(`(async )?function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n\\}`))
  assert.ok(found, `${file} ${name} 함수`)
  return found[0]
}
const ref = (value) => ({ value })
/** 화면의 함수 하나를 꺼내 가짜 상태로 만든다. */
function extract(file, name, state) {
  const names = Object.keys(state)
  return new Function(...names, `${fn(file, name)}\nreturn ${name}`)(...names.map((n) => state[n]))
}

test('창 5곳: TbModal 하나, 크기, 발 버튼은 TbButton, Modal import 정리, 맨 label 없음', () => {
  for (const [file, size] of [[MEMBERS, 'sm'], [FRIENDS, 'sm'], [GROUP, 'sm'], [CREATE, 'md'], [COMPOSER, 'md']]) {
    const code = read(file)
    assert.equal((code.match(/<TbModal\b/g) ?? []).length, 1, file)
    assert.doesNotMatch(code, /<Modal\b|\/Modal\.vue'/, file)
    assert.match(code, /import TbModal from/, file)
    assert.match(code, /import TbButton from/, file)
    const b = block(file)
    assert.equal(tagOf(b).match(/ size="(\w+)"/)?.[1] ?? 'md', size, `${file} 크기`)
    assert.doesNotMatch(tagOf(b), / wide[ >]/, file)
    assert.match(tagOf(b), / @close="/, `${file} 여는 태그는 한 줄`)
    const footer = footerOf(b)
    assert.ok(footer.startsWith('<template #footer>'), `${file} 발`)
    assert.match(footer, /<TbButton/, file)
    assert.doesNotMatch(footer, /<button\b|class="form-row"/, `${file} 발 버튼`)
    assert.doesNotMatch(bodyOf(b), /<label>|<label style=/, `${file} 맨 label`)
  }
})

test('초대·찾기 창 3곳: 입력은 조회어뿐이라 작성 중 확인은 없고, 닫기 버튼이 발에 있다', () => {
  for (const [file, close, lock] of [[MEMBERS, 'closeInvite', "busy === 'invite'"], [FRIENDS, 'closeFinder', 'finderBusy'], [GROUP, 'closeInvite', "busy === 'invite'"]]) {
    const tag = tagOf(block(file))
    assert.doesNotMatch(tag, /dirty/, file)
    assert.ok(tag.includes(` :locked="${lock}"`), `${file} 잠금`)
    assert.ok(tag.includes(` @close="${close}"`), `${file} @close`)
    assert.ok(footerOf(block(file)).includes(`<TbButton variant="secondary" :disabled="${lock}" @click="${close}">{{ tr('닫기') }}</TbButton>`), `${file} 닫기 버튼`)
  }
})

test('초대 요청 중에는 닫지 않고, 화면의 다른 요청은 창 닫기를 막지 않는다', () => {
  for (const file of [MEMBERS, GROUP]) {
    for (const [busy, stays] of [['invite', true], ['', false], ['u2', false]]) {
      const showInvite = ref(true)
      extract(file, 'closeInvite', { busy: ref(busy), showInvite })()
      assert.equal(showInvite.value, stays, `${file} ${busy || '평소'}`)
    }
  }
})

test('친구 찾기 창: 창에서 보내는 친구 요청·수락·차단 중에만 닫지 않는다', () => {
  const expr = read(FRIENDS).match(/const finderBusy = computed\(\(\) => (.*)\)\n/)?.[1]
  assert.ok(expr, 'finderBusy')
  const busyWhile = (busy) => new Function('busy', `return ${expr}`)(ref(busy))
  // 'f1'은 창 밖 목록의 요청 줄에서 보내는 중이고, 창에서 수락하면 'accept:' 를 붙인다
  assert.deepEqual(['invite', 'block', 'accept:f1', '', 'f1'].map(busyWhile), [true, true, true, false, false])
  for (const [finderBusy, stays] of [[true, true], [false, false]]) {
    const showFinder = ref(true)
    extract(FRIENDS, 'closeFinder', { finderBusy: ref(finderBusy), showFinder })()
    assert.equal(showFinder.value, stays)
  }
})

test('다른 커뮤니티·그룹으로 옮기면 열린 초대 창을 닫고, 앞 대상의 결과 문구는 지운다', () => {
  assert.match(read(MEMBERS), /watch\(id, \(\) => \{ showInvite\.value = false; notice\.value = ''; error\.value = '' \}\)/)
  assert.match(read(GROUP), /watch\(\(\) => \[session\.userId, id\.value\], \(\) => \{[^\n]*showInvite\.value = false; notice\.value = ''; error\.value = ''; load\(\) \}, \{ immediate: true \}\)/)
})

test('요청 중 다른 커뮤니티·그룹으로 옮기면 늦은 결과·오류를 새 화면에 적지 않는다', async () => {
  for (const fails of [false, true]) {
    for (const moved of [true, false]) {
      const id = ref('A'), busy = ref(''), notice = ref(''), error = ref('')
      const request = async () => { if (moved) id.value = 'B'; if (fails) throw new Error('x') }
      const invite = extract(MEMBERS, 'invite', { restricted: ref(false), busy, notice, error, id, tr: (t) => t, communityClient: { invite: request }, communityErrorText: () => '오류' })
      await invite({ id: 'u1', nickname: '민' })
      assert.deepEqual([!!notice.value, !!error.value, busy.value], [!moved && !fails, !moved && fails, ''], `초대 ${fails} ${moved}`)

      id.value = 'A'; notice.value = ''; error.value = ''
      const act = extract(GROUP, 'act', { busy, notice, error, id, load: async () => {}, shareErrorText: () => '오류' })
      await act('invite', request, '초대했어요')
      assert.deepEqual([!!notice.value, !!error.value, busy.value], [!moved && !fails, !moved && fails, ''], `그룹 ${fails} ${moved}`)
    }
  }
})

test('다른 요청이 도는 동안에는 초대·찾기 창을 열 수 없다(열리면 그 요청에 얽힌다)', () => {
  for (const [file, open] of [[MEMBERS, 'openInvite'], [FRIENDS, 'openFinder'], [GROUP, 'openInvite']]) {
    assert.match(read(file), new RegExp(`<button type="button" class="primary"(?: v-bind="blocked")? :disabled="!!busy" @click="${open}">`), file)
  }
})

test('커뮤니티 만들기: 쓴 것이 있으면 닫기 전에 묻고, 만드는 중에는 닫지 않는다', () => {
  const tag = tagOf(block(CREATE))
  assert.ok(tag.includes(' :dirty="!busy && JSON.stringify(draft) !== pristine"'), tag)
  assert.ok(tag.includes(' :locked="busy"') && tag.includes(' @close="close"'), tag)
  const sent = []
  const busy = ref(true)
  const close = extract(CREATE, 'close', { busy, keptDraft: { discard: () => sent.push('discard') }, emit: (name) => sent.push(name) })
  close()
  assert.deepEqual(sent, [])
  busy.value = false
  close()
  assert.deepEqual(sent, ['discard', 'close'])
  const footer = footerOf(block(CREATE))
  assert.match(footer, /:disabled="busy" @click="close"/)
  assert.match(footer, /<TbButton v-if="session\.userId" variant="primary" type="submit" :form="modalFormId1" :disabled="Boolean\(error\) \|\| restricted" v-bind="blocked" :loading="busy">/)
  assert.match(bodyOf(block(CREATE)), /<form v-else @submit\.prevent="create" :id="modalFormId1">/)
})

test('커뮤니티 만들기: 성공하면 만드는 중이어도 창을 닫고 홈으로 가며, 실패하면 창을 둔다', async () => {
  for (const fails of [false, true]) {
    const sent = [], went = []
    const state = {
      restricted: ref(false), session: { userId: 'u1' }, keptDraft: { send: (task) => task() },
      error: ref(''), busy: ref(false), saveError: ref(''), communityErrorText: () => '오류', emit: (name) => sent.push(name), router: { push: (to) => went.push(to) },
      draft: ref({ title: '러닝', intro: '', category: '운동', capacity: 50, deadline: '', visibility: 'public', joinPolicy: 'approval' }),
      communityClient: { create: async () => { if (fails) throw new Error('x'); return { id: 'c1' } } },
    }
    await extract(CREATE, 'create', state)()
    assert.deepEqual(sent, fails ? [] : ['close'])
    assert.equal(went.length, fails ? 0 : 1)
    assert.equal(state.saveError.value, fails ? '오류' : '')
    assert.equal(state.busy.value, false)
  }
})

test('새 글 작성: 저장 중에는 닫지 않고 본문을 잠그며, 종류 선택은 본문 맨 위에 있다', () => {
  const b = block(COMPOSER)
  const tag = tagOf(b)
  assert.ok(tag.includes(' :dirty="!locked && unsaved()"'), tag)
  assert.ok(tag.includes(' :locked="locked"') && tag.includes(' @close="close"'), tag)
  assert.match(read(COMPOSER), /const locked = computed\(\(\) => saving\.state\.status === 'saving'\)/)
  const composer = ref(true), locked = ref(true)
  let dropped = 0
  const close = extract(COMPOSER, 'close', { locked, composer, keptDraft: { discard() { dropped++ } } })
  close()
  assert.deepEqual([composer.value, dropped], [true, 0])
  locked.value = false
  close()
  assert.deepEqual([composer.value, dropped], [false, 1])
  const footer = footerOf(b)
  assert.match(footer, /:disabled="locked" @click="close"/)
  assert.match(footer, /<TbButton variant="primary" type="submit" :form="formId" :disabled="!!error" :loading="locked">/)
  const body = bodyOf(b)
  assert.doesNotMatch(b, /#toolbar/)
  assert.ok(body.indexOf('class="composer-kind-select"') > 0 && body.indexOf('class="composer-kind-select"') < body.indexOf('<form'))
  // 종류를 바꾸면 본문을 맨 위로 올린다
  assert.match(read(COMPOSER), /closest\('\.tb-modal-body'\)\?\.scrollTo\(\{ top: 0 \}\)/)
})

// 새 글 작성의 작성 중 기준을 꺼내 돌린다. pristine은 화면의 let 변수라 함수들과 같은 자리에 둔다
function composerState({ seed = '' } = {}) {
  const code = read(COMPOSER)
  const comparable = code.match(/^const comparable = .*$/m)?.[0]
  assert.ok(comparable, 'comparable')
  const fresh = () => ({ title: '', body: '', attendeeIds: [], notifyDays: [1] })
  const drafts = { '메모': fresh(), '회고': { ...fresh(), date: '2026-12-20', body: '처음' } }
  const draft = ref(drafts['회고'])
  const latest = { id: '2026-12-20', body: '서버 내용', version: 2 }
  const saved = []
  const make = new Function('drafts', 'draft', 'reviewConflict', 'saving', 'composerSeed', 'save', 'pristine',
    `${comparable}\n${fn(COMPOSER, 'unsaved')}\n${fn(COMPOSER, 'keepMyReview')}\n${fn(COMPOSER, 'useLatestReview')}\nreturn { unsaved, keepMyReview, useLatestReview, baseline: () => pristine }`)
  const api = make(drafts, draft, ref(latest), { reset() {} }, ref(seed), () => saved.push(1), JSON.stringify(drafts))
  return { ...api, drafts, saved }
}

test('새 글 작성: 쓴 것이 있을 때만 작성 중이고, 껐다 켜 순서만 바뀐 참석자·알림 시점은 고친 것이 아니다', () => {
  const state = composerState()
  assert.equal(state.unsaved(), false)
  state.drafts['메모'].notifyDays = [3, 1]
  assert.equal(state.unsaved(), true)
  state.drafts['메모'].notifyDays = [1]
  state.drafts['메모'].title = '쓴 글'
  assert.equal(state.unsaved(), true)

  const order = composerState()
  order.drafts['메모'].attendeeIds.push('a', 'b')
  const base = JSON.stringify(order.drafts)
  const make = new Function('drafts', 'composerSeed', 'pristine', `${read(COMPOSER).match(/^const comparable = .*$/m)[0]}\n${fn(COMPOSER, 'unsaved')}\nreturn unsaved`)
  order.drafts['메모'].attendeeIds.reverse()
  assert.equal(make(order.drafts, ref(''), base)(), false)
})

test('새 글 작성: 빠른 기록에서 넘겨 온 글은 창에만 남아 있어 닫기 전에 묻는다', () => {
  assert.equal(composerState({ seed: '내일 치과' }).unsaved(), true)
})

test('새 글 작성: 서버 회고를 쓰면 회고만 기준을 다시 잡고, 다른 종류에 쓴 글은 작성 중으로 남는다', () => {
  const state = composerState()
  state.drafts['회고'].body = '내 입력'
  state.drafts['메모'].title = '따로 쓴 메모'
  state.useLatestReview()
  assert.equal(state.drafts['회고'].body, '서버 내용')
  assert.equal(state.unsaved(), true, '메모는 아직 작성 중')
  state.drafts['메모'].title = ''
  assert.equal(state.unsaved(), false)

  const mine = composerState()
  mine.drafts['회고'].body = '내 입력'
  const before = mine.baseline()
  mine.keepMyReview()
  assert.equal(mine.baseline(), before)
  assert.equal(mine.saved.length, 1)
})

test('.modal-card에 기대던 모양: 색 견본·참석자 검색·알림 시점 버튼은 작성 창이 직접 맡는다', () => {
  const code = read(COMPOSER)
  assert.match(code, /\.composer-swatch \{[^}]*width: var\(--hit-min\); height: var\(--hit-min\);/)
  assert.doesNotMatch(code, /type="color"/)
  assert.match(code, /\.composer-attendees input\[type=search\] \{ width: 100%; \}/)
  assert.match(code, /\.composer-fieldset \.day-picker \{ flex-wrap: wrap;/)
  assert.match(code, /\.composer-fieldset \.day-picker button \{ flex: 1; \}/)
  // TbModal의 맨 입력 규칙(font: inherit)을 받으면 둘러싼 13px 글자를 따라간다
  assert.match(code, /\.composer-kind-select select, \.composer-attendees input\[type=search\] \{ font-size: var\(--t-body-size\); font-weight: var\(--type-body-weight\); \}/)
})
