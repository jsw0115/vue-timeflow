// 화면의 적던 입력을 만료 때 보관하고, 같은 계정으로 다시 로그인하면 채우는 화면용 도우미(DEC-341~343). 등록·채움·저장 결과를 여기서만 다룬다.
import { computed, onScopeDispose, ref, watch } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate } from 'vue-router'
import { tbConfirm } from '../../design-system/components/tbConfirm.js'
import { tr } from '../../store/locale'
import { uuid } from '../../utils/uuid.mjs'
import { ownSignOut, session } from '../auth/session.js'
import { changeKept, dropKept, kept, keptAtEnd, keptEntries, registerKept, takeKept } from '../auth/keptDrafts.mjs'

// 한 번의 이동에서 도우미가 여럿이어도 한 번만 묻는다. to는 이동마다 새 객체다
let asked = { to: null, answer: false }
async function mayLeave(to) {
  if (asked.to !== to) asked = { to, answer: await tbConfirm({ tone: 'destructive', title: tr('작성 중인 내용을 버릴까요?'), description: tr('지금까지 입력한 내용은 저장되지 않아요.'), confirmLabel: tr('버리기') }) }
  return asked.answer
}
/** 화면의 입력(data)이 보관한 것(entry.data)과 같은가. 보관할 때 뺀 칸은 견주지 않는다. */
const sameText = (data, saved) => Object.keys(saved).every((key) => JSON.stringify(data?.[key]) === JSON.stringify(saved[key]))

/**
 * name은 KEPT_FIELDS의 이름이다.
 * id()는 기록 ID, 새 입력이면 null, 편집 창이 닫혀 있으면 undefined다. path()·label()은 항목의 주소와 제목이다.
 * read()는 손대지 않았으면 null, 아니면 { data, base, sent }다. sent는 createResender의 pending이다.
 * ready()는 지금 계정의 불러오기가 끝났는가, fill(entry)은 채웠으면 true, 기록이 지워졌으면 'gone'이다. 창을 열어야 하면 fill이 연다.
 * guard가 참이면 나가기·새로 고침 확인을 단다.
 */
export function useKeptDraft(name, { id, path, label, read, ready = () => true, fill, guard = false }) {
  // 새 입력은 창마다 다른 임시 ID로 구분한다. 보관한 새 입력을 채우면 그 ID를 이어받는다
  const draftId = ref(uuid()), restored = ref(false), maybeSaved = ref(false)
  // 키 없는 생성의 결과를 모르는가
  let sending = 0, unsure = false, filled = ''
  const key = computed(() => { const own = id(); return own === undefined ? '' : `${name}:${own ?? 'new:' + draftId.value}` })
  const isNew = (entry) => entry.key.startsWith(`${name}:new:`)

  function forget() {
    kept.filled = kept.filled.filter((item) => item !== filled)
    filled = ''
    restored.value = maybeSaved.value = unsure = false
  }
  function mark(entry) {
    filled = entry.key
    if (isNew(entry)) draftId.value = entry.key.slice(`${name}:new:`.length)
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
    const exact = rows.find((entry) => entry.key === key.value), here = rows.filter((entry) => entry.path === path())
    return exact ?? (here.length === 1 ? here[0] : undefined)
  }
  function restore() {
    if (filled && (!kept.account || (key.value && key.value !== filled) || !kept.entries.some((entry) => entry.key === filled))) forget()
    if (filled || !kept.account || !ready()) return
    const found = find(), entry = found && takeKept(found.key)
    if (!entry) return
    const current = key.value ? read() : null
    if (current) {
      // 로그인이 끝나도 입력을 비우지 않은 화면이다. 다른 글을 적었으면 덮지 않는다
      if (sameText(current.data, entry.data)) mark(entry)
      else if (kept.opening === entry.key) kept.opening = ''
      return
    }
    const result = fill(entry)
    if (result === true) mark(entry)
    else if (result === 'gone') { changeKept(entry.key, { gone: true }); kept.opening = '' }
  }
  watch([() => kept.account, () => Boolean(ready()), key, () => kept.opening, () => kept.entries.map((entry) => entry.key).join()], restore, { immediate: true })

  const source = {
    key: () => key.value, path, label,
    read() {
      const found = key.value ? read() : null
      return found && { ...found, maybeSaved: found.maybeSaved ?? (!found.sent && id() === null && (sending > 0 || unsure)) }
    },
  }
  const stop = registerKept(source)
  onScopeDispose(() => { stop(); forget() })

  function discard() {
    for (const each of new Set([key.value, filled])) if (each) dropKept(each)
    forget()
    draftId.value = uuid()
  }
  /** 저장을 보낼 때 부르고, 끝나면 돌려받은 함수를 'saved'·'refused'·'unknown'으로 한 번 부른다. 화면이 사라진 뒤에도 불러야 한다. sent는 보내기 전의 pending이다. */
  function begin(sent = null) {
    const account = kept.account, at = Date.now(), own = key.value, before = source.read()
    const wasUnsure = unsure || Boolean(sent?.unsure)
    let open = true
    sending++
    return (result) => {
      if (!open) return
      open = false
      sending--
      const entry = account && account === kept.userId ? kept.entries.find((item) => item.key === own) : null
      // 보낸 뒤에 보관됐으면 그 뒤에 더 고친 글일 수 있다
      const later = entry && entry.at >= at
      if (result === 'saved') {
        if (entry && (!later || sameText(before?.data, entry.data))) dropKept(own)
        if (key.value === own || !key.value) { forget(); draftId.value = uuid() }
      } else if (result === 'refused') {
        if (later && !wasUnsure) changeKept(own, { sent: null, maybeSaved: false })
      } else unsure = true
    }
  }
  const wasKept = () => keptAtEnd(key.value)

  if (guard) {
    // 이 창에서 로그아웃해 떠날 때는 단추를 누를 때 이미 물었다. ownSignOut은 계정이 바뀌는 순간에만 켜져 있다
    let signedOut = false
    watch(() => session.userId, () => { signedOut = ownSignOut.active }, { flush: 'sync' })
    const dirty = () => Boolean(key.value && read()) && !signedOut && !wasKept()
    const leave = async (to) => {
      if (!dirty()) return true
      if (!(await mayLeave(to))) return false
      discard()
      return true
    }
    onBeforeRouteLeave(leave)
    onBeforeRouteUpdate(leave)
    const unload = (event) => {
      if (!dirty()) return
      event.preventDefault()
      event.returnValue = true
    }
    globalThis.window?.addEventListener?.('beforeunload', unload)
    onScopeDispose(() => globalThis.window?.removeEventListener?.('beforeunload', unload))
  }
  return { restored, maybeSaved, begin, discard, wasKept }
}
