// 저장·삭제하는 중에 다른 곳으로 옮긴 뒤 실패한 기록을 메모리에 들고 있다가, 다시 보내거나 그 기록의 화면에 돌려준다(DEC-177, IMP-076 (12)).
import { effectScope, nextTick, reactive, ref, watch } from 'vue'
import { NavigationFailureType, isNavigationFailure } from 'vue-router'
import { tr } from '../../store/locale'
import { confirmState, tbConfirm } from '../../design-system/components/tbConfirm.js'
import { registerKept } from '../auth/keptDrafts.mjs'
import { session } from '../auth/session.js'
import { errorKind } from './recordClient.mjs'
import { saveFailureMessage } from './saveState.mjs'
import { deleteScopeText } from './deleteNotice.mjs'

/**
 * 화면 위 알림. [{ key, name, reason: 'failed' | 'changed' | 'conflict' | 'unknown', action, notes, typed, busy, read }]
 * action은 다시 보내면 될 때 'retry', 그 기록을 열어 고르거나 고쳐야 할 때 'open', 지워져 할 수 있는 일이 없을 때 ''다.
 * notes는 덧붙일 까닭이고, typed는 열 기록이 없을 때 알림에 그대로 보일 입력이다. read는 unknown에서 목록을 다시 읽었다는 표시다.
 * removal은 삭제의 알림이다. key가 'remove:'로 시작해 같은 기록의 저장 알림(과 적던 입력)은 그대로 남는다.
 */
export const failedSaves = reactive([])
/** 알림에서 열기로 한 기록의 key. 그 기록의 화면이 보고 takeFailedSave로 입력을 꺼내 간다. */
export const opening = ref('')
let pressed = 0 // 알림에서 열기를 누른 차례
let asking = false // "다시 삭제"의 확인 창이 떠 있다
const saves = new Map()
const UNREAD = '최신 내용을 불러오지 못했어요. 연결을 확인하고 다시 시도해 주세요.'
/** 남겨 둔 입력의 기준과 지금 목록이 다른가. 대기열에 든 수정은 version이 아직 그대로다. */
const changed = ({ store, input: { base }, moved }) => {
  const row = store.list.value.find((item) => item.id === base.id)
  return Boolean(row && (row.offline || row.version !== base.version || moved?.()))
}
const gone = ({ store, input: { base } }) => store.state.loaded && !store.list.value.some((item) => item.id === base.id)
const drop = (key) => {
  saves.delete(key)
  const at = failedSaves.findIndex((item) => item.key === key)
  if (at >= 0) failedSaves.splice(at, 1)
  if (opening.value === key) opening.value = ''
}
const show = (save, entry) => {
  const at = failedSaves.findIndex((item) => item.key === save.key)
  saves.set(save.key, save)
  if (at < 0) failedSaves.push(entry)
  else failedSaves.splice(at, 1, entry)
}
const report = (save) => (save.removal ? reportRemoval : reportFailedSave)(save)
// 로그인이 만료되면 남겨 둔 입력도 그 화면의 이름과 키로 보관한다(DEC-341~343). 화면보다 먼저 등록해, 같은 기록이 화면에도 열려 있으면 화면의 것이 이긴다
registerKept(() => [...saves.values()].filter((save) => !save.removal).map((save) => ({
  key: () => save.key, path: () => save.path, label: () => save.name,
  read() {
    const found = save.keep ? save.keep() : { data: save.input.draft, base: save.input.base }
    return found && { ...found, gone: Boolean(failedSaves.find((item) => item.key === save.key)?.typed) }
  },
})))
effectScope(true).run(() => {
  // 앞 계정의 입력과 기록 이름이 다음 계정에 보이지 않게 한다
  watch(() => session.userId, () => {
    if (asking) confirmState.resolve?.(false)
    for (const key of [...saves.keys()]) drop(key)
  }, { flush: 'sync' })
  // 실패한 뒤 그 기록이 바뀌었으면 옛 입력을 다시 보내지 않고 비교하게 한다. 보내는 중(busy)에는 자기 저장으로 바뀐 것이고, again은 서버가 가른다
  watch(() => failedSaves.filter((item) => item.reason === 'failed' && !item.busy && !saves.get(item.key).again && changed(saves.get(item.key))).map((item) => item.key), (keys) => {
    for (const key of keys) report({ ...saves.get(key), error: { kind: 'changed' } })
  })
  // 지우지 못했다고 알린 기록이 목록에서 없어졌으면 이미 지워진 것이다
  watch(() => failedSaves.filter((item) => item.removal && !item.busy && gone(saves.get(item.key))).map((item) => item.key), (keys) => keys.forEach(drop))
})

