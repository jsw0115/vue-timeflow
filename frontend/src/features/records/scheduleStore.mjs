// 일정 목록을 로그인 여부에 따라 서버(/api/schedules)·로컬로 나눠 저장하고, "이 회차부터" 분할의 두 요청을 한 동작처럼 다룬다(PR-07 4단계).
import { shallowReactive } from 'vue'
import { session } from '../auth/session.js'
import { apiRequest } from '../auth/apiRequest.js'
import { uuid } from '../../utils/uuid.mjs'
import { createRecordClient, errorKind } from './recordClient.mjs'
import { createSyncedCollection } from './syncedCollection.mjs'

/** 서버가 받는 일정 필드(FeatureType.SCHEDULE). 화면의 time·date·tag·state는 여기서 다시 만든다. */
const FIELDS = ['title', 'body', 'category', 'startDate', 'endDate', 'startTime', 'endTime', 'color', 'attendeeIds', 'recurrence']

export function scheduleFromServer(row) {
  const values = Object.fromEntries(FIELDS.filter((key) => row[key] !== undefined).map((key) => [key, row[key]]))
  return {
    ...values, id: row.id, version: row.version,
    title: row.title ?? '', body: row.body ?? '', category: row.category ?? '', color: row.color ?? '', attendeeIds: row.attendeeIds ?? [],
    time: row.startTime, date: `${row.startDate} ${row.startTime}`, tag: row.category ?? '', state: '예정',
  }
}

/** 서버 허용 필드만 보낸다. 참석자는 계정 ID(문자열)만 받으므로 이 브라우저 주소록의 연락처(숫자 ID)는 뺀다(Q-21과 같은 이유). */
export function scheduleBody(fields) {
  const body = Object.fromEntries(FIELDS.filter((key) => fields[key] !== undefined).map((key) => [key, fields[key]]))
  body.title = (fields.title ?? '').trim()
  body.attendeeIds = (fields.attendeeIds ?? []).filter((id) => typeof id === 'string')
  return body
}
const localAttendees = (event) => (event.attendeeIds ?? []).filter((id) => typeof id !== 'string').length
/** 원래 반복이 분할에서 보낸 head대로 끝났는가. 필드 순서·빈 값과, 남은 앞부분의 예외가 그사이 바뀐 것은 따지지 않는다. */
const endedAs = (rule, head) => rule?.endMode === head.endMode && rule.until === head.until && !(rule.exceptions ?? []).some((item) => item.date > head.until)
/** 서버가 반영하지 않은 것이 확실한 실패(notApplied, 4xx). */
const notTaken = (error) => !!error.notApplied || (error.status >= 400 && error.status < 500)

