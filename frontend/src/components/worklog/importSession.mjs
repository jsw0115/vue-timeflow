// 업무일지 가져오기 화면의 상태와 동작(가져오기 설계 8절). 요청·확인 창·계정을 밖에서 받아 DOM 없이 시험한다. 해석·합치기는 importText가 한다.
import { computed, reactive, shallowRef, watch } from 'vue'
import { buildDay, buildRequest, capacities, decodeText, mergeDay, nameKey, parseImport, itemKey, linesByKey, ranges } from '../../features/work/importText.mjs'
import { isSecretLine } from '../../features/work/secrets.mjs'
import { korean } from '../../features/i18n/translate.mjs'
import { uuid } from '../../utils/uuid.mjs'

const MAX_BYTES = 2 * 1024 * 1024

/** 화면에 보이는 까닭과 오류. 한국어 원문이고 화면이 tr로 옮긴다. */
export const MESSAGES = {
  empty: '파일을 고르거나 붙여 넣어 주세요.',
  noDays: '날짜 머리를 찾지 못했어요.',
  preparing: '글을 읽는 중이에요.',
  reading: '기존 업무일지를 읽는 중이에요.',
  readFailed: '기존 업무일지를 불러오지 못했어요.',
  projects: '프로젝트를 불러오는 중이에요.',
  unmatched: '프로젝트를 모두 맞춰 주세요.',
  choose: "'다름'인 날은 어떻게 할지 골라 주세요.",
  nothing: '가져올 날이 없어요.',
  fileFailed: '파일을 읽지 못했어요.',
  createFailed: '프로젝트를 만들지 못했어요. 연결을 확인하고 다시 눌러 주세요.',
  tooLarge: '한 번에 보내기에는 너무 커요. 날짜를 나눠 가져와 주세요.',
  unsure: '저장됐는지 확인하지 못했어요. 같은 요청으로 다시 시도해 주세요.',
  conflict: '다른 곳에서 바뀐 날이 있어 아무것도 저장하지 않았어요. 다시 비교해 주세요.',
  maybeSaved: '저장됐을 수 있어요. 아래에서 기존 일지와 다시 비교해 확인해 주세요.',
  undoUnsure: '되돌려졌을 수 있어요. 기존 업무일지를 확인해 주세요.',
  alreadySent: '이미 처리한 가져오기예요. 아래에서 기존 일지와 다시 비교해 확인해 주세요.',
  undoGone: '이미 되돌렸거나 되돌릴 것이 없어요.',
  undoFailed: '되돌리지 못했어요. 연결을 확인하고 다시 시도해 주세요.',
}
export const DROP_TEXT = {
  unmatched: '맞춘 프로젝트가 없어요',
  uncounted: '완료·진행 중인 작업이 없어요',
  invalid: '0보다 크고 1 이하, 소수 둘째 자리까지가 아니에요',
  duplicate: '같은 날짜에 먼저 적은 값을 써요',
}

/** 비교 칸에 그릴 항목. other에 없는 제목 줄과 세부 줄에 fresh를 붙인다. */
export function marked(items, other) {
  const there = linesByKey(other)
  return items.map((item) => {
    const lines = there.get(itemKey(item))
    return { ...item, fresh: !lines, details: (item.details ?? []).map((text) => ({ text, fresh: !lines?.has(text.trim().replace(/\s+/g, ' ')) })) }
  })
}