/**
 * 옮긴 뒤 끝난 저장의 실패를 알린다. key가 같으면 앞 알림을 바꾼다.
 * owner는 저장을 누를 때의 계정, input은 { base: 저장 기준 기록, draft: 입력 }에 화면이 더 필요한 값을 붙인 것, store는 그 기록의 목록이다.
 * retry()는 남겨 둔 입력으로 다시 저장하고, open()은 그 기록의 화면으로 간다. again은 같은 키로 다시 보내 저장됐는지 몰라도 다시 저장하면 될 때, moved()는 version만으로 알 수 없는 변경이 있을 때 준다.
 * path는 그 화면의 주소이고, keep()은 로그인이 만료될 때 보관할 { data, base, sent }다. 없으면 draft와 base를 담고, 적은 글이 없으면 null을 준다.
 */
export function reportFailedSave(save) {
  const { key, name, owner, error, again, input: { draft } } = save, kind = error.kind ?? errorKind(error)
  if (kind === 'stale' || owner !== session.userId) return
  const reason = error.status === 504 && !error.notApplied ? 'unknown' : ['conflict', 'changed'].includes(kind) ? kind : 'failed'
  const gone = kind === 'notFound'
  const entry = {
    key, name, reason, busy: false, read: false,
    action: gone ? '' : (reason !== 'failed' && !(again && reason === 'unknown')) || kind === 'invalid' ? 'open' : 'retry',
    notes: [error.partialMessage, gone ? saveFailureMessage({ kind }) : kind === 'invalid' ? error.message : kind === 'changed' && '그 뒤에 이 기록이 바뀌었어요.'].filter(Boolean),
    typed: gone ? [draft.title, draft.body, ...(draft.subtasks ?? []).map((item) => item.title)].filter(Boolean).join('\n') : '',
  }
  show(save, entry)
}

/**
 * 옮긴 뒤 끝난 삭제의 실패를 알린다. base는 보낸 version의 기록이고, warning은 "다시 삭제"의 확인 창에 덧붙일 함께 사라지는 것이다.
 * 이미 지워진 것(404)은 알리지 않는다. 시간 초과는 지워졌을 수 있어 다시 읽은 뒤에 알린다.
 */
export function reportFailedDelete({ key, name, owner, error, base, store, warning, open }) {
  return reportRemoval({ key: 'remove:' + key, removal: true, name, owner, error, input: { base }, store, warning, open, retry: () => store.remove(base) })
}
// 삭제 실패는 서버 기록에서만 나므로 계정에서 지워진다고 알린다
const askAgain = ({ name, warning }) => tbConfirm({
  tone: 'destructive',
  title: tr('‘{name}’을(를) 삭제할까요?', { name }),
  description: [warning, deleteScopeText('server')].filter(Boolean).join(' '),
  confirmLabel: tr('삭제'),
})

const removalEntry = ({ key, name }, reason, action, notes = []) => ({ key, name, removal: true, reason, action, notes, typed: '', busy: false, read: false })

async function reportRemoval(save) {
  const { key, owner, error } = save, kind = error.kind ?? errorKind(error)
  if (kind === 'stale' || owner !== session.userId) return
  if (kind === 'notFound') return drop(key)
  if (error.status === 504 && !error.notApplied) return recheck(save)
  // 409인데 최신 값을 못 읽은 것(unread)도 다른 곳에서 바뀐 것이라 다시 보내지 않고 열어 확인하게 한다
  const reason = kind === 'unread' ? 'conflict' : ['conflict', 'changed'].includes(kind) ? kind : 'failed'
  const notes = [kind === 'invalid' && error.message, kind === 'changed' && '그 뒤에 이 기록이 바뀌었어요.'].filter(Boolean)
  show(save, removalEntry(save, reason, reason !== 'failed' || kind === 'invalid' ? 'open' : 'retry', notes))
}

/** 지워졌는지 다시 읽어 판정한다. 못 읽으면 모른다고 하고, "확인하기"가 다시 읽는다. */
async function recheck(save) {
  const { key, store: { state, reload }, input: { base } } = save
  saves.set(key, save)
  const entry = failedSaves.find((item) => item.key === key), again = entry?.reason === 'unknown'
  if (entry) entry.busy = true
  await reload()
  // 읽는 사이 계정이 바뀌었거나 같은 기록의 새 실패로 바뀌었으면 건드리지 않는다
  if (saves.get(key) !== save) return
  if (state.error || state.loading || !state.loaded) return show(save, removalEntry(save, 'unknown', 'open', again ? [UNREAD] : []))
  const row = state.items.find((item) => item.id === base.id)
  if (!row) return drop(key)
  // 읽어 보니 남아 있으면 지워지지 않은 것이다
  return reportRemoval({ ...save, error: { kind: row.version === base.version ? 'server' : 'changed' } })
}

