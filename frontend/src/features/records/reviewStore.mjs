// 플래너 회고를 로그인하면 계정(/api/planner/reviews)에, 로그아웃이면 이 브라우저에 날짜별 하나로 저장한다(IMP-045).
import { session } from '../auth/session.js'
import { apiRequest } from '../auth/apiRequest.js'
import { createRecordClient } from './recordClient.mjs'
import { createSyncedCollection } from './syncedCollection.mjs'

const reviewTitle = (date) => `${date} 플래너 회고`

export function createReviewStore({ local, request = apiRequest, owner = () => session.userId }) {
  const synced = createSyncedCollection({
    local, owner, client: createRecordClient({ request, path: '/api/planner/reviews', paged: true }),
    // at은 검색 색인에 보일 날짜다. 서버의 createdAt을 넘기면 회고 날짜 대신 저장한 시각이 보인다
    toLocal: (row) => ({ id: row.id, title: reviewTitle(row.id), body: row.body ?? '', at: row.id, version: row.version }),
    toBody: ({ body }) => ({ body }),
  })
  const { list, state, onServer } = synced
  const find = (date) => list.value.find((item) => item.id === date)
  const show = (row) => { if (!find(row.id)) state.items.unshift(row); return row }

  /** base는 창을 열 때 본 회고다. 같은 날짜가 아니거나 없으면 version 없이 보내고, 이미 있으면 서버가 충돌로 알린다. */
  async function save(date, text, base = null) {
    const body = text.trim()
    if (!onServer()) {
      if (base?.version) throw Object.assign(new Error('계정이 바뀌어 저장 결과를 반영하지 않았어요.'), { kind: 'stale' })
      const value = { title: reviewTitle(date), body, at: date }
      const existing = find(date)
      if (existing) return Object.assign(existing, value)
      local.value.unshift({ id: date, ...value })
      return local.value[0]
    }
    try {
      return show(await synced.update({ id: date, version: base?.id === date ? base.version : undefined }, { body }))
    } catch (error) {
      if (error.kind === 'conflict') show(error.latest)
      throw error
    }
  }
  return { ...synced, find, save }
}
