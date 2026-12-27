// 계정의 카테고리 목록(FD-72). 로그인하면 categories 설정을 읽고 저장하며, 로그아웃이면 기본 목록만 보인다.
import { reactive, watch } from 'vue'
import { session } from '../features/auth/session.js'
import { apiRequest } from '../features/auth/apiRequest.js'
import { readForSave } from '../features/start/startAccount.mjs'
import { tr } from './locale'

const PATH = '/api/settings/categories'
/** 서버에는 색 이름만 저장하고, 화면에는 분류색 토큰으로 내보낸다(DEC-129). */
const COLORS = ['slate', 'sage', 'ochre', 'rose', 'violet', 'teal']
const token = (name) => `var(--c-cat-${name})`
const DEFAULTS = [['work', '업무', 'slate'], ['study', '공부', 'violet'], ['health', '건강', 'sage'], ['rest', '휴식', 'ochre'], ['personal', '개인', 'rose'], ['etc', '기타', 'teal'], ['family', '가족', 'rose']]
const defaults = () => DEFAULTS.map(([id, label, color]) => ({ id, label, color: token(color), subs: [] }))
/** 계정 목록을 아직 못 읽었을 때 선택 칸이 쓰는 기본 목록. */
export const defaultCategories = defaults

/** status는 signedOut·loading·ready·failed다. 로그인했는데 loading·failed면 items가 비어 있을 수 있다. */
export const categories = reactive({ items: [], version: 0, status: 'signedOut', saving: false, message: '' })

/** 목록에 없는 이름(지운 분류, 빈 값)은 중립색이다. */
export const categoryColor = (name) => categories.items.find((c) => c.label === name)?.color ?? 'var(--c-muted)'
/** 화면에 보일 이름. 기본 이름만 옮기고 사용자가 지은 이름은 그대로 둔다. */
export const categoryText = (name) => (DEFAULTS.some(([, label]) => label === name) ? tr(name) : name)

// 검사가 생기기 전에 저장된 값이 섞여 있을 수 있어, 모양이 다른 칸은 버리거나 채운다
function read(value) {
  if (!Array.isArray(value?.items)) return defaults()
  return value.items.filter((c) => typeof c?.label === 'string' && c.label).map((c, index) => ({
    id: String(c.id ?? index),
    label: c.label,
    color: token(COLORS.includes(c.color) ? c.color : COLORS[0]),
    subs: Array.isArray(c.subs) ? c.subs.filter((s) => typeof s === 'string') : [],
  }))
}
const wire = (items) => items.map(({ id, label, color, subs }) => ({ id, label, color: COLORS.find((name) => token(name) === color) ?? COLORS[0], subs: [...subs] }))

// 계정이 바뀔 때마다 올린다. 앞 계정의 늦은 응답은 버린다
let generation = 0
function adopt(row) {
  const version = row?.version ?? 0
  // 저장보다 늦게 도착한 읽기가 새 목록을 되돌리지 않게 한다
  if (version < categories.version) return
  Object.assign(categories, { items: version ? read(row.value) : defaults(), version, status: 'ready' })
}

/** 계정 목록을 다시 읽는다. 로그아웃이면 아무것도 하지 않는다. */
export async function loadCategories() {
  if (!session.userId) return
  const asked = generation
  if (categories.status !== 'ready') categories.status = 'loading'
  try {
    const row = await apiRequest(PATH)
    if (asked === generation) adopt(row)
  } catch {
    if (asked === generation) categories.status = 'failed'
  }
}

/**
 * 목록 전체를 계정에 저장한다. base는 화면이 보고 고친 version이다. 그 뒤 다른 곳에서 바꿨으면 덮지 않고 최신 목록을 보인다.
 * 저장했으면 true, 아니면 false이고 이유는 categories.message에 둔다(계정이 바뀌었으면 비어 있다).
 */
export async function saveCategories(items, base = categories.version) {
  if (!session.userId || categories.status !== 'ready' || categories.saving) return false
  const asked = generation, next = wire(items)
  Object.assign(categories, { saving: true, message: '' })
  const done = (ok, message = '') => {
    if (asked !== generation) return false
    Object.assign(categories, { saving: false, message })
    return ok
  }
  const taken = () => tr('다른 곳에서 먼저 바꿔 저장하지 않았어요. 최신 목록을 불러왔어요. 확인하고 다시 해 주세요.')
  let sent = false
  try {
    const row = await readForSave(apiRequest, PATH, () => session.userId)
    if (asked !== generation) return false
    if ((row?.version ?? 0) !== base) { adopt(row); return done(false, taken()) }
    const body = base ? { value: { items: next }, version: base } : { value: { items: next } }
    sent = true
    const saved = await apiRequest(PATH, { method: 'POST', body: JSON.stringify(body) })
    if (asked === generation) adopt(saved)
    return done(true)
  } catch (error) {
    if (asked !== generation) return false
    // 보내기 전에 실패했으면 저장한 것이 없다
    if (!sent) return done(false, tr('카테고리를 불러오지 못해 저장하지 않았어요. 연결을 확인한 뒤 다시 시도해 주세요.'))
    // 409도, 응답만 잃은 저장도 계정의 지금 값을 다시 읽어 확인한다
    await loadCategories()
    if (categories.status === 'ready' && categories.version > base && JSON.stringify(wire(categories.items)) === JSON.stringify(next)) return done(true)
    // 다시 읽지 못했으면 읽었다고 말하지 않는다. 다시 읽은 뒤에도 참인 문구를 쓴다
    if (error.status === 409) return done(false, categories.status === 'ready' ? taken() : tr('다른 곳에서 먼저 바꿔 저장하지 않았어요. 연결을 확인하고 최신 목록을 불러온 뒤 다시 해 주세요.'))
    if (error.notApplied || (error.status && !error.timeout)) return done(false, tr('카테고리를 저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.'))
    return done(false, tr('저장됐는지 확인하지 못했어요. 목록을 확인한 뒤 다시 해 주세요.'))
  }
}

// 앞 계정의 목록을 바로 비운다
watch(() => session.userId, (userId) => {
  generation += 1
  Object.assign(categories, { items: userId ? [] : defaults(), version: 0, status: userId ? 'loading' : 'signedOut', saving: false, message: '' })
  if (userId) loadCategories()
}, { immediate: true, flush: 'sync' })