export function createScheduleStore({ local, request = apiRequest, owner = () => session.userId }) {
  const synced = createSyncedCollection({ local, client: createRecordClient({ request, path: '/api/schedules', paged: true }), owner, toLocal: scheduleFromServer, toBody: scheduleBody })

  /**
   * 원래 일정을 확인하려고 목록을 다시 읽고, who 계정의 서버 값이 들어왔는지 알려준다.
   * reload는 던지지 않는다. 실패는 error에 남고, 다른 읽기나 계정 전환에 밀리면 loading·loaded·owner로만 알 수 있다.
   */
  async function reread(who) {
    await synced.reload()
    const { error, loading, loaded } = synced.state
    return !error && !loading && loaded && owner() === who
  }
  const rowOf = (record) => synced.state.items.find((row) => row.id === record.id)

  // 지우지 못했거나 확인하지 못해 남은 새 일정. 다른 일정을 열거나 화면을 다시 만들어도 저장을 막아야 해서 여기에 둔다.
  // 계정별 키라 다른 계정에는 보이지 않고, 같은 계정으로 돌아오면 다시 막는다
  const leftovers = shallowReactive(new Map())
  const leftover = (id) => leftovers.get(`${owner()}:${id}`)

  /**
   * 원래 일정(id)에 남은 새 일정을 다시 확인한다. 'saved'(원래 일정이 잘려 있음), 'removed'(새 일정이 남아 있지 않음),
   * 'changed'(다른 곳에서 바뀌어 지우지 않음), ''(못 읽었거나 지우지 못했거나 지우는 중). 'saved'와 'removed'면 더 막지 않는다.
   */
  async function recheckSplit(id) {
    const who = owner(), key = `${who}:${id}`, entry = leftovers.get(key)
    // 다른 곳에서 시작한 삭제가 아직 끝나지 않았으면 그 결과를 모른다. 다시 보낸 삭제는 기다리지 않고 바로 돌아온다. 읽는 사이 시작할 수 있어 읽은 뒤에 본다
    if (!entry || !(await reread(who)) || synced.isPending(entry.created)) return ''
    // 읽는 사이 다른 호출이 정리하고 그 뒤 새 일정이 또 남았으면, 그 막힘은 이 호출이 풀 것이 아니다
    if (leftovers.has(key) && leftovers.get(key) !== entry) return ''
    const { record, head, created, rejected } = entry
    const original = rowOf(record), tail = rowOf(created)
    // 거절이 확실했으면 새 일정은 중복이다. 결과를 몰랐으면 원래 일정이 잘렸는지 보고, 아니면 보낸 version 그대로일 때만 지운다
    const applied = !rejected && !!tail && endedAs(original?.recurrence, head)
    if (!applied && tail) {
      if (tail.version !== created.version || (!rejected && original?.version !== record.version)) return 'changed'
      try { await synced.remove(created) } catch { return '' }
    }
    leftovers.delete(key)
    return applied ? 'saved' : 'removed'
  }

  // 결과를 모른 채 끝난 새 일정 만들기. `계정:원래 일정`별 { key, body, edited }. 같은 키로 다시 보내 하나만 생기게 한다(IMP-072 (3))
  // shortcut: 새로고침하면 잊는다. 새로고침 뒤의 재시도까지 막아야 하면 sessionStorage에 둔다
  const unanswered = new Map()
  // 나누는 중인 `계정:원래 일정`. 겹친 두 나누기는 같은 새 일정을 받을 수 있어, 늦은 쪽의 되돌리기가 앞쪽의 새 일정을 지운다
  const splitting = new Set()

  /** 분할의 새 일정. 앞서 결과를 모른 요청이 있으면 그 키와 내용을 먼저 다시 보내 처음 만든 일정을 받고, 그 뒤에 내용을 고쳤으면 그 일정을 고친다. */
  async function createTail(slot, tail) {
    const body = JSON.stringify(scheduleBody(tail))
    const sent = unanswered.get(slot)
    if (sent) {
      let found
      try {
        found = await synced.create(JSON.parse(sent.body), { idempotencyKey: sent.key })
      } catch (error) {
        // 404는 처음 만든 일정이 지워진 것, 400은 만들어진 적이 없는 것이다. 그 밖의 거절은 이번 요청만의 것이라 첫 요청의 결과는 여전히 모른다
        if (error.status !== 404 && error.status !== 400) throw error
        unanswered.delete(slot)
      }
      if (found) {
        // edited: 고치기가 반영됐는지 모른 채 입력을 처음 내용으로 되돌려도 다시 고친다
        if (sent.edited || body !== sent.body) {
          sent.edited = true
          try {
            found = await synced.update(found, tail)
          } catch (error) {
            // 새 일정의 충돌·삭제를 원래 일정의 것으로 알면 비교 화면이 다른 일정을 연다
            if (['conflict', 'unread', 'notFound'].includes(error.kind)) { error.kind = 'server'; delete error.latest }
            throw error
          }
        }
        unanswered.delete(slot)
        return found
      }
    }
    const key = uuid()
    try {
      return await synced.create(tail, { idempotencyKey: key })
    } catch (error) {
      if (!notTaken(error)) unanswered.set(slot, { key, body })
      throw error
    }
  }

  /**
   * "이 회차부터" 분할. 새 일정을 먼저 만들고 원래 일정의 반복을 그 전날에서 끝낸다(IM-14 위험 표).
   * 원래 일정 수정이 실패하면 만든 일정을 지워 회차가 겹치지 않게 한다.
   * 결과를 모르는 실패(시간 초과·끊김·5xx)면 서버에 반영됐을 수 있어 목록을 다시 읽는다. 반영됐으면 성공이고, 확인하지 못하면 만든 일정을 지우지 않는다.
   * 만든 일정이 남으면 error.orphan에 담고 leftover(원래 id)로 남긴다.
   */
  async function split(record, head, tailFields) {
    const { id, version, ...tail } = tailFields
    if (!synced.onServer()) {
      await synced.update(record, { recurrence: head })
      return synced.create(tail)
    }
    const who = owner(), slot = `${who}:${record.id}`
    if (splitting.has(slot)) throw Object.assign(new Error('저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.'), { kind: 'busy' })
    splitting.add(slot)
    try { return await splitOnServer(who, record, head, tail) } finally { splitting.delete(slot) }
  }

  async function splitOnServer(who, record, head, tail) {
    const created = await createTail(`${who}:${record.id}`, tail)
    try {
      await synced.update(record, { recurrence: head })
    } catch (error) {
      error.kind ??= errorKind(error)
      // notApplied와 4xx는 바뀐 것이 없다. 그 밖(시간 초과·끊김(status 없음·0)·5xx·읽지 못한 2xx)은 반영됐을 수 있다
      const rejected = notTaken(error)
      const keep = () => {
        leftovers.set(`${who}:${record.id}`, { record, head, created, rejected })
        return Object.assign(error, { orphan: created })
      }
      if (!rejected) {
        // shortcut: 다시 읽은 직후에 늦은 수정이 반영되면 뒤 회차가 사라지는 짧은 틈이 남는다. 문제가 되면 서버가 나누기를 한 요청으로 처리한다
        if (!(await reread(who))) throw keep()
        if (endedAs(rowOf(record)?.recurrence, head)) return created
      }
      try { await synced.remove(created) } catch { keep() }
      throw error
    }
    return created
  }

  /** 로컬 자료 이전 항목. 시연 일정은 날짜가 앱을 연 날로 정해져 제목·시각으로 구분한다(Q-11). */
  function migrationEntry({ label, seeds }) {
    return {
      kind: 'event', label, local: synced.local, seeds, fields: ['title', 'startTime', 'endTime'],
      async adopt(item) {
        await synced.create(item, { idempotencyKey: `local:event:${item.id}` })
        synced.forgetLocal(item)
      },
      notes: (items) => ({ droppedAttendees: items.reduce((sum, event) => sum + localAttendees(event), 0) }),
    }
  }

  return { ...synced, split, leftover, recheckSplit, migrationEntry }
}
