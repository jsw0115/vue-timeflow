// 계정의 하루 시작 시각(0~6시 정시)과 시간대를 불러오고 저장하며, 그 기준으로 하루의 범위를 계산한다(PR-08 4단계, UF-94·UF-95).
import { computed, reactive, ref, watch } from 'vue'
import { renameSession, session } from '../auth/session.js'
import { apiRequest } from '../auth/apiRequest.js'
import { accountToday, addDays, instantAt } from '../quickInput/parseQuickInput.mjs'
import { dDayLabel } from '../../utils/dday.mjs'

export const START_HOURS = [0, 1, 2, 3, 4, 5, 6]

/**
 * 날짜(YYYY-MM-DD)의 범위를 순간(밀리초)으로 돌려준다. 그날 시작 시각부터 다음 날 시작 시각 직전까지다.
 * 시간대를 주면 그 시간대(계정), 없으면 브라우저 시간대다. 서머타임으로 하루가 23·25시간이어도 벽시계 기준으로 다음 날 같은 시각에서 끝난다(서버 DayPolicy).
 */
export function dayRange(date, startHour = 0, timeZone = '') {
  const at = String(startHour).padStart(2, '0') + ':00'
  return { start: instantAt(date, at, timeZone), end: instantAt(addDays(date, 1), at, timeZone) }
}

/** 프로필에서 고칠 수 있는 칸. 하루 시작을 정한 적이 없으면 0시다. */
const fieldsOf = ({ nickname, timeZone, extra }) => ({ nickname, timeZone, dayStartHour: Number(extra?.dayStartHour ?? 0) })

export const PROFILE_TIMEOUT_MS = 10000 // 설계 12 DEC-93

export function createDayBoundary({ request = apiRequest, owner = () => session.userId, timeoutMs = PROFILE_TIMEOUT_MS } = {}) {
  const state = reactive({ status: 'idle', profile: null, startHour: 0, timeZone: '' })
  let generation = 0, pending = Promise.resolve(), loadedFor = null, lastSave = Promise.resolve()
  const apply = (profile) => Object.assign(state, { status: 'ready', profile, startHour: Number(profile.extra?.dayStartHour ?? 0), timeZone: profile.timeZone })

  function load() {
    const expected = ++generation
    // 다른 계정의 시간대·하루 시작이 남아 새 계정의 날짜 계산에 쓰이지 않게 비운다. 같은 계정의 다시 불러오기는 값을 유지한다
    if (loadedFor !== owner()) {
      Object.assign(state, { profile: null, startHour: 0, timeZone: '' })
      lastSave = Promise.resolve() // 앞 계정의 멈춘 저장을 기다리지 않는다
    }
    loadedFor = owner()
    return (pending = run(expected))
  }
  async function read() {
    const abort = new AbortController()
    let timer
    try {
      // 401 뒤 토큰 갱신 요청에는 signal이 닿지 않아, 끊기(abort)만으로는 끝나지 않을 수 있다
      return await Promise.race([
        request('/api/user/profile', { signal: abort.signal }),
        new Promise((_, reject) => { timer = setTimeout(() => { abort.abort(); reject(new Error('profile timeout')) }, timeoutMs) }),
      ])
    } finally {
      clearTimeout(timer)
    }
  }
  async function run(expected) {
    if (!owner()) { Object.assign(state, { status: 'idle', profile: null, startHour: 0, timeZone: '' }); return }
    state.status = 'loading'
    try {
      const profile = await read()
      if (expected === generation) apply(profile)
    } catch {
      if (expected === generation) state.status = 'error'
    }
  }
  /**
   * 마지막 load가 끝날 때(성공·실패·시간 초과·계정 없음)까지 기다린다. 거부하지 않는다. 기다리는 동안 load가 다시 불리면 그것도 기다린다.
   * 이 계정의 load가 아직 없으면 직접 시작한다. 응답이 없어도 load마다 timeoutMs 뒤에는 끝난다.
   */
  async function settled() {
    if (owner() && loadedFor !== owner()) load() // 첫 load(계정 전환 watcher) 전에 불려도 계정 정보를 기다린다
    let waited
    do { waited = pending; await waited } while (waited !== pending)
  }
  /**
   * 바꾼 값(changes)만 바꾸기 시작할 때의 값(base)과 함께 저장한다. 겹친 저장은 하나씩 한다.
   * 그사이 다른 곳에서 같은 값을 바꿨으면 { kind: 'conflict', latest }를 던지고, 다시 읽은 값을 상태에 넣는다.
   */
  async function save(changes, base) {
    if (!state.profile) throw new Error('계정 설정을 불러온 뒤에 저장할 수 있어요.')
    const mine = owner(), done = lastSave.then(() => write(changes, base, mine))
    lastSave = done.catch(() => {})
    return done
  }
  /** 바꾼 값과 그 기준값만 보낸다. 서버의 값이 기준값과 다르면(409) 다시 읽어 최신 값을 함께 돌려준다. 계정이 바뀌는 사이에 온 응답은 반영하지 않는다. */
  async function write(changes, base, mine) {
    const moved = () => Object.assign(new Error('계정이 바뀌어 저장하지 않았어요.'), { kind: 'stale' })
    // 요청에는 지금 계정의 토큰이 실린다. 앞 계정의 값을 새 계정에 쓰지 않는다
    if (owner() !== mine) throw moved()
    // 화면에는 저장이 끝난 뒤에만 반영한다. 먼저 반영하면 실패했을 때 입력이 사라진다
    const profile = await request('/api/user/profile', { method: 'PATCH', body: JSON.stringify({ changes, base }) }).catch(async (error) => {
      if ([404, 405].includes(error.status)) error.kind = 'server'
      if (error.status !== 409) throw error
      const found = await read().catch(() => null)
      if (owner() !== mine) throw moved()
      const latest = found && fieldsOf(found)
      if (found) { generation++; apply(found) }
      // 계정 행이 잠겨도 409다. 비교할 값이 없으면 다시 시도할 실패로 알린다
      const differs = latest && Object.keys(changes).some((key) => latest[key] !== base[key] && latest[key] !== changes[key])
      throw Object.assign(error, differs ? { kind: 'conflict', latest } : { kind: 'server' })
    })
    if (owner() === mine) {
      generation++ // 저장보다 먼저 시작한 불러오기의 옛 답은 버린다
      apply(profile)
    }
    return profile
  }
  /** 계정 기준 오늘(YYYY-MM-DD). 계정을 불러오기 전(timeZone 빔)에는 브라우저 시간대·시작 0시로 계산한다. */
  const today = (now = new Date()) => accountToday({ timeZone: state.timeZone, startHour: state.startHour }, now)
  return { state, load, save, today, settled }
}

