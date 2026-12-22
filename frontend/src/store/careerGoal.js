// 커리어 목표 상태. 로그인하면 계정의 career 설정을 읽고, 로그아웃이면 이 브라우저 값을 쓴다.
import { reactive, watch } from 'vue'
import { session } from '../features/auth/session.js'
import { apiRequest } from '../features/auth/apiRequest.js'
import { cleanGoal, createCareerGoalAccount, goalErrorText } from '../features/career/careerGoalAccount.mjs'
import { LOCAL_KEYS, readLocal, removeLocal } from './startLocal.js'

// 계정이 바뀔 때마다 올린다. 앞 계정이 보낸 요청의 늦은 결과는 버린다
let generation = 0
const account = createCareerGoalAccount({ request: apiRequest, owner: () => session.userId })
const readGoal = () => cleanGoal(readLocal(LOCAL_KEYS.goal))
function writeGoal(goal) {
  try { localStorage.setItem(LOCAL_KEYS.goal, goal) } catch { /* 저장소를 쓸 수 없으면 이번 화면에서만 유지한다 */ }
}

/** goal이 null이면 아직 고르지 않았다는 뜻이다. 화면은 기본 목표 순서를 쓰고 '목표 고르기'를 안내한다. */
export const careerGoal = reactive({ goal: null, status: 'idle', message: '', source: 'local' })

// 앞 계정의 목표를 바로 비운다. 계정에 목표가 없고 로그아웃 상태에서 고른 목표가 있으면 한 번 올리고 브라우저에서 지운다(DEC-101)
watch(() => session.userId, async (id) => {
  const asked = ++generation
  const picked = readGoal()
  Object.assign(careerGoal, { goal: picked, source: 'local', status: id ? 'loading' : 'idle', message: '' })
  if (!id) return
  let saved
  try { saved = await account.load() } catch {
    if (asked === generation) Object.assign(careerGoal, { status: 'error', message: '계정의 커리어 목표를 불러오지 못했어요. 화면을 새로 고치면 다시 불러와요.' })
    return
  }
  if (asked !== generation) return
  try {
    if (!saved && picked) { saved = await account.save(picked); removeLocal(LOCAL_KEYS.goal) }
    if (asked === generation) Object.assign(careerGoal, { goal: saved, source: 'server', status: 'idle', message: '' })
  } catch (error) {
    if (asked === generation) Object.assign(careerGoal, { status: 'failed', message: goalErrorText(error) })
  }
}, { immediate: true, flush: 'sync' })

/** 저장이 끝난 뒤에만 완료 상태를 보인다. 실패하면 이전 목표를 유지한다. */
export async function chooseCareerGoal(goal) {
  const clean = cleanGoal(goal)
  if (!clean || careerGoal.status === 'saving') return false
  if (!session.userId) {
    writeGoal(clean)
    Object.assign(careerGoal, { goal: clean, source: 'local', status: 'saved', message: '이 브라우저에 저장했어요.' })
    return true
  }
  const asked = generation
  careerGoal.status = 'saving'
  try {
    const saved = await account.save(clean)
    if (asked !== generation) return false
    Object.assign(careerGoal, { goal: saved, source: 'server', status: 'saved', message: '계정에 저장했어요.' })
    return true
  } catch (error) {
    if (asked === generation) Object.assign(careerGoal, { status: 'failed', message: goalErrorText(error) })
    return false
  }
}
