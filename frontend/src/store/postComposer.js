import { eventStore, taskStore, routineStore } from './appState'
import { diaryStore, memoStore } from './writing'
import { moneyStore } from './money'
import { ddayStore, newDday } from './ddays'
import { moodCode } from '../utils/mood.mjs'
import { workRecordStore } from './workRecords'
import { reviewStore } from './plannerReviews'
import { newDoc, WIKI_SPACES, wikiStore } from './wiki'
import { localDate, rangeError, routineError, workRecordError } from '../utils/postValidation.mjs'
import { makeRecurrence, recurrenceError } from '../utils/recurrence.mjs'
import { dayBoundary } from '../features/records/dayBoundary.mjs'
import { createResender, saveResult } from '../features/records/resend.mjs'

// 커뮤니티 글은 서버 게시판(커뮤니티마다 다름)에서 쓴다. 전역 작성 창에서는 뺐다(PR-10 3단계)
export const postKinds = ['일정', '할 일', '루틴', '다이어리', '메모', 'D-Day', '머니로그', '회고', '업무 기록', '업무 위키']
export function makePostDraft(kind) {
  const today = dayBoundary.today()
  return { title: '', body: '', category: kind === '머니로그' ? '식비' : '개인', date: today, startDate: today, endDate: today,
    startTime: '09:00', endTime: kind === '업무 기록' ? '18:00' : '10:00', dueTime: '', priority: '보통', mood: 'calm',
    color: 'var(--c-cat-slate)', attendeeIds: [], time: '19:00', duration: 30, days: [0, 1, 2, 3, 4, 5, 6],
    recurrence: makeRecurrence(kind === '루틴' ? { frequency: 'weekly', weekdays: [0,1,2,3,4,5,6] } : {}), subtasks: [],
    goalCount: 1, goalUnit: '회', notify: true, reminderMinutes: 10, notifyDays: [1],
    amount: 0, type: kind === '업무 기록' ? '연차' : 'out', owner: '나', projectId: '', status: '예정',
    half: '오전', leaveDays: 1, location: '', partner: '', transport: '', expense: 0, booking: '', approval: '', claim: '',
    fromCompany: '', toCompany: '', role: '', handover: '', space: WIKI_SPACES[0], parentId: null }
}
const DATE_FIELDS = ['date', 'startDate', 'endDate']
/** 계정 정보가 오기 전에 열린 초안의 날짜를 계정 오늘로 맞춘다. 날짜를 하나라도 바꾼 초안은 기간이 어긋나지 않게 통째로 두고, 열면서 받은 날짜(keep)는 덮어쓰지 않는다. */
export function syncDraftDates(draft, initial, keep = []) {
  const today = dayBoundary.today()
  const own = DATE_FIELDS.filter((key) => !keep.includes(key))
  if (today === initial || !own.every((key) => draft[key] === initial)) return false
  for (const key of own) draft[key] = today
  return own.length > 0
}
/** 시작일 동기화 뒤의 "손대지 않음" 기준 스냅샷을 돌려준다. 손대지 않은 창이 동기화로 값이 바뀌었을 때만 새로 잡고, 손댄 창은 그대로 둔다(IMP-025). */
export function syncPristine(drafts, pristine, initial, keep = {}) {
  const untouched = JSON.stringify(drafts) === pristine
  const changed = Object.entries(drafts).map(([kind, draft]) => syncDraftDates(draft, initial, keep[kind]))
  return changed.includes(true) && untouched ? JSON.stringify(drafts) : pristine
}
const validDate = date => typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(+new Date(date + 'T12:00:00')) && localDate(new Date(date + 'T12:00:00')) === date
export function postDraftError(kind, draft) {
  if (!postKinds.includes(kind)) return '글 종류를 선택해주세요.'
  if (kind === '회고') {
    if (!draft.body.trim()) return '내용을 입력해주세요.'
  } else if (!draft.title.trim()) return '제목을 입력해주세요.'
  if (kind === '일정') return rangeError(draft.startDate, draft.startTime, draft.endDate, draft.endTime) || recurrenceError(draft.recurrence, draft.startDate)
  if (kind === '루틴') return routineError(draft)
  if (kind === '업무 기록') return workRecordError(draft)
  if (['다이어리', 'D-Day', '머니로그', '회고'].includes(kind) && !validDate(draft.date)) return '올바른 날짜를 입력해주세요.'
  if (kind === '할 일' && draft.date && !validDate(draft.date)) return '올바른 마감일을 입력해주세요.'
  if (kind === '할 일' && draft.dueTime && !draft.date) return '마감 시각은 마감일과 함께 정해 주세요.'
  if (kind === '할 일' && draft.dueTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(draft.dueTime)) return '마감 시각을 확인해 주세요.'
  if (kind === '할 일' && draft.subtasks?.some(item => !item.title.trim())) return '체크리스트 항목 이름을 입력해주세요.'
  if (kind === '머니로그' && (!Number.isFinite(draft.amount) || draft.amount <= 0)) return '금액을 0보다 크게 입력해주세요.'
  return ''
}
const text = (draft) => ({ title: draft.title.trim(), body: draft.body.trim() })
/** 종류마다 저장소의 create와 update에 넘기는 값. 회고는 날짜마다 하나라 여기에 없다. */
const VALUES = {
  '할 일': (draft) => ({ ...text(draft), date: draft.date, dueTime: draft.date ? draft.dueTime ?? '' : '', category: draft.category, priority: draft.priority }),
  // 서버는 계정 ID인 참석자만 받는다
  '일정': (draft) => ({ ...text(draft), startDate: draft.startDate, endDate: draft.endDate, startTime: draft.startTime, endTime: draft.endTime, date: draft.startDate + ' ' + draft.startTime, time: draft.startTime, category: draft.category, tag: draft.category, state: '예정', color: draft.color, attendeeIds: draft.attendeeIds.filter((id) => !eventStore.onServer() || typeof id === 'string'), recurrence: makeRecurrence(draft.recurrence) }),
  '루틴': (draft) => ({ ...text(draft), category: draft.category, startDate: draft.startDate, recurrence: makeRecurrence(draft.recurrence), time: draft.time, duration: draft.duration, days: [...draft.days].sort(), goal: { count: draft.goalCount, unit: draft.goalUnit }, notify: draft.notify, reminderMinutes: draft.reminderMinutes, done: false, streak: 0, best: 0, history: [0, 0, 0, 0, 0, 0, 0], paused: false }),
  '다이어리': (draft) => ({ ...text(draft), date: draft.date, mood: moodCode(draft.mood) ?? undefined }),
  '메모': (draft) => ({ ...text(draft), time: localDate(), color: '', actionable: false }),
  'D-Day': (draft) => newDday({ ...text(draft), category: draft.category, date: draft.date, notifyDays: [...draft.notifyDays] }),
  '머니로그': (draft) => ({ ...text(draft), date: draft.date, amount: draft.type === 'out' ? -draft.amount : draft.amount, type: draft.type, category: draft.type === 'in' ? '수입' : draft.category }),
  '업무 위키': (draft) => newDoc({ ...text(draft), space: draft.space, parentId: draft.parentId }),
  '업무 기록': (draft) => ({
    ...text(draft), type: draft.type, owner: draft.owner, projectId: draft.projectId, status: draft.status, startDate: draft.startDate, endDate: draft.endDate, startTime: draft.startTime, endTime: draft.endTime, half: draft.half, leaveDays: draft.type === '반차' ? 0.5 : draft.type === '연차' ? draft.leaveDays : 0,
    ...(['외근', '출장'].includes(draft.type) && { location: draft.location, partner: draft.partner, transport: draft.transport ?? '', expense: draft.expense || 0, booking: draft.booking ?? '', approval: draft.approval ?? '', claim: draft.claim ?? '' }),
    ...(draft.type === '이직' && { fromCompany: draft.fromCompany, toCompany: draft.toCompany, role: draft.role, handover: draft.handover }),
  }),
}
const storeOf = (kind) => ({ '할 일': taskStore, '일정': eventStore, '루틴': routineStore, '다이어리': diaryStore, '메모': memoStore, 'D-Day': ddayStore, '머니로그': moneyStore, '회고': reviewStore, '업무 기록': workRecordStore, '업무 위키': wikiStore })[kind]

