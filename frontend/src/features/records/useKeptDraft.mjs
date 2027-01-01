// 화면의 적던 입력을 만료 때 보관하고, 같은 계정으로 다시 로그인하면 채우는 화면용 도우미(DEC-341~343). 등록·채움·저장 결과를 여기서만 다룬다.
import { computed, effectScope, onScopeDispose, ref, watch, getCurrentInstance, onBeforeMount } from 'vue'
import { isNavigationFailure, NavigationFailureType, onBeforeRouteLeave, onBeforeRouteUpdate } from 'vue-router'
import { confirmState, tbConfirm } from '../../design-system/components/tbConfirm.js'
import { tr } from '../../store/locale'
import { uuid } from '../../utils/uuid.mjs'
import { ownSignOut, session } from '../auth/session.js'
import { changeKept, dropKept, goneKept, kept, keptAtEnd, keptEntries, openKept, registerKept, takeKept } from '../auth/keptDrafts.mjs'
import { saveResult } from './resend.mjs'

const DISCARD = '작성 중인 내용을 버릴까요?'
// "버릴까요?"를 묻는 사이 로그인이 끝나면 답을 받지 않는다. 끝난 뒤의 "버리기"는 보관분에 닿지 않아, 버렸다고 여긴 글이 다시 채워진다
effectScope(true).run(() => watch(() => session.userId, (userId) => { if (!userId && confirmState.opts?.title === tr(DISCARD)) confirmState.resolve?.(false) }, { flush: 'sync' }))

// 한 번의 이동에서 묻는 화면이 여럿이어도 한 번만 묻는다. to는 이동마다 새 객체다
let asked = { to: null, answer: false }
export async function mayLeave(to = {}) {
  if (asked.to !== to) asked = { to, answer: await tbConfirm({ tone: 'destructive', title: tr('작성 중인 내용을 버릴까요?'), description: tr('지금까지 입력한 내용은 저장되지 않아요.'), confirmLabel: tr('버리기') }) }
  return asked.answer
}
let pressed = 0
/** 보관한 글의 `열기`. 항목의 화면으로 옮긴 뒤에 채운다. 떠나는 화면이 버릴지 먼저 묻고, 옮기지 못했으면 열지 않는다. */
export async function openWaiting(key, router) {
  const path = openKept(key)
  if (!path) return
  const turn = ++pressed
  let stayed = true
  kept.moving = true
  try { stayed = isNavigationFailure(await router.push(path), NavigationFailureType.aborted | NavigationFailureType.cancelled) } finally {
    // 두 번 눌러 밀려난 앞의 이동은 뒤의 것이 이어 간다
    if (turn === pressed) { kept.moving = false; if (stayed) kept.opening = '' }
  }
}
/**
 * 수정 창 화면의 fill. rows에서 기록을 찾아 그때의 version으로 창을 열고(open) 적던 것을 넣는다.
 * 그사이 바뀌었으면 비교 화면(conflict)을 붙이고, 적던 칸이 최신 기록과 모두 같으면 이미 저장된 것이라 닫는다(close).
 */
/** 겹친 저장에서 고른 목록(참석자·태그). 내가 baseline에서 더하고 뺀 것만 latest에 얹어, 손대지 않은 것은 latest를 따른다. */
export const mergePicks = (baseline = [], mine = [], latest = []) => [...latest.filter((one) => mine.includes(one) || !baseline.includes(one)), ...mine.filter((one) => !baseline.includes(one) && !latest.includes(one))]
/** 겹친 저장의 "내 내용": 내가 안 고친 칸(base와 같은 칸)은 latest를 따른다. 보이는 비교 값과 다시 보내는 값이 같게 둘 다 이것을 쓴다. */
export const keepTouched = (mine, base, latest) => Object.fromEntries(Object.entries(mine).map(([key, value]) => [key, JSON.stringify(value) === JSON.stringify(base[key]) ? latest[key] : value]))
export function refillEditor({ data: { id, version, ...typed }, base }, { rows, open, draft, conflict, close }) {
  const latest = rows.find((row) => row.id === base.id)
  if (!latest) return 'gone'
  const changed = latest.version !== base.version
  if (changed) {
    open({ ...latest })
    // 비교 화면에 안 나오는 칸도 있어 줄이 아니라 칸으로 견준다
    if (sameText(draft.value, typed)) { close(); return 'saved' }
  }
  open({ ...latest, ...base })
  Object.assign(draft.value, typed)
  if (changed) conflict.value = { latest: { ...latest } }
  return true
}
/** 먼저 만들어진 기록이 다른 곳에서 바뀌었다(error.changed). 그 기록(made)의 수정으로 바꾸고 적던 것은 남긴다. 이어서 저장하면 비교한다. */
export function editMade(made, { kept: own, open, draft }) {
  const mine = { ...draft.value }
  own.discard()
  open(made)
  Object.assign(draft.value, mine)
}
/** 화면의 입력(data)이 보관한 것(entry.data)과 같은가. 보관할 때 뺀 칸은 견주지 않는다. */
const sameText = (data, saved) => Object.keys(saved).every((key) => JSON.stringify(data?.[key]) === JSON.stringify(saved[key]))

