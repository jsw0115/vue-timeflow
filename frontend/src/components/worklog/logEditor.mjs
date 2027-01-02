// 업무일지 화면의 상태와 동작(설계 5-1·11-1·11-2). 요청·확인 창·계정을 밖에서 받아 DOM 없이 시험한다. 공수는 workSummary로만 센다.
import { computed, onScopeDispose, reactive, ref, shallowRef, watch } from 'vue'
import { addDays, norm, summarize, weekStart, workedItems } from '../../features/work/workSummary.mjs'
import { hasHidden, hideSecrets, sameHidden, secretLines, showSecrets } from '../../features/work/secrets.mjs'
import { createSaveState, saveFailureMessage } from '../../features/records/saveState.mjs'
import { errorKind } from '../../features/records/recordClient.mjs'
import { saveResult } from '../../features/records/resend.mjs'
import { korean } from '../../features/i18n/translate.mjs'

export const STATUS_TEXT = { done: '완료', doing: '진행 중', planned: '예정' }
export const LEAVE_TYPES = ['연차', '반차', '휴무']
/** 서버(FeatureInput) 상한과 같다. */
export const LIMITS = { items: 50, details: 50, line: 500, text: 200 }
const REST_TEXT = { leave: '연차', half: '반차', off: '휴무', holiday: '휴일' }
const DAY_TIMES = ['09:00', '18:00'], HALF_TIMES = { 오전: ['09:00', '13:00'], 오후: ['14:00', '18:00'] }
const MD_ERROR = '0보다 크고 1 이하인 수를 소수 둘째 자리까지 적어 주세요. 없으면 비워 두세요.'
const SHOWN_LINES = 5, SHOWN_LENGTH = 100
const GONE_KEPT = '업무일지는 지워졌어요. 저장하지 않은 입력은 남겨 두었고, 저장하면 다시 만들어요.'

const filled = (md) => md !== '' && md != null
const validMd = (md) => Number.isFinite(md) && md > 0 && md <= 1 && Math.abs(md * 100 - Math.round(md * 100)) < 1e-9
const detailLines = (text) => text.split('\n').map((line) => line.trimEnd()).filter(Boolean)
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

export function toDraft(record, date) {
  const features = {}
  for (const row of record?.features ?? []) (features[row.projectId] ??= {})[norm(row.sub)] = row.md
  return {
    date, startTime: record?.startTime ?? '', endTime: record?.endTime ?? '',
    items: (record?.items ?? []).map((item) => ({ id: item.id, projectId: item.projectId, projectName: item.projectName ?? '', sub: item.sub ?? '', title: item.title, detail: (item.details ?? []).join('\n'), status: item.status, excluded: item.excluded === true })),
    split: (record?.shares ?? []).length > 0,
    shares: Object.fromEntries((record?.shares ?? []).map((share) => [share.projectId, share.md])),
    features,
  }
}

/** 만료 때 보관하는 모양. 하위 구분은 사용자가 지은 이름이라 키로 두지 않고 줄로 바꾼다. */
const packed = ({ shares, features, ...rest }) => ({ ...rest, shares: Object.entries(shares), features: Object.entries(features).flatMap(([projectId, subs]) => Object.entries(subs).map(([sub, md]) => [projectId, sub, md])) })
function unpacked({ shares, features: rows, ...rest }) {
  const features = {}
  for (const [projectId, sub, md] of rows) (features[projectId] ??= {})[sub] = md
  return { ...rest, shares: Object.fromEntries(shares), features }
}

/** 공수로 세는 항목을 프로젝트별로 묶고 하위 구분을 모은다(빈 것도 한 가지). */
function workedProjects(items, nameOf) {
  const found = new Map()
  for (const item of workedItems({ items })) {
    if (!item.projectId) continue
    const project = found.get(item.projectId) ?? found.set(item.projectId, { projectId: item.projectId, name: nameOf(item), subs: new Map() }).get(item.projectId)
    if (!project.subs.has(norm(item.sub))) project.subs.set(norm(item.sub), item.sub.trim())
  }
  return [...found.values()].map((project) => ({ ...project, subs: [...project.subs].map(([key, sub]) => ({ key, sub })) }))
}