// 결과를 모르는 생성을 처음 키로 다시 보내는 종류. 루틴은 키를 쓰지 않고, 회고는 만들기가 따로 없다
const keyed = (kind) => Boolean(VALUES[kind]) && kind !== '루틴'
const senders = new Map()
function senderOf(kind) {
  if (!senders.has(kind)) senders.set(kind, createResender(storeOf(kind).toBody))
  return senders.get(kind)
}
/** 이 자리(slot)에서 보내는 중이거나 결과를 모르는 요청(createResender의 pending). 없으면 null이다. */
export function pendingPost(slot, kind, draft) {
  const sent = keyed(kind) ? senderOf(kind).pending(slot, VALUES[kind](draft)) : null
  // 할 일을 만들었다는 답만으로는 체크리스트까지 저장된 것이 아니다
  return sent && kind === '할 일' && draft.subtasks?.length ? { ...sent, edited: true } : sent
}
export const restorePost = (slot, kind, sent) => senderOf(kind).restore(slot, sent)
/** savePostDraft의 결과를 useKeptDraft의 finish()에 줄 값으로 바꾼다. */
export function postResult(result, slot, kind, draft) {
  if (result.ok) return result.value ? 'saved' : 'refused'
  return pendingPost(slot, kind, draft) ? 'unknown' : saveResult(result.error, { keyed: keyed(kind) })
}

