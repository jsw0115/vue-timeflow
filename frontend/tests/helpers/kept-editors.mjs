// 수정 창이 있는 화면에 같은 시험을 돌린다: 만료 뒤 다시 채우기, 비교, 지워진 기록, 버리기, 새 기록의 재전송(DEC-339·341~343).
import test from 'node:test'
import assert from 'node:assert/strict'
import { KEPT_FIELDS } from '../../src/features/auth/keptDrafts.mjs'
import { clean, entries, expire, keys, login, open, refresh, reset, server, settle } from './kept.mjs'

const plain = (value) => JSON.parse(JSON.stringify(value))
const shown = (draft, typed) => plain(Object.fromEntries(Object.keys(typed).map((key) => [key, draft[key]])))

/**
 * spec: { name, label, file, url, props, lists(), list, on, key, edit(vm), draft(vm), typed, save, opened(vm), conflict(vm), close, latest, theirs,
 *   kept: 안내를 든 변수 이름, hidden: 표에는 있고 draft에는 없는 칸, create: { open(vm), typed, keyed, retitle } }
 * lists()는 서버 목록, list는 이 기록의 주소, edit는 첫 기록의 수정 창을 여는 함수, theirs는 다른 기기의 변경, latest는 최신 내용 쓰기다.
 */
export function editorTests(spec) {
  const { label, file, url, list, typed } = spec
  const draft = spec.draft ?? ((vm) => vm.draft), conflict = spec.conflict ?? ((vm) => vm.conflict), notice = (vm) => vm[spec.kept ?? 'keptDraft']
  const show = async () => { const screen = await open(file, url, { props: spec.props }); await settle(); return screen }
  const prepare = async () => { await reset(); server.lists = spec.lists(); server.on = spec.on?.() ?? {}; await login() }
  const put = () => server.writes('PUT', list)

  if (spec.edit) {
    test(`${label}: 모든 칸을 다시 채우고 옛 version으로 저장하며, 그사이 바뀌었으면 비교한다`, async () => {
      for (const changed of [false, true]) {
        await prepare()
        let screen = await show()
        const id = server.lists[list][0].id, version = server.lists[list][0].version
        await spec.edit(screen.vm)
        // 창에 칸을 더하고 표나 시험에 넣지 않으면 여기서 실패한다
        const fields = KEPT_FIELDS[spec.name].filter((key) => !(spec.hidden ?? []).includes(key)).sort()
        assert.deepEqual(Object.keys(typed).sort(), fields)
        assert.deepEqual(Object.keys(draft(screen.vm)).filter((key) => !fields.includes(key) && !['id', 'version'].includes(key)), [])
        Object.assign(draft(screen.vm), plain(typed))
        await settle()
        assert.equal(screen.blocksUnload(), true)
        await expire()
        assert.deepEqual([spec.opened(screen.vm), keys(), await screen.go('/login')], [false, [`${spec.name}:${id}`], false])
        assert.equal(JSON.stringify(draft(screen.vm) ?? '').includes(typed.title), false, '로그인하기 전에는 보이지 않는다')
        clean()
        if (changed) server.change(list, id, spec.theirs)
        refresh(); await login()
        screen = await show()
        assert.equal(spec.opened(screen.vm), true)
        assert.deepEqual(shown(draft(screen.vm), typed), plain(typed))
        assert.deepEqual([Boolean(conflict(screen.vm)), notice(screen.vm).restored.value, screen.blocksUnload(), put().length], [changed, true, true, 0])
        if (changed) {
          // 고르기 전에 다시 만료돼도 비교할 version을 잃지 않는다
          await expire(); refresh(); await login()
          screen = await show()
          assert.deepEqual([shown(draft(screen.vm), typed), Boolean(conflict(screen.vm)), put().length], [plain(typed), true, 0])
        }
        if (changed) { (spec.latest ?? ((vm) => vm.useLatest()))(screen.vm); await settle(); assert.deepEqual(keys(), []); continue }
        await screen.vm[spec.save](); await settle()
        assert.deepEqual([put()[0].body.version, server.lists[list].find((row) => row.id === id).title, spec.opened(screen.vm), keys()], [version, typed.title, false, []])
      }
    })
    test(`${label}: 지워진 기록이면 표시만 하고, 나가기 확인의 버리기와 창 닫기는 보관한 것도 지운다`, async () => {
      for (const way of ['gone', 'leave', 'close']) {
        await prepare()
        const screen = await show()
        await spec.edit(screen.vm)
        Object.assign(draft(screen.vm), { title: typed.title })
        await expire()
        if (way === 'gone') server.lists[list] = server.lists[list].slice(1)
        await login()
        if (way === 'gone') { assert.deepEqual([spec.opened(screen.vm), entries().map((entry) => entry.gone)], [false, [true]]); continue }
        assert.equal(keys().length, 1)
        if (way === 'close') { screen.vm[spec.close](); await settle() }
        else {
          assert.deepEqual([await screen.go('/more'), keys().length], [true, 1])
          assert.equal(await screen.go('/more', true), true)
        }
        assert.deepEqual(keys(), [], way)
      }
    })
  }

  if (!spec.create) return
  const { keyed } = spec.create, filled = spec.create.typed ?? typed
  const lose = async () => {
    await prepare()
    const screen = await show(), before = server.lists[list].length
    await spec.create.open(screen.vm)
    Object.assign(draft(screen.vm), plain(filled))
    server.breaks = 1
    await screen.vm[spec.save](); await settle()
    assert.deepEqual([spec.opened(screen.vm), server.lists[list].length], [true, before + 1])
    return { screen, before }
  }
  test(`${label}: 답을 잃은 새 기록은 ${keyed ? '만료 뒤에도 처음 키로 다시 보내 하나만 생긴다' : '이미 저장됐을 수 있다고 알린다'}`, async () => {
    let { screen, before } = await lose()
    await expire(); clean()
    refresh(); await login()
    screen = await show()
    assert.equal(spec.opened(screen.vm), true)
    assert.deepEqual(shown(draft(screen.vm), filled), plain(filled))
    assert.equal(notice(screen.vm).maybeSaved.value, !keyed)
    if (!keyed) return
    draft(screen.vm).title = '고친 이름'
    await screen.vm[spec.save](); await settle()
    const sent = server.writes('POST', list)
    assert.ok(sent[0].key)
    assert.deepEqual([sent.length, sent[1].key, sent[1].body], [2, sent[0].key, sent[0].body])
    assert.deepEqual([server.lists[list].length, server.lists[list].filter((row) => row.title === '고친 이름').length, spec.opened(screen.vm), keys()], [before + 1, 1, false, []])
  })
  if (keyed) test(`${label}: 먼저 만들어진 기록이 다른 곳에서 바뀌었으면 그 기록의 수정으로 바꿔 비교한다`, async () => {
    const { screen, before } = await lose()
    const made = server.lists[list].find((row) => row.title === filled.title)
    server.change(list, made.id, spec.theirs)
    draft(screen.vm).title = '고친 이름'
    await screen.vm[spec.save](); await settle()
    const now = server.lists[list].find((row) => row.id === made.id)
    assert.deepEqual([server.lists[list].length, now.title, draft(screen.vm).title, Boolean(conflict(screen.vm)), spec.opened(screen.vm)], [before + 1, { ...made, ...spec.theirs }.title, '고친 이름', true, true])
  })
}
