// 앱 전체가 함께 쓰는 오프라인 대기열이다. 로그인·연결 복구·화면 복귀 때 자동으로 보내고, 보낸 뒤 목록을 다시 불러오게 알린다(PR-12, UF-102).
import { watch } from 'vue'
import { session } from '../auth/session.js'
import { apiRequest } from '../auth/apiRequest.js'
import { createOutbox, indexedDbOutboxStorage, memoryOutboxStorage } from './outbox.mjs'

// 서버 렌더·테스트처럼 IndexedDB가 없는 환경에서는 메모리에 둔다
const storage = typeof indexedDB !== 'undefined' ? indexedDbOutboxStorage() : memoryOutboxStorage()
export const outbox = createOutbox({ storage, request: apiRequest, owner: () => session.userId })
/**
 * 저장하지 못한 내 메뉴·위젯 설정을 계정마다 구역별로 마지막 값 하나만 둔다(DEC-62, store/personaStart). seq 자리에 구역 이름이 들어간다.
 * 덮어쓰는 값이라 넣은 순서대로 모두 보내는 위 대기열과 저장소를 나눈다. 보내지 않은 기록의 목록·건수에도 섞이지 않는다.
 */
export const settingsStorage = typeof indexedDB !== 'undefined' ? indexedDbOutboxStorage({ name: 'timebar-settings-outbox' }) : memoryOutboxStorage()
const clearRecords = outbox.clear
const clearListeners = new Set()
/** '지우고 로그아웃'을 고르면 지우기 전에 fn(계정)을 부른다. 보내는 중인 값을 지운 뒤에 다시 남기지 않게 하는 데 쓴다. */
export function onOutboxClear(fn) { clearListeners.add(fn) }
// '지우고 로그아웃'은 남겨 둔 설정도 지운다. 로그인이 이미 끝났거나 바뀌었으면 지울 계정을 받는다
outbox.clear = async (user = session.userId) => {
  for (const fn of clearListeners) fn(user)
  await clearRecords(user)
  if (user) for (const row of await settingsStorage.list(user)) await settingsStorage.remove(user, row.seq)
}

const sentListeners = new Set()
/** 보낸 변경이 있으면 fn(sent)을 부른다. 기록 저장소가 서버 목록을 다시 불러오는 데 쓴다. */
export function onOutboxSent(fn) { sentListeners.add(fn) }
const alsoSend = new Set()
/** 대기 중인 변경을 보낼 때 fn()도 함께 부른다. 남겨 둔 설정을 같은 때(연결 복구·화면 복귀·지금 보내기)에 보내는 데 쓴다. */
export function onSendPending(fn) { alsoSend.add(fn) }

/** 대기 중인 변경을 지금 보낸다. 연결이 없다고 알려진 동안은 보내지 않는다. */
export async function sendPending() {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return { sent: [], stopped: true }
  const [result] = await Promise.all([outbox.flush(), ...[...alsoSend].map((fn) => fn())])
  if (result.sent.length) for (const fn of sentListeners) fn(result.sent)
  return result
}

/** 연결이 없다고 알려졌으면 요청을 보내지 않고 바로 대기열에 넣는다. */
export const knownOffline = () => typeof navigator !== 'undefined' && navigator.onLine === false

watch(() => session.userId, () => { void outbox.refresh().then(() => sendPending()) }, { immediate: true })
if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  window.addEventListener('online', () => { void sendPending() })
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void sendPending() })
}
