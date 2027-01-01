// 화면 수명과 계정을 구분해 실제 기록을 복구하고 저장 상태를 표시한다. 집중 타이머의 시작·일시정지·재개·종료·취소도 같은 상태로 다룬다(PR-09).
// 상태는 앱에 한 벌이다(T5d). 기록 바·플래너·집중 화면이 같은 기록을 보고, 한 곳에서 멈추면 모두 끝난다.
import { computed, effectScope, getCurrentInstance, onMounted, onScopeDispose, ref, watch } from 'vue'
import { session } from '../auth/session.js'
import { apiRequest } from '../auth/apiRequest.js'
import { createRecordingClient, recordingSeconds, remainingSeconds } from './recordingClient.mjs'

let store = null, users = 0
// 되돌리기(DEC-313): 방금 끝낸 기록에만, 서버 한도 60초보다 일찍 닫는다. 목표가 곧인 타이머는 되살리면 바로 다시 끝나므로 뺀다
const UNDO_FRESH_MS = 10000, UNDO_LIMIT_MS = 55000, UNDO_MIN_LEFT = 60, UNDO_CHECK_MS = 5000

/** 쓰는 화면 수를 센다. 화면이 들어올 때마다 서버 상태를 다시 읽고, 1초 타이머는 쓰는 곳이 있고 기록 중일 때만 돈다. */
export function useRecording() {
  const shared = store ??= effectScope(true).run(createState)
  let joined = false
  const join = () => { joined = true; users += 1; shared.acquire() }
  // 컴포넌트는 마운트한 뒤에 센다. 서버 렌더(SSR)는 마운트·해제가 없어 타이머가 남지 않는다
  if (getCurrentInstance()) onMounted(join)
  else join()
  onScopeDispose(() => { if (joined && --users === 0) shared.release() })
  return shared.api
}

