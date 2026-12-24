// 저장하는 중에 다른 곳으로 옮긴 뒤 저장하지 못한 기록과 그 입력을 메모리에 들고 있다가, 다시 저장하거나 그 기록의 화면에 돌려준다(DEC-177).
import { effectScope, nextTick, reactive, ref, watch } from 'vue'
import { tr } from '../../store/locale'
import { tbConfirm } from '../../design-system/components/tbConfirm.js'
import { session } from '../auth/session.js'
import { errorKind } from './recordClient.mjs'
import { saveFailureMessage } from './saveState.mjs'

/**
 * 화면 위 알림. [{ key, name, reason: 'failed' | 'conflict' | 'unknown', action, notes, typed, busy }]
 * action은 다시 보내면 될 때 'retry', 그 기록을 열어 고르거나 고쳐야 할 때 'open', 지워져 할 수 있는 일이 없을 때 ''다.
 * notes는 덧붙일 까닭이고, typed는 열 기록이 없을 때 알림에 그대로 보일 입력이다.
 */
export const failedSaves = reactive([])
/** 알림에서 열기로 한 기록의 key. 그 기록의 화면이 보고 takeFailedSave로 입력을 꺼내 간다. */
export const opening = ref('')
const saves = new Map()
const drop = (key) => {
  saves.delete(key)
  const at = failedSaves.findIndex((item) => item.key === key)
  if (at >= 0) failedSaves.splice(at, 1)
  if (opening.value === key) opening.value = ''
}
// 앞 계정의 입력이 다음 계정에 보이지 않게 한다
effectScope(true).run(() => watch(() => session.userId, () => { for (const key of [...saves.keys()]) drop(key) }, { flush: 'sync' }))

/**
 * 옮긴 뒤 끝난 저장의 실패를 알린다. key가 같으면 앞 알림을 바꾼다.
 * owner는 저장을 누를 때의 계정, input은 { base: 저장 기준 기록, draft: 입력 }에 화면이 더 필요한 값을 붙인 것, store는 그 기록의 목록이다.
 * retry()는 남겨 둔 입력으로 다시 저장하고, open()은 그 기록의 화면으로 간다. creates는 저장이 새 기록도 만들 때 준다.
 */
export function reportFailedSave(save) {
  const { key, name, owner, error, input: { draft } } = save, kind = error.kind ?? errorKind(error)
  if (kind === 'stale' || owner !== session.userId) return
  const reason = error.orphan || (error.status === 504 && !error.notApplied) ? 'unknown' : kind === 'conflict' ? 'conflict' : 'failed'
  const gone = kind === 'notFound'
  const entry = {
    key, name, reason, busy: false,
    action: gone ? '' : reason !== 'failed' || kind === 'invalid' ? 'open' : 'retry',
    notes: [error.partialMessage, gone ? saveFailureMessage({ kind }) : kind === 'invalid' && error.message].filter(Boolean),
    typed: gone ? [draft.title, draft.body, ...(draft.subtasks ?? []).map((item) => item.title)].filter(Boolean).join('\n') : '',
  }
  const at = failedSaves.findIndex((item) => item.key === key)
  saves.set(key, save)
  if (at < 0) failedSaves.push(entry)
  else failedSaves.splice(at, 1, entry)
}

export async function retryFailedSave(key) {
  const entry = failedSaves.find((item) => item.key === key), save = saves.get(key)
  if (!entry || entry.busy) return
  entry.busy = true
  let error = null
  try { await save.retry() } catch (cause) { error = cause }
  // 기다리는 사이 계정이 바뀌었거나 같은 기록의 새 실패로 바뀌었으면 건드리지 않는다
  if (saves.get(key) !== save) return
  if (error) reportFailedSave({ ...save, error })
  else drop(key)
}

/** 그 기록을 남겨 둔 입력으로 연다. 저장됐는지 모르면 먼저 다시 읽어, 저장된 것을 또 보내지 않게 한다. */
export async function openFailedSave(key) {
  const entry = failedSaves.find((item) => item.key === key)
  let save = saves.get(key)
  if (!entry || entry.busy) return
  const { state, reload } = save.store
  if (entry.reason === 'unknown') {
    entry.busy = true
    await reload()
    if (saves.get(key) !== save) return
    entry.busy = false
    if (state.error || state.loading || !state.loaded) { entry.notes = ['최신 내용을 불러오지 못했어요. 연결을 확인하고 다시 시도해 주세요.']; return }
    // 다시 읽었으니 더는 모르지 않는다. 새 기록이 생겼는지는 여기서 알 수 없어 그대로 둔다
    if (!save.creates) saves.set(key, save = { ...save, error: { kind: 'server' } })
  }
  if (!state.items.some((row) => row.id === save.input.base.id)) return reportFailedSave({ ...save, error: { kind: 'notFound' } })
  opening.value = key
  await save.open()
}

/** 열려는 기록에 새로 적던 내용이 있을 때 버릴지 묻는다. 버리지 않으면 알림을 그대로 둔다. */
export async function mayDiscard() {
  const key = opening.value
  const discard = await tbConfirm({ tone: 'destructive', title: tr('작성 중인 내용을 버릴까요?'), description: tr('지금까지 입력한 내용은 저장되지 않아요.'), confirmLabel: tr('버리기') })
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
