// 할 일 목록을 로그인 여부에 따라 서버·로컬로 나눠 저장하고, 체크리스트를 할 일별로 불러와 저장한다(PR-07 2단계).
import { effectScope, reactive, watch } from 'vue'
import { session } from '../auth/session.js'
import { apiRequest } from '../auth/apiRequest.js'
import { createRecordClient, errorKind } from './recordClient.mjs'
import { createSyncedCollection, offlineOnlyError } from './syncedCollection.mjs'
import { isOfflineId } from '../offline/outbox.mjs'
import { taskFromServer, taskBody, taskFieldsChanged, loadChecklist as fetchChecklist, syncChecklist, setChecklistDone } from './taskRecords.mjs'

/** 체크리스트 항목의 이름·완료·담당자가 서버에서 불러온 것과 같은가. */
export const sameChecklist = (baseline, draft) => baseline.length === draft.length && draft.every((item, index) => {
  const base = baseline[index]
  return base && base.id === item.id && base.title === item.title.trim() && Boolean(base.done) === Boolean(item.done) && (base.assigneeId ?? null) === (item.assigneeId ?? null)
})
const PARTIAL = '할 일은 저장했지만 체크리스트 일부를 저장하지 못했어요.'
const staleError = () => Object.assign(new Error('계정이 바뀌어 이전 요청의 결과를 반영하지 않았어요.'), { kind: 'stale' })
const TOGGLE_FAILURE = {
  conflict: '다른 곳에서 먼저 바뀌어 최신 상태로 바꿨어요. 확인한 뒤 다시 눌러 주세요.',
  unread: '다른 곳에서 먼저 바뀌어 완료 표시를 저장하지 않았어요. 최신 내용을 불러오지 못했으니 다시 눌러 주세요.',
  notFound: '다른 곳에서 삭제된 할 일이에요.',
  network: '완료 표시를 저장하지 못했어요. 연결을 확인하고 다시 눌러 주세요.',
  offline: '아직 보내지 않은 변경이 있어 연결된 뒤에 완료 표시를 바꿀 수 있어요.',
}

/**
 * 그사이 서버의 체크리스트(latest)가 바뀌었을 때 다시 보낼 목록. 내가 baseline에서 고친 칸만 내 값을 쓰고 나머지는 latest를 따른다.
 * 내가 지운 항목은 지운 채 두고, 남이 더한 항목은 남긴다. 서버 ID를 모르는 내 항목은 제목으로 찾아 이어 써, 답을 잃은 항목을 또 만들지 않는다.
 */
export function mergeChecklist(baseline, mine, latest) {
  const before = new Map(baseline.map((item) => [item.id, item])), now = new Map(latest.map((item) => [item.id, item]))
  const added = latest.filter((item) => !before.has(item.id))
  const merged = mine.flatMap((item) => {
    const old = before.get(item.id), current = now.get(item.id)
    if (!old) {
      let at = added.findIndex((one) => one.id === item.id)
      if (at < 0) at = added.findIndex((one) => one.title === item.title.trim())
      if (at < 0) return [item]
      const [{ id, version, done, assigneeId }] = added.splice(at, 1)
      return [{ ...item, id, version, done: item.done || done, assigneeId: item.assigneeId || assigneeId }]
    }
    const changed = ['title', 'done', 'assigneeId'].filter((key) => (item[key] ?? null) !== (old[key] ?? null))
    // 다른 곳에서 지운 항목은 내가 고쳤을 때만 남긴다
    if (!current) return changed.length ? [item] : []
    return [{ ...current, ...Object.fromEntries(changed.map((key) => [key, item[key]])) }]
  })
  return [...merged, ...added.map((item) => ({ ...item }))]
}

