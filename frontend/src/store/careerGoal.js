// 커리어 목표 상태. 로그인하면 계정의 career 설정을 읽고, 로그아웃이면 이 브라우저 값을 쓴다.
import { reactive, watch } from 'vue'
import { session } from '../features/auth/session.js'
import { apiRequest } from '../features/auth/apiRequest.js'
import { cleanGoal, createCareerGoalAccount, goalErrorText } from '../features/career/careerGoalAccount.mjs'
import { LOCAL_KEYS, MOVED_NOTE, confirmUpload, readLocal, startLocal, startUpload } from './startLocal.js'

// 계정이 바뀔 때마다 올린다. 앞 계정이 보낸 요청의 늦은 결과는 버린다
let generation = 0
const account = createCareerGoalAccount({
  owner: () => generation,
  request(path, options) {
    if (options?.method === 'POST') uploaded?.sending()
    return apiRequest(path, options)
  },
})
const readGoal = () => cleanGoal(readLocal(LOCAL_KEYS.goal))
function writeGoal(goal) {
  try { localStorage.setItem(LOCAL_KEYS.goal, goal) } catch { /* 저장소를 쓸 수 없으면 이번 화면에서만 유지한다 */ }
}

/** goal이 null이면 아직 고르지 않았다는 뜻이다. 화면은 기본 목표 순서를 쓰고 '목표 고르기'를 안내한다. */
export const careerGoal = reactive({ goal: null, status: 'idle', message: '', source: 'local' })

// 로그아웃 상태에서 고른 목표를 이 계정에 올려야 하면, 그 올리기다(startUpload)
let uploaded = null
async function saveGoal(goal) {
  const upload = uploaded
  try {
    const saved = await account.save(goal)
    upload?.done()
    if (uploaded === upload) uploaded = null
    return saved
  } catch (error) { upload?.failed(error); throw error }
}
async function follow(id) {
  const asked = ++generation
  uploaded = null
  const picked = readGoal()
  // 불러오는 동안 고른 목표가 저장을 기다리고 있으면 그 진행 상태를 덮지 않는다
  const show = (goal, source, status, message = '') => { if (asked === generation) Object.assign(careerGoal, { goal, source }, careerGoal.status === 'saving' ? {} : { status, message }) }
  Object.assign(careerGoal, { goal: picked, source: 'local', status: id ? 'loading' : 'idle', message: '' })
  if (!id) return
  let saved
  try { saved = await account.load() } catch { return show(picked, 'local', 'error', '계정의 커리어 목표를 불러오지 못했어요. 화면을 새로 고치면 다시 불러와요.') }
  if (asked !== generation) return
  try {
    confirmUpload('goal', saved && saved === picked)
    if (!saved && picked) { uploaded = startUpload('goal'); saved = await saveGoal(picked) }
    show(saved, 'server', 'idle')
  } catch (error) {
    // 다른 탭이 그 목표를 먼저 다른 계정에 올리기 시작했다. 화면에서 빼고 다시 불러온다
    if (error?.kind === 'stale' && asked === generation) return follow(id)
    show(picked, 'local', 'failed', goalErrorText(error))
  }
}
// 앞 계정의 목표를 바로 비운다. 계정에 목표가 없고 로그아웃 상태에서 고른 목표가 있으면 한 번 올리고 브라우저에서 지운다(DEC-101)
let following = Promise.resolve()
watch(() => session.userId, (id) => { following = follow(id) }, { immediate: true, flush: 'sync' })
watch(() => startLocal.emptied, () => { if (!session.userId) following = follow(null) }, { flush: 'sync' })

// 계정에 저장하기 시작할 때마다 올린다. 시간 초과 뒤 다시 읽는 동안 다시 고르면 그 읽기를 버린다
let tries = 0
/** 저장이 끝난 뒤에만 완료 상태를 보인다. 실패하면 이전 목표를 유지한다. */
export async function chooseCareerGoal(goal) {
  const clean = cleanGoal(goal)
  if (!clean || careerGoal.status === 'saving') return false
  if (!session.userId) {
    writeGoal(clean)
    Object.assign(careerGoal, { goal: clean, source: 'local', status: 'saved', message: '이 브라우저에 저장했어요.' })
    return true
  }
  const asked = generation, turn = ++tries
  careerGoal.status = 'saving'
  try {
    // 불러오기가 끝난 뒤에 저장해야 늦은 응답이 지금 고른 목표를 덮지 않는다
    await following
    if (asked !== generation) return false
    const saved = await saveGoal(clean)
    if (asked !== generation) return false
    Object.assign(careerGoal, { goal: saved, source: 'server', status: 'saved', message: '계정에 저장했어요.' })
    return true
  } catch (error) {
    if (error?.kind === 'stale' && asked === generation) {
      following = follow(session.userId)
      const reloaded = generation
      await following
      if (reloaded === generation && careerGoal.status === 'idle') Object.assign(careerGoal, { status: 'failed', message: MOVED_NOTE })
      return false
    }
    if (asked === generation) Object.assign(careerGoal, { status: 'failed', message: goalErrorText(error) })
    // 시간 초과는 서버에 반영됐을 수 있다. 안내는 두고 목표만 계정 값에 맞춘다(IMP-065 (9))
    if (error?.timeout) account.load().then((saved) => { if (saved && asked === generation && turn === tries) Object.assign(careerGoal, { goal: saved, source: 'server' }) }, () => {})
    return false
  }
}