/** 서버가 아는 필드만 담는다(모르는 필드는 400). 지금 세지 않는 프로젝트·하위 구분에 적힌 MD는 버린다. */
export function toLog(draft, nameOf = (item) => item.projectName) {
  const projects = workedProjects(draft.items, nameOf)
  const log = {
    // 서버는 빈 시각 글자를 받지 않는다. 적지 않은 시각은 칸을 두지 않는다
    date: draft.date, ...(draft.startTime ? { startTime: draft.startTime } : {}), ...(draft.endTime ? { endTime: draft.endTime } : {}),
    items: draft.items.map((item) => ({ id: item.id, projectId: item.projectId, projectName: nameOf(item), sub: item.sub.trim(), title: item.title.trim(), details: detailLines(item.detail), status: item.status, excluded: item.excluded })),
    shares: draft.split ? projects.filter(({ projectId }) => filled(draft.shares[projectId])).map(({ projectId }) => ({ projectId, md: draft.shares[projectId] })) : [],
  }
  const features = projects.filter(({ subs }) => subs.length > 1).flatMap(({ projectId, subs }) => subs
    .filter(({ key }) => filled(draft.features[projectId]?.[key]))
    .map(({ key, sub }) => ({ projectId, sub, md: draft.features[projectId][key] })))
  return features.length ? { ...log, features } : log
}

/** 달력 한 칸: rest는 쉬는 까닭, shape·text는 기록 상태다. 셋 다 글자·모양으로 보인다. */
export function dayMark(day, log, holidayName) {
  const rest = day.kind === 'holiday' && holidayName ? holidayName : REST_TEXT[day.kind] ?? ''
  const [shape, text] = day.state === 'needsSplit' ? ['check', '나누기 필요']
    : day.mismatch ? ['check', '공수 확인']
      : log?.items?.length ? ['done', '기록']
        : day.state === 'unknown' ? ['empty', '비어 있음'] : ['', '']
  return { rest, shape, text }
}

