// Modal.vue → TbModal 첫 묶음 7곳: 호출 수, 닫기 확인, 누른 순간의 값으로 저장, 저장 중 닫기 막기를 검사한다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { EN } from '../src/features/i18n/dictionary.mjs'

const src = fileURLToPath(new URL('../src/', import.meta.url))
const read = (file) => readFileSync(src + file, 'utf8')
const vueFiles = readdirSync(src, { recursive: true }).filter((f) => f.endsWith('.vue'))
// 전체 호출 수는 tb-modal-batch2.test.mjs가 본다
const uses = (tag) => vueFiles.flatMap((f) => (read(f).match(new RegExp(`<${tag}\\b`, 'g')) ?? []).map(() => f))

// 파일, 그 파일에 남는 Modal 수, TbModal의 v-if
const BATCH = [
  ['features/chat/views/ChatWorkspace.vue', 0, 'showPresence'],
  ['views/address/AddressBookView.vue', 0, 'inviteFor'],
  ['views/focus/CoFocusView.vue', 0, 'showCreate'],
  ['views/money/MoneyLogView.vue', 0, 'showIntegration'],
  ['views/settings/SettingsProfileView.vue', 0, 'showPassword'],
  ['views/share/SharedFilesView.vue', 0, 'showBulk'],
  ['views/work/CareerDocsView.vue', 0, 'generating'],
]
const block = (file, open) => read(file).match(new RegExp(`<TbModal v-if="${open}"[\\s\\S]*?</TbModal>`))?.[0] ?? ''

