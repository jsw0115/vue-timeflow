// 루틴 목록을 로그인 여부에 따라 서버(/api/routine-records)·로컬로 나눠 저장하고, 이력으로 오늘 완료·연속 기록·최근 4주 달성률을 채운다(PR-07 5단계, Q-05, IM-14 3단계).
import { effectScope, nextTick, reactive, watch } from 'vue'
import { session } from '../auth/session.js'
import { apiRequest } from '../auth/apiRequest.js'
import { createRecordClient, errorKind } from './recordClient.mjs'
import { createSyncedCollection } from './syncedCollection.mjs'
import { localDate } from '../../utils/postValidation.mjs'

/** 서버가 받는 루틴 필드(FeatureType.ROUTINE_RECORD). 완료·연속·이력은 서버 이력에서 계산한 값이라 보내지 않는다. */
const FIELDS = ['title', 'body', 'category', 'startDate', 'time', 'duration', 'days', 'goal', 'notify', 'reminderMinutes', 'paused', 'recurrence']
const DAY = 86400000
const shift = (date, days) => new Date(Date.parse(date + 'T12:00:00Z') + days * DAY).toISOString().slice(0, 10)
const weekday = (date) => new Date(date + 'T12:00:00Z').getUTCDay()
const EMPTY = { done: false, todayVersion: 0, streak: 0, best: 0, history: [0, 0, 0, 0, 0, 0, 0], rate4w: 0, historyLoaded: false }

export function routineBody(fields) {
  const body = Object.fromEntries(FIELDS.filter((key) => fields[key] !== undefined).map((key) => [key, fields[key]]))
  body.title = (fields.title ?? '').trim()
  return body
}

/**
 * 서버 이력(/history)에서 화면 값을 만든다. 첫 수치는 최근 4주(오늘 포함 28일) 달성률이다(Q-05).
 * 분모는 완료와 놓친 날뿐이다. 쉬는 날(skipped)과 오늘·미래의 미완료(pending)는 빼고, 연속·최고 기록은 서버 계산을 쓴다.
 * history는 최근 7일의 완료를 요일 자리(일=0)에 놓은 표시용 값이다.
 */
export function routineDerived(history, today) {
  const items = history?.items ?? []
  const recent = items.filter((item) => item.date >= shift(today, -27) && item.date <= today)
  const done = recent.filter((item) => item.status === 'done').length
  const missed = recent.filter((item) => item.status === 'missed').length
  const week = [0, 0, 0, 0, 0, 0, 0]
  for (const item of items) if (item.date >= shift(today, -6) && item.date <= today && item.status === 'done') week[weekday(item.date)] = 1
  const todayItem = items.find((item) => item.date === today)
  return {
    done: Boolean(todayItem?.completed), todayVersion: todayItem?.version ?? 0,
    streak: history?.streak ?? 0, best: history?.best ?? 0, history: week,
    rate4w: done + missed ? Math.round((100 * done) / (done + missed)) : 0, historyLoaded: true,
  }
}

const TOGGLE_FAILURE = {
  conflict: '다른 곳에서 먼저 바뀌어 최신 상태로 바꿨어요. 확인한 뒤 다시 눌러 주세요.',
  notFound: '다른 곳에서 삭제된 루틴이에요.',
  network: '오늘 완료를 저장하지 못했어요. 연결을 확인하고 다시 눌러 주세요.',
}
const SAVED_BUT_STALE = '바꾼 내용은 저장했어요. 연속 기록과 달성률은 다시 읽지 못했어요.'
const DAY_CHANGED = '날이 바뀌어 오늘 완료 여부를 다시 불러왔어요. 확인한 뒤 눌러 주세요.'
/** 계정 정보(프로필)를 못 불러와 계정의 오늘을 모르는 상태(DEC-95). 브라우저 날짜로 보내면 하루 어긋나므로 보내지 않는다. */
const ACCOUNT_UNKNOWN = '계정 정보를 불러오지 못해 오늘 완료를 저장하지 않았어요. 다시 불러온 뒤 눌러 주세요.'