const shiftMonth = (month, delta) => { const d = new Date(`${month}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + delta); return d.toISOString().slice(0, 7) }

const isDate = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(+new Date(value + 'T00:00:00Z'))

/** first()는 처음 열 날짜다. 날짜가 아니면 오늘을 연다. lost()는 로그인이 끝나거나 계정이 바뀌어 적던 글이 사라질 때 부른다. 화면이 글을 보관했으면 먼저 empty()로 비워 부르지 않는다. begin()은 useKeptDraft의 것이다. */
export function createLogEditor({ client, owner, today, first = () => '', settled, projects, confirm, dismiss, createLeave, createProject, newId, lost = () => {}, begin = () => () => {}, tr = korean, dayText = (date) => date }) {
  const month = ref(''), date = ref(''), status = ref('login'), stale = ref(false)
  const data = shallowRef(null), base = shallowRef(null), conflict = shallowRef(null)
  const draft = ref(toDraft(null, '')), tried = ref(false)
  const saving = shallowRef(createSaveState())
  const history = ref(null), leaving = ref(false), leaveError = ref(''), removeError = ref('')
  // 지우는 요청은 날짜를 옮겨도 이어지므로 날짜로 둔다(값은 그 삭제의 결과). unseen은 다른 날을 보는 동안 지우지 못한 날과 그 까닭이다
  const removals = reactive(new Map()), unseen = reactive(new Map())
  // view는 지금 보는 계정·날짜, loads는 마지막 달력 읽기, account는 계정이다. 늦은 응답은 번호가 다르면 버린다
  let view = 0, loads = 0, account = 0, loading = false, pending = null, asking = 0
  // 지우지 못했다고 알린 날의 차례. mayLeave는 부른 뒤에 붙은 것만 본다
  const failures = []

  const nameOf = (item) => projects().find((project) => project.id === item.projectId)?.title ?? item.projectName
  const log = computed(() => toLog(draft.value, nameOf))
  const dirty = computed(() => !same(log.value, toLog(toDraft(base.value, date.value), nameOf)))
  const removing = computed(() => removals.has(date.value))
  const missed = computed(() => { const [first] = unseen; return first ? { date: first[0], reason: first[1] } : null })
  const range = computed(() => ({ from: weekStart(`${month.value}-01`), to: addDays(weekStart(addDays(`${shiftMonth(month.value, 1)}-01`, -1)), 6) }))

  // 달력은 저장된 기록으로, 공수 줄은 적고 있는 내용으로 센다. 저장 전 내용을 '기록'으로 보이지 않기 위해서다
  const summary = computed(() => (data.value && date.value ? summarize({ ...range.value, today: today(), ...data.value }) : null))
  const day = computed(() => (data.value && date.value ? summarize({ from: date.value, to: date.value, today: today(), ...data.value, logs: [log.value] }).days[0] : null))
  const holidayName = (at) => data.value?.holidays.find((holiday) => holiday.date === at)?.name
  const logOn = (at) => data.value?.logs.find((row) => row.date === at) ?? null
  const cells = computed(() => {
    if (!month.value) return []
    const out = []
    for (let at = range.value.from; at <= range.value.to; at = addDays(at, 1)) {
      const row = summary.value?.days[out.length]
      out.push({ date: at, out: !at.startsWith(month.value), today: at === today(), ...(row ? dayMark(row, logOn(at), holidayName(at)) : { rest: '', shape: '', text: '' }) })
    }
    return out
  })
  const worked = computed(() => workedProjects(draft.value.items, nameOf))
  const featureProjects = computed(() => worked.value.filter((project) => project.subs.length > 1))

  const errors = computed(() => {
    const out = {}
    if (!tried.value) return out
    for (const item of draft.value.items) {
      if (!item.projectId) out[`${item.id}:project`] = '프로젝트를 골라 주세요.'
      if (!item.title.trim()) out[`${item.id}:title`] = '제목을 적어 주세요.'
      const lines = detailLines(item.detail)
      if (lines.length > LIMITS.details || lines.some((line) => line.length > LIMITS.line)) out[`${item.id}:detail`] = '세부 내용은 50줄까지, 한 줄에 500자까지 적을 수 있어요.'
    }
    for (const share of log.value.shares) if (!validMd(share.md)) out[`share:${share.projectId}`] = MD_ERROR
    for (const feature of log.value.features ?? []) if (!validMd(feature.md)) out[`feature:${feature.projectId}:${norm(feature.sub)}`] = MD_ERROR
    return out
  })

  async function ask(opts) {
    asking++
    try { return await confirm(opts) } finally { asking-- }
  }
  function closePanels() { history.value = null; leaving.value = false; leaveError.value = ''; removeError.value = '' }
  function fill(record) { base.value = record; draft.value = toDraft(record, date.value); tried.value = false }
  function show(nextDate, nextMonth) {
    view++
    closePanels()
    removeError.value = unseen.get(nextDate) ?? ''
    unseen.delete(nextDate)
    // 앞 날짜의 저장 결과가 새 날짜에 보이지 않게 새로 만든다
    saving.value = createSaveState()
    conflict.value = null
    date.value = nextDate
    if (nextMonth === month.value && data.value) { fill(logOn(nextDate)); return }
    month.value = nextMonth
    data.value = null
    fill(null)
    void load()
  }

  async function load() {
    const at = ++loads
    loading = true
    stale.value = false
    if (!data.value) status.value = 'loading'
    try {
      const result = await client.days(range.value.from, range.value.to)
      if (at !== loads) return
      data.value = result
      status.value = 'ready'
      // 적던 글이 있으면 두고, 저장할 때 version으로 다른 곳의 변경을 알아낸다
      if (!dirty.value) fill(logOn(date.value))
      return true
    } catch {
      if (at !== loads) return
      if (data.value) stale.value = true
      else status.value = 'error'
    } finally {
      if (at === loads) loading = false
    }
  }

  async function start() {
    if (dirty.value) lost()
    view++; loads++; account++
    // 확인 창에 앞 계정의 줄이 남지 않게 이 화면이 연 확인을 닫는다
    if (asking) dismiss()
    loading = false
    pending = null
    data.value = null
    conflict.value = null
    saving.value = createSaveState()
    month.value = date.value = ''
    removals.clear()
    unseen.clear()
    fill(null)
    closePanels()
    status.value = owner() ? 'loading' : 'login'
    if (!owner()) return
    const at = view
    await settled()
    if (at !== view) return
    const day = isDate(first()) ? first() : today()
    show(day, day.slice(0, 7))
  }

  /**
   * 떠나도 되는지. 저장 중이면 끝난 뒤에 판단해, 저장되는 글을 버릴지 묻지 않는다. 적은 글이 있으면 days의 삭제도 끝난 뒤에 판단한다.
   * days를 주지 않으면 화면을 떠나는 것이라 모든 날을 기다린다. 날짜만 옮길 때는 다른 날의 실패가 위쪽 띠에 남아 보던 날만 준다.
   */
  async function mayLeave(days) {
    const since = failures.length, who = account
    // 기다리는 사이 새 저장이나 삭제가 시작될 수 있어 남은 것이 없을 때까지 본다
    for (;;) {
      const saved = pending
      await saved
      // 화면이 버려지면(account가 는다) 남은 삭제는 removals에서 빠지지 않는다. 더 기다리지 않는다
      if (who !== account || !dirty.value) return true
      const running = (days ?? [...removals.keys()]).flatMap((day) => removals.get(day) ?? [])
      if (running.length) await Promise.all(running)
      else if (saved === pending) break
    }
    // 지우지 못한 까닭은 확인 창 뒤에 가려지고 떠나면 사라지므로 창에도 적는다. 그사이 거둔 까닭(저장함, 그 날을 봄)은 뺀다
    const reasons = [...new Set(failures.slice(since))].flatMap((day) => {
      if (days && !days.includes(day)) return []
      const reason = day === date.value ? removeError.value : unseen.get(day)
      if (!reason) return []
      return [day === date.value ? tr(reason) : `${tr('{date} 업무일지', { date: dayText(day) })} — ${tr(reason)}`]
    })
    return ask({ tone: 'destructive', title: tr('작성 중인 내용을 버릴까요?'), description: [...reasons, tr('지금까지 입력한 내용은 저장되지 않아요.')].join(' '), confirmLabel: tr('버리기') })
  }
  async function go(nextDate, nextMonth = month.value) {
    if (nextDate === date.value && nextMonth === month.value) return false
    const at = view
    if (!(await mayLeave([date.value])) || at !== view) return false
    show(nextDate, nextMonth)
    return true
  }
  function moveMonth(delta) {
    const next = shiftMonth(month.value, delta)
    return go(today().startsWith(next) ? today() : `${next}-01`, next)
  }

  async function allowSecrets(record) {
    const found = secretLines(record)
    if (!found.length) return true
    const lines = found.slice(0, SHOWN_LINES).map(({ text }) => `‘${text.length > SHOWN_LENGTH ? text.slice(0, SHOWN_LENGTH) + '…' : text}’`).join(', ')
    const more = found.length > SHOWN_LINES ? ' ' + tr('외 {n}줄', { n: found.length - SHOWN_LINES }) : ''
    return ask({
      title: tr('비밀번호로 보이는 줄이 있어요. 그대로 저장할까요?'),
      description: `${lines}${more} — ` + tr('저장하면 글자 그대로 남아요. 나중에 지워도 이 날의 이전 내용에 남고, 이전 내용에서 이력을 지워야 없어져요.'),
      confirmLabel: tr('그대로 저장'), cancelLabel: tr('돌아가서 고치기'),
    })
  }
  const readLog = async (day) => (await client.days(day, day)).logs.find((row) => row.date === day) ?? null
  async function put(record) {
    try {
      return await client.saveLog(record.date, { ...record, version: base.value?.version })
    } catch (error) {
      if (errorKind(error) !== 'conflict') throw error
      try {
        error.latest = await readLog(record.date)
        error.kind = error.latest ? 'conflict' : 'notFound'
      } catch { error.kind = 'unread' }
      throw error
    }
  }
  /** 달력의 그 날 기록을 바꾼다. 다른 달을 읽는 중이면 넣을 곳이 없고, 읽고 나면 맞는다. */
  function place(record, day = date.value) {
    if (data.value) data.value = { ...data.value, logs: [...data.value.logs.filter((row) => row.date !== day), ...(record ? [record] : [])] }
  }

  /** 저장은 모두 이 길로 간다(되돌리기·내 내용으로 다시 저장 포함). 결과는 saved·failed·cancelled·invalid·busy다. */
  async function save() {
    // 지우는 중에 보내면 내가 지운 기록을 다른 곳에서 지웠다고 알리게 된다
    if (status.value !== 'ready' || conflict.value || removing.value || saving.value.state.status === 'saving') return 'busy'
    tried.value = true
    if (Object.keys(errors.value).length) return 'invalid'
    const at = view, sent = log.value
    if (!(await allowSecrets(sent)) || at !== view) return 'cancelled'
    const finish = begin(), job = saving.value.run(() => put(sent))
    pending = job
    const result = await job
    finish(result.ok ? 'saved' : saveResult(result.error))
    if (at !== view) return 'cancelled'
    if (!result.ok) {
      if (result.error?.kind === 'conflict') conflict.value = result.error.latest
      // 다른 곳에서 지운 기록이다. 다음 저장은 새로 만든다
      if (result.error?.kind === 'notFound') base.value = null
      return 'failed'
    }
    place(result.value)
    history.value = null
    // 삭제가 막혔다는 안내는 저장한 뒤에는 맞지 않는다
    removeError.value = ''
    // 저장하는 사이 더 적었으면 그 글을 두고 기준만 새 version으로 바꾼다
    if (same(sent, log.value)) fill(result.value)
    else { base.value = result.value; saving.value.reset() }
    // 저장 전에 시작한 달력 읽기는 옛 내용일 수 있어 다시 읽는다
    if (loading) void load()
    return 'saved'
  }
  function keepMine() {
    // save()가 막기 전에 기준이 올라가면, 삭제가 실패한 뒤 비교하지 않고 덮는다
    if (removing.value) return 'busy'
    base.value = conflict.value
    conflict.value = null
    removeError.value = ''
    return save()
  }
  function useLatest() {
    if (removing.value) return
    place(conflict.value)
    fill(conflict.value)
    conflict.value = null
    removeError.value = ''
    saving.value.reset()
  }

  /** 보관할 글. 비밀번호로 보이는 줄은 자리만 남기고 뺀다. 적은 것이 없으면 null이다. */
  function keep() {
    if (!dirty.value) return null
    const data = hideSecrets(packed(draft.value), packed(toDraft(base.value, date.value)))
    return { data, base: base.value && { version: base.value.version }, missed: hasHidden(data) }
  }
  /** keep이 준 글로 그 날을 채운다. 그사이 바뀌었으면 비교하고, 지워졌으면 다음 저장이 새로 만든다. 이미 저장된 그대로면 false다. */
  function refill({ data: kept, base: from }) {
    const latest = logOn(date.value), stored = packed(toDraft(latest, date.value)), changed = latest?.version !== from?.version
    fill(latest)
    draft.value = { ...unpacked(showSecrets(kept, stored)), date: date.value }
    if (!dirty.value || (changed && sameHidden(toLog(unpacked(kept), nameOf), toLog(unpacked(stored), nameOf)))) { fill(latest); return false }
    if (!changed) return true
    base.value = latest && from?.version ? { ...latest, version: from.version } : null
    if (latest) conflict.value = latest
    else removeError.value = GONE_KEPT
    return true
  }
  /** 적던 글은 두고, 없어진 기록의 기준만 버린다. */
  function dropBase() {
    base.value = null
    conflict.value = null
    history.value = null
    saving.value.reset()
  }
  /** 지우지 못한 까닭은 그 날을 보고 있으면 지우기 단추 아래에, 다른 날이면 화면 위에 알린다. */
  function tell(day, reason) {
    failures.push(day)
    if (day === date.value) removeError.value = reason
    else unseen.set(day, reason)
  }

  /** 409·404로 막힌 삭제. 그 날을 다시 읽어 보이고 다시 지우지 않는다. 적던 글이 있으면 비교 화면에 둔다. 보고 있는 날이 이미 지워졌으면 true다. */
  async function showLatest(day) {
    const who = account
    let latest
    try {
      latest = await readLog(day)
    } catch {
      if (who === account) tell(day, '삭제하지 않았어요. 최신 내용을 불러오지 못했으니 다시 시도해 주세요.')
      return false
    }
    if (who !== account) return false
    // 기준을 바꾸기 전에 본다
    const here = day === date.value, typed = dirty.value
    place(latest, day)
    if (loading) void load()
    if (here && !typed) fill(latest)
    if (latest) {
      if (here) conflict.value = typed ? latest : null
      tell(day, '다른 곳에서 먼저 바꿔서 지우지 않았어요. 새로 불러온 내용을 확인해 주세요.')
      return false
    }
    if (!here) return false
    dropBase()
    removeError.value = typed ? GONE_KEPT : '다른 곳에서 이미 지웠어요.'
    return true
  }

  /** 시간 초과는 지워졌을 수 있어 못 했다고 하지 않고 그 날을 다시 읽는다. 까닭은 읽은 뒤에 보여 '지우는 중'과 함께 나오지 않는다. */
  async function recheck(day, reason) {
    const who = account
    let latest
    try {
      latest = await readLog(day)
    } catch {
      if (who !== account) return false
      // 읽던 달이 있으면 다시 읽어, 성공한 읽기 뒤에 옛 달력 띠가 남지 않게 한다
      if (loading) void load()
      else stale.value = true
      tell(day, reason)
      return false
    }
    if (who !== account) return false
    place(latest, day)
    if (loading) void load()
    const here = day === date.value
    // 고치지 않은 화면은 방금 읽은 것으로 채운다(지워졌으면 비운다)
    if (here && !dirty.value) fill(latest)
    if (latest) {
      tell(day, reason)
      return false
    }
    if (!here) return false
    // 적던 글은 두고 기준만 버린다. 이력 판을 두면 되돌리기가 지운 일지를 다시 만든다
    dropBase()
    removeError.value = dirty.value ? GONE_KEPT : ''
    return true
  }

  /** 보고 있는 날이 지워진 것으로 끝나면 true다. 그사이 날짜를 옮겨도 결과는 그 날에 반영한다. */
  async function remove() {
    // 저장이나 앞 삭제가 오가는 동안에는 받지 않는다. 확인 창 뒤에서 version이 바뀌고, 내 저장을 다른 곳의 변경으로 알리게 된다
    if (removing.value || saving.value.state.status === 'saving') return false
    // 확인 창을 연 때의 화면이 가진 version만 지운다. 비교 화면이 있으면 거기 보인 것이고, 저장 기준(base)은 고를 때까지 올리지 않는다
    const at = view, who = account, day = date.value, seen = (conflict.value ?? base.value)?.version
    if (!(await ask({
      tone: 'destructive', title: tr('이 날의 업무일지를 지울까요?'),
      description: tr('계정에서 지워져 다른 기기에서도 사라지고 되돌릴 수 없어요.') + ' ' + tr('이 날의 이전 내용도 함께 지워요.') + (dirty.value ? ' ' + tr('저장하지 않은 입력도 함께 사라져요.') : ''),
      confirmLabel: tr('업무일지 지우기'),
    })) || at !== view) return false
    removeError.value = ''
    const removal = sendRemove(day, seen, who)
    removals.set(day, removal)
    return removal
  }
  async function sendRemove(day, seen, who) {
    try {
      await client.removeLog(day, seen)
      if (who !== account) return false
      place(null, day)
      if (loading) void load()
      if (day !== date.value) return false
      fill(null)
      conflict.value = null
      history.value = null
      saving.value.reset()
      return true
    } catch (error) {
      if (who !== account) return false
      if (error.timeout) return await recheck(day, error.message)
      if (['conflict', 'notFound'].includes(errorKind(error))) return await showLatest(day)
      tell(day, '삭제하지 못했어요. 연결을 확인하고 다시 시도해 주세요.')
      return false
    } finally {
      // 계정이 바뀐 뒤의 늦은 답이 새 계정의 같은 날 삭제를 풀지 않게 한다
      if (who === account) removals.delete(day)
    }
  }

  async function openHistory() {
    const at = view, panel = history.value = reactive({ status: 'loading', rows: [], error: '' })
    try {
      const rows = await client.history(date.value)
      if (at === view) Object.assign(panel, { status: 'ready', rows })
    } catch {
      if (at === view) panel.status = 'error'
    }
  }
  async function restore(record) {
    const at = view
    if (conflict.value || removing.value || !(await mayLeave([date.value])) || at !== view) return 'cancelled'
    const before = draft.value
    draft.value = toDraft(record, date.value)
    const result = await save()
    // 보내지 않았으면 보던 내용으로 돌리고, 거절됐으면 되돌릴 내용을 남겨 다시 시도하게 한다
    if (at === view && !['saved', 'failed'].includes(result)) draft.value = before
    return result
  }
  async function clearHistory() {
    const at = view, panel = history.value, day = date.value
    if (!(await ask({
      tone: 'destructive', title: tr('이 날의 이력을 지울까요?'),
      description: tr('이전 내용이 모두 지워지고 되돌릴 수 없어요. 지금 업무일지는 그대로 있어요.'),
      confirmLabel: tr('이력 지우기'),
    })) || at !== view) return false
    panel.error = ''
    try {
      await client.clearHistory(day)
      panel.rows = []
      return true
    } catch (error) {
      panel.error = error.timeout ? error.message : '이력을 지우지 못했어요. 연결을 확인하고 다시 시도해 주세요.'
      if (!error.timeout) return false
      // openHistory()는 창을 새로 만들어 안내가 사라진다. 목록만 다시 읽고, 못 읽으면 보던 것을 둔다.
      // 그 사이 다시 지웠으면 늦은 목록은 버리고, 비었으면 지운 것으로 마무리한다(화면이 제목으로 포커스를 옮긴다)
      const old = panel.rows
      const rows = await client.history(day).catch(() => null)
      if (rows && panel.rows === old) panel.rows = rows
      if (panel.rows.length) return false
      panel.error = ''
      return true
    }
  }

  async function addLeave(type, half = '오전') {
    if (leaving.value) return false
    const at = view, who = account, [startTime, endTime] = type === '반차' ? HALF_TIMES[half] : DAY_TIMES
    leaving.value = true
    leaveError.value = ''
    try {
      await createLeave({ type, title: type, owner: '나', status: '예정', startDate: date.value, endDate: date.value, startTime, endTime, half, leaveDays: { 연차: 1, 반차: 0.5 }[type] ?? 0 })
      if (who === account) void load()
      return at === view
    } catch (error) {
      if (at === view) leaveError.value = saveFailureMessage(error)
      return false
    } finally {
      if (at === view) leaving.value = false
    }
  }

  function addItem() {
    const id = newId()
    draft.value.items.push({ id, projectId: '', projectName: '', sub: '', title: '', detail: '', status: 'done', excluded: false })
    tried.value = false
    return id
  }
  const removeItem = (id) => { draft.value.items = draft.value.items.filter((item) => item.id !== id) }
  const setFeature = (projectId, key, md) => { (draft.value.features[projectId] ??= {})[key] = md }
  /** 만들었으면 빈 글자, 아니면 이유다. */
  async function addProject(itemId, name) {
    const title = name.trim(), at = view
    if (!title) return '프로젝트 이름을 적어 주세요.'
    try {
      const project = projects().find((row) => norm(row.title) === norm(title)) ?? await createProject(title)
      const item = at === view && draft.value.items.find((row) => row.id === itemId)
      if (item) Object.assign(item, { projectId: String(project.id), projectName: project.title })
      return ''
    } catch (error) { return saveFailureMessage(error) }
  }
  /** 그 프로젝트에 적었던 하위 구분. shortcut: 불러온 달 안에서만 찾는다. 더 옛 값이 필요하면 조회 기간을 넓힌다. */
  function subsOf(projectId) {
    const found = new Map()
    for (const item of [...(data.value?.logs ?? []).flatMap((row) => row.items ?? []), ...draft.value.items]) {
      const sub = (item.sub ?? '').trim()
      if (item.projectId === projectId && sub && !secretLines({ items: [{ sub }] }).length) found.set(norm(sub), sub)
    }
    return [...found.values()]
  }

  const mdList = (record, rows) => rows.map((row) => [record.items?.find((item) => item.projectId === row.projectId)?.projectName ?? row.projectId, row.sub, row.md].filter(Boolean).join(' ')).join(', ')
  /** 한 건을 칸 이름과 글자로 보인다. 충돌 비교와 이전 내용 보기가 함께 쓴다. */
  const describe = (record) => [
    ['출근', record.startTime ?? ''],
    ['퇴근', record.endTime ?? ''],
    ['작업', (record.items ?? []).map((item) => [[item.projectName, item.sub, item.title].filter(Boolean).join(' · ') + ` (${tr(STATUS_TEXT[item.status])}${item.excluded ? ', ' + tr('보고에서 빼기') : ''})`, ...(item.details ?? []).map((line) => '- ' + line)].join('\n')).join('\n')],
    ['공수', record.shares?.length ? mdList(record, record.shares) : tr('자동')],
    ['기능별 공수', mdList(record, record.features ?? [])],
  ]
  const compareRows = computed(() => {
    if (!conflict.value) return []
    const latest = describe(conflict.value)
    return describe(log.value).map(([label, mine], i) => ({ label, mine, latest: latest[i][1] }))
  })

  // 저장한 뒤 다시 고치면 '저장했어요'를 거둔다
  watch(dirty, (changed) => { if (changed && saving.value.state.status === 'saved') saving.value.reset() })
  watch(owner, () => { void start() }, { immediate: true, flush: 'sync' })
  onScopeDispose(() => { view++; loads++; account++ })

  return reactive({
    // current는 적고 있는 내용을 보낼 모양으로 만든 것이다(일일 보고가 쓴다)
    current: log,
    month, date, status, stale, base, draft, dirty, saving, conflict, history, leaving, leaveError, removeError, removing, missed,
    day, cells, worked, featureProjects, errors, compareRows,
    missingYears: computed(() => summary.value?.missingHolidayYears ?? []),
    holidayName, load, go, moveMonth, mayLeave, save, keepMine, useLatest, remove, openHistory, restore, clearHistory,
    keep, refill, empty: () => fill(null), discard: () => (conflict.value ? useLatest() : fill(base.value)), addLeave, addItem, removeItem, setFeature, addProject, subsOf, describe,
  })
}
