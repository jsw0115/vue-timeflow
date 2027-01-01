// D-Day 화면의 카드/표 보기 전환과 옛 표 화면 주소의 이동을 검사한다.
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRouter, createMemoryHistory } from 'vue-router'
import { h, nextTick } from 'vue'
import { startSsr, stopSsr, load, render, drawn } from './helpers/ssr.mjs'

const read = (path) => readFileSync(new URL('../src/' + path, import.meta.url), 'utf8')
let routes
before(async () => { await startSsr(); ({ routes } = await load('router/index.js')) })
after(stopSsr)

test('/events/dday goes to /dday?view=table and keeps its query', () => {
  const old = createRouter({ history: createMemoryHistory(), routes }).getRoutes().find((r) => r.path === '/events/dday')
  assert.deepEqual(old.redirect({ query: { new: '1' } }), { path: '/dday', query: { new: '1', view: 'table' } })
})

const count = (html, re) => (html.match(re) ?? []).length

test('view=table draws the table once: one storage note, one switch, one new button', async () => {
  const html = await render('views/home/DdayView.vue', {}, '/dday?view=table')
  const cards = await render('views/home/DdayView.vue', {}, '/dday')
  assert.match(html, /class="card list"/)
  assert.doesNotMatch(html, /class="metrics"/)
  for (const re of [/class="page-tools"/g, /role="radiogroup"/g]) assert.equal(count(html, re), 1, String(re))
  assert.equal(count(html, /storage-note/g), count(cards, /storage-note/g), '저장 위치 안내는 한 벌이다')
})

test('any other view value draws cards', async () => {
  for (const url of ['/dday', '/dday?view=cards', '/dday?view=x']) {
    const html = await render('views/home/DdayView.vue', {}, url)
    assert.match(html, /class="metrics"/, url)
    assert.doesNotMatch(html, /class="card list"/, url)
    assert.match(html, /role="radiogroup" aria-label="D-Day 보기"/, url)
    assert.match(html, /aria-checked="true"[^>]*>카드</, url)
  }
})

test('the switch replaces the address and keeps other queries', async () => {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/dday', component: { render: () => null } }] })
  await router.push('/dday?x=1')
  const replaced = []
  const replace = router.replace
  router.replace = (to) => { replaced.push(to); return replace(to) }
  let change
  const TbSegmented = { inheritAttrs: false, emits: ['update:modelValue'], setup: (_, { emit }) => { change = (v) => emit('update:modelValue', v); return () => h('i') } }
  const previous = globalThis.document
  let focused = 0
  globalThis.document = { body: {}, activeElement: null, querySelector: () => ({ focus: () => { focused += 1 } }) }
  document.activeElement = document.body
  try {
    const view = await drawn('views/home/DdayView.vue', {}, { TbSegmented, DdayManageView: { render() { return this.$slots.default?.() } }, PageActions: { render: () => null }, StorageNote: { render: () => null }, ListLoadState: { render: () => null }, AppIcon: { render: () => null }, RouterLink: { render: () => null } }, [router])
    const settle = async () => { await new Promise((done) => setTimeout(done, 0)); await nextTick() }
    change('table'); await settle()
    assert.deepEqual(router.currentRoute.value.query, { x: '1', view: 'table' })
    change('cards'); await settle()
    assert.deepEqual(router.currentRoute.value.query, { x: '1' })
    assert.equal(replaced.length, 2, '전환은 history를 쌓지 않는다')
    assert.equal(focused, 2, '전환 단추가 다시 그려지면 고른 단추로 포커스를 돌린다')
    view.app.unmount()
  } finally { globalThis.document = previous }
})

test('the table keeps search, category filter, pin, detail, delete and new', () => {
  const table = read('views/events/DdayManageView.vue')
  for (const re of [/<ListFilterBar/, /v-model:filters="filters"/, /togglePin\(d\)/, /router\.push\('\/dday\/' \+ d\.id\)/, /remove\(d\)/, /@click="openModal"/]) assert.match(table, re)
})

test('the old link and sentence are gone', () => {
  const both = read('views/home/DdayView.vue') + read('views/events/DdayManageView.vue') + read('features/i18n/dictionary.mjs')
  assert.doesNotMatch(both, /표로 관리|D-Day 화면과 같은 목록이에요/)
  assert.doesNotMatch(read('App.vue'), /\/events\/dday/)
  assert.match(read('data/screens.js'), /id: 'EVT-004'[^\n]*existingPath: '\/dday\?view=table'/)
})
