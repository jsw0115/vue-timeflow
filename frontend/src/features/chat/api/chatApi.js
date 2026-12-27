import { authorizedFetch, session, withTimeout } from '../../auth/session'
import { demoChatApi } from './demoChatApi'

// 실시간 연결(SSE)은 chatStore가 authorizedFetch로 직접 열어 시간 제한이 없다
const request = (path, method = 'GET', body) => withTimeout((signal) => call(path, method, body, signal), method)
async function call(path, method, body, signal) {
  const response = await authorizedFetch(`/api/chat${path}`, { method, signal, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) })
  if (response.status === 204) return null
  const payload = await response.json().catch(() => ({}))
  if (!response.ok || !payload.success) {
    const error = new Error(payload.message || (response.status === 401 ? '로그인 후 대화를 이어갈 수 있어요.' : '채팅에 연결하지 못했습니다. 다시 시도해주세요.'))
    error.status = response.status
    throw error
  }
  return payload.data
}
const id = encodeURIComponent
const liveChatApi = {
  rooms: before => request(`/rooms${before ? `?before=${id(before)}` : ''}`),
  room: room => request(`/rooms/${id(room)}`),
  person: email => request(`/people?email=${id(email)}`),
  create: data => request('/rooms', 'POST', data),
  messages: (room, query = {}) => request(`/rooms/${id(room)}/messages?${new URLSearchParams(query)}`),
  send: (room, message) => request(`/rooms/${id(room)}/messages`, 'POST', message),
  report: (room, message, reason) => request(`/rooms/${id(room)}/messages/${id(message)}/report`, 'POST', { reason: String(reason ?? '').trim() }),
  read: (room, sequence) => request(`/rooms/${id(room)}/read`, 'PUT', { sequence }),
  typing: room => request(`/rooms/${id(room)}/typing`, 'POST'),
  search: query => request(`/search?${new URLSearchParams(query)}`),
  presence: (clientId, active) => request('/presence', 'PUT', { clientId, active }),
  peoplePresence: userIds => request(`/presence?${new URLSearchParams({ userIds: userIds.join(',') })}`),
  leave: room => request(`/rooms/${id(room)}/members/me`, 'DELETE'),
  transfer: (room, userId) => request(`/rooms/${id(room)}/owner`, 'PUT', { userId }),
  mentions: query => request(`/mentions?${new URLSearchParams(query)}`),
  readMention: message => request(`/mentions/${id(message)}/read`, 'PUT'),
  tags: after => request(`/tags${after ? `?after=${id(after)}` : ''}`),
  tagged: query => request(`/tagged-messages?${new URLSearchParams(query)}`),
}
export const chatApi = Object.fromEntries(Object.entries(liveChatApi).map(([name, live]) => [name, (...args) => session.accessToken ? live(...args) : Promise.resolve().then(() => demoChatApi[name](...args))]))