export const dayBoundary = createDayBoundary()

/**
 * 프로필 칸(keys)의 입력. 칸마다 바꾸기 시작할 때의 값(base)을 잡고, 손대지 않은 칸만 다시 읽은 값을 따라간다.
 * clean은 견주고 보낼 값이다. save는 손댄 칸만 보내고, 충돌이면 보인 값을 새 기준값으로 삼아 한 번 더 저장할 수 있게 한다.
 */
export function useProfileDraft(keys, { boundary = dayBoundary, clean = (value) => (typeof value === 'string' ? value.trim() : value) } = {}) {
  const now = () => (boundary.state.profile ? fieldsOf(boundary.state.profile) : { nickname: '', timeZone: '', dayStartHour: 0 })
  const pick = (from) => Object.fromEntries(keys.map((key) => [key, from[key]]))
  const draft = ref(pick(now())), base = ref(pick(now())), touched = computed(() => keys.filter((key) => clean(draft.value[key]) !== base.value[key]))
  let shown = boundary.state.profile?.id
  watch([() => boundary.state.profile, touched], ([profile]) => {
    // 로그아웃했거나 계정이 바뀌면 앞 계정의 입력을 버린다
    if (shown && profile?.id !== shown) { draft.value = pick(now()); base.value = pick(now()) }
    shown = profile?.id
    const latest = now()
    for (const key of keys) if (!touched.value.includes(key) && base.value[key] !== latest[key]) draft.value[key] = base.value[key] = latest[key]
  })
  async function save() {
    const sent = [...touched.value], from = pick(base.value), id = boundary.state.profile?.id
    const changes = Object.fromEntries(sent.map((key) => [key, clean(draft.value[key])]))
    try {
      const saved = await boundary.save(changes, Object.fromEntries(sent.map((key) => [key, from[key]])))
      if (boundary.state.profile?.id === id) for (const key of sent) base.value[key] = fieldsOf(saved)[key]
    } catch (error) {
      if (error.kind === 'conflict') {
        error.changed = sent.filter((key) => error.latest[key] !== from[key])
        for (const key of error.changed) base.value[key] = error.latest[key]
      }
      throw error
    }
  }
  return { draft, base, touched, save }
}
/** 계정 오늘을 기본값으로 둔 칸: 계정 정보가 늦게 와 오늘이 바뀌면, 기본값 그대로인 동안만 따라간다 */
export function followToday(current, move) {
  watch(() => dayBoundary.today(), (day, before) => { if (current() === before) move(day) })
}
/** D-Day 남은 날 문구. 저장소의 dday는 브라우저 날짜로 만든 값이라 화면에서 계정 오늘로 다시 센다(DEC-163) */
export const ddayText = (item) => (item?.isoDate ? dDayLabel(item.isoDate, dayBoundary.today()) : item?.dday)
/** 글 색인의 at을 화면에 보일 값이다. 시각이 든 값은 계정 시간대의 날짜로 바꾸고 날짜뿐인 값은 그대로 둔다. 정렬에는 at을 그대로 쓴다. */
export function postDateText(at) {
  const time = at?.includes('T') ? new Date(at) : null
  return time && !Number.isNaN(+time) ? accountToday({ timeZone: dayBoundary.state.timeZone }, time) : at
}
watch(() => session.userId, () => { void dayBoundary.load() }, { immediate: true })
// 머리말의 이름은 세션에 저장된 값이다. 계정에서 읽은 이름과 다르면 맞춰, 새로 고쳐도 남게 한다
watch(() => dayBoundary.state.profile, (profile) => {
  if (profile?.id === session.userId && profile?.nickname !== session.nickname) renameSession(profile.nickname)
}, { flush: 'sync' })