/**
 * name은 KEPT_FIELDS의 이름이다.
 * id()는 기록 ID, 새 입력이면 null, 편집 창이 닫혀 있으면 undefined다. 로그인한 채 창을 닫거나 다른 기록으로 옮기거나 적은 것을 되돌리면 보관한 것도 지운다. path()·label()은 항목의 주소와 제목이다.
 * read(slot)은 손대지 않았으면 null, 아니면 { data, base, sent }다. sent는 createResender의 pending이다.
 * ready()는 지금 계정의 불러오기가 끝났는가, fill(entry, slot)은 채웠으면 true, 기록이 지워졌으면 'gone', 최신 기록이 이미 보관한 것과 같으면 'saved'다. 창을 열어야 하면 fill이 연다.
 * slot은 이 새 입력의 임시 ID다. createResender의 자리로 쓴다. fill은 다른 글이 적힌 화면에서도 버리기를 고른 뒤에는 불리므로 모두 덮어 채운다.
 * clear()는 로그인이 끝나며 이 화면의 글을 보관했을 때 부른다. 다시 로그인하기 전에는 보이지 않게 화면의 글을 비운다.
 * guard가 참이면 나가기·새로 고침 확인을 달고, 'unload'면 새로 고침 확인만 단다. 'path'는 같은 화면에서 주소의 질의만 바뀔 때 묻지 않는다(탭을 옮겨도 입력이 남는 화면).
 */
