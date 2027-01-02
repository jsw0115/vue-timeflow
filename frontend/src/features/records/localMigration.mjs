// 로그인 전에 이 브라우저에 남긴 기록을 계정으로 옮긴다. 시연 기록은 빼고, 로컬 ID를 멱등 키로 보내 두 번 옮겨도 하나만 생긴다(PR-07 3단계, UF-86, Q-11·Q-13).
import { computed, effectScope, reactive, ref, watch } from 'vue'
import { keepsLogin, session } from '../auth/session.js'
import { errorKind } from './recordClient.mjs'

const DISMISSED_KEY = 'timeflow.migration.dismissed.v1'
const KEPT_KEY = 'timeflow.migration.kept.v1'

/**
 * 시연 기록인지 판단한다(Q-11). origin: 'demo' 표시가 있거나, 시드와 ID가 같고 fields의 내용도 모두 같을 때만 시연 기록이다.
 * ID만 같고 내용을 고친 기록은 사용자 기록으로 보고 옮긴다(잘못 버리는 것보다 잘못 옮기는 쪽이 되돌리기 쉽다).
 */
export function isDemoRecord(item, seeds, fields) {
  if (item?.origin === 'demo') return true
  const seed = seeds.find((entry) => String(entry.id) === String(item?.id))
  return Boolean(seed) && fields.every((field) => (seed[field] ?? '') === (item[field] ?? ''))
}

function browserStore(name) {
  try { return globalThis[name] ?? null } catch { return null }
}

/**
 * entries는 기록 종류별 { kind, label, local, seeds, fields, adopt(item), notes?(items) }이다.
 * adopt는 기록 하나를 계정으로 옮기고 성공하면 로컬 목록에서 뺀다. 실패하면 던진다.
 * "나중에"는 로그인이 남는 동안만 기억하고 다음 로그인 때 다시 묻는다(UT-130). 로그인을 기기에 저장하는 앱·데스크톱은 다시 켜도 기억하고, 웹은 이 탭에서만 기억한다(DEC-483).
 * 계정에 하나만 둘 수 있는 기록(날짜별 회고, 보드)은 overlaps(item)·keptText를 더 준다. 계정에 이미 있으면 옮기지 않고 남긴 건수를 알린다(DEC-99).
 * adopt가 kind 'kept'로 던져도 겹친 것이다. pending()은 겹치는지 아직 모르는 동안, count(item)은 한 항목에 든 기록 수다.
 */
export function createLocalMigration({ entries, owner = () => session.userId, storage, keptStorage = browserStore('localStorage') }) {
  // keepsLogin은 데스크톱에서 저장된 로그인을 읽은 뒤에 정해지므로 쓸 때마다 고른다
  const store = () => storage ?? browserStore(keepsLogin ? 'localStorage' : 'sessionStorage')
  const read = () => { try { return store()?.getItem(DISMISSED_KEY) ?? '' } catch { return '' } }
  const write = (value) => { try { value ? store()?.setItem(DISMISSED_KEY, value) : store()?.removeItem(DISMISSED_KEY) } catch { /* 저장하지 못해도 이번 화면에서는 기억한다 */ } }
  const dismissedFor = ref(owner() && read() === owner() ? owner() : '')
  const state = reactive({ running: false, finished: false, total: 0, moved: 0, failed: 0, reason: '' })
  const scope = effectScope(true)
  scope.run(() => watch(owner, (next) => {
    // 로그아웃하면 "나중에"를 지운다. 다른 계정으로 바뀌어도 그 계정에는 다시 묻는다
    if (!next) write('')
    dismissedFor.value = next && read() === next ? next : ''
    Object.assign(state, { finished: false, total: 0, moved: 0, failed: 0, reason: '' })
  }))

  const countOf = (entry, items) => items.reduce((sum, item) => sum + (entry.count?.(item) ?? 1), 0)
  const mine = (entry) => (entry.pending?.() ? [] : entry.local.value.filter((item) => !isDemoRecord(item, entry.seeds, entry.fields)))
  const candidates = computed(() => entries
    .map((entry) => {
      const items = mine(entry).filter((item) => !entry.overlaps?.(item))
      return { kind: entry.kind, label: entry.label, items, count: countOf(entry, items), ...(entry.notes?.(items) ?? {}) }
    })
    .filter((group) => group.items.length))
  const total = computed(() => candidates.value.reduce((sum, group) => sum + group.count, 0))
  // 계정에 이미 있어 남겨 두는 기록. 같은 계정에 같은 건수로 한 번 알린 것만 있으면 로그인할 때마다 다시 띄우지 않는다
  const overlapped = computed(() => entries.map((entry) => ({ entry, items: entry.overlaps ? mine(entry).filter((item) => entry.overlaps(item)) : [] })).filter((group) => group.items.length))
  const kept = computed(() => overlapped.value.map(({ entry, items }) => ({ kind: entry.kind, text: entry.keptText, count: countOf(entry, items) })))
  const keptKeys = computed(() => overlapped.value.flatMap(({ entry, items }) => items.map((item) => `${owner()}:${entry.kind}:${item.id}:${countOf(entry, [item])}`)))
  const told = ref((() => { try { return JSON.parse(keptStorage?.getItem(KEPT_KEY) ?? '[]') } catch { return [] } })())
  function tell() {
    if (keptKeys.value.every((key) => told.value.includes(key))) return
    told.value = [...new Set([...told.value, ...keptKeys.value])]
    try { keptStorage?.setItem(KEPT_KEY, JSON.stringify(told.value)) } catch { /* 저장하지 못해도 이번 화면에서는 기억한다 */ }
  }
  const visible = computed(() => Boolean(owner()) && dismissedFor.value !== owner()
    && (total.value > 0 || state.running || state.finished || keptKeys.value.some((key) => !told.value.includes(key))))

  async function run() {
    if (state.running || !owner()) return
    const expected = owner()
    const work = candidates.value.flatMap((group) => group.items.map((item) => [entries.find((entry) => entry.kind === group.kind), item]))
    Object.assign(state, { running: true, finished: false, total: total.value, moved: 0, failed: 0, reason: '' })
    try {
      for (const [entry, item] of work) {
        if (owner() !== expected) break
        const count = entry.count?.(item) ?? 1
        try {
          await entry.adopt(item)
          state.moved += count
        } catch (error) {
          if (error?.kind === 'stale' || owner() !== expected) break
          if (error?.kind === 'kept') continue
          state.failed += count
          if ((error?.kind ?? errorKind(error)) === 'invalid') state.reason = error.message
        }
      }
    } finally {
      state.running = false
      state.finished = owner() === expected
    }
  }
  return {
    state,
    candidates,
    total,
    kept,
    visible,
    run,
    dismiss() {
      if (!owner()) return
      tell()
      write(owner())
      dismissedFor.value = owner()
      Object.assign(state, { finished: false })
    },
    close() { tell(); Object.assign(state, { finished: false, total: 0, moved: 0, failed: 0, reason: '' }) },
    stop: () => scope.stop(),
  }
}