/** 할 일을 만들고 체크리스트를 보낸다. 체크리스트까지 끝나야 처음 키를 잊는다. */
async function saveTask(slot, values, subtasks, progress) {
  const sender = senderOf('할 일'), again = Boolean(sender.pending(slot, values))
  let previous = progress, first
  if (!previous) {
    const task = await sender.run(slot, values, {
      send: (body, key) => { first = { key, body }; return taskStore.create(body, { idempotencyKey: key, offline: !subtasks.length && !again }) },
      amend: (row, now) => taskStore.update(row, now),
    })
    previous = { task, ...(!again && { baseline: [] }) }
    if (subtasks.length) sender.restore(slot, { ...first, edited: true })
  }
  await taskStore.createWithChecklist(values, subtasks, previous)
  sender.clear(slot)
}
/**
 * 검증한 초안을 저장한다. 서버에 저장하는 종류는 서버 성공 응답 뒤에 true가 되고, 실패하면 오류를 던져 화면이 입력을 남기게 한다.
 * progress는 할 일을 만든 뒤 체크리스트 일부가 실패했을 때 이어서 저장할 진행 상태다(PR-07).
 * slot은 이 입력의 자리다. 주면 앞서 결과를 모른 생성을 처음 키와 본문으로 먼저 다시 보내 하나만 생기게 한다(DEC-339).
 */
export async function savePostDraft(kind, draft, progress = null, { slot } = {}) {
  if (postDraftError(kind, draft)) return false
  // base는 창을 열 때 본 회고다. 다른 기기에서 먼저 고쳤거나 만들었으면 충돌(error.latest)로 알린다
  if (kind === '회고') { await reviewStore.save(draft.date, draft.body.trim(), draft.base); return true }
  const store = storeOf(kind), values = VALUES[kind](draft), subtasks = draft.subtasks ?? []
  const offline = kind === '메모'
  if (!slot || !keyed(kind) || !store.onServer()) {
    if (kind === '할 일') await store.createWithChecklist(values, subtasks, progress)
    else await store.create(values, { offline })
    return true
  }
  try {
    if (kind === '할 일') await saveTask(slot, values, subtasks, progress)
    else {
      const again = Boolean(pendingPost(slot, kind, draft))
      await senderOf(kind).run(slot, values, { send: (body, idempotencyKey) => store.create(body, { idempotencyKey, offline: offline && !again }), amend: (row, now) => store.update(row, now) })
    }
  } catch (error) {
    // 이 창에는 비교 화면이 없다. 먼저 만들어진 글을 덮지 않고 확인하게 한다
    if (error.changed) Object.assign(error, { kind: 'invalid', message: '이미 저장됐을 수 있어요. 목록을 확인한 뒤 저장해 주세요.' })
    throw error
  }
  return true
}

/** 계정 저장을 지원하는 종류의 지금 저장 방식('server' 또는 'local'). 아직 이 브라우저에만 저장하는 종류는 null이다(PR-07). */
export function postStorageMode(kind) {
  return storeOf(kind)?.mode.value ?? null
}