export function createRoutineStore({ local, request = apiRequest, owner = () => session.userId, today = () => localDate(), settled = () => Promise.resolve(), accountStatus = () => 'ready' }) {
  // 계정 정보(시간대·하루 시작)가 정해진 뒤에 날짜를 계산한다. 불러오기에 실패해도(거부) 진행한다
  const ready = async () => { try { await settled() } catch { /* 브라우저 기준 날짜로 진행 */ } }
  // 이력에서 만든 값은 루틴 정의 응답에 없어 따로 두고, 수정으로 항목이 바뀌어도 이어 붙인다
  const derived = new Map()
  const toLocal = (row) => ({ ...Object.fromEntries(FIELDS.filter((key) => row[key] !== undefined).map((key) => [key, row[key]])), id: row.id, version: row.version, ...(derived.get(row.id) ?? EMPTY) })
  const synced = createSyncedCollection({ local, client: createRecordClient({ request, path: '/api/routine-records', paged: true }), owner, toLocal, toBody: routineBody })
  const notice = reactive({ message: '' })
  const busy = reactive(new Set())
  const scope = effectScope(true)
  let generation = 0, settling = Promise.resolve()
  // 이력 읽기에 실패한 루틴과 읽으려던 날. 아직 읽는 중인 것과 가른다
  const failedHistory = reactive(new Map())
  const latest = new Map() // id → 마지막 이력 요청

  /** 같은 루틴의 응답은 마지막 요청 것만 쓴다. 밀린 요청은 마지막 요청의 결과를 돌려준다. */
  function loadHistory(routine) {
    const job = {}
    latest.set(routine.id, job)
    job.done = readHistory(routine, () => (latest.get(routine.id) === job ? null : latest.get(routine.id).done))
    return job.done
  }

  async function readHistory(routine, newer) {
    const expected = generation
    failedHistory.delete(routine.id) // 기다리기 전에 지워야 다시 읽는 동안이 바로 '읽는 중'이 된다
    await ready()
    if (expected !== generation) return
    if (newer()) return newer()
    const day = today()
    try {
      const history = await request(`/api/routine-records/${encodeURIComponent(routine.id)}/history?from=${shift(day, -364)}&to=${day}`)
      if (expected !== generation) return
      if (newer()) return newer()
      if (day !== today()) return loadHistory(routine) // 읽는 동안 계정의 오늘이 바뀌면 다시 읽는다
      const values = { ...routineDerived(history, day), historyDay: day }
      derived.set(routine.id, values)
      const row = synced.state.items.find((item) => item.id === routine.id)
      if (row) Object.assign(row, values)
    } catch (error) {
      // 이력을 불러오지 못하면 historyLoaded가 false로 남아 화면이 수치를 비워 둔다
      if (expected !== generation) return error
      if (newer()) return newer()
      failedHistory.set(routine.id, day)
      return error
    }
  }

  /** 읽었거나 읽으려던 날이 오늘이 아닌 루틴은 어제 값을 바로 비우고 새 오늘을 읽는다. 실패했던 루틴도 다시 읽는다. */
  function refreshDay() {
    const day = today()
    const passed = synced.state.items.filter((item) => (derived.get(item.id)?.historyDay ?? failedHistory.get(item.id) ?? day) !== day)
    return Promise.all(passed.map((item) => {
      derived.delete(item.id)
      Object.assign(item, EMPTY)
      return loadHistory(item)
    }))
  }
  scope.run(() => {
    watch(owner, () => { generation++; derived.clear(); failedHistory.clear(); latest.clear(); notice.message = '' }, { flush: 'sync' })
    // 계정 정보 불러오기가 실패했다가 다시 불러오기로 성공하면 그때까지의 실패 안내(400·차단)를 지운다(IMP-041 (c-5)). 실패한 적 없는 재조회는 건드리지 않는다
    let accountFailed = false
    watch(accountStatus, (status) => {
      if (status === 'error') accountFailed = true
      else if (status === 'ready' && accountFailed) { accountFailed = false; notice.message = '' }
    }, { flush: 'sync' })
    // 목록을 불러왔거나 루틴이 늘면 이력이 없는 루틴만 불러온다
    watch(() => (synced.state.loaded ? synced.state.items.map((item) => item.id).join(',') : null), (ids) => {
      if (ids === null) return
      settling = Promise.all(synced.state.items.filter((item) => !item.historyLoaded).map(loadHistory))
    })
    // 계정 정보가 뒤에 바뀌어 오늘이 달라지면 바로 다시 읽는다. 시간이 지나 바뀐 날은 화면이 refreshDay를 부른다
    watch(() => today(), () => void refreshDay(), { flush: 'sync' })
  })

  function toggleLocal(routine) {
    const row = local.value.find((item) => item.id === routine.id) ?? routine
    row.done = !row.done
    if (row.done) {
      row.streak = (row.streak ?? 0) + 1
      row.best = Math.max(row.best ?? 0, row.streak)
    } else {
      row.streak = Math.max(0, (row.streak ?? 0) - 1)
    }
    return row
  }

  /** 오늘 완료 토글. 서버 성공 응답 뒤에만 바뀌고, 취소할 때는 이력의 수행 기록 version을 보낸다. 실패는 notice로 알린다. */
  async function toggleToday(routine) {
    if (!synced.onServer()) return toggleLocal(routine)
    if (busy.has(routine.id)) return routine
    const completed = !routine.done // 누른 순간의 의도. 기다리는 동안 이력이 도착해도 뒤집지 않는다
    const expected = generation
    // 누른 순간에 한 번만 본다. 화면의 값이 지난 날짜 것이면 보내지 않고 다시 읽는다. 누른 뒤에 날이 바뀌면 새 오늘에 보낸다
    const shown = derived.get(routine.id)?.historyDay
    let reread = null
    if (shown && shown !== today() && accountStatus() !== 'error') {
      void refreshDay()
      reread = latest.get(routine.id).done
    }
    busy.add(routine.id)
    notice.message = ''
    try {
      await ready()
      if (expected !== generation) return routine
      if (accountStatus() === 'error') {
        notice.message = ACCOUNT_UNKNOWN
        return routine
      }
      // 오늘 기준 이력이 없으면 먼저 읽는다
      let failed
      if (reread) failed = await reread
      else if (derived.get(routine.id)?.historyDay !== today()) failed = await loadHistory(routine)
      if (expected !== generation) return routine
      const day = today() // 읽는 동안 바뀌었을 수 있다
      const seen = derived.get(routine.id)
      // 오늘 이력을 읽지 못했으면 보내지 않는다. version 없이 보내면 서버가 기록이 있을 때 409를 준다
      if (seen?.historyDay !== day) {
        notice.message = failed && errorKind(failed) === 'notFound' ? TOGGLE_FAILURE.notFound : TOGGLE_FAILURE.network
        return routine
      }
      if (reread) {
        notice.message = DAY_CHANGED
        return routine
      }
      const body = { completed, ...(seen.todayVersion ? { version: seen.todayVersion } : {}) }
      const written = await request(`/api/routine-records/${encodeURIComponent(routine.id)}/history/${day}`, { method: 'PUT', body: JSON.stringify(body) })
      if (expected !== generation) return routine
      // 서버가 받았으므로 이력을 다시 읽지 못해도 체크는 저장한 대로 보인다(DEC-162). 다음 누름에는 새 version을 보낸다
      const now = derived.get(routine.id)
      if (now?.historyDay === day) {
        const stored = { done: completed, todayVersion: written?.version ?? now.todayVersion }
        Object.assign(now, stored)
        const row = synced.state.items.find((item) => item.id === routine.id)
        if (row) Object.assign(row, stored)
      }
      if (await loadHistory(routine) && expected === generation) notice.message = SAVED_BUT_STALE
    } catch (error) {
      error.kind ??= errorKind(error)
      if (expected !== generation) return routine
      notice.message = error.kind === 'invalid' || error.timeout ? error.message : TOGGLE_FAILURE[error.kind] ?? '오늘 완료를 저장하지 못했어요. 잠시 뒤 다시 눌러 주세요.'
      if (error.kind === 'conflict') await loadHistory(routine)
      // 저장됐는지 모르므로 이력을 다시 읽어 확인할 수 있게 한다. 응답을 기다리며 단추를 더 잠그지 않는다
      else if (error.timeout) void loadHistory(routine)
    } finally {
      busy.delete(routine.id)
    }
    return synced.state.items.find((item) => item.id === routine.id) ?? routine
  }

  /** 중지·쉬는 날·반복 변경은 이력 계산을 바꾸므로 저장 뒤 그 루틴의 이력을 다시 불러온다. */
  async function update(record, fields) {
    const saved = await synced.update(record, fields)
    if (synced.onServer() && saved) await loadHistory(saved)
    return synced.onServer() ? synced.state.items.find((item) => item.id === record.id) ?? saved : saved
  }

  /** 알림에서 루틴을 완료·건너뛴 뒤 한 루틴을 다시 읽는다. 목록(쉬는 날·version)과 이력(오늘 완료)은 앱을 연 뒤 한 번만 읽으므로, 다시 읽지 않으면 같은 화면에서 낡은 값으로 남는다. */
  async function refreshRoutine(id) {
    if (!synced.onServer()) return
    await synced.reload()
    const row = synced.state.items.find((item) => item.id === id)
    if (row) await loadHistory(row)
  }

  /** 읽어 둔 목록에 없는 루틴(지워졌거나 목록을 읽은 뒤 다른 탭에서 만든 루틴) 한 건을 직접 읽는다. 목록·이력은 건드리지 않고, 로컬 모드·404·네트워크 실패는 null이다(알림함의 되돌리기 링크 판단용). */
  async function readOne(id) {
    if (!synced.onServer()) return null
    const expected = generation
    try {
      const row = await request(`/api/routine-records/${encodeURIComponent(id)}`)
      return expected === generation && row && typeof row === 'object' ? toLocal(row) : null
    } catch {
      return null
    }
  }

  /** 로컬 자료 이전 항목. 시연 루틴은 제목·시각으로 구분한다(Q-11). 오늘 완료했으면 오늘 수행 기록도 옮긴다. */
  function migrationEntry({ label, seeds }) {
    return {
      kind: 'routine', label, local: synced.local, seeds, fields: ['title', 'time'],
      async adopt(item) {
        await ready()
        const created = await synced.create({ ...item, startDate: item.startDate ?? today(), duration: item.duration ?? 30 }, { idempotencyKey: `local:routine:${item.id}` })
        if (item.done) {
          const day = today(), path = `/api/routine-records/${encodeURIComponent(created.id)}/history`
          try {
            await request(`${path}/${day}`, { method: 'PUT', body: JSON.stringify({ completed: true }) })
          } catch (error) {
            // 오늘이 회차가 아니거나 쉬는 날이면(400) 완료 기록만 옮기지 않는다
            const kind = error.kind ?? errorKind(error)
            // 409는 계정에 그 회차 기록이 정말 있을 때만 그 값을 두고 넘어간다
            const recorded = async () => (await request(`${path}?from=${day}&to=${day}`))?.items?.some((row) => row.date === day && row.version > 0)
            if (kind !== 'invalid' && !(kind === 'conflict' && await recorded())) throw error
          }
        }
        synced.forgetLocal(item)
      },
    }
  }

  // 완료 여부를 아직 모르는 루틴의 상태를 목록 상태와 같은 모양으로 준다. 화면은 ListLoadState로 알리고 다시 읽는다
  const unread = () => synced.state.items.filter((item) => !item.historyLoaded)
  const history = {
    mode: synced.mode,
    state: {
      get loaded() { return !unread().length },
      get loading() { return unread().some((item) => !failedHistory.has(item.id)) },
      get error() { return unread().some((item) => failedHistory.has(item.id)) },
    },
    reload: () => Promise.all(unread().map(loadHistory)),
  }

  return {
    ...synced,
    notice,
    history,
    historyFailed: (routine) => failedHistory.has(routine?.id),
    update,
    toggleToday,
    loadHistory,
    refreshDay,
    refreshRoutine,
    readOne,
    isBusy: (routine) => busy.has(routine?.id),
    migrationEntry,
    /** 목록과 이력을 다 불러올 때까지 기다린다(테스트용). */
    async whenSettled() {
      for (let i = 0; i < 100 && owner() && !synced.state.loaded; i++) await new Promise((resolve) => setTimeout(resolve, 2))
      await nextTick()
      await settling
    },
    stop() { synced.stop(); scope.stop() },
  }
}
