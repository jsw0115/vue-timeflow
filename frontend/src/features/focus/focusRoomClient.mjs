// 같이 하기 API 네 경로(설계 7). request는 features/auth/apiRequest.js처럼 성공 응답의 data를 돌려주고 실패면 status를 담아 던진다.
export function createFocusRoomClient({ request }) {
  const room = (id) => `/api/focus/rooms/${encodeURIComponent(id)}`
  return {
    current: () => request('/api/focus/room'),
    room: (id) => request(room(id)),
    put: (id, recordingId, join) => request(room(id), { method: 'PUT', body: JSON.stringify({ recordingId, join }) }),
    leave: (id) => request(room(id), { method: 'DELETE' }),
  }
}