export function createTaskStore({ local, request = apiRequest, owner = () => session.userId, offline = null }) {
  const synced = createSyncedCollection({ local, client: createRecordClient({ request, path: '/api/tasks' }), owner, toLocal: taskFromServer, toBody: taskBody, offline: offline && { kind: 'task', queue: offline } })
  // 서버 체크리스트는 할 일 목록 응답에 없어서 할 일별로 따로 불러 둔다. 키는 할 일 ID다
  const checklists = reactive(new Map())
  const busyItems = reactive(new Set())
  const notice = reactive({ message: '' })
  const scope = effectScope(true)
  let generation = 0
  scope.run(() => watch(owner, () => { generation++; checklists.clear(); notice.message = '' }, { flush: 'sync' }))

  const fields = (draft) => ({ title: draft.title.trim(), body: draft.body ?? '', date: draft.date ?? '', dueTime: draft.date ? draft.dueTime ?? '' : '', category: draft.category ?? '', priority: draft.priority ?? '보통' })
  const trimmed = (items) => (items ?? []).map((item) => ({ ...item, title: item.title.trim() }))
  // 요청 사이에 계정이 바뀌면 남은 요청을 보내지 않는다(새 계정의 토큰으로 이전 계정 기록을 고치지 않게)
  const scoped = (expected) => (url, options) => {
    if (expected !== generation) throw staleError()
    return request(url, options)
  }
  const setItems = (taskId, items) => {
    checklists.set(taskId, { status: 'ready', items, error: null })
    return checklists.get(taskId)
  }

  /** 할 일의 체크리스트. 로그아웃 상태는 할 일 안의 subtasks, 로그인 상태는 불러 둔 서버 항목이다. */
  function checklist(task) {
    if (!task) return { status: 'ready', items: [], error: null }
    if (!synced.onServer()) return { status: 'ready', items: task.subtasks ?? [], error: null }
    return checklists.get(task.id) ?? { status: 'idle', items: [], error: null }
  }
  async function loadChecklist(task) {
    if (!synced.onServer()) return checklist(task)
    // 대기열에서 만든 할 일은 아직 서버에 없어 체크리스트가 비어 있다(PR-12)
    if (isOfflineId(task.id)) return setItems(task.id, [])
    const expected = generation, previous = checklists.get(task.id)
    checklists.set(task.id, { status: 'loading', items: previous?.items ?? [], error: null })
    try {
      const items = await fetchChecklist({ request: scoped(expected), taskId: task.id, me: owner() })
      if (expected !== generation) return checklist(task)
      return setItems(task.id, items)
    } catch (error) {
      error.kind ??= errorKind(error)
      if (expected === generation) checklists.set(task.id, { status: 'error', items: previous?.items ?? [], error })
      return checklist(task)
    }
  }

  /** 비교 화면에 쓸 최신 체크리스트를 충돌 오류에 붙인다. 못 읽으면 옛 항목을 최신이라고 보이지 않게 못 읽은 충돌로 바꾼다. */
  async function attachChecklist(task, error) {
    const entry = await loadChecklist(task)
    if (entry.status === 'error') error.kind = 'unread'
    else error.latestChecklist = entry.items
  }
  /** 체크리스트 결과를 반영하고, 실패면 이어서 저장할 수 있는 진행 상태를 오류에 붙여 던진다. */
  async function finishChecklist(task, expected, result, partialMessage) {
    if (expected !== generation) throw staleError()
    setItems(task.id, result.baseline)
    if (!result.error) return
    // 시간 초과면 체크리스트도 저장됐을 수 있다. 할 일을 저장했을 때(partialMessage)만 그 사실을 함께 알린다
    if (result.error.timeout && partialMessage) partialMessage = '할 일은 저장했지만 체크리스트는 확인이 필요해요.'
    Object.assign(result.error, { partialMessage, progress: { task, baseline: result.baseline, subtasks: result.draft } })
    if (result.error.kind === 'conflict') await attachChecklist(task, result.error)
    throw result.error
  }

  /** 상세 저장. 할 일 필드가 바뀌었을 때만 본문을 보내고, 체크리스트는 바뀐 항목만 보낸다. */
  async function saveDetail(task, draft, baseline) {
    if (!synced.onServer()) {
      const saved = await synced.update(task, { ...fields(draft), subtasks: trimmed(draft.subtasks) })
      return { task: saved, baseline: saved.subtasks, subtasks: saved.subtasks }
    }
    const expected = generation
    // 체크리스트가 그대로일 때만 연결 실패를 대기열에 넣는다. 체크리스트는 대기열 범위 밖이다(PR-12)
    const checklistChanged = !sameChecklist(baseline, draft.subtasks ?? [])
    let current = task
    if (taskFieldsChanged(task, draft)) {
      try { current = await synced.update(task, fields(draft), { offline: !checklistChanged }) } catch (error) {
        if (error.kind === 'conflict') await attachChecklist(task, error)
        throw error
      }
    }
    if (current.offline) return { task: current, baseline, subtasks: draft.subtasks ?? [] }
    if (isOfflineId(current.id)) throw offlineOnlyError()
    const result = await syncChecklist({ request: scoped(expected), taskId: current.id, baseline, draft: draft.subtasks ?? [], me: owner() })
    await finishChecklist(current, expected, result, current !== task ? '할 일 내용은 저장했지만 체크리스트 일부를 저장하지 못했어요.' : '')
    return { task: current, baseline: result.baseline, subtasks: result.draft }
  }

  /** 삭제. 409면 비교 화면에 쓸 최신 체크리스트를 저장 충돌처럼 함께 준다. */
  async function remove(task) {
    try { return await synced.remove(task) } catch (error) {
      if (error.kind === 'conflict') await attachChecklist(task, error)
      throw error
    }
  }

  /**
   * 새 할 일. previous는 할 일을 만든 뒤 체크리스트가 실패했을 때의 진행 상태이며, 이때는 할 일을 다시 만들지 않는다.
   * previous에 baseline이 없으면 처음 키로 다시 받은 할 일이라 지금 체크리스트를 읽어 기준으로 삼는다.
   */
  async function createWithChecklist(values, subtasks, previous = null) {
    if (!synced.onServer()) return { task: await synced.create({ ...fields(values), done: false, subtasks: trimmed(subtasks) }) }
    const expected = generation
    // 체크리스트가 없을 때만 연결 실패를 대기열에 넣는다(PR-12)
    const task = previous?.task ?? await synced.create(fields(values), { offline: !(subtasks ?? []).length })
    if (task.offline) return { task }
    let baseline = previous?.baseline ?? [], draft = subtasks ?? []
    if (previous && !previous.baseline) {
      baseline = await fetchChecklist({ request: scoped(expected), taskId: task.id, me: owner() })
      draft = mergeChecklist([], draft, baseline)
    }
    const result = await syncChecklist({ request: scoped(expected), taskId: task.id, baseline, draft, me: owner() })
    // 새 할 일 창에는 비교 화면이 없다. 충돌(개수 상한 등)이면 서버가 준 이유를 보인다
    if (result.error?.kind === 'conflict') result.error.kind = 'invalid'
    await finishChecklist(task, expected, result, PARTIAL)
    return { task }
  }

  /** 완료 토글. 서버 성공 응답 뒤에만 완료로 바뀐다. 실패는 notice로 알리고 던지지 않는다. */
  async function toggle(task) {
    notice.message = ''
    try {
      return await synced.command(task, 'status', (row) => ({ done: !row.done }))
    } catch (error) {
      error.kind ??= errorKind(error)
      if (error.timeout) {
        // 저장됐는지 모르므로 목록을 다시 읽어 확인할 수 있게 한다. 응답을 기다리며 단추를 더 잠그지 않는다
        notice.message = error.message
        void synced.reload()
      } else if (error.kind !== 'stale') notice.message = TOGGLE_FAILURE[error.kind] ?? '완료 표시를 저장하지 못했어요. 잠시 뒤 다시 눌러 주세요.'
      return null
    }
  }

  /** 목록 미리보기에서 체크리스트 항목 하나의 완료를 바꾼다. */
  async function setItemDone(task, item, done) {
    if (!synced.onServer()) { item.done = done; return item }
    if (busyItems.has(item.id)) return item
    const expected = generation
    busyItems.add(item.id)
    notice.message = ''
    try {
      const saved = await setChecklistDone({ request: scoped(expected), taskId: task.id, item, done, me: owner() })
      if (expected === generation) setItems(task.id, checklist(task).items.map((entry) => (entry.id === saved.id ? saved : entry)))
      return saved
    } catch (error) {
      error.kind ??= errorKind(error)
      if (error.kind === 'stale') return null
      notice.message = error.timeout ? error.message : error.kind === 'conflict' ? '체크리스트가 다른 곳에서 바뀌어 최신 내용을 불러왔어요.' : '체크리스트 완료 표시를 저장하지 못했어요. 다시 눌러 주세요.'
      if (error.kind === 'conflict') await loadChecklist(task)
      // 저장됐는지 모르므로 다시 읽어 확인할 수 있게 한다. 응답을 기다리며 칸을 더 잠그지 않는다
      else if (error.timeout) void loadChecklist(task)
      return null
    } finally {
      busyItems.delete(item.id)
    }
  }

  /**
   * 로그인 전에 만든 로컬 할 일 하나를 계정으로 옮긴다(UF-86). 멱등 키 local:task:{id}로 보내 다시 시도해도 하나만 생긴다.
   * 체크리스트는 이미 서버에 같은 제목이 있으면 옮긴 것으로 본다(앞선 시도가 체크리스트 중간에 끊긴 경우).
   * 주소록 연락처 담당자는 계정이 아니라 담당자 없이 옮긴다(Q-21). 모두 성공해야 로컬 목록에서 뺀다.
   */
  async function adoptLocal(item) {
    const expected = generation
    let task = await synced.create(fields({ ...item, title: item.title ?? '' }), { idempotencyKey: `local:task:${item.id}` })
    const subtasks = item.subtasks ?? []
    if (subtasks.length) {
      const existing = await fetchChecklist({ request: scoped(expected), taskId: task.id, me: owner() })
      const unmatched = [...existing]
      const draft = subtasks.map((entry) => {
        const at = unmatched.findIndex((row) => row.title === entry.title.trim())
        const match = at >= 0 ? unmatched.splice(at, 1)[0] : null
        return { id: match?.id ?? `local-${entry.id}`, title: entry.title, done: Boolean(entry.done), assigneeId: entry.assigneeId === 'self' ? 'self' : null }
      })
      const result = await syncChecklist({ request: scoped(expected), taskId: task.id, baseline: existing, draft: [...draft, ...unmatched], me: owner() })
      if (expected !== generation) throw staleError()
      setItems(task.id, result.baseline)
      if (result.error) throw result.error
    }
    if (item.done && task.status !== 'DONE') task = await synced.command(task, 'status')
    if (expected !== generation) throw staleError()
    synced.forgetLocal(item)
    return task
  }
  /** 로컬 자료 이전 목록에 넣을 할 일 항목. seeds는 시연 기본 할 일이다(Q-11: ID와 제목·마감일이 같으면 시연). */
  function migrationEntry({ label, seeds }) {
    return {
      kind: 'task', label, local: synced.local, seeds, fields: ['title', 'date'], adopt: adoptLocal,
      notes: (items) => ({ droppedAssignees: items.flatMap((task) => task.subtasks ?? []).filter((entry) => entry.assigneeId && entry.assigneeId !== 'self').length }),
    }
  }

  return {
    ...synced,
    notice,
    migrationEntry,
    checklist,
    loadChecklist,
    saveDetail,
    remove,
    createWithChecklist,
    toggle,
    setItemDone,
    isItemBusy: (item) => busyItems.has(item?.id),
    stop() { synced.stop(); scope.stop() },
  }
}