test('첫 묶음 7곳은 TbModal이고 발 버튼은 TbButton이다', () => {
  for (const [file, left, open] of BATCH) {
    const code = read(file)
    assert.equal(uses('Modal').filter((f) => f === file).length, left, file)
    assert.equal(code.includes("/Modal.vue'"), left > 0, file + ' import')
    const b = block(file, open)
    assert.ok(b, file + ' ' + open)
    assert.match(b, /@close="/, file)
    assert.match(b, /<template #footer>/, file)
    assert.doesNotMatch(b.slice(b.indexOf('<template #footer>')), /<button\b/, file + ' 발 버튼')
  }
})

test('TbModal: role=dialog, 겹침 포커스, 크기 셋, 좁은 화면 전체 화면, iOS 14', () => {
  const file = 'design-system/components/TbModal.vue'
  assert.ok(existsSync(src + file))
  const m = read(file)
  assert.match(m, /role="dialog"/); assert.match(m, /aria-modal="true"/); assert.match(m, /useOverlayFocus\(/)
  assert.doesNotMatch(m, /<dialog|showModal|data-initial-focus/) // autofocus 입력이 처음 포커스를 갖는다
  for (const size of ['sm', 'md', 'lg']) assert.match(m, new RegExp(`data-size="${size}"`))
  assert.match(m, /@media \(max-width: 599\.98px\)/)
  assert.match(m, /@pointerdown/)
  assert.doesNotMatch(m.replace(/@supports[\s\S]*?\}\s*\}/g, ''), /100dvh/) // dvh는 @supports 안에서만(Safari 15.4 전)
  // TbDialog와 같은 진입 모션, 동작 줄이기면 투명도만
  assert.match(m, /animation: tb-modal-in var\(--dur-enter\)/)
  assert.match(m, /prefers-reduced-motion: reduce\) \{\s*\.tb-modal \{ animation-name: tb-modal-fade; \}/)
  assert.match(m, /:root\[data-reduce-motion="on"\] \.tb-modal \{ animation-name: tb-modal-fade; \}/)
  assert.match(m, /\.tb-modal-body textarea \{ padding:/)
  // 파일 입력의 고유 폭이 320px에서 본문을 넘기지 않게
  assert.match(m, /\.tb-modal-body input\[type=file\] \{ max-width: 100%; min-height: var\(--hit-min\); \}/)
})

test('닫기 확인: 입력이 없으면 바로, 있으면 버리기를 눌렀을 때만 닫는다', async () => {
  const { closeGuard } = await import('../src/design-system/components/closeGuard.js')
  let closed = 0, asked = 0, dirty = false, answer = false
  const guard = closeGuard({ isDirty: () => dirty, ask: async () => { asked++; return answer }, close: () => closed++ })
  await guard.request(); assert.deepEqual([asked, closed], [0, 1])
  dirty = true
  await guard.request(); assert.deepEqual([asked, closed], [1, 1])
  answer = true
  await guard.request(); assert.deepEqual([asked, closed], [2, 2])
})

test('닫기 확인: 묻는 중의 두 번째 요청과, 묻는 사이 사라진 창은 닫지 않는다', async () => {
  const { closeGuard } = await import('../src/design-system/components/closeGuard.js')
  let closed = 0, asked = 0, answer
  const guard = closeGuard({ isDirty: () => true, ask: () => { asked++; return new Promise((r) => { answer = r }) }, close: () => closed++ })
  const first = guard.request(); await guard.request()
  assert.equal(asked, 1)
  guard.dispose(); answer(true); await first
  assert.equal(closed, 0)
})

test('작성 중 닫기 확인은 입력이 있는 두 창에만 건다', () => {
  assert.match(block('views/focus/CoFocusView.vue', 'showCreate'), /:dirty="/)
  assert.match(block('views/settings/SettingsProfileView.vue', 'showPassword'), /:dirty="/)
  assert.equal(BATCH.filter(([f, , o]) => block(f, o).includes(':dirty=')).length, 2)
  // 버리면 다음에 열 때 남아 있지 않다
  assert.match(read('views/focus/CoFocusView.vue'), /function closeCreate\(\) \{[\s\S]*?newRoomTitle\.value = ''/)
})

test('일괄 기간: 누른 순간의 기간을 쓰고, 저장 중에는 닫지 않는다', () => {
  const view = read('views/share/SharedFilesView.vue')
  const apply = view.match(/async function applyBulk\(\) \{[\s\S]*?\n\}/)[0]
  assert.match(apply, /const days = bulkDays\.value/)
  assert.equal((apply.match(/bulkDays\.value/g) ?? []).length, 1)
  const b = block('views/share/SharedFilesView.vue', 'showBulk')
  assert.match(b, /@close="closeBulk"/)
  assert.match(view, /function closeBulk\(\) \{\s*if \(busy\.value !== 'bulk'\) showBulk\.value = false/)
  assert.match(b, /:disabled="busy === 'bulk'"[^>]*@click="closeBulk"/)
})

test('새 문구는 영어 사전에 있다', () => {
  for (const key of ['작성 중인 내용을 버릴까요?', '지금까지 입력한 내용은 저장되지 않아요.', '버리기']) assert.ok(EN[key], key)
})

test('리뷰 반영: 저장 중 표시·프리셋 잠금, 스크림 포커스 유지, 빠진 전역 입력 모양', () => {
  const b = block('views/share/SharedFilesView.vue', 'showBulk')
  // aria-busy를 직접 넘기면 TbButton이 글자를 숨기고 진행 표시도 안 그린다. loading prop을 쓴다
  assert.match(b, /:loading="busy === 'bulk'"/); assert.doesNotMatch(b, /:aria-busy=/)
  assert.match(b, /v-for="p in RETENTION_PRESETS"[^>]*:disabled="busy === 'bulk'"/)
  const m = read('design-system/components/TbModal.vue')
  assert.match(m, /class="tb-modal-scrim" @mousedown\.self\.prevent/)
  assert.match(m, /\.tb-modal-body input\[type=checkbox\] \{[^}]*width: var\(--sp-20\)/)
  assert.match(m, /\.tb-modal-body textarea \{[^}]*max-width: 100%; resize: vertical;/)
  assert.doesNotMatch(m, /뒤로 가기 때 먼저 묻는다/)
})