// 계정 감시는 화면 수명과 떨어진 scope에 둔다. 처음 부른 화면이 사라져도 로그아웃·계정 전환에 상태를 비운다
function createState() {
  const active = ref(null), records = ref([]), pending = ref(null), error = ref(''), busy = ref(false), loaded = ref(false), saved = ref(null)
  const now = ref(Date.now()), offset = ref(0)
  const undoable = ref(null), undoResult = ref(null)
  // reopening: 되돌리기를 보낸 generation. 그동안 undoable은 reopen이 결과와 함께 바꾼다
  let client, generation = 0, ticker = null, checker = null, reopening = null
  const tick = () => { now.value = Date.now() }
  /** 1초 타이머는 쓰는 화면이 있고 진행 중 기록이 있을 때만, 5초 확인은 되돌린 결과를 모를 때만 돈다(로그아웃이면 둘 다 멈춰 있다). */
  function syncTicker() {
    const want = users > 0 && !!active.value
    if (want && !ticker) { tick(); ticker = setInterval(tick, 1000) }
    else if (!want && ticker) { clearInterval(ticker); ticker = null }
    const unsure = users > 0 && !!undoable.value?.checking
    if (unsure && !checker) checker = setInterval(check, UNDO_CHECK_MS)
    else if (!unsure && checker) { clearInterval(checker); checker = null }
  }
  watch([() => !!active.value, () => !!undoable.value?.checking], syncTicker, { flush: 'sync' })
  function readPending() { pending.value = client?.pending() || null }
  /** 진행 중 기록과 기록 목록을 서버에서 다시 읽는다. 오류 문구는 부른 쪽이 정한다. */
  async function load(current, expected) {
    const [state, items] = await Promise.all([current.recover(), apiRequest('/api/planner/recordings')])
    if (expected !== generation) return
    active.value = state.active; records.value = items; offset.value = Date.parse(state.serverTime) - Date.now(); loaded.value = true; settleUndo(); readPending()
  }
  /** 끝난 되돌리기. 둘을 한 걸음에 바꿔야 화면이 중간 상태를 그리지 않는다 */
  function finishUndo(result) { undoable.value = null; undoResult.value = result }
  function offerUndo(row) {
    const ended = Date.parse(row.endedAt), left = remainingSeconds(row)
    const fresh = Date.now() + offset.value - ended <= UNDO_FRESH_MS && (left === null || left >= UNDO_MIN_LEFT)
    undoable.value = fresh ? { record: row, until: ended + UNDO_LIMIT_MS - offset.value, checking: false, message: '' } : null
  }
  /** 서버에서 읽은 상태로 되돌리기를 정리한다: 확인 중이면 결과를 정하고, 아니면 더 되돌릴 수 없게 된 것을 비운다 */
  function settleUndo() {
    const target = undoable.value
    if (!target || reopening === generation) return
    const { id, version, endedAt } = target.record
    if (target.checking) return finishUndo(active.value?.id === id ? { ok: true, record: active.value } : { ok: false, message: target.message })
    const done = records.value.filter(row => row.state === 'COMPLETED')
    if (active.value || !done.some(row => row.id === id && row.version === version) || done.some(row => Date.parse(row.endedAt) > Date.parse(endedAt))) undoable.value = null
  }
  /** 답을 못 받은 되돌리기를 서버 상태로 확인한다. 못 읽으면 다음 차례를 기다리고 오류 문구는 건드리지 않는다 */
  async function check() {
    const expected = generation, current = client
    if (users === 0 || !undoable.value?.checking || !current || busy.value) return
    busy.value = true
    try { await load(current, expected) } catch { /* 다음 차례에 다시 읽는다 */ }
    finally { if (expected === generation) busy.value = false }
  }
  async function refresh() {
    const expected = generation, current = client
    if (!current) return
    busy.value = true; error.value = ''
    try { await load(current, expected) }
    catch (e) { if (expected === generation) error.value = e.message }
    finally { if (expected === generation) busy.value = false }
  }
  watch(() => session.userId, owner => {
    generation += 1; active.value = null; records.value = []; pending.value = null; saved.value = null; loaded.value = false; error.value = ''; busy.value = false
    finishUndo(null)
    client = owner ? createRecordingClient({ request: apiRequest, storage: localStorage, owner }) : null
    if (!client) error.value = '실제 기록을 저장하려면 먼저 로그인해주세요.'
    else if (users > 0) refresh()
  }, { immediate: true })
  // 다른 기기·탭에서 바뀐 기록을 화면으로 돌아왔을 때 다시 읽는다
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && users > 0 && client && !busy.value) { tick(); refresh() }
  })
  if (typeof window !== 'undefined') window.addEventListener('online', check)
  /**
   * 명령 하나를 보내고 결과로 화면 상태를 바꾼다. 결과가 { cancelled }면 기록을 지운다.
   * 다른 곳에서 상태가 바뀌어 409·404면 서버 상태를 다시 읽고 오류 문구는 남긴다.
   */
  async function run(action) {
    if (!client || busy.value || !loaded.value) return null
    const current = client, expected = generation
    busy.value = true; error.value = ''; saved.value = null
    try {
      const result = await action(current)
      if (expected !== generation) return null
      if (result?.cancelled) {
        active.value = null; records.value = records.value.filter(row => row.id !== result.id); undoable.value = null
      } else {
        active.value = result.state === 'COMPLETED' ? null : result
        records.value = [result, ...records.value.filter(row => row.id !== result.id)]
        if (result.state === 'COMPLETED') { saved.value = result; offerUndo(result) }
        else if (reopening === generation) finishUndo({ ok: true, record: active.value })
        else undoable.value = null
      }
      return result
    } catch (e) {
      if (expected !== generation) return null
      // 되돌리기의 실패는 undoResult로만 알린다. 같은 이유를 화면 두 곳에서 읽지 않는다
      if (reopening !== generation) error.value = e.message
      if (e.status === 409 || e.status === 404) await load(current, expected).catch(() => {})
      return null
    } finally {
      if (expected === generation) {
        busy.value = false
        try { readPending() } catch (e) { error.value = e.message }
        if (pending.value && reopening !== generation) undoable.value = null
      }
    }
  }
  const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone
  /** 플래너의 "지금부터 기록" 버튼. 진행 중이면 끝내고, 보관된 종료 요청이 있으면 다시 보낸다. */
  const toggle = (title) => run(current => pending.value?.kind === 'finish' ? current.retryFinish()
    : active.value ? current.finish(active.value, offset.value)
      : current.start(title, zone()))
  /** 집중 타이머 시작. timer는 { mode, targetMinutes }다. */
  const startTimer = (title, timer) => run(current => current.start(title, zone(), undefined, timer))
  const pause = () => run(current => current.pause(active.value))
  const resume = () => run(current => current.resume(active.value))
  /** endedAt을 주면 그 시각(목표 도달 시각)으로 끝낸다. */
  const finish = (endedAt) => run(current => current.finish(active.value, offset.value, endedAt))
  const retry = () => run(current => current.retryFinish())
  const cancel = () => run(async current => { const id = active.value.id; await current.cancel(active.value); return { cancelled: true, id } })
  /**
   * 방금 끝낸 기록을 다시 잇는다. 'done'·'refused'는 끝난 것, 'checking'은 답을 못 받아 서버 상태로 확인하는 중,
   * 'kept'는 보내지 않았거나(처리 중·확인 중) 계정이 바뀐 것이다.
   */
  async function reopen() {
    const target = undoable.value, expected = generation
    if (!target || target.checking || !client || busy.value || !loaded.value) return 'kept'
    let failure = null
    reopening = expected
    try {
      if (await run(current => current.reopen(target.record).catch(e => { failure = e; throw e }))) return 'done'
      if (expected !== generation || !failure) return 'kept'
      // 답을 못 받았으면 되돌려졌는지 모른다. 서버 상태를 읽을 때까지 단정하지 않는다
      if (!failure.notSent && (!failure.status || failure.status >= 500)) { undoable.value = { ...target, checking: true, message: failure.status ? failure.message : '연결이 끊겨 기록을 되돌리지 못했어요.' }; return 'checking' }
      finishUndo({ ok: false, message: failure.message })
      return 'refused'
    } finally { if (reopening === expected) reopening = null }
  }
  /** 되돌리기 알림을 닫는다. 처리 중이거나 확인 중이면 그대로 둔다 */
  // 확인 중에 닫으면(Esc) 알림만 숨긴다. 확인은 이어 가고 결과는 알린다
  const dismissUndo = () => {
    const target = undoable.value
    if (target?.checking) undoable.value = { ...target, hidden: true }
    else if (!busy.value) undoable.value = null
  }
  const serverNow = computed(() => now.value + offset.value)
  const elapsed = computed(() => recordingSeconds(active.value, pending.value?.kind === 'finish' ? Date.parse(pending.value.body.endedAt) : serverNow.value))
  /**
   * 화면이 들어올 때: 서버 상태를 다시 읽는다(다른 기기에서 끝낸 기록·실패한 첫 불러오기). 읽는 중이면 그 응답을 쓴다.
   * 앞 화면의 저장 안내는 지운다. recover·목록 읽기는 몇 번 불러도 서버를 바꾸지 않는다.
   */
  function acquire() {
    tick(); saved.value = null; syncTicker()
    if (client && !busy.value) refresh()
  }
  /** 마지막 화면이 사라질 때: 타이머를 멈추고 진행 중 응답은 버린다(다음에 들어오면 다시 읽는다). */
  function release() {
    syncTicker(); generation += 1; busy.value = false
  }
  /**
   * 다른 곳(startRecordingFrom)이 서버에서 받은 진행 중 기록을 같은 계정이면 들인다.
   * 그보다 먼저 보낸 읽기 응답(기록 없음)이 덮어쓰지 않게 generation을 올리고 다시 읽는다.
   */
  function adopt(owner, row) {
    if (owner !== session.userId || !row) return
    generation += 1; busy.value = false; undoable.value = null
    active.value = row; records.value = [row, ...records.value.filter(item => item.id !== row.id)]
    if (client) refresh()
  }
  const api = { active, records, pending, error, busy, loaded, saved, elapsed, serverNow, refresh, toggle, startTimer, pause, resume, finish, retry, cancel, undoable, undoResult, reopen, dismissUndo }
  return { api, acquire, release, adopt }
}

/**
 * 할 일·일정 화면에서 그 기록을 원본으로 실제 기록을 시작한다(PR-08 UF-91). 화면을 여는 것만으로 기록을 불러오거나 타이머를 돌리지 않는다.
 * 진행 중인 기록이 있으면 새로 시작하지 않고 { started: false }를 돌려준다. 끝내지 못한 종료 요청이 남아 있으면 그 안내로 실패한다.
 */
export async function startRecordingFrom(title, source) {
  if (!session.userId) throw new Error('실제 기록을 저장하려면 먼저 로그인해주세요.')
  const owner = session.userId
  const client = createRecordingClient({ request: apiRequest, storage: localStorage, owner })
  const current = await client.recover()
  const result = current.active ? { started: false, active: current.active } : { started: true, active: await client.start(title, Intl.DateTimeFormat().resolvedOptions().timeZone, source) }
  // 기록 바가 새 기록을 바로 알게 공유 상태에 넣는다(화면 코드는 그대로)
  store?.adopt(owner, result.active)
  return result
}
