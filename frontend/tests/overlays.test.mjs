// 겹쳐 뜨는 화면(대화상자·패널)의 iOS 14 대체, 겹침 스택, 단축키, App.vue 경로 비교·떠 있는 채팅 제거를 검사한다(T4c).
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { registerOverlay, closeTopOverlay, hasOpenOverlay } from '../src/composables/useOverlayFocus.js'
import { shortcutFor } from '../src/shell/shortcuts.mjs'

const src = fileURLToPath(new URL('../src/', import.meta.url))
const read = file => readFileSync(path.join(src, file), 'utf8')

test('Modal은 <dialog>·showModal 없이 role=dialog·aria-modal·useOverlayFocus를 쓴다(iOS 14)', () => {
  const m = read('components/Modal.vue')
  assert.doesNotMatch(m, /<dialog|showModal/); assert.match(m, /role="dialog"/); assert.match(m, /aria-modal="true"/); assert.match(m, /useOverlayFocus\(/)
  assert.match(m, /class="app-dialog"/); assert.doesNotMatch(m.replace(/@supports[\s\S]*?\}\s*\}/g, ''), /100dvh/)
  assert.doesNotMatch(m, /::backdrop/)
  // 스크림을 누르기 시작했을 때만 닫는다(글을 고르다 밖에서 손을 떼도 작성 중인 내용이 닫히지 않게)
  assert.match(m, /class="app-dialog-scrim"[^>]*@pointerdown/)
})
test('겹침 스택: 맨 위부터 닫고, 비면 false', () => {
  const calls = []; const offA = registerOverlay(() => calls.push('a')); const offB = registerOverlay(() => calls.push('b'))
  assert.equal(hasOpenOverlay(), true)
  assert.equal(closeTopOverlay(), true); assert.deepEqual(calls, ['b']); offB(); offA(); assert.equal(closeTopOverlay(), false)
  assert.equal(hasOpenOverlay(), false)
})
test('겹침 스택: 아래 겹침을 먼저 빼도 맨 위가 그대로 맨 위다', () => {
  const calls = []; const offA = registerOverlay(() => calls.push('a')); const offB = registerOverlay(() => calls.push('b'))
  offA(); offA()
  assert.equal(closeTopOverlay(), true); assert.deepEqual(calls, ['b'])
  offB(); assert.equal(closeTopOverlay(), false)
})
test('경로 이동으로 언마운트돼도 aria-hidden과 스택을 푼다', () => {
  const s = read('composables/useOverlayFocus.js')
  assert.match(s, /onScopeDispose\(\s*release\s*\)/); assert.match(s, /function release\(\)[\s\S]*restore\?\.\(\)[\s\S]*unregister\?\.\(\)/)
})
test('단축키', () => {
  const body = { tagName: 'BODY' }
  assert.equal(shortcutFor({ key: '/', target: body }), 'search'); assert.equal(shortcutFor({ key: 'k', metaKey: true, target: body }), 'search')
  assert.equal(shortcutFor({ key: 'N', target: body }), 'create'); assert.equal(shortcutFor({ key: 'r', target: body }), 'record')
  assert.equal(shortcutFor({ key: 'n', isComposing: true, target: body }), null); assert.equal(shortcutFor({ key: 'n', ctrlKey: true, target: body }), null)
  assert.equal(shortcutFor({ key: 'n', target: { tagName: 'INPUT' } }), null); assert.equal(shortcutFor({ key: '/', target: { isContentEditable: true } }), null)
})
test('단축키: Ctrl+K도 검색, 그 밖의 수식키·입력 칸·한글 자모', () => {
  const body = { tagName: 'BODY' }
  assert.equal(shortcutFor({ key: 'k', ctrlKey: true, target: body }), 'search')
  assert.equal(shortcutFor({ key: 'K', metaKey: true, target: body }), 'search')
  assert.equal(shortcutFor({ key: 'k', metaKey: true, altKey: true, target: body }), null)
  assert.equal(shortcutFor({ key: 'k', target: body }), null)
  assert.equal(shortcutFor({ key: 'r', metaKey: true, target: body }), null)
  assert.equal(shortcutFor({ key: '/', altKey: true, target: body }), null)
  for (const tagName of ['INPUT', 'TEXTAREA', 'SELECT']) assert.equal(shortcutFor({ key: 'k', metaKey: true, target: { tagName } }), null)
  // 한글 입력 상태에서는 key가 자모로 온다. 같은 자리 글쇠(code)로 본다
  assert.equal(shortcutFor({ key: 'ㅜ', code: 'KeyN', target: body }), 'create')
  assert.equal(shortcutFor({ key: 'ㄱ', code: 'KeyR', target: body }), 'record')
  assert.equal(shortcutFor({ key: 'ㅜ', code: 'KeyN', target: { tagName: 'INPUT' } }), null)
  assert.equal(shortcutFor({ key: 'x', code: 'KeyN', target: body }), null)
})
test('App.vue: route.name 비교 0, 떠 있는 채팅 0, data-pointer 설정', () => {
  const a = read('App.vue'); assert.doesNotMatch(a, /route\.name\s*===/); assert.doesNotMatch(a, /FloatingChat/); assert.match(a, /dataset\.pointer = /)
  assert.ok(!existsSync(src + 'features/chat/components/FloatingChat.vue')); assert.doesNotMatch(read('features/i18n/messages.mjs'), /chatCallout/)
  assert.doesNotMatch(read('features/chat/styles/chat.css'), /\.floating-chat/)
})
test('App.vue: /chat에서도 화면(router-view)을 그린다', () => {
  const a = read('App.vue')
  assert.match(a, /<router-view \/>\s*<\/main>/); assert.doesNotMatch(a, /<router-view v-else/)
})
test('App.vue 단축키는 겹침이 열려 있으면 쓰지 않고, 처리한 키만 기본 동작을 막는다', () => {
  const a = read('App.vue')
  assert.match(a, /shortcutFor\(/); assert.match(a, /hasOpenOverlay\(\)/)
  assert.match(a, /e\.repeat/); assert.match(a, /preventDefault\(\)/)
  // SSR에서 window·document를 건드리지 않도록 마운트 뒤에 단다
  assert.match(a, /onMounted\(\(\) => \{[\s\S]*addEventListener\('keydown'/)
})