export async function retryFailedSave(key) {
  const entry = failedSaves.find((item) => item.key === key), save = saves.get(key)
  if (entry?.action !== 'retry' || entry.busy) return
  // 삭제는 확인 창 안에서만 실행한다(DESIGN.md Buttons). 묻는 사이 계정이나 알림이 바뀌었으면 보내지 않는다
  if (save.removal) {
    asking = true
    const ok = await askAgain(save)
    asking = false
    if (!ok || saves.get(key) !== save) return
  }
  entry.busy = true
  let error = null
  try { await save.retry() } catch (cause) { error = cause }
  // 기다리는 사이 계정이 바뀌었거나 같은 기록의 새 실패로 바뀌었으면 건드리지 않는다
  if (saves.get(key) !== save) return
  if (error) await report({ ...save, error })
  else drop(key)
}

/**
 * 그 기록을 남겨 둔 입력으로 연다. 저장됐는지 모르면 먼저 다시 읽어, 저장된 것을 또 보내지 않게 한다.
 * 읽는 사이 다른 기록에 적기 시작했을 수 있어, 읽은 뒤에는 열지 않고 알림만 바꾼다. 한 번 더 누르면 기다리지 않고 연다.
 */
export async function openFailedSave(key) {
  const entry = failedSaves.find((item) => item.key === key), save = saves.get(key)
  if (!entry || entry.busy) return
  // 삭제의 409에서 최신 값을 못 읽었으면 목록이 옛 값이라, 열기 전에 다시 읽는다
  const { state, reload } = save.store, unread = (entry.reason === 'unknown' || (save.removal && save.error.kind === 'unread')) && !entry.read
  // 삭제됐는지 모르면 다시 읽어 판정만 한다
  if (entry.reason === 'unknown' && save.removal) return recheck(save)
  if (unread) {
    entry.busy = true
    await reload()
    if (saves.get(key) !== save) return
    entry.busy = false
    if (state.error || state.loading || !state.loaded) { entry.notes = [UNREAD]; return }
  }
  if (!state.items.some((row) => row.id === save.input.base.id)) return report({ ...save, error: { kind: 'notFound' } })
  if (!unread) {
    opening.value = key
    const turn = ++pressed
    let stayed = true
    try { stayed = isNavigationFailure(await save.open(), NavigationFailureType.aborted | NavigationFailureType.cancelled) } finally {
      // 옮기지 못했으면 지운다. 두면 나중에 그 기록을 스스로 열 때 옛 입력이 뜬다. 두 번 눌러 밀려난 앞의 이동은 뒤의 것이 이어 간다
      if (stayed && turn === pressed) opening.value = ''
    }
    return
  }
  const READ = '최신 내용을 불러왔어요. 열어서 확인해 주세요.'
  if (save.removal) return void Object.assign(entry, { read: true, notes: [READ] })
  // 다시 읽었으니 더는 모르지 않는다
  const known = { ...save, error: { kind: 'server' } }
  // 체크리스트(progress)는 목록에 없어 열어서 확인한다
  if (!save.error.progress && !changed(save)) return reportFailedSave(known)
  saves.set(key, known)
  Object.assign(entry, { read: true, notes: [save.error.partialMessage, READ].filter(Boolean) })
}

/** 열려는 기록에 새로 적던 내용이 있을 때 버릴지 묻는다. 버리지 않으면 알림을 그대로 둔다. reason은 확인 창 뒤에 가려질 실패 까닭이다. */
export async function mayDiscard(reason = '') {
  const key = opening.value
  const description = (reason ? tr(reason) + ' ' : '') + tr('지금까지 입력한 내용은 저장되지 않아요.')
  const discard = await tbConfirm({ tone: 'destructive', title: tr('작성 중인 내용을 버릴까요?'), description, confirmLabel: tr('버리기') })
  // 확인 창이 먼저 떨어지며 포커스를 돌려준 뒤에 이어 간다
  await nextTick()
  // 묻는 사이 계정이 바뀌어 알림이 지워졌으면 열 것이 없다
  if (opening.value !== key) return false
  if (!discard) opening.value = ''
  return discard
}

/** 화면이 남겨 둔 입력과 실패 오류를 꺼내 간다. 이제 화면이 들고 있으므로 알림은 사라진다. */
export function takeFailedSave(key) {
  const { input, error } = saves.get(key)
  drop(key)
  return { ...input, error }
}

/** 닫으면 남겨 둔 입력도 버린다. 보내는 중에는 결과를 알릴 곳이 없어지므로 닫지 않는다. */
export function dismissFailedSave(key) {
  if (!failedSaves.find((item) => item.key === key)?.busy) drop(key)
}