/** client는 createWorkDaysClient, projects()는 WBS 최상위 [{ id, title }], createProject(title)은 만든 프로젝트를 돌려준다. */
export function createImportSession({ client, owner, today, projects, projectsReady = () => true, createProject, confirm, lost = () => {}, changed = () => {}, newId = uuid, tr = korean }) {
  const initial = () => ({ text: '', source: '', encoding: '', hasFile: false, fileName: '', year: Number(today().slice(0, 4)), includeSecrets: false, mapping: {}, created: [], picks: {}, status: 'idle', busy: '', error: '', uncertain: false, done: null, undone: null, last: null })
  const state = reactive(initial())
  const nothingRead = () => ({ logs: new Map(), capacity: new Map() })
  const read = shallowRef(nothingRead())
  // attempt는 확인을 누를 때 한 번 만든 { key, body, count }다. 결과를 모르는 동안 그대로 다시 보낸다
  let bytes = null, attempt = null, unsure = false, loads = 0

  const parsed = computed(() => parseImport(state.source, { year: state.year || Number(today().slice(0, 4)), today: today() }))
  const options = computed(() => {
    const out = projects().map((project) => ({ id: String(project.id), title: project.title, gone: false }))
    const known = new Set(out.map((option) => option.id))
    const add = (id, title, gone) => { if (id && !known.has(id)) { known.add(id); out.push({ id, title: title || id, gone }) } }
    for (const made of state.created) add(made.id, made.title, false)
    // 지운 프로젝트는 읽어 온 일지에 남은 이름으로 고를 수 있다
    for (const log of read.value.logs.values()) for (const item of log.items ?? []) add(item.projectId, item.projectName, true)
    return out
  })

  // 원문에 적힌 프로젝트 이름. count는 그 이름의 항목 수이고 공수에만 적힌 이름은 0이다
  const written = computed(() => {
    const found = new Map()
    const row = (name) => {
      const key = nameKey(name)
      return found.get(key) ?? found.set(key, { key, name, count: 0 }).get(key)
    }
    for (const day of parsed.value.days) {
      for (const item of day.items) row(item.projectName).count++
      for (const block of day.effort) for (const { name } of [...block.head, ...block.meta]) row(name)
    }
    return found
  })
  // 만든 프로젝트는 되돌리기로 지워지지 않아 '비밀번호 줄도 넣기'를 골라도 이름은 확인한다
  const creatable = (name) => !!name && !isSecretLine(name)
  /** 고른 값: 프로젝트 ID, 'new', 고르지 않았으면 ''. 같은 이름의 선택지가 하나면 그것이다. */
  function valueOf(key) {
    const chosen = state.mapping[key]
    if (chosen === 'new') return creatable(written.value.get(key)?.name) ? 'new' : ''
    if (chosen !== undefined && (chosen === '' || options.value.some((option) => option.id === chosen))) return chosen
    const same = key ? options.value.filter((option) => nameKey(option.title) === key) : []
    return same.length === 1 ? same[0].id : ''
  }
  const names = computed(() => [...written.value.values()].map((row) => ({ ...row, value: valueOf(row.key), creatable: creatable(row.name) })))
  // 날마다 해석하고 견준다. 날짜별 선택(picks)은 여기서 읽지 않아 선택을 바꿔도 다시 계산하지 않는다
  const built = computed(() => {
    if (state.status !== 'ready') return []
    const known = new Map()
    const find = (name) => {
      const key = nameKey(name), value = valueOf(key)
      // 'new:'는 미리보기에만 쓴다. 보내기 전에 만든 프로젝트 ID로 바뀐다
      if (value === 'new') return { id: `new:${key}`, title: written.value.get(key).name }
      return options.value.find((option) => option.id === value) ?? null
    }
    const projectOf = (name) => (known.has(name) ? known : known.set(name, find(name))).get(name)
    return parsed.value.days.map((day) => {
      const capacity = read.value.capacity.get(day.date) ?? 0, existing = read.value.logs.get(day.date) ?? null
      const result = buildDay(day, { projectOf, capacity, includeSecrets: state.includeSecrets, newId })
      return { date: day.date, day, existing, built: result, merged: mergeDay(existing, result.log, { date: day.date, capacity }) }
    })
  })

  const rows = computed(() => built.value.map((one) => {
    const { day, merged } = one
    const pick = state.picks[day.date] ?? {}
    // 거르고 나서 항목이 없는 날은 쓰지 않는다. '바꾸기'가 기존 일지를 비우게 된다
    const empty = !one.built.log.items.length
    const blocked = empty || (merged.over.merge && merged.over.replace)
    let choice = pick.choice ?? merged.choice
    if ((choice === 'merge' && merged.over.merge) || (choice === 'replace' && merged.over.replace)) choice = null
    const selected = !blocked && (pick.selected ?? (day.selected && merged.kind !== 'same'))
    const on = selected && choice !== 'keep'
    return { ...one, empty, blocked, choice, on, writing: on && choice !== null }
  }))
  const writing = computed(() => rows.value.filter((row) => row.writing))
  const chosen = (row) => (row.choice === 'replace' ? row.merged.replaced : row.merged.merged)

  const reason = computed(() => {
    if (state.text !== state.source) return MESSAGES.preparing
    if (!state.source.trim()) return MESSAGES.empty
    if (parsed.value.error) return parsed.value.error
    if (!parsed.value.days.length) return MESSAGES.noDays
    if (state.status === 'error') return MESSAGES.readFailed
    if (state.status !== 'ready') return MESSAGES.reading
    if (!projectsReady()) return MESSAGES.projects
    if (rows.value.some((row) => row.on && row.built.unmatched.length)) return MESSAGES.unmatched
    if (rows.value.some((row) => row.on && row.choice === null)) return MESSAGES.choose
    return writing.value.length ? '' : MESSAGES.nothing
  })
  const locked = computed(() => !!state.busy || state.uncertain)

  async function load() {
    const dates = parsed.value.days.map((day) => day.date), token = ++loads, who = owner()
    if (!dates.length || !who) { state.status = 'idle'; return false }
    state.status = 'loading'
    try {
      const parts = await Promise.all(ranges(dates).map(async (range) => ({ ...range, ...(await client.days(range.from, range.to)) })))
      if (token !== loads || who !== owner()) return false
      read.value = { logs: new Map(parts.flatMap((part) => part.logs).map((log) => [log.date, log])), capacity: capacities(parts) }
      state.status = 'ready'
      return true
    } catch {
      if (token === loads) state.status = 'error'
      return false
    }
  }
  // 날짜 목록이 바뀔 때만 다시 읽는다
  watch(() => parsed.value.days.map((day) => day.date).sort().join(), () => { void load() })

  async function loadLast() {
    const who = owner()
    if (!who) return
    // 못 읽으면 '최근 가져오기' 줄만 안 보인다. 가져오기는 그대로 할 수 있다
    const last = await client.lastImport().catch(() => undefined)
    if (last !== undefined && who === owner()) state.last = last
  }

  /** 기존 일지와 최근 가져오기를 다시 읽는다. 그사이 바뀐 날의 선택은 비운다. */
  async function reread() {
    const before = read.value.logs
    // 지우고 다시 쓴 일지는 version이 같을 수 있어 updatedAt도 본다
    const stamp = (logs, date) => { const log = logs.get(date); return log && `${log.version} ${log.updatedAt}` }
    if (await load()) for (const date of Object.keys(state.picks)) if (stamp(before, date) !== stamp(read.value.logs, date)) delete state.picks[date]
    await loadLast()
  }

  function clearSource() {
    bytes = null
    Object.assign(state, { text: '', source: '', encoding: '', hasFile: false, fileName: '', picks: {} })
  }

  function commit() {
    if (state.text === state.source) return
    Object.assign(state, { source: state.text, done: null, error: '' })
  }
  function setText(value) {
    bytes = null
    Object.assign(state, { text: value, encoding: '', hasFile: false, fileName: '' })
  }
  function useDecoded(result) {
    if (result.error) { state.error = result.error; return false }
    Object.assign(state, { text: result.text, encoding: result.encoding, hasFile: true, picks: {} })
    commit()
    state.error = ''
    return true
  }
  async function pickFile(file) {
    if (locked.value) return
    const who = owner()
    let data
    try { data = file.size > MAX_BYTES ? { byteLength: file.size } : await file.arrayBuffer() } catch { state.error = MESSAGES.fileFailed; return }
    if (who === owner() && useDecoded(decodeText(data))) {
      bytes = data
      state.fileName = file.name
    }
  }
  const setEncoding = (encoding) => { if (bytes && !locked.value) useDecoded(decodeText(bytes, encoding)) }

  async function setMapping(key, value) {
    const who = owner()
    if (value === 'new' && options.value.some((option) => nameKey(option.title) === key)
      && !(await confirm({ title: tr('같은 이름의 프로젝트가 있어요. 새로 만들까요?'), confirmLabel: tr('새로 만들기') }))) return
    if (who === owner()) state.mapping[key] = value
  }
  const pick = (date, change) => { state.picks[date] = { ...state.picks[date], ...change } }
  const setChoice = (date, choice) => pick(date, { choice, selected: true })
  const select = (row, on) => pick(row.date, { selected: on, ...(on && row.choice === 'keep' ? { choice: 'merge' } : {}) })
  const setSelected = (date, on) => select(rows.value.find((one) => one.date === date), on)
  // 아직 고르지 않은 날만 정한다. 두기·바꾸기로 정했거나 선택을 푼 날은 둔다
  function mergeAll() {
    for (const row of rows.value.filter((one) => one.on && one.choice === null && !one.merged.over.merge)) setChoice(row.date, 'merge')
  }
  function selectBackwards() {
    for (const row of rows.value.filter((one) => one.day.backwards && !one.blocked && one.merged.kind !== 'same' && state.picks[one.date]?.choice !== 'keep')) select(row, true)
  }

  /** 확인을 받고 새 프로젝트를 만든 뒤 보낼 요청을 한 번 만든다. */
  async function prepare(who) {
    const count = writing.value.length
    const fresh = new Set(writing.value.flatMap((row) => chosen(row).items).map((item) => item.projectId).filter((id) => id.startsWith('new:')).map((id) => id.slice(4)))
    const description = tr('{n}일을 저장해요.', { n: count }) + (fresh.size ? ' ' + tr('새로 만드는 프로젝트 {m}개는 되돌리기로 지워지지 않아요.', { m: fresh.size }) : '')
    if (!(await confirm({ title: tr('{n}일을 가져올까요?', { n: count }), description, confirmLabel: tr('가져오기') })) || who !== owner()) return false
    for (const key of fresh) {
      let made
      try { made = await createProject(written.value.get(key).name) } catch { if (who === owner()) state.error = MESSAGES.createFailed; return false }
      if (who !== owner()) return false
      // 곧바로 ID로 바꿔 다시 눌러도 또 만들지 않는다
      state.created.push({ id: String(made.id), title: made.title })
      state.mapping[key] = String(made.id)
    }
    // 만든 프로젝트 이름 때문에 한도 같은 것이 달라졌으면 다시 보게 한다
    if (reason.value) return false
    const { body, tooLarge } = buildRequest(writing.value.map((row) => ({ date: row.date, existing: row.existing, log: chosen(row) })))
    if (tooLarge) { state.error = MESSAGES.tooLarge; return false }
    attempt = { key: newId(), body, count: writing.value.length }
    return true
  }

  async function run() {
    if (state.busy || (!attempt && reason.value)) return
    const who = owner()
    Object.assign(state, { busy: 'import', error: '', done: null, undone: null })
    if (!attempt && !(await prepare(who))) { if (who === owner()) state.busy = ''; return }
    try {
      await client.importLogs(attempt.body, attempt.key)
    } catch (error) {
      if (who !== owner()) return
      const status = error?.status
      // 응답이 없거나 5xx면 서버가 저장했는지 모른다
      if (!status || status >= 500) {
        unsure = true
        Object.assign(state, { uncertain: true, error: MESSAGES.unsure, busy: '' })
        return
      }
      attempt = null
      state.uncertain = false
      if (status === 409 || status === 404) {
        state.error = status === 404 ? MESSAGES.alreadySent : unsure ? MESSAGES.maybeSaved : MESSAGES.conflict
        await reread()
        if (who !== owner()) return
        changed()
      } else state.error = error.message
      state.busy = ''
      return
    }
    if (who !== owner()) return
    const { count } = attempt
    attempt = null
    unsure = false
    clearSource()
    Object.assign(state, { uncertain: false, done: { count }, busy: '' })
    changed()
    await loadLast()
  }

  /** 결과를 모르는 요청을 버리고 기존 일지와 다시 견준다. */
  async function compareAgain() {
    if (state.busy || !attempt) return
    const who = owner()
    attempt = null
    Object.assign(state, { uncertain: false, error: MESSAGES.maybeSaved, busy: 'read' })
    await reread()
    if (who !== owner()) return
    changed()
    state.busy = ''
  }

  async function undo() {
    if (locked.value) return
    const who = owner()
    state.busy = 'undo'
    const agreed = await confirm({ title: tr('가져오기 전 상태로 되돌릴까요?'), description: tr('가져온 뒤 고치지 않은 날만 되돌려요. 새로 만든 프로젝트는 남아요.'), confirmLabel: tr('되돌리기') })
    if (who !== owner()) return
    if (!agreed) { state.busy = ''; return }
    state.error = ''
    let unknown = false
    try {
      const result = await client.undoImport()
      if (who !== owner()) return
      unsure = false
      Object.assign(state, { undone: result, done: null, last: null })
    } catch (error) {
      if (who !== owner()) return
      if (error?.status === 404) Object.assign(state, { error: MESSAGES.undoGone, done: null, last: null })
      // 응답이 없거나 5xx면 서버가 되돌렸는지 모른다
      else {
        unknown = !error?.status || error.status >= 500
        state.error = unknown ? MESSAGES.undoUnsure : MESSAGES.undoFailed
      }
    }
    await reread()
    if (who !== owner()) return
    changed()
    state.busy = ''
  }

  // 계정이 바뀌거나 로그아웃하면 원문과 미리보기를 지운다
  watch(owner, () => {
    if (state.text.trim()) lost()
    loads++
    attempt = null
    unsure = false
    bytes = null
    read.value = nothingRead()
    Object.assign(state, initial())
    void loadLast()
  }, { flush: 'sync' })
  void loadLast()

  return {
    state, parsed, options, names, rows, writing, reason, locked,
    setText, commit, pickFile, setEncoding, setMapping, setChoice, setSelected, mergeAll, selectBackwards, run, compareAgain, undo, reload: reread,
  }
}
