// 일정 목록을 로그인 여부에 따라 서버(/api/schedules)·로컬로 나눠 저장하고, "이 회차부터" 나누기를 한 요청으로 보낸다(PR-07 4단계, DEC-338·DEC-339).
import { session } from '../auth/session.js'
import { apiRequest } from '../auth/apiRequest.js'
import { createRecordClient } from './recordClient.mjs'
import { createResender } from './resend.mjs'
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
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b)

export function createScheduleStore({ local, request = apiRequest, owner = () => session.userId }) {
  const synced = createSyncedCollection({ local, client: createRecordClient({ request, path: '/api/schedules', paged: true }), owner, toLocal: scheduleFromServer, toBody: scheduleBody })

  // 결과를 모르는 나누기. 자리는 `계정:원래 일정`이다. version은 목록을 다시 읽으면 달라져 견주지 않는다
  const resender = createResender({ same: (a, b) => a.date === b.date && equal(a.tail, b.tail) })
  const slot = (id) => `${owner()}:${id}`
  const splitBody = ({ version, date, tail }) => ({ version, date, tail: scheduleBody(tail) })

  /**
   * "이 회차부터" 나누기. 원래 일정(record)은 date 전날에서 끝나고 tailFields가 새 일정이 된다. { original, tail }을 돌려준다.
   * 로그인 상태에서는 서버가 한 요청으로 처리해, 실패하면 아무것도 바뀌지 않는다. head는 로그아웃 상태에서만 쓴다.
   * 결과를 모르는 실패 뒤에는 처음 키와 본문을 먼저 다시 보내고, 그사이 고친 내용은 받은 새 일정에 맞춘다.
   */
  async function split(record, head, { id, version, ...tail }, date) {
    if (!synced.onServer()) return { original: await synced.update(record, { recurrence: head }), tail: await synced.create(tail) }
    const place = slot(record.id)
    const options = {
      send: (body, idempotencyKey) => synced.split(record, body, { idempotencyKey }),
      // 409는 처음 요청이 반영되지 않은 것이다. 그 뒤 비교 화면에서 최신 기준을 골랐으면 지금 입력을 보낸다
      forget: (error, first) => error.status === 400 || error.kind === 'notFound' || (error.status === 409 && record.version !== first.version),
      // 나눌 날짜가 다르면 다른 나누기다. 처음 요청이 반영돼 있었으면 409로 비교하게 된다(DEC-435)
      fresh: (first, next) => first.date !== next.date,
      made: (found, next) => ({ version: found.tail?.version, body: { date: next.date, tail: found.tail && scheduleBody(found.tail) } }),
      async amend(found) {
        if (!found.tail) { resender.clear(place); throw Object.assign(new Error('저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.'), { kind: 'server' }) }
        try {
          return { ...found, tail: await synced.update(found.tail, tail) }
        } catch (error) {
          // 새 일정의 충돌·삭제를 원래 일정의 것으로 알면 비교 화면이 다른 일정을 연다
          if (['conflict', 'unread', 'notFound'].includes(error.kind)) { error.kind = 'server'; delete error.latest }
          throw error
        }
      },
    }
    const send = () => resender.run(place, splitBody({ version: record.version, date, tail }), options)
    // 새 일정을 그사이 다른 곳에서 고쳤으면 덮지 않는다. 원래 일정은 이미 나뉘어 있어 새 키의 요청이 409로 비교하게 한다
    const result = await send().catch((error) => { if (!error.changed) throw error; return send() })
    // 저장된 뒤 새 일정이 지워졌다. 목록을 다시 읽어 지금 모습을 보인다
    if (!result.tail) void synced.reload()
    return result
  }
  /** 보내는 중이거나 결과를 모르는 나누기. body는 지금 입력의 { date, tail }이다(resend.mjs의 pending). */
  const pendingSplit = (id, body) => resender.pending(slot(id), splitBody(body))
  const restoreSplit = (id, sent) => resender.restore(slot(id), sent)
  /** 편집 창을 새로 열 때 부른다. 다음 나누기는 앞 요청을 다시 보내지 않고 새 키로 간다(DEC-435). */
  const forgetSplit = (id) => resender.clear(slot(id))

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

  return { ...synced, split, pendingSplit, restoreSplit, forgetSplit, migrationEntry }
}