export function useKeptDraft(name, { id, path, label, read, ready = () => true, fill, clear = () => {}, guard = false }) {
  // 새 입력은 창마다 다른 임시 ID로 구분한다. 보관한 새 입력을 채우면 그 ID를 이어받는다
  const draftId = ref(uuid()), restored = ref(false), maybeSaved = ref(false)
  // 키 없는 생성의 결과를 모르는가
  let sending = 0, unsure = false, filled = '', taken = '', left = '', dropped = '', owner = kept.account
  const key = computed(() => { const own = id(); return own === undefined ? '' : `${name}:${own ?? 'new:' + draftId.value}` })
  const typed = () => (key.value ? read(draftId.value) : null)
  const isNew = (entry) => entry.key.startsWith(`${name}:new:`)
  const mine = () => Boolean(kept.account) && kept.account === kept.userId

  function forget() {
    kept.filled = kept.filled.filter((item) => item !== filled)
    filled = ''
    restored.value = maybeSaved.value = unsure = false
  }
  const adopt = (entry) => { if (isNew(entry)) draftId.value = entry.key.slice(`${name}:new:`.length) }
  /** 다음에 적는 글은 새 입력이다. 앞 입력이 보관됐으면 다시 로그인할 때 찾게 그 키를 적어 둔다. */
  function renew() {
    const last = `${name}:new:${draftId.value}`
    if (kept.entries.some((entry) => entry.key === last)) left = last
    draftId.value = uuid()
    taken = ''
    unsure = false
  }
  function mark(entry) {
    filled = entry.key
    adopt(entry)
    if (!kept.filled.includes(entry.key)) kept.filled.push(entry.key)
    restored.value = true
    maybeSaved.value = unsure = Boolean(entry.maybeSaved)
    kept.opening = ''
  }
  function find() {
    const own = id(), rows = keptEntries().filter((entry) => !entry.gone && entry.key.startsWith(`${name}:`) && (own !== null || isNew(entry)))
    const chosen = rows.find((entry) => entry.key === kept.opening)
    if (own != null) return rows.find((entry) => entry.key === key.value)
    if (chosen) return chosen
    const exact = rows.find((entry) => entry.key === key.value) ?? rows.find((entry) => entry.key === left), here = rows.filter((entry) => entry.path === path())
    return exact ?? (here.length === 1 ? here[0] : undefined)
  }
  function restore() {
    if (filled && (!kept.account || (key.value && key.value !== filled) || !kept.entries.some((entry) => entry.key === filled))) forget()
    // 채운 화면에서는 `열기`로 고른 다른 항목만 본다
    if (!kept.account || !ready() || kept.moving || (filled && [filled, ''].includes(kept.opening))) return
    const found = find()
    if (filled && found?.key !== kept.opening) return
    const entry = found && takeKept(found.key)
    if (!entry) return
    const current = typed()
    if (current) {
      // 로그인이 끝나도 입력을 비우지 않은 화면이다. 다른 글을 적었으면 덮지 않는다
      if (sameText(current.data, entry.data)) mark(entry)
      else if (kept.opening === entry.key) void replace(entry, key.value)
      return
    }
    put(entry)
  }
  function put(entry) {
    if (filled) forget()
    // fill이 처음 요청을 slot에 되돌리므로 임시 ID부터 이어받는다
    const was = draftId.value
    adopt(entry)
    const result = fill(entry, draftId.value)
    if (result === true) return mark(entry)
    draftId.value = was
    if (result === 'saved') dropKept(entry.key)
    if (result === 'gone') goneKept(entry.key)
  }
  /** 다른 글을 적은 화면에서 `열기`를 골랐다. 지금 입력을 버릴지 묻고 채운다. */
  async function replace(entry, own) {
    kept.opening = ''
    // 옮기며 버리기로 한 바로 그 글이면 다시 묻지 않는다
    const agreed = JSON.stringify(typed().data) === dropped
    dropped = ''
    if (!agreed && !(await mayLeave({}))) return
    if (key.value === own && ready() && takeKept(entry.key)) put(entry)
  }
  watch([() => kept.account, () => Boolean(ready()), key, () => kept.opening, () => kept.moving, () => kept.entries.map((entry) => entry.key).join()], restore)
  // 화면의 준비가 모두 끝난 뒤에 채운다. fill이 아직 만들지 않은 값을 읽지 않는다
  if (getCurrentInstance()) onBeforeMount(restore)
  else restore()

  // 로그인이 끝나 비워진 화면과 다른 계정이 들어온 화면의 다음 글은 앞 입력과 다른 기록이다
  watch([() => kept.account, () => Boolean(typed())], ([account, any], [before, was]) => {
    if ((!account && !any) || (account && owner && account !== owner)) {
      renew()
      // 로그인 전에 이어 적어 남아 있던 앞 계정의 글이다
      if (account && any) clear()
    }
    // 로그인한 채 적은 것이 없어졌다. 최신 내용을 골랐거나 되돌린 것이라 채울 것이 없다
    else if (account && account === before && was && !any) drop()
    if (account) owner = account
  })

  // 로그인이 끝난 뒤 비우지 않은 화면의 글은 여기서 보관한 항목과 같은 입력이다. 채운 것과 같이 저장·버리기에서 지운다
  watch([() => kept.account, key], ([account, own], [before, last]) => {
    // 로그인한 채 편집 창이 닫혔다. 저장했거나 버린 것이라 보관한 것도 지운다
    if (account && account === before && last && !own) discard()
    // 로그인한 채 다른 기록으로 옮겼다. 저장하는 중이면 결과를 보고 지운다
    else if (account && account === before && own !== last && last === filled && !sending) drop()
    if (own !== last) taken = ''
    else if (!account && keptAtEnd(own)) { taken = own; clear() } else if (!account) taken = ''
  }, { flush: 'sync' })

  const source = {
    key: () => key.value, path, label,
    read() {
      const found = typed()
      return found && { ...found, maybeSaved: found.maybeSaved ?? (!found.sent && id() === null && (sending > 0 || unsure)) }
    },
  }
  const stop = registerKept(source)
  onScopeDispose(() => { stop(); forget() })

  function drop() {
    if (mine()) for (const each of new Set([filled, taken])) if (each) dropKept(each)
    forget()
  }
  function discard() {
    drop()
    draftId.value = uuid()
  }
  /**
   * 저장을 보낼 때 부르고, 끝나면 돌려받은 함수를 'saved'·'refused'·'unknown'으로 한 번 부른다. 화면이 사라진 뒤에도 불러야 한다. sent는 보내기 전의 pending이다.
   * 따로 보내는 글 여럿을 한 항목에 담는 화면은 left(data)를 준다. 보관한 data에서 이번에 보낸 글을 빼 돌려주고, 남은 것이 없으면 null이다.
   */
  function begin(sent = null, left = null) {
    // 보낸 뒤에 고친 글과 견주므로 사본을 둔다
    const account = kept.account, own = key.value, before = JSON.parse(JSON.stringify(source.read()?.data ?? null))
    const wasUnsure = unsure || Boolean(sent?.unsure), wasFilled = Boolean(own) && [filled, taken].includes(own)
    const prior = kept.entries.find((item) => item.key === own)
    let open = true
    sending++
    return (result) => {
      if (!open) return
      open = false
      sending--
      const entry = account && account === kept.userId ? kept.entries.find((item) => item.key === own) : null
      // 보낸 뒤에 보관됐으면 그 뒤에 더 고친 글일 수 있다
      const later = entry && entry !== prior
      if (result === 'saved' && left) {
        const rest = entry && left(JSON.parse(JSON.stringify(entry.data)))
        if (rest) changeKept(own, { data: rest, ...(later && !wasUnsure && { maybeSaved: false }) })
        else if (entry) dropKept(own)
      } else if (result === 'saved') {
        if (entry && (later ? sameText(before, entry.data) : wasFilled)) dropKept(own)
        if (key.value === own || !key.value) { forget(); draftId.value = uuid() }
      } else if (result === 'refused') {
        if (later && !wasUnsure) changeKept(own, { sent: null, maybeSaved: false })
      } else if (key.value === own) unsure = true
    }
  }
  /** 키 없이 보내는 요청 하나를 begin()으로 감싼다. 답과 오류는 그대로 돌려준다. */
  async function send(task, left) {
    const finish = begin(null, left)
    try {
      const made = await task()
      finish('saved')
      return made
    } catch (error) { finish(saveResult(error)); throw error }
  }
  /** 지금 적힌 것이 끝난 로그인에서 보관한 것과 같거나 적힌 것이 없는가. 그 뒤에 이어 적었으면 아니다. */
  function wasKept() {
    if (kept.account) return false
    const found = typed()
    return !found || (keptAtEnd(key.value) && sameText(found.data, kept.entries.find((entry) => entry.key === key.value).data))
  }

  if (guard) {
    // 이 창에서 로그아웃해 떠날 때는 단추를 누를 때 이미 물었다. ownSignOut은 계정이 바뀌는 순간에만 켜져 있다
    let signedOut = false
    watch(() => session.userId, () => { signedOut = ownSignOut.active }, { flush: 'sync' })
    const dirty = () => Boolean(typed()) && !signedOut && !wasKept()
    const leave = async (to) => {
      if (!dirty()) return true
      if (!(await mayLeave(to))) return false
      if (kept.moving) dropped = JSON.stringify(typed()?.data)
      discard()
      return true
    }
    if (guard !== 'unload') {
      onBeforeRouteLeave(leave)
      // 주소의 # 뒤만 바뀌면 입력은 그대로다. 질의는 기록을 고르는 화면이 있어 묻는다
      if (guard !== 'path') onBeforeRouteUpdate((to, from) => to.fullPath.split('#')[0] === from.fullPath.split('#')[0] || leave(to))
    }
    const unload = (event) => {
      if (!dirty()) return
      event.preventDefault()
      event.returnValue = true
    }
    globalThis.window?.addEventListener?.('beforeunload', unload)
    onScopeDispose(() => globalThis.window?.removeEventListener?.('beforeunload', unload))
  }
  return { slot: draftId, path, typed, restored, maybeSaved, begin, send, discard, wasKept }
}
